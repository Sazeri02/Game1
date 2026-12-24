// Stills and clips of the real game for the store page, from a list (tools/lib/shots.mjs), one frame at
// a time: the same picture every time, on any machine, with the game's own sound in step.
//
//   GAME_URL=http://127.0.0.1:4301 node tools/capture.mjs [names...] [--stills | --clips] [--out dir]
//                                                        [--preset ultra] [--draft]
//
// It needs a test build (npm run build:test) being served, and ffmpeg for the clips. --draft is quick and
// small, for looking for the moment. By hand, on a computer that can keep up: open the test build with
// ?capture=1 and use the function keys listed at the bottom of the window.
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { gameURL, launch } from "./lib/harness.mjs";
import { takeTheClock, videoTo, wavOf } from "./lib/film.mjs";
import { SHOTS } from "./lib/shots.mjs";

const args = process.argv.slice(2);
const opt = (name, d) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : d);
const has = (name) => args.includes(`--${name}`);
const names = args.filter((a, i) => !a.startsWith("--") && !["--out", "--preset"].includes(args[i - 1]));
const out = resolve(opt("out", "docs/steam/store"));
const draft = has("draft");
const FPS = draft ? 15 : 60;
const list = SHOTS.filter((s) => (names.length ? names.includes(s.name) : true) && !(has("stills") && s.secs) && !(has("clips") && !s.secs));
if (!list.length) throw new Error("nothing on the list by that name");

/** Chance that decides nothing (sparks, blinks, the crowd) is the same every time too. */
function sameDice() {
    let a = 1976;
    Math.random = () => {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const browser = await launch(["--force-color-profile=srgb"]);
let failed = 0;
for (const s of list) {
    const from = Date.now();
    try {
        await take(s);
        console.log("  ok  ", s.name, `${((Date.now() - from) / 1000).toFixed(0)} s`);
    } catch (e) {
        failed++;
        console.log("  FAIL", s.name, String(e).split("\n")[0]);
    }
}
await browser.close();
process.exit(failed ? 1 : 0);

async function take(s) {
    // a still is drawn at twice the size and printed down, for clean edges
    const dpr = draft ? 0.5 : s.secs ? 1 : 2;
    const context = await browser.newContext({ viewport: s.size ?? { width: 1920, height: 1080 }, deviceScaleFactor: dpr });
    context.setDefaultTimeout(600_000);
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.addInitScript(sameDice);
    await page.goto(`${gameURL}/?manual=1&bot=${s.players > 1 ? s.players : 1}${s.query ? `&${s.query}` : ""}`, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.__game && !document.getElementById("loading"), null, { timeout: 600_000 });
    await page.evaluate(takeTheClock);
    await page.evaluate(
        async ({ s, preset, setup, luck }) => {
            const g = window.__game;
            g.machine.use(preset);
            g.machine.data.resolution = 1;
            g.applyMachine();
            // a career behind it, so that no first-time hint sits on the picture, and nobody called "Player One"
            const p = g.save.data.profile;
            if (p.name === "Player One" || !p.name) p.name = "Robin Vale";
            g.save.data.hints = ["crowd", "retake", "warmup", "circuit"];
            g.brisk = "all";
            window.__s = s;
            await eval(`(${setup})`)(g, s);
            const n = s.players ?? 1;
            g.players = n;
            // (nobody's hands are machines, or four friends would run in step)
            if (n > 1) window.__hands.slop = 0.035;
            if (s.event === "halfTime") g.runShow({ luck, time: s.time ?? "dusk" }).then((o) => (window.__over = o ?? true));
            else if (s.event) {
                const field = window.__field ?? [...g.humans(), ...g.makeOpponents(8 - n, luck)];
                g.runEvent(s.event, field, { luck, time: s.time ?? "day", rain: !!s.rain }).then((o) => (window.__over = o ?? true));
            }
        },
        { s: plain(s), preset: draft ? "low" : opt("preset", s.preset ?? "ultra"), setup: String(s.setup ?? (() => {})), luck: s.luck ?? 1976 }
    );
    /** `n` frames go by; `drawn` ones are drawn (the lens needs a few to settle). */
    const pass = (n, fps, drawn = false) =>
        page.evaluate(
            async ([n, fps, drawn, during]) => {
                const g = window.__game;
                const each = during && eval(`(${during})`);
                for (let i = 0; i < n; i++) {
                    window.__pass(1000 / fps);
                    each?.(g);
                    await g.advance(1 / fps, 1 / fps, drawn, true);
                }
            },
            [n, fps, drawn, s.during ? String(s.during) : null]
        );
    // the curtain comes down and goes up again on the page's clock, which only moves when told to
    for (let i = 0; s.event && !(await page.evaluate(() => !!window.__game._event && !window.__game.ui.wiping)); i++) {
        if (i > 4000) throw new Error(`${s.name}: the event never began`);
        await pass(1, 30);
        await page.waitForTimeout(30);
    }
    // run up to the moment: `at` seconds in, or as soon as `when` says so, and `then` seconds more
    if (s.when) {
        for (let t = 0; ; t += 1 / 30) {
            if (await page.evaluate((f) => !!eval(`(${f})`)(window.__game), String(s.when))) break;
            if (t > (s.limit ?? 120)) throw new Error(`${s.name}: the moment never came`);
            await pass(1, 30);
        }
    }
    await pass(Math.round((s.at ?? 0) * 60), 60);
    await page.evaluate(({ view, orbit, subject, clean }) => {
        const c = window.__capture;
        c.subject = subject ?? null;
        if (orbit) Object.assign(c.orbit, orbit);
        c.view = view ?? "broadcast";
        c.clean = !!clean;
    }, plain(s));
    if (s.prepare) await page.evaluate((f) => eval(`(${f})`)(window.__game), String(s.prepare));
    const png = () => page.screenshot({ type: "png", scale: "device", animations: "allow", caret: "hide" });
    if (!s.secs) {
        await pass(3, 60, true);
        const dir = `${out}/screenshots`;
        mkdirSync(dir, { recursive: true });
        const raw = `${dir}/${s.name}.raw.png`;
        writeFileSync(raw, await png());
        // (a screen-print is mostly flat colour: at this quality the JPEG is a tenth of the PNG and looks the same)
        execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-i", raw, "-vf", `${draft ? "" : "scale=2560:1440:flags=lanczos,"}format=yuvj444p`, "-q:v", "2", `${dir}/${s.name}.jpg`]);
        rmSync(raw);
    } else {
        const dir = `${out}/clips`;
        mkdirSync(dir, { recursive: true });
        const silent = `${dir}/${s.name}.silent.mp4`;
        const video = videoTo(silent, { fps: FPS, crf: draft ? 26 : 14 });
        await page.exposeFunction("__film", async () => {
            await video.write(await png());
        });
        // the sound is made at its own pace, and stands still while each picture is drawn
        const wav = await page.evaluate(
            async ({ secs, fps, rate, during, wavOf, music }) => {
                const g = window.__game;
                g.rate = rate ?? 1;
                const each = during && eval(`(${during})`);
                const lead = 0.5;
                const ctx = new OfflineAudioContext(2, Math.ceil((secs + lead) * 48000), 48000);
                if (music === false) g.audio.volumes.music = 0;
                const frame = async (i) => {
                    window.__pass(1000 / fps);
                    each?.(g);
                    const drawn = i >= lead * fps;
                    await g.advance(1 / fps, 1 / fps, drawn, true);
                    g.audio.band?.schedule(ctx.currentTime + 0.2);
                    if (drawn) await window.__film();
                };
                await g.audio.attachOffline(ctx);
                const all = Array.from({ length: Math.round((secs + lead) * fps) }, (_, i) => ctx.suspend(i / fps).then(async () => {
                    await frame(i);
                    void ctx.resume();
                }));
                const [heard] = await Promise.all([ctx.startRendering(), ...all]);
                const cut = new OfflineAudioContext(2, Math.ceil(secs * 48000), 48000);
                const src = cut.createBufferSource();
                src.buffer = heard;
                src.connect(cut.destination);
                src.start(0, lead);
                return eval(`(${wavOf})`)(await cut.startRendering());
            },
            { secs: s.secs, fps: FPS, rate: s.rate, during: s.during ? String(s.during) : null, wavOf: String(wavOf), music: s.music }
        );
        await video.end();
        const sound = `${dir}/${s.name}.wav`;
        writeFileSync(sound, Buffer.from(wav, "base64"));
        execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-i", silent, "-i", sound, "-c:v", "copy", "-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart", `${dir}/${s.name}.mp4`]);
        rmSync(silent);
        rmSync(sound);
    }
    await context.close();
    if (errors.length) throw new Error(errors.slice(0, 2).join(" | "));
}

/** What of a shot can be handed to the page as it is. */
function plain(s) {
    return Object.fromEntries(Object.entries(s).filter(([, v]) => typeof v !== "function"));
}
