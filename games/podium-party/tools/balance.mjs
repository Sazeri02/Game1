// Balance probe: plays events solo with the test bot and prints the bot's mark against the rivals'.
//   node tools/balance.mjs [eventId,...] [--runs 3] [--difficulty normal,legend] [--query greed=2]
import { chromium } from "playwright-core";

const args = process.argv.slice(2);
const opt = (name, def) => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 && args[i + 1] ? args[i + 1] : def;
};
const ids = (args[0] && !args[0].startsWith("--") ? args[0] : "swim,javelin,hammer").split(",");
const runs = Number(opt("runs", 3));
const levels = opt("difficulty", "normal,legend").split(",");
const query = opt("query", "");

const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--enable-webgl"] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.goto(`http://127.0.0.1:5173/?manual=1&bot=1&quality=low${query ? "&" + query : ""}`);
await page.waitForFunction(() => window.__game && !document.getElementById("loading"), null, { timeout: 180000 });

// the attempt in play, as tools/gallery.mjs reads it
const phaseOf = () => {
    const e = window.__game._event;
    if (!e) return "none";
    if (e.offering) return "retake";
    if (e._runners) return e._phase;
    if (e._state && e.constructor.name === "Swimming") return e._state;
    const j = [e._jump, e._throw, e._spin, e._dive, e._shot].find((x) => x && typeof x === "object");
    if (!j) return "none";
    return (j.c ? j.c.isPlayer : !!j.p1) ? j.phase : "rival";
};
const idle = ["none", "wait", "pre", "retake", "done", "rival", "results", "post"];

for (const level of levels) {
    for (const id of ids) {
        const lines = [];
        for (let n = 0; n < runs; n++) {
            await page.evaluate(([ev, level]) => {
                const g = window.__game;
                g.save.data.settings.difficulty = level;
                g.save.data.settings.replays = false;
                window.__res = null;
                g.runEvent(ev, [g.playerCompetitor(), ...g.makeOpponents(7, 99)]).then((o) => (window.__res = o), (e) => (window.__res = { error: String(e) }));
            }, [id, level]);
            // no keys until our event owns the screen: an Enter on the fading title can start a
            // game of its own that replaces it (see partycheck.mjs)
            await page.waitForFunction((ev) => window.__game._event?.info?.id === ev, id, { timeout: 30000 }).catch(() => {});
            let res = null;
            for (let i = 0; i < 1200 && !res; i++) {
                // keys only between attempts (cards, rivals, results): a tap mid-attempt would be a
                // breath, a withdrawal or a release the bot never asked for. A retake is declined.
                const phase = await page.evaluate(phaseOf);
                if (i % 3 === 0 && idle.includes(phase)) {
                    const k = phase === "retake" ? "ArrowRight" : i % 2 ? "Space" : "Enter";
                    await page.keyboard.down(k);
                    await page.evaluate(() => window.__game.advance(0.05, 1 / 30, false));
                    await page.keyboard.up(k);
                }
                await page.evaluate(() => window.__game.advance(0.25, 1 / 30, false));
                res = await page.evaluate(() => {
                    const r = window.__res;
                    if (!r) return null;
                    if (r.error || !r.rows) return { error: r.error ?? "no rows" };
                    const fmt = (v) => (isFinite(v) ? v.toFixed(2) : "x");
                    const me = r.rows.find((x) => x.competitor.isPlayer);
                    const others = r.rows.filter((x) => !x.competitor.isPlayer && isFinite(x.value)).map((x) => x.value);
                    return { me: fmt(me?.value), rank: me?.rank, field: others.slice(0, 3).map(fmt).join(" / ") };
                });
            }
            await page.evaluate(() => { try { window.__game.quitEvent?.(); } catch {} });
            const stuck = res ? "" : `phase ${await page.evaluate(phaseOf)}, screen "${await page.evaluate(() => document.body.innerText.replace(/\s+/g, " ").slice(0, 120))}"`;
            lines.push(res ? (res.error ? `error ${res.error}` : `bot ${res.me} (#${res.rank})  top rivals ${res.field}`) : `did not finish: ${stuck}`);
        }
        console.log(`${level} ${id}${query ? " " + query : ""}:\n  ${lines.join("\n  ")}`);
    }
}
console.log(errors.length ? `PAGE ERRORS: ${errors.slice(0, 3).join(" | ")}` : "no page errors");
await browser.close();
