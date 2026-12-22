// The same person plays every event four ways: on the keyboard, on a pad, with "Tap" instead of "Hold", and
// with the picture the wrong way round (a rule the Sunset Circuit has). It has to go about as well each time.
//   node tools/handscheck.mjs [eventId,...] [--only keys,pad,taps,mirror]
import { fakePads, launch, open, scorer } from "./lib/harness.mjs";
import { scriptedPlayer } from "./lib/player.mjs";

const args = process.argv.slice(2);
const ids = args[0] && !args[0].startsWith("--") ? args[0].split(",") : null;
const ways = args.includes("--only") ? args[args.indexOf("--only") + 1].split(",") : ["keys", "pad", "taps", "mirror"];
const { check, done } = scorer();
const browser = await launch();
const g = await open({ browser, query: "manual=1&quality=low", init: fakePads });
const { page, errors } = g;
await page.evaluate(scriptedPlayer);

await page.evaluate(() => {
    const g = window.__game;
    const KEYS = { left: "ArrowLeft", right: "ArrowRight", up: "ArrowUp", down: "ArrowDown", action: "Space" };
    const PAD = { left: "LEFT", right: "RIGHT", up: "UP", down: "DOWN", action: "X" };
    const fresh = JSON.stringify(g.save.data);
    window.__hands = async (id, way) => {
        Object.assign(g.save.data, JSON.parse(fresh));
        g.save.data.settings.replays = false;
        g.save.data.settings.taps = way === "taps";
        g.applySettings();
        g.hype.reset();
        let out;
        const before = g._event;
        const house = way === "mirror" ? { mirror: true } : undefined;
        const ended = g.runEvent(id, [g.playerCompetitor(), ...g.makeOpponents(7, 11)], { luck: 4242, time: "day", rain: false, house }).then((o) => (out = o ?? "none"));
        while (!g._event || g._event === before) await new Promise((r) => setTimeout(r, 5));
        const tape = [];
        let presses = 0;
        let lifted = 0;
        const put = (a, down, at) => tape.push({ a, down, at });
        window.__player.start((a, down, at, held) => {
            // with taps, both ends of a hold are a tap
            if (way === "taps" && a === "action") {
                if (!held && !down) return;
                // (a finger has to come up before it can go down again)
                at = Math.max(at, lifted + 0.025);
                lifted = at + 0.03;
                return void (put(a, true, at), put(a, false, lifted));
            }
            put(a, down, at);
        });
        const start = g._clock;
        const strike = ({ a, down }) => {
            presses += down ? 1 : 0;
            if (way === "pad") window.__pads.set(0, PAD[a], down);
            else window.dispatchEvent(new KeyboardEvent(down ? "keydown" : "keyup", { code: KEYS[a], bubbles: true }));
        };
        try {
            for (let k = 0; !out; k++) {
                if (k > 120 * 420) return { late: true };
                tape.sort((x, y) => x.at - y.at);
                while (tape.length && start + tape[0].at <= g._clock + 1 / 120) strike(tape.shift());
                await g.advance(1 / 120, 1 / 120, false, true);
                if (k % 240 === 0) await new Promise((r) => setTimeout(r));
            }
        } finally {
            window.__player.stop();
            for (const a of Object.keys(KEYS)) strike({ a, down: false });
        }
        await ended;
        const row = out.rows?.find((r) => r.competitor.isPlayer || r.team?.some?.((c) => c.isPlayer));
        return { value: row?.value, rank: row?.rank, note: row?.note, presses };
    };
});

const all = await page.evaluate(() => window.__game.eventIds().map((id) => ({ id })));
for (const { id } of all.filter((e) => !ids || ids.includes(e.id))) {
    let first = null;
    for (const way of ways) {
        if (way === "pad") await page.evaluate(() => window.__pads.plug(0));
        const r = await page.evaluate(([id, way]) => window.__hands(id, way), [id, way]);
        if (way === "pad") await page.evaluate(() => window.__pads.unplug(0));
        const ok = Number.isFinite(r.value);
        first ??= r;
        // (three of the clays are gold, and whether a rival has them first is a quarter of a score)
        const near = ok && Math.abs(r.value - first.value) <= (id === "clays" ? 0.25 : 0.14) * Math.abs(first.value);
        check(near, `${id.padEnd(10)} ${way.padEnd(6)} ${ok ? r.value.toFixed(2) : "no mark"}${r.late ? " (it never ended)" : ""}, place ${r.rank}, ${r.presses} presses`);
    }
}
check(errors.length === 0, `no page errors${errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""}`);
await done(browser);
