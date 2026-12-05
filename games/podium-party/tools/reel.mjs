// Plays several events as a Summer Games would (the bot plays), then runs the end-of-Games
// highlight reel and photographs it.
//
//   node tools/reel.mjs longJump,swim,dive [--hq] [--out dir] [--every 2.5] [--max 80]
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";

const args = process.argv.slice(2);
const ids = (args.find((a) => !a.startsWith("--")) ?? "longJump,swim,dive").split(",");
const opt = (name, def) => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : def;
};
const hq = args.includes("--hq");
const out = resolve(opt("out", "tools/out/reel"));
const every = Number(opt("every", "2.5"));
const maxReel = Number(opt("max", "80"));
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({
    executablePath: "/usr/bin/google-chrome",
    headless: true,
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--enable-webgl", "--autoplay-policy=no-user-gesture-required"],
});
const page = await browser.newPage({ viewport: hq ? { width: 1920, height: 1080 } : { width: 1600, height: 900 } });
page.on("console", (m) => {
    if (m.type() === "error") console.log("[page error]", m.text().slice(0, 300));
});
page.on("pageerror", (e) => console.log("[pageerror]", e.message));
await page.goto(`http://127.0.0.1:5173/?manual=1&bot=1${hq ? "" : "&quality=low"}`);
await page.waitForFunction(() => window.__game && !document.getElementById("loading"), null, { timeout: 180000 });
await page.evaluate(() => window.__game.audio.unlock());
await page.evaluate(() => {
    const g = window.__game;
    g.championship = { index: 0 };
    g.reel.clear();
    g.__field = [g.playerCompetitor(), ...g.makeOpponents(7, 1234)];
});

for (const id of ids) {
    await page.evaluate(
        (ev) => {
            const g = window.__game;
            g.__outcome = null;
            g.runEvent(ev, g.__field).then((o) => (g.__outcome = o ?? "none"));
        },
        id
    );
    let t = 0;
    while (t < 400 && !(await page.evaluate(() => window.__game.__outcome))) {
        await page.keyboard.down("Space");
        await page.evaluate(() => window.__game.advance(0.1, 1 / 30, false));
        await page.keyboard.up("Space");
        await page.evaluate(() => window.__game.advance(0.2, 1 / 30, false));
        t += 0.3;
    }
    await page.evaluate(() => window.__game.endEvent());
    console.log(id, "done after", t.toFixed(0), "s; clips kept:", await page.evaluate(() => window.__game.reel.size));
}

console.log("reel scores:", await page.evaluate(() => Array.from(window.__game.reel._clips.values()).map((c) => `${c.event}:${c.score.toFixed(2)}:${c.take.frames.length}f`).join(" ")));
await page.evaluate(() => {
    const g = window.__game;
    g.__reelDone = false;
    g.reel.run(g).then(() => (g.__reelDone = true));
});
let n = 0;
for (let t = 0; t < maxReel; t += every) {
    for (let k = 0; k < every / 0.5; k++) {
        await page.evaluate(() => window.__game.advance(0.5, 1 / 30, false));
        await page.waitForTimeout(40);
    }
    if (await page.evaluate(() => window.__game.__reelDone)) break;
    await page.evaluate(() => window.__game.advance(0.1, 1 / 30, true));
    await page.waitForTimeout(450);
    const info = await page.evaluate(() => ({ venue: window.__game.venue, playing: window.__game.replay.playing, bug: document.querySelector(".rp-bug b")?.textContent, title: document.querySelector(".rp-title")?.textContent }));
    const file = `${out}/reel-${String(++n).padStart(2, "0")}.jpg`;
    await page.screenshot({ path: file, type: "jpeg", quality: 88 });
    console.log("shot", file, JSON.stringify(info));
}
console.log("reel done:", await page.evaluate(() => window.__game.__reelDone));
await browser.close();
