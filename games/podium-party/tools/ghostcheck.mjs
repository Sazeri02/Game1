// Ghosts: a race is kept, goes up on the board with its mark, comes back as somebody in the next lane,
// runs it again to the hundredth, and is in nobody's results.
//   node tools/ghostcheck.mjs [--out dir]
import { mkdirSync } from "node:fs";
import { launch, open, settled } from "./lib/harness.mjs";

const at = process.argv.indexOf("--out");
const out = at > 0 ? process.argv[at + 1] : null;
if (out) mkdirSync(out, { recursive: true });
let bad = 0;
const check = (ok, text) => {
    console.log(`${ok ? "ok  " : "FAIL"} ${text}`);
    if (!ok) bad++;
};

const browser = await launch();
const g = await open({ browser, query: "manual=1&bot=1&steam=mock", viewport: { width: 1280, height: 800 } });
const { page } = g;
const snap = async (name) => out && (await g.step(0.02, true), await page.screenshot({ path: `${out}/${name}.png` }));

/** Runs an event through the menus' own door, with pictures at these seconds after the gun. */
async function run(id, pictures = []) {
    const state = () => page.evaluate(() => {
        const e = window.__game._event;
        return e ? { phase: e._phase ?? e._state, t: e._phase ? e._raceTime : e.time - e._horn } : null;
    });
    await page.waitForFunction(() => !!window.__game._event, null, { timeout: 120000 });
    let left = pictures.slice();
    for (let i = 0; i < 4000; i++) {
        const s = await state();
        if (!s) break;
        if (left.length && s.phase === "race" && s.t >= left[0]) await snap(`${id}-${left.shift()}`);
        if (await page.evaluate(() => !!document.querySelector(".results"))) break;
        await g.step(left.length && s.phase === "race" ? 0.1 : 0.5);
        if (await page.evaluate(() => !!window.__game._event?._ghost && (window.__game._event._raceTime ?? window.__game._event.time - window.__game._event._horn) > 0)) {
            seen.push(await page.evaluate(() => {
                const e = window.__game._event;
                const a = window.__game._athletes.get("ghost");
                const t = e._phase ? e._raceTime : e.time - e._horn;
                return { t, x: a?.position.x, on: a?.visible };
            }));
        }
    }
    await page.waitForSelector(".results", { timeout: 60000 });
    await page.waitForTimeout(500);
}
let seen = [];

for (const id of ["sprint", "hurdles", "swim"]) {
    seen = [];
    await page.evaluate((id) => (window.__game.brisk = "all", void window.__screens.playQuick(window.__game, id)), id);
    await run(id);
    const first = await page.evaluate((id) => ({ kept: window.__game.save.data.ghosts[id], pb: window.__game.save.pbs(1)[id], field: document.querySelectorAll(".standings tr").length, line: document.querySelector(".ghost-line")?.textContent ?? null }), id);
    check(first.kept && Math.abs(first.kept.mark - first.pb) < 1e-9, `${id}: the race is kept with its mark (${first.pb?.toFixed(2)}, ${first.kept?.run.length} numbers)`);
    check(first.field === 8 && !first.line, `${id}: eight in it, and no ghost anybody did not ask for`);
    await page.evaluate(() => window.__game.endEvent());

    // the board has it, and so do the friends on it
    const rows = await page.evaluate(async (id) => (await window.__platform.services.scores({ name: `best_${id}`, lowest: true, time: true }, "friends", 50)).map((r) => ({ name: r.name, score: r.score, me: r.me, n: r.details.length })), id);
    check(rows.length > 1 && rows.every((r) => r.n >= 28), `${id}: on the board with its race beside it (${rows.length} rows)`);

    // race the friend just ahead
    const chosen = await page.evaluate(async (id) => {
        const g = window.__game;
        window.__screens.eventSelect(g);
        const chips = [...document.querySelectorAll(".ghost-row .chip")];
        chips.find((c) => /friend/.test(c.textContent)).click();
        return chips.map((c) => c.textContent);
    }, id);
    if (id === "sprint") { await settled(page); await snap("choose"); check(chosen.length === 3, "quick play offers nobody, your best and a friend"); }
    seen = [];
    await page.evaluate((id) => void window.__screens.playQuick(window.__game, id), id);
    await run(id, id === "sprint" ? [0.5, 3, 7] : id === "hurdles" ? [2.2, 6] : [0.6, 3, 9.5, 13, 18]);
    const mark = await page.evaluate(() => {
        const line = document.querySelector(".ghost-line")?.textContent ?? "";
        return { line, names: [...document.querySelectorAll(".standings .nm")].map((e) => e.textContent), field: document.querySelectorAll(".standings tr").length };
    });
    await settled(page);
    await snap(`${id}-results`);
    check(mark.field === 7 && !mark.names.some((n) => /ghost/i.test(n)), `${id}: seven in it, and the ghost is in nobody's results`);
    const ahead = rows.filter((r) => !r.me && r.score < first.pb * 1000).pop();
    check(ahead && mark.line.includes((ahead.score / 1000).toFixed(2)) && mark.line.includes(ahead.name.split(" ").pop()), `${id}: it was the friend just ahead (${ahead?.name}, ${(ahead?.score / 1000).toFixed(2)}): “${mark.line}”`);
    // where it was at the time it was meant to be at the line
    const end = seen.filter((s) => s.on && s.t > ahead.score / 1000 - 0.4 && s.t < ahead.score / 1000 + 0.4);
    const course = await page.evaluate((id) => (id === "swim" ? null : 1), id);
    check(seen.length > 8 && end.length > 0, `${id}: still running it at ${(ahead.score / 1000).toFixed(2)} s${course && end[0] ? ` (x ${end[0].x.toFixed(1)} m at ${end[0].t.toFixed(2)} s)` : ""}`);
    await page.evaluate(() => window.__game.endEvent());
    const gone = await page.evaluate(() => { window.__game.enterMenus(); return window.__game._athletes.has("ghost"); });
    check(!gone, `${id}: nothing of it left afterwards`);
}

// the World page offers them too
await page.evaluate(() => { window.__game.players = 1; window.__screens.records(window.__game); });
await g.step(0.5);
await page.getByRole("tab", { name: "World" }).click().catch(() => {});
await g.step(0.3);
await page.waitForTimeout(400);
check((await page.locator(".world-sheet .race").count()) > 0, "the World page has somebody to race");
await settled(page);
await snap("world");
check(!g.errors.length, `no errors ${g.errors.slice(0, 2).join(" | ")}`);
await browser.close();
console.log(bad ? `${bad} FAILED` : "all well");
process.exit(bad ? 1 : 0);
