// Captures the commentary booth: boots an event, gets through the intro card and screenshots every
// new caption (Ray's play-by-play, Babs's colour), then fires a few mood lines through the booth.
//   node tools/booth.mjs [eventId] [--hq] [--out tools/out/booth]
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
const args = process.argv.slice(2);
const event = args.find((a) => !a.startsWith("--")) ?? "sprint";
const hq = args.includes("--hq");
const oi = args.indexOf("--out");
const out = resolve(oi >= 0 ? args[oi + 1] : "tools/out/booth");
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({
    executablePath: "/usr/bin/google-chrome",
    headless: true,
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--enable-webgl", "--autoplay-policy=no-user-gesture-required"],
});
const page = await browser.newPage({ viewport: hq ? { width: 1920, height: 1080 } : { width: 1600, height: 900 } });
page.on("pageerror", (e) => console.log("[pageerror]", e.message));
await page.goto(`http://127.0.0.1:5173/?manual=1${hq ? "" : "&quality=low"}`);
await page.waitForFunction(() => window.__game && !document.getElementById("loading"), null, { timeout: 180000 });
await page.evaluate(() => window.__game.audio.unlock());
await page.evaluate((ev) => {
    const g = window.__game;
    g.runEvent(ev, [g.playerCompetitor(), ...g.makeOpponents(7, 1234)]);
}, event);
for (let i = 0; i < 60 && !(await page.evaluate(() => !!window.__game._event)); i++) await page.evaluate(() => window.__game.advance(0.2, 1 / 30, false));
await page.evaluate(() => window.__game.advance(1.5, 1 / 30, false));
const cap = () => page.evaluate(() => document.querySelector(".caption .txt")?.textContent ?? "");
const press = async (key) => {
    await page.keyboard.down(key);
    await page.evaluate(() => window.__game.advance(0.05, 1 / 30, false));
    await page.keyboard.up(key);
};
let shots = 0;
let seen = "";
await press("Space"); // leave the intro card
for (let i = 0; i < 40 && shots < 3; i++) {
    await page.evaluate(() => window.__game.advance(0.5, 1 / 30, false));
    await page.evaluate(() => window.__game.advance(0.1));
    const c = await cap();
    if (c && c !== seen) {
        seen = c;
        await page.waitForTimeout(350);
        const file = `${out}/booth-${++shots}.jpg`;
        await page.screenshot({ path: file, type: "jpeg", quality: 90 });
        console.log("shot", file, JSON.stringify(c), await page.evaluate(() => document.querySelector(".caption .who")?.textContent));
    }
}
// force the mood reactions
const lines = ["Oh dear. 12.40 for Okafor.", "And The Comet hits the front!"];
for (const l of lines) {
    await page.evaluate((t) => { const c = window.__game.commentary; c._colourAt = 0; for (let k = 0; k < 40; k++) { c.clear(); c.say(t, 3, 2.6); if (c._queue.length) break; } }, l);
    await page.evaluate(() => window.__game.advance(3.2, 1 / 30, false));
    await page.evaluate(() => window.__game.advance(0.1));
    await page.waitForTimeout(350);
    const file = `${out}/booth-${++shots}.jpg`;
    await page.screenshot({ path: file, type: "jpeg", quality: 90 });
    console.log("shot", file, JSON.stringify(await cap()), await page.evaluate(() => document.querySelector(".caption .who")?.textContent));
}
await browser.close();
