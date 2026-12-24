/**
 * Keeps the game moving on machines that can't draw the whole picture in time: it watches how long
 * frames really take and asks for a coarser picture, a step at a time, until they are quick enough.
 * If a smaller picture never helped (a phone saving its battery, a browser held at 30 frames),
 * the resolution was not the problem and the full picture comes back.
 */

/** Share of the chosen resolution at each step. */
const SCALES = [1, 0.85, 0.7, 0.58] as const;
/** Frames slower than this on average are too slow (ms): under about 47 a second. */
const SLOW = 21.3;
/** How long to watch before deciding, and how long to look away after a change (ms). */
const WINDOW = 2200;
const SETTLE = 900;
/** Longer than this is not a frame but a hitch: a tab in the background, an event loading (ms). */
const HITCH = 250;

/**
 * Holds the picture to a chosen number of frames a second on a screen that offers more. The next frame
 * is due on a fixed timetable rather than so long after the last, or a 60 frame cap on a 144 Hz screen
 * would wait for every third refresh and come out at 48.
 */
export class Cap {
    private _due = 0;

    /** Whether to draw at `now` (ms). `fps` 0 is no cap. */
    public open(now: number, fps: number): boolean {
        if (fps <= 0) {
            this._due = now;
            return true;
        }
        const period = 1000 / fps;
        // (a refresh that is a hair early is the one that was meant)
        if (now < this._due - 1.2) return false;
        // back from a pause or a hitch: start the timetable again from here
        this._due = now - this._due > period ? now + period : this._due + period;
        return true;
    }
}

export class Pace {
    /** 0 the full picture .. 3 the coarsest. */
    public level = 0;
    private _times: number[] = [];
    private _sum = 0;
    private _rest = SETTLE;
    private _hitches = 0;
    private _first = 0;
    private _done = false;

    public get scale(): number {
        return SCALES[this.level];
    }

    /** Start over at the full picture (the player has just chosen a resolution). */
    public reset(): void {
        this.level = 0;
        this._first = 0;
        this._done = false;
        this._look();
    }

    /** One displayed frame took `ms`. True when `level` has changed. */
    public frame(ms: number, cap = 0): boolean {
        if (this._done) return false;
        // held back on purpose: only what goes beyond the cap is the machine's doing
        const slow = cap > 0 ? Math.max(SLOW, (1000 / cap) * 1.25) : SLOW;
        // (one long frame is a hitch; five in a row are just a very slow machine)
        this._hitches = ms > HITCH ? this._hitches + 1 : 0;
        if (this._hitches > 0 && this._hitches < 5) {
            this._look();
            return false;
        }
        if (this._rest > 0) {
            this._rest -= ms;
            return false;
        }
        this._times.push(ms);
        this._sum += ms;
        if (this._sum < WINDOW) return false;

        // the slowest tenth is loading, not drawing
        const t = this._times.sort((a, b) => a - b);
        const keep = Math.max(1, Math.floor(t.length * 0.9));
        let mean = 0;
        for (let i = 0; i < keep; i++) mean += t[i] / keep;
        this._look();
        if (mean <= slow) return false;

        if (this.level < SCALES.length - 1) {
            this._first ||= mean;
            this.level++;
            return true;
        }
        this._done = true;
        if (mean < this._first * 0.88) return false;
        this.level = 0;
        return true;
    }

    private _look(): void {
        this._times = [];
        this._sum = 0;
        this._rest = SETTLE;
    }
}
