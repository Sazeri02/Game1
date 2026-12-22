import { TONE } from "./tone";
import type { Seat } from "../core/input";
import { cap } from "./glyphs";
import { h, lampDigits } from "./ui";
import "./vault.css";

export interface HeightFlag {
    label: string;
    at: number;
    tone: string;
}

/**
 * Naming the height: the bar's height in lamp digits over a rule that carries what there is to
 * beat (the leader, your best, the game record), and what clearing it would mean. The bar outside
 * moves as you choose.
 */
export class BarCard {
    public readonly el: HTMLElement;
    private readonly _num = h("span", {}, "");
    private readonly _big: HTMLElement;
    private readonly _caret = h("b", {});
    private readonly _tag = h("em", {});
    private readonly _fill = h("i", {});
    private readonly _less: HTMLButtonElement;
    private readonly _more: HTMLButtonElement;
    private _at = NaN;

    constructor(
        title: string,
        round: string,
        private readonly _from: number,
        private readonly _to: number,
        flags: HeightFlag[],
        on: { less: () => void; more: () => void; set: () => void },
        opts: { player?: Seat } = {}
    ) {
        const ch = opts.player ?? 0;
        this._big = h("div", { class: "bar-height" }, this._num, h("small", {}, "m"));
        this._less = h("button", { type: "button", onPointerDown: on.less }, cap("left", ch), "Lower") as HTMLButtonElement;
        this._more = h("button", { type: "button", onPointerDown: on.more }, "Raise", cap("right", ch)) as HTMLButtonElement;
        const rule = h("div", { class: "bar-rule" });
        rule.style.setProperty("--tick", `${(0.1 / (_to - _from)) * 100}%`);
        let last = -Infinity;
        for (const f of flags.filter((f) => f.at >= _from && f.at <= _to).sort((a, b) => a.at - b.at)) {
            const p = this._pct(f.at);
            const flag = h("i", { class: p - last < 24 ? "low" : "" }, h("span", {}, f.label));
            flag.style.left = `${p}%`;
            flag.style.setProperty("--tone", f.tone);
            // a hung flag frees the row for the one after it
            last = p - last < 24 ? -Infinity : p;
            rule.append(flag);
        }
        rule.append(this._caret);
        this.el = h("div", { class: `bar-card${opts.player ? ` p${opts.player}` : ""}` },
            h("div", { class: "bar-slip" },
                h("div", { class: "bar-head" }, h("span", {}, title), h("span", {}, round)),
                h("div", { class: "bar-pick" }, this._less, this._big, this._more),
                rule,
                h("div", { class: "bar-foot" }, h("button", { type: "button", onPointerDown: on.set }, cap("action", ch), "Set the bar"), this._tag),
                h("div", { class: "bar-time" }, this._fill)));
    }

    private _pct(v: number): number {
        return Math.max(0, Math.min(100, ((v - this._from) / (this._to - this._from)) * 100));
    }

    /** Shows a height, what clearing it means, and whether it can go lower or higher. */
    public set(v: number, tag: string, tone: string, min: number, max: number): void {
        if (v !== this._at) {
            this._big.classList.remove("bump");
            void this._big.offsetWidth;
            this._big.style.setProperty("--hop", v > this._at ? "8px" : "-8px");
            if (isFinite(this._at)) this._big.classList.add("bump");
            this._at = v;
        }
        this._num.replaceChildren(lampDigits(v.toFixed(2)));
        this._caret.style.left = `${this._pct(v)}%`;
        this._tag.textContent = tag;
        this._tag.style.setProperty("--tone", tone);
        this._less.disabled = v <= min + 1e-6;
        this._more.disabled = v >= max - 1e-6;
    }

    /** 1 = all the time left, 0 = out of time. */
    public setTime(k: number): void {
        this._fill.style.width = `${Math.max(0, Math.min(1, k)) * 100}%`;
    }
}

export interface VaultWindow {
    label: string;
    /** Centre, and the half-widths of the good and the perfect windows (0..1 along the strip). */
    at: number;
    good: number;
    perfect: number;
}

/** The pole's own clock: a marker runs from the plant to the top, past the two moments that matter. */
export class VaultStrip {
    public readonly el: HTMLElement;
    private readonly _cur = h("i", { class: "cur" });
    private readonly _track: HTMLElement;
    private readonly _wins: HTMLElement[];

    constructor(private readonly _windows: VaultWindow[]) {
        this._wins = _windows.map((w) => {
            const sweet = h("u", {});
            sweet.style.left = `${50 - (50 * w.perfect) / w.good}%`;
            sweet.style.right = sweet.style.left;
            const el = h("div", { class: "win" }, sweet, h("span", {}, w.label));
            el.style.left = `${(w.at - w.good) * 100}%`;
            el.style.width = `${w.good * 200}%`;
            return el;
        });
        this._track = h("div", { class: "track" }, ...this._wins, this._cur);
        this.el = h("div", { class: "vault-strip" }, this._track);
    }

    /** Marker position (0..1) and which window is next. */
    public update(p: number, next: number): void {
        this._cur.style.left = `${Math.max(0, Math.min(1, p)) * 100}%`;
        this._wins.forEach((el, i) => {
            const w = this._windows[i];
            el.classList.toggle("now", i === next && Math.abs(p - w.at) <= w.good);
            el.classList.toggle("done", i < next);
        });
    }

    /** Stamps where a press landed. */
    public hit(p: number, quality: "perfect" | "good" | "off"): void {
        const m = h("i", { class: "hit" });
        m.style.left = `${Math.max(0, Math.min(1, p)) * 100}%`;
        m.style.setProperty("--tone", quality === "perfect" ? TONE.great : quality === "good" ? TONE.good : TONE.bad);
        this._track.insertBefore(m, this._cur);
    }
}
