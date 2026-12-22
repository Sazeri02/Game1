/**
 * Unified input: keyboard, gamepads and on-screen touch buttons all feed the same actions.
 *
 *   left / right : the two "mash" buttons (alternate them to run / swim)
 *   action       : jump, throw, release, shoot
 *   up / down    : menus, aim
 *   confirm/back : menus
 *   showtime     : call a banked SHOWTIME (Shift, the pad's Select or a stick click)
 *   p1s / p2s    : a party player's own SHOWTIME call (left / right Shift, pad 1 / pad 2 Select)
 */
export type Action = "left" | "right" | "action" | "up" | "down" | "confirm" | "back" | "pause" | "aimLeft" | "aimRight" | "p1l" | "p1r" | "p1a" | "p1u" | "p1d" | "p2l" | "p2r" | "p2a" | "p2u" | "p2d" | "showtime" | "p1s" | "p2s";

/**
 * Solo play: every mash/action key works. Party (2 players, one keyboard):
 * Player 1 = A / D + W (or Space), Player 2 = ← / → + ↑ (or Enter). Gamepad 1 / 2 likewise.
 * Each party player also has their own up / down (W S, ↑ ↓) for aiming and the Dive Sheet's twist.
 */
const KEYMAP: Record<string, Action[]> = {
    ArrowLeft: ["left", "aimLeft", "p2l"],
    KeyA: ["left", "aimLeft", "p1l"],
    ArrowRight: ["right", "aimRight", "p2r"],
    KeyD: ["right", "aimRight", "p1r"],
    Space: ["action", "p1a"],
    ArrowUp: ["up", "p2a", "p2u"],
    KeyW: ["up", "p1a", "p1u"],
    ArrowDown: ["down", "p2d"],
    KeyS: ["down", "p1d"],
    Enter: ["confirm", "p2a"],
    NumpadEnter: ["confirm", "p2a"],
    Escape: ["back", "pause"],
    Backspace: ["back"],
    KeyP: ["pause"],
    KeyJ: ["left"],
    KeyK: ["right"],
    KeyL: ["action"],
    ShiftLeft: ["showtime", "p1s"],
    ShiftRight: ["showtime", "p2s"],
};

interface ActionState {
    down: boolean;
    /** visible to game code for the whole current frame (and async continuations after it) */
    pressed: boolean;
    released: boolean;
    /** accumulated since the last poll */
    pressedNext: boolean;
    releasedNext: boolean;
    pressTime: number;
}

export class Input {
    private readonly _state = new Map<Action, ActionState>();
    private readonly _sources = new Map<Action, Set<string>>();
    /** Mash tracking per channel: 0 = solo (any keys), 1 = player 1, 2 = player 2. */
    private readonly _mash = [0, 1, 2].map(() => ({ last: null as "left" | "right" | null, times: [] as number[], good: 0, bad: 0 }));
    private _gpPrev: boolean[] = [];
    private _now = 0;
    /** Analog aim from sticks / pointer (-1..1). */
    public aimX = 0;
    public aimY = 0;
    /** Each pad's own left stick (pad 1, pad 2), for a party player's aim. */
    public readonly padAim = [
        { x: 0, y: 0 },
        { x: 0, y: 0 },
    ];
    public pointerAim = false;
    public lastDevice: "keyboard" | "gamepad" | "touch" = typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches ? "touch" : "keyboard";
    /** Debug: simulate an expert masher (used by automated playtests, ?bot=1). */
    public bot = false;
    /** Seats the test bot plays: 1 (solo / P1), or 2 with ?bot=2 (both party players). */
    public botSeats = 1;
    /** Called on any press (for UI navigation sounds etc.). */
    public onAnyPress: ((a: Action) => void) | null = null;

    constructor() {
        const all: Action[] = ["left", "right", "action", "up", "down", "confirm", "back", "pause", "aimLeft", "aimRight", "p1l", "p1r", "p1a", "p1u", "p1d", "p2l", "p2r", "p2a", "p2u", "p2d", "showtime", "p1s", "p2s"];
        for (const a of all) {
            this._state.set(a, { down: false, pressed: false, released: false, pressedNext: false, releasedNext: false, pressTime: 0 });
            this._sources.set(a, new Set());
        }
        window.addEventListener("keydown", (e) => {
            const actions = KEYMAP[e.code];
            if (!actions) return;
            const tag = (e.target as HTMLElement)?.tagName;
            if (tag === "INPUT" || tag === "TEXTAREA") return;
            e.preventDefault();
            if (e.repeat) return;
            this.lastDevice = "keyboard";
            for (const a of actions) this._press(a, "kb:" + e.code);
        });
        window.addEventListener("keyup", (e) => {
            const actions = KEYMAP[e.code];
            if (!actions) return;
            for (const a of actions) this._release(a, "kb:" + e.code);
        });
        window.addEventListener("blur", () => {
            for (const a of all) {
                this._sources.get(a)!.clear();
                this._state.get(a)!.down = false;
            }
        });
    }

    private _press(a: Action, source: string): void {
        const set = this._sources.get(a)!;
        const st = this._state.get(a)!;
        if (set.has(source)) return;
        set.add(source);
        if (!st.down) {
            st.down = true;
            st.pressedNext = true;
            st.pressTime = this._now;
            if (a === "left" || a === "right") this._registerMash(0, a);
            else if (a === "p1l" || a === "p1r") this._registerMash(1, a === "p1l" ? "left" : "right");
            else if (a === "p2l" || a === "p2r") this._registerMash(2, a === "p2l" ? "left" : "right");
            this.onAnyPress?.(a);
        }
    }

    private _release(a: Action, source: string): void {
        const set = this._sources.get(a)!;
        const st = this._state.get(a)!;
        set.delete(source);
        if (st.down && set.size === 0) {
            st.down = false;
            st.releasedNext = true;
        }
    }

    /** Programmatic press/release (used by touch buttons). */
    public virtual(a: Action, down: boolean, id = "touch"): void {
        this.lastDevice = "touch";
        if (down) this._press(a, id);
        else this._release(a, id);
    }

    private _registerMash(ch: number, side: "left" | "right"): void {
        const m = this._mash[ch];
        if (m.last !== side) {
            m.good++;
            m.times.push(this._now);
        } else {
            m.bad++;
        }
        m.last = side;
    }

    /** Correct alternating presses (and same-side repeats) since the last call. */
    public consumeMash(ch = 0): { good: number; bad: number } {
        if (__PP_DEBUG__ && this.bot && ch <= this.botSeats) return { good: 2, bad: 0 };
        const m = this._mash[ch];
        const r = { good: m.good, bad: m.bad };
        m.good = 0;
        m.bad = 0;
        return r;
    }

    /** Alternating presses per second over the last `window` seconds. */
    public mashRate(window = 0.6, ch = 0): number {
        if (__PP_DEBUG__ && this.bot && ch <= this.botSeats) return 12.5;
        const m = this._mash[ch];
        const cutoff = this._now - window;
        while (m.times.length && m.times[0] < cutoff) m.times.shift();
        return m.times.length / window;
    }

    public resetMash(): void {
        for (const m of this._mash) {
            m.last = null;
            m.times.length = 0;
            m.good = 0;
            m.bad = 0;
        }
    }

    public down(a: Action): boolean {
        return this._state.get(a)!.down;
    }

    public pressed(a: Action): boolean {
        return this._state.get(a)!.pressed;
    }

    public released(a: Action): boolean {
        return this._state.get(a)!.released;
    }

    /** True when every key holding `a` down is also holding `b` (e.g. the draw is held on W, which is also aim-up). */
    public heldOnlyWith(a: Action, b: Action): boolean {
        const sa = this._sources.get(a)!;
        const sb = this._sources.get(b)!;
        if (!sa.size) return false;
        for (const k of sa) if (!sb.has(k)) return false;
        return true;
    }

    public heldFor(a: Action): number {
        const st = this._state.get(a)!;
        return st.down ? this._now - st.pressTime : 0;
    }

    /**
     * Call once per frame BEFORE game logic. Presses gathered since the previous poll become
     * the "pressed this frame" flags, which then stay valid until the next poll - so async
     * event scripts resuming after the frame still see them.
     */
    public poll(time: number): void {
        this._now = time;
        this._pollGamepads();
        for (const st of this._state.values()) {
            st.pressed = st.pressedNext;
            st.released = st.releasedNext;
            st.pressedNext = false;
            st.releasedNext = false;
        }
    }

    /** Kept for symmetry; flags are rotated in poll(). */
    public endFrame(): void {}

    private _pollGamepads(): void {
        const pads = navigator.getGamepads ? navigator.getGamepads() : [];
        let ax = 0;
        let ay = 0;
        for (const gp of pads) {
            if (!gp) continue;
            const b = (i: number) => !!gp.buttons[i]?.pressed;
            const pl = gp.index === 0 ? "p1" : "p2";
            const L = `${pl}l` as Action;
            const R = `${pl}r` as Action;
            const A = `${pl}a` as Action;
            const S = `${pl}s` as Action;
            const U = `${pl}u` as Action;
            const D = `${pl}d` as Action;
            const map: [number, Action[]][] = [
                [0, ["left", "confirm", L]], // A
                [1, ["right", "back", R]], // B
                [2, ["action", A]], // X
                [3, ["action", A]], // Y
                [4, ["left", L]], // LB
                [5, ["right", R]], // RB
                [6, ["left", L]], // LT
                [7, ["right", R]], // RT
                [8, ["showtime", S]], // Select / Back
                [9, ["pause"]], // Start
                [10, ["showtime", S]], // left stick click
                [11, ["showtime", S]], // right stick click
                [12, ["up", U]],
                [13, ["down", D]],
                [14, ["aimLeft"]],
                [15, ["aimRight"]],
            ];
            for (const [i, actions] of map) {
                const key = `gp${gp.index}:${i}`;
                const now = b(i);
                const prevIdx = gp.index * 32 + i;
                if (now !== !!this._gpPrev[prevIdx]) {
                    this.lastDevice = "gamepad";
                    for (const a of actions) {
                        if (now) this._press(a, key);
                        else this._release(a, key);
                    }
                }
                this._gpPrev[prevIdx] = now;
            }
            // sticks
            const lx = gp.axes[0] ?? 0;
            const ly = gp.axes[1] ?? 0;
            if (Math.abs(lx) > 0.18) ax = lx;
            if (Math.abs(ly) > 0.18) ay = ly;
            const own = this.padAim[gp.index];
            if (own) {
                own.x = Math.abs(lx) > 0.18 ? lx : 0;
                own.y = Math.abs(ly) > 0.18 ? ly : 0;
            }
            const stickKey = `gp${gp.index}:stick`;
            const stickUp = ly < -0.6;
            const stickDown = ly > 0.6;
            const su = gp.index * 32 + 30;
            const sd = gp.index * 32 + 31;
            if (stickUp !== !!this._gpPrev[su]) (stickUp ? this._press("up", stickKey + "u") : this._release("up", stickKey + "u"), (this._gpPrev[su] = stickUp));
            if (stickDown !== !!this._gpPrev[sd]) (stickDown ? this._press("down", stickKey + "d") : this._release("down", stickKey + "d"), (this._gpPrev[sd] = stickDown));
        }
        if (!this.pointerAim) {
            this.aimX = ax;
            this.aimY = ay;
        }
    }
}

/** The controls of one competitor: solo (channel 0) uses every key, party players use their own set. */
export type Button = "left" | "right" | "action" | "up" | "down";

export class Controls {
    constructor(
        private readonly _input: Input,
        public readonly channel: 0 | 1 | 2
    ) {}

    /** The input action behind one of this player's buttons. */
    public action(base: Button): Action {
        if (this.channel === 0) return base;
        return `p${this.channel}${base[0]}` as Action;
    }

    public get bot(): boolean {
        return __PP_DEBUG__ && this._input.bot && this.channel <= this._input.botSeats;
    }

    public pressed(a: Button): boolean {
        return this._input.pressed(this.action(a));
    }

    public down(a: Button): boolean {
        return this._input.down(this.action(a));
    }

    public released(a: Button): boolean {
        return this._input.released(this.action(a));
    }

    /**
     * Aim up / down, kept apart from the action key: a party player's W / ↑ is both, so while
     * that same key is what holds the action down it does not also aim.
     */
    public aimDown(a: "up" | "down"): boolean {
        if (!this.down(a)) return false;
        return !(this.down("action") && this._input.heldOnlyWith(this.action("action"), this.action(a)));
    }

    /** This player's analogue stick (solo: any pad or the pointer; party: their own pad). */
    public get stick(): { x: number; y: number } {
        if (this.channel === 0) return { x: this._input.aimX, y: this._input.aimY };
        return this._input.padAim[this.channel - 1];
    }

    /** Press or release this player's button from a touch control or the pointer. */
    public virtual(a: Button, down: boolean, id: string): void {
        this._input.virtual(this.action(a), down, id);
    }

    public consumeMash(): { good: number; bad: number } {
        return this._input.consumeMash(this.channel);
    }

    public mashRate(window = 0.55): number {
        return this._input.mashRate(window, this.channel);
    }

    /** Key labels for prompts. */
    public get keys(): { left: string; right: string; action: string; up: string; down: string } {
        if (this.channel === 1) return { left: "A", right: "D", action: "W", up: "W", down: "S" };
        if (this.channel === 2) return { left: "←", right: "→", action: "↑", up: "↑", down: "↓" };
        return { left: "←", right: "→", action: "SPACE", up: "↑", down: "↓" };
    }
}
