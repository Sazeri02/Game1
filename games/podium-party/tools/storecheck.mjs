// Is everything for the store page here, and is each file the size Steam asks for?
//   node tools/storecheck.mjs [--clips]     --clips: say so if the clips have not been taken (they are not in the repository)
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { scorer } from "./lib/harness.mjs";
import { STEAM } from "./lib/presence.mjs";
import { SHOTS } from "./lib/shots.mjs";

const root = resolve("docs/steam/store");
const { check, done } = scorer();
/** Width, height, and whether it can be seen through, from a PNG's header. */
const png = (file) => {
    if (!existsSync(file)) return null;
    const b = readFileSync(file);
    if (b.toString("latin1", 1, 4) !== "PNG") return null;
    return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), clear: b[25] === 6 || b[25] === 4, mb: b.length / 1e6 };
};

/** The same from a JPEG. */
const jpg = (file) => {
    const b = readFileSync(file);
    for (let i = 2; i < b.length - 9 && b[i] === 0xff; i += 2 + b.readUInt16BE(i + 2)) if (b[i + 1] >= 0xc0 && b[i + 1] <= 0xc2) return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) };
    return null;
};

const SIZES = { header_capsule: [920, 430], small_capsule: [462, 174], main_capsule: [1232, 706], vertical_capsule: [748, 896], library_capsule: [600, 900], library_header: [920, 430], library_hero: [3840, 1240] };
for (const d of ["a", "b", "c"]) {
    const wrong = Object.entries(SIZES).filter(([n, [w, h]]) => {
        const p = png(`${root}/capsules/${d}/${n}.png`);
        return !p || p.w !== w || p.h !== h;
    });
    check(!wrong.length, `direction ${d}: seven capsules at Steam's sizes${wrong.length ? ` (not ${wrong.map(([n]) => n).join(", ")})` : ""}`);
}
const logo = png(`${root}/capsules/library_logo.png`);
check(logo && (logo.w === 1280 || logo.h === 720) && logo.clear, `the logo is 1280 wide or 720 tall, and transparent (${logo?.w} × ${logo?.h})`);

const stills = SHOTS.filter((s) => !s.secs).map((s) => s.name);
const there = existsSync(`${root}/screenshots`) ? readdirSync(`${root}/screenshots`).filter((f) => f.endsWith(".jpg")).map((f) => f.slice(0, -4)).sort() : [];
check(stills.length >= 10 && stills.join() === there.join(), `${there.length} screenshots, the ones on the shot list, in its order`);
const small = there.filter((n) => {
    const p = jpg(`${root}/screenshots/${n}.jpg`);
    return !p || p.w < 1920 || p.h < 1080 || Math.abs(p.w / p.h - 16 / 9) > 0.001;
});
check(there.length > 0 && !small.length, `every screenshot is 16:9 and at least 1920 × 1080${small.length ? ` (not ${small.join(", ")})` : ""}`);

const words = readFileSync(`${root}/words.md`, "utf8");
const short = words.match(/## Short description[\s\S]*?\n((?:> .*\n)+)/)?.[1].replace(/^> /gm, "").replace(/\n/g, " ").trim() ?? "";
check(short.length > 100 && short.length <= 300, `the short description fits (${short.length} of 300 characters)`);
const long = words.match(/```\n([\s\S]*?)```/)?.[1] ?? "";
const open = [...long.matchAll(/\[(h2|b|list)\]/g)].length;
check(open && open === [...long.matchAll(/\[\/(h2|b|list)\]/g)].length, "every mark in the long description is closed");
check(!/olympi|\bIOC\b|https?:/i.test(long + short), "no protected words and no links in it");
// the same page in the other languages: as many marks, clips and points as the English, and short enough
for (const steam of Object.entries(STEAM).filter(([c]) => c !== "en").map(([, [name]]) => name)) {
    const file = `${root}/languages/${steam}.md`;
    if (!existsSync(file)) { check(false, `${steam} has a page`); continue; }
    const page = readFileSync(file, "utf8");
    const s = page.match(/## Short description\n\n> (.+)\n/)?.[1] ?? "", l = page.match(/```\n([\s\S]*?)```/)?.[1] ?? "";
    const marks = (t) => (t.match(/\[[^\]]+\]/g) ?? []).join("");
    const points = (t) => (t.split("## Feature list")[1]?.split("\n## ")[0].match(/^- /gm) ?? []).length;
    check(s.length > 60 && s.length <= 300 && marks(l) === marks(long) && points(page) === points(words) && !/olympi|олимпи|オリンピック|올림픽|奥林匹克|奥运|https?:/i.test(l + s), `${steam}: short description ${s.length} of 300 characters, every mark, clip and point of the English`);
}
check((words.match(/^\| \d+ \| /gm) ?? []).length === 20, "twenty tags");

const kit = readFileSync(`${root}/presskit/index.html`, "utf8");
const lost = [...kit.matchAll(/(?:src|href)="(\.\.[^"]+)"/g)].map((m) => m[1]).filter((f) => !existsSync(resolve(root, "presskit", f)));
check(!lost.length, `the press kit's pictures are all there${lost.length ? ` (not ${lost.join(", ")})` : ""}`);
check(!/[\w.+-]+@[\w-]+\.\w+/.test(kit + words), "no address in anything: the contacts are still placeholders");

const clips = SHOTS.filter((s) => s.secs);
const have = clips.filter((c) => existsSync(`${root}/clips/${c.name}.mp4`));
if (have.length || process.argv.includes("--clips")) {
    const wrong = clips.filter((c) => {
        const file = `${root}/clips/${c.name}.mp4`;
        if (!existsSync(file)) return true;
        const { streams, format } = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", file], { encoding: "utf8" }));
        const v = streams.find((s) => s.codec_type === "video");
        const a = streams.find((s) => s.codec_type === "audio");
        return !(v?.codec_name === "h264" && v.width === 1920 && v.height === 1080 && v.r_frame_rate === "60/1" && a?.codec_name === "aac" && Math.abs(format.duration - c.secs) < 0.2 && statSync(file).size * 8 / format.duration > 5e6);
    });
    check(!wrong.length, `${have.length} clips: 1080p60, H.264 over 5 Mbps, AAC, the lengths they should be${wrong.length ? ` (not ${wrong.map((c) => c.name).join(", ")})` : ""}`);
} else console.log("  --   the clips are not here: node tools/capture.mjs --clips");
done();
