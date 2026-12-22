import type { Seat } from "../core/input";
import { GRIP, PULL, SHOUT, TILT, type Grade } from "../events/lift";
import { shown, t } from "../text/t";
import { h } from "./dom";
import { cap } from "./glyphs";
import "./lift.css";

/** Pixels a second, and where the line is (0..1 across). */
const PX = 270;
const WIDTH = 460;
const LINE = 0.24;

export interface Coming {
    /** Its name, while it is on its way: the same thing keeps the same one. */
    id: string;
    /** Seconds until it. */
    at: number;
    kind: "press" | "release";
    word: string;
    /** Half the gold, and half the green (s). */
    perfect: number;
    good: number;
}

/**
 * One line, and things coming to it: press as the first gets there and keep hold, let go as the next does, and
 * then press on every shout. Under it a spirit level, and over it what the three judges think.
 */
export class LiftPanel {
    public readonly el: HTMLElement;
    private readonly _lane: HTMLElement;
    private readonly _marks = new Map<string, HTMLElement>();
    private readonly _hold = h("i", { class: "hold" });
    private readonly _gold = h("i", { class: "gold" });
    private readonly _good = h("i", { class: "good" });
    private readonly _said = h("b", { class: "said" });
    private readonly _bubble = h("b", {});
    private readonly _level: HTMLElement;
    private readonly _ends: HTMLElement[];
    private readonly _lamps: HTMLElement[];
    private readonly _legs = h("i", {});
    private readonly _legsRow: HTMLElement;
    private _clear = 0;

    constructor(kg: number, seat: Seat | 0) {
        this._lane = h("div", { class: "lp-lane" }, this._good, this._gold, this._hold, h("i", { class: "line" }), this._said);
        this._lane.style.setProperty("--line", `${LINE * 100}%`);
        const glass = h("div", { class: "glass" }, h("i", { class: "mid" }), this._bubble);
        glass.style.setProperty("--ok", `${(TILT.still / TILT.lost) * 100}%`);
        this._ends = [h("span", { class: "end" }, cap("left", seat)), h("span", { class: "end" }, cap("right", seat))];
        this._level = h("div", { class: "lp-level" }, this._ends[0], glass, this._ends[1]);
        this._lamps = [0, 1, 2].map(() => h("i", {}));
        this._legsRow = h("div", { class: "lp-legs" }, h("span", {}, t("Up")), h("div", {}, this._legs));
        this.el = h("div", { class: `lift-panel${seat ? ` p${seat}` : ""}` },
            h("div", { class: "lp-top" }, h("b", {}, t("{n} kg", { n: kg })), this._legsRow, h("div", { class: "lp-lamps" }, ...this._lamps)),
            this._lane,
            this._level);
        this.stage("grip");
    }

    public stage(s: "grip" | "stand" | "hold"): void {
        this.el.dataset.stage = s;
    }

    /** What is on its way to the line. `held`: the button is down, and is meant to be until the next of them. */
    public show(list: readonly Coming[], held: boolean, dt: number): void {
        const next = list[0];
        if (next) {
            for (const [el, s] of [[this._gold, next.perfect], [this._good, next.good]] as const) {
                el.style.left = `${((LINE * WIDTH - s * PX) / WIDTH) * 100}%`;
                el.style.width = `${((2 * s * PX) / WIDTH) * 100}%`;
            }
        }
        const seen = new Set<string>();
        for (const c of list) {
            seen.add(c.id);
            let el = this._marks.get(c.id);
            if (!el) {
                el = h("div", { class: `mark ${c.kind}` }, h("span", {}, c.word));
                this._marks.set(c.id, el);
                this._lane.append(el);
            }
            el.style.transform = `translateX(${(LINE * WIDTH + c.at * PX).toFixed(1)}px)`;
            el.classList.toggle("near", Math.abs(c.at) <= c.good);
        }
        for (const [id, el] of this._marks) if (!seen.has(id)) (el.remove(), this._marks.delete(id));
        const off = list.find((c) => c.kind === "release");
        const on = list.find((c) => c.kind === "press");
        const from = held ? 0 : (on?.at ?? 0);
        this._hold.style.display = off ? "" : "none";
        if (off) {
            this._hold.style.left = `${((LINE * WIDTH + from * PX) / WIDTH) * 100}%`;
            this._hold.style.width = `${(Math.max(0, (off.at - from) * PX) / WIDTH) * 100}%`;
            this._hold.classList.toggle("on", held);
        }
        if (this._clear > 0 && (this._clear -= dt) <= 0) this._said.className = "said";
    }

    /** How the last one was: "On it", "40 ms late". */
    public say(grade: Grade, text: string): void {
        this._said.textContent = shown(text);
        this._said.className = "said";
        void this._said.offsetWidth;
        this._said.className = `said ${grade}`;
        this._clear = 0.6;
    }

    /** How far up the legs are (0..1; below nought they are losing). */
    public legs(up: number): void {
        this._legs.style.width = `${Math.max(0, Math.min(1, (up + 0.42) / 1.42)) * 100}%`;
        this._legsRow.classList.toggle("low", up < 0);
    }

    /** Degrees off level, right end down being positive (as it looks on the screen). */
    public level(tilt: number, left: boolean, right: boolean): void {
        this._bubble.style.left = `${50 - Math.max(-1, Math.min(1, tilt / TILT.lost)) * 46}%`;
        this._level.classList.toggle("off", Math.abs(tilt) > TILT.still);
        this._level.classList.toggle("bad", Math.abs(tilt) > TILT.lost * 0.66);
        const want = Math.abs(tilt) > TILT.still ? Math.sign(tilt) : 0;
        this._ends[0].classList.toggle("want", want < 0);
        this._ends[1].classList.toggle("want", want > 0);
        this._ends[0].classList.toggle("lit", left);
        this._ends[1].classList.toggle("lit", right);
    }

    /** Judges who are happy, and how nearly the next one is (0..1). */
    public lamps(n: number, next: number): void {
        this._lamps.forEach((l, i) => {
            l.classList.toggle("on", i < n);
            l.style.setProperty("--k", i === n ? String(Math.max(0, Math.min(1, next))) : i < n ? "1" : "0");
        });
    }
}

/** The windows of each stage, in seconds, for something this heavy. */
export const HALF = { grip: GRIP, pull: PULL, shout: SHOUT };
