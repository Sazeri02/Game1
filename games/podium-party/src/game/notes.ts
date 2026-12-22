import type { EventId, EventOutcome } from "./types";

/**
 * Coach's notes: three goals per event. Each earns a star once, forever. Stars unlock kit and,
 * at the top of the track, the Legend rivals. The notes are written as a coach would say them -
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
        { id: "clean", text: "Three jumps, no fouls", check: (o) => isFinite(mark(o)) && stat(o, "fouls") === 0 },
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

/** Rewards along the star track. */
export interface Unlock {
    stars: number;
    id: "shades" | "goldSpikes" | "laurel" | "sweatbands" | "legend";
    name: string;
    what: string;
}

export const UNLOCKS: Unlock[] = [
    { stars: 3, id: "shades", name: "Shades", what: "accessory" },
    { stars: 6, id: "goldSpikes", name: "Gold spikes", what: "spikes" },
    { stars: 10, id: "sweatbands", name: "Sweatbands", what: "accessory" },
    { stars: 14, id: "laurel", name: "Laurel wreath", what: "accessory" },
    { stars: 18, id: "legend", name: "Legend rivals", what: "difficulty" },
];

export const TOTAL_STARS = 3 * Object.keys(NOTES).length;
