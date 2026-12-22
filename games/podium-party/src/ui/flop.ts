import { TONE } from "./tone";
import type { Seat } from "../core/input";
import { cap } from "./glyphs";
import { h } from "./dom";
import { t, tr } from "../text/t";
import "./flop.css";

/** How much of the strip's width one whole flight is. */
const ACROSS = 92;

export type Part = "shoulders" | "hips" | "heels";
export const PART_NAME: Record<Part, string> = { shoulders: tr("Shoulders"), hips: tr("Hips"), heels: tr("Heels") };

export interface FlopTimes {
    /** On the flight's own clock (0..1): when each part of them is over the bar. */
    shoulders: number;
    hips: number;
    heels: number;
    /** Half the width of the gold at either end of the hold. */
    gold: number;
}

/**
 * The body, going over the bar. It slides through a line that does not move: hold from the moment the
 * shoulders reach it until the hips have passed. Each part leaves its height behind as it crosses.
 */
export class FlopStrip {
    public readonly el: HTMLElement;
    private readonly _ride: HTMLElement;
    private readonly _word: HTMLElement;

    constructor(private readonly _at: FlopTimes) {
        const x = (u: number) => 50 - u * ACROSS;
        const place = (el: HTMLElement, from: number, to: number) => {
            el.style.left = `${x(to)}%`;
            el.style.width = `${(to - from) * ACROSS}%`;
            return el;
        };
        const { shoulders, hips, heels, gold } = _at;
        const body = h("div", { class: "body", html: `<svg viewBox="0 0 345 58" preserveAspectRatio="none" aria-hidden="true"><path d="M122 22L78 16L34 47"/><path d="M122 24L88 26L52 50"/><path d="M258 32L212 46"/><path class="trunk" d="M272 31Q196 4 126 22"/><circle cx="302" cy="33" r="19"/><path class="hair" d="M296 15Q330 8 336 28Q342 52 318 50Q326 34 312 22Z"/></svg>` });
        place(body, shoulders - 0.13, heels + 0.06);
        this._ride = h("div", { class: "ride" },
            place(h("i", { class: "late" }), hips + gold, heels),
            place(h("i", { class: "hold" }, t("Hold")), shoulders, hips),
            place(h("i", { class: "gold" }), shoulders - gold, shoulders + gold),
            place(h("i", { class: "gold" }), hips - gold, hips + gold),
            body
        );
        this._word = h("span", { class: "word" }, t("Hold"));
        this.el = h("div", { class: "flop-strip" }, this._word, h("div", { class: "track" }, this._ride, h("i", { class: "line" })));
        this.update(0, false, false);
    }

    /** The flight's clock, whether they are arched, and whether the hold is over. */
    public update(u: number, held: boolean, done: boolean): void {
        this._ride.style.transform = `translateX(${u * ACROSS}%)`;
        this.el.classList.toggle("held", held);
        const { shoulders, hips } = this._at;
        const now = done ? "" : held ? (u > hips - 0.05 ? t("Let go") : t("Hold it")) : t("Hold");
        if (this._word.textContent !== now) this._word.textContent = now;
        this.el.classList.toggle("now", !done && (held ? u > hips - 0.05 : u > shoulders - 0.05));
    }

    /** What a part had to spare as it went over (cm; under it, if negative). */
    public stamp(part: Part, cm: number): void {
        const at = this._at[part === "shoulders" ? "shoulders" : part === "hips" ? "hips" : "heels"];
        const el = h("em", { class: part }, h("b", {}, `${cm > 0 ? "+" : ""}${cm}`), t(PART_NAME[part]));
        el.style.left = `${50 - at * ACROSS}%`;
        el.style.setProperty("--tone", cm < 0 ? TONE.bad : cm >= 6 ? TONE.great : TONE.good);
        this._ride.append(el);
    }
}

const CLAP_NAME = [tr("Steady"), tr("Quick"), tr("Flying")];

/** How fast the crowd has been asked to clap, before the run. */
export class ClapCard {
    public readonly el: HTMLElement;
    private readonly _name = h("b", {});
    private readonly _worth = h("span", {});
    private readonly _pips: HTMLElement[];

    constructor(ask: () => void, opts: { player?: Seat } = {}) {
        this._pips = CLAP_NAME.map(() => h("i", {}));
        this.el = h("div", { class: `clap-card${opts.player ? ` p${opts.player}` : ""}` },
            h("button", { type: "button", onPointerDown: ask }, cap("action", opts.player ?? 0), t("Quicker claps")),
            h("div", { class: "pips" }, ...this._pips),
            this._name,
            this._worth);
        this.set(0, 0);
    }

    public set(claps: number, cm: number): void {
        this._pips.forEach((p, i) => p.classList.toggle("on", i <= claps));
        this._name.textContent = t(CLAP_NAME[claps]);
        this._worth.textContent = t("+{n} cm", { n: cm });
    }

    /** On the clap: the pips jump. */
    public beat(): void {
        this.el.classList.remove("beat");
        void this.el.offsetWidth;
        this.el.classList.add("beat");
    }
}
