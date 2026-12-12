// Renders the house band offline (no speakers needed) and reports levels, plus a spectrogram image.
//
//   node tools/render-band.mjs <theme> [--level 0.2,0.6,0.95] [--bars 8] [--night 0..1] [--out tools/out]
//
// For each level the theme is rendered for N bars; prints peak / RMS per bar and writes
// <theme>-spectrogram.png (time across, frequency up, one row of panels per level).
import { gameURL, launch } from "./browser.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const args = process.argv.slice(2);
const theme = args.find((a) => !a.startsWith("--")) ?? "sprint";
const opt = (n, d) => {
    const i = args.indexOf(`--${n}`);
    return i >= 0 && args[i + 1] ? args[i + 1] : d;
};
const levels = opt("level", "0.2,0.6,0.95").split(",").map(Number);
const bars = Number(opt("bars", "8"));
const night = Number(opt("night", "0"));
const out = resolve(opt("out", "tools/out"));
mkdirSync(out, { recursive: true });

const browser = await launch();
const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
page.on("pageerror", (e) => console.log("[pageerror]", e.message));
// Keep Vite's reload client out of long offline renders while the game is being edited.
await page.route("**/audio-test", (route) => route.fulfill({ contentType: "text/html", body: "<!doctype html>" }));
await page.goto(`${gameURL}/audio-test`);
const res = await page.evaluate(
    async ({ theme, levels, bars, night }) => {
        const { Band, scoreTempo } = await import("/src/core/band.ts");
        const sr = 22050;
        const panels = [];
        const stats = [];
        const secs = (60 / scoreTempo(theme)) * 4 * bars + 1;
        // Use the entire Hann window for each bin. Skipping samples would
        // mirror frequencies above 5.5 kHz into the lower half of the panel.
        const W = 640, H = 160, N = 512;
        const bins = Array.from({ length: H }, (_, y) => {
            const phase = Math.PI * (y / H) ** 2;
            const cos = new Float32Array(N), sin = new Float32Array(N);
            for (let n = 0; n < N; n++) {
                const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * n) / N);
                cos[n] = w * Math.cos(phase * n);
                sin[n] = w * Math.sin(phase * n);
            }
            return { cos, sin };
        });
        for (const lv of levels) {
            const ctx = new OfflineAudioContext(1, Math.ceil(sr * secs), sr);
            const master = ctx.createGain();
            master.gain.value = 0.55 * 0.5;
            master.connect(ctx.destination);
            const band = new Band(ctx, master);
            band.setNight(night);
            band.start(theme, 0);
            band.target = band.level = lv;
            band.setHype = () => {};
            band.schedule(1.25);
            const next = [];
            for (let t = 1; t < secs - 0.01; t++) {
                next.push(ctx.suspend(t).then(() => {
                    band.schedule(Math.min(secs, t + 1.25));
                    return ctx.resume();
                }));
            }
            const [buf] = await Promise.all([ctx.startRendering(), ...next]);
            const d = buf.getChannelData(0);
            let peak = 0;
            let sum = 0;
            for (let i = 0; i < d.length; i++) {
                peak = Math.max(peak, Math.abs(d[i]));
                sum += d[i] * d[i];
            }
            stats.push({ level: lv, secs: +secs.toFixed(1), peak: +peak.toFixed(3), rms: +Math.sqrt(sum / d.length).toFixed(4), silent: peak < 0.001 });
            // spectrogram
            const cv = document.createElement("canvas");
            cv.width = W; cv.height = H;
            const c2 = cv.getContext("2d");
            c2.fillStyle = "#111"; c2.fillRect(0, 0, W, H);
            const hop = Math.floor((d.length - N) / W);
            for (let x = 0; x < W; x++) {
                const o = x * hop;
                for (let y = 0; y < H; y++) {
                    const { cos, sin } = bins[y];
                    let re = 0, im = 0;
                    for (let n = 0; n < N; n++) {
                        re += d[o + n] * cos[n];
                        im -= d[o + n] * sin[n];
                    }
                    const m = Math.min(1, Math.sqrt(re * re + im * im) * 0.125);
                    const v = Math.pow(m, 0.5);
                    c2.fillStyle = `rgb(${Math.round(255 * v)},${Math.round(160 * v * v)},${Math.round(60 * (1 - v))})`;
                    c2.fillRect(x, H - 1 - y, 1, 1);
                }
            }
            panels.push(cv.toDataURL("image/png"));
        }
        return { stats, panels };
    },
    { theme, levels, bars, night }
);
for (const s of res.stats) console.log(JSON.stringify(s));
const comp = await page.evaluate(async (panels) => {
    const imgs = await Promise.all(panels.map((p) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = p; })));
    const cv = document.createElement("canvas");
    cv.width = 640; cv.height = 168 * imgs.length;
    const c = cv.getContext("2d");
    c.fillStyle = "#000"; c.fillRect(0, 0, cv.width, cv.height);
    imgs.forEach((im, i) => c.drawImage(im, 0, i * 168));
    return cv.toDataURL("image/png");
}, res.panels);
writeFileSync(`${out}/${theme}-spectrogram.png`, Buffer.from(comp.split(",")[1], "base64"));
console.log("wrote", `${out}/${theme}-spectrogram.png`);
await browser.close();
