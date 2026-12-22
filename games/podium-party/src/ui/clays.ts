import type { Seat } from "../core/input";
import { GUN, type Part, type Tick } from "../events/clays";
import { t } from "../text/t";
import { h } from "./dom";
import { seatMark } from "./seat";
import "./clays.css";

/** The ring somebody swings about the sky, and what is left in the gun. It lights up when there is something in it. */
export class Sights {
    public readonly el: HTMLElement;
    private readonly _shells: HTMLElement[];
    private _seen = "";
    private _size = 0;

    constructor(seat: Seat | 0) {
        const pic = h("div", { class: "pic", html: `<svg viewBox="0 0 100 100" aria-hidden="true"><circle class="ink" cx="50" cy="50" r="46"/><circle class="rim" cx="50" cy="50" r="46"/><path class="ink" d="M50 0V17M50 83V100M0 50H17M83 50H100"/><path class="rim" d="M50 1V16M50 84V99M1 50H16M84 50H99"/><circle class="dot" cx="50" cy="50" r="5"/></svg>` });
        this._shells = Array.from({ length: GUN.most }, () => h("i"));
        this.el = h("div", { class: "clay-ring", "data-seat": String(seat) }, pic, h("div", { class: "shells" }, ...this._shells), seat ? seatMark(seat) : null);
    }

    /** `x`, `y`: where on the screen (%); `size`: across, as a share of the screen's width (%). */
    public put(x: number, y: number, size: number, shells: number, hot: boolean, show: boolean): void {
        this.el.style.left = `${x.toFixed(2)}%`;
        this.el.style.top = `${y.toFixed(2)}%`;
        if (Math.abs(size - this._size) > 0.02) this.el.style.setProperty("--size", (this._size = size).toFixed(2));
        const now = `${shells}${hot}${show}`;
        if (now === this._seen) return;
        this._seen = now;
        this.el.classList.toggle("hot", hot);
        this.el.classList.toggle("off", !show);
        this._shells.forEach((s, i) => (s.className = i < shells ? "in" : i < 2 ? "" : "none"));
    }

    /** It jumps when the gun goes. */
    public kick(kind: "hit" | "miss" | "click"): void {
        const pic = this.el.firstElementChild as HTMLElement;
        pic.classList.remove("hit", "miss", "click");
        void pic.offsetWidth;
        pic.classList.add(kind);
    }
}

/** What each of this part's clays was worth, and the score so far. */
export class ScoreSheet {
    public readonly el: HTMLElement;
    private readonly _name = h("span");
    private readonly _score = h("b", {}, "0");
    private readonly _boxes = h("ol");
    private _from = 0;
    private _shown = -1;

    constructor(private readonly _seat: Seat | 0, x: number, slim: boolean) {
        this.el = h("div", { class: `clay-sheet${slim ? " slim" : ""}` }, h("div", { class: "top" }, _seat ? seatMark(_seat) : null, this._name, this._score), this._boxes);
        if (slim) this.el.style.left = `${x}%`;
    }

    public part(part: Part, from: number, count: number): void {
        this._from = from;
        this._name.textContent = this._seat ? "" : t(part === "singles" ? "Singles" : part === "pairs" ? "Pairs" : "The flurry");
        this._boxes.replaceChildren(...Array.from({ length: count }, (_, i) => h("li", part === "pairs" && i % 2 ? { class: "end" } : {})));
        this._boxes.style.gridTemplateColumns = `repeat(${count}, 1fr)`;
    }

    public tick(n: number, v: Tick): void {
        const box = this._boxes.children[n - this._from] as HTMLElement | undefined;
        if (!box) return;
        box.classList.add(v ? `w${v}` : "no");
        box.textContent = v ? String(v) : "✕";
    }

    public score(v: number): void {
        if (v !== this._shown) this._score.textContent = String((this._shown = v));
    }

    /** Down to the bottom of the picture, where the words were. */
    public settle(): void {
        this.el.classList.add("low");
    }
}
