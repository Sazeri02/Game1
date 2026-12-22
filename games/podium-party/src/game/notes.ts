import type { EventId, EventOutcome } from "./types";

/**
 * Coach's notes: three goals per event. Each earns a star once, forever. Stars unlock things to wear
 * and, further on, the Legend rivals (unlocks.ts). The notes are written as a coach would say them -
 * they also teach the event's deeper mechanics (the board, the rhythm, the crowd).
 */
export interface Note {
    id: string;
    text: string;
    check: (o: EventOutcome) => boolean;
}

const mark = (o: EventOutcome) => (o.playerRow && isFinite(o.playerRow.value) ? o.playerRow.value : NaN);
const rank = (o: EventOutcome) => (o.playerRow && isFinite(o.playerRow.value) ? o.playerRow.rank : 99);
const stat = (o: EventOutcome, k: string) => o.stats[k] ?? 0;

export const NOTES: Record<EventId, [Note, Note, Note]> = {
    sprint: [
        { id: "medal", text: "Finish on the podium", check: (o) => rank(o) <= 3 },
        { id: "react", text: "React in under 0.150 s", check: (o) => o.stats.reaction !== undefined && o.stats.reaction < 0.15 },
        { id: "show", text: "Play to the crowd and still win", check: (o) => rank(o) === 1 && stat(o, "showboat") > 0.6 },
    ],
    hurdles: [
        { id: "time", text: "Run under 13.60", check: (o) => mark(o) < 13.6 },
        { id: "clean", text: "Clear all ten without a touch", check: (o) => isFinite(mark(o)) && stat(o, "knocks") === 0 },
        { id: "rhythm", text: "Five perfect take-offs", check: (o) => stat(o, "perfectHurdles") >= 5 },
    ],
    longJump: [
        { id: "dist", text: "Jump 7.80 m", check: (o) => mark(o) >= 7.8 },
        { id: "board", text: "Hit a perfect board", check: (o) => stat(o, "perfectBoards") >= 1 },
        { id: "clean", text: "Three jumps, no fouls", check: (o) => isFinite(mark(o)) && stat(o, "fouls") === 0 && stat(o, "goes") !== 1 },
    ],
    javelin: [
        { id: "dist", text: "Throw past 80 m", check: (o) => mark(o) >= 80 },
        { id: "angle", text: "Release within 1.5° of the ideal", check: (o) => stat(o, "perfectReleases") >= 1 },
        { id: "gold", text: "Win gold", check: (o) => rank(o) === 1 },
    ],
    swim: [
        { id: "time", text: "Swim under 22.00", check: (o) => mark(o) < 22 },
        { id: "air", text: "Never run out of air", check: (o) => isFinite(mark(o)) && stat(o, "outOfAir") === 0 },
        { id: "streak", text: "Twelve great strokes in a row", check: (o) => stat(o, "bestStreak") >= 12 },
    ],
    hammer: [
        { id: "dist", text: "Throw past 78 m", check: (o) => mark(o) >= 78 },
        { id: "turns", text: "Four perfect turns in one throw", check: (o) => stat(o, "perfectTurns") >= 4 },
        { id: "release", text: "A perfect release", check: (o) => stat(o, "perfectReleases") >= 1 },
    ],
    poleVault: [
        { id: "height", text: "Clear 5.80 m", check: (o) => mark(o) >= 5.8 },
        { id: "air", text: "Clear a bar with 30 cm to spare", check: (o) => stat(o, "skyClears") >= 1 },
        { id: "brave", text: "Raise the bar twice and clear all three", check: (o) => stat(o, "clears") >= 3 },
    ],
    highJump: [
        { id: "height", text: "Clear 2.30 m", check: (o) => mark(o) >= 2.299 },
        { id: "clap", text: "Jump on the ninth clap", check: (o) => stat(o, "perfectJumps") >= 1 },
        { id: "quick", text: "Ask for quicker claps, and still clear the bar", check: (o) => stat(o, "quickClears") >= 1 },
    ],
    trampoline: [
        { id: "score", text: "Score 45 in one routine", check: (o) => mark(o) >= 45 },
        { id: "three", text: "Three times round, and down on your feet", check: (o) => stat(o, "triples") + stat(o, "quads") >= 1 },
        { id: "clean", text: "Go round on all ten bounces without falling over", check: (o) => stat(o, "cleanRoutine") >= 1 },
    ],
    clays: [
        { id: "score", text: "Score 55", check: (o) => mark(o) >= 55 },
        { id: "two", text: "Break both of a pair with one shot", check: (o) => stat(o, "twos") >= 1 },
        { id: "running", text: "Break fifteen running", check: (o) => stat(o, "streak") >= 15 },
    ],
    weightlifting: [
        { id: "weight", text: "Lift 170 kg", check: (o) => mark(o) >= 170 },
        { id: "pull", text: "Let go of the pull right on the line", check: (o) => stat(o, "perfectPulls") >= 1 },
        { id: "steady", text: "Three lamps, and never 10° off level", check: (o) => stat(o, "steadyLifts") >= 1 },
    ],
    dive: [
        { id: "score", text: "Score 240 over three dives", check: (o) => mark(o) >= 240 },
        { id: "rip", text: "Rip an entry: no splash at all", check: (o) => stat(o, "rips") >= 1 },
        { id: "big", text: "Land a three-and-a-half somersault", check: (o) => stat(o, "bestSomersaults") >= 3.5 },
    ],
    archery: [
        { id: "score", text: "Score 50 or more", check: (o) => mark(o) >= 50 },
        { id: "x", text: "Shoot an inner 10", check: (o) => stat(o, "innerTens") >= 1 },
        { id: "crowd", text: "Bring the crowd to SHOWTIME", check: (o) => stat(o, "showtimes") >= 1 },
    ],
    relay: [
        { id: "round", text: "Get the baton round without dropping it", check: (o) => isFinite(mark(o)) && stat(o, "drops") === 0 },
        { id: "hands", text: "Two perfect swaps in one race", check: (o) => stat(o, "perfectSwaps") >= 2 },
        { id: "time", text: "Run under 38.50", check: (o) => mark(o) < 38.5 },
    ],
};

export const TOTAL_STARS = 3 * Object.keys(NOTES).length;

/** How far ahead of the next person the winner was; nothing, if it was not the player. */
const lead = (o: EventOutcome) => {
    const me = o.playerRow;
    // (nobody beats their own team, and a rival with no mark was not beaten by anything)
    const next = o.rows.find((r) => !r.competitor.isPlayer && (r.team === undefined || r.team !== me?.team));
    return rank(o) === 1 && next && isFinite(next.value) ? Math.abs(mark(o) - next.value) + 1e-9 : 0;
};

/**
 * Babs's list, for when the coach has nothing left to say about an event: three more each, and none of
 * them an accident. They are ticked, not starred, and count on their own.
 */
export const LIST: Record<EventId, [Note, Note, Note]> = {
    sprint: [
        { id: "fast", text: "Run under 9.50", check: (o) => mark(o) < 9.5 },
        { id: "whole", text: "Clean drive, the groove and a perfect dip, all in one race", check: (o) => stat(o, "cleanDrives") >= 1 && stat(o, "grooves") >= 1 && stat(o, "perfectDips") >= 1 },
        { id: "wave", text: "Play to the crowd for a second and a half, and win", check: (o) => rank(o) === 1 && stat(o, "showboat") >= 1.5 },
    ],
    hurdles: [
        { id: "fast", text: "Run under 11.70", check: (o) => mark(o) < 11.7 },
        { id: "skims", text: "Skim six barriers in one race", check: (o) => stat(o, "skims") >= 6 },
        { id: "three", text: "Three strides between every pair of hurdles", check: (o) => stat(o, "threeStrides") >= 9 },
    ],
    longJump: [
        { id: "far", text: "Jump 9.30 m", check: (o) => mark(o) >= 9.3 },
        { id: "boards", text: "Two perfect boards in one final", check: (o) => stat(o, "perfectBoards") >= 2 },
        { id: "lead", text: "Win by half a metre", check: (o) => lead(o) >= 0.5 },
    ],
    javelin: [
        { id: "far", text: "Throw past 99 m", check: (o) => mark(o) >= 99 },
        { id: "three", text: "Three perfect releases in one final", check: (o) => stat(o, "perfectReleases") >= 3 },
        { id: "lead", text: "Win by ten metres", check: (o) => lead(o) >= 10 },
    ],
    swim: [
        { id: "fast", text: "Swim under 19.80", check: (o) => mark(o) < 19.8 },
        { id: "streak", text: "Twenty-four great strokes in a row", check: (o) => stat(o, "bestStreak") >= 24 },
        { id: "whole", text: "Perfect breakout, perfect turn, and no breath to the wall", check: (o) => stat(o, "perfectBreakouts") >= 1 && stat(o, "perfectTurns") >= 1 && stat(o, "heldToWall") >= 1 },
    ],
    hammer: [
        { id: "far", text: "Throw past 90 m", check: (o) => mark(o) >= 90 },
        { id: "greed", text: "Bank all three extra turns and still land one", check: (o) => stat(o, "greedTurns") >= 3 && isFinite(mark(o)) },
        { id: "two", text: "Two perfect releases in one final", check: (o) => stat(o, "perfectReleases") >= 2 },
    ],
    poleVault: [
        { id: "high", text: "Clear 6.20 m", check: (o) => mark(o) >= 6.199 },
        { id: "sky", text: "30 cm to spare, twice in one final", check: (o) => stat(o, "skyClears") >= 2 },
        { id: "lead", text: "Win by thirty centimetres", check: (o) => lead(o) >= 0.299 },
    ],
    highJump: [
        { id: "high", text: "Clear 2.44 m", check: (o) => mark(o) >= 2.439 },
        { id: "whole", text: "Three perfect arches and three perfect kicks", check: (o) => stat(o, "perfectArches") >= 3 && stat(o, "perfectKicks") >= 3 },
        { id: "flying", text: "Clear 2.40 m off the quickest claps", check: (o) => stat(o, "flyingClears") >= 1 },
    ],
    trampoline: [
        { id: "score", text: "Score 76 in one routine", check: (o) => mark(o) >= 76 },
        { id: "gold", text: "Eight landings in the gold in one routine", check: (o) => stat(o, "golds") >= 8 },
        { id: "four", text: "Four times round. You will need the crowd", check: (o) => stat(o, "quads") + stat(o, "quints") >= 1 },
    ],
    clays: [
        { id: "score", text: "Score 78", check: (o) => mark(o) >= 78 },
        { id: "two", text: "Break all five pairs with one shot each", check: (o) => stat(o, "twos") >= 5 },
        { id: "all", text: "Break all twenty-five, and two gold ones as well", check: (o) => stat(o, "broken") >= 25 && stat(o, "golds") >= 2 },
    ],
    weightlifting: [
        { id: "weight", text: "Lift 220 kg", check: (o) => mark(o) >= 220 },
        { id: "whole", text: "Every push dead on the shout, in one lift", check: (o) => stat(o, "cleanLifts") >= 1 },
        { id: "three", text: "Put more on each time, and lift all three", check: (o) => stat(o, "lifts") >= 3 },
    ],
    dive: [
        { id: "score", text: "Score 280 over three dives", check: (o) => mark(o) >= 280 },
        { id: "rips", text: "Rip all three entries", check: (o) => stat(o, "rips") >= 3 },
        { id: "risky", text: "Three risky dives, all of them good", check: (o) => stat(o, "riskyHit") >= 3 },
    ],
    archery: [
        { id: "score", text: "A perfect 60", check: (o) => mark(o) >= 60 },
        { id: "inner", text: "Four inner tens in one final", check: (o) => stat(o, "innerTens") >= 4 },
        { id: "lead", text: "Win by five points", check: (o) => lead(o) >= 5 },
    ],
    relay: [
        { id: "fast", text: "Run under 36.80", check: (o) => mark(o) < 36.8 },
        { id: "three", text: "Three perfect swaps", check: (o) => stat(o, "perfectSwaps") >= 3 },
        { id: "lead", text: "Win by half a second", check: (o) => lead(o) >= 0.5 },
    ],
};
export const TOTAL_TICKS = 3 * Object.keys(LIST).length;
