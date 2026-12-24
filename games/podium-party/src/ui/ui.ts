import { fit } from "./fit";
import { seatAction, type Action, type Button, type Channel, type Input, type MenuAction, type Seat } from "../core/input";
import type { AudioSystem, SoundCue } from "../core/audio";
import type { EventInfo, StageId } from "../game/types";
import { ordinalParts, shown, t, told, tr } from "../text/t";
import { ICONS, icon, pictogram, type BadgeId } from "./icons";
import { noteRow } from "./noteRow";
import { poster } from "./posters";
import { TONE } from "./tone";
import { ordinal } from "./parts";
import { seatMark } from "./seat";
import { SeatTags, type SeatTag } from "./seatTags";
import "./party.css";
import { asIs, h, rich } from "./dom";
import { cap, caps, phrase } from "./glyphs";
import "./access.css";

export { h };

/**
 * Lamp-board digits. The dot-matrix face draws its full stop as a cross of lamps, which reads as
 * "+", so the decimal point is a single drawn lamp instead.
 */
export function lampDigits(text: string): HTMLElement {
    text = shown(text);
    const span = h("span", { class: "lampnum", role: "img", "aria-label": text });
    for (const part of text.split(/([.,])/)) {
        if (part === "." || part === ",") span.append(h("i", { class: part === "." ? "dp" : "dp comma" }));
        else if (part) span.append(part);
    }
    return span;
}

const NAV: readonly [MenuAction, number, number][] = [
    ["navUp", 0, -1],
    ["navDown", 0, 1],
    ["navLeft", -1, 0],
    ["navRight", 1, 0],
];

interface ScreenOpts {
    onBack?: () => void;
    focus?: HTMLElement | null;
    passthrough?: boolean;
}

/** A place on a plate, with whatever the language writes round the number. */
function placing(n: number): HTMLElement {
    const { before, number, after, raised } = ordinalParts(n);
    const small = (text: string) => (text.length ? (raised ? h("sup", {}, text) : /^\p{Script=Han}|^\p{Script=Hangul}/u.test(text) ? h("small", {}, text) : asIs(text)) : null);
    return h("span", {}, small(before), number, small(after));
}

/** About how wide a line is, in small Latin letters: the others are printed on a square. */
function breadth(text: string): number {
    let wide = 0;
    for (const c of text) wide += /[\u1100-\uffdc]/.test(c) ? 2.5 : /[\u0400-\u04ff]/.test(c) ? 1.2 : /[A-ZÀ-Þ]/.test(c) ? 1.08 : 1;
    return wide;
}

/** A stamp keeps clear of the standings: a long word (they come longer in German) is printed smaller. */
function stampFit(text: string, size: "md" | "lg" | "xl"): string {
    return Math.min(1, { md: 23, lg: 14, xl: 11 }[size] / Math.max(1, breadth(shown(text)))).toFixed(3);
}

export class UI {
    public readonly root: HTMLElement;
    public readonly hud: Hud;
    private _screen: HTMLElement | null = null;
    private _overlay: HTMLElement | null = null;
    private _opts: ScreenOpts = {};
    private _overlayOpts: ScreenOpts = {};
    private _focus: HTMLElement | null = null;
    private readonly _fade: HTMLElement;

    constructor(
        private readonly _input: Input,
        private readonly _audio: AudioSystem
    ) {
        this.root = document.getElementById("ui")!;
        this.hud = new Hud(this.root, _input);
        // screen transitions: the five stripe bands sweep across instead of a fade to black
        this._fade = h("div", { class: "wipe" }, h("div"), h("div"), h("div"), h("div"), h("div"));
        document.body.append(this._fade);
        // Native Tab, pointer and controller navigation share one active item.
        const follow = (e: Event) => {
            const t = (e.target as HTMLElement).closest<HTMLElement>("[data-nav]");
            if (t && t !== this._focus && this._activeRoot()?.contains(t)) this.setFocus(t, false);
        };
        this.root.addEventListener("pointerover", follow);
        this.root.addEventListener("focusin", follow);
        // a second press while the bands sweep over must not start a second event
        this.root.addEventListener(
            "click",
            (e) => {
                if (!this._spent.some((el) => el.contains(e.target as Node))) return;
                e.stopImmediatePropagation();
                e.preventDefault();
            },
            true
        );
        // Changing an option can rebuild its row. Preserve that spot for the next key press.
        this.root.addEventListener("click", (e) => {
            const root = this._activeRoot();
            const t = (e.target as HTMLElement).closest<HTMLElement>("[data-nav]");
            if (!root || !t || !root.contains(t)) return;
            const row = t.parentElement!;
            const index = Array.from(row.children).indexOf(t);
            const hadFocus = document.activeElement === t;
            setTimeout(() => {
                if (this._activeRoot() !== root || t.isConnected || !row.isConnected) return;
                const item = row.children.item(index) as HTMLElement | null;
                if (!item?.hasAttribute("data-nav")) return;
                this.setFocus(item, false);
                if (hadFocus) item.focus({ preventScroll: true });
            }, 0);
        }, true);
        this.root.addEventListener("click", (e) => {
            const t = (e.target as HTMLElement).closest?.("button, [data-nav]");
            if (t) this._audio.select();
        });
    }

    private _activeRoot(): HTMLElement | null {
        return this._overlay ?? this._screen;
    }

    /** Replaces the current screen. */
    public show(el: HTMLElement | null, opts: ScreenOpts = {}): void {
        if (this._screen) {
            const old = this._screen;
            old.inert = true;
            old.classList.add("leaving");
            setTimeout(() => old.classList.contains("leaving") && old.remove(), 220);
        }
        this._screen = el;
        this._opts = opts;
        if (el) {
            // (it may be one that has been up before)
            el.inert = false;
            el.classList.remove("leaving");
            el.classList.add("screen");
            if (opts.passthrough) el.classList.add("passthrough");
            this.root.append(el);
            fit(el);
            this.setFocus(opts.focus ?? (el.querySelector("[data-nav]") as HTMLElement | null), false);
        } else {
            this._focus = null;
        }
    }

    /** Modal overlay above the current screen (pause etc.). */
    public overlay(el: HTMLElement | null, opts: ScreenOpts = {}): void {
        if (this._overlay) {
            this._overlay.remove();
        }
        this._overlay = el;
        this._overlayOpts = opts;
        if (this._screen) this._screen.inert = !!el;
        this.hud.el.inert = !!el;
        if (el) {
            el.classList.add("screen");
            el.setAttribute("role", "dialog");
            el.setAttribute("aria-modal", "true");
            this.root.append(el);
            fit(el);
            this.setFocus(opts.focus ?? (el.querySelector("[data-nav]") as HTMLElement | null), false);
        } else if (this._screen) {
            this.setFocus(this._opts.focus && this._screen.contains(this._opts.focus) ? this._opts.focus : (this._screen.querySelector("[data-nav]") as HTMLElement | null), false);
        }
    }

    public get hasOverlay(): boolean {
        return !!this._overlay;
    }

    /** Is there anything on screen for the player to use? */
    public get hasScreen(): boolean {
        return !!(this._screen ?? this._overlay);
    }

    public setFocus(el: HTMLElement | null, sound = true): void {
        if (this._focus) this._focus.classList.remove("focus");
        this._focus = el;
        if (el) {
            el.classList.add("focus");
            if (sound) {
                el.focus({ preventScroll: true });
                el.scrollIntoView?.({ block: "nearest" });
                this._audio.blip(1.2);
            }
        }
    }

    /** The item the keyboard and pads are on. */
    public get focused(): HTMLElement | null {
        return this._focus;
    }

    /** Moves the focus to the nearest item in a direction. */
    public move(dx: number, dy: number): void {
        const root = this._activeRoot();
        if (!root) return;
        const items = Array.from(root.querySelectorAll("[data-nav]")) as HTMLElement[];
        const visible = items.filter((e) => e.offsetParent !== null);
        if (!visible.length) return;
        if (!this._focus || !visible.includes(this._focus)) {
            this.setFocus(visible[0]);
            return;
        }
        const r = this._focus.getBoundingClientRect();
        let best: HTMLElement | null = null;
        let bestScore = Infinity;
        for (const e of visible) {
            if (e === this._focus) continue;
            const b = e.getBoundingClientRect();
            const ex = (b.left + b.right - r.left - r.right) / 2;
            const ey = (b.top + b.bottom - r.top - r.bottom) / 2;
            const along = ex * dx + ey * dy;
            if (along <= 2) continue;
            // the gap to cross, and how far to the side it lies: nothing, if the two overlap that way
            const gapX = Math.max(b.left - r.right, r.left - b.right);
            const gapY = Math.max(b.top - r.bottom, r.top - b.bottom);
            const [gap, aside, size] = dx ? [gapX, gapY, Math.min(b.width, r.width)] : [gapY, gapX, Math.min(b.height, r.height)];
            // side by side is not one above the other
            if (gap < -size / 2) continue;
            // a bar stuck to the edge of a scrolling sheet floats over the rows it hides: those come first
            const floats = e.closest("[data-sticky]") && !this._focus.closest("[data-sticky]") ? 1e5 : 0;
            const score = Math.max(0, gap) + Math.max(0, aside) * 2.2 + Math.abs(dx ? ey : ex) * 0.2 + along * 0.1 + floats;
            if (score < bestScore) {
                bestScore = score;
                best = e;
            }
        }
        if (best) this.setFocus(best);
    }

    /** Menu navigation; call every frame while menus are active. */
    public update(): void {
        const i = this._input;
        const root = this._activeRoot();
        if (!root || this._spent.includes(root)) return;
        // letters typed into a field never get here; a pad's buttons still do
        for (const [action, dx, dy] of NAV) {
            if (!this._nav(action)) continue;
            if (dx && this._focus && this._nudge(this._focus, dx)) continue;
            if (dy && this._focus && this._turn(this._focus, dy)) continue;
            this.move(dx, dy);
        }
        if ((i.pressed("ok") || i.pressed("confirm")) && this._focus && root.contains(this._focus)) {
            this._focus.click();
        }
        if (i.pressed("back")) {
            const opts = this._overlay ? this._overlayOpts : this._opts;
            if (opts.onBack) {
                this._audio.back();
                opts.onBack();
            }
        }
    }

    /** A direction was pressed, or has been held long enough to repeat. */
    private _nav(action: MenuAction): boolean {
        if (this._input.pressed(action)) {
            this._repeat = 0.42;
            return true;
        }
        if (!this._input.down(action) || this._input.heldFor(action) < this._repeat) return false;
        this._repeat += 0.09;
        return true;
    }

    private _repeat = Infinity;

    /** Up and down on a sheet too long for the screen read on through it, until there is no more. */
    private _turn(el: HTMLElement, dy: number): boolean {
        if (!("scroll" in el.dataset)) return false;
        const left = dy > 0 ? el.scrollHeight - el.clientHeight - el.scrollTop : el.scrollTop;
        if (left < 2) return false;
        el.scrollTop += dy * Math.min(left, Math.max(60, el.clientHeight * 0.22));
        this._audio.blip(1.1);
        return true;
    }

    /** Left and right on a slider move it rather than the focus. */
    private _nudge(el: HTMLElement, dx: number): boolean {
        const range = el instanceof HTMLInputElement && el.type === "range" ? el : el.querySelector<HTMLInputElement>("input[type=range]");
        if (!range) return false;
        const by = Number(range.dataset.by ?? range.step) * dx;
        const before = range.value;
        range.value = String(Number(range.value) + by);
        if (range.value !== before) {
            range.dispatchEvent(new Event("input", { bubbles: true }));
            range.dispatchEvent(new Event("change", { bubbles: true }));
            this._audio.blip(1 + (Number(range.value) - Number(range.min)) / (Number(range.max) - Number(range.min)) / 2);
        }
        return true;
    }

    /** The screens a choice has just been made on: they take no more presses while the wipe covers them. */
    private _spent: HTMLElement[] = [];

    /** When the wipe that began last has covered the picture. */
    private _wiped = 0;

    public fadeOut(): Promise<void> {
        this._spent = [this._screen, this._overlay].filter((el): el is HTMLElement => !!el);
        const w = this._fade;
        // down already, or on its way
        if (this.wiping) return new Promise((r) => setTimeout(r, Math.max(0, this._wiped - performance.now())));
        this._wiped = performance.now() + 430;
        w.classList.add("reset");
        w.classList.remove("on", "off");
        void w.offsetWidth;
        w.classList.remove("reset");
        w.classList.add("on");
        return new Promise((r) => setTimeout(r, 430));
    }

    public fadeIn(): void {
        this._spent = [];
        const w = this._fade;
        if (!w.classList.contains("on")) return;
        w.classList.remove("on");
        w.classList.add("off");
    }

    /** The picture is changing. */
    public get wiping(): boolean {
        return this._fade.classList.contains("on");
    }

    /** The sheet a film is being made on, in front of everything, until it is removed. */
    public film(sheet: HTMLCanvasElement): HTMLElement {
        const el = h("div", { class: "filming", role: "status" }, sheet, h("p", {}, h("i"), t("Filming"), "  ·  ", ...rich(t("{back} stops it"), { back: cap("back") })));
        this.root.append(el);
        return el;
    }

    public toast(text: string | HTMLElement, ms = 2200): void {
        const t = h("div", { class: "toast", role: "status" }, text);
        this.root.append(t);
        setTimeout(() => t.remove(), ms);
    }
}

/** The mark says what sort of sound it is: a signal, the crowd, or music. */
const SOUND_WORDS: Record<SoundCue, [string, string]> = {
    gun: ["!", tr("The gun")],
    horn: ["!", tr("Starting horn")],
    whistle: ["!", tr("Whistle")],
    marker: ["!", tr("Beep")],
    hush: ["…", tr("The crowd goes quiet")],
    drums: ["♪", tr("Drum roll")],
    cheer: ["»", tr("The crowd roars")],
    applause: ["»", tr("Applause")],
    groan: ["»", tr("The crowd groans")],
    chant: ["»", tr("The crowd chants")],
    rattle: ["»", tr("Rattles and whistles")],
};

type CalloutKind = "cue" | "stamp" | "mark" | "place" | "slate" | "hero";
const CALLOUT_PRIORITY: Record<CalloutKind, number> = { slate: 1, mark: 2, place: 2, stamp: 4, cue: 4, hero: 5 };
/** Kinds that wait for each other instead of replacing (two players finishing together). */
const CALLOUT_QUEUE_SAME = new Set<CalloutKind>(["place", "mark"]);

/** The second, misregistered plate printed behind a stamp in a given tone. */
function plateFor(tone: string): string {
    switch (tone) {
        case TONE.great:
            return TONE.bad;
        case TONE.good:
            return "#2f58b8";
        case TONE.bad:
            return TONE.ink;
        case TONE.info:
            return "#2f58b8";
        case TONE.warn:
            return TONE.ink;
        default:
            return TONE.bad;
    }
}

/** Event HUD widgets. */
/** Horizontal print streaks for speed: ink lines with a paper highlight, tiled 640px wide. */
let _streaks = "";
function speedStreaks(): string {
    if (_streaks) return _streaks;
    let rnd = 7;
    const r = () => ((rnd = (rnd * 16807) % 2147483647) / 2147483647);
    let lines = "";
    for (let i = 0; i < 34; i++) {
        const y = 4 + r() * 712;
        const x = r() * 640;
        const len = 80 + r() * 260;
        const w = 1.5 + r() * 3.5;
        const ink = r() < 0.55;
        lines += `<line x1="${x.toFixed(0)}" y1="${y.toFixed(1)}" x2="${(x + len).toFixed(0)}" y2="${y.toFixed(1)}" stroke="${ink ? "#1f1a2e" : "#f6eedc"}" stroke-opacity="${ink ? 0.5 : 0.7}" stroke-width="${w.toFixed(1)}" stroke-linecap="round"/>`;
    }
    _streaks = `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="720" viewBox="0 0 640 720">${lines}</svg>`)}`;
    return _streaks;
}

/** Radial focus lines (two frames that alternate), centre left clear. */
function focusLines(seed: number): string {
    let rnd = 11 + seed * 97;
    const r = () => ((rnd = (rnd * 16807) % 2147483647) / 2147483647);
    let wedges = "";
    const n = 72;
    for (let i = 0; i < n; i++) {
        const a = ((i + r() * 0.6) / n) * Math.PI * 2;
        const da = (0.25 + r() * 0.5) * (Math.PI / n);
        const r0 = 560 + r() * 260;
        const p = (ang: number, rad: number) => `${(960 + Math.cos(ang) * rad * 1.0).toFixed(0)},${(540 + Math.sin(ang) * rad * 0.62).toFixed(0)}`;
        const col = r() < 0.6 ? "#f6eedc" : "#f5c54a";
        wedges += `<polygon points="${p(a, r0)} ${p(a - da, 1500)} ${p(a + da, 1500)}" fill="${col}" stroke="#1f1a2e" stroke-width="3" stroke-linejoin="round"/>`;
    }
    return `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" viewBox="0 0 1920 1080" preserveAspectRatio="none">${wedges}</svg>`)}`;
}

interface LbRow {
    flag: string;
    name: string;
    value: string;
    me?: boolean;
    /** in a party: whose row it is */
    seat?: Seat;
    active?: boolean;
    /** the last score added (e.g. an archer's latest arrow), shown beside the total */
    last?: string;
}

export class Hud {
    public circuitGoal = "";
    public readonly el: HTMLElement;
    private readonly _parts = new Map<string, HTMLElement>();
    private _touch: HTMLElement;
    /** Whose buttons the on-screen controls press: 0 solo, else the party player whose turn it is. */
    public touchChannel: Channel = 0;

    constructor(
        root: HTMLElement,
        private readonly _input: Input
    ) {
        this.el = h("div", { class: "hud" });
        root.append(this.el);
        this._touch = this._buildTouch();
        this.el.append(this._seatTags.el, this._touch);
    }

    private _part(key: string, make: () => HTMLElement): HTMLElement {
        let p = this._parts.get(key);
        if (!p) {
            p = make();
            this._parts.set(key, p);
            this.el.append(p);
        }
        return p;
    }

    /** HUD clock (ms of real game time): stepped test runs age cards exactly as play does. */
    private _now = 0;
    /** When each small call went up. */
    private readonly _popped = new WeakMap<HTMLElement, number>();
    private _timers: { at: number; fn: () => void }[] = [];

    /** Advances the HUD clock and fires what is due; called once per simulated frame. */
    public tick(realDt: number): void {
        if (this.el.dataset.device !== this._input.lastDevice) this.el.dataset.device = this._input.lastDevice;
        this._now += realDt * 1000;
        if (!this._timers.some((t) => t.at <= this._now)) return;
        const due = this._timers.filter((t) => t.at <= this._now);
        this._timers = this._timers.filter((t) => t.at > this._now);
        for (const t of due) t.fn();
    }

    /** `setTimeout` on the HUD clock; returns a cancel. */
    private _after(fn: () => void, ms: number): () => void {
        const t = { at: this._now + ms, fn };
        this._timers.push(t);
        return () => {
            this._timers = this._timers.filter((x) => x !== t);
        };
    }

    private _remove(key: string): void {
        const p = this._parts.get(key);
        if (p) {
            p.remove();
            this._parts.delete(key);
        }
    }

    /** Set by the game: called by the on-screen pause button. */
    public onPause: (() => void) | null = null;

    private _hidePause: (() => void) | null = null;

    /** The mouse moved during an event: the pause button comes up for a moment, for a hand with no Esc key. */
    public mouseMoved(): void {
        this.pauseButton(true);
        this._hidePause?.();
        this._hidePause = this._after(() => this.pauseButton(false), 2500);
    }

    /** Small on-screen pause button: always there on a touch screen, called up by moving a mouse. */
    public pauseButton(show: boolean): void {
        if (!show) {
            this._remove("pause");
            return;
        }
        this._part("pause", () => {
            const b = h("button", { class: "pause-button", "aria-label": t("Pause"), onclick: () => this.onPause?.() }, icon(ICONS.pause));
            return b;
        });
    }

    public clear(): void {
        for (const k of Array.from(this._parts.keys())) this._remove(k);
        this._lb = null;
        this._lbCompact = false;
        this.el.classList.remove("warm-pair");
        this.clearBanners();
        this.el.querySelectorAll(".popup").forEach((e) => e.remove());
        this.touch(null);
    }

    /** The event is being run in the rain: the scorebug and the intro card say so. */
    public wet = false;

    public badge(info: { id: BadgeId; name: string; color: string }, sub = ""): void {
        if (this.circuitGoal) sub = this.circuitGoal;
        // Long subtitles can run into the central lane reserved for hints.
        sub = shown(sub);
        if (this.wet && sub) sub = `${sub} · ${t("Rain")}`;
        const b = this._part("badge", () => h("div", { class: "hud-badge" }));
        b.classList.toggle("circuit", !!this.circuitGoal);
        b.innerHTML = "";
        // the event's colour carries through the broadcast graphics (rules, lower thirds)
        this.el.style.setProperty("--event", info.color);
        const chip = h("div", { class: `chip-ev ${info.id}`, style: { background: info.color } }, pictogram(info.id));
        b.append(chip, h("div", { class: "txt" }, h("div", { class: "ev" }, info.name), sub ? h("div", { class: "sub" }, sub) : null));
    }

    public clock(text: string, label = ""): void {
        const c = this._part("clock", () => h("div", { class: "hud-clock" }));
        if (c.dataset.value !== text) {
            c.dataset.value = text;
            if (c.firstChild) c.firstChild.replaceWith(lampDigits(text));
            else c.append(lampDigits(text));
        }
        if (c.dataset.label !== label) {
            c.dataset.label = label;
            c.querySelector(".label")?.remove();
            if (label) c.append(h("span", { class: "label" }, label));
        }
    }

    /**
     * Crowd hype: the stripe under the scorebug, lit band by band (0..1). A full stripe is banked
     * SHOWTIME: the label turns into the call to make (and a tap on the stripe makes it). A party
     * has one stripe per player, side by side; when they take turns, the others' sit back (`off`).
     */
    public hype(seat: 0 | Seat, s: { v: number; showtime: boolean; flash: boolean; ready: boolean; off: boolean }, onCall: () => void): void {
        const el = this._part(`hype${seat || ""}`, () => {
            const bands = ["var(--vermilion)", "var(--tangerine)", "var(--butter)", "var(--teal)", "var(--cobalt)"];
            const stripe = h(
                "div",
                { class: `hud-hype${seat ? ` own p${seat}` : ""}`, "aria-label": seat ? t("Player {n} crowd", { n: seat }) : t("Crowd") },
                seat ? seatMark(seat) : null,
                ...bands.map((c) => h("span", { class: "seg" }, h("span", { class: "fill", style: { background: c, color: c } }))),
                h("span", { class: "lbl" }, t("Crowd"))
            );
            stripe.addEventListener("pointerdown", (e) => {
                if (!stripe.classList.contains("ready")) return;
                e.stopPropagation();
                this._onHypeCall[seat]?.();
            });
            return stripe;
        });
        this._onHypeCall[seat] = onCall;
        const segs = el.querySelectorAll(".seg .fill");
        segs.forEach((f, i) => ((f as HTMLElement).style.width = `${Math.max(0, Math.min(1, s.v * 5 - i)) * 100}%`));
        el.classList.toggle("showtime", s.showtime);
        el.classList.toggle("ready", s.ready);
        el.classList.toggle("flash", s.flash);
        el.classList.toggle("off", s.off);
        const lbl = el.querySelector<HTMLElement>(".lbl")!;
        const state = s.showtime ? t("Showtime") : s.ready ? "1" : t("Crowd");
        if (lbl.dataset.state !== state) {
            lbl.dataset.state = state;
            if (s.ready && !s.showtime) lbl.replaceChildren(cap("showtime", seat as Channel), ` ${t("Showtime!")}`);
            else lbl.textContent = shown(state);
        }
    }

    private readonly _onHypeCall: ((() => void) | null)[] = [];

    /** Commentary caption (null hides it). */
    public caption(text: string | null, who: "ray" | "babs" = "ray"): void {
        if (!text) {
            const el = this._parts.get("caption");
            if (el) {
                el.classList.add("out");
                this._after(() => this._parts.get("caption") === el && this._remove("caption"), 220);
            }
            return;
        }
        this._remove("caption");
        this._part("caption", () =>
            h("div", { class: `caption ${who}` }, h("span", { class: "who" }, who === "ray" ? t("Ray") : t("Babs")), h("span", { class: "txt" }, text)),
        );
    }

    /**
     * "Elsewhere in the stadium": a small card for an attempt the cameras didn't stay on - a rival's
     * foul, a new lead - with their own line. Bottom right, mirroring the lower-third.
     */
    public cutaway(flag: string, name: string, value: string, note: string, tone: string, ms = 2300): void {
        this._remove("cutaway");
        const el = this._part("cutaway", () =>
            h(
                "div",
                { class: "cutaway" },
                h("div", { class: "ct-tag" }, t("Elsewhere")),
                h("div", { class: "ct-row" }, flag ? h("img", { src: flag, alt: "" }) : null, h("b", {}, name), h("span", { class: "ct-val" }, value)),
                note ? h("div", { class: "ct-note" }, note) : null
            )
        );
        el.style.setProperty("--tone", tone);
        this._after(() => {
            if (this._parts.get("cutaway") !== el) return;
            el.classList.add("out");
            this._after(() => this._parts.get("cutaway") === el && this._remove("cutaway"), 220);
        }, ms);
    }

    /** A sound, in words, for whoever cannot hear it. */
    public soundCue(cue: SoundCue): void {
        // a crowd that is still cheering has nothing new to say
        const said = this._cueSaid.get(cue) ?? -Infinity;
        this._cueSaid.set(cue, this._now);
        if (this._now - said < 1600) return;
        const list = this._part("sounds", () => h("div", { class: "sounds", role: "log", "aria-label": t("Sounds") }));
        const [mark, text] = SOUND_WORDS[cue];
        const line = h("div", { class: "sound" }, h("i", {}, mark), text);
        list.append(line);
        while (list.children.length > 3) list.firstChild!.remove();
        this._after(() => line.remove(), 2400);
    }

    private readonly _cueSaid = new Map<SoundCue, number>();

    public hideClock(): void {
        this._remove("clock");
    }

    // ------------------------------------------------------------------ callouts
    //
    // Every big in-event announcement goes through one centre slot, so two never sit on top of
    // each other. Each kind has its own look, borrowed from a period broadcast:
    //   cue    - starter's call with signal lamps ("On your marks", "Set", "GO")
    //   stamp  - a moment, printed like a rubber stamp with a misregistered second plate
    //   mark   - the result plate for a distance / score (lamp digits on an ink slab)
    //   place  - a finishing place with the time
    //   slate  - a small programme slate ("Round 2 of 3"); waits its turn
    //   hero   - the five-band stripe, kept for the rare big moments (SHOWTIME, records)
    // A higher-priority callout replaces the current one; a lower one queues behind it.

    private _callout: { el: HTMLElement; kind: CalloutKind; priority: number; until: number; timer: () => void } | null = null;
    private _calloutQueue: { kind: CalloutKind; build: () => HTMLElement; ms: number; priority: number }[] = [];

    private _showCallout(kind: CalloutKind, build: () => HTMLElement, ms: number): void {
        const priority = CALLOUT_PRIORITY[kind];
        const cur = this._callout;
        const busy = cur && this._now < cur.until - 250;
        if (cur && busy && (priority < cur.priority || (cur.kind === kind && CALLOUT_QUEUE_SAME.has(kind)))) {
            // keep only the latest of each kind waiting
            this._calloutQueue = this._calloutQueue.filter((q) => q.kind !== kind);
            this._calloutQueue.push({ kind, build, ms, priority });
            return;
        }
        if (cur && cur.kind !== kind && cur.priority < priority && cur.until - this._now > 700 && (cur.kind === "mark" || cur.kind === "place")) {
            // a big moment interrupted a result: bring the result back afterwards, briefly
            const el = cur.el;
            this._calloutQueue.unshift({ kind: cur.kind, build: () => el.cloneNode(true) as HTMLElement, ms: Math.min(1600, cur.until - this._now), priority: cur.priority });
        }
        // the one it replaces goes at once: fading out underneath, the two would print over each other
        this._dropCallout(true);
        const el = build();
        el.classList.add("callout", kind);
        this.el.append(el);
        const until = ms > 0 ? this._now + ms : Infinity;
        const timer = ms > 0 ? this._after(() => this._expireCallout(el), ms) : () => {};
        this._callout = { el, kind, priority, until, timer };
    }

    private _dropCallout(replaced = false): void {
        if (replaced) this.el.querySelectorAll(":scope > .callout.out").forEach((e) => e.remove());
        const cur = this._callout;
        if (!cur) return;
        cur.timer();
        this._callout = null;
        const el = cur.el;
        if (replaced) return el.remove();
        el.classList.add("out");
        this._after(() => el.remove(), 260);
    }

    private _expireCallout(el: HTMLElement): void {
        if (this._callout?.el !== el) return;
        this._dropCallout();
        const next = this._calloutQueue.shift();
        if (next) this._after(() => !this._callout && this._showCallout(next.kind, next.build, next.ms), 120);
    }

    /** Clears every callout (current and queued). */
    public clearBanners(): void {
        this._calloutQueue.length = 0;
        this._callout?.timer();
        this._callout = null;
        this.el.querySelectorAll(".callout").forEach((e) => e.remove());
    }

    /** Starter's call. `lamps` lights 1-3 signal lamps; `go` turns them green. */
    public cue(text: string, lamps = 1, ms = 1400, go = false): void {
        this._showCallout(
            "cue",
            () => h("div", { class: go ? "go" : "" }, h("span", { class: "lamps" }, ...[0, 1, 2].map((i) => h("i", { class: i < lamps ? "on" : "" }))), h("span", { class: "t" }, text)),
            ms
        );
    }

    /** A moment, rubber-stamped: PERFECT, FOUL, PHOTO FINISH... */
    public stamp(text: string, opts: { tone?: string; sub?: string; ms?: number; size?: "md" | "lg" | "xl" } = {}): void {
        const tone = opts.tone ?? TONE.paper;
        this._showCallout(
            "stamp",
            () => {
                const el = h("div", { class: `sz-${opts.size ?? "lg"}`, style: { "--tone": tone, "--plate": plateFor(tone) } as any }, h("span", { class: "t", "data-t": text }, text), opts.sub ? h("span", { class: "sub" }, opts.sub) : null);
                el.style.setProperty("--tone", tone);
                el.style.setProperty("--plate", plateFor(tone));
                el.style.setProperty("--fit", stampFit(text, opts.size ?? "lg"));
                el.style.setProperty("--tilt", `${(Math.random() * 2 - 1) * 2.5 - 2}deg`);
                return el;
            },
            opts.ms ?? 1300
        );
    }

    /** The result plate for a mark: name strip, lamp digits, an optional tag. */
    public mark(value: string, opts: { unit?: string; name?: string; flag?: string; tag?: string; tone?: string; ms?: number } = {}): void {
        const tone = opts.tone ?? TONE.paper;
        this._showCallout(
            "mark",
            () => {
                const el = h(
                    "div",
                    {},
                    opts.name ? h("div", { class: "mp-name" }, opts.flag ? h("img", { src: opts.flag, alt: "" }) : null, h("span", {}, opts.name)) : null,
                    h("div", { class: "mp-val" }, h("b", {}, lampDigits(value)), opts.unit ? h("small", {}, opts.unit) : null),
                    opts.tag ? h("div", { class: "mp-tag" }, opts.tag) : null
                );
                el.style.setProperty("--tone", tone);
                return el;
            },
            opts.ms ?? 2300
        );
    }

    /** A finishing place: big ordinal block and the time. */
    public place(place: number, time: string, opts: { tag?: string; ms?: number; who?: string } = {}): void {
        this._showCallout(
            "place",
            () =>
                h(
                    "div",
                    { class: `r${Math.min(place, 4)}` },
                    h("div", { class: "pp-ord" }, placing(place)),
                    h("div", { class: "pp-body" }, opts.who ? h("div", { class: "pp-who" }, opts.who) : null, h("div", { class: "pp-time" }, lampDigits(time)), opts.tag ? h("div", { class: "pp-tag" }, opts.tag) : null)
                ),
            opts.ms ?? 2600
        );
    }

    /** Party races: a player is home. Their column says where they came for as long as the others are out there. */
    public home(seat: Seat, place: number, time: string): void {
        for (const part of ["prompt", "stride", "ring", "o2"]) this._remove(`${part}${seat}`);
        this._remove(`home${seat}`);
        this._part(`home${seat}`, () => h("div", { class: `home-plate p${seat} r${Math.min(place, 4)}` }, seatMark(seat), h("b", {}, ordinal(place)), h("span", {}, lampDigits(time))));
    }

    /** A small programme slate ("Round 2 of 3"). Never interrupts anything. */
    public slate(text: string, sub = "", ms = 1300): void {
        this._showCallout("slate", () => h("div", {}, h("span", { class: "t" }, text), sub ? h("span", { class: "sub" }, sub) : null), ms);
    }

    /** The five-band stripe banner: only for SHOWTIME, records and other rare big moments. */
    public banner(text: string, opts: { sub?: string; ms?: number; color?: string } = {}): void {
        this._showCallout(
            "hero",
            () => {
                const b = h("div", {}, h("span", { class: "t" }, text), opts.sub ? h("span", { class: "sub" }, opts.sub) : null);
                // (a record is announced in a sentence in some languages, and it keeps clear of the standings too)
                b.style.setProperty("--fit", Math.min(1, 12.5 / breadth(shown(text))).toFixed(3));
                if (opts.sub) b.style.setProperty("--sub-fit", Math.min(1, 38 / breadth(shown(opts.sub))).toFixed(3));
                if (opts.color) b.style.color = opts.color;
                return b;
            },
            opts.ms ?? 1600
        );
    }

    public popup(text: string, xPct = 50, yPct = 45, color?: string): void {
        const p = h("div", { class: "popup", style: { left: `${xPct}%`, top: `min(${yPct}%, calc(100% - var(--popup-floor)))` } }, h("span", {}, text));
        if (color) p.style.setProperty("--tone", color);
        const others = Array.from(this.el.querySelectorAll<HTMLElement>(":scope > .popup"));
        const since = this._now;
        this._popped.set(p, since);
        this.el.append(p);
        this._after(() => p.remove(), 1000);
        const box = (el: HTMLElement) => ({ x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth / 2, h: el.offsetHeight / 2 });
        // the big lettering is read first: a label waits underneath it
        const big = this._callout?.el;
        const me = box(p);
        if (big) {
            const [r, at] = [big.getBoundingClientRect(), this.el.getBoundingClientRect()];
            const floor = r.bottom - at.top + me.h + 8;
            if (me.y - me.h < r.bottom - at.top && me.y + me.h > r.top - at.top && me.x + me.w > r.left - at.left && me.x - me.w < r.right - at.left) p.style.top = `${(me.y = floor)}px`;
        }
        // and two things said at once are said one above the other (a low window pushes them to one line)
        // (one that has been up for a moment has been read, and is on its way up into the new one: it makes room)
        for (const o of others) {
            const b = box(o);
            if (since - (this._popped.get(o) ?? since) > 150 && Math.abs(b.x - me.x) < b.w + me.w && Math.abs(b.y - me.y) < b.h + me.h + 60) o.remove();
        }
        const taken = others.filter((o) => o.isConnected).map(box);
        for (let tries = 0; tries < 4; tries++) {
            const o = taken.find((o) => Math.abs(o.x - me.x) < o.w + me.w && Math.abs(o.y - me.y) < o.h + me.h + 4);
            if (!o) break;
            p.style.top = `${(me.y = big ? o.y + o.h + me.h + 8 : o.y - o.h - me.h - 8)}px`;
        }
    }

    /** What to press and why. `cues` and any {cue} in the text are printed as the player's own buttons. */
    public prompt(cues: readonly string[], text: string, ch: Channel = 0): void {
        this._prompt("prompt", cues, text, ch);
    }

    /** The badges over the players' heads (none of them, most of the time). */
    public tag(list: readonly SeatTag[]): void {
        if (list.length || this._tagged) this._seatTags.show(list);
        this._tagged = list.length > 0;
    }
    private readonly _seatTags = new SeatTags();
    private _tagged = false;

    /** How many are playing: the screen is laid out in that many columns (styles.css, `--col-1` on). */
    public set players(n: number) {
        this.el.dataset.players = String(n);
    }

    /** Party: a prompt in a player's own column. With more than two of them there is room for the first sentence. */
    public seatPrompt(seat: Seat, cues: readonly string[], text: string): void {
        if (Number(this.el.dataset.players) > 2) {
            text = told(text).split(/\. |(?<=。)/)[0];
            cues = cues.filter((c) => !text.includes(`{${c}}`));
        }
        this._prompt(`prompt${seat}`, cues, text, seat);
    }

    public hideSeatPrompt(seat: Seat): void {
        this._remove(`prompt${seat}`);
    }

    private _prompt(key: string, cues: readonly string[], text: string, ch: Channel): void {
        const p = this._part(key, () => h("div", { class: `prompt${key === "prompt" ? "" : ` own p${ch}`}` }, h("span", {}), h("span", {})));
        if (ch && !p.querySelector(".seat-mark")) p.prepend(seatMark(ch));
        else if (!ch) p.querySelector(":scope > .seat-mark")?.remove();
        // asked every frame in places: only what changed is printed again, and a lit cap stays lit
        const want = `${ch}:${cues.join()}`;
        if (p.dataset.want !== want) {
            p.dataset.want = want;
            p.lastElementChild!.previousElementSibling!.replaceWith(caps(cues, ch));
        }
        if (p.dataset.text !== text) {
            p.dataset.text = text;
            p.lastElementChild!.replaceWith(phrase(text, ch));
        }
    }

    /** Lights the cap of a button that is down. */
    public litKey(cue: Button, on: boolean, ch: Channel = 0): void {
        for (const [key, p] of this._parts) {
            if (!key.startsWith("prompt")) continue;
            p.querySelectorAll<HTMLElement>(`[data-ch="${ch}"]`).forEach((k) => k.dataset.cue!.endsWith(cue) && k.classList.toggle("lit", on));
        }
    }

    public hidePrompt(): void {
        for (const key of Array.from(this._parts.keys())) if (key.startsWith("prompt")) this._remove(key);
    }

    /**
     * The broadcast "skip" chip, docked bottom-right like the replay's, so a skippable sequence
     * (ceremony, lane introductions) never puts an instruction over the athletes' faces.
     */
    public skip(text = t("Skip")): void {
        const p = this._part("skip", () => h("div", { class: "skip" }));
        p.innerHTML = "";
        p.append(caps(["ok"]), h("span", {}, text));
    }

    public hideSkip(): void {
        this._remove("skip");
    }

    public meter(v: number, label = "", marks: number[] = []): void {
        const m = this._part("meter", () => h("div", { class: "meter" }, h("div", { class: "fill" }), h("div", { class: "label" })));
        (m.querySelector(".fill") as HTMLElement).style.width = `${Math.max(0, Math.min(1, v)) * 100}%`;
        (m.querySelector(".label") as HTMLElement).textContent = shown(label);
        m.querySelectorAll(".mark").forEach((e) => e.remove());
        for (const mk of marks) m.append(h("div", { class: "mark", style: { left: `${mk * 100}%` } }));
    }

    public hideMeter(): void {
        this._remove("meter");
    }

    /**
     * Live running order beside the speed meter: your place, and the gap that matters (to the
     * leader when chasing, over second when leading). Flashes when you gain or lose a place.
     */
    public racePos(place: number, label: string, gap: string): void {
        const el = this._part("racepos", () => h("div", { class: "racepos" }, h("div", { class: "rp-ord" }), h("div", { class: "rp-body" }, h("div", { class: "rp-label" }), h("div", { class: "rp-gap" }))));
        const prev = Number(el.dataset.place || 0);
        if (prev !== place) {
            (el.querySelector(".rp-ord") as HTMLElement).replaceChildren(placing(place));
            el.className = `racepos r${Math.min(place, 4)}`;
            if (prev) {
                // restart the flash animation
                void el.offsetWidth;
                el.classList.add(place < prev ? "up" : "down");
            }
            el.dataset.place = String(place);
        }
        const lb = el.querySelector(".rp-label") as HTMLElement;
        label = shown(label);
        if (lb.textContent !== label) lb.textContent = label;
        const gp = el.querySelector(".rp-gap") as HTMLElement;
        if (gp.dataset.v !== gap) {
            gp.dataset.v = gap;
            gp.replaceChildren(lampDigits(gap));
        }
    }

    public hideRacePos(): void {
        this._remove("racepos");
    }

    /** Semi-circular angle gauge (0..90 degrees) with an ideal zone. */
    public gauge(angleDeg: number, idealDeg: number, tolerance = 6, label = t("ANGLE")): void {
        const g = this._part("gauge", () => {
            const el = h("div", { class: "gauge" });
            el.innerHTML = `<svg viewBox="-112 -112 224 150" width="100%" height="100%">
                <path d="M -100 0 A 100 100 0 0 1 0 -100" fill="none" stroke="${TONE.ink}" stroke-width="34"/>
                <path d="M -100 0 A 100 100 0 0 1 0 -100" fill="none" stroke="#3a3050" stroke-width="22" stroke-dasharray="6 4"/>
                <path class="edge" fill="none" stroke="${TONE.ink}" stroke-width="40"/>
                <path class="zone" fill="none" stroke="${TONE.good}" stroke-width="32"/>
                <line class="needle" x1="0" y1="0" x2="-92" y2="0" stroke="${TONE.paper}" stroke-width="8" stroke-linecap="square"/>
                <circle r="13" fill="${TONE.bad}" stroke="${TONE.ink}" stroke-width="5"/>
                <rect x="-112" y="10" width="96" height="30" fill="${TONE.ink}"/>
                <text class="val" x="-22" y="34" text-anchor="end" font-size="26" font-weight="900" fill="${TONE.lamp}" font-family="Doto, monospace">0°</text>
                <text x="-108" y="-4" font-size="15" font-weight="800" font-style="italic" fill="${TONE.paper}" stroke="${TONE.ink}" stroke-width="5" paint-order="stroke" style="font-family: var(--font-display)">${label}</text>
            </svg>`;
            return el;
        });
        const a0 = ((180 - (idealDeg - tolerance)) * Math.PI) / 180;
        const a1 = ((180 - (idealDeg + tolerance)) * Math.PI) / 180;
        const p = (a: number) => `${Math.cos(a) * 100} ${-Math.sin(a) * 100}`;
        // (the window is solid and wider than the scale it sits on, so it reads without its colour)
        g.querySelector(".zone")!.setAttribute("d", `M ${p(a0)} A 100 100 0 0 1 ${p(a1)}`);
        const lip = 0.035;
        g.querySelector(".edge")!.setAttribute("d", `M ${p(a0 + lip)} A 100 100 0 0 1 ${p(a1 - lip)}`);
        const na = ((180 - angleDeg) * Math.PI) / 180;
        const needle = g.querySelector(".needle")!;
        needle.setAttribute("x2", String(Math.cos(na) * 92));
        needle.setAttribute("y2", String(-Math.sin(na) * 92));
        g.querySelector(".val")!.textContent = `${Math.round(angleDeg)}°`;
    }

    public hideGauge(): void {
        this._remove("gauge");
    }

    private _lb: { title: string; rows: LbRow[] } | null = null;
    private _lbCompact = false;

    /** Live standings, best first. `active` marks the human who is up (else the first `me`). */
    public leaderboard(title: string, rows: LbRow[]): void {
        this._lb = { title, rows };
        this._renderLb();
    }

    /**
     * During an attempt the standings collapse to the one line that matters: the thrower and the
     * rival just ahead of them (or just behind, when they lead). Between attempts, the full board.
     */
    public standingsCompact(on: boolean): void {
        if (this._lbCompact === on) return;
        this._lbCompact = on;
        if (this._lb && this._parts.has("lb")) this._renderLb();
    }

    private _renderLb(): void {
        const { title, rows } = this._lb!;
        const lb = this._part("lb", () => h("div", { class: "leaderboard" }));
        lb.innerHTML = "";
        let show = rows.map((r, i) => ({ r, rank: i + 1 }));
        const focus = rows.findIndex((r) => r.active) >= 0 ? rows.findIndex((r) => r.active) : rows.findIndex((r) => r.me);
        // a portrait phone has no room for the full board over the play: it stays collapsed there
        const compact = (this._lbCompact || this.el.clientWidth <= 760) && focus >= 0 && rows.length > 2;
        lb.classList.toggle("compact", compact);
        // off the podium, the mark that matters is the medal line; on it, the rival just ahead
        const other = focus > 2 ? 2 : focus > 0 ? focus - 1 : 1;
        if (compact) show = show.filter((x) => x.rank - 1 === focus || x.rank - 1 === other);
        lb.append(h("h4", {}, compact ? `${shown(focus > 2 ? t("Medal line") : focus > 0 ? t("To beat") : t("Leading"))} · ${shown(title)}` : title));
        for (const { r, rank } of show) lb.append(h("div", { class: `lb-row${r.me ? " me" : ""}${breadth(r.name) > 27 ? " long longer" : breadth(r.name) > 21.5 ? " long" : ""}` }, h("span", {}, `${rank}`), r.seat ? seatMark(r.seat) : h("img", { src: r.flag }), h("span", {}, r.name), r.last ? h("span", { class: "last" }, r.last) : null, h("span", { class: "v" }, lampDigits(r.value))));
    }

    public hideLeaderboard(): void {
        this._remove("lb");
        this._lb = null;
    }

    public lowerThird(lane: string, flag: string, name: string, note: string, seat?: Seat, laneColor?: string): void {
        this._remove("lt");
        this._part("lt", () => h("div", { class: "lower-third" }, lane ? h("div", { class: "lane", style: laneColor ? { background: laneColor } : undefined }, lane) : null, h("img", { src: flag }), h("div", { class: "who" }, h("div", { class: "nm" }, seat ? seatMark(seat) : null, name), h("div", { class: "nt" }, note))));
    }

    public hideLowerThird(): void {
        this._remove("lt");
    }

    public intro(info: EventInfo, recordText: string, pbText: string, onStart: () => void, goals: { babs: boolean; notes: { text: string; done: boolean }[] } = { babs: false, notes: [] }, onWarm?: () => void, pbLabel = t("Your best"), fresh = false): void {
        this._remove("intro");
        const card = h(
            "div",
            { class: `intro-card panel${fresh ? " fresh" : ""}`, role: "dialog", "aria-label": info.name },
            h("div", { class: `field ${info.id}`, style: { background: info.color } },
                poster(info.id),
                h("div", { class: "venue" }, pictogram(info.id), info.venue === "pool" ? t("Aquatics") : t("Stadium")),
                this.wet ? h("div", { class: "wet" }, icon(ICONS.rain), h("span", {}, h("b", {}, t("Wet track")), t("Tighter timing, louder crowd"))) : null
            ),
            h(
                "div",
                { class: "body" },
                h("h2", {}, info.name),
                fresh ? h("p", { class: "idea" }, info.idea) : h("div", { class: "tag" }, info.tagline),
                ...info.controls.map((c) => h("div", { class: "ctrl" }, caps(c.keys), phrase(c.text))),
                goals.notes.length && !fresh ? h("div", { class: "notes" }, h("div", { class: "nh" }, goals.babs ? t("Babs’s list") : t("Coach’s notes")), ...goals.notes.map((n) => noteRow(n, goals.babs))) : null,
                h("div", { class: "rec" }, h("div", {}, t("Game record"), h("b", {}, recordText)), pbText ? h("div", {}, pbLabel, h("b", {}, pbText)) : null),
                h(
                    "div",
                    { class: "go" },
                    onWarm ? h("button", { class: "bar warm", "data-nav": true, onclick: onWarm }, h("span", { class: "not-touch" }, caps(["up"])), h("span", {}, t("Warm up first"))) : null,
                    h("button", { class: "bar primary", "data-nav": true, onclick: onStart }, h("span", {}, t("Step up")), icon(ICONS.next))
                )
            )
        );
        this._part("intro", () => card);
    }

    public hideIntro(): void {
        this._remove("intro");
    }

    /** The warm-up chip: what you're rehearsing, and how to bail out of it. */
    public warmup(title: string | null, skippable = true): void {
        this._remove("warm");
        // party: the two rings sit low on both sides, so the booth's caption rides above them
        this.el.classList.toggle("warm-pair", title !== null && !skippable);
        if (title === null) return;
        // party: no skip key (Enter is player 2's action); the drills run their course
        this._part("warm", () => h("div", { class: "warm-chip" }, h("span", { class: "k" }, t("WARM-UP")), h("b", {}, title), skippable ? h("span", { class: "bail" }, caps(["ok"]), h("i", {}, t("Skip"))) : null));
    }

    public speedlines(v: number): void {
        const s = this._part("speed", () => {
            const el = h("div", { class: "speedlines" });
            el.style.backgroundImage = `url("${speedStreaks()}")`;
            return el;
        });
        s.style.opacity = String(Math.max(0, Math.min(1, v)));
    }

    /**
     * SHOWTIME: printed focus lines rush in from the frame edges toward the action (the centre stays
     * clear), in paper and butter with ink keylines, flickering on the beat.
     */
    public showtimeLines(on: boolean): void {
        if (!on) {
            this._remove("showtime");
            return;
        }
        this._part("showtime", () => {
            const f0 = h("i", { class: "f0" });
            const f1 = h("i", { class: "f1" });
            f0.style.backgroundImage = `url("${focusLines(0)}")`;
            f1.style.backgroundImage = `url("${focusLines(1)}")`;
            return h("div", { class: "showtime-lines" }, f0, f1);
        });
    }

    /** Circular rhythm meter: a pointer travelling round with a target window. */
    public ring(progress: number, windowStart: number, windowEnd: number, label = "", good = false, key = "", xPct = 50, bonus?: readonly [number, number]): void {
        const r = this._part(`ring${key}`, () => {
            const el = h("div", { class: `ring-meter${key ? "" : " solo"}` });
            el.style.left = `${xPct}%`;
            el.innerHTML = `<svg width="170" height="170" viewBox="-85 -85 170 170">
                <circle r="64" fill="${TONE.ink}" stroke="${TONE.ink}" stroke-width="22"/>
                <circle r="64" fill="none" stroke="#433960" stroke-width="14" stroke-dasharray="6 4"/>
                <path class="bonus" fill="none" stroke="#ffac3f" stroke-width="22" stroke-dasharray="4 3"/>
                <path class="win" fill="none" stroke="${TONE.good}" stroke-width="22"/>
                <circle class="dot" r="11" fill="${TONE.paper}" stroke="${TONE.ink}" stroke-width="4"/>
                <text class="lbl" y="10" text-anchor="middle" font-size="28" font-weight="900" font-style="italic" fill="${TONE.paper}" style="font-family: var(--font-display)"></text>
            </svg>`;
            // whose it is, when everybody has one
            if (key) el.append(seatMark(Number(key) as Seat));
            return el;
        });
        const arc = (a0: number, a1: number) => {
            const p = (a: number) => `${Math.sin(a * Math.PI * 2) * 64} ${-Math.cos(a * Math.PI * 2) * 64}`;
            const large = a1 - a0 > 0.5 ? 1 : 0;
            return `M ${p(a0)} A 64 64 0 ${large} 1 ${p(a1)}`;
        };
        r.querySelector(".win")!.setAttribute("d", arc(windowStart, windowEnd));
        r.querySelector(".bonus")!.setAttribute("d", bonus ? arc(...bonus) : "");
        (r.querySelector(".win") as SVGElement).setAttribute("stroke", good ? TONE.great : TONE.good);
        const dot = r.querySelector(".dot")!;
        dot.setAttribute("cx", String(Math.sin(progress * Math.PI * 2) * 64));
        dot.setAttribute("cy", String(-Math.cos(progress * Math.PI * 2) * 64));
        const lbl = r.querySelector(".lbl")!;
        const said = shown(label);
        if (lbl.textContent !== said) {
            lbl.textContent = said;
            // it has to stay inside the ring in every language
            lbl.setAttribute("font-size", Math.min(28, 200 / breadth(said)).toFixed(1));
        }
    }

    public hideRing(key = ""): void {
        this._remove(`ring${key}`);
    }

    public oxygen(v: number, flashing = false, key = ""): void {
        const o = this._part(`o2${key}`, () => {
            const el = h("div", { class: "oxygen" }, h("div", { class: "fill" }), key ? seatMark(Number(key) as Seat, "label") : h("div", { class: "label" }, "O₂"));
            if (key) el.classList.add("own", `p${key}`);
            return el;
        });
        const f = o.querySelector(".fill") as HTMLElement;
        f.style.height = `${Math.max(0, Math.min(1, v)) * 100}%`;
        f.style.background = v < 0.25 ? TONE.bad : "";
        o.classList.toggle("flash", flashing);
    }

    public hideOxygen(key = ""): void {
        this._remove(`o2${key}`);
    }

    public custom(key: string, el: HTMLElement | null): void {
        this._remove(key);
        if (el) this._part(key, () => el);
    }

    private _buildTouch(): HTMLElement {
        const wrap = h("div", { class: "touch-controls" });
        const mk = (cls: string, label: string, base: "left" | "right" | "action" | "up") => {
            const b = h("div", { class: `tbtn ${cls}` }, label);
            let held: Action | null = null;
            const down = (e: PointerEvent) => {
                e.preventDefault();
                b.classList.add("down");
                try {
                    b.setPointerCapture?.(e.pointerId);
                } catch {
                    // a pointer the browser no longer tracks: the press still counts
                }
                // a party's turn-based events hand the one screen to whoever is up
                held = this.touchChannel ? seatAction(this.touchChannel, base) : base;
                this._input.virtual(held, true, `touch-${cls}`);
            };
            const up = (e: PointerEvent) => {
                e.preventDefault();
                b.classList.remove("down");
                if (held) this._input.virtual(held, false, `touch-${cls}`);
                held = null;
            };
            b.addEventListener("pointerdown", down);
            b.addEventListener("pointerup", up);
            b.addEventListener("pointercancel", up);
            b.addEventListener("pointerleave", up);
            return b;
        };
        wrap.append(mk("l", "L", "left"), mk("r", "R", "right"), mk("u", t("½ TWIST"), "up"), mk("a", t("ACTION"), "action"));
        return wrap;
    }

    /** Shows on-screen buttons on touch devices. */
    public touch(buttons: ("l" | "r" | "a" | "u")[] | null, actionLabel = t("ACTION"), upLabel = t("½ TWIST"), rightLabel = "R"): void {
        const isTouch = matchMedia("(pointer: coarse)").matches || this._input.lastDevice === "touch";
        if (!buttons || !isTouch) {
            this._touch.classList.remove("show");
            this.el.classList.remove("touching");
            return;
        }
        this._touch.classList.add("show");
        this._touch.classList.toggle("four", buttons.includes("u"));
        this.el.classList.add("touching");
        for (const c of ["l", "r", "a", "u"] as const) {
            (this._touch.querySelector(`.tbtn.${c}`) as HTMLElement).style.display = buttons.includes(c) ? "flex" : "none";
        }
        // labels change only when they differ (a caller may set them every frame)
        for (const [c, t] of [["a", actionLabel], ["u", upLabel], ["r", rightLabel]]) {
            const b = this._touch.querySelector(`.tbtn.${c}`) as HTMLElement;
            if (b.textContent !== t) b.textContent = t;
        }
    }
}
