// The demo, from the outside: nothing of the full game in the bundle, a first evening played to the
// last page, the wishlist button and the form doing what they say and no more, and the save carried
// into the full game.
//   npm run build && npm run build:demo && npm run build:test && npm run build:demo:test
//   node tools/democheck.mjs [--scan | --no-party]
import { spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DEMO_EVENTS, FULL_ONLY } from "../scripts/demo.mjs";
import { gamedata } from "./lib/gamedata.mjs";
import { launch, open, scorer } from "./lib/harness.mjs";
import { serve } from "./serve.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const { check, done } = scorer();
const opt = (name, def) => (process.argv.includes(`--${name}`) ? process.argv[process.argv.indexOf(`--${name}`) + 1] : def);
const dirs = { full: opt("full", "dist"), demo: opt("demo", "dist-demo"), fullTest: opt("full-test", "dist-test"), demoTest: opt("demo-test", "dist-demo-test") };

// ---------------------------------------------------------------- what is in the box
const files = (d, want) => readdirSync(d).flatMap((f) => { const p = resolve(d, f); return statSync(p).isDirectory() ? files(p, want) : want.test(f) ? [p] : []; });
/** A table of words in another language: one for both editions, so it lists the whole game's sentences, and nothing in it can be played. */
const TABLE = /^(de|fr|es|pt-BR|pl|tr|ru|ja|ko|zh-Hans)-[\w-]+\.js$/;
/** Every other script of a build, with its own escapes undone so that a sentence reads the same everywhere. */
const bundle = (d) => {
    if (!existsSync(resolve(root, d))) throw new Error(`${d} has not been built`);
    return files(resolve(root, d), /\.(js|css|html)$/).filter((f) => !TABLE.test(basename(f))).map((f) => readFileSync(f, "utf8")).join("\n").replace(/\\u([0-9a-f]{4})|\\x([0-9a-f]{2})/gi, (_, a, b) => String.fromCharCode(parseInt(a ?? b, 16))).replace(/\\(['"`])/g, "$1");
};
const game = { full: bundle(dirs.full), demo: bundle(dirs.demo) };
const { EVENT_INFOS, NOTES, BLOOPERS } = await gamedata("game/types", "game/notes", "game/bloopers");
/** Sentences in a source file, as its author wrote them. */
const sentences = (file) => [...readFileSync(resolve(root, file), "utf8").matchAll(/"((?:[^"\\\n]|\\.){14,})"/g)].map((m) => m[1].replace(/\\(['"`])/g, "$1")).filter((s) => / /.test(s) && !/^\.\.?\//.test(s));
const CODE = {
    javelin: ["src/events/javelin.ts"], hammer: ["src/events/hammer.ts"], poleVault: ["src/events/poleVault.ts"], highJump: ["src/events/highJump.ts", "src/ui/flop.ts"], clays: ["src/events/clayShooting.ts", "src/events/clays.ts", "src/ui/clays.ts", "src/world/clays.ts"], weightlifting: ["src/events/weightlifting.ts", "src/events/lift.ts", "src/ui/lift.ts", "src/world/lifting.ts"], trampoline: ["src/events/trampoline.ts", "src/events/bounce.ts", "src/ui/bounce.ts"], swim: ["src/events/swimming.ts"], dive: ["src/events/diving.ts"],
    relay: ["src/events/relay.ts", "src/events/exchange.ts"], tugOfWar: ["src/events/halftime/tugOfWar.ts"], sackRace: ["src/events/halftime/sackRace.ts"], hurdles: [],
};
/** The same words in a file that both builds have do not count. */
const shared = files(resolve(root, "src"), /\.ts$/).filter((f) => !Object.values(CODE).flat().some((c) => f.endsWith(c))).map((f) => readFileSync(f, "utf8")).join("\n");
for (const id of FULL_ONLY) {
    const info = EVENT_INFOS[id];
    const said = [
        ...(info ? [info.tagline, info.idea, ...info.controls.map((c) => c.text), ...(NOTES[id] ?? []).map((n) => n.text), ...Object.values(BLOOPERS).filter((b) => b.event === id).map((b) => b.name)] : []),
        ...CODE[id].flatMap(sentences).filter((s) => !shared.includes(s)),
    ].filter((s) => s.length >= 9);
    const known = said.filter((s) => game.full.includes(s));
    const left = said.filter((s) => game.demo.includes(s));
    check(known.length >= 4 && known.length >= said.length * 0.5 && left.length === 0, `${id}: ${known.length} of its ${said.length} lines are in the full game, ${left.length} in the demo${left.length ? `: ${left.slice(0, 3).join(" | ")}` : ""}`);
}
check(DEMO_EVENTS.every((id) => game.demo.includes(EVENT_INFOS[id].tagline)), `${DEMO_EVENTS.join(", ")} are in the demo`);
check(!/__game|Aunt Doreen/.test(game.demo), "no test hook is in the demo");
const kb = (d) => Math.round(files(resolve(root, d), /./).reduce((n, f) => n + statSync(f).size, 0) / 1024);
console.log(`       the demo is ${kb(dirs.demo)} kB, the full game ${kb(dirs.full)} kB`);
if (process.argv.includes("--scan")) await done();

// ---------------------------------------------------------------- played
const site = await serve(resolve(root, dirs.demoTest));
const home = `http://127.0.0.1:${site.address().port}`;
const party = process.argv.includes("--no-party") ? 0 : await new Promise((ended) => spawn(process.execPath, [resolve(root, "tools/partycheck.mjs"), [...DEMO_EVENTS, "halfTime"].join(",")], { env: { ...process.env, GAME_URL: home }, stdio: "inherit" }).on("exit", ended));
check(party === 0, "one to four players finish everything in it");

const browser = await launch();
let g = await open({ browser, url: home, query: "manual=1&bot=1&quality=low&first=1&steam=mock", context: { permissions: ["clipboard-read", "clipboard-write"] } });
let { page, step, press, text } = g;
/** Anything a page asks of the world outside. */
const outside = [];
const watch = (page) => page.on("request", (r) => { if (!r.url().startsWith(home) && !/^(data|blob):/.test(r.url())) outside.push(r.url()); });
watch(page);
const wall = (ms) => page.waitForTimeout(ms);
/** Seconds of play so far, as the player would live them. */
let played = 0;
const run = async (seconds) => { played += seconds; await page.evaluate((s) => window.__game.advance(s, 1 / 60, false, true), seconds); await wall(10); };
const waitFor = async (what, fn, seconds = 400, hands = true) => {
    for (let t = 0; t < seconds; t += 0.5) {
        if (await page.evaluate(fn)) return true;
        // whatever is waiting for a press, pressed after a moment to read it
        if (hands && t % 4 === 3.5) await page.keyboard.press("Space");
        await run(0.5);
    }
    return check(false, `waited ${seconds} s for ${what}`);
};
const board = () => !!document.querySelector("#ui > .screen:not(.leaving) .board.results");
const away = () => !document.querySelector("#ui > .screen:not(.leaving) .board.results");
/** Plays what is up next to its result, and back to wherever that leads. */
const stage = async (name) => {
    if (!(await waitFor(name, board))) return;
    await run(6);
    await press(/^Continue$/);
    await waitFor("the board to go", away, 30);
    await wall(400);
};

await page.evaluate(() => window.__screens.title(window.__game));
await step(0.3);
await press(/to start$/);
await stage("the opening race");
await waitFor("the menu", () => !!document.querySelector(".main-menu"), 60);
const opening = played;
check(/The full game/i.test(await text()) && !/Rival tour/i.test(await text()), `the opening race, then a menu with the full game on it (${(played / 60).toFixed(1)} minutes)`);

await press(/^Summer Games$/);
await press(/^Begin the Games$/);
for (let i = 0; i < 3; i++) {
    // (a medal ceremony comes in between)
    await waitFor("the schedule", () => [...document.querySelectorAll("#ui > .screen:not(.leaving) button")].some((b) => /^Next:/.test(b.textContent.trim())), 90);
    await wall(300);
    check(await press(/^Next:/), `event ${i + 1} of the Games`);
    await stage(`event ${i + 1}`);
}
const reel = await waitFor("the highlights", () => window.__game.reel.running, 90);
check(reel, "the Games end on a highlight reel");
await waitFor("the medal table", () => !!document.querySelector(".programme.final:not(.leaving)"), 120, false);
await run(3);
await wall(300);
await press(/^Finish$/);
await wall(400);
const last = await text();
check(/That was the demo/i.test(last) && /Eleven more events/i.test(last) && /wishlist/i.test(last), "then what the full game adds, and a wishlist button");
console.log(`       ${(played / 60).toFixed(1)} minutes so far, of which the Games ${((played - opening) / 60).toFixed(1)}`);

await press(/^Put it on your wishlist$/);
await wall(200);
check((await page.evaluate(() => window.__platform.services.visits)) === 1, "which opens the shop over the game");
check(outside.length === 0, `nothing has gone out by itself${outside.length ? `: ${outside[0]}` : ""}`);

await press(/^Tell us what you thought$/);
check(await page.evaluate(() => document.querySelector("#ui > .screen:not(.leaving) .fb-letter").textContent === "Nothing yet." && [...document.querySelectorAll("#ui > .screen:not(.leaving) button")].find((b) => /^Copy it$/.test(b.textContent.trim())).disabled), "the form is empty until somebody fills it in");
await press(/^Loved it$/);
await press(/^Archery$/);
await page.focus(".fb-more");
await page.keyboard.type("Left foot, right foot. Babs is right.");
const letter = await page.evaluate(() => document.querySelector("#ui > .screen:not(.leaving) .fb-letter").textContent);
check(/^Podium Party demo [\d.]+\nHow was it\? Loved it\nBest bit\? Archery\nAnything else\? Left foot, right foot\. Babs is right\.$/.test(letter), `the box shows all of it (${letter.replaceAll("\n", " / ")})`);
await press(/^Copy it$/);
await wall(200);
check((await page.evaluate(() => navigator.clipboard.readText())) === letter, "and that, letter for letter, is what is copied");
check(/That was the demo/i.test(await text()), "back on the last page");
await press(/^Keep playing$/);
check(/Quick play/i.test(await text()), "and there is no end to it: back to the menu");

// ---- the daily route
await press(/^Sunset Circuit$/);
for (let i = 0; i < 3; i++) {
    await press(/^Start event$/i);
    await stage(`stage ${i + 1} of the circuit`);
}
await wall(300);
check(/circuit/i.test(await text()) && /Play again/i.test(await text()), "a daily route of its three events");
await page.evaluate(() => window.__screens.mainMenu(window.__game));
await step(0.4);
check(played / 60 > 9 && played / 60 < 40, `${(played / 60).toFixed(0)} minutes of play to see it all once on your own, reading nothing and never trying again`);

// ---- Steam
const steam = await page.evaluate(() => { const s = window.__platform.services; return { unlocked: s.unlocked, boards: Object.keys(s.marks), honours: Object.keys(window.__game.save.data.honours) }; });
check(steam.unlocked.length === 0 && steam.honours.length > 3, `${steam.honours.length} honours wait in the save, and Steam is told of none`);
check(DEMO_EVENTS.every((id) => steam.boards.includes(`demo_${id}`)) && steam.boards.every((b) => b.startsWith("demo_")), `its marks go on its own boards (${steam.boards.join(", ")})`);

const save = await page.evaluate(() => localStorage.getItem("podium-party-save-demo-v1"));
const demo = JSON.parse(save ?? "null");
check(!!demo && (await page.evaluate(() => localStorage.getItem("podium-party-save-v1"))) === null, "the demo keeps a save of its own");
check(g.errors.length === 0, `no page errors${g.errors.length ? `: ${g.errors[0]}` : ""}`);
await g.context.close();

// ---- a party night
g = await open({ browser, url: home, query: "manual=1&bot=4&quality=low&steam=mock" });
({ page, step, press, text } = g);
watch(page);
await page.evaluate(() => { const w = window.__game; w.brisk = "all"; w.input.seat(["keysLeft", "keysRight", "pad0", "pad1"]); w.players = 4; window.__screens.mainMenu(w); });
await step(0.4);
const before = played;
await press(/^Party night$/);
await press(/^Start the evening$/);
for (let i = 0; i < 4; i++) {
    await wall(300);
    await press(/^(Next|Last one):/);
    await stage(`stage ${i + 1} of the party night`);
}
await waitFor("the last board", () => !!document.querySelector(".programme.final.party-night"), 240);
await run(2);
await wall(300);
await press(/^Finish$/);
await wall(400);
check(/That was the demo/i.test(await text()), `four players through a party night of its own (${((played - before) / 60).toFixed(0)} brisk minutes)`);
check(outside.length === 0, "and still nothing has gone out");

check(g.errors.length === 0, `no page errors${g.errors.length ? `: ${g.errors[0]}` : ""}`);
await g.context.close();
site.close();

// ---------------------------------------------------------------- and carried across
const full = await serve(resolve(root, dirs.fullTest));
const seed = `if (!localStorage.getItem("podium-party-save-demo-v1")) localStorage.setItem("podium-party-save-demo-v1", ${JSON.stringify(save)});`;
for (const bring of [true, false]) {
    const f = await open({ browser, url: `http://127.0.0.1:${full.address().port}`, query: "manual=1&quality=low&first=1&steam=mock", init: seed });
    await f.step(0.4);
    const asked = await f.text();
    check(/Back for the rest/i.test(asked) && /demo/i.test(asked), bring ? "the full game notices, and asks" : "a second player is asked too");
    await f.press(bring ? /^Bring it all$/ : /^Start fresh$/);
    await f.step(0.4);
    const now = await f.page.evaluate(() => ({ data: window.__game.save.data, unlocked: window.__platform.services.unlocked, kept: localStorage.getItem("podium-party-save-demo-v1") }));
    if (bring) {
        const same = (k) => JSON.stringify(now.data[k]) === JSON.stringify(demo[k]);
        const keys = ["profile", "profile2", "personalBests", "personalBests2", "medals", "notes", "bloopers", "rivalry", "career", "settings"];
        check(keys.every(same), `it all comes along: ${keys.filter(same).join(", ")}${keys.every(same) ? "" : `; not ${keys.filter((k) => !same(k)).join(", ")}`}`);
        check(now.data.games === null && now.data.championships.won === 0 && !now.data.honours.ALL_EVENTS && !now.data.honours.GAMES_WON, "what only a full Games can give is still to play for");
        check(steam.honours.every((id) => now.unlocked.includes(id)), `Steam hears of the ${steam.honours.length} honours at last`);
    } else check(Object.keys(now.data.personalBests).length === 0 && now.data.career.events === 0, "or starts from nothing");
    check(now.kept === save, "the demo's own save is left where it was");
    await f.boot();
    await f.step(0.4);
    check(!/Back for the rest/i.test(await f.text()), "and it does not ask twice");
    check(f.errors.length === 0, `no page errors${f.errors.length ? `: ${f.errors[0]}` : ""}`);
    await f.context.close();
}
full.close();
await done(browser);
