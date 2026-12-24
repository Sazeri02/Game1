import { PALETTE } from "../engine/look";

/**
 * Canvas painting helpers for in-world graphics (scoreboards, boards, lane numbers...), so the
 * stadium speaks the same visual language as the UI: condensed italic grotesk, the five-band
 * podium stripe, cream paper and ink.
 */
export let FONT_DISPLAY = `"Barlow Condensed", "Arial Narrow", sans-serif`;
export let FONT_BODY = `"Barlow Semi Condensed", "Arial Narrow", sans-serif`;
/** Every letter the language in use needs, where the poster faces have to be asked for some of them. */
let letters = "";

/** Lettering for a language the poster faces cannot write alone: they keep the numbers and the Latin. */
export function fontsFor(used: string, faces?: { display: string; body: string }): void {
    letters = used;
    if (!faces) return;
    FONT_DISPLAY = `"Barlow Condensed", "${faces.display}", "Arial Narrow", sans-serif`;
    FONT_BODY = `"Barlow Semi Condensed", "${faces.body}", "Arial Narrow", sans-serif`;
    document.documentElement.style.setProperty("--font-display", FONT_DISPLAY);
    document.documentElement.style.setProperty("--font-body", FONT_BODY);
}

/** The Summer Games sun from the programme, printed without the square backing. */
export function gamesSun(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size / 100, size / 100);
    ctx.fillStyle = PALETTE.butter;
    ctx.beginPath();
    ctx.arc(50, 42, 27, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = PALETTE.butter;
    ctx.lineWidth = 9;
    ctx.setLineDash([Math.PI * 35 / 24, Math.PI * 35 / 24]);
    ctx.beginPath();
    ctx.arc(50, 42, 35, 0, Math.PI * 2);
    ctx.stroke();
    stripe(ctx, 5, 49, 90, 46);
    ctx.restore();
}

/** Makes sure the webfonts are ready before anything is painted into a canvas texture. */
export async function loadFonts(): Promise<void> {
    if (!document.fonts) return;
    const faces = [`italic 800 48px ${FONT_DISPLAY}`, `italic 900 48px ${FONT_DISPLAY}`, `700 48px ${FONT_DISPLAY}`, `600 48px ${FONT_BODY}`, `500 48px ${FONT_BODY}`, `700 48px "Doto"`];
    // (a script with thousands of letters comes in a hundred pieces, and over the web that takes a while the first time)
    try {
        await Promise.race([Promise.all(faces.map((f) => document.fonts.load(f, `BESbswy 0123456789${letters}`))), new Promise((r) => setTimeout(r, letters ? 12_000 : 2500))]);
    } catch {
        /* fall back to system fonts */
    }
}

/** The five-band stripe, horizontal (bands stacked) or slanted. */
export function stripe(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, slant = 0): void {
    const n = PALETTE.stripe.length;
    const bh = h / n;
    for (let i = 0; i < n; i++) {
        ctx.fillStyle = PALETTE.stripe[i];
        const y0 = y + i * bh;
        ctx.beginPath();
        ctx.moveTo(x + slant * (1 - i / n), y0);
        ctx.lineTo(x + w + slant * (1 - i / n), y0);
        ctx.lineTo(x + w + slant * (1 - (i + 1) / n), y0 + bh + 0.5);
        ctx.lineTo(x + slant * (1 - (i + 1) / n), y0 + bh + 0.5);
        ctx.closePath();
        ctx.fill();
    }
}

/** Vertical stripe columns (used on banners and boards). */
export function stripeColumns(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
    const n = PALETTE.stripe.length;
    const bw = w / n;
    for (let i = 0; i < n; i++) {
        ctx.fillStyle = PALETTE.stripe[i];
        ctx.fillRect(x + i * bw, y, bw + 0.5, h);
    }
}

export interface DotMatrixOptions {
    /** Dot pitch in canvas pixels. */
    pitch: number;
    on: string;
    off: string;
    bg: string;
    font: string;
    align?: CanvasTextAlign;
}

/**
 * Renders text as a lamp/LED dot matrix: the text is rasterised at matrix resolution, then every
 * cell is drawn as a round lamp (lit or unlit). Reads unmistakably as a 70s stadium board.
 */
export function dotMatrix(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, text: string, o: DotMatrixOptions): void {
    const cols = Math.floor(w / o.pitch);
    const rows = Math.floor(h / o.pitch);
    const off = document.createElement("canvas");
    off.width = cols;
    off.height = rows;
    const c = off.getContext("2d", { willReadFrequently: true })!;
    c.fillStyle = "#000";
    c.fillRect(0, 0, cols, rows);
    c.fillStyle = "#fff";
    c.font = o.font;
    c.textBaseline = "middle";
    c.textAlign = o.align ?? "center";
    const tx = o.align === "left" ? 1 : o.align === "right" ? cols - 1 : cols / 2;
    c.fillText(text, tx, rows / 2 + 0.5);
    const data = c.getImageData(0, 0, cols, rows).data;
    ctx.fillStyle = o.bg;
    ctx.fillRect(x, y, w, h);
    const r = o.pitch * 0.38;
    for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
            const lit = data[(j * cols + i) * 4] > 110;
            ctx.fillStyle = lit ? o.on : o.off;
            ctx.beginPath();
            ctx.arc(x + (i + 0.5) * o.pitch, y + (j + 0.5) * o.pitch, r, 0, Math.PI * 2);
            ctx.fill();
        }
    }
}

/** Faint paper texture fill (noise flecks) for printed boards. */
export function paperFill(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string = PALETTE.paper, flecks = 0.02): void {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
    const n = Math.floor(w * h * flecks * 0.01);
    for (let i = 0; i < n; i++) {
        ctx.fillStyle = Math.random() < 0.5 ? "rgba(31,26,46,0.06)" : "rgba(255,255,255,0.18)";
        ctx.fillRect(x + Math.random() * w, y + Math.random() * h, 1.5, 1.5);
    }
}

/** Enamel tilework for the two ends of the pool. A five-colour breaker crosses
 * the harbour. Keep the sky clear either side of the sun for the high divers. */
export function aquaticsMural(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    ctx.save();
    ctx.scale(w / 1536, h / 576);
    const disc = (x: number, y: number, r: number, ink: string) => {
        ctx.fillStyle = ink;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
    };
    const polygon = (points: number[][], ink: string) => {
        ctx.fillStyle = ink;
        ctx.beginPath();
        points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
        ctx.closePath();
        ctx.fill();
    };
    const blue = "#0d3e70";
    const orange = "#f37644";
    const gold = "#ffd25c";
    const ivory = "#fff4ce";
    const sky = ctx.createLinearGradient(0, 0, 0, 335);
    sky.addColorStop(0, "#49bacb");
    sky.addColorStop(0.52, "#a6e2d7");
    sky.addColorStop(1, "#ffe1a1");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 1536, 576);
    // A banded sun and its halo of gold ceramic rays.
    ctx.strokeStyle = ivory;
    ctx.lineWidth = 18;
    for (let i = 0; i <= 26; i++) {
        const a = Math.PI * i / 26;
        ctx.beginPath();
        ctx.moveTo(768 + 202 * Math.cos(a), 300 - 202 * Math.sin(a));
        ctx.lineTo(768 + 244 * Math.cos(a), 300 - 244 * Math.sin(a));
        ctx.stroke();
    }
    disc(768, 300, 182, gold);
    ctx.save();
    ctx.clip();
    for (let i = 0; i < 5; i++) {
        ctx.fillStyle = i > 2 ? PALETTE.vermilion : orange;
        ctx.fillRect(550, 183 + i * 28, 440, i * 5 + 6);
    }
    ctx.restore();
    for (let i = 0; i < 2; i++) {
        ctx.save();
        if (i) {
            ctx.translate(1536, 0);
            ctx.scale(-1, 1);
        }
        // Cloud banks are two ceramic tones, as are the mountain foothills.
        for (const [x, y, r] of [[180, 164, 46], [522, 234, 28]]) {
            disc(x, y, r, ivory);
            disc(x + r * 0.96, y + 0.25 * r, r * 0.74, ivory);
            ctx.fillStyle = ivory;
            ctx.fillRect(x - r * 2.9, y, 5.9 * r, r * 0.36);
        }
        polygon([[0, 172], [154, 226], [225, 215], [402, 297], [465, 281], [670, 357], [0, 368]], "#6292a6");
        polygon([[0, 257], [170, 287], [202, 280], [322, 312], [483, 308], [574, 357], [0, 378]], "#147585");
        // Sloops tacking towards the centre of the panel.
        const dx = i ? 50 : 0;
        ctx.translate(dx, i * 9);
        polygon([[292, 206], [292, 322], [221, 322]], ivory);
        polygon([[301, 248], [365, 322], [301, 322]], gold);
        polygon([[199, 331], [390, 331], [346, 352], [221, 352]], blue);
        for (const [x, y] of [[444, 166], [486, 143], [531, 180]]) {
            ctx.lineWidth = 6;
            ctx.strokeStyle = blue;
            ctx.beginPath();
            ctx.moveTo(x - 20, y - 11);
            ctx.quadraticCurveTo(x - 8, y - 11, x, y);
            ctx.quadraticCurveTo(x + 8, y - 12, x + 20, y - 11);
            ctx.stroke();
        }
        ctx.restore();
    }
    // Long swept swells. The white line of spray also keeps the boats readable.
    for (const [k, ink] of [ivory, "#f55539", "#ffa03b", gold, "#3bd1b5", "#128cb0", "#18539c", blue].entries()) {
        ctx.fillStyle = ink;
        const y = 356 + k * 28;
        ctx.beginPath();
        ctx.moveTo(0, y - 26);
        ctx.bezierCurveTo(255, y + 85, 420, y - 115, 768, y - 28);
        ctx.bezierCurveTo(1100, y + 58, 1280, y - 53, 1536, y - 10);
        ctx.lineTo(1536, 576);
        ctx.lineTo(0, 576);
        ctx.fill();
    }
    ctx.fillStyle = blue;
    ctx.textAlign = "center";
    ctx.font = `italic 900 79px ${FONT_DISPLAY}`;
    ctx.fillText("AQUATICS", 250, 95, 410);
    ctx.fillText("SUMMER GAMES", 1270, 95, 423);
    ctx.fillStyle = "rgba(250, 253, 236, 0.23)";
    for (let i = 0; i < 1536; i += 16) ctx.fillRect(i, 0, 1, 576);
    for (let i = 0; i < 576; i += 16) ctx.fillRect(0, i, 1536, 1);
    ctx.restore();
}
