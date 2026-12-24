import type { Game } from "../game/game";
import { seatAction, type Seat } from "../core/input";
import { h } from "./dom";
import { cap } from "./glyphs";
import "./primer.css";
import { t } from "../text/t";

/** Nobody answering: the show goes on without them (s). */
const PATIENCE = 25;

/**
 * SHOWTIME's own introduction, the first time anybody fills all five bands: the picture holds, the
 * stripe is explained with the stripe itself, and the first call is offered there and then.
 */
export class ShowtimePrimer {
    public readonly el: HTMLElement;
    private _age = 0;
    private _answer: "call" | "keep" | null = null;

    constructor(private readonly _game: Game, private readonly _seat: 0 | Seat) {
        const press = (answer: "call" | "keep") => (e: Event) => {
            e.stopPropagation();
            this._answer = answer;
        };
        const row = (key: "showtime" | "action", text: string, answer: "call" | "keep") => h("button", { class: `bar${answer === "call" ? " primary" : ""}`, onclick: press(answer) }, cap(key, _seat), h("span", {}, text));
        this.el = h(
            "div",
            { class: `primer${_seat ? ` p${_seat}` : ""}`, role: "dialog", "aria-label": t("Introducing SHOWTIME") },
            h("div", { class: "pr-card" },
                h("div", { class: "pr-kick" }, _seat ? t("Player {seat} has the crowd", { seat: _seat }) : t("The crowd is yours")),
                h("div", { class: "pr-bands", "aria-hidden": true }, ...[0, 1, 2, 3, 4].map(() => h("i", {}))),
                h("b", { class: "pr-big" }, t("SHOWTIME")),
                h("p", {}, t("All five bands are lit. Call it, and for eight seconds your timing can be 40% looser and your legs run 3% quicker. Then the stripe is empty and you start again.")),
                h("p", { class: "pr-aside" }, t("It keeps until you want it. Somewhere that matters is a good place.")),
                h("div", { class: "pr-keys" }, row("action", t("Keep it for later"), "keep"), row("showtime", t("Call it now"), "call"))
            )
        );
    }

    /** True once it has been answered (or nobody is there). */
    public update(dt: number): boolean {
        this._age += dt;
        const ctl = this._game.input;
        // a short grace, so a thumb that was busy a moment ago does not answer for its owner
        if (this._age > 0.5) {
            const pressed = (b: "showtime" | "action") => ctl.pressed(this._seat ? seatAction(this._seat, b) : b);
            if (pressed("showtime")) this._answer = "call";
            else if (pressed("action")) this._answer = "keep";
        }
        return !!this._answer || this._age > PATIENCE;
    }

    public get called(): boolean {
        return this._answer === "call";
    }
}
