// Renders the house band offline (no speakers needed) and reports levels, plus a spectrogram image.
//
//   node tools/render-band.mjs <theme> [--level 0.2,0.6,0.95] [--bars 8] [--out tools/out]
//
// For each level the theme is rendered for N bars; prints peak / RMS per bar and writes
// <theme>-spectrogram.png (time across, frequency up, one row of panels per level).
import { chromium } from "playwright-core";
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
const out = resolve(opt("out", "tools/out"));
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
page.on("pageerror", (e) => console.log("[pageerror]", e.message));
await page.goto("http://127.0.0.1:5173/?manual=1&quality=low");
await page.waitForFunction(() => window.__game && !document.getElementById("loading"), null, { timeout: 180000 });
const res = await page.evaluate(
    async ({ theme, levels, bars }) => {
        const { Band } = await import("/src/core/band.ts");
        const sr = 22050;
        const panels = [];
        const stats = [];
        for (const lv of levels) {
            const bpmGuess = { sprint: 118, hurdles: 126, longJump: 108, javelin: 104, swim: 96, hammer: 100, dive: 88, archery: 80, highlights: 122 }[theme];
            const secs = ((60 / bpmGuess) * 4 * bars) + 1;
            const ctx = new OfflineAudioContext(1, Math.ceil(sr * secs), sr);
            const master = ctx.createGain();
            master.gain.value = 0.55 * 0.5;
            master.connect(ctx.destination);
            const band = new Band(ctx, master);
            band.start(theme, 0);
            band.target = band.level = lv;
            band.setHype = () => {};
            band.schedule(secs);
            const buf = await ctx.startRendering();
            const d = buf.getChannelData(0);
            let peak = 0;
            let sum = 0;
            for (let i = 0; i < d.length; i++) {
                peak = Math.max(peak, Math.abs(d[i]));
                sum += d[i] * d[i];
            }
            stats.push({ level: lv, secs: +secs.toFixed(1), peak: +peak.toFixed(3), rms: +Math.sqrt(sum / d.length).toFixed(4), silent: peak < 0.001 });
            // spectrogram
            const W = 640, H = 160, N = 512;
            const cv = document.createElement("canvas");
            cv.width = W; cv.height = H;
            const c2 = cv.getContext("2d");
            c2.fillStyle = "#111"; c2.fillRect(0, 0, W, H);
            const hop = Math.floor((d.length - N) / W);
            for (let x = 0; x < W; x++) {
                const o = x * hop;
                for (let y = 0; y < H; y++) {
                    const f = (y / H) ** 2 * 0.5; // cycles/sample, quadratic axis
                    let re = 0, im = 0;
                    for (let n = 0; n < N; n += 2) {
                        const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * n) / N);
                        re += d[o + n] * w * Math.cos(2 * Math.PI * f * n);
                        im -= d[o + n] * w * Math.sin(2 * Math.PI * f * n);
                    }
                    const m = Math.min(1, Math.sqrt(re * re + im * im) * 0.25);
                    const v = Math.pow(m, 0.5);
                    c2.fillStyle = `rgb(${Math.round(255 * v)},${Math.round(160 * v * v)},${Math.round(60 * (1 - v))})`;
                    c2.fillRect(x, H - 1 - y, 1, 1);
                }
            }
            panels.push(cv.toDataURL("image/png"));
        }
        return { stats, panels };
    },
    { theme, levels, bars }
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
