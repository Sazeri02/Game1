// Captures the "Elsewhere" cutaway card: runs a field event with the bot, makes every simulated
// rival with a personality bust, and screenshots the first cards that appear.
//   node tools/cutaway.mjs [eventId] [--hq] [--out tools/out/cutaway]
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
const args = process.argv.slice(2);
const event = args.find((a) => !a.startsWith("--")) ?? "javelin";
const hq = args.includes("--hq");
const oi = args.indexOf("--out");
const out = resolve(oi >= 0 ? args[oi + 1] : "tools/out/cutaway");
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({
    executablePath: "/usr/bin/google-chrome",
    headless: true,
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--enable-webgl", "--autoplay-policy=no-user-gesture-required"],
});
const page = await browser.newPage({ viewport: hq ? { width: 1920, height: 1080 } : { width: 1600, height: 900 } });
page.on("pageerror", (e) => console.log("[pageerror]", e.message));
await page.goto(`http://127.0.0.1:5173/?manual=1&bot=1${hq ? "" : "&quality=low"}`);
await page.waitForFunction(() => window.__game && !document.getElementById("loading"), null, { timeout: 180000 });
await page.evaluate(() => window.__game.audio.unlock());
await page.evaluate((ev) => {
    const g = window.__game;
    g.runEvent(ev, [g.playerCompetitor(), ...g.makeOpponents(7, 1234)]);
}, event);
for (let i = 0; i < 60 && !(await page.evaluate(() => !!window.__game._event)); i++) await page.evaluate(() => window.__game.advance(0.2, 1 / 30, false));
await page.evaluate(() => {
    const ev = window.__game._event;
    const orig = ev.simulate.bind(ev);
    ev.simulate = (c) => (c.rival ? NaN : orig(c));
});
await page.evaluate(() => {
    // the harness steps game time much faster than wall time: keep cards up long enough to photograph
    const hud = window.__game.hud;
    const orig = hud.cutaway.bind(hud);
    hud.cutaway = (a, b, c, d, e) => orig(a, b, c, d, e, 8000);
});
const press = async (key) => {
    await page.keyboard.down(key);
    await page.evaluate(() => window.__game.advance(0.05, 1 / 30, false));
    await page.keyboard.up(key);
};
let shots = 0;
let last = "";
for (let i = 0; i < 400 && shots < 2; i++) {
    if (i % 6 === 0) await press(i % 12 ? "Space" : "Enter");
    await page.evaluate(() => window.__game.advance(0.25, 1 / 30, false));
    const t = await page.evaluate(() => document.querySelector(".cutaway")?.textContent ?? "");
    if (t && t !== last) {
        last = t;
        const t0 = Date.now();
        const info0 = await page.evaluate(() => { const e = document.querySelector(".cutaway"); return e ? e.className : "gone"; });
        await page.evaluate(() => window.__game.advance(0.03));
        const info1 = await page.evaluate(() => { const e = document.querySelector(".cutaway"); return e ? e.className : "gone"; });
        console.log("states", info0, info1, Date.now() - t0, "ms");
        await page.waitForTimeout(600);
        const file = `${out}/cutaway-${++shots}.jpg`;
        await page.screenshot({ path: file, type: "jpeg", quality: 90 });
        console.log("shot", file, JSON.stringify(t), JSON.stringify(await page.evaluate(() => { const e = document.querySelector(".cutaway"); if (!e) return "gone"; const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return { x: r.x, y: r.y, w: r.width, h: r.height, op: cs.opacity, disp: cs.display, pos: cs.position, cls: e.className }; })));
    }
}
console.log("done, shots:", shots);
await browser.close();
