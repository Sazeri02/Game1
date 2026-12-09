import { StrideRunner, STAND, WINDOW, type PlantGrade } from "../events/stride";
import { h } from "./ui";

/**
 * The stride ribbon: the athlete's footfalls as a broadcast-graphics ticker. Foot strikes slide in
 * from the right towards the plant line; tap as one crosses it. Printed in the same ink-and-paper
 * plate as the rest of the HUD, with a lean gauge underneath while you are driving out of the blocks.
 */
const PX_PER_SEC = 300;
const WIDTH = 440;
const HIT_X = 0.3;

const GRADE_TEXT: Record<PlantGrade, string> = { perfect: "Perfect", good: "Good", early: "Early", late: "Late", miss: "Missed", double: "Twice" };

export class StrideRibbon {
    public readonly el: HTMLElement;
    private readonly _track: HTMLElement;
    private readonly _tag: HTMLElement;
    private readonly _speed: HTMLElement;
    private readonly _leanRow: HTMLElement;
    private readonly _leanCur: HTMLElement;
    private readonly _markers = new Map<number, HTMLElement>();
    private readonly _results = new Map<number, PlantGrade>();
    private _tagTimer = 0;
    private _leanShown = false;
    private readonly _gauges = new Map<string, { row: HTMLElement; fill: HTMLElement; cur: HTMLElement }>();
    private _pips: HTMLElement | null = null;

    constructor(opts: { leanGauge: boolean; seat?: 1 | 2 | null }) {
        const sweet = h("i", { class: "band sweet" });
        const danger = h("i", { class: "band danger" });
        const span = STAND.max + 0.6;
        sweet.style.left = `${(STAND.from / span) * 100}%`;
        sweet.style.width = `${((STAND.to - STAND.from) / span) * 100}%`;
        danger.style.left = `${(STAND.to / span) * 100}%`;
        danger.style.width = `${((span - STAND.to) / span) * 100}%`;
        this._leanCur = h("i", { class: "cur" });
        this._leanRow = h("div", { class: "st-lean" }, sweet, danger, this._leanCur, h("span", {}, "Lean"));
        this._tag = h("div", { class: "st-tag" });
        this._speed = h("div", { class: "st-speed" });
        this._track = h("div", { class: "st-track" }, h("i", { class: "zone good" }), h("i", { class: "zone perfect" }), h("i", { class: "line" }));
        const good = this._track.querySelector(".good") as HTMLElement;
        const perfect = this._track.querySelector(".perfect") as HTMLElement;
        const hit = WIDTH * HIT_X;
        good.style.left = `${hit - WINDOW.good * PX_PER_SEC}px`;
        good.style.width = `${WINDOW.good * 2 * PX_PER_SEC}px`;
        perfect.style.left = `${hit - WINDOW.perfect * PX_PER_SEC}px`;
        perfect.style.width = `${WINDOW.perfect * 2 * PX_PER_SEC}px`;
        (this._track.querySelector(".line") as HTMLElement).style.left = `${hit}px`;
        this.el = h("div", { class: `stride${opts.seat ? ` seat${opts.seat}` : ""}` }, this._tag, this._speed, this._track, opts.leanGauge ? this._leanRow : null);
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
            this._pips = h("div", { class: "st-pips" }, h("b", {}, "1"), h("b", {}, "2"), h("b", {}, "3"), h("b", { class: "up" }, "UP"), h("em", {}));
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
            const m = this._markers.get(beat);
            if (m) m.className = `mk ${grade}`;
        }
        if (grade === "perfect") this._say("Perfect", grade);
        else if (grade === "good") this._say("Good", grade);
        else if (grade === "early" || grade === "late") this._say(GRADE_TEXT[grade], grade);
        else this._say(GRADE_TEXT[grade], grade);
        void err;
    }

    private _say(text: string, cls: string): void {
        this._tag.textContent = text;
        this._tag.className = `st-tag on ${cls}`;
        this._tagTimer = 0.5;
    }

    public update(dt: number, r: StrideRunner, kmh: string): void {
        this._speed.textContent = kmh;
        this.el.classList.toggle("groove", r.inGroove);
        this.el.classList.toggle("danger", r.balance > 0.5);
        if (this._tagTimer > 0) {
            this._tagTimer -= dt;
            if (this._tagTimer <= 0) this._tag.className = "st-tag";
        }
        const cad = r.cadence;
        const first = Math.floor(r.steps) - 1;
        const horizon = (WIDTH * (1 - HIT_X) + 30) / PX_PER_SEC;
        for (let b = Math.max(1, first); b <= Math.ceil(r.steps + horizon * cad) + 1; b++) {
            const t = (b - r.steps) / cad;
            if (t > horizon || t < -0.55) continue;
            let m = this._markers.get(b);
            if (!m) {
                m = h("div", { class: "mk" }, h("span", {}));
                this._markers.set(b, m);
                this._track.append(m);
            }
            const res = this._results.get(b);
            const key = r.suggested(b);
            if (!res) {
                const label = key === "left" ? "←" : "→";
                if (m.firstChild!.textContent !== label) m.firstChild!.textContent = label;
                if (m.className !== "mk") m.className = "mk";
                if (b === r.nextBeat()) m.classList.add("next");
            } else if (m.className !== `mk ${res}`) {
                m.className = `mk ${res}`;
                m.firstChild!.textContent = res === "miss" ? "×" : "";
            }
            m.style.transform = `translateX(${WIDTH * HIT_X + t * PX_PER_SEC - 15}px)`;
            m.style.opacity = String(t < -0.3 ? Math.max(0, 1 - (-0.3 - t) / 0.25) : t > horizon - 0.2 ? Math.max(0, (horizon - t) / 0.2) : 1);
        }
        for (const [b, m] of this._markers) {
            if ((b - r.steps) / cad < -0.6) {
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
