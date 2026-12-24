// A sketch of the trailer: the clips in the order of docs/steam/store/trailer.md, cut to length, the five
// cards over them and the game's own theme under them. For judging the pace, and for whoever edits the real one.
//   GAME_URL=http://127.0.0.1:4301 node tools/roughcut.mjs [--clips docs/steam/store/clips]
// Needs the clips (tools/capture.mjs --clips), a test build being served, and ffmpeg.
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { open } from "./lib/harness.mjs";
import { wavOf } from "./lib/film.mjs";

const args = process.argv.slice(2);
const dir = resolve(args.includes("--clips") ? args[args.indexOf("--clips") + 1] : "docs/steam/store/clips");
/** clip, where in it to start, for how long, and the card on it. */
const CUT = [
    ["a-gun", 0, 3],
    ["b-hurdles", 0, 4],
    ["c-clatter", 0, 3, "HIT THE BEAT"],
    ["c-face-first", 0.6, 2.4, "…OR DON’T"],
    ["d-red-flag", 0.4, 4],
    ["e-retake-jump", 0.5, 4, "SPEND THE CROWD ON A RETAKE"],
    ["f-showtime", 0.6, 5, "OR ON SHOWTIME"],
    ["g-pool", 0.3, 2],
    ["h-dive", 0.3, 2.6],
    ["j-vault", 0.4, 2],
    ["k-hammer", 0.6, 1.8],
    ["j-trampoline", 1, 1.6],
    ["l-javelin", 0.4, 1.4],
    ["m-archery", 1.2, 1.8, "FOURTEEN EVENTS"],
    ["q-party", 0.5, 2.6, "ONE TO FOUR PLAYERS"],
    ["r-halftime", 0.5, 2],
    ["i-flop", 0.6, 3],
    ["o-replay", 0.6, 2],
    ["p-podium", 1, 2],
    ["z-title", 0.5, 4],
];
const missing = CUT.map(([n]) => n).filter((n) => !existsSync(join(dir, `${n}.mp4`)));
if (missing.length) throw new Error(`no clip called ${missing.join(", ")}: take them with tools/capture.mjs --clips`);
const total = CUT.reduce((n, [, , s]) => n + s, 0);
const work = mkdtempSync(join(tmpdir(), "roughcut-"));
const ff = (...a) => execFileSync("ffmpeg", ["-loglevel", "error", "-y", ...a]);

const g = await open({ query: "manual=1&quality=low", viewport: { width: 1920, height: 1080 } });
// the theme, played once through by the game's own band
const wav = await g.page.evaluate(async ({ secs, wavOf }) => {
    const { audio } = window.__game;
    const ctx = new OfflineAudioContext(2, Math.ceil(secs * 48000), 48000);
    await audio.attachOffline(ctx);
    audio.setCrowd?.(0);
    audio.playMusic(null);
    audio.playMusic("menu");
    const band = audio.band;
    const steps = [];
    for (let t = 0; t < secs; t += 0.5) steps.push(ctx.suspend(t).then(() => {
        // quiet until the gun, and everything there is for SHOWTIME and the medals
        band.target = t < 2 ? 0.25 : t > 20.4 && t < 25.5 ? 1 : t > 42 ? 0.95 : 0.7;
        band.schedule(t + 1);
        void ctx.resume();
    }));
    const [heard] = await Promise.all([ctx.startRendering(), ...steps]);
    return eval(`(${wavOf})`)(heard);
}, { secs: total, wavOf: String(wavOf) });
writeFileSync(join(work, "theme.wav"), Buffer.from(wav, "base64"));
// the cards, in the game's own lettering
const cards = CUT.map(([, , , words]) => words).filter(Boolean);
for (const [i, words] of cards.entries()) {
    await g.page.evaluate((words) => {
        document.body.innerHTML = `<div style="position:fixed;left:90px;bottom:96px;background:#1b1a3a;color:#fff3da;font:italic 900 104px/1 'Barlow Condensed';padding:22px 44px 26px;letter-spacing:.01em;transform:skewX(-6deg);border-left:18px solid #e8452c;box-shadow:0 10px 0 #f7c531"></div>`;
        document.body.firstChild.textContent = words;
        document.body.style.background = document.documentElement.style.background = "transparent";
    }, words);
    await g.page.waitForTimeout(200);
    await g.page.screenshot({ path: join(work, `card${i}.png`), omitBackground: true });
}
await g.browser.close();

let k = 0;
const parts = CUT.map(([name, from, secs, words], i) => {
    const out = join(work, `part${i}.mp4`);
    const card = words ? join(work, `card${k++}.png`) : null;
    const end = Math.min(secs, 1.6);
    ff("-ss", String(from), "-t", String(secs), "-i", join(dir, `${name}.mp4`), ...(card ? ["-loop", "1", "-t", String(secs), "-i", card] : []), ...(card ? ["-filter_complex", `[1:v]format=rgba,fade=in:st=0.12:d=0.08:alpha=1,fade=out:st=${(end - 0.1).toFixed(2)}:d=0.1:alpha=1[c];[0:v][c]overlay=0:0:shortest=1[v]`, "-map", "[v]", "-map", "0:a"] : []), "-r", "60", "-c:v", "libx264", "-preset", "medium", "-crf", "16", "-pix_fmt", "yuv420p", "-c:a", "pcm_s16le", "-ar", "48000", "-ac", "2", "-f", "mov", out);
    return out;
});
writeFileSync(join(work, "list.txt"), parts.map((p) => `file '${p}'`).join("\n"));
const out = join(dir, "rough-cut.mp4");
ff("-f", "concat", "-safe", "0", "-i", join(work, "list.txt"), "-i", join(work, "theme.wav"), "-filter_complex", "[1:a]volume=0.8[m];[0:a][m]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.89[a]", "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart", out);
rmSync(work, { recursive: true, force: true });
console.log(`${out}: ${total.toFixed(1)} seconds, ${CUT.length} clips, ${cards.length} cards`);
