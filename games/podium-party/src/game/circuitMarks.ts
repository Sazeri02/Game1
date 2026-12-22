import type { EventId } from "./types";

/** What a day can do to an event. */
export type Way = "wet" | "fast" | "slow" | "fine" | "kind" | "oneGo" | "hush" | "roar";

/**
 * Measured, not guessed: tools/reach.mjs plays every event under every rule of the daily circuit.
 * `best` is the middle result of the test bot with perfect hands on a dry day, `most` the best it has
 * ever done with every gamble taken (--query "greed=3&skim=1&sheet=risky&twist=1"). The rest are what it
 * makes with a person's hands (--slop 45), middle result of fifteen, against the same on a dry day, and
 * brought half-way back to one: fifteen goes are not many. What is not there made no difference to see.
 * Measure again when an event's physics or scoring change, and when there is a new one.
 */
export const REACH: Record<EventId, { best: number; most: number } & Partial<Record<Way, number>>> = {
    sprint: { best: 9.43, most: 9.2, fine: 1.01, kind: 0.99 },
    hurdles: { best: 11.71, most: 11.08, wet: 1.03, fast: 1.02, hush: 1.03 },
    longJump: { best: 9.58, most: 10.2, fine: 0.98, kind: 1.03, oneGo: 0.93 },
    javelin: { best: 100, most: 104, fine: 0.98, kind: 1.01, oneGo: 0.97 },
    hammer: { best: 88.1, most: 97, fine: 0.9, kind: 1.12, oneGo: 0.9 },
    poleVault: { best: 6.1, most: 6.6, oneGo: 0.93 },
    trampoline: { best: 80.8, most: 85 },
    clays: { best: 79, most: 95, wet: 0.97, fast: 0.96, slow: 0.95 },
    weightlifting: { best: 225, most: 235, fast: 0.97, hush: 0.97, oneGo: 0.93 },
    highJump: { best: 2.42, most: 2.5, oneGo: 0.95 },
    swim: { best: 19.64, most: 19.4, fine: 1.015, fast: 1.01 },
    dive: { best: 285, most: 320, oneGo: 0.34 },
    archery: { best: 60, most: 60 },
    relay: { best: 36.58, most: 36.4, fine: 1.015, kind: 0.99 },
};

/**
 * Bronze, Silver and Gold on an ordinary dry day. Set by what the bot makes with a person's hands: Gold is
 * there for somebody practised (a spread of 20 ms) and about half the time for an ordinary good evening
 * (45 ms), Silver about half the time for a first one (90 ms), and Bronze for turning up and trying.
 */
export const AIMS: Record<EventId, readonly [number, number, number]> = {
    sprint: [14, 11.5, 10],
    hurdles: [19.5, 16, 13.2],
    longJump: [5.5, 7.1, 8.3],
    javelin: [50, 75, 90],
    hammer: [30, 46, 66],
    poleVault: [4.9, 5.4, 5.8],
    trampoline: [18, 34, 60],
    clays: [30, 46, 62],
    weightlifting: [100, 150, 185],
    highJump: [2.1, 2.24, 2.36],
    swim: [28, 22.5, 20.9],
    dive: [75, 120, 195],
    archery: [34, 47, 55],
    relay: [45, 40.5, 37.9],
};
