// Everything that can go wrong, going wrong.
//   node tools/bloopercheck.mjs [id|eventId,...] [--shots dir]
// Somebody plays each event well but for one mistake (tools/lib/player.mjs), and the mistake has to be the
// blooper it was meant to be: with its noise, its line from the booth, its place in the collection, and a
// replay that says what it was. --shots writes pictures of each as it happens and again in the replay.
import { mkdirSync } from "node:fs";
import { open, scorer } from "./lib/harness.mjs";
import { gamedata } from "./lib/gamedata.mjs";
import { scriptedPlayer } from "./lib/player.mjs";

const args = process.argv.slice(2);
const dir = args.includes("--shots") ? args[args.indexOf("--shots") + 1] : null;
const { BLOOPERS } = await gamedata("game/bloopers");
const want = args[0] && !args[0].startsWith("--") ? args[0].split(",") : null;
const ids = Object.keys(BLOOPERS).filter((id) => !want || want.includes(id) || want.includes(BLOOPERS[id].event));
const { check, done } = scorer();
const { page, browser, errors } = await open({ query: `manual=1&quality=low${dir ? "" : "&crowd=0"}`, viewport: { width: 960, height: 540 } });
await page.evaluate(scriptedPlayer);

const each = Object.values(BLOOPERS).reduce((n, b) => ((n[b.event] = (n[b.event] ?? 0) + 1), n), {});
for (const [event, n] of Object.entries(each)) if (!want) check(n >= 3, `${event}: ${n} ways to go wrong`);

await page.evaluate(() => {
    const g = window.__game;
    const KEYS = { left: "ArrowLeft", right: "ArrowRight", up: "ArrowUp", down: "ArrowDown", action: "Space" };
    const seen = (window.__seen = { noises: [], lines: [], marks: [], replays: [] });
    const spy = (o, name, into, pick) => {
        const real = o[name].bind(o);
        o[name] = (...a) => (seen[into].push(pick(...a)), real(...a));
    };
    spy(g.audio, "comic", "noises", (kind) => kind);
    spy(g.commentary, "say", "lines", (line) => line);
    spy(g.replay, "mark", "marks", (label) => label);
    spy(g.replay, "play", "replays", (o) => [o.title, o.sub]);
    const fresh = JSON.stringify(g.save.data);
    let tape = [];
    let from = 0;
    g.frameHooks.add(() => {
        for (const p of tape.filter((p) => from + p.at <= g._clock)) {
            window.dispatchEvent(new KeyboardEvent(p.down ? "keydown" : "keyup", { code: KEYS[p.a], bubbles: true }));
            tape.splice(tape.indexOf(p), 1);
        }
    });
    window.__begin = async (event, id, luck) => {
        for (const k of Object.keys(seen)) seen[k].length = 0;
        window.__player.stop();
        for (const code of Object.values(KEYS)) window.dispatchEvent(new KeyboardEvent("keyup", { code, bubbles: true }));
        if (g._event) {
            let left = false;
            g.quitEvent().finally(() => (left = true));
            for (let i = 0; i < 400 && !left; i++) await g.advance(0.05, 1 / 60, false);
        }
        g.ui.clear?.();
        Object.assign(g.save.data, JSON.parse(fresh));
        g.hype.reset();
        window.__over = false;
        const before = g._event;
        g.runEvent(event, [g.playerCompetitor(), ...g.makeOpponents(7, 11)], { luck, time: "day", rain: false }).then(() => (window.__over = true), () => (window.__over = true));
        for (let i = 0; i < 400 && (!g._event || g._event === before); i++) await new Promise((r) => setTimeout(r, 10));
        tape = [];
        from = g._clock;
        window.__player.start((a, down, at) => tape.push({ a, down, at }), id);
    };
    window.__state = (id) => ({ got: g.save.data.bloopers, over: window.__over, replaying: g.replay.playing, seen, id });
});

// (the hands are not perfect: if it did not happen at all, one more go on another day's wind)
const again = new Set();
for (const id of ids) {
    const b = BLOOPERS[id];
    await page.evaluate(([event, id, luck]) => window.__begin(event, id, luck), [b.event, id, again.has(id) ? 1976 : 4242]);
    let at = null;
    let shots = 0;
    let state;
    if (dir) mkdirSync(dir, { recursive: true });
    for (let t = 0; t < 200; ) {
        const watch = dir && at !== null;
        const each = watch ? 0.25 : 0.1;
        await page.evaluate(([s, r]) => window.__game.advance(s, 1 / 120, r, true), [each, !!watch]);
        t += each;
        state = await page.evaluate((id) => window.__state(id), id);
        if (at === null && state.got.includes(id)) at = t;
        if (at !== null && dir && shots < 48 && (shots < 14 || state.replaying)) await page.screenshot({ path: `${dir}/${id}-${String(shots++).padStart(2, "0")}.jpg`, type: "jpeg", quality: 72 });
        const replayed = state.seen.replays.some(([, sub]) => sub === b.what);
        if (state.over || (at !== null && replayed && !state.replaying && t > at + 1) || (at !== null && t > at + 75)) break;
    }
    if (at === null && !again.has(id)) {
        again.add(id);
        ids.push(id);
        console.log(`       ${b.event}: ${b.name}: not this time, once more at the end`);
        continue;
    }
    const { seen, got } = state;
    const others = got.filter((x) => x !== id);
    const said = seen.lines.some((l) => b.lines.some((x) => new RegExp(`^${x.split("{name}").map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".+")}$`).test(l)));
    const facts = {
        happened: at !== null,
        noise: seen.noises.includes(b.noise),
        line: said,
        mark: seen.marks.includes(b.name.toUpperCase()),
        replay: seen.replays.some(([, sub]) => sub === b.what),
    };
    const missing = Object.keys(facts).filter((k) => !facts[k]);
    check(missing.length === 0, `${b.event}: ${b.name}${missing.length ? `: no ${missing.join(", ")}` : ""}${others.length ? ` (also ${others.join(", ")})` : ""}${missing.includes("replay") ? ` ${JSON.stringify(seen.replays)}` : ""}`);
}
check(errors.length === 0, `no page errors${errors.length ? ": " + [...new Set(errors)].slice(0, 3).join(" | ") : ""}`);
await done(browser);
