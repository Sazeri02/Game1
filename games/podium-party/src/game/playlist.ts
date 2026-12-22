import { EVENT_ORDER, type EventId, type StageId } from "./types";

/** Everybody at once and over in a minute: what a party night opens with, closes with, and gets its breath back in. */
export const TOGETHER: readonly EventId[] = ["sprint", "hurdles", "swim", "trampoline", "clays", "relay"];

/**
 * How long a stage lasts for two, three and four players who watch every replay, in seconds.
 * Measured, not guessed: `node tools/partycheck.mjs --patient --players 2,3,4`.
 */
export const LENGTH: Readonly<Record<StageId, readonly [number, number, number]>> = {
    sprint: [41, 41, 41],
    longJump: [192, 147, 204],
    hurdles: [43, 43, 45],
    javelin: [200, 150, 189],
    trampoline: [87, 88, 88],
    highJump: [198, 164, 195],
    swim: [48, 47, 48],
    hammer: [198, 136, 169],
    poleVault: [229, 179, 218],
    dive: [187, 191, 211],
    clays: [73, 72, 74],
    weightlifting: [198, 181, 216],
    archery: [111, 150, 196],
    relay: [64, 62, 62],
    // (three rounds; the demo has the first)
    halfTime: __PP_DEMO__ ? [42, 42, 42] : [120, 120, 120],
};
/** Around every stage: the card, the wipe, the board, and somebody asking who won that. */
const AROUND = 32;
/** The ceremony, the highlights and the last board. */
const CLOSING = 80;

/** The running order: everybody, two that take turns, the show, and out on a race with the points doubled. */
const SHAPE: readonly ("race" | "turns" | "show")[] = __PP_DEMO__ ? ["race", "turns", "show", "turns"] : ["race", "turns", "turns", "show", "turns", "race", "turns", "race"];

/** Minutes for a running order, near enough to plan an evening round. */
export function minutes(stages: readonly StageId[], players: number): number {
    const who = Math.max(0, Math.min(2, players - 2));
    return (stages.reduce((n, id) => n + LENGTH[id][who] + AROUND, 0) + CLOSING) / 60;
}

/**
 * Draws a night: seven events and the Half-time Show, never the same thing twice, and what was on last
 * time only when the rest have run out. The relay needs a word of explaining, so it never opens.
 */
export function drawNight(random: () => number, last: readonly StageId[] = []): StageId[] {
    const deck = (ids: readonly EventId[]) =>
        ids
            .map((id) => ({ id, at: random() + (last.includes(id) ? 1 : 0) }))
            .sort((a, b) => a.at - b.at)
            .map((c) => c.id);
    const races = deck(TOGETHER);
    const turns = deck(EVENT_ORDER.filter((id) => !TOGETHER.includes(id)));
    const next = (from: EventId[], ok: (id: EventId) => boolean = () => true) => from.splice(from.findIndex(ok), 1)[0];
    return SHAPE.map((kind, i) => (kind === "show" ? "halfTime" : kind === "turns" ? next(turns) : next(races, (id) => i > 0 || id !== "relay")));
}
