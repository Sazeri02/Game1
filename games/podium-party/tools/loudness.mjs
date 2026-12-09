// Measures the game's mix the way a broadcaster would: ITU-R BS.1770-4 integrated loudness (K-weighted,
// gated, LUFS), short-term maximum, sample peak and 4x-oversampled true peak.
//
//   node tools/loudness.mjs [--themes sprint,swim,...] [--secs 24] [--hype 0.4]
//
// Each scene is the real AudioSystem (the same master chain, trim, compressor and limiter as the game)
// rendered into a 48 kHz OfflineAudioContext at the default volumes: the event's house band at the
// given hype, the crowd bed, and a scripted run of effects (footsteps, booth chatter, cheers, hits).
// Needs the dev server (npm run dev) on 127.0.0.1:5173.
import { chromium } from "playwright-core";

const args = process.argv.slice(2);
const opt = (n, d) => {
    const i = args.indexOf(`--${n}`);
    return i >= 0 && args[i + 1] ? args[i + 1] : d;
};
const themes = opt("themes", "sprint,hurdles,longJump,javelin,swim,hammer,dive,archery,highlights").split(",");
const secs = Number(opt("secs", "24"));
const hype = Number(opt("hype", "0.4"));
/** Extra trim (dB) on top of MIX_TRIM, to try a normalisation before committing it. */
const trim = Number(opt("trim", "0"));
/** Isolate one part of the scene: band | crowd | sfx | booth | all. */
const part = opt("part", "all");

const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage({ viewport: { width: 640, height: 480 } });
page.on("pageerror", (e) => console.log("[pageerror]", e.message));
await page.goto("http://127.0.0.1:5173/dev/icons.html").catch(() => {});
// the dev server reloads the page when a source file changes under it: settle, then retry
const evaluate = async (fn, arg) => {
    for (let i = 0; ; i++) {
        try {
            await page.waitForLoadState("load");
            return await page.evaluate(fn, arg);
        } catch (e) {
            if (i >= 3 || !/context was destroyed|navigation/i.test(String(e))) throw e;
            await page.waitForTimeout(1500);
        }
    }
};
const rows = await evaluate(
    async ({ themes, secs, hype, trim, part }) => {
        const { AudioSystem } = await import("/src/core/audio.ts");
        const SR = 48000;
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
            for (const c of chans) {
                for (let i = 0; i < c.length; i++) {
                    const a = Math.abs(c[i]);
                    if (a > sp) { sp = a; spAt = i / SR; }
                    if (a > tp) tp = a;
                    if (a < 0.5) continue; // only look between samples near the top
                    for (let f = 1; f < 4; f++) {
                        const d = f / 4;
                        let s = 0;
                        for (let t = -taps + 1; t <= taps; t++) {
                            const j = i + t;
                            if (j < 0 || j >= c.length) continue;
                            const xx = t - d;
                            const sinc = Math.abs(xx) < 1e-9 ? 1 : Math.sin(Math.PI * xx) / (Math.PI * xx);
                            const w = 0.5 + 0.5 * Math.cos((Math.PI * xx) / taps);
                            s += c[j] * sinc * w;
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
            audio.volumes = { master: 1, music: 0.55, sfx: 0.9 };
            await audio.attachOffline(ctx);
            audio._bus.input.gain.value *= Math.pow(10, trim / 20);
            audio.setCrowd(part === "all" || part === "crowd" ? (theme === "archery" ? 0.15 : 0.45) : 0, 0.01);
            const band = audio.band;
            band.start(theme, 0);
            band.setHype(hype, false);
            band.level = band.target;
            if (part === "all" || part === "band") band.schedule(secs);
            // a scripted stretch of an event: run-up footsteps, the booth, a hit, a cheer, a big moment
            const lines = ["And they're away, a lovely start from the inside lane!", "Here comes the Diesel!", "Oh, that's lovely. I hate it.", "That's a stunning effort, the crowd are on their feet!"];
            const script = [];
            for (let t = 1; t < secs - 1; t += 0.29) script.push([t, (a) => a.step(0.9)]);
            for (let t = 2; t < secs - 1; t += 4.2) script.push([t, (a, i) => a.mumble(i % 2 ? "babs" : "ray", lines[i % lines.length])]);
            for (let t = 5; t < secs - 1; t += 7) script.push([t, (a) => (a.cheer(1, 2.5), a.bandHit())]);
            for (let t = 3; t < secs - 1; t += 2.5) script.push([t, (a) => a.blip(1.2)]);
            script.push([secs * 0.6, (a) => (a.gun(), a.fanfare("short"))]);
            if (part !== "all") for (let i = script.length - 1; i >= 0; i--) {
                const src = String(script[i][1]);
                const kind = /mumble/.test(src) ? "booth" : /cheer/.test(src) ? "crowd" : "sfx";
                if (kind !== part) script.splice(i, 1);
            }
            // suspend points must sit on a render quantum (128 frames): merge cues that share one
            const at = new Map();
            script.forEach(([t, fn], i) => {
                const q = Math.round((t * SR) / 128) / (SR / 128);
                if (!at.has(q)) at.set(q, []);
                at.get(q).push(() => fn(audio, i));
            });
            for (const [q, fns] of at) ctx.suspend(q).then(() => { for (const f of fns) f(); ctx.resume(); });
            const buf = await ctx.startRendering();
            out.push({ theme, ...measure([buf.getChannelData(0), buf.getChannelData(1)]) });
        }
        return out;
    },
    { themes, secs, hype, trim, part }
);
let sum = 0;
for (const r of rows) {
    console.log(`${r.theme.padEnd(11)} ${String(r.lufs).padStart(6)} LUFS   short-term max ${String(r.stMax).padStart(6)}   peak ${String(r.peak).padStart(6)} dBFS   true peak ${String(r.truePeak).padStart(6)} dBTP   (peak at ${r.peakAt} s)`);
    sum += r.lufs;
}
console.log(`mean ${(sum / rows.length).toFixed(1)} LUFS (target -14)`);
await browser.close();
