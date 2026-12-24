// Is the deciding moment always explained with a number? Plays every event with somebody whose presses are a
// little out, keeps everything stamped on the picture, and looks for the calls that measure something: "4 cm
// over", "30 ms late", "1° from vertical". An event that never says how much fails.
//   GAME_URL=http://127.0.0.1:4301 node tools/numbercheck.mjs [eventId,...] [--slop 45] [--runs 2]
import { launch, open } from "./lib/harness.mjs";

const args = process.argv.slice(2);
const opt = (name, d) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : d);
const browser = await launch();
const { page, errors } = await open({ browser, query: "manual=1&bot=1&quality=low&crowd=0", viewport: { width: 640, height: 360 } });
const ids = args[0] && !args[0].startsWith("--") ? args[0].split(",") : await page.evaluate(() => window.__game.eventIds());
await page.evaluate((slop) => {
    const g = window.__game;
    g.brisk = "all";
    g.save.data.settings.replays = false;
    window.__hands.slop = slop / 1000;
    window.__said = [];
    for (const name of ["stamp", "banner", "popup"]) {
        const was = g.hud[name];
        if (typeof was !== "function") throw new Error(`the hud has no ${name}`);
        g.hud[name] = function (what, ...rest) {
            const sub = name === "popup" ? "" : rest[0]?.sub;
            window.__said.push([what, sub ?? ""].filter(Boolean).join(" / "));
            return was.call(this, what, ...rest);
        };
    }
}, Number(opt("slop", 45)));
/** A number with what it is a number of. A round, a place, a mark on the board or a multiplier is not one. */
const MEASURES = /[-+±]?\d+(?:\.\d+)?\s?(?:°|cm\b|ms\b|kg\b|m\b|s\b|%|degrees\b)|\b\d+ (?:late|early|short|over)\b/i;
let failed = 0;
for (const id of ids) {
    const said = await page.evaluate(async ([id, runs]) => {
        const g = window.__game;
        window.__said.length = 0;
        for (let k = 0; k < runs; k++) {
            let out;
            void g.runEvent(id, [g.playerCompetitor(), ...g.makeOpponents(id === "relay" ? 7 : 1, 40 + k)], { luck: 60 + k, time: "day", running: true }).then((o) => (out = o));
            for (let t = 0; out === undefined && t < 500; t++) {
                await g.advance(1, 1 / 60, false, true);
                if (!g._event) await new Promise((r) => setTimeout(r, 10));
            }
            g.endEvent();
            g.enterMenus();
        }
        return [...new Set(window.__said)];
    }, [id, Number(opt("runs", 2))]);
    const measured = said.filter((s) => MEASURES.test(s));
    if (!measured.length) failed++;
    console.log(`  ${measured.length ? "ok  " : "FAIL"} ${id.padEnd(14)} ${measured.slice(0, 5).join("  ·  ") || `nothing measured in: ${said.slice(0, 8).join("  ·  ")}`}`);
}
for (const e of errors.slice(0, 3)) console.log("  FAIL page error:", e);
await browser.close();
console.log(failed || errors.length ? `${failed} FAILED` : `all ${ids.length} say how much`);
process.exit(failed || errors.length ? 1 : 0);
