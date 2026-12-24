import { cap } from "./glyphs";
import { h } from "./dom";
import "./teams.css";
import { t } from "../text/t";

/** One team, or sides? Two slips on the noticeboard, left and right, and whoever has a button can choose. */
export class TeamCard {
    public readonly el: HTMLElement;
    private readonly _one: HTMLElement;
    private readonly _two: HTMLElement;
    private readonly _fill = h("i", {});

    constructor(apartTitle: string, apartText: string, togetherText: string, on: { pick: (apart: boolean) => void; set: () => void }) {
        const slip = (apart: boolean, title: string, text: string) =>
            h("button", { type: "button", class: "team-slip", onPointerDown: () => on.pick(apart) }, h("span", { class: "k" }, cap(apart ? "right" : "left", 0)), h("b", {}, title), h("span", {}, text));
        this._one = slip(false, t("One team"), togetherText);
        this._two = slip(true, apartTitle, apartText);
        this.el = h(
            "div",
            { class: "team-card" },
            h("div", { class: "team-head" }, t("Who runs with whom?")),
            h("div", { class: "team-row" }, this._one, this._two),
            h("div", { class: "team-foot" }, h("button", { type: "button", onPointerDown: on.set }, cap("action", 0), t("That's the team"))),
            h("div", { class: "team-time" }, this._fill)
        );
        this.set(false);
    }

    public set(apart: boolean): void {
        this._one.classList.toggle("on", !apart);
        this._two.classList.toggle("on", apart);
    }

    /** 1 = all the time left, 0 = out of time. */
    public setTime(k: number): void {
        this._fill.style.width = `${Math.max(0, Math.min(1, k)) * 100}%`;
    }
}
