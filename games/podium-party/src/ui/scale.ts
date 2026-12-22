/**
 * How big the interface is printed. Every screen is laid out for a sheet about 1280 x 800 and then
 * scaled to the window, so a menu takes up the same share of a television as of a Steam Deck. Small
 * windows (and phones) keep the plain size: their own breakpoints look after them.
 */
const SHEET = { w: 1280, h: 800 };
let text = 1;

export function interfaceScale(w = innerWidth, h = innerHeight): number {
    return Math.min(4, Math.max(1, Math.min(w / SHEET.w, h / SHEET.h))) * text;
}

function fit(): void {
    document.documentElement.style.setProperty("--ui", interfaceScale().toFixed(4));
}

/** The player's own text size (1 is as printed). */
export function setTextSize(size: number): void {
    text = size;
    fit();
}

window.addEventListener("resize", fit);
fit();
