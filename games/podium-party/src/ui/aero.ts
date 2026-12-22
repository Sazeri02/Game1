import { h } from "./ui";
import { short } from "./glyphs";
import { shown, t } from "../text/t";

/** Angle-of-attack scale on the gauge (degrees, bottom..top). */
const A_MIN = -6;
const A_MAX = 20;
/** The lift band and the stall line (degrees). */
export const AERO = { liftFrom: 4, liftTo: 10, stall: 13 } as const;

/**
 * The javelin's flight panel: a wind vane (where the wind is coming from, and how hard, gusts and
 * all) and the spear's angle of attack against the air on a printed strip, with the lift band in
 * butter and the stall in vermilion. ← / → pitch the nose; let go and it weather-vanes nose-down.
 */
export class AeroGauge {
    public readonly el: HTMLElement;
    private readonly _vane: SVGGElement;
    private readonly _wind: HTMLElement;
    private readonly _cur: HTMLElement;
    private readonly _tag: HTMLElement;
    private readonly _strip: HTMLElement;

    constructor() {
        const pct = (a: number) => ((a - A_MIN) / (A_MAX - A_MIN)) * 100;
        const band = (from: number, to: number, cls: string) => {
            const b = h("i", { class: `band ${cls}` });
            b.style.bottom = `${pct(from)}%`;
            b.style.height = `${pct(to) - pct(from)}%`;
            return b;
        };
        const vane = h("div", { class: "aero-vane" });
        vane.innerHTML = `<svg viewBox="-40 -40 80 80" width="84" height="84">
            <circle r="34" fill="#f6eedc" stroke="#1f1a2e" stroke-width="5"/>
            <path d="M-30 0H-24M24 0H30M0 -30V-24M0 24V30" stroke="#1f1a2e" stroke-width="3"/>
            <g class="arrow"><path d="M-22 0H14" stroke="#1f1a2e" stroke-width="6" stroke-linecap="round"/><path d="M24 0L8 -11L8 11Z" fill="#e24e33" stroke="#1f1a2e" stroke-width="3" stroke-linejoin="round"/><path d="M-22 0L-30 -9M-22 0L-30 9" stroke="#1f1a2e" stroke-width="4" stroke-linecap="round"/></g>
        </svg>`;
        this._vane = vane.querySelector(".arrow") as SVGGElement;
        this._wind = h("div", { class: "aero-wind" });
        this._cur = h("i", { class: "cur" });
        this._strip = h("div", { class: "aero-strip" }, band(AERO.liftFrom, AERO.liftTo, "lift"), band(AERO.stall, A_MAX, "stall"), h("i", { class: "zero", style: { bottom: `${pct(0)}%` } }), this._cur);
        this._tag = h("div", { class: "aero-tag" }, t("Pitch"));
        this.el = h("div", { class: "aero" }, h("div", { class: "aero-left" }, vane, this._wind), h("div", { class: "aero-right" }, this._strip, this._tag));
    }

    /**
     * @param wind  wind along the throw (m/s): positive = tailwind
     * @param alpha angle of attack (degrees), null before the release
     */
    public update(wind: number, alpha: number | null, stalled: boolean): void {
        // the arrow points where the wind blows TO (screen right = down the field)
        const s = Math.min(1, Math.abs(wind) / 3);
        this._vane.setAttribute("transform", `rotate(${wind >= 0 ? 0 : 180}) scale(${0.65 + 0.35 * s})`);
        this._wind.textContent = `${t(Math.abs(wind) < 0.15 ? "CALM" : wind > 0 ? "TAIL" : "HEAD")} ${shown(Math.abs(wind).toFixed(1))}`;
        this.el.classList.toggle("live", alpha !== null);
        if (alpha === null) return;
        const p = Math.max(0, Math.min(100, ((alpha - A_MIN) / (A_MAX - A_MIN)) * 100));
        this._cur.style.bottom = `${p}%`;
        const lift = alpha >= AERO.liftFrom && alpha <= AERO.liftTo;
        this._tag.textContent = stalled ? t("STALL!") : lift ? t("LIFT") : alpha < AERO.liftFrom ? t("Nose up {key}", { key: short("right", 0) }) : t("{key} Nose down", { key: short("left", 0) });
        this._tag.className = `aero-tag${stalled ? " stall" : lift ? " lift" : ""}`;
    }
}
