/**
 * The rules of a lift, with nobody watching. One bar, floor to overhead in one go.
 *
 * Grip: the hands slide out along the bar; press as they reach the marks, and keep holding: that is the pull.
 * Pull: the bar comes up past the knees and gathers speed; let go as it passes the gold, and you are under it.
 * Stand: the crowd counts you up. Press on each shout. Every one lifts you a bit, and shakes the bar a bit;
 * left and right keep it level. Three missed in a row and the knees have their own ideas. Then hold it still until all three judges have put a lamp on.
 *
 * Everything gets harder with the weight: the gold narrower, each shout worth less, and the bar less inclined
 * to stay where it is put.
 */
export const BAR = { low: 80, high: 260, step: 5, empty: 20 } as const;
/** Seconds for the hands to reach the marks, how fast they slide (m/s), and how far out is not a grip at all (s). */
export const GRIP = { at: 1.05, slide: 0.3, perfect: 0.045, good: 0.1, lost: 0.3 } as const;
/** Half-windows for letting go of the pull at an ordinary weight (s), and the moment itself. */
export const PULL = { perfect: 0.045, good: 0.1, lost: 0.25 } as const;
/** Seconds between shouts, and until the first one; how near counts; how many there are in anybody's legs. */
export const SHOUT = { every: 0.62, first: 0.85, perfect: 0.045, good: 0.095, ok: 0.17, most: 8 } as const;
/** Degrees the bar can lean before the weights go, and before a judge will put a lamp on. */
export const TILT = { lost: 25, still: 9 } as const;
/** Seconds of stillness each lamp takes. */
export const LAMP = 0.5;

export type Grade = "perfect" | "good" | "ok" | "miss";
/** `nothing`: stood up without it. `over`: went over backwards with it. `flat`: sat down under it. `plates`: tipped it. */
export type Fall = "nothing" | "over" | "flat" | "plates";
export type Phase = "ready" | "grip" | "pull" | "stand" | "hold" | "good" | "lost";

export interface Hands {
    press: boolean;
    held: boolean;
    /** −1 pushes the left end up, +1 the right (as the audience sees it). */
    steer: number;
    lag?: number;
}

export type Happening =
    | { kind: "grip"; grade: Grade; ms: number; cm: number }
    | { kind: "under"; grade: Grade; ms: number }
    | { kind: "shout"; n: number; grade: Grade; ms: number }
    | { kind: "up" }
    | { kind: "lamp"; n: number }
    | { kind: "good" }
    | { kind: "lost"; fall: Fall };

const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);

/** How heavy a weight is, to these people: 0 is comfortable, 1 is what the best in the world have done. */
export const load = (kg: number): number => (kg - 100) / 125;

/** What is left of a timing window with that much on the bar. */
export const tight = (kg: number): number => clamp(1 - 0.0036 * Math.max(0, kg - 80), 0.3, 1);

/** Seconds from the grip to the moment to let go. A heavy bar takes longer about it. */
export const ripe = (kg: number): number => 0.92 + 0.3 * clamp(load(kg), -0.2, 1.4);

/** Height of the bar during the pull (0 on the floor, 1 where it is ripe), at `t` seconds of it. */
export function risen(kg: number, t: number): number {
    const u = t / ripe(kg);
    if (u <= 0) return 0;
    // off the floor like something stuck to it, a wait at the knees, and then all at once
    if (u <= 1) return 0.34 * (1 - (1 - Math.min(1, u / 0.55)) ** 2) + 0.66 * Math.max(0, (u - 0.42) / 0.58) ** 2.1;
    // it goes on up a little by itself, and comes down again
    const d = t - ripe(kg);
    return 1 + 1.5 * d - 4.2 * d * d;
}

export class Lift {
    public phase: Phase = "ready";
    public t = 0;
    /** Where the bar has got to in the pull (see `risen`). */
    public bar = 0;
    /** 0 at the bottom of the squat, 1 stood up; below nought is further down than anybody wants to be. */
    public up = 0;
    /** Degrees the bar leans (right end down is positive), and how fast it is going that way. */
    public tilt = 0;
    public turn = 0;
    /** The most it has leant since it went up. */
    public worst = 0;
    public lamps = 0;
    public still = 0;
    /** How far off the marks each hand ended up (cm, + is too wide). */
    public grip = 0;
    public fall: Fall | null = null;
    /** How far out the letting go was (ms, + late), and how good. */
    public let: { grade: Grade; ms: number } | null = null;
    /** How the hands went on. */
    public took: { grade: Grade; ms: number } | null = null;
    public shouts: { grade: Grade; ms: number }[] = [];
    public readonly load: number;
    private _pulled = false;
    private _answered = -1;
    private _gripped: Grade = "miss";

    /** `luck` is 0..1, and only ever decides which end of the bar goes down first. */
    constructor(public readonly kg: number, private readonly _luck: () => number) {
        this.load = load(kg);
    }

    public begin(): void {
        this.phase = "grip";
        this.t = 0;
    }

    /** Seconds until the thing worth pressing for (below nought: since). */
    public get next(): number {
        if (this.phase === "grip") return GRIP.at - this.t;
        if (this.phase === "pull") return ripe(this.kg) - this.t;
        if (this.phase === "stand") {
            const n = Math.max(this._answered + 1, Math.ceil((this.t - SHOUT.first) / SHOUT.every - 0.42), 0);
            return SHOUT.first + n * SHOUT.every - this.t;
        }
        return Infinity;
    }

    /** `window` widens whatever is a matter of timing; `will` (0..1) is how much the crowd wants this. */
    public step(dt: number, hands: Hands, window = 1, will = 0): Happening[] {
        const out: Happening[] = [];
        this.t += dt;
        const lag = hands.lag ?? 0;
        switch (this.phase) {
            case "grip": {
                const off = this.t - lag - GRIP.at;
                if (hands.press && this.t > 0.3) {
                    const e = Math.abs(off) / window;
                    // (hands too close together are only harder to balance; hands that ran off the ends are no hands at all)
                    this._gripped = e <= GRIP.perfect ? "perfect" : e <= GRIP.good ? "good" : e <= GRIP.lost ? "ok" : "miss";
                    this.grip = off * GRIP.slide * 100;
                    this.phase = "pull";
                    this.t = 0;
                    this.took = { grade: this._gripped, ms: Math.round(off * 1000) };
                    out.push({ kind: "grip", ...this.took, cm: Math.round(this.grip * 10) / 10 });
                } else if (off > GRIP.lost * window) this._lose("nothing", out);
                break;
            }
            case "pull": {
                this.bar = risen(this.kg, this.t);
                const off = this.t - lag - ripe(this.kg);
                const w = window * tight(this.kg);
                if (!hands.held && !this._pulled && this.t > 0.05) {
                    this._pulled = true;
                    this.let = { grade: "miss", ms: Math.round(off * 1000) };
                    if (off < -PULL.lost * w) return this._lose("nothing", out);
                    this._under(off, w, out);
                } else if (off > PULL.lost * w) this._lose("over", out);
                break;
            }
            case "stand":
                this._stand(dt, hands, window, will, out);
                break;
            case "hold":
                this._lean(dt, hands, will);
                if (this._tipped(out)) break;
                if (Math.abs(this.tilt) < TILT.still) {
                    this.still += dt;
                    if (this.still >= LAMP) {
                        this.still = 0;
                        this.lamps++;
                        out.push({ kind: "lamp", n: this.lamps });
                        if (this.lamps === 3) {
                            this.phase = "good";
                            this.t = 0;
                            out.push({ kind: "good" });
                        }
                    }
                } else this.still = Math.max(0, this.still - dt * 0.6);
                break;
        }
        return out;
    }

    private _under(off: number, w: number, out: Happening[]): void {
        const e = Math.abs(off) / w;
        const grade: Grade = e <= PULL.perfect ? "perfect" : e <= PULL.good ? "good" : "ok";
        this.phase = "stand";
        this.t = 0;
        // caught late or low, they are further down and it is already going somewhere
        this.up = { perfect: 0.12, good: 0, ok: -0.14, miss: -0.2 }[grade];
        const side = Math.abs(this.grip) > 0.4 ? Math.sign(this.grip) : this._luck() < 0.5 ? -1 : 1;
        this.turn = side * ({ perfect: 2, good: 6, ok: 13, miss: 16 }[grade] + { perfect: 0, good: 3, ok: 9, miss: 12 }[this._gripped]) * (0.75 + 0.35 * Math.max(0, this.load));
        this.let = { grade, ms: Math.round(off * 1000) };
        out.push({ kind: "under", ...this.let });
    }

    private _stand(dt: number, hands: Hands, window: number, will: number, out: Happening[]): void {
        const at = (n: number) => SHOUT.first + n * SHOUT.every;
        const heavy = Math.max(0, this.load);
        // it is always going down, unless something is done about it
        this.up -= (0.03 + 0.1 * heavy) * dt * (1 - 0.25 * will);
        this._lean(dt, hands, will);
        if (this._tipped(out)) return;
        const answer = (n: number, grade: Grade, ms: number) => {
            this._answered = n;
            this.shouts.push({ grade, ms });
            this.up += { perfect: 1, good: 0.68, ok: 0.3, miss: -0.24 }[grade] * (0.42 - 0.235 * this.load) * (1 + 0.15 * will);
            // each heave is felt at one end or the other
            this.turn += (this._luck() < 0.5 ? -1 : 1) * { perfect: 0.5, good: 1, ok: 1.7, miss: 1.9 }[grade] * (3.5 + 8.5 * heavy) * (1 - 0.25 * will);
            out.push({ kind: "shout", n, grade, ms });
        };
        if (hands.press) {
            const now = this.t - (hands.lag ?? 0);
            const n = Math.max(0, Math.round((now - SHOUT.first) / SHOUT.every));
            const off = now - at(n);
            const e = Math.abs(off) / (window * tight(this.kg));
            // one answer to a shout: anything else is only shaking it about
            if (n > this._answered && e <= SHOUT.ok) answer(n, e <= SHOUT.perfect ? "perfect" : e <= SHOUT.good ? "good" : "ok", Math.round(off * 1000));
            else {
                this.up -= 0.05;
                this.turn += (this._luck() < 0.5 ? -1 : 1) * (3 + 5 * heavy);
            }
        }
        const due = this._answered + 1;
        if (this.t > at(due) + SHOUT.ok * window * tight(this.kg) + (hands.lag ?? 0)) answer(due, "miss", 0);
        if (this.up >= 1) {
            this.up = 1;
            this.phase = "hold";
            this.t = 0;
            out.push({ kind: "up" });
        } else if (this.up < -0.42 || this._answered >= SHOUT.most - 1 || (this.shouts.length > 2 && this.shouts.slice(-3).every((s) => s.grade === "miss"))) this._lose("flat", out);
    }

    /** A bar over the head is a broom on a finger: light ones right themselves, heavy ones do not. */
    private _lean(dt: number, hands: Hands, will: number): void {
        const k = clamp(-1.5 + 5.2 * this.load, -1.5, 5.2) * (1 - 0.2 * will);
        this.turn += (k * this.tilt - 1.3 * this.turn - 78 * clamp(hands.steer, -1, 1)) * dt;
        this.tilt += this.turn * dt;
        this.worst = Math.max(this.worst, Math.abs(this.tilt));
    }

    private _tipped(out: Happening[]): boolean {
        if (Math.abs(this.tilt) < TILT.lost) return false;
        this._lose("plates", out);
        return true;
    }

    private _lose(fall: Fall, out: Happening[]): Happening[] {
        this.phase = "lost";
        this.fall = fall;
        this.t = 0;
        out.push({ kind: "lost", fall });
        return out;
    }
}

/** Somebody at the bar: each timing is out by `slip(what)` seconds, and their eyes are `slow` seconds behind the bar. */
export class Brain {
    private _said = "";
    private _when = 0;
    private readonly _seen: [number, number][] = [];

    /** `fault`: the one thing they are going to get wrong. */
    constructor(private readonly _slip: (what: string) => number, private readonly _slow = 0.12, private readonly _fault: Fall | null = null) {}

    public hands(l: Lift): Hands {
        const out: Hands = { press: false, held: l.phase === "pull", steer: 0 };
        const key = l.phase === "stand" ? `shout${l.shouts.length}` : l.phase;
        if (key !== this._said) {
            this._said = key;
            this._when = this._slip(key);
        }
        if (l.phase === "grip" && l.next + this._when <= 0) out.press = true;
        if (l.phase === "pull" && l.next + this._when <= 0) out.held = false;
        if (l.phase === "stand" && l.next + this._when <= 0 && l.next > -0.3) {
            out.press = true;
        }
        // (they steer for where it was going a moment ago)
        this._seen.push([l.tilt, l.turn]);
        const back = Math.round(this._slow * 120);
        const [tilt, turn] = this._seen[Math.max(0, this._seen.length - 1 - back)];
        if (l.phase === "stand" || l.phase === "hold") {
            const lean = tilt + turn * (0.42 + this._slow);
            out.steer = Math.abs(lean) > 2.2 ? Math.sign(lean) : 0;
        }
        if (this._fault === "over") out.held = l.phase === "pull";
        if (this._fault === "nothing" && l.phase === "pull" && l.t > 0.4 * ripe(l.kg)) out.held = false;
        if (this._fault === "flat" && l.phase === "stand" && l.shouts.length >= (l.load > 0.6 ? 1 : 0)) out.press = false;
        if (this._fault === "plates" && l.phase !== "pull") out.steer = -Math.sign(tilt || 1);
        return out;
    }
}
