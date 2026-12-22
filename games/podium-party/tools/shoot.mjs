// Headless playtest + screenshot harness (uses the system Chrome through playwright-core).
//
//   node tools/shoot.mjs <eventId> [--bot] [--hq] [--lean-forever] [--out dir] [--at 3,6,9] [--query &greed=2] [--url http://127.0.0.1:5173]
//   field events (longJump, javelin...): --shots run+2,air+0.4,land+0.3 captures when the player's
//   attempt has been in <phase> for <n> seconds (the bot plays unless you omit --bot)
//   --rshots 1,2.5,4: when the player's broadcast replay starts, capture at those seconds of replay
//   (real time; also prints the playhead, camera mode and playback rate)
//   --hq: 1920x1080 with shadows and ink outlines (for README screenshots); default is fast/low
//   --size 960x540: another viewport (a width under 600 is emulated as a touch phone)
//   --eval "<js>": run in the page once it has booted (window.__game is the game)
//   --time day|dusk|night: the light the event is held in
//   --rain: hold it in the rain (stadium events)
//   --height 0.92: the player's height (the creator's slider runs 0.92-1.08), for short and tall checks
//
// Boots the game with ?manual=1 (deterministic stepping), starts the event with the player
// and seven rivals, steps the simulation and writes a JPEG at each requested second.
// With --bot the built-in test bot plays; without it the harness only watches.
import { gameURL, launch } from "./browser.mjs";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";

const args = process.argv.slice(2);
const event = args.find((a) => !a.startsWith("--")) ?? "sprint";
const opt = (name, def) => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : def;
};
const bot = args.includes("--bot");
const hq = args.includes("--hq");
const out = resolve(opt("out", "tools/out"));
const base = opt("url", gameURL);
const at = opt("at", "2,5,8").split(",").map(Number);
const rshots = opt("rshots", "")
    .split(",")
    .filter(Boolean)
    .map(Number);
mkdirSync(out, { recursive: true });

const browser = await launch();
// --size 960x540 / 390x844: the laptop and phone layouts
const size = opt("size", "");
const [vw, vh] = size ? size.split("x").map(Number) : hq ? [1920, 1080] : [1600, 900];
const page = await browser.newPage({ viewport: { width: vw, height: vh }, ...(vw < 600 ? { isMobile: true, hasTouch: true, deviceScaleFactor: 1 } : {}) });
page.on("console", (m) => {
    if (m.type() === "error" || m.type() === "warning") console.log(`[page ${m.type()}]`, m.text().slice(0, 300));
});
page.on("pageerror", (e) => console.log("[pageerror]", e.message));
await page.goto(`${base}/?manual=1${bot ? "&bot=1" : ""}${hq ? "" : "&quality=low"}${opt("query", "")}`);
await page.waitForFunction(() => window.__game && !document.getElementById("loading"), null, { timeout: 180000 });
console.log("booted");
await page.evaluate(() => window.__game.audio.unlock());

if (opt("eval", "")) await page.evaluate(opt("eval", ""));
const height = Number(opt("height", "0"));
const time = opt("time", "day");
await page.evaluate(async ([ev, height, time, rain]) => {
    const g = window.__game;
    g.__outcome = null;
    const me = g.playerCompetitor();
    if (height) me.appearance = { ...me.appearance, height };
    const field = [me, ...g.makeOpponents(7, 1234)];
    g.runEvent(ev, field, { time, rain }).then((o) => (g.__outcome = o ?? "none"));
}, [event, height, time, args.includes("--rain")]);

for (let i = 0; i < 60 && !(await page.evaluate(() => !!window.__game._event)); i++) await page.evaluate(() => window.__game.advance(0.2, 1 / 30, false));
if (opt("hype", "")) await page.evaluate((h) => window.__game.hype.add(h), Number(opt("hype", "0")));
const isField = !["sprint", "hurdles", "swim", "relay"].includes(event);
if (isField) {
    await fieldMode();
    await browser.close();
    process.exit(0);
}
for (let i = 0; i < 60 && !(await page.evaluate(() => window.__game._event?._runners?.length || window.__game._event?._swimmers?.length)); i++) await page.evaluate(() => window.__game.advance(0.2, 1 / 30, false));
if (args.includes("--lean-forever")) {
    // test: the bot never lets go of LEAN, so it pitches onto its face
    await page.evaluate(() => {
        const me = window.__game._event._runners.find((r) => r.c.isPlayer);
        const bot = me.stride._bot;
        const orig = bot.step.bind(bot);
        bot.step = (r, dt) => ({ ...orig(r, dt), lean: true });
    });
}

// get through the intro card and lane introductions until the gun
const press = async (key) => {
    await page.keyboard.down(key);
    await page.evaluate(() => window.__game.advance(0.05, 1 / 30, false));
    await page.keyboard.up(key);
};
for (let i = 0; i < 160; i++) {
    // the pool has no phase: it starts on the horn
    const phase = await page.evaluate(() => { const e = window.__game._event; return e?._horn >= 0 ? "race" : (e?._phase ?? "none"); });
    if (phase === "race") break;
    await press(i % 2 ? "Space" : "Enter");
    await page.evaluate(() => window.__game.advance(0.4, 1 / 30, false));
}

// then step relative to the gun, writing shots at the requested times
let t = 0;
for (const s of at) {
    await page.evaluate((d) => window.__game.advance(d, 1 / 30, false), Math.max(0, s - t - 0.1));
    await page.evaluate(() => window.__game.advance(0.1));
    t = s;
    const file = `${out}/${event}${size ? "-" + size : ""}${height ? "-h" + height : ""}-${String(s).padStart(2, "0")}.jpg`;
    await page.screenshot({ path: file, type: "jpeg", quality: 88 });
    console.log("shot", file);
}
if (rshots.length) await replayShots(2000);
console.log("band:", await page.evaluate(() => { const a = window.__game.audio; return JSON.stringify({ state: a._ctx?.state, band: a._band?.name, level: +(a._band?.level ?? 0).toFixed(2) }); }));
const info = await page.evaluate(() => {
    const e = window.__game._event;
    return { phase: e?._phase, runners: e?._runners?.map((r) => ({ n: r.c.name, d: +r.dist.toFixed(1), v: +r.speed.toFixed(2), t: +r.time.toFixed(2), me: r.c.isPlayer, f: r.finished })) };
});
console.log(JSON.stringify(info));
await browser.close();

async function fieldMode() {
    const wanted = opt("shots", "run+2,air+0.3,land+0.3")
        .split(",")
        .map((x) => ({ phase: x.split("+")[0], off: Number(x.split("+")[1] ?? 0), done: false }));
    const maxSim = Number(opt("max", "120"));
    const key = (i) => (i % 2 ? "Space" : "Enter");
    let simT = 0;
    let cur = "";
    let inPhase = 0;
    let tap = 0;
    if (rshots.length) wanted.length = 0;
    while (simT < maxSim && (rshots.length || wanted.some((w) => !w.done))) {
        if (rshots.length && (await page.evaluate(() => window.__game.replay.playing))) {
            await replayShots(0);
            return;
        }
        const st = await page.evaluate(() => {
            const e = window.__game._event;
            // (hammer's _shot is its camera method, not an attempt)
            const j = [e?._jump, e?._throw, e?._shot, e?._dive, e?._spin, e?._vault].find((x) => x && typeof x === "object");
            if (e?.offering) return { phase: "retake" };
            if (e?.naming) return { phase: "name" };
            return j && (j.c?.isPlayer ?? j.p1) ? { phase: j.phase, speed: +(j.speed ?? 0).toFixed(2), x: +(j.x ?? 0).toFixed(1), mark: j.mark } : { phase: "none" };
        });
        if (st.phase !== cur) {
            cur = st.phase;
            inPhase = 0;
            console.log(`t=${simT.toFixed(1)} phase=${cur} v=${st.speed ?? ""} x=${st.x ?? ""} mark=${st.mark ?? ""}`);
        }
        for (const w of wanted) {
            if (!w.done && w.phase === cur && inPhase >= w.off) {
                w.done = true;
                await page.evaluate(() => window.__game.advance(0.04));
                const file = `${out}/${event}${size ? "-" + size : ""}${height ? "-h" + height : ""}-${w.phase}-${w.off}.jpg`;
                await page.screenshot({ path: file, type: "jpeg", quality: 88 });
                console.log("shot", file);
            }
        }
        if (cur === "none" || cur === "wait") {
            // click through intro cards / wait for the attempt
            const k = key(tap++);
            await page.keyboard.down(k);
            await page.evaluate(() => window.__game.advance(0.05, 1 / 30, false));
            await page.keyboard.up(k);
            simT += 0.05;
        }
        await page.evaluate(() => window.__game.advance(0.1, 1 / 30, false));
        simT += 0.1;
        inPhase += 0.1;
    }
    const o = await page.evaluate(() => window.__game.__outcome);
    console.log("done at", simT.toFixed(1), JSON.stringify(o)?.slice(0, 200));
}

// waits (up to `budget` steps of 0.1 s) for the replay to begin, then writes the requested shots
async function replayShots(budget) {
    for (let i = 0; i < budget && !(await page.evaluate(() => window.__game.replay.playing)); i++) await page.evaluate(() => window.__game.advance(0.1, 1 / 30, false));
    if (!(await page.evaluate(() => window.__game.replay.playing))) {
        console.log("no replay started");
        return;
    }
    let t = 0;
    for (const s of rshots) {
        await page.evaluate((d) => window.__game.advance(d, 1 / 30, false), Math.max(0, s - t - 0.1));
        await page.evaluate(() => window.__game.advance(0.1, 1 / 30, true));
        t = s;
        await page.waitForTimeout(450);
        const file = `${out}/${event}${height ? "-h" + height : ""}-replay-${String(s).replace(".", "_")}.jpg`;
        await page.screenshot({ path: file, type: "jpeg", quality: 88 });
        const r = await page.evaluate(() => {
            const rp = window.__game.replay;
            return { tp: +rp._tp.toFixed(2), mode: rp._mode, rate: +rp._rate.toFixed(2), from: +rp._from.toFixed(2), to: +rp._to.toFixed(2), playing: rp.playing, f: [rp._f.x, rp._f.y, rp._f.z].map((v) => +v.toFixed(2)), cam: [window.__game.cam.position, window.__game.cam.target].map((v) => [v.x, v.y, v.z].map((n) => +n.toFixed(1))), hips: (() => { const p = rp._req.focus.root.getAbsolutePosition(); return [p.x, p.y, p.z].map((v) => +v.toFixed(2)); })() };
        });
        console.log("rshot", file, JSON.stringify(r));
    }
}
