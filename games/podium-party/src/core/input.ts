/**
 * Unified input: keyboard, gamepads and on-screen touch buttons all feed the same actions.
 *
 *   left / right : the two "mash" buttons (alternate them to run / swim)
 *   action       : jump, throw, release, shoot
 *   up / down    : menus, aim
 *   confirm/back : menus
 */
export type Action = "left" | "right" | "action" | "up" | "down" | "confirm" | "back" | "pause" | "aimLeft" | "aimRight";

const KEYMAP: Record<string, Action[]> = {
    ArrowLeft: ["left", "aimLeft"],
    KeyA: ["left", "aimLeft"],
    ArrowRight: ["right", "aimRight"],
    KeyD: ["right", "aimRight"],
    Space: ["action"],
    ArrowUp: ["up"],
    KeyW: ["up"],
    ArrowDown: ["down"],
    KeyS: ["down"],
    Enter: ["confirm"],
    NumpadEnter: ["confirm"],
    Escape: ["back", "pause"],
    Backspace: ["back"],
    KeyP: ["pause"],
    KeyJ: ["left"],
    KeyK: ["right"],
    KeyL: ["action"],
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
    private _lastMash: "left" | "right" | null = null;
    private readonly _mashTimes: number[] = [];
    private _gpPrev: boolean[] = [];
    private _now = 0;
    /** Analog aim from sticks / pointer (-1..1). */
    public aimX = 0;
    public aimY = 0;
    public pointerAim = false;
    public lastDevice: "keyboard" | "gamepad" | "touch" = "keyboard";
    /** Debug: simulate an expert masher (used by automated playtests, ?bot=1). */
    public bot = false;
    /** Called on any press (for UI navigation sounds etc.). */
    public onAnyPress: ((a: Action) => void) | null = null;

    constructor() {
        const all: Action[] = ["left", "right", "action", "up", "down", "confirm", "back", "pause", "aimLeft", "aimRight"];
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
            if (a === "left" || a === "right") this._registerMash(a);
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

    private _alternations = 0;
    private _sameSide = 0;

    private _registerMash(side: "left" | "right"): void {
        if (this._lastMash !== side) {
            this._alternations++;
            this._mashTimes.push(this._now);
        } else {
            this._sameSide++;
        }
        this._lastMash = side;
    }

    /** Number of correct alternating mash presses since the last call. */
    public consumeMash(): { good: number; bad: number } {
        if (this.bot) return { good: 2, bad: 0 };
        const r = { good: this._alternations, bad: this._sameSide };
        this._alternations = 0;
        this._sameSide = 0;
        return r;
    }

    /** Alternating presses per second over the last `window` seconds. */
    public mashRate(window = 0.6): number {
        if (this.bot) return 12.5;
        const cutoff = this._now - window;
        while (this._mashTimes.length && this._mashTimes[0] < cutoff) this._mashTimes.shift();
        return this._mashTimes.length / window;
    }

    public resetMash(): void {
        this._lastMash = null;
        this._mashTimes.length = 0;
        this._alternations = 0;
        this._sameSide = 0;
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
            const map: [number, Action[]][] = [
                [0, ["left", "confirm"]], // A
                [1, ["right", "back"]], // B
                [2, ["action"]], // X
                [3, ["action"]], // Y
                [4, ["left"]], // LB
                [5, ["right"]], // RB
                [6, ["left"]], // LT
                [7, ["right"]], // RT
                [9, ["pause"]], // Start
                [12, ["up"]],
                [13, ["down"]],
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
