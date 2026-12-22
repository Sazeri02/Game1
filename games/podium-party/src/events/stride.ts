/**
 * The stride: how a human runs in the track events.
 *
 * Mashing is gone. Your feet are the metronome. Every step of the athlete lands on a beat; you
 * tap the opposite key to the last one as the foot comes down. Tap on the beat and the stride is
 * clean and the athlete winds up towards top speed; scuff it, double-tap, or stop, and momentum
 * leaks. The beat quickens with speed (about 2.4 steps per second out of the blocks to 3.6 flat
 * out), so you have to keep re-finding the groove as you accelerate.
 *
 * On top of the beat sits balance: out of the blocks you hold LEAN to drive, which accelerates
 * you hard but caps your speed. Stand up in the sweet band of speed for a clean transition. Hold
 * on too long and you pitch onto your face.
 *
 * This file is pure logic (no engine, no DOM) so it can be unit-tested and bot-played.
 */
import { slip } from "../game/hands";
import { chance } from "../core/chance";

export type PlantGrade = "perfect" | "good" | "early" | "late" | "miss" | "double";

export type StrideEvent =
    | { kind: "plant"; grade: PlantGrade; err: number; foot: "left" | "right" | null; beat: number }
    | { kind: "stand"; grade: "perfect" | "good" | "early" | "late" }
    | { kind: "warn" }
    | { kind: "tumble" }
    | { kind: "groove"; on: boolean };

/** Half-widths (seconds) of the timing windows around each foot strike. */
export const WINDOW = { perfect: 0.06, good: 0.11, outer: 0.17 } as const;

/** Speed band (m/s) in which letting go of LEAN is a clean transition. */
export const STAND = { from: 6.6, to: 8.2, early: 5.2, danger: 7.6, max: 9.0 } as const;

const QUALITY: Record<PlantGrade, number> = { perfect: 1, good: 0.82, early: 0.5, late: 0.5, miss: 0, double: 0.3 };

export interface StrideInput {
    left: boolean;
    right: boolean;
    /** LEAN is held */
    lean: boolean;
}

export class StrideRunner {
    public speed = 0;
    public readonly maxSpeed: number;
    /** Steps taken so far (a foot strike every whole number). Half of it is the animation phase. */
    public steps = 0;
    /** Momentum from clean planting, 0..1 */
    public eff = 0.5;
    public streak = 0;
    public bestStreak = 0;
    public lean = 0;
    /** How close the lean is to pitching you forward, 0..1 */
    public balance = 0;
    /** > 0 while sprawled after a tumble */
    public tumbling = 0;
    public inGroove = false;
    /** Timing window scale for this seat. The ribbon uses the same multiplier as the judge. */
    public window = 1;
    /** How late the picture reaches this player (s): their taps are judged against the beat they saw. */
    public lag = 0;
    public perfects = 0;
    public goods = 0;
    public misses = 0;
    public tumbles = 0;
    public stand: "perfect" | "good" | "early" | "late" | null = null;
    /** sim time since the gun, advanced by update() */
    public time = 0;
    /**
     * Test bot only: the next foot strike is a key one (the javelin block step), so the bot plants
     * it carefully (about +-10 ms instead of its usual +-30 ms wobble).
     */
    public focus = false;
    /**
     * Test bot only: how far (s) it means to tap behind the beat (ahead, if negative), the way a
     * skilled long jumper stretches or shortens the last strides onto the board.
     */
    public botAim = 0;

    private _last: "left" | "right" | null = null;
    private _resolved = 0;
    private _sinceTap = 0;
    private _leanHeld = 0;
    private _leanPrev = false;
    private _warned = false;
    private _bot: BotPlayer | null = null;

    /**
     * Stride length scale. The hurdles run on shorter, quicker steps (about 0.7 of a flat sprint),
     * so that three strides fit between barriers at race pace: the 3-stride rhythm.
     */
    public readonly strideScale: number;

    constructor(maxSpeed = 11.6, bot = false, strideScale = 1) {
        this.maxSpeed = maxSpeed;
        this.strideScale = strideScale;
        // the first foot strike lands about 0.2 s after the gun: it is the reaction to it
        this.steps = 0.5;
        if (__PP_DEBUG__ && bot) this._bot = new BotPlayer();
    }

    /** Played by the test bot? */
    public get bot(): boolean {
        return !!this._bot;
    }

    /** The run starts on the athlete's first tap: it lands as the first, clean, foot strike. */
    public begin(): void {
        this.steps = 0.97;
    }

    /** Steps per second the feet are turning over. */
    public get cadence(): number {
        const v = this.speed;
        return Math.max(2.4, v / ((0.9 + 0.19 * v) * this.strideScale));
    }

    /** Seconds until a foot strike (negative: since). */
    public timeTo(beat: number): number {
        return (beat - this.steps) / this.cadence;
    }

    /** Seconds until the foot that is next to land comes down. */
    public timeToNextBeat(): number {
        return (this.nextBeat() - this.steps) / this.cadence;
    }

    /** The index of the next foot strike nobody has judged yet (>= 1). */
    public nextBeat(): number {
        return this._resolved + 1;
    }

    /** The beat index a tap right now would land on. */
    public nearestBeat(): number {
        return Math.max(1, Math.round(this.steps - this.lag * this.cadence));
    }

    /** Key to suggest for a beat: alternate from the last accepted tap. */
    public suggested(beat: number): "left" | "right" {
        const first: "left" | "right" = this._last === "left" ? "right" : "left";
        const other: "left" | "right" = first === "left" ? "right" : "left";
        return (beat - this.nextBeat()) % 2 === 0 ? first : other;
    }

    /**
     * A hurdle clearance resets the footfalls: you land, then find the beat again. Given the `room`
     * there is (m), the stride out of the landing is cut short, as a hurdler's is, so that the third
     * foot comes down inside it: at full speed three whole strides would not go in.
     */
    public land(room = Infinity): void {
        // An early tap may already have paid for the next strike on take-off.
        this._resolved = Math.max(this._resolved, Math.floor(this.steps));
        const stride = this.speed / this.cadence;
        this.steps = this._resolved + Math.min(0.55, Math.max(0.15, 3 - room / stride));
    }

    /** A hurdle clipped or crashed: the rhythm breaks. */
    public rattle(heavy: boolean): void {
        this.eff *= heavy ? 0.55 : 0.8;
        this.streak = 0;
        this._setGroove(false, []);
    }

    /** Reward (hurdle cleared perfectly, clean transition). */
    public boost(amount: number): void {
        this.eff = Math.min(1, this.eff + amount);
    }

    public update(dt: number, input: StrideInput, opts: { airborne?: boolean; effort?: number; leanAllowed?: boolean } = {}): StrideEvent[] {
        const out: StrideEvent[] = [];
        this.time += dt;
        const airborne = !!opts.airborne;
        const effort = opts.effort ?? 1;
        const leanAllowed = opts.leanAllowed !== false && this.tumbling <= 0;
        let { left, right } = input;
        let leanKey = input.lean && leanAllowed;
        if (this._bot && !airborne && this.tumbling <= 0) {
            const b = this._bot.step(this, dt);
            left = b.left;
            right = b.right;
            leanKey = leanAllowed && b.lean;
        }

        // ---- feet turn over
        if (!airborne && this.tumbling <= 0) this.steps += this.cadence * dt;
        this._sinceTap += dt;

        // ---- taps
        // There is no footfall to pay for in mid-air. Don't let a key held over the bar
        // spoil the rhythm or make the bot spend the next strike before it lands.
        if (!airborne && this.tumbling <= 0) {
            if (left) this._tap("left", out);
            if (right) this._tap("right", out);
        }
        // misses: a foot struck with nobody there
        if (!airborne && this.tumbling <= 0) {
            while ((this.steps - (this._resolved + 1)) / this.cadence > this._outer + this.lag) {
                this._resolved++;
                this._judge("miss", 0, null, out, false, this._resolved);
            }
        }

        // ---- lean & balance
        this.lean += ((leanKey ? 1 : 0) - this.lean) * (1 - Math.exp(-dt * (leanKey ? 9 : 12)));
        if (leanKey) this._leanHeld += dt;
        if (this._leanPrev && !leanKey && this._leanHeld > 0.25) this._stand(out);
        if (!leanKey) this._leanHeld = 0;
        this._leanPrev = leanKey;
        if (this.lean > 0.5 && this.speed > STAND.danger) {
            this.balance = Math.min(1, this.balance + dt * (this.speed - STAND.danger) * 0.9);
            if (this.balance > 0.5 && !this._warned) {
                this._warned = true;
                out.push({ kind: "warn" });
            }
            if (this.balance >= 1) {
                this.tumbling = 1.0;
                this.tumbles++;
                this.speed *= 0.4;
                this.eff = 0.2;
                this.streak = 0;
                this._setGroove(false, out);
                this._leanHeld = 0;
                this.lean = 0;
                this.balance = 0;
                this._warned = false;
                out.push({ kind: "tumble" });
            }
        } else {
            this.balance = Math.max(0, this.balance - dt * 0.9);
            if (this.balance < 0.2) this._warned = false;
        }

        // ---- speed
        if (this.tumbling > 0) {
            this.tumbling -= dt;
            this.speed *= Math.exp(-dt * 2.2);
        } else {
            const groove = Math.min(1, this.streak / 12);
            // nobody tapping: the legs wind down
            const gap = Math.max(0, this._sinceTap - 0.5);
            let target = this.maxSpeed * (0.55 + 0.45 * this.eff) * (1 + 0.025 * groove) * effort * Math.exp(-gap * 2.4);
            // leaning drives hard but you can't hold top speed that way
            if (this.lean > 0.01) target = Math.min(target, this.maxSpeed * (1 - 0.22 * this.lean));
            const drive = 1 + 1.4 * this.lean * Math.max(0, 1 - this.speed / 9.2);
            const k = (target > this.speed ? 0.8 * drive : 2.3) * (airborne ? 0.4 : 1);
            this.speed += (target - this.speed) * (1 - Math.exp(-dt * k));
        }
        return out;
    }

    /** Beyond this a tap belongs to no beat at all. It gives way for the widest assisted windows. */
    private get _outer(): number {
        return Math.max(WINDOW.outer, WINDOW.good * this.window + 0.02);
    }

    private _tap(side: "left" | "right", out: StrideEvent[]): void {
        const cad = this.cadence;
        const n = this.nearestBeat();
        const err = (this.steps - n) / cad - this.lag;
        const abs = Math.abs(err);
        if (abs > this._outer) {
            // nothing near: a stray tap
            this._judge(err < 0 ? "early" : "late", err, null, out, true, 0);
            this._sinceTap = Math.min(this._sinceTap, 0.25);
            return;
        }
        // At high cadence, the next beat's early window overlaps the previous beat's
        // late window. A tap on the next beat must still account for the skipped one.
        while (this._resolved + 1 < n) {
            this._judge("miss", 0, null, out, false, ++this._resolved);
        }
        if (n <= this._resolved || side === this._last) {
            this._resolved = Math.max(this._resolved, n);
            this._last = side;
            this._judge("double", err, side, out, true, n);
            return;
        }
        this._resolved = n;
        this._last = side;
        this._sinceTap = 0;
        const grade: PlantGrade = abs <= WINDOW.perfect * this.window ? "perfect" : abs <= WINDOW.good * this.window ? "good" : err < 0 ? "early" : "late";
        this._judge(grade, err, side, out, false, n);
    }

    private _judge(grade: PlantGrade, err: number, foot: "left" | "right" | null, out: StrideEvent[], stray: boolean, beat: number): void {
        const q = QUALITY[grade];
        if (stray) {
            // an extra tap costs a little: this is what makes mashing worse than rhythm
            this.eff = Math.max(0, this.eff - 0.07);
            if (grade !== "double") this.eff = Math.max(0, this.eff - 0.02);
            this.streak = Math.max(0, this.streak - 2);
        } else {
            this.eff += (q - this.eff) * 0.3;
            if (grade === "perfect" || grade === "good") {
                this.streak++;
                if (grade === "perfect") this.perfects++;
                else this.goods++;
                this.bestStreak = Math.max(this.bestStreak, this.streak);
            } else {
                if (grade === "miss") this.misses++;
                this.streak = 0;
            }
        }
        out.push({ kind: "plant", grade, err, foot, beat: stray ? 0 : beat });
        this._setGroove(this.streak >= 8, out);
    }

    private _setGroove(on: boolean, out: StrideEvent[]): void {
        if (on !== this.inGroove) {
            this.inGroove = on;
            out.push({ kind: "groove", on });
        }
    }

    private _stand(out: StrideEvent[]): void {
        const v = this.speed;
        const grade = v >= STAND.from && v <= STAND.to ? "perfect" : v < STAND.early ? "early" : v < STAND.from ? "good" : v <= STAND.max ? "good" : "late";
        this.stand = grade;
        if (grade === "perfect") this.eff = Math.min(1, this.eff + 0.15);
        else if (grade === "good") this.eff = Math.min(1, this.eff + 0.05);
        out.push({ kind: "stand", grade });
    }
}

/**
 * The test bot (?bot=1): an expert who taps on the beat with a little human wobble, leans out
 * of the blocks and stands up in the sweet band. Used by the automated playtests.
 */
class BotPlayer {
    private _forBeat = 0;
    private _offset = 0;
    private _side: "left" | "right" = "left";
    private _stood = false;

    public step(r: StrideRunner, dt: number): { left: boolean; right: boolean; lean: boolean } {
        let left = false;
        let right = false;
        const next = r.nextBeat();
        // each beat's wobble is chosen once (about +-30 ms, sometimes a bit worse; a key step,
        // like the javelin block, about +-10 ms)
        if (this._forBeat !== next) {
            this._forBeat = next;
            this._offset = (chance() + chance() + chance() - 1.5) * (r.focus ? 0.015 : 0.045) + slip(r.focus ? 0.7 : 1);
        }
        // the tap is judged after this frame's turnover: press on the first frame that reaches the
        // chosen moment, as a key press lands on the next frame (deciding on the steps before the
        // turnover put every bot tap a whole frame later than a person's)
        if (r.steps + r.cadence * dt >= next + (this._offset + r.botAim) * r.cadence) {
            if (this._side === "left") left = true;
            else right = true;
            this._side = this._side === "left" ? "right" : "left";
            this._forBeat = -1;
        }
        if (!this._stood && (r.speed >= 7.3 || r.time > 4)) this._stood = true;
        return { left, right, lean: !this._stood };
    }
}
