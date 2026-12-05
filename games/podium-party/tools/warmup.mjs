// Captures an event's warm-up drill: the bot rehearses it (with a little human wobble) and the
// close-up with the ring, then the verdict stamp, get screenshotted.
//   node tools/warmup.mjs [eventId] [--hq] [--shots 1.6,3.4] [--out tools/out/warmup]
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
const args = process.argv.slice(2);
const event = args.find((a) => !a.startsWith("--") && !/^[\d.,]+$/.test(a) && !a.includes("/")) ?? "hammer";
const hq = args.includes("--hq");
const oi = args.indexOf("--out");
const out = resolve(oi >= 0 ? args[oi + 1] : "tools/out/warmup");
const si = args.indexOf("--shots");
const shots = (si >= 0 ? args[si + 1] : "1.2,3.2").split(",").map(Number);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({
    executablePath: "/usr/bin/google-chrome",
    headless: true,
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--enable-webgl", "--autoplay-policy=no-user-gesture-required"],
});
const page = await browser.newPage({ viewport: hq ? { width: 1920, height: 1080 } : { width: 1600, height: 900 } });
page.on("pageerror", (e) => console.log("[pageerror]", e.message));
const nobot = args.includes("--nobot");
const intro = args.includes("--intro");
const skip = args.includes("--skip");
await page.goto(`http://127.0.0.1:5173/?manual=1&${intro ? "bot=0" : nobot ? "warmup=1" : "bot=1&warmup=bot"}${hq ? "" : "&quality=low"}`);
await page.waitForFunction(() => window.__game && !document.getElementById("loading"), null, { timeout: 180000 });
await page.evaluate(() => window.__game.audio.unlock());
await page.evaluate((ev) => {
    const g = window.__game;
    g.runEvent(ev, [g.playerCompetitor(), ...g.makeOpponents(7, 1234)]);
}, event);
const step = (s, render = false) => page.evaluate(([s, r]) => window.__game.advance(s, 1 / 30, r), [s, render]);
if (intro) {
    for (let i = 0; i < 60 && !(await page.evaluate(() => !!document.querySelector(".intro-card"))); i++) await step(0.1);
    await step(0.5, true);
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${out}/${event}-intro.jpg`, type: "jpeg", quality: 90 });
    console.log("intro shot");
    await browser.close();
    process.exit(0);
}
for (let i = 0; i < 120 && !(await page.evaluate(() => !!document.querySelector(".warm-chip"))); i++) await step(0.1);
console.log("warm-up started:", await page.evaluate(() => document.querySelector(".warm-chip")?.textContent));
let t = 0;
if (skip) {
    await step(2.2);
    await page.keyboard.down("Enter");
    await step(0.1);
    await page.keyboard.up("Enter");
    await step(0.5);
    console.log("after skip: chip", await page.evaluate(() => !!document.querySelector(".warm-chip")), "hype", await page.evaluate(() => window.__game.hype.value));
    await browser.close();
    process.exit(0);
}
for (const at of shots) {
    await step(at - t);
    t = at;
    await step(0.03, true);
    await page.waitForTimeout(700);
    const file = `${out}/${event}-warmup-${at}.jpg`;
    await page.screenshot({ path: file, type: "jpeg", quality: 90 });
    console.log("shot", file, JSON.stringify(await page.evaluate(() => document.querySelector(".ring-meter text")?.textContent ?? "")));
}
// run it out and catch the verdict
for (let i = 0; i < 400 && (await page.evaluate(() => !!document.querySelector(".warm-chip"))); i++) await step(0.1);
await step(0.15, true);
await page.waitForTimeout(450);
const verdict = await page.evaluate(() => document.querySelector(".callout")?.textContent ?? "");
await page.screenshot({ path: `${out}/${event}-warmup-verdict.jpg`, type: "jpeg", quality: 90 });
console.log("verdict:", JSON.stringify(verdict), "hype:", await page.evaluate(() => window.__game.hype.value));
await browser.close();
