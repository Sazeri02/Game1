import type { Seat } from "../../core/input";
import type { RoundId, RoundLine } from "../../game/types";
import { t } from "../../text/t";

/** The sums behind the three silly rounds: no scene in here, so they can be tested on their own. */

// ------------------------------------------------------------------ Mascot Dash
/** Where the head has to be for a proper stride, and where it takes you with it (1 = flat on the grass). */
export const LEAN = { good: 0.48, great: 0.74, gone: 1 };

export type Step = "tiny" | "good" | "great" | "wrong";

/**
 * A foam head on a small pair of shoulders. It falls one way, you put a foot under it, and it falls the
 * other way: the further you let it go first, the longer the stride, until you are lying next to it.
 */
export class Wobble {
    /** Which way it is falling and how far: -1 flat on the left, 1 flat on the right. */
    public lean: number;
    public rate = 0;
    /** How fast it goes over (1/s). Goes up as the foam works loose. */
    public loose = 2.35;
    /** What the last step was worth, m/s. */
    public pace = 0;
    private _since = 0;

    constructor(side: -1 | 1 = 1) {
        this.lean = 0.12 * side;
        this.rate = 0.25 * side;
    }

    /** A foot goes down on one side: -1 left, 1 right. */
    public step(side: -1 | 1): Step {
        const far = Math.abs(this.lean);
        if (Math.sign(this.lean) !== side) {
            // (a foot on the wrong side of a head that is standing straight up does nobody any harm)
            if (far < 0.14) return "tiny";
            return "wrong";
        }
        this.rate = -side * (this.loose * far + 0.8);
        this.pace = 1.25 + 3.5 * Math.min(1, far) ** 1.15;
        this._since = 0;
        return far >= LEAN.great ? "great" : far >= LEAN.good ? "good" : "tiny";
    }

    /** Something pushes it: wind, a neighbour, a bad idea. */
    public shove(rate: number): void {
        this.rate += rate;
    }

    public update(dt: number): void {
        this.rate += this.loose * this.loose * this.lean * dt;
        this.lean += this.rate * dt;
        this._since += dt;
        if (this._since > 0.75) this.pace = Math.max(0, this.pace - 5 * dt);
    }

    public get gone(): boolean {
        return Math.abs(this.lean) >= LEAN.gone;
    }

    /** Back on the shoulders after a fall. */
    public right(side: -1 | 1): void {
        this.lean = 0.12 * side;
        this.rate = 0.3 * side;
        this.pace = 0;
        this._since = 0;
    }
}

// ------------------------------------------------------------------ Sack Race
/** Seconds either side of the landing. */
export const HOP = { great: 0.05, early: 0.12, late: 0.15, tangle: 0.26, top: 6 };

export type HopCall = "great" | "good" | "early" | "tangle" | "none";

/**
 * Both feet in a sack. Push off as you land and the next hop is bigger, and so longer in the air, so the
 * beat is never where you left it. Push off too soon and you are pushing on nothing.
 */
export class Hopper {
    /** How well it is going, 0 to HOP.top. */
    public spring = 0;
    /** Seconds since the last take-off. */
    public t = 0;
    /** This hop: seconds in the air, metres along, metres up. */
    public air = 0.44;
    public length = 0.9;
    public height = 0.16;
    private _call: HopCall = "none";

    /** Along the hop, 0 at the take-off and 1 as it lands (it waits on the ground for a moment after). */
    public get along(): number {
        return Math.min(1, this.t / this.air);
    }

    /** Seconds until it lands (after it: seconds since, as a minus). */
    public get due(): number {
        return this.air - this.t;
    }

    /**
     * The push-off is pressed. Only the first of a hop counts, or it would be a mashing game. `lag` is how
     * late the picture is (s), and `wide` how much kinder than usual the timing is.
     */
    public press(lag = 0, wide = 1): HopCall {
        if (this._call !== "none" || this.t < 0.08) return "none";
        const early = (this.due + lag) / wide;
        this._call = early > HOP.tangle ? "tangle" : early > HOP.early ? "early" : Math.abs(early) <= HOP.great ? "great" : "good";
        return this._call;
    }

    /** Runs the hop on. Returns what the next one is going to be like, on the tick it takes off. */
    public update(dt: number, lag = 0, wide = 1): HopCall | null {
        this.t += dt;
        const pressed = this._call !== "none";
        // pressed in the air: it goes when it lands. Pressed on the ground: at once. Not at all: when it gives up
        if (this.t < this.air || (!pressed && this.t < this.air + HOP.late * wide + lag)) return null;
        const call = this._call;
        this.spring = call === "great" ? Math.min(HOP.top, this.spring + 1.4) : call === "good" ? Math.min(HOP.top, this.spring + 1) : call === "early" ? Math.max(0, this.spring - 2) : 0;
        this.air = 0.44 + 0.055 * this.spring;
        this.length = call === "none" ? 0.7 : (0.95 + 0.33 * this.spring) * (call === "great" ? 1.07 : 1);
        this.height = 0.15 + 0.115 * this.spring;
        this.t = 0;
        this._call = "none";
        return call;
    }

    /** Out of the air and flat on the face: start again from nothing. */
    public floor(): void {
        this.spring = 0;
        this.t = 0;
        this.air = 0.44;
        this.length = 0.9;
        this.height = 0.16;
        this._call = "none";
    }
}

// ------------------------------------------------------------------ Tug of War
export interface Call {
    /** Seconds after the off. */
    at: number;
    /** Everyone pulls, or everyone had better not. */
    kind: "heave" | "wait";
}

/** How long a tug runs before the last heave, which counts double and always puts somebody in. */
export const TUG = { seconds: 19, slow: 1.3, quick: 0.8, great: 0.06, good: 0.15, swim: 1.6 };

/** The caller's list: slow at first, then quicker, with a "wait for it" where it will do the most damage. */
export function tugCalls(random: () => number): Call[] {
    const calls: Call[] = [];
    let at = 1.3;
    let waits = 0;
    while (at < TUG.seconds) {
        const n = calls.length;
        const settled = n > 2 && calls[n - 1].kind === "heave" && calls[n - 2].kind === "heave";
        // one is certain, and there are never two in a row
        const kind = settled && (random() < 0.3 || (!waits && n >= 7)) ? "wait" : "heave";
        if (kind === "wait") waits++;
        calls.push({ at, kind });
        const k = Math.min(1, at / TUG.seconds);
        at += TUG.slow + (TUG.quick - TUG.slow) * k;
    }
    calls.push({ at: at + 0.5, kind: "heave" });
    return calls;
}

/** What a pull was worth: how far off the call it came (s), and how much kinder than usual the timing is. */
export const pull = (off: number, wide = 1): number => (Math.abs(off) <= TUG.great * wide ? 1 : Math.abs(off) <= TUG.good * wide ? 0.7 : 0.25);

/** A side's heave: how well they pulled on average, and more if they all went at once. */
export function heave(pulls: readonly number[]): number {
    if (!pulls.length) return 0;
    const mean = pulls.reduce((a, b) => a + b, 0) / pulls.length;
    return mean + (pulls.length > 1 && pulls.every((p) => p >= 0.7) ? 0.25 : 0);
}

/** Who pulls with whom. Nobody has the same partner two shows running, and two against one is made up with a rival. */
export function tugSides(seats: readonly Seat[], show = 0): [Seat[], Seat[]] {
    if (seats.length === 2) return [[seats[0]], [seats[1]]];
    if (seats.length === 3) {
        const alone = seats[show % 3];
        return [[alone], seats.filter((s) => s !== alone)];
    }
    const partner = seats[1 + (show % 3)];
    return [[seats[0], partner], seats.filter((s) => s !== seats[0] && s !== partner)];
}

// ------------------------------------------------------------------ what it is worth
const ORDINAL = ["", "1st", "2nd", "3rd", "4th"];

/** A race: a point for every friend you beat, and one more for beating everybody. `order` is seats, first home first (null: a rival). */
export function raceLines(order: readonly (Seat | null)[]): RoundLine[] {
    const seats = order.filter((s): s is Seat => s !== null);
    return seats.map((seat, i) => {
        const place = order.indexOf(seat) + 1;
        return { seat, said: ORDINAL[place] ?? t("{n}th", { n: place }), points: seats.length - 1 - i + (place === 1 ? 1 : 0) };
    });
}

/** The tug: two points each for the side that stays dry. */
export const tugLines = (dry: readonly Seat[], wet: readonly Seat[]): RoundLine[] => [...dry.map((seat) => ({ seat, said: t("Dry"), points: 2 })), ...wet.map((seat) => ({ seat, said: t("Soaked"), points: 0 }))].sort((a, b) => a.seat - b.seat);

export const ROUND_ORDER: readonly RoundId[] = ["mascotDash", "tugOfWar", "sackRace"];
