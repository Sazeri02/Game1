import type { Input } from "../core/input";
import type { AudioSystem } from "../core/audio";
import type { EventInfo } from "../game/types";

type Child = Node | string | null | undefined | false;

/** Tiny hyperscript helper. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, any> = {}, ...children: (Child | Child[])[]): HTMLElementTagNameMap[K] {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
        if (v === undefined || v === null || v === false) continue;
        if (k === "class") el.className = v;
        else if (k === "style" && typeof v === "object") Object.assign(el.style, v);
        else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2).toLowerCase(), v);
        else if (k === "html") el.innerHTML = v;
        else el.setAttribute(k, v === true ? "" : String(v));
    }
    const add = (c: Child | Child[]) => {
        if (Array.isArray(c)) c.forEach(add);
        else if (c !== null && c !== undefined && c !== false) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
    };
    children.forEach(add);
    return el;
}

export function keycaps(keys: string[]): HTMLElement {
    return h("span", {}, ...keys.map((k) => h("span", { class: "keycap" }, k)));
}

interface ScreenOpts {
    onBack?: () => void;
    focus?: HTMLElement | null;
    passthrough?: boolean;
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
        this._fade = h("div", { class: "fade" });
        document.body.append(this._fade);
        // mouse hover moves focus
        this.root.addEventListener("pointerover", (e) => {
            const t = (e.target as HTMLElement).closest?.("[data-nav]") as HTMLElement | null;
            if (t && t !== this._focus && this._activeRoot()?.contains(t)) this.setFocus(t, false);
        });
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
            old.classList.add("leaving");
            setTimeout(() => old.remove(), 220);
        }
        this._screen = el;
        this._opts = opts;
        if (el) {
            el.classList.add("screen");
            if (opts.passthrough) el.classList.add("passthrough");
            this.root.append(el);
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
        if (el) {
            el.classList.add("screen");
            this.root.append(el);
            this.setFocus(opts.focus ?? (el.querySelector("[data-nav]") as HTMLElement | null), false);
        } else if (this._screen) {
            this.setFocus(this._opts.focus && this._screen.contains(this._opts.focus) ? this._opts.focus : (this._screen.querySelector("[data-nav]") as HTMLElement | null), false);
        }
    }

    public get hasOverlay(): boolean {
        return !!this._overlay;
    }

    public setFocus(el: HTMLElement | null, sound = true): void {
        if (this._focus) this._focus.classList.remove("focus");
        this._focus = el;
        if (el) {
            el.classList.add("focus");
            if (sound) {
                el.scrollIntoView?.({ block: "nearest" });
                this._audio.blip(1.2);
            }
        }
    }

    private _move(dx: number, dy: number): void {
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
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        let best: HTMLElement | null = null;
        let bestScore = Infinity;
        for (const e of visible) {
            if (e === this._focus) continue;
            const b = e.getBoundingClientRect();
            const ex = b.left + b.width / 2 - cx;
            const ey = b.top + b.height / 2 - cy;
            const along = ex * dx + ey * dy;
            if (along <= 2) continue;
            const perp = Math.abs(ex * dy - ey * dx);
            const score = along + perp * 2.2;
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
        if (!root) return;
        const tag = (document.activeElement as HTMLElement | null)?.tagName;
        if (tag === "INPUT") return;
        if (i.pressed("up")) this._move(0, -1);
        if (i.pressed("down")) this._move(0, 1);
        if (i.pressed("aimLeft")) this._move(-1, 0);
        if (i.pressed("aimRight")) this._move(1, 0);
        if ((i.pressed("confirm") || i.pressed("action")) && this._focus) {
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

    public fadeOut(): Promise<void> {
        this._fade.classList.add("on");
        return new Promise((r) => setTimeout(r, 380));
    }

    public fadeIn(): void {
        this._fade.classList.remove("on");
    }

    public toast(text: string, ms = 2200): void {
        const t = h("div", { class: "toast" }, text);
        this.root.append(t);
        setTimeout(() => t.remove(), ms);
    }
}

/** Event HUD widgets. */
export class Hud {
    public readonly el: HTMLElement;
    private readonly _parts = new Map<string, HTMLElement>();
    private _touch: HTMLElement;

    constructor(
        root: HTMLElement,
        private readonly _input: Input
    ) {
        this.el = h("div", { class: "hud" });
        root.append(this.el);
        this._touch = this._buildTouch();
        this.el.append(this._touch);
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

    private _remove(key: string): void {
        const p = this._parts.get(key);
        if (p) {
            p.remove();
            this._parts.delete(key);
        }
    }

    /** Set by the game: called by the on-screen pause button. */
    public onPause: (() => void) | null = null;

    /** Small on-screen pause button (useful on touch devices). */
    public pauseButton(show: boolean): void {
        if (!show) {
            this._remove("pause");
            return;
        }
        this._part("pause", () => {
            const b = h("button", { class: "small", style: { position: "absolute", top: "18px", left: "50%", transform: "translateX(-50%)", pointerEvents: "auto", padding: "6px 14px" }, onclick: () => this.onPause?.() }, "❚❚");
            return b;
        });
    }

    public clear(): void {
        for (const k of Array.from(this._parts.keys())) this._remove(k);
        this.el.querySelectorAll(".banner, .popup").forEach((e) => e.remove());
        this.touch(null);
    }

    public badge(info: EventInfo, sub = ""): void {
        const b = this._part("badge", () => h("div", { class: "hud-badge" }));
        b.style.background = info.color;
        b.innerHTML = "";
        b.append(h("span", { class: "icon" }, info.icon), h("div", {}, h("div", {}, info.name), sub ? h("div", { class: "sub" }, sub) : null));
    }

    public clock(text: string, label = ""): void {
        const c = this._part("clock", () => h("div", { class: "hud-clock" }));
        c.innerHTML = "";
        c.append(text);
        if (label) c.append(h("span", { class: "label" }, label));
    }

    public hideClock(): void {
        this._remove("clock");
    }

    public banner(text: string, opts: { sub?: string; small?: boolean; ms?: number; color?: string } = {}): void {
        this.el.querySelectorAll(`.banner${opts.small ? ".small" : ":not(.small)"}`).forEach((e) => e.remove());
        const b = h("div", { class: `banner${opts.small ? " small" : ""}` }, text, opts.sub ? h("span", { class: "sub" }, opts.sub) : null);
        if (opts.color) b.style.color = opts.color;
        this.el.append(b);
        const ms = opts.ms ?? 1200;
        if (ms > 0) {
            setTimeout(() => b.classList.add("out"), ms);
            setTimeout(() => b.remove(), ms + 320);
        }
    }

    public clearBanners(): void {
        this.el.querySelectorAll(".banner").forEach((e) => e.remove());
    }

    public popup(text: string, xPct = 50, yPct = 45, color?: string): void {
        const p = h("div", { class: "popup", style: { left: `${xPct}%`, top: `${yPct}%` } }, text);
        if (color) p.style.color = color;
        this.el.append(p);
        setTimeout(() => p.remove(), 1000);
    }

    public prompt(keys: string[], text: string): void {
        const p = this._part("prompt", () => h("div", { class: "prompt" }));
        p.innerHTML = "";
        p.append(keycaps(this._deviceKeys(keys)), h("span", {}, this._deviceText(text)));
    }

    /** Translate keyboard labels for the device the player is using. */
    private _deviceKeys(keys: string[]): string[] {
        const dev = this._input.lastDevice;
        if (dev === "keyboard") return keys;
        const pad: Record<string, string> = { "←": "A", "→": "B", SPACE: "X", "HOLD SPACE": "HOLD X", "↑": "↑", "↓": "↓" };
        const touch: Record<string, string> = { "←": "L", "→": "R", SPACE: "ACTION", "HOLD SPACE": "HOLD ACTION" };
        const map = dev === "gamepad" ? pad : touch;
        return keys.map((k) => map[k] ?? k);
    }

    private _deviceText(text: string): string {
        const dev = this._input.lastDevice;
        if (dev === "gamepad") return text.replace(/\bSPACE\b/g, "X");
        if (dev === "touch") return text.replace(/\bSPACE\b/g, "ACTION");
        return text;
    }

    /** Highlights keycaps in the prompt whose label matches. */
    public litKey(label: string, on: boolean): void {
        const p = this._parts.get("prompt");
        if (!p) return;
        p.querySelectorAll(".keycap").forEach((k) => {
            if (k.textContent === label) k.classList.toggle("lit", on);
        });
    }

    public hidePrompt(): void {
        this._remove("prompt");
    }

    public meter(v: number, label = "", marks: number[] = []): void {
        const m = this._part("meter", () => h("div", { class: "meter" }, h("div", { class: "fill" }), h("div", { class: "label" })));
        (m.querySelector(".fill") as HTMLElement).style.width = `${Math.max(0, Math.min(1, v)) * 100}%`;
        (m.querySelector(".label") as HTMLElement).textContent = label;
        m.querySelectorAll(".mark").forEach((e) => e.remove());
        for (const mk of marks) m.append(h("div", { class: "mark", style: { left: `${mk * 100}%` } }));
    }

    public hideMeter(): void {
        this._remove("meter");
    }

    /** Party mode: one compact speed meter per player (value < 0 hides it). */
    public duoMeter(player: number, v: number, label: string): void {
        const key = `duo${player}`;
        if (v < 0) {
            this._remove(key);
            return;
        }
        const m = this._part(key, () => {
            const el = h("div", { class: "meter duo" }, h("div", { class: "fill" }), h("div", { class: "label" }));
            el.style.width = "min(300px, 40vw)";
            el.style.bottom = "150px";
            el.style.left = player === 1 ? "calc(25% )" : "calc(75%)";
            el.style.borderColor = player === 1 ? "#ff4d6d" : "#4cc9f0";
            return el;
        });
        (m.querySelector(".fill") as HTMLElement).style.width = `${Math.max(0, Math.min(1, v)) * 100}%`;
        (m.querySelector(".label") as HTMLElement).textContent = label;
    }

    /** Semi-circular angle gauge (0..90 degrees) with an ideal zone. */
    public gauge(angleDeg: number, idealDeg: number, tolerance = 6, label = "ANGLE"): void {
        const g = this._part("gauge", () => {
            const el = h("div", { class: "gauge" });
            el.innerHTML = `<svg viewBox="-110 -110 220 140" width="100%" height="100%">
                <path d="M -100 0 A 100 100 0 0 1 0 -100" fill="none" stroke="#1b1f4b" stroke-width="30" stroke-linecap="round"/>
                <path class="zone" fill="none" stroke="#06d6a0" stroke-width="22"/>
                <path d="M -100 0 A 100 100 0 0 1 0 -100" fill="none" stroke="#ffffff" stroke-width="4" opacity="0.4"/>
                <line class="needle" x1="0" y1="0" x2="-92" y2="0" stroke="#ff4d6d" stroke-width="9" stroke-linecap="round"/>
                <circle r="14" fill="#1b1f4b" stroke="#fff" stroke-width="4"/>
                <text class="val" x="-40" y="28" font-size="26" font-weight="700" fill="#fff" stroke="#1b1f4b" stroke-width="6" paint-order="stroke" font-family="Fredoka, sans-serif">0°</text>
                <text x="-104" y="28" font-size="13" fill="#fff" stroke="#1b1f4b" stroke-width="4" paint-order="stroke" font-family="Fredoka, sans-serif">${label}</text>
            </svg>`;
            return el;
        });
        const a0 = ((180 - (idealDeg - tolerance)) * Math.PI) / 180;
        const a1 = ((180 - (idealDeg + tolerance)) * Math.PI) / 180;
        const p = (a: number) => `${Math.cos(a) * 100} ${-Math.sin(a) * 100}`;
        g.querySelector(".zone")!.setAttribute("d", `M ${p(a0)} A 100 100 0 0 1 ${p(a1)}`);
        const na = ((180 - angleDeg) * Math.PI) / 180;
        const needle = g.querySelector(".needle")!;
        needle.setAttribute("x2", String(Math.cos(na) * 92));
        needle.setAttribute("y2", String(-Math.sin(na) * 92));
        g.querySelector(".val")!.textContent = `${Math.round(angleDeg)}°`;
    }

    public hideGauge(): void {
        this._remove("gauge");
    }

    public leaderboard(title: string, rows: { flag: string; name: string; value: string; me?: boolean }[]): void {
        const lb = this._part("lb", () => h("div", { class: "leaderboard" }));
        lb.innerHTML = "";
        lb.append(h("h4", {}, title));
        rows.forEach((r, i) => lb.append(h("div", { class: `lb-row${r.me ? " me" : ""}` }, h("span", {}, `${i + 1}`), h("img", { src: r.flag }), h("span", {}, r.name), h("span", { class: "v" }, r.value))));
    }

    public hideLeaderboard(): void {
        this._remove("lb");
    }

    public lowerThird(lane: string, flag: string, name: string, note: string): void {
        this._remove("lt");
        this._part("lt", () => h("div", { class: "lower-third" }, lane ? h("div", { class: "lane" }, lane) : null, h("img", { src: flag }), h("div", {}, h("div", { class: "nm" }, name), h("div", { class: "nt" }, note))));
    }

    public hideLowerThird(): void {
        this._remove("lt");
    }

    public intro(info: EventInfo, recordText: string, pbText: string, onStart: () => void): void {
        this._remove("intro");
        const card = h(
            "div",
            { class: "intro-card panel" },
            h("div", { class: "icon" }, info.icon),
            h("h2", {}, info.name),
            h("div", { class: "tag" }, info.tagline),
            ...info.controls.map((c) => h("div", { class: "ctrl" }, keycaps(this._deviceKeys(c.keys)), h("span", {}, this._deviceText(c.text)))),
            h("div", { class: "rec" }, recordText, pbText ? h("div", {}, pbText) : null),
            h("div", { style: { marginTop: "16px" } }, h("button", { class: "primary", "data-nav": true, onclick: onStart }, "Let's go!"))
        );
        this._part("intro", () => card);
    }

    public hideIntro(): void {
        this._remove("intro");
    }

    public speedlines(v: number): void {
        const s = this._part("speed", () => h("div", { class: "speedlines" }));
        s.style.opacity = String(Math.max(0, Math.min(1, v)));
    }

    public flash(): void {
        const f = this._part("flash", () => h("div", { class: "flash" }));
        f.classList.remove("go");
        void f.offsetWidth;
        f.classList.add("go");
    }

    /** Circular rhythm meter: a pointer travelling round with a target window. */
    public ring(progress: number, windowStart: number, windowEnd: number, label = "", good = false, key = "", xPct = 50): void {
        const r = this._part(`ring${key}`, () => {
            const el = h("div", { class: "ring-meter" });
            el.style.left = `${xPct}%`;
            el.innerHTML = `<svg width="170" height="170" viewBox="-85 -85 170 170">
                <circle r="64" fill="rgba(27,31,75,0.85)" stroke="#fff" stroke-width="6"/>
                <path class="win" fill="none" stroke="#06d6a0" stroke-width="16" stroke-linecap="round"/>
                <circle class="dot" r="12" fill="#ff4d6d" stroke="#fff" stroke-width="4"/>
                <text class="lbl" y="9" text-anchor="middle" font-size="24" font-weight="700" fill="#fff" font-family="Fredoka, sans-serif"></text>
            </svg>`;
            return el;
        });
        const arc = (a0: number, a1: number) => {
            const p = (a: number) => `${Math.sin(a * Math.PI * 2) * 64} ${-Math.cos(a * Math.PI * 2) * 64}`;
            const large = a1 - a0 > 0.5 ? 1 : 0;
            return `M ${p(a0)} A 64 64 0 ${large} 1 ${p(a1)}`;
        };
        r.querySelector(".win")!.setAttribute("d", arc(windowStart, windowEnd));
        (r.querySelector(".win") as SVGElement).setAttribute("stroke", good ? "#ffd166" : "#06d6a0");
        const dot = r.querySelector(".dot")!;
        dot.setAttribute("cx", String(Math.sin(progress * Math.PI * 2) * 64));
        dot.setAttribute("cy", String(-Math.cos(progress * Math.PI * 2) * 64));
        r.querySelector(".lbl")!.textContent = label;
    }

    public hideRing(key = ""): void {
        this._remove(`ring${key}`);
    }

    public oxygen(v: number, flashing = false, key = ""): void {
        const o = this._part(`o2${key}`, () => {
            const el = h("div", { class: "oxygen" }, h("div", { class: "fill" }), h("div", { class: "label" }, key ? `P${key}` : "O₂"));
            if (key === "2") {
                el.style.left = "auto";
                el.style.right = "24px";
            }
            return el;
        });
        const f = o.querySelector(".fill") as HTMLElement;
        f.style.height = `${Math.max(0, Math.min(1, v)) * 100}%`;
        f.style.background = v < 0.25 ? "linear-gradient(0deg,#ff4d6d,#ffb3c1)" : "";
        o.style.borderColor = flashing ? "#ffd166" : "#fff";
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
        const mk = (cls: string, label: string, action: "left" | "right" | "action") => {
            const b = h("div", { class: `tbtn ${cls}` }, label);
            const down = (e: PointerEvent) => {
                e.preventDefault();
                b.classList.add("down");
                b.setPointerCapture?.(e.pointerId);
                this._input.virtual(action, true, `touch-${cls}`);
            };
            const up = (e: PointerEvent) => {
                e.preventDefault();
                b.classList.remove("down");
                this._input.virtual(action, false, `touch-${cls}`);
            };
            b.addEventListener("pointerdown", down);
            b.addEventListener("pointerup", up);
            b.addEventListener("pointercancel", up);
            b.addEventListener("pointerleave", up);
            return b;
        };
        wrap.append(mk("l", "L", "left"), mk("r", "R", "right"), mk("a", "ACTION", "action"));
        return wrap;
    }

    /** Shows on-screen buttons on touch devices. */
    public touch(buttons: ("l" | "r" | "a")[] | null, actionLabel = "ACTION"): void {
        const isTouch = matchMedia("(pointer: coarse)").matches || this._input.lastDevice === "touch";
        if (!buttons || !isTouch) {
            this._touch.classList.remove("show");
            return;
        }
        this._touch.classList.add("show");
        for (const c of ["l", "r", "a"] as const) {
            (this._touch.querySelector(`.tbtn.${c}`) as HTMLElement).style.display = buttons.includes(c) ? "flex" : "none";
        }
        (this._touch.querySelector(".tbtn.a") as HTMLElement).textContent = actionLabel;
    }
}
