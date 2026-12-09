// Smoke test for a two-player Summer Games, driven through the menus: a Games cut down to two
// events, played by the bot (player 2 idle), on through results and ceremonies to the
// end-of-Games highlight reel and the final medal table.
//   node tools/gamescheck.mjs [--events longJump,sprint] [--out dir]
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";

const args = process.argv.slice(2);
const opt = (name, def) => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : def;
};
const events = opt("events", "longJump,sprint").split(",");
const out = resolve(opt("out", "tools/out/games"));
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--enable-webgl"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => {
    if (m.type() === "error" && !/404/.test(m.text())) errors.push("console: " + m.text().slice(0, 200));
});
await page.goto("http://127.0.0.1:5173/?manual=1&bot=1&quality=low");
await page.waitForFunction(() => window.__game && !document.getElementById("loading"), null, { timeout: 180000 });
await page.evaluate(() => window.__game.audio.unlock());
const adv = (s, render = false) => page.evaluate(([s, r]) => window.__game.advance(s, 1 / 30, r), [s, render]);
// menu buttons animate in and are rebuilt often: find and click them in the page
const has = (re) => page.evaluate((src) => [...document.querySelectorAll("button")].some((b) => new RegExp(src).test(b.textContent.trim())), re.source);
const press = async (re) => {
    for (let i = 0; i < 40; i++) {
        const hit = await page.evaluate((src) => {
            // the newest screen is the last in the DOM (the outgoing one can still be fading)
            const b = [...document.querySelectorAll("button")].filter((b) => new RegExp(src).test(b.textContent.trim())).pop();
            b?.click();
            return !!b;
        }, re.source);
        await adv(0.6);
        if (hit) return;
    }
    console.log("no button", re, await page.evaluate(() => [...document.querySelectorAll("button")].map((b) => b.textContent.trim()).join(" | ")));
};

await adv(3);
await page.keyboard.press("Enter");
await adv(2);
await press(/^Summer Games$/);
await press(/Two-player party/);
await press(/Begin the Games/);
const ok = await page.evaluate((ev) => {
    const ch = window.__game.championship;
    if (!ch?.party || ch.field.filter((c) => c.isPlayer).length !== 2) return false;
    ch.events.splice(0, ch.events.length, ...ev);
    return true;
}, events);
console.log(ok ? `two-player Games of ${events.join(", ")}` : "FAIL: the Games did not start with two players");

let reelSeen = false;
let clips = 0;
let final = false;
for (let i = 0; i < 6000 && ok; i++) {
    const st = await page.evaluate(() => {
        const g = window.__game;
        return { ev: !!g._event, reel: !!g.replay.playing && !!g.championship?.reelShown, shown: !!g.championship?.reelShown, clips: g.reel.size, final: document.body.innerText.includes("Final medal table") };
    });
    clips = Math.max(clips, st.clips);
    if (st.reel && !reelSeen) {
        reelSeen = true;
        for (const [k, t] of [["a", 1.2], ["b", 1.6], ["c", 1.6]]) {
            await adv(t, true);
            await page.screenshot({ path: `${out}/reel-${k}.jpg`, type: "jpeg", quality: 85 });
        }
        console.log("highlight reel running,", st.clips, "clips");
    }
    if (st.final) {
        final = true;
        await adv(0.5, true);
        await page.screenshot({ path: `${out}/final.jpg`, type: "jpeg", quality: 85 });
        break;
    }
    if (!st.ev && (await has(/^Next:|^Continue$/))) {
        await press(/^Next:|^Continue$/);
        continue;
    }
    // the bot plays player 1; Space/Enter tap through cards, the ceremony and the reel's clips
    if (i % 6 === 0 && !st.shown) {
        const k = i % 12 ? "Space" : "Enter";
        await page.keyboard.down(k);
        await adv(0.05);
        await page.keyboard.up(k);
    }
    await adv(0.25);
}
if (!final) console.log("stuck at:", await page.evaluate(() => { const g = window.__game, e = g._event; return JSON.stringify({ event: e?.info?.id, state: e?._state ?? e?._phase, t: e?.time?.toFixed(1), buttons: [...document.querySelectorAll("button")].map((b) => b.textContent.trim()).slice(-6), humans: e?._humans?.map((h) => [h.phase ?? h.finished, h.x ?? h.dist]) }); }));
const title = final ? await page.evaluate(() => document.querySelector(".page-title, h1")?.textContent ?? "") : "";
console.log(final ? `final table reached: "${title.trim()}"` : "FAIL: the Games did not finish", `| reel ${reelSeen ? "ran" : "DID NOT RUN"} (${clips} clips)`);
console.log(errors.length ? `PAGE ERRORS (${errors.length}):\n  ${errors.slice(0, 6).join("\n  ")}` : "no page errors");
await browser.close();
process.exit(final && reelSeen && !errors.length ? 0 : 1);
