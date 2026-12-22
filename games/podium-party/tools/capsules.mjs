// The store's capsules, in three directions, at Steam's sizes (partner.steamgames.com/doc/store/assets),
// from the game's own lettering, poster art and athletes.
//   GAME_URL=http://127.0.0.1:4301 node tools/capsules.mjs [a,b,c] [--out docs/steam/store/capsules]
// It needs a test build being served, for the athletes.
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { cutouts } from "./lib/cutouts.mjs";
import { gamedata } from "./lib/gamedata.mjs";
import { launch } from "./lib/harness.mjs";

const args = process.argv.slice(2);
const opt = (name, d) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : d);
const out = resolve(opt("out", "docs/steam/store/capsules"));
const only = (args[0] && !args[0].startsWith("--") ? args[0] : "a,b,c").split(",");

/** [file, width, height, does it carry the title?] */
export const SIZES = [
    ["header_capsule", 920, 430, true],
    ["small_capsule", 462, 174, true],
    ["main_capsule", 1232, 706, true],
    ["vertical_capsule", 748, 896, true],
    ["library_capsule", 600, 900, true],
    ["library_header", 920, 430, true],
    ["library_hero", 3840, 1240, false],
];

const INK = "#1f1a30";
const CREAM = "#fff4d9";
const BANDS = ["#ee492c", "#f88c31", "#ffce48", "#32afa1", "#3365cb"];

// ---- the cast, each drawn by the game
const head = (cam = {}) => ({ from: [0, 0.75, 4.2], at: [0, 1, 0], fov: 0.62, ...cam });
const one = (c, camera = head(), frames) => ({ size: [900, 900], camera, frames, cast: [{ at: [0, 0, 0], ...c }] });
const CAST = {
    you: one({ who: "you", clip: "run", phase: 0.16, params: { speed: 1 }, face: "grin" }),
    okafor: one({ who: "okafor", clip: "run", phase: 0.63, params: { speed: 1 }, face: "determined", turn: 8 }),
    ferran: one({ who: "ferran", clip: "run", phase: 0.35, params: { speed: 1 }, face: "joy", turn: -8 }),
    wrona: one({ who: "wrona", clip: "run", phase: 0.86, params: { speed: 1 }, face: "grit", turn: -14 }),
    desta: one({ who: "desta", clip: "run", phase: 0.6, params: { speed: 1 }, face: "effort", turn: 14 }),
    trip: one({ who: "you", clip: "hurdle", params: { amount: 0.42, side: 1 }, face: "shock", turn: 42, tumble: 30, at: [0, 0.3, 0] }, head(), 12),
    leap: one({ who: "okafor", clip: "hurdle", params: { amount: 0.5, side: 1 }, face: "joy", turn: 48, at: [0, 0.3, 0] }, head(), 12),
    cheer: one({ who: "ferran", clip: "celebrateJump", face: "joy", turn: 10 }, head(), 14),
    aghast: one({ who: "halvorsen", clip: "sadHands", face: "gasp", turn: -12 }, head(), 14),
};
const store = resolve("node_modules/.capsule-cast.json");
let cast = !args.includes("--fresh") && existsSync(store) ? JSON.parse(readFileSync(store, "utf8")) : {};
const wanted = Object.keys(CAST).filter((k) => !cast[k]);
if (wanted.length) {
    cast = { ...cast, ...(await cutouts(Object.fromEntries(wanted.map((k) => [k, CAST[k]])))) };
    writeFileSync(store, JSON.stringify(cast));
}
/** `h` tall, standing with its feet at (x, y). `print` puts a flat shadow of itself behind, as a second plate would. */
const figure = (name, x, y, h, { flip = false, turn = 0, print = INK, off = [0.03, 0.018] } = {}) => {
    const c = cast[name];
    const w = (c.w / c.h) * h;
    const img = (dx, dy, extra = "") => `<image href="${c.url}" x="${-w / 2 + dx}" y="${-h + dy}" width="${w}" height="${h}" ${extra}/>`;
    return `<g transform="translate(${x} ${y}) rotate(${turn}) scale(${flip ? -1 : 1} 1)">${print ? img((flip ? -1 : 1) * off[0] * h, off[1] * h, `filter="url(#plate)"`) : ""}${img(0, 0)}</g>`;
};

// ---- printed things
const { cutOf } = await gamedata("ui/posters");
const mark = readFileSync(resolve("src/ui/wordmark.svg"), "utf8").replace(/<title>.*?<\/title>/, "");
const markInner = mark.replace(/^[\s\S]*?<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");
/** The lettering (780 × 435 as drawn), centred on (x, y) and `w` wide. */
const title = (x, y, w) => `<svg x="${x - w / 2}" y="${y - (w * 435) / 780 / 2}" width="${w}" height="${(w * 435) / 780}" viewBox="-12 -6 780 435" fill-rule="evenodd">${markInner}</svg>`;
const defs = `<defs>
    <filter id="plate" x="-5%" y="-5%" width="110%" height="110%" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="0 0 0 0 0.12 0 0 0 0 0.10 0 0 0 0 0.19 0 0 0 1 0"/></filter>
    <filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".8" numOctaves="2" seed="7"/><feColorMatrix type="matrix" values="0 0 0 0 0.12 0 0 0 0 0.10 0 0 0 0 0.19 0 0 0 .55 -.2"/></filter>
    <pattern id="dots" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(28)"><circle cx="5" cy="5" r="1.9" fill="#f88c31"/></pattern>
</defs>`;
const sun = (x, y, r, fill = "#ffce48") => `<g fill="${fill}"><circle cx="${x}" cy="${y}" r="${r * 1.36}" opacity=".16"/><circle cx="${x}" cy="${y}" r="${r * 1.17}" opacity=".3"/><circle cx="${x}" cy="${y}" r="${r}"/></g>`;
const rays = (x, y, r, n, a, b) => `<rect x="${x - r}" y="${y - r}" width="${2 * r}" height="${2 * r}" fill="${a}"/><path fill="${b}" d="${Array.from({ length: n }, (_, i) => {
    const [p, q] = [i, i + 0.5].map((k) => ((k / n) * 2 - 0.13) * Math.PI);
    return `M${x} ${y}L${x + Math.cos(p) * r} ${y + Math.sin(p) * r}L${x + Math.cos(q) * r} ${y + Math.sin(q) * r}Z`;
}).join("")}"/>`;
/** Five bands running from a far point (x, y) to the bottom edge between l and r. */
const track = (x, y, l, r, b) => BANDS.map((c, i) => {
    const at = (k) => l + ((r - l) * k) / 5;
    return `<path fill="${c}" d="M${x + (i - 2.5) * 3} ${y}L${x + (i - 1.5) * 3} ${y}L${at(i + 1)} ${b}L${at(i)} ${b}Z"/>`;
}).join("");
/** The bands as an arch over (x, y), of the outer radius r and `t` thick. */
const arch = (x, y, r, t) => BANDS.map((c, i) => `<circle cx="${x}" cy="${y}" r="${r - (i + 0.5) * (t / 5)}" fill="none" stroke="${c}" stroke-width="${t / 5 + 0.6}"/>`).join("");
const palmPath = "M-4 0Q7 -36 1 -76L4 -76Q11 -30 4 0ZM1 -73Q-31 -71 -31 -43Q-23 -59 1 -73Q-28 -56 -13 -36Q-13 -53 1 -73Q18 -64 22 -42Q34 -64 4 -74Q32 -71 37 -53Q41 -77 4 -76Q23 -87 32 -77Q21 -97 1 -76Q2 -96 -14 -97Q-5 -90 0 -76Q-18 -96 -32 -77Q-16 -84 0 -74Q-31 -81 -39 -60Q-24 -73 1 -73Z";
const palm = (x, y, s, turn = 0, fill = INK) => `<path fill="${fill}" transform="translate(${x} ${y}) scale(${s}) rotate(${turn})" d="${palmPath}"/>`;
/** A barrier across the track, seen a little from the side; (x, y) is the foot of its near post. */
const barrier = (x, y, w, h) => {
    const lean = -h * 0.12;
    const n = 7;
    const strip = Array.from({ length: n }, (_, i) => `<path fill="${i % 2 ? CREAM : INK}" d="M${x + (w * i) / n + lean} ${y - h}h${w / n}v${h * 0.17}h${-w / n}z"/>`).join("");
    return `<g><path fill="none" stroke="${INK}" stroke-width="${h * 0.07}" stroke-linejoin="round" d="M${x - h * 0.3} ${y}H${x + h * 0.02}L${x + lean + h * 0.03} ${y - h * 0.9}M${x + w - h * 0.3} ${y}H${x + w + h * 0.02}L${x + w + lean - h * 0.03} ${y - h * 0.9}"/>${strip}<path fill="none" stroke="${INK}" stroke-width="${h * 0.035}" d="M${x + lean} ${y - h}h${w}v${h * 0.17}h${-w}z"/></g>`;
};
/** The comic burst behind somebody `h` tall who has just met something, their feet at (x, y). */
const smack = (x, y, h) => {
    const star = (r, fill) => `<path fill="${fill}" d="M${Array.from({ length: 26 }, (_, i) => {
        const a = (i / 26) * 2 * Math.PI;
        const q = r * (i % 2 ? 0.74 : 1 + 0.12 * Math.sin(i * 5));
        return `${x + Math.cos(a) * q * 1.12} ${y - h * 0.52 + Math.sin(a) * q}`;
    }).join("L")}Z"/>`;
    return star(h * 0.72, INK) + star(h * 0.68, CREAM) + star(h * 0.53, "#ffce48");
};
const people = (l, r, t, b, step, seed = 3) => {
    let a = seed;
    const rnd = () => (a = (a * 16807) % 2147483647) / 2147483647;
    const inks = ["#ee492c", "#f88c31", "#ffce48", "#32afa1", "#3365cb", "#d53c83", CREAM];
    let s = "";
    for (let y = t, j = 0; y < b; y += step * 0.72, j++) for (let x = l + (j % 2) * step * 0.5; x < r; x += step) s += `<circle cx="${(x + (rnd() - 0.5) * step * 0.3).toFixed(1)}" cy="${y.toFixed(1)}" r="${(step * 0.36).toFixed(1)}" fill="${inks[(rnd() * inks.length) | 0]}"/>`;
    return s;
};

// ---- where the title and the picture go, for each shape
/** Centre height of a title `mw` wide hung just under the top edge. */
const hung = (mw) => (mw * 435) / 780 / 2 + mw * 0.045;
const shapeOf = (w, h) => (w / h > 2.9 ? "hero" : h > w ? "tall" : w < 500 ? "small" : "wide");

const DIRECTIONS = {
    /** A · The programme cover: the game's own flat poster, sprinter and all. */
    a(w, h, words) {
        const shape = shapeOf(w, h);
        const hz = shape === "tall" ? h * 0.66 : shape === "small" ? h * 0.74 : h * 0.7;
        const cx = shape === "hero" ? w * 0.5 : shape === "tall" ? w * 0.47 : shape === "small" ? w * 0.77 : w * 0.735;
        const r = shape === "tall" ? w * 0.36 : h * (shape === "small" ? 0.5 : 0.4);
        const k = shape === "tall" ? w / 214 : Math.min(h / (shape === "small" ? 150 : shape === "hero" ? 158 : 178), w * 0.0027);
        const [mx, my, mw] = shape === "tall" ? [w * 0.5, hung(w * 0.92), w * 0.92] : shape === "small" ? [w * 0.33, h * 0.5, h * 1.68] : [w * 0.29, h * 0.42, w * 0.53];
        return `<rect width="${w}" height="${h}" fill="#f2552f"/>
            <path fill="#f88c31" d="M0 ${hz * 0.62}H${w}V${h}H0Z"/><path fill="#ffb13d" d="M0 ${hz * 0.83}H${w}V${h}H0Z"/>
            ${sun(cx, hz - r * 0.62, r, "#ffe08a")}
            <path fill="#a83b39" d="M0 ${hz}V${hz * 0.9}Q${w * 0.2} ${hz * 0.8} ${w * 0.38} ${hz * 0.94}T${w * 0.75} ${hz * 0.95}T${w} ${hz * 0.86}V${hz}Z"/>
            ${palm(w * 0.045, hz * 1.02, h / 230, 6, "#6f2340")}${palm(w * 0.93, hz * 1.02, h / 260, -9, "#6f2340")}${palm(w * 0.985, hz * 1.03, h / 340, 5, "#6f2340")}
            <rect y="${hz}" width="${w}" height="${h - hz}" fill="${INK}"/>
            ${track(cx, hz, shape === "tall" ? -w * 0.35 : cx - h * 1.35, shape === "tall" ? w * 1.35 : cx + h * 1.35, h)}
            <g transform="translate(${cx - 143 * k} ${(shape === "tall" ? hz + w * 0.33 : h * 0.955) - 140 * k}) scale(${k})" color="${INK}" style="--vest:#ee492c" fill="${INK}">${cutOf("sprint")}</g>
            ${words ? title(mx, my, mw) : ""}`;
    },
    /** B · The charge: the cast come straight at you out of the sun. */
    b(w, h, words) {
        const shape = shapeOf(w, h);
        const spec = {
            tall: { c: [0.5, 0.6], cast: [["wrona", 0.885, 0.865, 0.42], ["desta", 0.12, 0.865, 0.42], ["okafor", 0.27, 0.95, 0.5], ["ferran", 0.715, 0.95, 0.5, 1], ["you", 0.5, 1.03, 0.61]], t: [0.5, hung(w * (h / w < 1.3 ? 0.84 : 0.93)) / h, h / w < 1.3 ? 0.84 : 0.93], arch: 0.62, by: w },
            wide: { c: [0.72, 0.62], cast: [["wrona", 0.952, 0.98, 0.7], ["okafor", 0.605, 1.05, 0.82], ["ferran", 0.838, 1.05, 0.82, 1], ["you", 0.73, 1.13, 1.02]], t: [0.275, 0.42, 0.52], arch: 0.72, by: h },
            small: { c: [0.8, 0.62], cast: [["okafor", 0.685, 1.45, 1.12], ["ferran", 0.935, 1.45, 1.12, 1], ["you", 0.81, 1.62, 1.45]], t: [0.325, 0.5, (h * 1.68) / w], arch: 0.8, by: h },
            hero: { c: [0.5, 0.62], cast: [["wrona", 0.66, 0.92, 0.6], ["desta", 0.34, 0.92, 0.6], ["okafor", 0.415, 1.0, 0.76], ["ferran", 0.578, 1.0, 0.76, 1], ["you", 0.5, 1.08, 0.98]], t: [0, 0, 0], arch: 0.8, by: h },
        }[shape];
        const [cx, cy] = [spec.c[0] * w, spec.c[1] * h];
        const R = Math.hypot(w, h);
        return `${rays(cx, cy, R, 22, "#1c8f96", "#24a5a4")}
            ${arch(cx, cy, spec.by * spec.arch, spec.by * 0.26)}
            <circle cx="${cx}" cy="${cy}" r="${spec.by * (spec.arch - 0.26) + 1}" fill="#ffce48"/><circle cx="${cx}" cy="${cy}" r="${spec.by * (spec.arch - 0.26)}" fill="url(#dots)" opacity=".5"/>
            ${spec.cast.map(([n, x, y, s, flip]) => figure(n, x * w, y * h, s * h, { flip: !!flip })).join("")}
            ${words ? title(spec.t[0] * w, spec.t[1] * h, spec.t[2] * w) : ""}`;
    },
    /** C · The disaster: one hurdle, met at speed. */
    c(w, h, words) {
        const shape = shapeOf(w, h);
        const spec = {
            tall: { floor: 0.7, bar: [0.1, 0.9, 0.5, 0.19, -13], cast: [["trip", 0.55, 0.95, 0.46]], t: [0.5, hung(w * 0.9) / h, 0.9], dot: 26 },
            wide: { floor: 0.66, bar: [0.53, 0.95, 0.27, 0.3, -13], cast: [["trip", 0.76, 0.98, 0.76]], t: [0.265, 0.42, 0.5], dot: 26 },
            small: { floor: 0.7, bar: [0.64, 1.04, 0.2, 0.34, -13], cast: [["trip", 0.815, 1.0, 0.98]], t: [0.32, 0.5, (h * 1.68) / w], dot: 15 },
            hero: { floor: 0.68, bar: [0.405, 0.95, 0.12, 0.27, -13], cast: [["aghast", 0.665, 0.9, 0.62], ["leap", 0.335, 0.62, 0.56], ["trip", 0.5, 0.98, 0.7]], t: [0, 0, 0], dot: 44 },
        }[shape];
        const fl = spec.floor * h;
        const [bx, by, bw, bh] = [spec.bar[0] * w, spec.bar[1] * h, spec.bar[2] * w, spec.bar[3] * h];
        const lanes = Array.from({ length: 9 }, (_, i) => `<path d="M${-w * 0.1} ${fl + (h - fl) * ((i / 8) ** 1.7)}H${w * 1.1}" stroke="${CREAM}" stroke-width="${h * (0.002 + i * 0.0011)}" opacity=".85"/>`).join("");
        return `<rect width="${w}" height="${h}" fill="#2b2a6b"/>
            ${people(-20, w + 20, fl * 0.42, fl * 0.96, spec.dot)}
            <rect width="${w}" height="${fl}" fill="#2b2a6b" opacity=".52"/>
            <path fill="#3d62c9" d="M0 0H${w}V${fl * 0.4}Q${w * 0.5} ${fl * 0.58} 0 ${fl * 0.4}Z"/>
            ${BANDS.map((c, i) => `<path fill="none" stroke="${c}" stroke-width="${h * 0.012}" d="M0 ${fl * 0.4 + i * h * 0.0115}Q${w * 0.5} ${fl * 0.58 + i * h * 0.0115} ${w} ${fl * 0.4 + i * h * 0.0115}"/>`).join("")}
            <rect y="${fl}" width="${w}" height="${h - fl}" fill="#ee5a36"/>${lanes}
            <rect y="${fl - h * 0.016}" width="${w}" height="${h * 0.02}" fill="${INK}"/>
            ${smack(...spec.cast.at(-1).slice(1, 3).map((v, i) => v * [w, h][i]), spec.cast.at(-1)[3] * h)}
            ${spec.cast.slice(0, -1).map(([n, x, y, s]) => figure(n, x * w, y * h, s * h)).join("")}
            <g transform="rotate(${spec.bar[4]} ${bx + bw} ${by})">${barrier(bx, by, bw, bh)}</g>
            ${spec.cast.slice(-1).map(([n, x, y, s]) => figure(n, x * w, y * h, s * h, { turn: 6 })).join("")}
            ${words ? title(spec.t[0] * w, spec.t[1] * h, spec.t[2] * w) : ""}`;
    },
};

const browser = await launch(["--force-color-profile=srgb"]);
const page = await browser.newPage();
const draw = async (file, w, h, inner, clear = false) => {
    await page.setViewportSize({ width: w, height: h });
    await page.setContent(`<style>*{margin:0}html{background:transparent}svg{display:block}</style><svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${defs}${inner}${clear ? "" : `<rect width="${w}" height="${h}" filter="url(#grain)" opacity=".16"/>`}</svg>`);
    await page.evaluate(() => Promise.all([...document.querySelectorAll("image")].map((i) => { const x = new Image(); x.src = i.getAttribute("href"); return x.decode(); })));
    writeFileSync(file, await page.screenshot({ type: "png", omitBackground: clear, clip: { x: 0, y: 0, width: w, height: h } }));
};
for (const d of only) {
    const dir = `${out}/${d}`;
    mkdirSync(dir, { recursive: true });
    for (const [name, w, h, words] of SIZES) await draw(`${dir}/${name}.png`, w, h, DIRECTIONS[d](w, h, words));
}
await draw(`${out}/library_logo.png`, 1280, 714, title(640, 357, 1280), true);
await browser.close();
console.log(`drawn: ${only.join(", ")} in ${out}`);
