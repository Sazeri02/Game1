import type { Seat } from "../core/input";
import { h } from "./dom";
import { cap } from "./glyphs";
import { t, tn } from "../text/t";

/**
 * The director's call: a clapperboard slate offering a second take for crowd bands. The bands
 * that would be spent flash; a strip along the bottom runs down the time left to decide.
 * Tapping the slate (touch) takes it.
 */
export class RetakeCard {
    public readonly el: HTMLElement;
    private readonly _fill = h("i", { class: "rt-fill" });

    constructor(scene: string, take: number, bands: number, cost: number, onTake: () => void, onKeep: () => void, opts: { player?: Seat; lesson?: string } = {}) {
        const ch = opts.player ?? 0;
        const pips: HTMLElement[] = [];
        for (let i = 0; i < 5; i++) {
            const lit = i < Math.floor(bands);
            const spent = lit && i >= Math.floor(bands) - cost;
            pips.push(h("u", { class: `rt-pip${lit ? " lit" : ""}${spent ? " spend" : ""}` }));
        }
        this.el = h(
            "div",
            { class: `rt${opts.player ? ` p${opts.player}` : ""}` },
            h("div", { class: "rt-slate", onPointerDown: onTake },
                h("div", { class: "rt-clapper" }),
                h("div", { class: "rt-row" }, h("span", {}, t("DIRECTOR’S CALL")), h("span", {}, t("TAKE {n}", { n: take }))),
                h("b", { class: "rt-big" }, t("RETAKE?")),
                h("div", { class: "rt-row rt-scene" }, h("span", {}, scene), h("span", { class: "rt-pips" }, ...pips)),
                opts.lesson ? h("p", { class: "rt-lesson" }, opts.lesson) : null,
                h("div", { class: "rt-keys" }, h("span", {}, cap("action", ch), bands >= 5 ? t("Roll it again: spends your SHOWTIME") : tn(cost, "Roll it again, −{n} band", "Roll it again, −{n} bands")), h("span", { class: "rt-keep", onPointerDown: (e: Event) => { e.stopPropagation(); onKeep(); } }, cap("right", ch), t("Keep it"))),
                h("div", { class: "rt-time" }, this._fill)
            )
        );
    }

    /** 1 = all the time left, 0 = out of time. */
    public setTime(k: number): void {
        this._fill.style.width = `${Math.max(0, Math.min(1, k)) * 100}%`;
    }
}
