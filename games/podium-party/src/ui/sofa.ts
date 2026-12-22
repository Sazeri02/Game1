import type { Seat } from "../core/input";
import { h } from "./dom";
import { cap } from "./glyphs";
import { seatMark } from "./seat";
import { t } from "../text/t";

/** The question put to whoever isn't up: which side of the line will this one land? */
export interface SofaCall {
    title: string;
    low: string;
    high: string;
}

/** The slip the waiting players fill in: a row each, their two buttons, then a tick or a cross. */
export class SofaCard {
    public readonly el: HTMLElement;
    private readonly _rows = new Map<Seat, HTMLElement>();

    constructor(seats: readonly Seat[], call: SofaCall, noisy: boolean) {
        for (const seat of seats) {
            this._rows.set(
                seat,
                h("div", { class: `sofa-row seat${seat}` },
                    seatMark(seat),
                    h("span", { class: "sofa-low" }, cap("left", seat), call.low),
                    h("span", { class: "sofa-high" }, cap("right", seat), call.high),
                    h("i", { class: "sofa-mark", "aria-hidden": "true" }))
            );
        }
        this.el = h("div", { class: "sofa" },
            h("div", { class: "sofa-head" }, h("small", {}, t("From the sofa")), h("b", {}, call.title)),
            ...this._rows.values(),
            noisy ? h("div", { class: "sofa-foot" }, ...seats.map((s) => cap("action", s)).filter((c, i, all) => all.findIndex((o) => o.textContent === c.textContent && o.className === c.className) === i), t("makes a noise")) : null);
    }

    public pick(seat: Seat, high: boolean): void {
        const row = this._rows.get(seat);
        if (!row) return;
        row.classList.toggle("low", !high);
        row.classList.toggle("high", high);
    }

    public lock(): void {
        this.el.classList.add("locked");
    }

    public settle(seat: Seat, right: boolean | null): void {
        const row = this._rows.get(seat);
        if (!row) return;
        row.classList.add(right === null ? "none" : right ? "right" : "wrong");
        row.querySelector(".sofa-mark")!.textContent = right === null ? "–" : right ? "✓" : "✕";
    }

    /** Somebody is making a noise: their badge jumps. */
    public bounce(seat: Seat): void {
        const mark = this._rows.get(seat)?.querySelector(".seat-mark");
        mark?.animate?.([{ transform: "none" }, { transform: "translateY(-9px) rotate(-14deg) scale(1.25)" }, { transform: "none" }], { duration: 220, easing: "ease-out" });
    }
}
