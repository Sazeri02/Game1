// The computer goes to sleep in the middle of an event, as a Steam Deck does whenever its button is
// pressed: every process of the browser is stopped for a while, in real time, and started again.
//   node tools/sleepcheck.mjs [--seconds 8]
import { execFileSync } from "node:child_process";
import { launch, open, scorer } from "./lib/harness.mjs";

const args = process.argv.slice(2);
const seconds = Number(args.includes("--seconds") ? args[args.indexOf("--seconds") + 1] : 8);
const { check, done } = scorer();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
if (process.platform === "win32") throw new Error("this check stops processes the Unix way");

const mark = `--pp-sleepcheck=${process.pid}`;
const browser = await launch([mark]);
/** The browser and everything it started, so that nothing is left awake. */
const family = () => {
    const all = execFileSync("ps", ["-eo", "pid=,ppid=,args="], { encoding: "utf8", maxBuffer: 1e8 }).split("\n").map((l) => l.trim().match(/^(\d+)\s+(\d+)\s+(.*)$/)).filter(Boolean).map(([, pid, ppid, what]) => ({ pid: Number(pid), ppid: Number(ppid), what }));
    const found = new Set(all.filter((p) => p.what.includes(mark) && !p.what.startsWith("node")).map((p) => p.pid));
    for (let more = true; more; ) { more = false; for (const p of all) if (found.has(p.ppid) && !found.has(p.pid)) { found.add(p.pid); more = true; } }
    return [...found];
};
const nap = async () => {
    const pids = family();
    for (const p of pids) process.kill(p, "SIGSTOP");
    await sleep(seconds * 1000);
    for (const p of pids.reverse()) process.kill(p, "SIGCONT");
    return pids.length;
};

// (not ?manual=1: the game's own loop, on the clock on the wall)
const g = await open({ browser, query: "bot=1&quality=low&steam=mock&crowd=0", viewport: { width: 640, height: 400 } });
const { page } = g;
const state = () => page.evaluate(() => {
    const w = window.__game, e = w._event;
    return { paused: w._paused, raced: e?._raceTime ?? (e?._state === "race" ? e.time - e._horn : 0), says: document.querySelector("#ui > .screen:not(.leaving), #ui .overlay")?.innerText ?? "", at: performance.now() };
});
for (const id of ["sprint", "swim"]) {
    await page.evaluate((id) => { const w = window.__game; window.__out = null; void w.runEvent(id, w.makeField()).then((o) => (window.__out = o ?? "none")); }, id);
    // until it is being run, with somebody pressing through the introduction
    const running = async () => (await state()).raced > 1.5;
    for (let i = 0; i < 600 && !(await running()); i++) {
        await page.evaluate(() => document.querySelector(".intro-card .bar.primary")?.click());
        await sleep(200);
    }
    const before = await state();
    check(before.raced > 1.5 && !before.paused, `${id}: under way, ${before.raced?.toFixed(1)} s in`);
    const n = await nap();
    await sleep(2500);
    const after = await state();
    check(after.paused && /Welcome back/i.test(after.says), `${id}: asleep for ${seconds} s (${n} processes), and awake with the event waiting${after.paused ? "" : " (it is not)"}`);
    check(after.raced - before.raced < 1.5, `${id}: the race went on for ${(after.raced - before.raced).toFixed(2)} s of the ${((after.at - before.at) / 1000).toFixed(1)}`);
    await sleep(1500);
    check((await state()).raced === after.raced, `${id}: and stays where it was`);
    await page.evaluate(() => window.__game.resume());
    for (let i = 0; i < 900 && !(await page.evaluate(() => window.__out)); i++) {
        await page.evaluate(() => document.querySelector(".intro-card .bar.primary")?.click());
        await sleep(200);
    }
    const out = await page.evaluate(() => window.__out?.playerRow?.display ?? String(window.__out));
    check(/\d/.test(out), `${id}: finished after waking, in ${out}`);
    await page.evaluate(() => { window.__game.endEvent(); window.__game.enterMenus(); });
}
check(!g.errors.length, `no page errors${g.errors.length ? `: ${g.errors[0]}` : ""}`);
await done(browser);
