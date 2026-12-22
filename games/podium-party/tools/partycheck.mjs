// Smoke test for 2-player party mode: runs each event with the bot in both seats (each player's
// turn waits on that player's own keys, so an idle seat would hold the event up), and reports page
// errors and whether the event completes.
//   node tools/partycheck.mjs [eventId,...]
import { gameURL, launch } from "./browser.mjs";
const ids = (process.argv[2] ?? "sprint,hurdles,longJump,javelin,hammer,swim,poleVault,dive,archery").split(",");
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => { if (m.type() === "error" && !/404/.test(m.text())) errors.push("console: " + m.text()); });
await page.goto(`${gameURL}/?manual=1&bot=2&greed=2&quality=low`, { waitUntil: "domcontentloaded", timeout: 120000 });
await page.waitForFunction(() => window.__game && !document.getElementById("loading"), null, { timeout: 180000 });
await page.evaluate(() => {
    const g = window.__game;
    g.audio.unlock();
    // Force two extra hammer turns, then verify that the same shake preference
    // covers those bonus beats as well as the normal impact on release.
    g.save.data.settings.cameraShake = false;
    g.cam.shake = () => { throw new Error("Camera shake occurred while disabled"); };
});
for (const id of ids) {
    await page.evaluate((ev) => {
        const g = window.__game;
        g.party = true;
        window.__res = null;
        g.runEvent(ev, [g.playerCompetitor(), g.player2Competitor(), ...g.makeOpponents(6, 99)]).then((o) => (window.__res = o), (e) => (window.__res = { error: String(e) }));
    }, id);
    // don't touch the keyboard until our event owns the screen: an Enter on the fading menu can
    // start a solo game that replaces the party event
    await page.waitForFunction(() => { const e = window.__game._event; return !!e && e.field?.some((c) => c.playerIndex === 2); }, null, { timeout: 60000 });
    let t = 0;
    for (let i = 0; i < 900; i++) {
        if (i % 6 === 0) { await page.keyboard.down(i % 12 ? "Space" : "Enter"); await page.evaluate(() => window.__game.advance(0.05, 1 / 30, false)); await page.keyboard.up(i % 12 ? "Space" : "Enter"); }
        await page.evaluate(() => window.__game.advance(0.25, 1 / 30, false));
        t += 0.3;
        const r = await page.evaluate(() => window.__res && (window.__res.error ?? (window.__res.rows ? "ok" : "done")));
        if (r) {
            if (id === "hammer" && r === "ok") {
                const extra = await page.evaluate(() => window.__res.stats.greedTurns);
                if (extra !== 2) errors.push("Expected 2 bonus turns, got " + extra);
            }
            console.log(id, r, "sim", t.toFixed(0), "s", errors.length ? "ERRORS: " + errors.slice(0, 3).join(" | ") : "no errors");
            if (r !== "ok" || errors.length) process.exitCode = 1;
            break;
        }
        if (i === 899) {
            console.error(id, "DID NOT FINISH in", t.toFixed(0), "s", errors.slice(0, 3).join(" | "));
            process.exitCode = 1;
        }
    }
    await page.evaluate(() => window.__game.quitEvent());
    errors.length = 0;
}
await browser.close();
