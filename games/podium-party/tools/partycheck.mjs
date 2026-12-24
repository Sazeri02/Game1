// Smoke test for the party: runs each event with one to four players and the bot in every seat (each
// player's turn waits on that player's own keys, so an idle seat would hold the event up), and
// reports page errors, whether the event completes, and how long it takes them.
//   node tools/partycheck.mjs [eventId,...] [--players 1,2,3,4] [--rain] [--level easy|normal|hard|legend] [--patient]
// --patient reads the card and then skips nothing, so the seconds are what a party that watches every
// replay would spend. The Half-time Show (halfTime) is run too, for anything but a party of one.
import { gameURL, launch } from "./browser.mjs";
import { gamedata } from "./lib/gamedata.mjs";
const args = process.argv.slice(2);
const opt = (name, def) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : def);
const ids = args[0] && !args[0].startsWith("--") ? args[0].split(",") : [...(await gamedata("game/types")).EVENT_ORDER, "halfTime"];
const counts = opt("players", "1,2,3,4").split(",").map(Number);
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => { if (m.type() === "error" && !/404/.test(m.text())) errors.push("console: " + m.text()); });
await page.goto(`${gameURL}/?manual=1&bot=4&greed=2&quality=low${args.includes("--rain") ? "&rain=1" : ""}`, { waitUntil: "domcontentloaded", timeout: 120000 });
await page.waitForFunction(() => window.__game && !document.getElementById("loading"), null, { timeout: 180000 });
await page.evaluate(() => {
    const g = window.__game;
    g.audio.unlock();
    // Force two extra hammer turns, then verify that the same shake preference
    // covers those bonus beats as well as the normal impact on release.
    g.save.data.settings.cameraShake = false;
    g.cam.shake = () => { throw new Error("Camera shake occurred while disabled"); };
});
if (opt("level", "")) await page.evaluate((d) => (window.__game.save.data.settings.difficulty = d), opt("level", ""));
for (const id of ids) for (const players of counts) {
    if (id === "halfTime" && players < 2) continue;
    await page.evaluate(([ev, players]) => {
        const g = window.__game;
        g.players = players;
        window.__res = null;
        (ev === "halfTime" ? g.runShow() : g.runEvent(ev, g.makeField())).then((o) => (window.__res = o), (e) => (window.__res = { error: String(e) }));
    }, [id, players]);
    // don't touch the keyboard until our event owns the screen: an Enter on the fading menu can
    // start a solo game that replaces the party event
    await page.waitForFunction((n) => { const e = window.__game._event; return !!e && e.field?.filter((c) => c.isPlayer).length === n; }, players, { timeout: 60000 });
    let t = 0;
    for (let i = 0; i < 1600; i++) {
        if (i % 6 === 0 && !args.includes("--patient")) { await page.keyboard.down(i % 12 ? "Space" : "Enter"); await page.evaluate(() => window.__game.advance(0.05, 1 / 30, false)); await page.keyboard.up(i % 12 ? "Space" : "Enter"); }
        if (i === 14 && args.includes("--patient")) { await page.keyboard.down("Enter"); await page.evaluate(() => window.__game.advance(0.05, 1 / 30, false)); await page.keyboard.up("Enter"); }
        await page.evaluate(() => window.__game.advance(0.25, 1 / 30, false));
        t += args.includes("--patient") ? 0.25 : 0.3;
        const r = await page.evaluate(() => window.__res && (window.__res.error ?? (window.__res.rows || window.__res.rounds ? "ok" : "done")));
        if (r) {
            if (id === "hammer" && r === "ok") {
                const extra = await page.evaluate(() => window.__res.stats.greedTurns);
                if (extra !== 2) errors.push("Expected 2 bonus turns, got " + extra);
            }
            console.log(id, players, "playing:", r, "sim", t.toFixed(0), "s", errors.length ? "ERRORS: " + errors.slice(0, 3).join(" | ") : "no errors");
            if (r !== "ok" || errors.length) process.exitCode = 1;
            break;
        }
        if (i === 1599) {
            console.error(id, players, "playing: DID NOT FINISH in", t.toFixed(0), "s", errors.slice(0, 3).join(" | "));
            process.exitCode = 1;
        }
    }
    await page.evaluate(() => window.__game.quitEvent());
    errors.length = 0;
}
await browser.close();
