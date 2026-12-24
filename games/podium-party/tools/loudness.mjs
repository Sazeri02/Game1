// Measures the game's mix the way a broadcaster would: ITU-R BS.1770-4 integrated loudness (K-weighted,
// gated, LUFS), short-term maximum, sample peak and 4x-oversampled true peak.
//
//   node tools/loudness.mjs [--themes sprint,swim,...] [--secs 24] [--hype 0.4] [--night 0..1] [--circuit] [--wav tools/out]
//
// Each scene is the real AudioSystem (the same master chain, trim, compressor and limiter as the game)
// rendered into a 48 kHz OfflineAudioContext at the default volumes: the event's house band at the
// given hype, the crowd bed, and a scripted run of effects (footsteps, booth chatter, cheers, hits).
// Needs the dev server (npm run dev) on 127.0.0.1:5173.
import { gameURL, launch } from "./browser.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const args = process.argv.slice(2);
const opt = (n, d) => {
    const i = args.indexOf(`--${n}`);
    return i >= 0 && args[i + 1] ? args[i + 1] : d;
};
const themes = opt("themes", "sprint,hurdles,longJump,javelin,swim,hammer,dive,archery,relay,highlights").split(",");
const secs = Number(opt("secs", "24"));
const hype = Number(opt("hype", "0.4"));
const night = Number(opt("night", "0"));
const circuit = args.includes("--circuit");
/** Extra trim (dB) on top of MIX_TRIM, to try a normalisation before committing it. */
const trim = Number(opt("trim", "0"));
/** Isolate one part of the scene: band | crowd | sfx | booth | all. */
const part = opt("part", "all");
const wav = opt("wav", null);
if (wav) mkdirSync(wav, { recursive: true });

const browser = await launch();
const page = await browser.newPage({ viewport: { width: 640, height: 480 } });
page.on("pageerror", (e) => console.log("[pageerror]", e.message));
// Keep Vite's reload client out of long offline renders while the game is being edited.
await page.route("**/audio-test", (route) => route.fulfill({ contentType: "text/html", body: "<!doctype html>" }));
await page.goto(`${gameURL}/audio-test`);
if (wav) await page.exposeFunction("saveAudio", (theme, data) => writeFileSync(join(wav, theme + ".wav"), Buffer.from(data, "base64")));
const rows = await page.evaluate(
    async ({ themes, secs, hype, trim, part, night, circuit }) => {
        const { AudioSystem } = await import("/src/core/audio.ts");
        const SR = 48000;
        const save = (theme, buffer) => {
            const channels = [buffer.getChannelData(0), buffer.getChannelData(1)];
            const bytes = new Uint8Array(44 + buffer.length * 4);
            const header = new DataView(bytes.buffer);
            const fourcc = (i, s) => bytes.set(new TextEncoder().encode(s), i);
            fourcc(0, "RIFF");
            header.setUint32(4, bytes.length - 8, true);
            fourcc(8, "WAVEfmt ");
            header.setUint32(16, 16, true);
            header.setUint16(20, 1, true);
            header.setUint16(22, 2, true);
            header.setUint32(24, SR, true);
            header.setUint32(28, SR * 4, true);
            header.setUint16(32, 4, true);
            header.setUint16(34, 16, true);
            fourcc(36, "data");
            header.setUint32(40, bytes.length - 44, true);
            for (let i = 0; i < buffer.length; i++) {
                for (let c = 0; c < 2; c++) header.setInt16(44 + 4 * i + 2 * c, Math.round(channels[c][i] * 32767), true);
            }
            let raw = "";
            for (let i = 0; i < bytes.length; i += 16384) raw += String.fromCharCode(...bytes.subarray(i, i + 16384));
            return window.saveAudio(theme, btoa(raw));
        };
        // ---- BS.1770-4: K-weighting (48 kHz coefficients), 400 ms blocks, 75 % overlap, gates
        const biquad = (x, b, a) => {
            const y = new Float32Array(x.length);
            let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
            for (let i = 0; i < x.length; i++) {
                const v = b[0] * x[i] + b[1] * x1 + b[2] * x2 - a[1] * y1 - a[2] * y2;
                x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v;
            }
            return y;
        };
        const kw = (x) => biquad(biquad(x, [1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, 0.73248077421585]), [1, -2, 1], [1, -1.99004745483398, 0.99007225036621]);
        const measure = (chans) => {
            const k = chans.map(kw);
            const blk = Math.round(0.4 * SR), hop = Math.round(0.1 * SR);
            const ms = [];
            for (let o = 0; o + blk <= k[0].length; o += hop) {
                let z = 0;
                for (const c of k) { let s = 0; for (let i = o; i < o + blk; i++) s += c[i] * c[i]; z += s / blk; }
                ms.push(z);
            }
            const L = (z) => -0.691 + 10 * Math.log10(Math.max(1e-12, z));
            const abs = ms.filter((z) => L(z) > -70);
            const mean = (a) => a.reduce((s, v) => s + v, 0) / Math.max(1, a.length);
            const rel = L(mean(abs)) - 10;
            const gated = abs.filter((z) => L(z) > rel);
            // short-term (3 s) maximum
            let st = -Infinity;
            const per = Math.round(3 / 0.1);
            for (let i = 0; i + per <= ms.length; i += 1) st = Math.max(st, L(mean(ms.slice(i, i + per))));
            // sample peak and a 4x-oversampled true peak (windowed-sinc interpolation)
            let sp = 0, tp = 0, spAt = 0;
            const taps = 16;
            const phases = [0.25, 0.5, 0.75].map((d) => Float64Array.from({ length: taps * 2 }, (_, i) => {
                const x = Math.PI * (i - taps + 1 - d);
                return (Math.sin(x) / x) * (0.5 + 0.5 * Math.cos(x / taps));
            }));
            for (const c of chans) {
                for (let i = 0; i < c.length; i++) {
                    const a = Math.abs(c[i]);
                    if (a > sp) { sp = a; spAt = i / SR; }
                    if (a > tp) tp = a;
                    if (a < 0.5) continue; // only look between samples near the top
                    for (const weights of phases) {
                        let s = 0;
                        for (let t = -taps + 1; t <= taps; t++) {
                            const j = i + t;
                            if (j < 0 || j >= c.length) continue;
                            s += c[j] * weights[t + taps - 1];
                        }
                        if (Math.abs(s) > tp) tp = Math.abs(s);
                    }
                }
            }
            const db = (v) => 20 * Math.log10(Math.max(1e-9, v));
            return { lufs: +L(mean(gated)).toFixed(1), stMax: +st.toFixed(1), peak: +db(sp).toFixed(2), truePeak: +db(tp).toFixed(2), peakAt: +spAt.toFixed(3) };
        };
        const out = [];
        for (const theme of themes) {
            const ctx = new OfflineAudioContext(2, Math.ceil(SR * secs), SR);
            const audio = new AudioSystem();
            const studio = ["menu", "results", "ceremony", "finale"].includes(theme);
            audio.setNight(night);
            audio.setVenue(["swim", "dive"].includes(theme) ? "pool" : "stadium");
            if (studio) audio.playMusic(theme);
            else audio.playBand(theme);
            await audio.attachOffline(ctx);
            audio._bus.input.gain.value *= Math.pow(10, trim / 20);
            const crowd = studio || theme === "archery" ? 0.15 : 0.45;
            audio.setCrowd(part === "all" || part === "crowd" ? crowd : 0, 0.01);
            const band = audio.band;
            audio.setBandHype(hype, false);
            band.level = band.target;

            const script = [];
            const cue = (kind, time, fn) => {
                if (time > 0 && time < secs - 0.01 && (part === "all" || part === kind)) script.push([time, fn]);
            };
            // Feed the score in short windows as the game does. A full 32-bar
            // render otherwise queues several thousand simultaneous silent nodes.
            if (part === "all" || part === "band") {
                band.schedule(Math.min(secs, 1.25));
                for (let t = 1; t < secs; t++) cue("band", t, () => band.schedule(Math.min(secs, t + 1.25)));
            }
            if (circuit) {
                ["pick", "win", "miss", "final"].forEach((key, i) => {
                    const t = 0.7 + i * 1.8;
                    cue("sfx", t, () => {
                        // The final fanfare doubles the first bar as the circuit
                        // returns from results to the menu.
                        if (theme === "menu" && part === "all" && (key === "win" || key === "final")) {
                            audio.playMusic(key === "win" ? "results" : "menu");
                            band.schedule(Math.min(secs, t + 1.25));
                        }
                        audio.circuitCue(key);
                    });
                });
            }
            const lines = ["That's a lovely start!", "Here comes the Diesel!", "Oh, that's lovely. I hate it.", "The crowd are on their feet!"];
            if (!studio) {
                for (let t = 2, i = 0; t < secs - 1; t += 4.2, i++) {
                    const line = lines[i % lines.length];
                    const voice = i % 2 ? "babs" : "ray";
                    cue("booth", t, () => audio.mumble(voice, line));
                }
                for (let t = 5; t < secs - 1; t += 7) {
                    cue("crowd", t, () => audio.cheer(1, 2.5));
                    if (part === "all") cue("band", t, () => audio.bandHit());
                }
                for (let t = 3; t < secs - 1; t += 2.5) cue("sfx", t, () => audio.blip(1.2));
                if (theme === "swim") {
                    cue("sfx", 0.5, () => audio.horn());
                    cue("sfx", 1.25, () => { audio.splash(0.6); audio.submerge(true); });
                    cue("sfx", 2.4, () => audio.submerge(false));
                    for (let i = 0; 2.8 + i * 0.54 < secs; i++) {
                        const side = i % 2 ? "left" : "right";
                        cue("sfx", 2.8 + i * 0.54, () => { audio.tock(); audio.stroke(1, side); });
                        if (i % 8 === 6) cue("sfx", 3 + i * 0.54, () => audio.breathe(true));
                    }
                } else if (theme === "dive") {
                    cue("sfx", 1.1, () => audio.whoosh(1.1, 0.4));
                    cue("sfx", 2.2, () => audio.swish(1.3));
                    cue("sfx", 2.74, () => audio.open());
                    cue("sfx", 3.2, () => audio.splash(0.25));
                    cue("sfx", 9.2, () => { audio.splash(1); audio.thud(); });
                } else if (theme === "archery") {
                    for (let t = 1; t < secs; t += 0.85) {
                        cue("sfx", t, () => audio.thud(0.24));
                        cue("sfx", t + 0.255, () => audio.thud(0.12));
                    }
                    cue("sfx", 4.1, () => audio.twang());
                    cue("sfx", 4.8, () => audio.thunk());
                } else if (theme === "hammer") {
                    for (let t = 1; t < 4; t += 0.48) {
                        const v = t / 4;
                        cue("sfx", t, () => { audio.swish(v); audio.turn(v); });
                    }
                    cue("sfx", 4, () => audio.whoosh(1.2, 0.5));
                    cue("sfx", 6, () => audio.thud(0.9));
                } else {
                    if (["sprint", "hurdles", "relay"].includes(theme)) cue("sfx", 0.6, () => audio.gun());
                    const run = theme === "longJump" || theme === "javelin" ? 3.5 : secs - 1;
                    for (let t = 1; t < run; t += 0.29) cue("sfx", t, () => audio.step(0.9));
                    if (theme === "longJump") {
                        cue("sfx", 3.54, () => audio.thud(0.4));
                        cue("sfx", 4.2, () => audio.whoosh(0.9, 0.3));
                        cue("sfx", 5, () => audio.sand());
                    }
                    if (theme === "javelin") {
                        cue("sfx", 3.54, () => audio.whoosh(1.6, 0.5));
                        cue("sfx", 5, () => audio.thunk());
                    }
                    if (theme === "hurdles") cue("sfx", 3.4, () => audio.clank());
                }
                cue("sfx", secs * 0.6, () => { audio.impact("medium"); audio.fanfare("short"); });
                cue("crowd", secs * 0.77, () => audio.applause(2));
            }
            // suspend points must sit on a render quantum (128 frames): merge cues that share one
            const at = new Map();
            script.forEach(([t, fn]) => {
                const q = Math.round((t * SR) / 128) / (SR / 128);
                if (!at.has(q)) at.set(q, []);
                at.get(q).push(fn);
            });
            const pending = [...at].map(([q, fns]) => ctx.suspend(q).then(() => {
                for (const f of fns) f();
                return ctx.resume();
            }));
            const [buf] = await Promise.all([ctx.startRendering(), ...pending]);
            if (window.saveAudio) await save(theme, buf);
            out.push({ theme, ...measure([buf.getChannelData(0), buf.getChannelData(1)]) });
        }
        return out;
    },
    { themes, secs, hype, trim, part, night, circuit }
);
let sum = 0;
for (const r of rows) {
    console.log(`${r.theme.padEnd(11)} ${String(r.lufs).padStart(6)} LUFS   short-term max ${String(r.stMax).padStart(6)}   peak ${String(r.peak).padStart(6)} dBFS   true peak ${String(r.truePeak).padStart(6)} dBTP   (peak at ${r.peakAt} s)`);
    sum += r.lufs;
}
console.log(`mean ${(sum / rows.length).toFixed(1)} LUFS (target -14)`);
await browser.close();
