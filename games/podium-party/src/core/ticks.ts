import { Vector3 } from "../engine/babylon";

/**
 * The game runs in ticks of this length whatever the screen does: a slow machine draws fewer of them,
 * a fast screen draws moments in between. The same presses at the same moments give the same result.
 */
export const TICK = 1 / 120;

/** Screens keep time a little unevenly: a frame this close to a whole number of ticks is one (ticks)... */
const NEARLY = 0.05;
/** ...once so many in a row have been. */
const STEADY = 8;

/** Turns the lengths of frames into ticks, and remembers what is left over. */
export class Ticker {
    /** Time that has passed and not been played yet (seconds; under a tick once a frame is done). */
    public owed = 0;
    private _whole = 0;
    private _run = 0;

    /** How many ticks to play for a frame of `dt` seconds. */
    public due(dt: number): number {
        const whole = Math.round(dt / TICK);
        const near = whole > 0 && Math.abs(dt / TICK - whole) < NEARLY;
        this._run = near && whole === this._whole ? this._run + 1 : 0;
        this._whole = whole;
        // a screen that keeps step gets the same number every time, or the picture would shiver as a
        // hair more or less tips it over; what is left over is then only delay, and drains away
        const even = this._run >= STEADY;
        if (even) this.owed *= 0.96;
        this.owed += even ? whole * TICK : dt;
        const n = Math.floor(this.owed / TICK + 1e-4);
        this.owed = Math.max(0, this.owed - n * TICK);
        return n;
    }
}

/**
 * Lets everything a tick has set going run on before the next one: event scripts carry on in promises,
 * and those only move when nobody else is busy. Each turn frees one link of a chain; the longest in the
 * game is under ten.
 */
export async function settle(): Promise<void> {
    for (let i = 0; i < 24; i++) await null;
}

interface Placed {
    readonly position: Vector3;
}

interface Track {
    node: Placed;
    from: Vector3;
    at: Vector3;
    /** further than this in one tick was a cut, not a movement (metres) */
    cut: number;
}

/**
 * Carries whatever moves fast on by the part of a tick that has not been played yet, for as long as it
 * takes to draw it, and puts it back. Without it a 144 Hz screen shows some ticks once and some twice.
 */
export class Glide {
    private readonly _tracks: Track[] = [];
    private _n = 0;
    private _led = false;

    /** Start the list again: this is where everything stands before the tick. */
    public begin(): void {
        this._n = 0;
    }

    public mark(node: Placed, cut: number): void {
        const t = this._tracks[this._n];
        if (t?.node === node) {
            t.from.copyFrom(node.position);
            t.cut = cut;
        } else this._tracks[this._n] = { node, from: node.position.clone(), at: node.position.clone(), cut };
        this._n++;
    }

    public end(): void {
        this._tracks.length = this._n;
    }

    /** `share` of a tick has passed since the last one. */
    public lead(share: number): void {
        if (share < 0.02) return;
        this._led = true;
        for (const t of this._tracks) {
            const p = t.node.position;
            t.at.copyFrom(p);
            const dx = p.x - t.from.x;
            const dy = p.y - t.from.y;
            const dz = p.z - t.from.z;
            if (dx * dx + dy * dy + dz * dz > t.cut * t.cut) continue;
            p.set(p.x + dx * share, p.y + dy * share, p.z + dz * share);
        }
    }

    public back(): void {
        if (!this._led) return;
        this._led = false;
        for (const t of this._tracks) t.node.position.copyFrom(t.at);
    }
}
