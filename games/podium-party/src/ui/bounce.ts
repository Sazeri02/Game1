import type { Seat } from "../core/input";
import { COUNT, IN_BED, LANDING, zone, type Landing } from "../events/bounce";
import { shown, t } from "../text/t";
import { h } from "./dom";
import { seatMark } from "./seat";
import "./bounce.css";

const RAD = Math.PI / 180;
/** A slice of the dial's rim, `deg` either side of straight down. */
const slice = (deg: number, r0: number, r1: number): string => {
    const a = Math.min(170, deg) * RAD;
    const at = (r: number, x: number) => `${(50 + r * Math.sin(x)).toFixed(2)} ${(50 + r * Math.cos(x)).toFixed(2)}`;
    const big = a > Math.PI / 2 ? 1 : 0;
    return `M${at(r1, -a)}A${r1} ${r1} 0 ${big} 0 ${at(r1, a)}L${at(r0, a)}A${r0} ${r0} 0 ${big} 1 ${at(r0, -a)}Z`;
};
const RIM = 2 * Math.PI * 46;

/**
 * The little figure is how you would land if you let go now: feet in the green, and it is your feet. In the bed
 * it is a ring closing on another one: press when they meet.
 */
export class BounceDial {
    public readonly el: HTMLElement;
    private readonly _who: SVGGElement;
    private readonly _good: SVGPathElement;
    private readonly _gold: SVGPathElement;
    private readonly _left: SVGCircleElement;
    private readonly _near: SVGCircleElement;
    private readonly _word: HTMLElement;
    private readonly _times: HTMLElement;
    private _wide = -1;

    constructor(seat: Seat | 0) {
        this._word = h("div", { class: "word" });
        this._times = h("div", { class: "times" });
        const pic = h("div", {
            html: `<svg viewBox="0 0 100 100" aria-hidden="true"><circle class="face" cx="50" cy="50" r="50"/><path class="good"/><path class="gold"/><circle class="left" cx="50" cy="50" r="46" stroke-dasharray="${RIM}" transform="rotate(-90 50 50)"/><g class="who"><circle cx="50" cy="24" r="9"/><path d="M50 37V56L43 76M50 56L57 76M36 47L50 39L64 47"/></g><circle class="target" cx="50" cy="50" r="38"/><circle class="near" cx="50" cy="50" r="38"/></svg>`,
        });
        const q = <T extends SVGElement>(s: string) => pic.querySelector(s) as T;
        this._who = q(".who");
        this._good = q(".good");
        this._gold = q(".gold");
        this._left = q(".left");
        this._near = q(".near");
        this.el = h("div", { class: "bounce-dial", "data-seat": String(seat) }, pic, this._word, this._times);
    }

    /** In the air: where round they would land (radians), how much of the time is left (0..1). */
    public air(theta: number, spun: boolean, held: boolean, left: number, window: number, w: number, hgt: number): void {
        const turns = Math.max(1, Math.round(theta / (Math.PI * 2)));
        const wide = zone(turns) * window;
        if (Math.abs(wide - this._wide) > 0.01) {
            this._wide = wide;
            this._good.setAttribute("d", slice(LANDING.good * wide, 30, 48));
            this._gold.setAttribute("d", slice(LANDING.perfect * wide, 30, 48));
        }
        const deg = (theta / RAD) % 360;
        const off = Math.abs(deg > 180 ? deg - 360 : deg);
        const feet = spun && off <= LANDING.good * wide;
        this._who.setAttribute("transform", `rotate(${(-deg).toFixed(1)} 50 50)`);
        this._left.setAttribute("stroke-dashoffset", (RIM * (1 - Math.max(0, left))).toFixed(1));
        this.el.classList.toggle("ok", feet);
        this.el.classList.toggle("go", feet && held);
        const full = Math.floor((theta + LANDING.good * wide * RAD) / (Math.PI * 2));
        this._say(!spun ? (left > 0.45 ? t("Hold") : "") : held ? (feet ? t("Let go") : t("Hold")) : "", spun && full > 0 ? `×${full}` : "");
        this._place(w, hgt);
    }

    /** Coming to the bottom of the bed: `to` seconds until it (after it, below nought). */
    public bed(to: number, pressed: boolean, w: number, hgt: number): void {
        const near = to < IN_BED * 0.95 && !pressed;
        this.el.classList.toggle("bed", near);
        if (near) {
            this._near.setAttribute("r", String(Math.max(20, 38 + to * 120)));
            if (to < IN_BED / 2) this._say(t("Press"), "");
            this.el.classList.toggle("go", Math.abs(to) < 0.06);
        }
        this._place(w, hgt);
    }

    private _say(word: string, times: string): void {
        word = shown(word);
        if (this._word.textContent !== word) this._word.textContent = word;
        if (this._times.textContent !== times) this._times.textContent = times;
    }

    private _place(x: number, y: number): void {
        this.el.style.left = `${x.toFixed(2)}%`;
        this.el.style.top = `${y.toFixed(2)}%`;
    }

    public show(on: boolean): void {
        this.el.style.display = on ? "" : "none";
    }
}

/** Ten boxes, one for each bounce, with how many times round it was in them. The last counts double. */
export class RoutineCard {
    public readonly el: HTMLElement;
    private readonly _boxes: HTMLElement[];
    private readonly _score: HTMLElement;

    constructor(name: string, seat: Seat | 0, x: number, slim: boolean, note: string) {
        this._boxes = Array.from({ length: COUNT }, (_, i) => h("li", {}, i === COUNT - 1 ? "×2" : ""));
        this._score = h("b", {}, "0.0");
        this.el = h("div", { class: `routine-card${slim ? " slim" : ""}` }, h("div", { class: "top" }, seat ? seatMark(seat) : null, h("span", {}, name), h("small", {}, note), this._score), h("ol", {}, ...this._boxes));
        this.el.style.left = `${x}%`;
    }

    public score(v: number): void {
        const s = shown(v.toFixed(1));
        if (this._score.textContent !== s) this._score.textContent = s;
    }

    public land(l: Landing): void {
        const box = this._boxes[l.n - 1];
        if (!box) return;
        box.className = l.fall ? "fall" : l.turns ? l.grade : "plain";
        box.textContent = l.fall ? "✕" : l.turns ? String(l.turns) : "–";
    }

    /** Down to the bottom of the picture, where the words were. */
    public settle(): void {
        this.el.classList.add("low");
    }

    /** Which box is next. `lost` of them went on getting up again. */
    public next(n: number, lost = 0): void {
        this._boxes.forEach((b, i) => {
            b.classList.remove("now");
            if (i < n && i >= n - lost && !b.classList.length) {
                b.className = "fall";
                b.textContent = "✕";
            }
            b.classList.toggle("now", i === n);
        });
    }
}
