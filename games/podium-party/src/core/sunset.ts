/**
 * "Sunset Circuit" — 32 bars in D Dorian. The first A section is a trumpet call
 * over a tumbao. The guitar answers in the second eight, the brass harmonise the
 * middle eight, and the whole band reprises the opening with a stop-time tag.
 * Steps and lengths are sixteenths. Pitches are intervals above D4, or E4 for
 * the closing ceremony reprise. The fourth number is the written lower voice.
 */
export const SUNSET_BPM = 112;
export type SunsetNote = [step: number, interval: number, length: number, harmony?: number];
export type SunsetChord = [root: number, quality: "m9" | "9" | "maj7" | "m7" | "7" | "sus"];

const hook: SunsetNote[][] = [
    [[0, 0, 2, -5], [3, 7, 1.6, 3], [5, 10, 1.5, 7], [7, 12, 4, 7], [12, 10, 1.5, 5], [14, 7, 1.5, 3]],
    [[0, 9, 5, 5], [6, 7, 1.6], [8, 3, 2.6, 0], [12, 0, 1.5], [14, 2, 1.5]],
    [[0, 5, 3, 2], [4, 9, 1.5], [6, 10, 4, 5], [11, 9, 1.5], [14, 5, 1.5, 2]],
    [[0, 4, 4, -1], [6, 7, 2, 4], [9, 11, 5, 7]],
    [[0, 0, 2, -5], [3, 7, 1.6, 3], [5, 10, 1.5, 7], [7, 12, 3, 7], [11, 15, 1.6, 10], [13, 14, 2, 10]],
    [[0, 12, 4, 9], [6, 9, 1.4], [8, 5, 4, 0], [14, 3, 1.5]],
    [[0, 7, 4, 3], [6, 5, 2], [9, 3, 4, -2]],
    [[0, 2, 2, -3], [3, 5, 2, 0], [6, 7, 5, 2], [14, 4, 1.5]],
];

const pier: SunsetNote[][] = [
    [[2, 3, 3], [6, 7, 2], [9, 10, 1.5], [11, 12, 3.5]],
    [[0, 9, 2.5], [5, 7, 1.5], [7, 5, 2], [10, 3, 3]],
    [[2, 0, 2], [5, 2, 1.5], [7, 5, 2], [10, 9, 3]],
    [[2, 7, 1.5], [4, 5, 1.5], [7, 2, 5]],
    [[0, 3, 2.5], [5, 7, 2], [8, 10, 2], [11, 12, 2], [14, 15, 1.5]],
    [[0, 14, 4], [6, 12, 2], [10, 9, 1.5], [12, 5, 3]],
    [[0, 3, 4], [6, 7, 2], [9, 10, 3], [13, 12, 1.6]],
    [[2, 11, 2, 7], [5, 7, 2, 4], [8, 4, 2.5, -1]],
];

const parade: SunsetNote[][] = [
    [[0, 15, 6, 10], [7, 14, 2, 10], [10, 10, 4, 7]],
    [[0, 12, 5, 9], [6, 9, 2, 5], [10, 5, 4, 0]],
    [[0, 14, 5, 9], [6, 12, 2, 5], [10, 9, 4, 5]],
    [[0, 11, 4, 7], [6, 14, 3, 11], [10, 16, 4, 11]],
    [[0, 15, 2, 10], [3, 14, 2, 10], [6, 12, 6, 7]],
    [[0, 10, 2, 7], [3, 8, 2, 3], [6, 7, 4, 3], [11, 3, 3, 0]],
    [[0, 5, 3, 2], [4, 9, 3, 5], [8, 12, 4, 9]],
    [[0, 11, 4, 7], [6, 7, 3, 4], [10, 4, 2, -1], [13, -1, 2, -5]],
];

const head: SunsetChord[] = [[0, "m9"], [5, "9"], [-2, "maj7"], [7, "7"], [0, "m9"], [5, "9"], [3, "maj7"], [7, "sus"]];
export const SUNSET_CHORDS: SunsetChord[] = [
    ...head,
    [0, "m9"], [5, "9"], [-2, "maj7"], [7, "m7"], [0, "m9"], [5, "9"], [3, "maj7"], [7, "7"],
    [3, "maj7"], [5, "9"], [2, "m7"], [7, "7"], [0, "m9"], [-4, "maj7"], [2, "m7"], [7, "7"],
    ...head.slice(0, 7), [7, "7"],
];
export const SUNSET_MELODY: SunsetNote[][] = [
    ...hook, ...pier, ...parade, ...hook.slice(0, 7),
    [[0, 4, 2, -1], [3, 7, 2, 4], [6, 11, 3.5, 7]],
];

// Bass intervals are relative to each chord root. A null interval walks into
// the following root from below. The bridge sits on longer, grounded notes.
type BassLine = [step: number, interval: number | null, length: number][];
export const SUNSET_BASS: BassLine[] = [
    [[0, 0, 2.6], [3, 12, 1.5], [6, 7, 2.6], [10, 0, 1.5], [12, 12, 1.5], [15, null, 0.7]],
    [[0, 0, 4.6], [6, 7, 1.5], [8, 12, 1.5], [11, 7, 1.5], [14, null, 1.5]],
    [[0, 0, 5.6], [7, 7, 1.2], [10, 12, 2.6], [14, null, 1.5]],
    [[0, 0, 4.7], [6, 7, 2.5], [10, 12, 1.5], [12, 7, 1.5], [14, null, 1.5]],
];
