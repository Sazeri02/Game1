/**
 * One person on one trampoline. The bed throws them up; how high depends on pressing as it bottoms out.
 * In the air, holding the same button is a tuck, and a tuck spins; letting go stops it, near enough. So a
 * bounce is a press and a letting go, and the question every time is whether there is room for one more turn.
 */

/** Gravity on a children's programme: everything up there takes a little longer than it should (m/s²). */
export const G = 7;
/** Seconds in the bed, from feet touching it to feet leaving it. The bottom is half way. */
export const IN_BED = 0.38;
/** Airtimes, in seconds: the first one, the most the bed will give, and what is left after falling over. */
export const AIR = { first: 1.08, most: 2.45, fall: 1.0 } as const;
/** What a press is worth, in seconds of air next time, and how near the bottom it has to be. */
export const PRESS = { perfect: 0.045, good: 0.1, gain: { perfect: 0.2, good: 0.11, late: -0.02, miss: -0.14 } } as const;
/** Turning, in radians a second: folded up, and stretched out but still going round. */
export const SPIN = { tuck: 9.5, open: 1.2, rate: 11 } as const;
/** How far off upright they land (degrees), and what that is called. */
export const LANDING = { perfect: 14, good: 34, wobble: 62 } as const;
/** Every time round, the feet have less to aim at: how wide those are after so many turns. */
export const zone = (turns: number): number => Math.max(0.55, 1.18 - 0.16 * (Math.max(1, turns) - 1));
/** What a number of somersaults is worth. */
export const WORTH = [0, 1, 2.4, 4.2, 6.4, 9] as const;
/** The bed runs `half` either way from the cross; the red box in the middle of it is `box`; past `edge` is the springs. */
export const BED = { half: 1.7, box: 0.85, edge: 1.4 } as const;
/** How hard they can steer in the air (m/s²). */
const STEER = 1.9;
/** Bounces that count. */
export const COUNT = 10;
const TURN = Math.PI * 2;
const DEG = 180 / Math.PI;

export type PressGrade = keyof typeof PRESS.gain;
export type LandGrade = "perfect" | "good" | "wobble" | "fall";
/** How they came down, when it was not on their feet; or where, when it was not on the bed. */
export type Fall = "dryer" | "pogo" | "springs" | "nextDoor";

export interface Landing {
    /** which bounce it was (1 to COUNT) */
    n: number;
    turns: number;
    grade: LandGrade;
    /** degrees past upright (+ over, − short) */
    off: number;
    /** and what letting go sooner or later would have done about it, in ms (+ too late) */
    ms: number;
    air: number;
    worth: number;
    /** inside the red box */
    boxed: boolean;
    fall: Fall | null;
}

/** What they are doing with the button and the arrows this tick. */
export interface Hands {
    /** the button went down this tick (a tap that lets go, where taps do for holds, is not one) */
    press: boolean;
    held: boolean;
    /** −1, 0 or 1 along the bed */
    steer: number;
    /** seconds ago that it was all meant (the television's own delay) */
    lag?: number;
}

export type Happening =
    | { kind: "press"; grade: PressGrade; ms: number }
    | { kind: "leave"; air: number }
    | { kind: "land"; landing: Landing };

/** How far round they go in `t` seconds from a fold of `tuck`, heading for a fold of `to`. */
function turned(tuck: number, to: number, t: number): number {
    const folded = to * t + ((tuck - to) * -Math.expm1(-SPIN.rate * t)) / SPIN.rate;
    return SPIN.open * t + (SPIN.tuck - SPIN.open) * folded;
}

export class Bouncer {
    public phase: "bed" | "air" | "down" | "done" = "air";
    /** Seconds into it. */
    public t = 0;
    /** How long this one is in the air. */
    public air: number = AIR.first;
    /** Radians round since leaving the bed, and how folded up they are (0 to 1). */
    public theta = 0;
    public tuck = 0;
    /** Metres along the bed from the cross, and how fast. */
    public x = 0;
    public vx = 0;
    /** Bounces done, and points so far. */
    public n = 0;
    public score = 0;
    /** The pressing for this bounce, if there has been any. */
    public pressed: { grade: PressGrade; ms: number } | null = null;
    public readonly landings: Landing[] = [];
    /** What they are lying in a heap because of. */
    public fallen: Fall | null = null;
    private _next: number = AIR.first;
    private _spun = false;
    /** Holding on. */
    private _grip = false;
    /** Longer in the air, while the crowd is carrying them. */
    public lift = 1;

    /** Metres above the bed (below it, in it). */
    public get y(): number {
        if (this.phase === "air") return (G / 2) * this.t * (this.air - this.t);
        if (this.phase === "bed") return -this.sink * Math.sin((Math.PI * Math.min(this.t, IN_BED)) / IN_BED);
        return 0;
    }

    /** How deep this landing pushes the bed (m). */
    public get sink(): number {
        return 0.24 + 0.22 * this.air;
    }

    /** The top of this bounce (m above the bed). */
    public get top(): number {
        return (G * this.air * this.air) / 8;
    }

    /** Seconds until the bed is at its lowest (or since). In the air, until it will be. */
    public get toBottom(): number {
        return this.phase === "air" ? this.air - this.t + IN_BED / 2 : IN_BED / 2 - this.t;
    }

    /** Where round they would be on landing, if they let go now (radians). */
    public ifOpened(delay = 0): number {
        const left = Math.max(0, this.air - this.t);
        if (!this._spun && !delay) return 0;
        const d = Math.min(delay, left);
        const tuck = 1 + (this.tuck - 1) * Math.exp(-SPIN.rate * d);
        return this.theta + (d ? turned(this.tuck, 1, d) : 0) + turned(d ? tuck : this.tuck, 0, left - d);
    }

    /** Has this bounce any spin on it at all? */
    public get spinning(): boolean {
        return this._spun;
    }

    /** The last bounce is worth double. */
    public get last(): boolean {
        return this.n === COUNT - 1;
    }

    /** `window` widens everything that is a matter of timing. */
    public step(dt: number, hands: Hands, window = 1): Happening[] {
        const out: Happening[] = [];
        this.t += dt;
        switch (this.phase) {
            case "air":
                this._fly(dt, hands, window, out);
                break;
            case "bed":
                if (hands.press && !this.pressed) this._press(this.t - (hands.lag ?? 0) - IN_BED / 2, window, out);
                if (this.t >= IN_BED) this._leave(this.t - IN_BED, out);
                break;
            case "down":
                // (the bed goes on throwing them about; the event says when they are up again)
                break;
        }
        return out;
    }

    private _press(off: number, window: number, out: Happening[]): void {
        const e = Math.abs(off);
        const grade: PressGrade = e <= PRESS.perfect * window ? "perfect" : e <= PRESS.good * window ? "good" : "late";
        this.pressed = { grade, ms: Math.round(off * 1000) };
        out.push({ kind: "press", ...this.pressed });
    }

    private _leave(over: number, out: Happening[]): void {
        if (this.n >= COUNT) {
            this.phase = "done";
            return;
        }
        const gain = PRESS.gain[this.pressed?.grade ?? "miss"];
        this.air = Math.min(AIR.most, Math.max(0.9, this._next + gain)) * this.lift;
        this._next = this.air / this.lift;
        this.pressed = null;
        this.phase = "air";
        this.t = over;
        this.theta = 0;
        this.tuck = 0;
        this._spun = this._grip = false;
        out.push({ kind: "leave", air: this.air });
    }

    private _fly(dt: number, hands: Hands, window: number, out: Happening[]): void {
        const over = Math.max(0, this.t - this.air);
        const h = dt - over;
        // a press on the way down is the one for the bed, if they are nearly there
        const early = this.toBottom + (hands.lag ?? 0);
        if (hands.press && this._counting && !this.pressed && early < IN_BED) this._press(-early, window, out);
        // (the run-in is only for getting off the ground; and a press for the bed does not start another turn on the way to it)
        if (!hands.held) this._grip = false;
        else if (!this._grip && this._counting && this.air - this.t > (this._spun ? 0.3 : 0.42)) this._grip = this._spun = true;
        const tucking = this._grip;
        if (this._spun) {
            const to = tucking ? 1 : 0;
            this.theta += turned(this.tuck, to, h);
            this.tuck = to + (this.tuck - to) * Math.exp(-SPIN.rate * h);
        }
        this.vx += Math.max(-1, Math.min(1, hands.steer)) * STEER * h;
        this.x += this.vx * h;
        if (over > 0 || this.t >= this.air) this._land(over, window, out);
    }

    /** The run-in is over: this bounce is one of the ten. */
    private _counting = false;

    private _land(over: number, window: number, out: Happening[]): void {
        this.t = over;
        this.phase = "bed";
        if (!this._counting) {
            this._counting = true;
            this.vx = 0;
            return;
        }
        this.n++;
        const turns = this._spun ? Math.max(0, Math.round(this.theta / TURN)) : 0;
        const rad = this._spun ? this.theta - turns * TURN : 0;
        const off = rad * DEG;
        const e = Math.abs(off) / (window * zone(turns));
        let grade: LandGrade = e <= LANDING.perfect ? "perfect" : e <= LANDING.good ? "good" : e <= LANDING.wobble ? "wobble" : "fall";
        // still folded up: they never saw it coming
        if (this._spun && this.tuck > 0.5 && grade !== "fall") grade = "wobble";
        let fall: Fall | null = grade === "fall" ? (Math.abs(off) > 125 ? "pogo" : "dryer") : null;
        const far = Math.abs(this.x);
        if (far > BED.half) fall = "nextDoor";
        else if (far > BED.edge && !fall) fall = "springs";
        if (fall) grade = "fall";
        const boxed = far <= BED.box;
        const quality = { perfect: 1, good: 0.85, wobble: 0.5, fall: 0 }[grade];
        // (nobody ever got a mark for going up and down; and of two in the gold, the straighter one is worth more)
        const straight = 0.6 + 0.8 * Math.max(0, 1 - e / LANDING.perfect);
        const form = !turns || grade === "fall" ? 0 : grade === "wobble" ? 0.2 : ((grade === "good" ? 0.45 : straight) + 0.2 * Math.max(0, 1 - far / BED.box)) * (boxed ? 1 : 0.5);
        const twice = this.n === COUNT ? 2 : 1;
        const worth = fall ? 0 : (WORTH[Math.min(turns, WORTH.length - 1)] * quality + form) * twice + this.air;
        this.score += worth;
        const landing: Landing = { n: this.n, turns, grade, off: Math.round(off), ms: Math.round((rad / (SPIN.tuck - SPIN.open)) * 1000), air: this.air, worth, boxed, fall };
        this.landings.push(landing);
        this._next = Math.max(AIR.fall, this.air / this.lift + (grade === "wobble" ? -0.3 : 0));
        // coming down crooked sends them off along the bed; everybody steers for the middle a bit without being told
        this.vx = (rad * 1.3 - this.x * 0.34) / 1.4;
        // (a press just before they touched is still the press for this bed)
        if (fall) {
            this.pressed = null;
            this.phase = "down";
            this.fallen = fall;
            this._next = AIR.fall;
        }
        out.push({ kind: "land", landing });
    }

    /** Somebody else has landed on this bed: the next one is higher than anybody meant. */
    public jolt(): void {
        this._next = Math.min(AIR.most, this._next + 0.3);
    }

    /** Back on their feet in the middle of the bed after a fall, which has cost them this many bounces as well. */
    public up(cost: number): void {
        this.n = Math.min(COUNT, this.n + cost);
        this.fallen = null;
        this.x = this.vx = 0;
        this.theta = this.tuck = 0;
        this._spun = false;
        this.pressed = null;
        this.air = AIR.fall;
        this.phase = this.n >= COUNT ? "done" : "bed";
        this.t = 0;
    }
}

/** Somebody else doing it: how steady their hands are, and how greedy they are. */
export class Brain {
    private _press: number | null = null;
    private _open = Infinity;
    private _made = -1;

    /** `slip` is one timing error (s); `dare` is the spare room they want before going round again (s, smaller is braver). */
    constructor(private readonly _slip: (what: string) => number, private readonly _dare: () => number) {}

    public hands(b: Bouncer): Hands {
        const out: Hands = { press: false, held: false, steer: 0 };
        if (this._made !== b.n * 2 + (b.phase === "air" ? 1 : 0)) {
            this._made = b.n * 2 + (b.phase === "air" ? 1 : 0);
            if (b.phase === "bed") this._press = IN_BED / 2 + this._slip("press");
            if (b.phase === "air") this._open = this._plan(b);
        }
        if (b.phase === "bed" && this._press !== null && b.t >= this._press) {
            out.press = true;
            this._press = null;
        }
        if (b.phase === "air") {
            out.held = b.t < this._open;
            const drift = b.x + b.vx * Math.max(0, b.air - b.t);
            out.steer = Math.abs(drift) > 0.12 ? -Math.sign(drift) : 0;
        }
        return out;
    }

    /** When to let go: the most turns there is room for. */
    private _plan(b: Bouncer): number {
        const dare = this._dare();
        for (let turns = 5; turns > 0; turns--) {
            const at = opening(turns, b.air);
            if (at !== null && b.air - at > dare) return at + this._slip("open");
        }
        return 0;
    }
}

/** Seconds of holding from the bed for exactly this many turns in this much air, or null if there is not room. */
export function opening(turns: number, air: number): number | null {
    // held for h, then open: turned() for the hold, and for the rest of the way down
    const far = (h: number) => {
        const tuck = 1 - Math.exp(-SPIN.rate * h);
        return turned(0, 1, h) + turned(tuck, 0, air - h);
    };
    if (far(air) < turns * TURN) return null;
    let lo = 0;
    let hi = air;
    for (let i = 0; i < 24; i++) {
        const h = (lo + hi) / 2;
        if (far(h) < turns * TURN) lo = h;
        else hi = h;
    }
    return hi;
}
