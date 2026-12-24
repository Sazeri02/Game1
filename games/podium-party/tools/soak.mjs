// A long evening on one page, without a reload: every event with one to four players at every hour, in
// the wet and the dry and on every difficulty, with replays, the Half-time Show and a walk round the
// menus between them. Fails on any error, on an event that does not finish, and if anything the game
// holds has grown by more than a tenth between the end of the first lap and the end of the evening.
//   node tools/soak.mjs [--hours 3] [--lang ja] [--json file]
// At the end it says what was played with whom, and how long each event takes.
// The hours are the game's own: it is stepped as fast as this computer can work it out, and a frame is
// drawn for every two seconds of play. How long that took on the wall is printed beside it.
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { launch, open, scorer } from "./lib/harness.mjs";

const args = process.argv.slice(2);
const opt = (name, def) => (args.includes(name) ? args[args.indexOf(name) + 1] : def);
const hours = Number(opt("--hours", 3));
const { check, done } = scorer();
const mark = `--pp-soak=${process.pid}`;
const browser = await launch([mark, "--js-flags=--expose-gc", "--enable-precise-memory-info"]);
const g = await open({ browser, query: `manual=1&bot=4&greed=1&quality=low&steam=mock${opt("--lang", "") ? `&lang=${opt("--lang", "")}` : ""}` });
const { page } = g;

/** What the page's own process has in memory (MB): the part that a count of JavaScript misses. */
const resident = () => {
    if (process.platform !== "linux") return 0;
    const family = execFileSync("ps", ["-eo", "pid=,ppid=,args="], { encoding: "utf8", maxBuffer: 1e8 }).split("\n").map((l) => l.trim().match(/^(\d+)\s+(\d+)\s+(.*)$/)).filter(Boolean).map(([, pid, ppid, what]) => ({ pid, ppid, what }));
    const mine = new Set(family.filter((p) => p.what.includes(mark) && !p.what.startsWith("node")).map((p) => p.pid));
    for (let more = true; more; ) { more = false; for (const p of family) if (mine.has(p.ppid) && !mine.has(p.pid)) { mine.add(p.pid); more = true; } }
    return Math.round(family.filter((p) => mine.has(p.pid) && /--type=renderer/.test(p.what)).reduce((n, p) => { try { return n + Number(/VmRSS:\s+(\d+)/.exec(readFileSync(`/proc/${p.pid}/status`, "utf8"))?.[1] ?? 0) / 1024; } catch { return n; } }, 0));
};
const measure = async () => ({
    ...(await page.evaluate(async () => {
        const g = window.__game;
        const s = g.scene;
        for (let i = 0; i < 4; i++) (window.gc?.(), await new Promise((r) => setTimeout(r, 80)));
        const live = (o) => o.observers.filter((x) => !x._willBeUnregistered).length;
        return { callbacks: live(s.onBeforeRenderObservable) + live(s.onAfterRenderObservable) + live(s.onBeforeAnimationsObservable) + g.frameHooks.size, meshes: s.meshes.length, materials: s.materials.length, textures: s.textures.length, nodes: s.transformNodes.length, particles: s.particleSystems.length, dom: document.querySelectorAll("*").length, heap: +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) };
    })),
    resident: resident(),
});

const ids = await page.evaluate(() => window.__game.eventIds());
const TIMES = ["day", "dusk", "night"];
const LEVELS = ["easy", "normal", "hard", "legend"];
let clock = 0;
/** One event (or the show) from the wipe to the result, with the film of it, and back to the menus. */
const play = (id, players, how, level) => page.evaluate(async ([id, players, how, level]) => {
    const g = window.__game;
    g.players = players;
    g.save.data.settings.difficulty = level;
    let out;
    let t = 0;
    (id === "halfTime" ? g.runShow(how) : g.runEvent(id, g.makeField(), how)).then((o) => (out = o ?? "none"), (e) => (out = String(e)));
    for (let i = 0; !g._event && out === undefined && i < 500; i++) await new Promise((r) => setTimeout(r, 20));
    for (let i = 0; i < 4800 && out === undefined; i++) {
        await g.advance(0.25, 1 / 30, i % 8 === 0, i % 8 !== 0);
        t += 0.25;
        // through the card, past what the rivals do, and out of the replays: not every time, so that some are seen to the end
        if (i % 9 === 0 && (i < 40 || players === 1)) {
            g.input.virtual("confirm", true, "soak");
            await g.advance(0.05, 1 / 30, false, true);
            g.input.virtual("confirm", false, "soak");
            t += 0.05;
        }
        if (i % 40 === 0) await new Promise((r) => setTimeout(r));
    }
    const said = typeof out === "object" ? "ok" : String(out);
    g.endEvent();
    g.hideAllAthletes();
    g.players = 1;
    await g.setVenue("stadium");
    g.enterMenus();
    return [said, t];
}, [id, players, how, level]);
const PAGES = ["mainMenu", "eventSelect", "records", "howToPlay", "athleteEditor", "settings", "championshipStart"];
const menus = async () => {
    for (const name of PAGES) {
        await page.evaluate(async (name) => { const g = window.__game; window.__screens[name](g); await g.advance(1.5, 1 / 30, true); }, name);
        clock += 1.5;
    }
    await page.evaluate(async (seed) => { const g = window.__game; window.__season(g, seed % 2, seed); await g.advance(2, 1 / 30, true); window.__screens.eventSelect(g); await g.advance(2, 1 / 30, true); }, Math.round(clock));
    clock += 4;
};

const rows = [];
const log = [];
const began = Date.now();
let played = 0;
let stuck = 0;
for (let lap = 0; clock < hours * 3600 || lap < 2; lap++) {
    for (const [i, id] of [...ids, "halfTime"].entries()) {
        const players = id === "halfTime" ? 2 + (lap % 3) : 1 + ((i + lap) % 4);
        // (four laps give every event every number of players and every difficulty; the next four, other pairs of them)
        const how = { time: TIMES[(i + lap) % 3], rain: (i + lap) % 5 === 0 };
        const level = LEVELS[(i + lap + Math.floor(lap / 4)) % 4];
        const [said, t] = await play(id, players, how, level);
        log.push({ id, players, level, ...how, seconds: Math.round(t), said });
        clock += t;
        played++;
        if (said !== "ok") (stuck++, check(false, `${id} with ${players}, lap ${lap + 1}: ${said}`));
    }
    await menus();
    const m = await measure();
    rows.push(m);
    console.log(`lap ${String(lap + 1).padStart(2)}: ${played} events, ${(clock / 60).toFixed(0)} min of the game, ${((Date.now() - began) / 60000).toFixed(0)} on the wall: ${Object.entries(m).map(([k, v]) => `${k} ${v}`).join(", ")}${g.errors.length ? `  ERRORS ${g.errors.length}: ${g.errors[0].slice(0, 120)}` : ""}`);
    if (page.isClosed()) break;
}
check(stuck === 0, `${played} events in one sitting, every one finished`);
check(g.errors.length === 0, `no page errors${g.errors.length ? `: ${g.errors[0]}` : ""}`);
check(clock >= hours * 3600, `${(clock / 3600).toFixed(2)} hours of the game's own clock, ${((Date.now() - began) / 3.6e6).toFixed(2)} hours on the wall`);
const mid = (id, players) => { const all = log.filter((l) => l.id === id && l.players === players).map((l) => l.seconds).sort((a, b) => a - b); return all.length ? `${all[all.length >> 1]} s` : "-"; };
console.log("event            1 player  2  3  4   settings   hours   wet");
for (const id of [...ids, "halfTime"]) {
    const mine = log.filter((l) => l.id === id);
    const kinds = (k) => new Set(mine.map((l) => l[k])).size;
    console.log(`${id.padEnd(16)} ${[1, 2, 3, 4].map((n) => mid(id, n).padStart(6)).join(" ")}   ${kinds("level")} of 4   ${kinds("time")} of 3   ${mine.filter((l) => l.rain).length}`);
}
if (opt("--json", "")) writeFileSync(opt("--json", ""), `${JSON.stringify({ log, rows }, null, 1)}\n`);
for (const id of ids) for (const [n, most] of [[1, 120], [4, 300]]) { const long = log.filter((l) => l.id === id && l.players === n).map((l) => l.seconds); if (long.length) check(Math.max(...long) <= most, `${id}, ${n} player${n > 1 ? "s" : ""}: ${Math.max(...long)} s, under ${most / 60} minutes`); }
// (the first laps meet everything for the first time: every line-up, hour and weather)
const [first, last] = [rows[Math.min(1, rows.length - 2)], rows.at(-1)];
for (const k of ["callbacks", "meshes", "materials", "textures", "nodes", "particles", "dom", "heap", "resident"]) check(last[k] <= first[k] * 1.1, `${k}: ${first[k]}, then ${last[k]} (${last[k] >= first[k] ? "+" : ""}${first[k] ? ((last[k] / first[k] - 1) * 100).toFixed(1) : 0}%)`);
await done(browser);
