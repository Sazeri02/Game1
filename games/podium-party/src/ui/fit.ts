import { asWritten } from "../text/t";

// English was measured by eye when each page was drawn. Other languages run longer, so whatever has to
// stay on one line is printed a little smaller until it does, and a page that has grown past the foot of
// the screen is drawn in a bit. Nothing here runs in English, and nothing goes under 12 px.

/** What has to stay on one line, and the least of its proper size it may be printed at. */
const LINES: readonly [string, number][] = [
    [".page-title h1", 0.5],
    [".ticket .name", 0.62],
    [".ticket .sky", 0.75],
    [".main-menu .bar > span:not(.ico)", 0.62],
    [".sl-row b, .ev-row .nm, .nt-row .who b, .rb-row .nm", 0.7],
    [".evening .ev-row .why", 0.9],
];
/** How many of these there are says nothing about any one of them: they look like a set, so they shrink like one, down to here. */
const TOGETHER = 0.8;

const over = (el: HTMLElement): number => (el.scrollWidth > el.clientWidth + 1 ? el.clientWidth / el.scrollWidth : 1);

function lines(root: ParentNode): void {
    for (const [what, least] of LINES) {
        const all = [...root.querySelectorAll<HTMLElement>(what)].filter((el) => el.clientWidth > 0);
        if (!all.length) continue;
        for (const el of all) Object.assign(el.style, { fontSize: "", whiteSpace: "nowrap", minWidth: "0" });
        const need = all.map(over);
        const set = Math.max(TOGETHER, Math.min(...need));
        all.forEach((el, i) => {
            const by = Math.min(set, need[i]);
            if (by === 1) return;
            const size = parseFloat(getComputedStyle(el).fontSize);
            // (a shade under, for the letters that lean out of their box)
            const to = Math.max(12, size * Math.max(least, by * 0.985));
            el.style.fontSize = `${Math.min(size, to).toFixed(2)}px`;
            // still too long: two lines are better than half of one
            if (over(el) < 1) el.style.whiteSpace = /sky|sl-row|why/.test(what) ? "normal" : "";
        });
    }
}

/** How far a page may be drawn in before it is left to scroll. */
const STEPS = [1, 0.96, 0.92, 0.88, 0.84, 0.8, 0.76];

function page(el: HTMLElement): void {
    for (const k of STEPS) {
        el.style.setProperty("--vh", k === 1 ? "" : `calc(1vh / var(--ui) * ${k})`);
        lines(el);
        if (el.scrollHeight <= el.clientHeight + 2) return;
    }
}

const watching = new WeakSet<HTMLElement>();
/** Keeps a page's words inside it for as long as it is up, whatever is changed on it. */
export function fit(el: HTMLElement): void {
    if (asWritten()) return;
    page(el);
    if (watching.has(el)) return;
    watching.add(el);
    new MutationObserver(() => el.isConnected && page(el)).observe(el, { childList: true, characterData: true, subtree: true });
    addEventListener("resize", () => el.isConnected && page(el));
}
