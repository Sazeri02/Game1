import type { Difficulty, EventId } from "./types";

// Written by tools/medalline.mjs from measured goes at every event. How much is taken off the rivals'
// strength at each setting: [off everybody, and off everyone but the two who are best at it]. Less than
// nothing makes them stronger.
export const MEDAL_LINE: Record<EventId, Record<Difficulty, readonly [number, number]>> = {
    sprint: { easy: [-0.12, 0.35], normal: [-0.2, 0.3], hard: [-0.03, 0], legend: [0, 0] },
    longJump: { easy: [0.08, 0.9], normal: [-0.2, 0.8], hard: [-0.1, 0], legend: [-0.11, 0] },
    hurdles: { easy: [0.52, 1.1], normal: [-0.2, 1.1], hard: [-0.23, 0], legend: [-0.39, 0] },
    javelin: { easy: [0.08, 0.25], normal: [-0.16, 0.25], hard: [-0.11, 0], legend: [-0.15, 0] },
    highJump: { easy: [0.2, 0.25], normal: [0.12, 0.25], hard: [0.2, 0], legend: [0.19, 0] },
    swim: { easy: [0, 0.25], normal: [-0.2, 0.25], hard: [-0.14, 0], legend: [-0.18, 0] },
    hammer: { easy: [1.24, 0.8], normal: [0.64, 0.8], hard: [0.45, 0], legend: [0.15, 0] },
    trampoline: { easy: [0.28, 0.8], normal: [0, 0.8], hard: [0.04, 0], legend: [-0.08, 0] },
    clays: { easy: [0.2, 0.05], normal: [0, 0.05], hard: [0.04, 0], legend: [0.02, 0] },
    poleVault: { easy: [-0.2, 0.9], normal: [-0.36, 0.8], hard: [-0.36, 0], legend: [-0.45, 0] },
    dive: { easy: [0.32, 0.1], normal: [0.08, 0.1], hard: [-0.18, 0], legend: [-0.52, 0] },
    weightlifting: { easy: [0.24, 0.1], normal: [0.16, 0.1], hard: [0.15, 0], legend: [0.08, 0] },
    archery: { easy: [0.44, 0.5], normal: [0.24, 0.5], hard: [0.29, 0], legend: [0.24, 0] },
    relay: { easy: [0, 0.35], normal: [-0.08, 0.3], hard: [0.17, 0], legend: [0.31, 0] },
};
