import { PALETTE } from "../engine/look";

/**
 * Canvas painting helpers for in-world graphics (scoreboards, boards, lane numbers...), so the
 * stadium speaks the same visual language as the UI: condensed italic grotesk, the five-band
 * podium stripe, cream paper and ink.
 */
export const FONT_DISPLAY = `"Barlow Condensed", "Arial Narrow", sans-serif`;
export const FONT_BODY = `"Barlow Semi Condensed", "Arial Narrow", sans-serif`;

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
    const faces = [`italic 800 48px "Barlow Condensed"`, `italic 900 48px "Barlow Condensed"`, `700 48px "Barlow Condensed"`, `600 48px "Barlow Semi Condensed"`, `500 48px "Barlow Semi Condensed"`, `700 48px "Doto"`];
    try {
        await Promise.race([Promise.all(faces.map((f) => document.fonts.load(f))), new Promise((r) => setTimeout(r, 2500))]);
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
