import type { Appearance, HairStyle } from "../characters/appearance";
import type { EventId, EventInfo } from "./types";

// A race that has been run, kept so that it can be raced again: when each stretch of the course went by,
// and roughly who it was. It is small enough to go on a leaderboard beside the mark it belongs to, which
// is how a friend's best gets into the next lane.

/** The events a ghost can run: a course, and one body on it. */
export const GHOSTLY: readonly EventId[] = ["sprint", "hurdles", "swim"];

/** Stretches of course per race, two to a number when it is packed. */
export const MARKS = 48;
/** The first number of a packed race: which way of writing it down this is. */
const WAY = 71;
const HAIR: readonly HairStyle[] = ["crop", "spiky", "ponytail", "bob", "afro", "buns", "mohawk", "long", "curly", "bald"];

/** The shape of whoever it was: all that is left of anybody in one ink. */
export interface Shape {
    hair: HairStyle;
    height: number;
    build: number;
}

export interface Ghost {
    event: EventId;
    /** whose race it was; nothing, if it was the player's own */
    name: string | null;
    /** when each 48th of the course had been covered, in seconds from the gun: the last is the finish */
    at: readonly number[];
    shape: Shape;
}

export const markOf = (g: Ghost) => g.at[g.at.length - 1];

/** Times a runner over the course as they go, whatever the frame rate. */
export class Tracer {
    private _at: number[] = [];
    private _d = 0;
    private _t = 0;

    constructor(private readonly _length: number) {}

    /** They have got this far, `t` seconds after the gun. */
    public pass(d: number, t: number): void {
        const step = this._length / MARKS;
        while (this._at.length < MARKS - 1 && d >= step * (this._at.length + 1)) {
            const want = step * (this._at.length + 1);
            const k = d > this._d ? (want - this._d) / (d - this._d) : 1;
            this._at.push(Math.max(0, this._t + (t - this._t) * Math.min(1, Math.max(0, k))));
        }
        this._d = d;
        this._t = t;
    }

    /** They are home, in this time. Nothing, if some of the course was never covered. */
    public finish(time: number): number[] | null {
        if (this._at.length !== MARKS - 1 || !isFinite(time)) return null;
        return [...this._at.map((t) => Math.min(t, time)), time];
    }

    /** Everybody back: it never happened. */
    public reset(): void {
        this._at = [];
        this._d = this._t = 0;
    }
}

/** How far the ghost has got, as a share of the course, `t` seconds after the gun. */
export function shareAt(at: readonly number[], t: number): number {
    if (t <= 0) return 0;
    const n = at.length;
    if (t >= at[n - 1]) return 1;
    let i = 0;
    while (at[i] <= t) i++;
    // (out of the blocks: a standing start, not a rolling one)
    if (!i) return (t / at[0]) ** 2 / n;
    return (i + (t - at[i - 1]) / Math.max(1e-6, at[i] - at[i - 1])) / n;
}

/** When the ghost had covered a share of the course. */
export function timeAt(at: readonly number[], share: number): number {
    const n = at.length;
    const x = Math.min(1, Math.max(0, share)) * n;
    const i = Math.min(n - 1, Math.floor(x));
    if (!i) return at[0] * Math.sqrt(x);
    return at[i - 1] + (at[i] - at[i - 1]) * (x - i);
}

/** The race as whole numbers, for a save or a board. */
export function packGhost(at: readonly number[], a: Pick<Appearance, "hairStyle" | "height" | "build">): number[] {
    const out = [WAY, Math.max(0, HAIR.indexOf(a.hairStyle)) + 16 * (Math.round(Math.max(0, Math.min(2, a.height)) * 100) + 256 * Math.round(Math.max(0, Math.min(1, a.build)) * 100))];
    let before = 0;
    const steps = at.map((t) => {
        const ms = Math.round(t * 1000);
        const step = Math.max(0, Math.min(0x7fff, ms - before));
        before += step;
        return step;
    });
    for (let i = 0; i < steps.length; i += 2) out.push(steps[i] + 0x8000 * (steps[i + 1] ?? 0));
    return out;
}

/**
 * Reads a race back, for the mark it is supposed to be. Anything that does not add up is nobody's race:
 * wrong length, wrong time, or a stretch of it covered faster than a body goes.
 */
export function unpackGhost(event: EventId, numbers: readonly number[], mark: number, name: string | null): Ghost | null {
    if (!GHOSTLY.includes(event) || numbers.length < 2 + MARKS / 2 || numbers[0] !== WAY) return null;
    const who = numbers[1];
    const at: number[] = [];
    let ms = 0;
    for (const n of numbers.slice(2, 2 + MARKS / 2)) {
        if (!Number.isInteger(n) || n < 0) return null;
        for (const step of [n % 0x8000, Math.floor(n / 0x8000)]) {
            // (sixteen metres a second on the track, ten in the pool: more than there is. A dip at the
            // line takes a bite out of the last of them)
            if (at.length && step < (event === "swim" ? 100 : 130) * (at.length === MARKS - 1 ? 0.45 : 1)) return null;
            at.push((ms += step) / 1000);
        }
    }
    if (Math.abs(ms / 1000 - mark) > 0.006) return null;
    at[at.length - 1] = mark;
    const height = Math.floor(who / 16) % 256;
    const build = Math.floor(who / 4096);
    return { event, name, at, shape: { hair: HAIR[who % 16] ?? "crop", height: Math.max(0.9, Math.min(1.1, height / 100)), build: Math.max(0, Math.min(1, build / 100)) } };
}

/** The race somebody would like next: the friend just ahead of them, or failing that the best there is. */
export function nextUp(all: readonly Ghost[], info: Pick<EventInfo, "better">, best: number | undefined): Ghost | null {
    const order = all.slice().sort((a, b) => markOf(a) - markOf(b));
    if (info.better === "high") order.reverse();
    if (best === undefined) return order[order.length - 1] ?? null;
    return order.filter((g) => markOf(g) < best).pop() ?? order[0] ?? null;
}
