/**
 * Luck that counts. Whatever decides a result (a rival's slip, a gust, the starter's patience) draws
 * from this stream and nothing else does, so the same hand dealt twice is the same event twice.
 * Everything that only decorates (blinks, dust, chatter) goes on using Math.random.
 */
let state = 1;

/** Deals a new hand. The game does it as an event begins. */
export function deal(seed: number = Math.floor(Math.random() * 0x7fffffff)): number {
    state = seed | 0;
    return seed;
}

/** The next card: 0 up to, but not including, 1. */
export function chance(): number {
    // mulberry32
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
