// Screenshots the dev character lineup (dev/lineup.html) through the real renderer.
//   node tools/lineup.mjs "n=5&view=close" out.jpg [width height]
import { gameURL, launch } from "./browser.mjs";
const q = process.argv[2] ?? "n=6";
const file = process.argv[3] ?? "tools/out/lineup.jpg";
const w = +(process.argv[4] ?? 1600);
const hgt = +(process.argv[5] ?? 900);
const browser = await launch();
const page = await browser.newPage({ viewport: { width: w, height: hgt } });
page.on("pageerror", (e) => console.log("[pageerror]", e.message));
page.on("console", (m) => m.type() === "error" && !/404/.test(m.text()) && console.log("[err]", m.text().slice(0, 300)));
await page.goto(`${gameURL}/dev/lineup.html?${q}`);
await page.waitForFunction(() => window.__ready, null, { timeout: 180000 });
await page.waitForTimeout(1500);
await page.screenshot({ path: file, type: "jpeg", quality: 90 });
console.log("shot", file);
await browser.close();
