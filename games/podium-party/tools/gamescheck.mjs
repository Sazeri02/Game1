// Smoke test for a two-player Summer Games, driven through the menus: a Games cut down to two
// events, played by the bot in both seats, on through results and ceremonies to the
// end-of-Games highlight reel and the final medal table.
//   node tools/gamescheck.mjs [--events longJump,sprint] [--out dir] [--hq]
import { gameURL, launch } from "./browser.mjs";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";

const args = process.argv.slice(2);
const opt = (name, def) => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : def;
};
const quality = args.includes("--hq") ? "" : "&quality=low";
const events = opt("events", "longJump,sprint").split(",");
const out = resolve(opt("out", "tools/out/games"));
mkdirSync(out, { recursive: true });

const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => {
    if (m.type() === "error" && !/404/.test(m.text())) errors.push("console: " + m.text().slice(0, 200));
});
await page.goto(`${gameURL}/?manual=1&bot=2${quality}`, { waitUntil: "domcontentloaded", timeout: 120000 });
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
await press(/^Party$/);
// the join screen: whoever presses first is player 1
await page.keyboard.press("KeyA");
await page.keyboard.press("ArrowLeft");
await press(/^(Everybody ready|Ready, )/);
await press(/Begin the Games/);
const ok = await page.evaluate((ev) => {
    const ch = window.__game.championship;
    if (!ch?.party || ch.field.filter((c) => c.isPlayer).length !== 2) return false;
    ch.events.splice(0, ch.events.length, ...ev);
    // Check the actual cut, including consecutive clips at one venue.
    const g = window.__game;
    window.lighting = [];
    const play = g.replay.playClip.bind(g.replay);
    g.replay.playClip = (clip, ...args) => {
        const swimmers = clip.event === "swim";
        const aquatic = swimmers || clip.event === "dive";
        const kit = aquatic ? "aquatic" : clip.event === "archery" ? "archery" : "track";
        const dressed = clip.take.athletes.every(({ athlete }) =>
            athlete.kitMode === kit && (!aquatic || (athlete.groundY === null && athlete.goggled === swimmers)));
        const ropes = !aquatic || g.pool._ropes.isEnabled() === swimmers;
        window.lighting.push([clip.event, clip.time, g.mood.current, dressed, ropes]);
        return play(clip, ...args);
    };
    return true;
}, events);
console.log(ok ? `two-player Games of ${events.join(", ")}` : "FAIL: the Games did not start with two players");

let reelSeen = false;
let clips = 0;
let final = false;
for (let i = 0; i < 6000 && ok; i++) {
    const st = await page.evaluate(() => {
        const g = window.__game;
        return { ev: !!g._event, reel: !!g.replay.playing && !!g.championship?.reelShown, shown: !!g.championship?.reelShown, clips: g.reel.size, final: document.querySelector(".final .page-title .sub")?.textContent.startsWith("Final medal table") };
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
const cuts = await page.evaluate(() => window.lighting ?? []);
for (const [id, recorded, shown, dressed, ropes] of cuts) {
    if (!dressed) errors.push(id + " lost the event kit during highlights");
    if (!ropes) errors.push(id + " incorrect pool ropes during highlights");
    const fraction = events.indexOf(id) / Math.max(1, events.length - 1);
    const expected = fraction < 0.4 ? "day" : fraction < 0.75 ? "dusk" : "night";
    if (recorded !== expected || shown !== recorded) errors.push(`${id} lighting: expected ${expected}, recorded ${recorded}, played back ${shown}`);
}
if (cuts.length !== Math.min(5, clips)) errors.push(`Only ${cuts.length} of ${Math.min(5, clips)} saved clips were played`);
console.log("Lighting in reel", cuts.map(([id, , time]) => id + " " + time).join(", "));
const title = final ? await page.evaluate(() => document.querySelector(".final .page-title h1")?.textContent ?? "") : "";
console.log(final ? `final table reached: "${title.trim()}"` : "FAIL: the Games did not finish", `| reel ${reelSeen ? "ran" : "DID NOT RUN"} (${clips} clips)`);
console.log(errors.length ? `PAGE ERRORS (${errors.length}):\n  ${errors.slice(0, 6).join("\n  ")}` : "no page errors");
await browser.close();
process.exit(final && reelSeen && !errors.length ? 0 : 1);
