/**
 * The baton exchange, as sums: when to set off, how fast the next runner gets away, how the two of them
 * come together, and what the hands made of it. No engine and no DOM, so it can be tested and played by
 * a script (tests/exchange.test.ts).
 *
 * Two presses. The first is a judgement: the next runner goes as the one coming in reaches the tape on the
 * track. Go early and the baton changes hands at full speed, but only if there is box left to do it in; go late
 * and they have to wait for you. The second is a beat that belongs to both of them: "stick", and then the hand.
 */

/** Every 100 m there is a box 30 m long to hand over in, and it runs on this far past the line. */
export const BOX_LENGTH = 30;
export const BOX_AFTER = 10;
/** Where the next runner waits (m before the line), a stride inside the box. */
export const WAIT = 19;
/** How the next runner gets away from standing: top speed on the way (m/s), and how long that takes (s). */
export const AWAY = { v: 10.5, tau: 1.15 } as const;
/** The two of them are this far apart when the baton goes across (m). */
export const REACH = 1;

/**
 * Setting off, by how far away the one coming in still is (m). Between `from` and `to` is the tape.
 * Any sooner than `wild` and nobody was looking; by `bump` they are in the back of you.
 */
export const GO = { show: 24, wild: 16.8, from: 14.1, to: 12.2, slow: 7, bump: 1.7 } as const;

export type GoGrade = "wild" | "early" | "perfect" | "late" | "asleep";

/** The bright band, widened about its middle by whatever is helping. */
export function goBand(window = 1): { from: number; to: number } {
    const mid = (GO.from + GO.to) / 2;
    const half = ((GO.from - GO.to) / 2) * window;
    return { from: Math.min(GO.wild - 0.3, mid + half), to: Math.max(GO.slow + 0.3, mid - half) };
}

export function goGrade(gap: number, window = 1): GoGrade {
    const { from, to } = goBand(window);
    if (gap > GO.wild) return "wild";
    if (gap > from) return "early";
    if (gap >= to) return "perfect";
    return gap >= GO.slow ? "late" : "asleep";
}

/**
 * How fast the next runner may go and still be caught before the box runs out: they look back, and ease.
 * `gap` between them now, `room` left in the box (m), `chase` the speed of the one coming in.
 */
export function easeTo(gap: number, room: number, chase: number): number {
    if (room <= 0) return 0;
    return (chase * room) / (Math.max(0, gap - REACH) + room);
}

/** One step of getting away. */
export function away(v: number, dt: number, limit = Infinity): number {
    const to = Math.min(AWAY.v, limit);
    return v + (to - v) * (1 - Math.exp(-dt / (to < v ? 0.35 : AWAY.tau)));
}

/** From the shout of "stick" to the hands meeting (s): two beats and a hand. */
export const STICK = 0.9;

/** Near enough to shout: what is left of the gap will take about a STICK to close. */
export function inReach(gap: number, closing: number): boolean {
    return gap - REACH <= Math.max(0.35, closing * STICK * 0.72);
}

/** The gap `t` seconds after the shout, brought in on rails so that the hands always meet on the beat. */
export function closeUp(gap: number, closing: number, t: number): number {
    const u = Math.min(1, Math.max(0, t / STICK));
    const g = gap - REACH;
    // no quicker to start with than leaves it to arrive gently
    const m0 = -Math.min(closing * STICK, g * 3);
    const u2 = u * u;
    const u3 = u2 * u;
    return REACH + (2 * u3 - 3 * u2 + 1) * g + (u3 - 2 * u2 + u) * m0;
}

/** Half-widths of the windows round the moment the hands meet (s). */
export const SWAP = { perfect: 0.07, good: 0.15, juggle: 0.27, last: 0.32 } as const;

export type SwapGrade = "perfect" | "good" | "juggle" | "drop";

/**
 * What two hands made of it. Each is out by so many seconds (one of them, if one person has both); a hand that
 * never came is Infinity. Both have to be right, and `apart` is what they will argue about.
 */
export function swapGrade(errs: readonly number[], window = 1): { grade: SwapGrade; worst: number; apart: number } {
    const worst = Math.max(...errs.map(Math.abs));
    const apart = errs.length > 1 ? Math.max(...errs) - Math.min(...errs) : worst;
    const w = Math.max(1, window);
    const grade = worst <= SWAP.perfect * w ? "perfect" : worst <= SWAP.good * w ? "good" : worst <= SWAP.juggle * w ? "juggle" : "drop";
    return { grade, worst, apart: isFinite(apart) ? apart : Infinity };
}

/** What the legs carry on with after it: momentum, 0..1. */
export const CARRY: Record<SwapGrade, number> = { perfect: 0.96, good: 0.84, juggle: 0.5, drop: 0.35 };
