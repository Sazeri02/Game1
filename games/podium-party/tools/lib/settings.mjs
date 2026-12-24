// What a difficulty setting gives the rivals by itself (difficultyFactor in src/events/base.ts: 0, 0.5, 1
// and 1.25), in points of strength: the number beside it in each event's formula, over the one beside the
// strength. Used by tools/medalline.mjs, and by the test that keeps the four settings in order.
/** @type {Record<import("../../src/game/types").EventId, number>} */
export const BY_ITSELF = {
    sprint: 0.55 / 1.55, hurdles: 0.35 / 1.3, longJump: 0.3 / 1.3, javelin: 3 / 19, hammer: 3 / 17, swim: 0.05 / 0.3, relay: 0.55 / 2.4,
    highJump: 0.045 / 0.32, poleVault: 0.11 / 0.8, weightlifting: 4 / 125, trampoline: 0.065 / 0.17, archery: 0.012 / 0.07, dive: 0.06, clays: 0,
};
export const FACTOR = [0, 0.5, 1, 1.25];
