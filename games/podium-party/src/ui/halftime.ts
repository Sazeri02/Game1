import type { Seat } from "../core/input";
import type { RoundLine } from "../game/types";
import { cap, caps, phrase } from "./glyphs";
import { h, rich } from "./dom";
import { seatMark } from "./seat";
import "./halftime.css";
import { shown, t } from "../text/t";

/** What the Half-time Show puts on the screen: a card for each round, a dial for each head, and who is on which end of the rope. */

const NS = "http://www.w3.org/2000/svg";
const svg = (tag: string, at: Record<string, string | number>, ...kids: Element[]): SVGElement => {
    const el = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(at)) el.setAttribute(k, String(v));
    el.append(...kids);
    return el;
};

/** Before a round: what it is called, the one thing to know, and what everybody presses. */
export function roundCard(no: number, of: number, name: string, idea: string, cues: readonly string[], seats: readonly Seat[]): HTMLElement {
    return h(
        "div",
        { class: "round-card" },
        h("div", { class: "rc-no" }, ...rich(t("Round {n} of {of}"), { n: h("b", {}, String(no)), of: String(of) }).map((x) => (x instanceof HTMLElement ? x : h("small", {}, x)))),
        h("div", { class: "rc-body" }, h("h2", {}, name), h("p", {}, phrase(idea)), h("div", { class: "rc-keys" }, ...seats.map((s) => h("span", {}, seatMark(s), caps(cues, s)))))
    );
}

/** After it: how each of them got on, and what the show has been worth so far. */
export function roundBoard(name: string, lines: readonly RoundLine[], totals: readonly number[], who: (s: Seat) => string): HTMLElement {
    return h(
        "div",
        { class: "round-board" },
        h("div", { class: "rb-head" }, name),
        ...lines.map((l) => h("div", { class: `rb-row seat${l.seat}` }, seatMark(l.seat), h("span", { class: "nm" }, who(l.seat)), h("span", { class: "said" }, l.said), h("em", {}, l.points ? `+${l.points}` : "0"), h("b", {}, String(totals[l.seat])))),
        h("div", { class: "rb-foot" }, t("Points tonight are points tonight, however you came by them."))
    );
}

/** A foam head's lean, as a needle over an arc: bright where a foot under it does the most good, and an end you do not want to see. */
export class LeanDial {
    public readonly el: HTMLElement;
    private readonly _needle: SVGElement;
    private readonly _bands: [SVGElement, SVGElement];
    private readonly _keys: [HTMLElement, HTMLElement];

    /** `good`/`great`: where the bright bands start, of a lean that ends at 1. */
    constructor(seat: Seat, good: number, great: number) {
        const at = (k: number, r: number) => `${(Math.sin(k * SWING) * r).toFixed(2)} ${(-Math.cos(k * SWING) * r).toFixed(2)}`;
        const arc = (a: number, b: number, r: number) => `M${at(a, r)}A${r} ${r} 0 0 ${b > a ? 1 : 0} ${at(b, r)}`;
        const band = (s: 1 | -1) => svg("g", { class: "ld-band" }, svg("path", { class: "ld-good", d: arc(s * good, s * great, 78) }), svg("path", { class: "ld-great", d: arc(s * great, s * 0.95, 78) }), svg("path", { class: "ld-gone", d: arc(s * 0.95, s * 1.08, 78) }));
        this._bands = [band(-1), band(1)];
        const head = svg("g", { transform: "translate(0 -78)" }, svg("circle", { class: "ld-head", r: 15 }));
        this._needle = svg("g", { class: "ld-needle" }, svg("path", { d: "M0 0V-62" }), head);
        this._keys = [cap("left", seat), cap("right", seat)];
        this.el = h(
            "div",
            { class: `lean-dial seat${seat}`, "aria-hidden": "true" },
            h("span", { class: "ld-key l" }, this._keys[0]),
            svg("svg", { viewBox: "-104 -100 208 112" }, svg("path", { class: "ld-road", d: arc(-1.08, 1.08, 78) }), ...this._bands, this._needle, svg("circle", { class: "ld-hub", r: 7 })) as unknown as HTMLElement,
            h("span", { class: "ld-key r" }, this._keys[1]),
            h("span", { class: "ld-seat" }, seatMark(seat))
        );
    }

    /** `lean` -1 to 1; `down`: it has gone, and there is nothing to be done for a moment. */
    public set(lean: number, good: number, down: boolean): void {
        this._needle.setAttribute("transform", `rotate(${((lean * SWING * 180) / Math.PI).toFixed(1)})`);
        this.el.classList.toggle("down", down);
        const ripe = !down && Math.abs(lean) >= good;
        for (const [i, s] of [-1, 1].entries()) {
            const on = ripe && Math.sign(lean) === s;
            this._bands[i].classList.toggle("on", on);
            this._keys[i].classList.toggle("lit", on);
        }
    }

    /** A foot went down: say how well. */
    public tap(kind: "tiny" | "good" | "great" | "wrong"): void {
        this.el.dataset.tap = "";
        void this.el.offsetWidth;
        this.el.dataset.tap = kind;
    }
}
const SWING = 1.12;

/** The caller's clock for the tug: a ring that closes on the call, and which kind of call it is. */
export class CallRing {
    public readonly el: HTMLElement;
    private readonly _ring: SVGElement;
    private readonly _word = h("b", {}, "");
    private readonly _pips = new Map<Seat, HTMLElement>();

    constructor(sides: readonly [readonly Seat[], readonly Seat[]]) {
        this._ring = svg("circle", { class: "cr-ring", r: 90 });
        const plate = (seats: readonly Seat[], side: string) =>
            h(
                "div",
                { class: `cr-side ${side}` },
                ...seats.map((s) => {
                    const pip = h("i", {}, "");
                    this._pips.set(s, pip);
                    return h("div", { class: `cr-seat seat${s}` }, seatMark(s), cap("action", s), pip);
                })
            );
        this.el = h(
            "div",
            { class: "call-ring" },
            plate(sides[0], "l"),
            h("div", { class: "cr-dial" }, svg("svg", { viewBox: "-104 -104 208 208" }, svg("circle", { class: "cr-goal", r: 58 }), this._ring) as unknown as HTMLElement, this._word),
            plate(sides[1], "r")
        );
    }

    /** `to`: 1 as the last call passes, 0 on this one. */
    public set(kind: "heave" | "wait" | "last" | "rest", to: number): void {
        if (this.el.dataset.kind !== kind) {
            this.el.dataset.kind = kind;
            this._word.textContent = { heave: t("Heave!"), wait: t("Wait for it"), last: t("Last heave!"), rest: "" }[kind];
        }
        this._ring.setAttribute("r", String((58 + 42 * Math.max(0, Math.min(1, to))).toFixed(1)));
        this.el.classList.toggle("now", Math.abs(to) < 0.12);
    }

    public tap(seat: Seat, said: string, tone: "great" | "good" | "bad"): void {
        const p = this._pips.get(seat);
        if (!p) return;
        p.textContent = shown(said);
        p.className = "";
        void p.offsetWidth;
        p.className = tone;
    }
}
