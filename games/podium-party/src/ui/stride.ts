import { STAND, WINDOW, type PlantGrade } from "../events/stride";
import type { Channel, Seat } from "../core/input";
import { h } from "./dom";
import { short } from "./glyphs";
import { shown, t, tr } from "../text/t";

/**
 * The stride ribbon: the athlete's footfalls as a broadcast-graphics ticker. Foot strikes slide in
 * from the right towards the plant line; tap as one crosses it. Printed in the same ink-and-paper
 * plate as the rest of the HUD, with a lean gauge underneath while you are driving out of the blocks.
 */
const PX_PER_SEC = 300;
const WIDTH = 440;
const HIT_X = 0.3;

/** Whoever's feet the ticker is showing: a stride, or the high jumper's quickening run. */
export interface Footfalls {
    readonly streak: number;
    readonly window: number;
    readonly inGroove: boolean;
    readonly balance: number;
    readonly lean: number;
    readonly speed: number;
    readonly steps: number;
    readonly cadence: number;
    /** The last one there is, if the run has an end. */
    readonly lastBeat?: number;
    nextBeat(): number;
    timeTo(beat: number): number;
    suggested(beat: number): "left" | "right" | "action";
}

const GRADE_TEXT: Record<PlantGrade, string> = { perfect: tr("Perfect"), good: tr("Good"), early: tr("Early"), late: tr("Late"), miss: tr("Missed"), double: tr("Alternate") };

export class StrideRibbon {
    public readonly el: HTMLElement;
    private readonly _track: HTMLElement;
    private readonly _tag: HTMLElement;
    private readonly _streak = h("b", { class: "st-streak" });
    private _window = 1;
    private readonly _speed: HTMLElement;
    private readonly _ch: Channel;
    private readonly _leanRow: HTMLElement;
    private readonly _leanCur: HTMLElement;
    private readonly _markers = new Map<number, HTMLElement>();
    private readonly _results = new Map<number, PlantGrade>();
    private _tagTimer = 0;
    private _leanShown = false;
    private readonly _gauges = new Map<string, { row: HTMLElement; fill: HTMLElement; cur: HTMLElement }>();
    private _pips: HTMLElement | null = null;

    constructor(opts: { leanGauge: boolean; seat?: Seat | null }) {
        this._ch = opts.seat ?? 0;
        const sweet = h("i", { class: "band sweet" });
        const danger = h("i", { class: "band danger" });
        const span = STAND.max + 0.6;
        sweet.style.left = `${(STAND.from / span) * 100}%`;
        sweet.style.width = `${((STAND.to - STAND.from) / span) * 100}%`;
        danger.style.left = `${(STAND.to / span) * 100}%`;
        danger.style.width = `${((span - STAND.to) / span) * 100}%`;
        this._leanCur = h("i", { class: "cur" });
        this._leanRow = h("div", { class: "st-lean" }, sweet, danger, this._leanCur, h("span", {}, t("Lean")));
        this._tag = h("div", { class: "st-tag" });
        this._speed = h("div", { class: "st-speed" });
        this._track = h("div", { class: "st-track" }, h("i", { class: "zone good" }), h("i", { class: "zone perfect" }), h("i", { class: "line" }));
        const good = this._track.querySelector(".good") as HTMLElement;
        const perfect = this._track.querySelector(".perfect") as HTMLElement;
        // Time is measured in fractions of the track so the plant line, timing zones and
        // incoming beats agree at every screen width, even on a split-screen ribbon.
        this._track.style.setProperty("--plant", `${100 * HIT_X}%`);
        good.style.width = `${(WINDOW.good * 200 * PX_PER_SEC) / WIDTH}%`;
        perfect.style.width = `${(WINDOW.perfect * 200 * PX_PER_SEC) / WIDTH}%`;
        const feedback = h("div", { class: "st-feedback" }, this._tag, this._streak, this._speed);
        this.el = h("div", { class: `stride${opts.seat ? ` seat${opts.seat}` : ""}` }, feedback, this._track, opts.leanGauge ? this._leanRow : null);
        this._leanShown = opts.leanGauge;
        if (!opts.leanGauge) this._leanRow.remove();
    }

    /**
     * A one-off gauge row under the ticker (block coil, skim arc, dip): `bands` are [from, to, class]
     * in 0..1 ("sweet" butter, "danger" vermilion, "ok" teal).
     */
    public gauge(key: string, label: string, bands: [number, number, string][]): void {
        this.hideGauge(key);
        const fill = h("i", { class: "fill" });
        const cur = h("i", { class: "cur" });
        const row = h("div", { class: `st-lean st-gauge g-${key}` }, ...bands.map(([a, b, c]) => {
            const band = h("i", { class: `band ${c}` });
            band.style.left = `${a * 100}%`;
            band.style.width = `${(b - a) * 100}%`;
            return band;
        }), fill, cur, h("span", {}, label));
        this._gauges.set(key, { row, fill, cur });
        this.el.append(row);
    }

    public setGauge(key: string, v: number, state = ""): void {
        const g = this._gauges.get(key);
        if (!g) return;
        const p = `${Math.max(0, Math.min(1, v)) * 100}%`;
        g.fill.style.width = p;
        g.cur.style.left = p;
        const cls = `st-lean st-gauge g-${key}${state ? ` ${state}` : ""}`;
        if (g.row.className !== cls) g.row.className = cls;
    }

    public hasGauge(key: string): boolean {
        return this._gauges.has(key);
    }

    public hideGauge(key: string): void {
        this._gauges.get(key)?.row.remove();
        this._gauges.delete(key);
    }

    /**
     * Hurdles rhythm: three stride pips and the take-off pip after landing. `n` strides counted so
     * far (null hides the row); `streak` clean 3-stride hurdles in a row.
     */
    public pips(n: number | null, streak = 0): void {
        if (n === null) {
            this._pips?.remove();
            this._pips = null;
            return;
        }
        if (!this._pips) {
            this._pips = h("div", { class: "st-pips" }, h("b", {}, "1"), h("b", {}, "2"), h("b", {}, "3"), h("b", { class: "up" }, t("UP")), h("em", {}));
            this.el.append(this._pips);
        }
        const kids = this._pips.querySelectorAll("b");
        kids.forEach((b, i) => {
            const lit = i < 3 ? n > i : n === 3;
            b.classList.toggle("lit", lit);
            b.classList.toggle("over", n > 3 && i < 3);
        });
        (this._pips.querySelector("em") as HTMLElement).textContent = streak > 1 ? `×${streak}` : "";
    }

    public showLean(on: boolean): void {
        if (on === this._leanShown) return;
        this._leanShown = on;
        if (on) this.el.append(this._leanRow);
        else this._leanRow.remove();
    }

    /** Called with each plant event so the marker keeps its result while it slides away. */
    public result(beat: number, grade: PlantGrade, err: number): void {
        if (beat > 0) {
            this._results.set(beat, grade);
        }
        this._tag.textContent = shown(GRADE_TEXT[grade]);
        if (grade !== "miss" && grade !== "double") {
            const ms = Math.round(err * 1000);
            this._tag.append(h("small", {}, t("{n} ms", { n: `${ms > 0 ? "+" : ""}${ms}` })));
        }
        this._tag.className = `st-tag on ${grade}`;
        this._tagTimer = 0.5;
    }

    public update(dt: number, r: Footfalls, kmh: string): void {
        if (this._speed.textContent !== kmh) this._speed.textContent = kmh;
        const streak = r.streak >= 3 ? `×${r.streak}` : "";
        if (this._streak.textContent !== streak) this._streak.textContent = streak;
        if (r.window !== this._window) {
            this._window = r.window;
            this._track.style.setProperty("--window", String(r.window));
        }
        this.el.classList.toggle("groove", r.inGroove);
        this.el.classList.toggle("danger", r.balance > 0.5);
        if (this._tagTimer > 0) {
            this._tagTimer -= dt;
            if (this._tagTimer <= 0) this._tag.className = "st-tag";
        }
        const nextBeat = r.nextBeat();
        const first = Math.floor(r.steps) - 1;
        const horizon = (WIDTH * (1 - HIT_X) + 30) / PX_PER_SEC;
        const last = r.lastBeat ?? Infinity;
        for (let b = Math.max(1, first); b <= last; b++) {
            const s = r.timeTo(b);
            if (s > horizon) break;
            if (s < -0.55) continue;
            let m = this._markers.get(b);
            if (!m) {
                m = h("div", { class: b === last ? "mk last" : "mk" }, h("span", {}));
                this._markers.set(b, m);
                this._track.append(m);
            }
            const res = this._results.get(b);
            if (!res) {
                const side = r.suggested(b);
                const key = b === last ? t("Jump") : short(side as "left", this._ch);
                if (m.dataset.side !== side) m.dataset.side = side;
                if (m.firstChild!.textContent !== key) {
                    m.firstChild!.textContent = key;
                    if (/[←→↑↓]/.test(key)) m.dataset.arrow = key;
                    else delete m.dataset.arrow;
                }
                m.classList.toggle("next", b === nextBeat);
            } else if (m.className !== `mk ${res}`) {
                m.className = `mk ${res}`;
                delete m.dataset.side;
                delete m.dataset.arrow;
                m.firstChild!.textContent = res === "miss" || res === "double" ? "×" : "";
            }
            m.style.transform = `translateX(calc(-50% + ${(100 * s * PX_PER_SEC) / WIDTH}cqw))`;
            m.style.opacity = String(s < -0.3 ? Math.max(0, 1 - (-0.3 - s) / 0.25) : s > horizon - 0.2 ? Math.max(0, (horizon - s) / 0.2) : 1);
        }
        for (const [b, m] of this._markers) {
            if (r.timeTo(b) < -0.6) {
                m.remove();
                this._markers.delete(b);
                this._results.delete(b);
            }
        }
        if (this._leanShown) {
            const span = STAND.max + 0.6;
            this._leanCur.style.left = `${Math.min(1, r.speed / span) * 100}%`;
            this._leanRow.classList.toggle("holding", r.lean > 0.5);
        }
    }
}
