/**
 * Unified input: keyboard, gamepads and on-screen touch buttons all feed the same actions.
 *
 * Two families that never share a name:
 *
 *   game buttons   left / right (the two run buttons), action, up, down, showtime. Every seat has
 *                  its own set (`p1l`, `p3a` ...), and the bare names are solo play, where every key
 *                  and every pad counts. The player may rebind these.
 *   menu actions   ok, confirm, back, pause and the four nav directions. These are fixed, so that
 *                  no set of bindings can lock anyone out of the menus.
 *
 * A *seat* is a player (1-4). A *device* is half a keyboard or one pad. Seats go to whoever presses
 * first, not to the pad's number: Windows hands those out in whatever order it likes.
 */
export type Button = "left" | "right" | "action" | "up" | "down" | "showtime";
export const BUTTONS: readonly Button[] = ["left", "right", "action", "up", "down", "showtime"];
export type Seat = 1 | 2 | 3 | 4;
export const SEATS: readonly Seat[] = [1, 2, 3, 4];
/** Solo play is channel 0: every device feeds it. */
export type Channel = 0 | Seat;
type Letter = "l" | "r" | "a" | "u" | "d" | "s";
const LETTER: Record<Button, Letter> = { left: "l", right: "r", action: "a", up: "u", down: "d", showtime: "s" };
export type SeatAction = `p${Seat}${Letter}`;
export type MenuAction = "ok" | "confirm" | "back" | "pause" | "navUp" | "navDown" | "navLeft" | "navRight";
const MENU: readonly MenuAction[] = ["ok", "confirm", "back", "pause", "navUp", "navDown", "navLeft", "navRight"];
export type Action = Button | SeatAction | MenuAction;

export const seatAction = (seat: Seat, b: Button): SeatAction => `p${seat}${LETTER[b]}`;
const ALL: readonly Action[] = [...BUTTONS, ...SEATS.flatMap((s) => BUTTONS.map((b) => seatAction(s, b))), ...MENU];

export type Keys = Record<Button, string[]>;
export type PadButtons = Record<Button, number[]>;
/** Which keys and pad buttons mean what. `left` and `right` are the two halves of a shared keyboard. */
export interface Bindings {
    solo: Keys;
    left: Keys;
    right: Keys;
    /** one layout per seat; solo play uses seat 1's */
    pads: [PadButtons, PadButtons, PadButtons, PadButtons];
}

const PAD: PadButtons = {
    left: [0, 4, 6, 14], // A, LB, LT, D-pad left
    right: [1, 5, 7, 15], // B, RB, RT, D-pad right
    action: [2, 3], // X, Y
    up: [12],
    down: [13],
    showtime: [8, 10, 11], // Select, either stick
};

export function defaultBindings(): Bindings {
    const pad = () => structuredClone(PAD);
    return {
        solo: {
            left: ["ArrowLeft", "KeyA", "KeyJ"],
            right: ["ArrowRight", "KeyD", "KeyK"],
            action: ["Space", "KeyL"],
            up: ["ArrowUp", "KeyW"],
            down: ["ArrowDown", "KeyS"],
            showtime: ["ShiftLeft", "ShiftRight"],
        },
        left: { left: ["KeyA"], right: ["KeyD"], action: ["KeyW", "Space"], up: ["KeyW"], down: ["KeyS"], showtime: ["ShiftLeft"] },
        right: { left: ["ArrowLeft"], right: ["ArrowRight"], action: ["ArrowUp", "Enter", "NumpadEnter"], up: ["ArrowUp"], down: ["ArrowDown"], showtime: ["ShiftRight"] },
        pads: [pad(), pad(), pad(), pad()],
    };
}

/** Menus: the same keys whatever has been rebound. */
const MENU_KEYS: Record<string, MenuAction[]> = {
    ArrowLeft: ["navLeft"],
    KeyA: ["navLeft"],
    ArrowRight: ["navRight"],
    KeyD: ["navRight"],
    ArrowUp: ["navUp"],
    KeyW: ["navUp"],
    ArrowDown: ["navDown"],
    KeyS: ["navDown"],
    Space: ["ok"],
    Enter: ["ok", "confirm"],
    NumpadEnter: ["ok", "confirm"],
    Escape: ["back", "pause"],
    Backspace: ["back"],
    KeyP: ["pause"],
};
const MENU_PAD: Record<number, MenuAction[]> = { 0: ["ok", "confirm"], 1: ["back"], 9: ["pause"], 12: ["navUp"], 13: ["navDown"], 14: ["navLeft"], 15: ["navRight"] };
/** Keys that belong to the menus, the window or the overlay: they cannot be bound to a game button. */
export const reservedKey = (code: string) => /^(Escape|KeyP|Backspace|Tab|Meta\w+|ContextMenu|PrintScreen|F\d+)$/.test(code);
export const reservedButton = (i: number) => i === 9 || i > 15;
/** How many can play at once. */
export const PLAYERS: readonly Seat[] = SEATS;

export type DeviceKind = "keyboard" | "gamepad" | "touch";
/** Half a keyboard, or a pad by its number. */
export type Device = "keysLeft" | "keysRight" | `pad${number}`;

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

interface Note {
    /** null: whatever this source holds */
    a: Action | null;
    down: boolean;
    source: string;
    at: number;
}

interface Mash {
    last: "left" | "right" | null;
    times: number[];
    good: number;
    bad: number;
}

const DEAD = 0.18;
const STICK = 0.6;

export class Input {
    private readonly _state = new Map<Action, ActionState>();
    private readonly _sources = new Map<Action, Set<string>>();
    /** Run-button tracking per channel: 0 = solo (any device), 1-4 = the seats. */
    private readonly _mash: Mash[] = [0, 1, 2, 3, 4].map(() => ({ last: null, times: [], good: 0, bad: 0 }));
    private readonly _padPrev = new Map<number, boolean[]>();
    private readonly _padStick = new Map<number, string>();
    private _now = 0;

    /** Analogue aim from sticks / pointer (-1..1). */
    public aimX = 0;
    public aimY = 0;
    /** Each seat's own left stick, for a party player's aim (index = seat - 1). */
    public readonly padAim = SEATS.map(() => ({ x: 0, y: 0 }));
    public pointerAim = false;

    /** The game plays itself, and well: the benchmark, and the automated playtests (?bot=1). */
    public bot = false;
    /** Seats it plays: 1 (solo / P1), or up to n with ?bot=n. */
    public botSeats = 1;
    /** Called on any press (unlocks the audio). */
    public onAnyPress: ((a: Action) => void) | null = null;
    /** A pad someone was playing on has gone. */
    public onPadLost: ((seat: Seat) => void) | null = null;
    /** Called when the player picks up a different device (prompts redraw themselves). */
    public readonly onDevice = new Set<() => void>();

    constructor() {
        for (const a of ALL) {
            this._state.set(a, { down: false, pressed: false, released: false, pressedNext: false, releasedNext: false, pressTime: 0 });
            this._sources.set(a, new Set());
        }
        this._rebuild();
        window.addEventListener("keydown", (e) => {
            if (typing(e.target)) return;
            if (this.capture) {
                e.preventDefault();
                if (!e.repeat) this.capture({ key: e.code });
                return;
            }
            const actions = this._keys.get(e.code);
            if (!actions) return;
            e.preventDefault();
            if (e.repeat) return;
            this._use("keyboard", null);
            if (this._joins(this._halfOf(e.code), actions.includes("back"))) return;
            for (const a of actions) this._note(a, true, "kb:" + e.code, e.timeStamp);
        });
        window.addEventListener("keyup", (e) => {
            for (const a of this._keys.get(e.code) ?? []) this._note(a, false, "kb:" + e.code, e.timeStamp);
        });
        window.addEventListener("blur", () => this.releaseAll());
    }

    // ------------------------------------------------------------------ in the order it happened
    /** What has been pressed and let go since the last tick, each with the moment it happened (ms). */
    private readonly _queue: Note[] = [];

    /**
     * A press or a release, to be handed to the tick it belongs to. The frame it was seen in does not
     * matter: at 30 frames a second and at 144 it lands on the same one.
     */
    private _note(a: Action | null, down: boolean, source: string, at: number): void {
        this._queue.push({ a, down, source, at });
        // (a browser only lets sound begin while it is still handling the press)
        if (down && a) this.onAnyPress?.(a);
    }

    private _deliver(e: Note): void {
        if (e.a) {
            if (e.down) this._press(e.a, e.source);
            else this._release(e.a, e.source);
            return;
        }
        // whatever this button or this pad was holding, it lets go of (it may have changed seats since)
        for (const a of ALL) for (const s of Array.from(this._sources.get(a)!)) if (s === e.source || (e.source.endsWith(":") && s.startsWith(e.source))) this._release(a, s);
    }

    /** Lets go of everything (the window lost the keyboard, or the bindings changed). */
    public releaseAll(): void {
        this._queue.length = 0;
        for (const a of ALL) {
            this._sources.get(a)!.clear();
            this._state.get(a)!.down = false;
        }
    }

    // ------------------------------------------------------------------ which device
    private _lastDevice: DeviceKind = typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches ? "touch" : "keyboard";
    private _lastPad = -1;

    /** The device used last: prompts are written for it. */
    public get lastDevice(): DeviceKind {
        return this._lastDevice;
    }

    /** The number of the pad used last (-1: none yet). */
    public get lastPad(): number {
        return this._lastPad;
    }

    private _use(kind: DeviceKind, pad: number | null): void {
        const changed = kind !== this._lastDevice || (pad !== null && pad !== this._lastPad);
        this._lastDevice = kind;
        if (pad !== null) this._lastPad = pad;
        if (changed) this._announce();
    }

    private _announce(): void {
        for (const fn of Array.from(this.onDevice)) fn();
    }

    /** What the browser calls a pad ("Xbox Wireless Controller ..."): decides whose glyphs to print. */
    public padId(index: number): string {
        return (navigator.getGamepads ? navigator.getGamepads()[index]?.id : "") ?? "";
    }

    // ------------------------------------------------------------------ seats
    private readonly _seats = new Map<Device, Seat>();

    /** How many have been asked what they are playing on, this session (0: nobody has). */
    public joined = 0;

    /** Who is sitting where. The keyboard's halves start as players 1 and 2; pads sit down as they press. */
    public resetSeats(): void {
        this._seats.clear();
        this._seats.set("keysLeft", 1);
        this._seats.set("keysRight", 2);
        this._rebuild();
        this._announce();
    }

    /** Seats exactly these devices, in order: the first is player 1. */
    public seat(devices: readonly Device[]): void {
        this.joined = devices.length;
        this._seats.clear();
        devices.forEach((d, i) => this._seats.set(d, (i + 1) as Seat));
        this._rebuild();
        this._announce();
    }

    public seatOf(d: Device): Seat | null {
        return this._seats.get(d) ?? null;
    }

    /** The device a seat plays on: a pad if it has one, or its half of the keyboard. */
    public deviceOf(seat: Seat): Device | null {
        let keys: Device | null = null;
        for (const [d, s] of this._seats) {
            if (s !== seat) continue;
            if (d.startsWith("pad")) return d;
            keys = d;
        }
        return keys;
    }

    /** A pad pressed something: it sits in the first seat without a pad. */
    private _sit(index: number): Seat | null {
        const d: Device = `pad${index}`;
        const seat = this._seats.get(d);
        if (seat) return seat;
        if (this.joining) return null;
        const taken = new Set(Array.from(this._seats).filter(([k]) => k.startsWith("pad")).map(([, s]) => s));
        const free = SEATS.find((s) => !taken.has(s));
        if (!free) return null;
        this._seats.set(d, free);
        this._announce();
        return free;
    }

    /**
     * The join screen is up: it hands out the seats itself. It hears of every press by a device
     * first, and answers whether that press was somebody sitting down (or getting up) and is spent.
     */
    public set onJoinPress(fn: ((d: Device, back: boolean) => boolean) | null) {
        this._onJoin = fn;
        this._rebuild();
    }

    private _onJoin: ((d: Device, back: boolean) => boolean) | null = null;

    public get joining(): boolean {
        return !!this._onJoin;
    }

    private _joins(d: Device | null, back: boolean): boolean {
        return !!d && !!this._onJoin?.(d, back);
    }

    /** Which half of the keyboard a key is on, for two people sharing it. */
    private _halfOf(code: string): Device | null {
        const has = (set: Keys) => BUTTONS.some((b) => set[b].includes(code));
        return has(this._bindings.left) ? "keysLeft" : has(this._bindings.right) ? "keysRight" : null;
    }

    /** The settings page is waiting for a key or a pad button: it gets the next one, and nothing else does. */
    public capture: ((got: { key: string } | { pad: number; button: number }) => void) | null = null;

    // ------------------------------------------------------------------ bindings
    private _bindings: Bindings = defaultBindings();
    private readonly _keys = new Map<string, Action[]>();

    public get bindings(): Bindings {
        return this._bindings;
    }

    public set bindings(b: Bindings) {
        this._bindings = b;
        this.releaseAll();
        this._rebuild();
        this._announce();
    }

    /** What each key does, from the bindings and the seats. */
    private _rebuild(): void {
        if (!this._seats.size && !this.joining) {
            this._seats.set("keysLeft", 1);
            this._seats.set("keysRight", 2);
        }
        this._keys.clear();
        const add = (code: string, a: Action) => {
            const list = this._keys.get(code) ?? [];
            if (!list.includes(a)) list.push(a);
            this._keys.set(code, list);
        };
        for (const b of BUTTONS) {
            for (const code of this._bindings.solo[b]) add(code, b);
            for (const half of ["left", "right"] as const) {
                const seat = this._seats.get(half === "left" ? "keysLeft" : "keysRight");
                if (seat) for (const code of this._bindings[half][b]) add(code, seatAction(seat, b));
            }
        }
        for (const [code, actions] of Object.entries(MENU_KEYS)) for (const a of actions) add(code, a);
        // whoever is not sitting down yet still has to be heard doing it
        if (this.joining) for (const set of [this._bindings.left, this._bindings.right]) for (const b of BUTTONS) for (const code of set[b]) if (!this._keys.has(code)) this._keys.set(code, []);
    }

    // ------------------------------------------------------------------ presses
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
            else if (a[0] === "p" && a.length === 3 && (a[2] === "l" || a[2] === "r")) this._registerMash(Number(a[1]), a[2] === "l" ? "left" : "right");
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
        this._use("touch", null);
        this._note(a, down, id, performance.now());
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
        if (this.bot && ch <= this.botSeats) return { good: 2, bad: 0 };
        const m = this._mash[ch];
        const r = { good: m.good, bad: m.bad };
        m.good = 0;
        m.bad = 0;
        return r;
    }

    /** Alternating presses per second over the last `window` seconds. */
    public mashRate(window = 0.6, ch = 0): number {
        if (this.bot && ch <= this.botSeats) return 12.5;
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

    /** Has anyone at all pressed their action button (or confirm)? For "press to carry on". */
    public get anyAction(): boolean {
        return this.pressed("action") || this.pressed("confirm") || SEATS.some((s) => this.pressed(seatAction(s, "action")));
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
     * Call once per tick BEFORE game logic: `time` is the game's clock, `wall` the moment this tick
     * stands for (ms, as events are stamped). Presses made up to then become the "pressed" flags,
     * which stay valid until the next poll - so async event scripts resuming after the tick still
     * see them. Later ones wait for theirs.
     */
    public poll(time: number, wall = Infinity): void {
        this._now = time;
        let n = 0;
        for (; n < this._queue.length && this._queue[n].at <= wall; n++) {
            this._deliver(this._queue[n]);
        }
        this._queue.splice(0, n);
        for (const st of this._state.values()) {
            st.pressed = st.pressedNext;
            st.released = st.releasedNext;
            st.pressedNext = false;
            st.releasedNext = false;
        }
        for (const ch of [0, ...SEATS] as const) {
            const l = this._latch[ch];
            l.off = false;
            if (!this.pressed(ch ? seatAction(ch, "action") : "action")) continue;
            l.on = !l.on;
            l.off = !l.on;
        }
    }

    // ------------------------------------------------------------------ holding, or tapping instead
    /** Every "hold … let go" is played as two taps: one to begin, one to let go. */
    public tapHolds = false;
    private readonly _latch = [0, 1, 2, 3, 4].map(() => ({ on: false, off: false }));

    /** Is this channel's action button being held (or, with taps, has it been struck and not struck again)? */
    public held(ch: Channel): boolean {
        return this.tapHolds ? this._latch[ch].on : this.down(ch ? seatAction(ch, "action") : "action");
    }

    /** Was it let go this frame? */
    public letGo(ch: Channel): boolean {
        return this.tapHolds ? this._latch[ch].off : this.released(ch ? seatAction(ch, "action") : "action");
    }

    /** Sets where a hold stands: true when the press that has just landed began one. */
    public latch(ch: Channel, on: boolean): void {
        this._latch[ch].on = on;
        this._latch[ch].off = false;
    }

    /** When the pads were last asked, and when the one being read last changed (ms). */
    private _asked = 0;
    private _padAt = 0;

    /** Asks the pads. Once a frame: a browser has nothing newer to say in between. */
    public pollPads(): void {
        const asked = this._asked;
        this._asked = performance.now();
        const pads = navigator.getGamepads ? navigator.getGamepads() : [];
        let ax = 0;
        let ay = 0;
        for (const own of this.padAim) own.x = own.y = 0;
        for (const gp of pads) {
            if (!gp) continue;
            // the driver says when it saw the button move; one that does not say is taken at its word now
            this._padAt = Math.min(this._asked, Math.max(asked, gp.timestamp || 0));
            let prev = this._padPrev.get(gp.index);
            if (!prev) this._padPrev.set(gp.index, (prev = []));
            for (let i = 0; i < gp.buttons.length; i++) {
                const now = !!gp.buttons[i]?.pressed;
                if (now === !!prev[i]) continue;
                prev[i] = now;
                this._padButton(gp.index, i, now);
            }
            this._padSticks(gp);
            const x = gp.axes[0] ?? 0;
            const y = gp.axes[1] ?? 0;
            if (Math.abs(x) > DEAD) ax = x;
            if (Math.abs(y) > DEAD) ay = y;
            const own = this.padAim[(this._seats.get(`pad${gp.index}`) ?? 0) - 1];
            if (own) {
                own.x = Math.abs(x) > DEAD ? x : 0;
                own.y = Math.abs(y) > DEAD ? y : 0;
            }
        }
        for (const index of Array.from(this._padPrev.keys())) if (!pads[index]) this._padGone(index);
        if (!this.pointerAim) {
            this.aimX = ax;
            this.aimY = ay;
        }
    }

    private _padButton(index: number, i: number, now: boolean): void {
        const source = `gp${index}:${i}`;
        if (!now) return this._note(null, false, source, this._padAt);
        if (this.capture) return this.capture({ pad: index, button: i });
        // sit down first: the prompts are printed for whoever is in the seat
        const seat = this._sit(index);
        this._use("gamepad", index);
        if (this._joins(`pad${index}`, i === 1)) return;
        const layout = this._bindings.pads[(seat ?? 1) - 1];
        for (const b of BUTTONS) {
            if (!layout[b].includes(i)) continue;
            this._note(b, true, source, this._padAt);
            if (seat) this._note(seatAction(seat, b), true, source, this._padAt);
        }
        for (const a of MENU_PAD[i] ?? []) this._note(a, true, source, this._padAt);
    }

    /** The left stick works the menus, and counts as up and down in play. Its aim is analogue (padAim). */
    private _padSticks(gp: Gamepad): void {
        const x = gp.axes[0] ?? 0;
        const y = gp.axes[1] ?? 0;
        const was = this._padStick.get(gp.index) ?? "";
        // one direction at a time, with a little give before it lets go
        const hold = was ? STICK - 0.15 : STICK;
        const now = Math.max(Math.abs(x), Math.abs(y)) < hold ? "" : Math.abs(x) > Math.abs(y) ? (x < 0 ? "Left" : "Right") : y < 0 ? "Up" : "Down";
        if (now === was) return;
        this._padStick.set(gp.index, now);
        const source = `gp${gp.index}:stick`;
        if (was) this._note(null, false, source, this._padAt);
        if (!now || this.capture) return;
        this._use("gamepad", gp.index);
        this._note(`nav${now}` as MenuAction, true, source, this._padAt);
        if (now === "Up" || now === "Down") {
            const b: Button = now === "Up" ? "up" : "down";
            const seat = this._sit(gp.index);
            this._note(b, true, source, this._padAt);
            if (seat) this._note(seatAction(seat, b), true, source, this._padAt);
        }
    }

    /** Unplugged, or its battery went: let go of its buttons, keep nothing of it but the empty seat. */
    private _padGone(index: number): void {
        this._padPrev.delete(index);
        this._padStick.delete(index);
        this._note(null, false, `gp${index}:`, 0);
        const d: Device = `pad${index}`;
        const seat = this._seats.get(d);
        // a pad nobody has touched is nobody's loss
        if (!seat) return;
        this._seats.delete(d);
        this.onPadLost?.(seat);
    }
}

/** Is the player typing into this element? Then the keys are theirs. (Sliders are not typing.) */
function typing(t: EventTarget | null): boolean {
    const el = t as HTMLElement | null;
    if (el?.tagName === "TEXTAREA") return true;
    return el?.tagName === "TEXTAREA" || (el?.tagName === "INPUT" && !["range", "checkbox", "button"].includes((el as HTMLInputElement).type));
}

/** The controls of one competitor: solo (channel 0) uses every key, party players use their own set. */
export class Controls {
    constructor(
        private readonly _input: Input,
        public readonly channel: Channel
    ) {}

    /** The input action behind one of this player's buttons. */
    public action(base: Button): Action {
        return this.channel === 0 ? base : seatAction(this.channel, base);
    }

    public get bot(): boolean {
        return this._input.bot && this.channel <= this._input.botSeats;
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

    /** The action button as a hold. With taps instead of holds, one press begins it and the next lets go. */
    public get held(): boolean {
        return this._input.held(this.channel);
    }

    /** The hold ended this frame. */
    public get letGo(): boolean {
        return this._input.letGo(this.channel);
    }

    /** A fresh start: whatever was tapped before, nothing is being held. */
    public loosen(): void {
        this._input.latch(this.channel, false);
    }

    /** The press that has just landed is also the start of a hold. */
    public grip(): void {
        this._input.latch(this.channel, true);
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

}
