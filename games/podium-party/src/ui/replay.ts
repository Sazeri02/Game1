import { h } from "./ui";
import { cap } from "./glyphs";
import { shown, t } from "../text/t";
import { rich } from "./dom";

/** One telestrator drawing for the current frame. */
export interface Chalk {
    id: number;
    label: string;
    /** 0..1 how much of the circle has been drawn. */
    draw: number;
    /** 0..1 fade. */
    alpha: number;
    cx: number;
    cy: number;
    ry: number;
    /** Half its width, when the body is not standing up in it. */
    rx?: number;
    /** Size of the overlay in CSS pixels. */
    w: number;
    h: number;
}

const SVG = "http://www.w3.org/2000/svg";

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}): SVGElementTagNameMap[K] {
    const el = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    return el;
}

/** A hand-drawn loop around somebody: two turns that never quite agree with each other. */
export function loopPoints({ id, cx, cy, ry, rx = ry * 0.72 }: Chalk): [number, number][] {
    const pts: [number, number][] = [];
    const seed = id * 1.7;
    const steps = 64;
    for (let i = 0; i <= steps; i++) {
        const a = -2.2 + (i / steps) * (Math.PI * 2 + 0.95);
        const wob = 1 + 0.05 * Math.sin(a * 3 + seed) + 0.03 * Math.sin(a * 5 + seed * 2) + (i / steps) * 0.07;
        pts.push([cx + Math.cos(a) * rx * wob, cy + Math.sin(a) * ry * wob]);
    }
    return pts;
}

interface ChalkEl {
    g: SVGGElement;
    ink: SVGPathElement;
    chalk: SVGPathElement;
    tag: HTMLElement;
}

/**
 * The broadcast graphics laid over a replay: the REPLAY bug with a live speed read-out, a caption
 * plate, the telestrator (chalk circles and tape labels), a scrub bar with the flagged moments
 * on it, and the sponsor stripe that wipes the screen on the way in and out.
 */
export class ReplayOverlay {
    public readonly el: HTMLElement;
    /** What it says, for the film to say too. */
    public readonly now = { bug: t("Replay"), title: "", sub: "", rate: 1, progress: 0, chalks: [] as readonly Chalk[], leaving: false };
    private readonly _bugText = h("b", {}, t("Replay"));
    private readonly _skipText = h("span", {}, t("Skip replay"));
    private readonly _title = h("b", { class: "rp-title" });
    private readonly _sub = h("span", { class: "rp-sub" });
    private readonly _rate = h("em", { class: "rp-rate" }, `${shown("1.00")}×`);
    private readonly _bar = h("i", { class: "rp-fill" });
    private readonly _ticks = h("div", { class: "rp-ticks" });
    private readonly _svg = svg("svg", { class: "rp-svg" });
    private readonly _tags = h("div", { class: "rp-tags" });
    private readonly _wipe = h("div", { class: "rp-wipe" });
    private readonly _chalks = new Map<number, ChalkEl>();

    constructor(onTap: () => void) {
        this.el = h(
            "div",
            { class: "rp", onPointerDown: onTap },
            h("div", { class: "rp-tint" }),
            this._svg,
            this._tags,
            h("div", { class: "rp-bug" }, h("span", { class: "rp-reel" }, h("i"), h("i")), this._bugText, this._rate),
            h("div", { class: "rp-cap" }, this._title, this._sub),
            h("div", { class: "rp-skip" }, cap("ok"), this._skipText),
            h("div", { class: "rp-scrub" }, this._bar, this._ticks),
            this._wipe
        );
    }

    public setCaption(title: string, sub: string): void {
        this._title.textContent = this.now.title = shown(title);
        this._sub.textContent = this.now.sub = shown(sub);
        this._sub.style.display = sub ? "" : "none";
    }

    public setBug(text: string): void {
        this._bugText.textContent = this.now.bug = shown(text);
        // only the highlight reel renames the bug, and it can be skipped whole
        this._skipText.replaceChildren(t("Next clip"), "  ·  ", ...rich(t("{back} skips the reel"), { back: cap("back") }) as Node[]);
    }

    public setMarks(positions: number[]): void {
        this._ticks.innerHTML = "";
        for (const p of positions) this._ticks.append(h("u", { style: { left: `${Math.max(0, Math.min(1, p)) * 100}%` } }));
    }

    public setProgress(p: number): void {
        this.now.progress = p;
        this._bar.style.width = `${Math.max(0, Math.min(1, p)) * 100}%`;
    }

    public setRate(r: number): void {
        this.now.rate = r;
        this._rate.textContent = r < 0.97 ? `${t("SLOW-MO")} ${shown(r.toFixed(2))}×` : `${shown("1.00")}×`;
        this.el.classList.toggle("slow", r < 0.97);
    }

    public wipeOut(): void {
        this.now.leaving = true;
        this._wipe.classList.add("out");
    }

    /** Draws this frame's chalk. Drawings that are no longer listed are removed. */
    public setChalks(list: Chalk[]): void {
        this.now.chalks = list;
        const live = new Set<number>();
        for (const c of list) {
            live.add(c.id);
            let e = this._chalks.get(c.id);
            if (!e) {
                const g = svg("g");
                const ink = svg("path", { class: "ink", pathLength: 1, fill: "none" });
                const chalk = svg("path", { class: "chalk", pathLength: 1, fill: "none" });
                g.append(ink, chalk);
                this._svg.append(g);
                const tag = h("div", { class: "rp-tag" }, c.label);
                this._tags.append(tag);
                e = { g, ink, chalk, tag };
                this._chalks.set(c.id, e);
            }
            const rx = c.rx ?? c.ry * 0.72;
            const d = `M${loopPoints(c).map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join("L")}`;
            const off = String(1 - c.draw * c.draw * (3 - 2 * c.draw));
            for (const p of [e.ink, e.chalk]) {
                p.setAttribute("d", d);
                p.style.strokeDasharray = "1";
                p.style.strokeDashoffset = off;
            }
            e.g.style.opacity = String(c.alpha);
            // the tape label sits off the shoulder, on whichever side has room
            const left = c.cx > c.w * 0.62;
            const tx = left ? c.cx - rx - 14 : c.cx + rx + 14;
            const ty = Math.min(c.h * 0.84, Math.max(c.h * 0.12, c.cy - c.ry * 0.95));
            // (and wholly on the screen, however long the word is in this language)
            const wide = e.tag.offsetWidth + 10;
            e.tag.style.left = `${left ? Math.max(wide, Math.min(c.w - 10, tx)) : Math.max(4, Math.min(c.w - wide, tx))}px`;
            e.tag.style.top = `${ty}px`;
            e.tag.style.transform = `translate(${left ? "-100%" : "0"}, 0) rotate(${left ? 2.5 : -2.5}deg) scale(${c.draw > 0.7 ? 1 : 0.6})`;
            e.tag.style.opacity = c.draw > 0.7 ? String(c.alpha) : "0";
        }
        for (const [id, e] of this._chalks) {
            if (live.has(id)) continue;
            e.g.remove();
            e.tag.remove();
            this._chalks.delete(id);
        }
    }
}
