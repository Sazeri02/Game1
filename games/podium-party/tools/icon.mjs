// The program's icon, from the game's own mark: the sun over five bands. Small sizes are drawn
// plainer, not shrunk: at 16 pixels there is room for a sun and three bands.
//   node tools/icon.mjs            writes desktop/art/icon.png, icon.ico and the sizes in between
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { launch } from "./browser.mjs";

const out = resolve(dirname(fileURLToPath(import.meta.url)), "../desktop/art");
mkdirSync(out, { recursive: true });
const BANDS = ["#ee492c", "#f88c31", "#ffce48", "#32afa1", "#3365cb"];

function mark(size) {
    const small = size <= 32;
    const tiny = size <= 20;
    const bands = tiny ? [BANDS[0], BANDS[2], BANDS[3]] : BANDS;
    const top = tiny ? 56 : 54;
    const each = (100 - top) / bands.length;
    // edges on whole pixels, or the bands go muddy
    const snap = (v) => (Math.round((v / 100) * size) / size) * 100;
    const stripes = bands.map((c, i) => {
        const y = snap(top + i * each);
        return `<rect x="0" y="${y}" width="100" height="${(i === bands.length - 1 ? 100 : snap(top + (i + 1) * each)) - y}" fill="${c}"/>`;
    }).join("");
    const rays = small ? "" : `<circle cx="50" cy="50" r="39" fill="none" stroke="#ffbd39" stroke-width="9" stroke-dasharray="${(2 * Math.PI * 39) / 48}"/>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="${size}" height="${size}">
        <clipPath id="c"><rect width="100" height="100" rx="${tiny ? 12 : 19}"/></clipPath>
        <g clip-path="url(#c)"><rect width="100" height="100" fill="#211c34"/>${rays}<circle cx="50" cy="${small ? 54 : 50}" r="${small ? 36 : 30}" fill="#ffbd39"/>${stripes}</g></svg>`;
}

const browser = await launch();
const page = await browser.newPage();
const shot = async (size) => {
    await page.setViewportSize({ width: Math.max(size, 16), height: Math.max(size, 16) });
    await page.setContent(`<style>*{margin:0}html{background:transparent}svg{display:block}</style>${mark(size)}`);
    return page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
};
const sizes = [16, 20, 24, 32, 48, 64, 128, 256];
const pictures = [];
for (const s of sizes) pictures.push(await shot(s));
writeFileSync(resolve(out, "icon.png"), await shot(512));
await browser.close();

// an .ico is a directory of PNGs
const head = Buffer.alloc(6 + 16 * sizes.length);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(sizes.length, 4);
let at = head.length;
pictures.forEach((png, i) => {
    const e = 6 + 16 * i;
    head.writeUInt8(sizes[i] % 256, e);
    head.writeUInt8(sizes[i] % 256, e + 1);
    head.writeUInt16LE(1, e + 4);
    head.writeUInt16LE(32, e + 6);
    head.writeUInt32LE(png.length, e + 8);
    head.writeUInt32LE(at, e + 12);
    at += png.length;
});
writeFileSync(resolve(out, "icon.ico"), Buffer.concat([head, ...pictures]));
pictures.forEach((png, i) => process.argv.includes("--loose") && writeFileSync(resolve(out, `icon-${sizes[i]}.png`), png));
console.log(`desktop/art/icon.png and icon.ico (${sizes.join(", ")})`);
