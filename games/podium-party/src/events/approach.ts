import { chance } from "../core/chance";
import { slip } from "../game/hands";
import { WINDOW, type PlantGrade, type StrideEvent } from "./stride";

/**
 * The high jumper's run: nine strides that get quicker, the first five straight at the bar and the last
 * four round a bend. Nothing speeds up because you do. The crowd claps the rhythm in, faster and faster,
 * and you put your feet down on the claps; the ninth foot is the one you jump from.
 *
 * Feet on the claps put spring in the jump. Missed ones take it out, and let the run sag a little. Before
 * setting off you may ask the crowd for a quicker clap: more spring for whoever can keep up with it.
 *
 * Pure logic, like the stride: no engine, no page.
 */

/** Seconds from each footfall to the next, at the crowd's ordinary clap. */
export const RHYTHM = [0.45, 0.43, 0.41, 0.385, 0.36, 0.33, 0.3, 0.275, 0.25] as const;
/** Metres each of those strides covers. */
export const STRIDES = [1.15, 1.45, 1.65, 1.8, 1.9, 1.95, 1.95, 2.0, 1.8] as const;
/** The footfall that is the jump. */
export const JUMP = RHYTHM.length;
/** How much quicker each request makes the clap, and what it is worth in the jump (m). */
export const CLAPS = { most: 2, quicker: 0.12, worth: 0.035 } as const;

const AT: number[] = [0];
const FAR: number[] = [0];
for (let i = 0; i < JUMP; i++) {
    AT.push(AT[i] + RHYTHM[i]);
    FAR.push(FAR[i] + STRIDES[i]);
}
/** Metres from the first footfall to the last. */
export const RUN = FAR[JUMP];

const QUALITY: Record<PlantGrade, number> = { perfect: 1, good: 0.8, early: 0.45, late: 0.45, miss: 0, double: 0.25 };

/** Metres run after `clock` seconds of ordinary clapping: a smooth line through the footfalls. */
export function metresAt(clock: number): number {
    if (clock <= 0) return 0;
    // past the jump: the legs carry on at the speed they had
    if (clock >= AT[JUMP]) return RUN + (clock - AT[JUMP]) * (STRIDES[JUMP - 1] / RHYTHM[JUMP - 1]);
    let i = 0;
    while (clock >= AT[i + 1]) i++;
    const pace = (n: number) => (n <= 0 ? 1.6 : n >= JUMP ? STRIDES[JUMP - 1] / RHYTHM[JUMP - 1] : (STRIDES[n - 1] / RHYTHM[n - 1] + STRIDES[n] / RHYTHM[n]) / 2);
    const h = RHYTHM[i];
    const u = (clock - AT[i]) / h;
    const u2 = u * u;
    const u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * FAR[i] + (u3 - 2 * u2 + u) * h * pace(i) + (-2 * u3 + 3 * u2) * FAR[i + 1] + (u3 - u2) * h * pace(i + 1);
}

export class Approach {
    /** Requests for a quicker clap, 0..CLAPS.most. */
    public claps = 0;
    /** Feet on the claps, 0..1: what the run is worth. */
    public form = 0.6;
    public streak = 0;
    public bestStreak = 0;
    public perfects = 0;
    public window = 1;
    /** How late the picture reaches this player (s). */
    public lag = 0;
    public readonly balance = 0;
    public readonly lean = 0;

    private _clock = 0;
    private _rate = 1;
    private _resolved = 0;
    private _last: "left" | "right" | null = null;
    private _for = 0;
    private _offset = 0;

    constructor(public readonly bot = false) {}

    /** The first foot goes down on the first tap. */
    public begin(side: "left" | "right" = "left"): void {
        this._last = side;
    }

    public get inGroove(): boolean {
        return this.streak >= 5;
    }

    /** Footfalls so far, and the fraction of the way to the next. */
    public get steps(): number {
        if (this._clock >= AT[JUMP]) return JUMP + (this._clock - AT[JUMP]) / RHYTHM[JUMP - 1];
        let i = 0;
        while (this._clock >= AT[i + 1]) i++;
        return i + (this._clock - AT[i]) / RHYTHM[i];
    }

    /** Seconds until a footfall (negative: since). */
    public timeTo(beat: number): number {
        const at = beat <= JUMP ? AT[beat] : AT[JUMP] + (beat - JUMP) * RHYTHM[JUMP - 1];
        return (at - this._clock) / this._rate;
    }

    public get cadence(): number {
        return this._rate / RHYTHM[Math.min(JUMP - 1, Math.floor(this.steps))];
    }

    public get metres(): number {
        return metresAt(this._clock);
    }

    /** m/s, from the ground covered in the next instant. */
    public get speed(): number {
        return ((metresAt(this._clock + 0.01) - metresAt(this._clock)) / 0.01) * this._rate;
    }

    public nextBeat(): number {
        return this._resolved + 1;
    }

    /** The last footfall there is to show. */
    public readonly lastBeat = JUMP;

    public suggested(beat: number): "left" | "right" | "action" {
        if (beat === JUMP) return "action";
        const first = this._last === "left" ? "right" : "left";
        return (beat - this.nextBeat()) % 2 === 0 ? first : first === "left" ? "right" : "left";
    }

    /** How a jump pressed now sits against the ninth clap (s; early is negative). */
    public jumpError(): number {
        return -this.timeTo(JUMP) - this.lag;
    }

    public update(dt: number, input: { left: boolean; right: boolean }): StrideEvent[] {
        const out: StrideEvent[] = [];
        // a run that has lost its feet sags, and the claps with it
        const want = (1 + CLAPS.quicker * this.claps) * (0.88 + 0.12 * Math.min(1, this.form / 0.6));
        this._rate += (want - this._rate) * (1 - Math.exp(-dt * 6));
        if (this._clock === 0) this._rate = 1 + CLAPS.quicker * this.claps;
        this._clock += dt * this._rate;
        let { left, right } = input;
        if (__PP_DEBUG__ && this.bot) ({ left, right } = this._play(dt));
        if (left) this._tap("left", out);
        if (right) this._tap("right", out);
        while (this._resolved + 1 < JUMP && -this.timeTo(this._resolved + 1) > this._outer + this.lag) {
            this._resolved++;
            this._judge("miss", 0, null, out, this._resolved);
        }
        return out;
    }

    /** The quicker the claps, the less room between them for a tap that belongs to neither. */
    private get _outer(): number {
        return Math.min(Math.max(WINDOW.outer, WINDOW.good * this.window + 0.02), 0.5 / this.cadence + 0.02);
    }

    private _tap(side: "left" | "right", out: StrideEvent[]): void {
        // the clap this tap is nearest to; the ninth belongs to the jump
        let n = Math.max(1, this._resolved);
        while (n + 1 < JUMP && Math.abs(this.timeTo(n + 1) + this.lag) < Math.abs(this.timeTo(n) + this.lag)) n++;
        const err = -this.timeTo(n) - this.lag;
        if (Math.abs(err) > this._outer) {
            this.form = Math.max(0, this.form - 0.08);
            this.streak = 0;
            out.push({ kind: "plant", grade: err < 0 ? "early" : "late", err, foot: null, beat: 0 });
            return;
        }
        while (this._resolved + 1 < n) {
            this._resolved++;
            this._judge("miss", 0, null, out, this._resolved);
        }
        if (n <= this._resolved || side === this._last) {
            this._resolved = Math.max(this._resolved, n);
            this._last = side;
            this._judge("double", err, side, out, n);
            return;
        }
        this._resolved = n;
        this._last = side;
        const e = Math.abs(err);
        this._judge(e <= WINDOW.perfect * this.window ? "perfect" : e <= WINDOW.good * this.window ? "good" : err < 0 ? "early" : "late", err, side, out, n);
    }

    private _judge(grade: PlantGrade, err: number, foot: "left" | "right" | null, out: StrideEvent[], beat: number): void {
        const was = this.inGroove;
        this.form += (QUALITY[grade] - this.form) * 0.28;
        if (grade === "perfect" || grade === "good") {
            this.streak++;
            this.bestStreak = Math.max(this.bestStreak, this.streak);
            if (grade === "perfect") this.perfects++;
        } else this.streak = 0;
        out.push({ kind: "plant", grade, err, foot, beat });
        if (this.inGroove !== was) out.push({ kind: "groove", on: this.inGroove });
    }

    /** Test bot: on the claps, with the wobble of a good pair of feet. */
    private _play(dt: number): { left: boolean; right: boolean } {
        const next = this.nextBeat();
        if (next >= JUMP) return { left: false, right: false };
        if (this._for !== next) {
            this._for = next;
            this._offset = (chance() + chance() + chance() - 1.5) * 0.045 + slip();
        }
        if (-this.timeTo(next) + dt < this._offset) return { left: false, right: false };
        this._for = -1;
        const side = this._last === "left" ? "right" : "left";
        return { left: side === "left", right: side === "right" };
    }
}
