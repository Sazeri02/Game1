// Smoke test for 2-player party mode: runs each event with the bot in both seats (each player's
// turn waits on that player's own keys, so an idle seat would hold the event up), and reports page
// errors and whether the event completes.
//   node tools/partycheck.mjs [eventId,...]
import { chromium } from "playwright-core";
const ids = (process.argv[2] ?? "sprint,hurdles,longJump,javelin,hammer,swim,dive,archery").split(",");
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--enable-webgl"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => { if (m.type() === "error" && !/404/.test(m.text())) errors.push("console: " + m.text()); });
await page.goto("http://127.0.0.1:5173/?manual=1&bot=2&quality=low");
await page.waitForFunction(() => window.__game && !document.getElementById("loading"), null, { timeout: 180000 });
await page.evaluate(() => window.__game.audio.unlock());
for (const id of ids) {
    errors.length = 0;
    const res = await page.evaluate((ev) => {
        const g = window.__game;
        g.party = true;
        window.__res = null;
        g.runEvent(ev, [g.playerCompetitor(), g.player2Competitor(), ...g.makeOpponents(6, 99)]).then((o) => (window.__res = o), (e) => (window.__res = { error: String(e) }));
        return true;
    }, id);
    // don't touch the keyboard until our event owns the screen: an Enter on the fading menu can
    // start a solo game that replaces the party event
    await page.waitForFunction(() => { const e = window.__game._event; return !!e && e.field?.some((c) => c.playerIndex === 2); }, null, { timeout: 30000 }).catch(() => console.log(id, "event did not start"));
    let t = 0;
    for (let i = 0; i < 900; i++) {
        if (i % 6 === 0) { await page.keyboard.down(i % 12 ? "Space" : "Enter"); await page.evaluate(() => window.__game.advance(0.05, 1 / 30, false)); await page.keyboard.up(i % 12 ? "Space" : "Enter"); }
        await page.evaluate(() => window.__game.advance(0.25, 1 / 30, false));
        t += 0.3;
        const r = await page.evaluate(() => window.__res && (window.__res.error ?? (window.__res.rows ? "ok" : "done")));
        if (r) { console.log(id, r, "sim", t.toFixed(0), "s", errors.length ? "ERRORS: " + errors.slice(0, 3).join(" | ") : "no errors"); break; }
        if (i === 899) console.log(id, "DID NOT FINISH in", t.toFixed(0), "s", errors.slice(0, 3).join(" | "));
    }
    await page.evaluate(() => { const g = window.__game; g.party = false; try { g.quitEvent?.(); } catch {} });
}
await browser.close();
