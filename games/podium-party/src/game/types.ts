import type { BlooperId } from "./bloopers";
import type { Appearance } from "../characters/appearance";
import type { Nation } from "./nations";
import type { Rival } from "./rivals";
import type { Seat } from "../core/input";
import { PALETTE } from "../engine/look";
import { t, tr } from "../text/t";

export type EventId = "sprint" | "hurdles" | "longJump" | "javelin" | "hammer" | "poleVault" | "swim" | "dive" | "archery" | "relay" | "highJump" | "trampoline" | "weightlifting" | "clays";
/** Whatever can take the stadium over: a sport, or the silly bit in the middle. */
export type StageId = EventId | "halfTime";
/** The three rounds of the Half-time Show, in the order they are run. */
export type RoundId = "mascotDash" | "tugOfWar" | "sackRace";
export type Difficulty = "easy" | "normal" | "hard" | "legend";
/** From the kindest to the hardest. */
export const DIFFICULTIES: readonly Difficulty[] = ["easy", "normal", "hard", "legend"];

export interface Competitor {
    id: string;
    name: string;
    nation: Nation;
    appearance: Appearance;
    isPlayer: boolean;
    /** AI strength 0..1 */
    skill: number;
    /** Party mode: which human player (1 to 4) controls this athlete. */
    playerIndex?: Seat;
    /** Named rival from the cast (AI only). */
    rival?: Rival;
    /** The opponent to finish ahead of in this Rival Tour series. */
    tourOpponent?: boolean;
    /** The chosen score target, carried through the intro and live broadcast. */
    circuitGoal?: string;
}

export interface ResultRow {
    competitor: Competitor;
    /** time (s), distance (m) or points; NaN = no mark */
    value: number;
    display: string;
    note?: string;
    rank: number;
    /** what was helping, if anything was ("wider timing") */
    assist?: string;
    /** Rows of the same team share a place, and the next team takes the next one. */
    team?: number;
    /** Who ran it with them, for the podium (nobody with a row of their own). */
    mates?: Competitor[];
}

export interface EventOutcome {
    eventId: EventId;
    rows: ResultRow[];
    playerRow?: ResultRow;
    newRecord: boolean;
    personalBest: boolean;
    /** Player-1 performance stats (reaction, perfect take-offs, peak hype...) for coach's notes. */
    stats: Record<string, number>;
    /** How many of the others' attempts each seat called correctly from the sofa, by seat number. */
    calls?: readonly number[];
    /** What `calls` were for, if it was not the sofa's eye ("the quickest leg") */
    callsFor?: string;
    /** The ways it went wrong that nobody here had seen before. */
    bloopers?: readonly BlooperId[];
    /** Player 1's race, stretch by stretch, for the next lane another day (game/ghosts.ts) */
    trace?: readonly number[];
    /** The ghost that ran in this one: whose it was, and its time. */
    ghost?: { name: string | null; mark: number };
}

/** How one round of the Half-time Show went for somebody on the sofa. */
export interface RoundLine {
    seat: Seat;
    /** "1st", "Dry", "In the pool" */
    said: string;
    points: number;
}

/** The Half-time Show has no medals, records or bests: only what it does to tonight's score. */
export interface ShowOutcome {
    rounds: { id: RoundId; name: string; lines: RoundLine[] }[];
}

export interface EventInfo {
    id: EventId;
    name: string;
    short: string;
    venue: "stadium" | "pool";
    tagline: string;
    /** The one thing to know, for somebody who has never played it. */
    idea: string;
    controls: { keys: string[]; text: string }[];
    better: "low" | "high";
    unit: "time" | "distance" | "points" | "weight";
    /** Decimals shown for points (diving totals keep their hundredths). */
    decimals?: number;
    /** The mark to beat until someone in the game beats it. */
    record: number;
    /** What that mark is: a real-world best, one we made up, or as many points as there are. */
    seed: "world" | "house" | "perfect";
    color: string;
}

export function formatValue(info: EventInfo, v: number): string {
    if (!isFinite(v)) return info.unit === "points" ? "0" : t(info.unit === "time" ? "DNF" : "NM");
    if (info.unit === "time") return v.toFixed(2);
    if (info.unit === "distance") return t("{n} m", { n: v.toFixed(2) });
    if (info.unit === "weight") return t("{n} kg", { n: Math.round(v) });
    return info.decimals ? v.toFixed(info.decimals) : `${Math.round(v)}`;
}

export function isBetter(info: EventInfo, a: number, b: number): boolean {
    if (!isFinite(a)) return false;
    if (!isFinite(b)) return true;
    return info.better === "low" ? a < b : a > b;
}

/** Best first; athletes with no mark last; equal marks (and equal tie-breaks) share a place. */
export function rankRows(info: EventInfo, rows: { competitor: Competitor; value: number; note?: string; /** splits equal values (lower is better) */ tie?: number; team?: number; mates?: Competitor[] }[]): ResultRow[] {
    const sorted = rows.slice().sort((a, b) => {
        if (!isFinite(a.value) && !isFinite(b.value)) return 0;
        if (!isFinite(a.value)) return 1;
        if (!isFinite(b.value)) return -1;
        return (info.better === "low" ? a.value - b.value : b.value - a.value) || (a.tie ?? 0) - (b.tie ?? 0);
    });
    const out: ResultRow[] = sorted.map((r, i) => ({ competitor: r.competitor, value: r.value, display: formatValue(info, r.value), note: r.note, rank: i + 1, team: r.team, mates: r.mates }));
    for (let i = 1; i < out.length; i++) {
        const level = out[i].value === out[i - 1].value && (sorted[i].tie ?? 0) === (sorted[i - 1].tie ?? 0);
        if (level && isFinite(out[i].value)) out[i].rank = out[i - 1].rank;
    }
    // a team takes one place between them, however many of them there are
    if (out.some((r) => r.team !== undefined)) {
        const first = (r: ResultRow, i: number) => r.team === undefined || out.findIndex((o) => o.team === r.team) === i;
        out.forEach((r) => (r.rank = 1 + out.filter((o, j) => first(o, j) && o.team !== r.team && o.rank < r.rank).length));
    }
    return out;
}

export const EVENT_INFOS: Record<EventId, EventInfo> = {
    sprint: {
        id: "sprint",
        name: tr("100m Dash"),
        short: tr("100m"),
        venue: "stadium",
        tagline: tr("Eight lanes, one gun, about ten seconds."),
        idea: tr("Your feet keep the beat. Tap each one as it lands."),
        controls: [
            { keys: ["left", "right"], text: tr("Tap on the beat: your feet are the metronome") },
            { keys: ["action"], text: tr("Hold to lean out of the blocks, let go in the bright band. Dip at the line") },
        ],
        better: "low",
        unit: "time",
        record: 9.58,
        seed: "world",
        color: PALETTE.vermilion,
    },
    hurdles: {
        id: "hurdles",
        name: tr("110m Hurdles"),
        short: tr("Hurdles"),
        venue: "stadium",
        tagline: tr("Ten barriers. Find the rhythm between them."),
        idea: tr("Three strides, then jump. Two metres out is the place."),
        controls: [
            { keys: ["left", "right"], text: tr("Tap on the beat to run") },
            { keys: ["action"], text: tr("Jump just before each hurdle") },
        ],
        better: "low",
        unit: "time",
        record: 12.8,
        seed: "world",
        color: PALETTE.tangerine,
    },
    longJump: {
        id: "longJump",
        name: tr("Long Jump"),
        short: tr("Long Jump"),
        venue: "stadium",
        tagline: tr("Hit the board, hold the angle, land deep."),
        idea: tr("Take off from the board. Early gives away distance, late gives away the jump."),
        controls: [
            { keys: ["left", "right"], text: tr("Tap on the beat down the runway; plant the take-off on a beat") },
            { keys: [tr("hold action")], text: tr("Take off at the board, release at ~45°") },
            { keys: ["action"], text: tr("In the air, late: legs out for the sand") },
        ],
        better: "high",
        unit: "distance",
        record: 8.95,
        seed: "world",
        color: PALETTE.butter,
    },
    javelin: {
        id: "javelin",
        name: tr("Javelin Throw"),
        short: tr("Javelin"),
        venue: "stadium",
        tagline: tr("Carry it in fast and let it go high."),
        idea: tr("Speed throws it, but the angle keeps it up. Let go at 40 degrees."),
        controls: [
            { keys: ["left", "right"], text: tr("Tap on the beat to run up; plant the block step on a beat") },
            { keys: [tr("hold action")], text: tr("Before the line: hold, release at ~40°") },
        ],
        better: "high",
        unit: "distance",
        record: 98.48,
        seed: "world",
        color: PALETTE.teal,
    },
    hammer: {
        id: "hammer",
        name: tr("Hammer Throw"),
        short: tr("Hammer"),
        venue: "stadium",
        tagline: tr("Four turns, then send it down the sector."),
        idea: tr("Give it a pull each time it swings through the bottom. Four pulls, then let go."),
        controls: [
            { keys: ["action"], text: tr("Tap at the bottom on each of the first four turns") },
            { keys: ["action"], text: tr("Then tap at the top to release or at the bottom for an extra turn") },
        ],
        better: "high",
        unit: "distance",
        record: 86.74,
        seed: "world",
        color: PALETTE.cobalt,
    },
    poleVault: {
        id: "poleVault",
        name: tr("Pole Vault"),
        short: tr("Vault"),
        venue: "stadium",
        tagline: tr("Name your height. Then go and get it."),
        idea: tr("Plant the pole, wait until it is bent double, then go up with it."),
        controls: [
            { keys: ["left", "right"], text: tr("Set the bar, then tap on the beat down the runway") },
            { keys: ["action"], text: tr("Plant at the mark, tap again when the pole is bent double") },
            { keys: ["action"], text: tr("Once more as it snaps straight, and fly") },
        ],
        better: "high",
        unit: "distance",
        record: 6.31,
        seed: "world",
        color: PALETTE.olive,
    },
    highJump: {
        id: "highJump",
        name: tr("High Jump"),
        short: tr("High Jump"),
        venue: "stadium",
        tagline: tr("Nine claps, one bar, and over it backwards."),
        idea: tr("Step on the claps and jump on the last. Then arch, until your hips are over."),
        controls: [
            { keys: ["left", "right"], text: tr("Set the bar, then tap on the crowd's claps as they quicken") },
            { keys: ["action"], text: tr("Jump on the ninth. Before you set off, it asks for quicker claps") },
            { keys: [tr("hold action")], text: tr("Over the bar: hold as your shoulders reach it, let go when your hips are across") },
        ],
        better: "high",
        unit: "distance",
        record: 2.45,
        seed: "world",
        color: PALETTE.meadow,
    },
    trampoline: {
        id: "trampoline",
        name: tr("Trampoline"),
        short: tr("Trampoline"),
        venue: "stadium",
        tagline: tr("Ten bounces, each higher than the last. What comes down is your problem."),
        idea: tr("Press as you sink, and keep holding to go round. Let go when your feet are in the green."),
        controls: [
            { keys: ["action"], text: tr("Press at the very bottom of the bed: it throws you higher") },
            { keys: [tr("hold action")], text: tr("Hold to somersault. Let go when the figure's feet are in the green") },
            { keys: ["left", "right"], text: tr("Steer back to the cross") },
        ],
        better: "high",
        unit: "points",
        decimals: 1,
        record: 78,
        seed: "house",
        color: PALETTE.coral,
    },
    swim: {
        id: "swim",
        name: tr("50m Freestyle"),
        short: tr("Swim"),
        venue: "pool",
        tagline: tr("Two lengths flat out. Stroke in time, flip at the wall, hold it home."),
        idea: tr("One stroke each time the ring comes round. Rushing only makes splashes."),
        controls: [
            { keys: ["action"], text: tr("Dive on the horn, then breathe when the bubble flashes") },
            { keys: ["left", "right"], text: tr("Alternate in time with the stroke ring") },
        ],
        better: "low",
        unit: "time",
        record: 19.9,
        seed: "world",
        color: PALETTE.lagoon,
    },
    dive: {
        id: "dive",
        name: tr("10m Platform"),
        short: tr("Diving"),
        venue: "pool",
        tagline: tr("Ten metres up. Spin hard, open late, slip in clean."),
        idea: tr("Tuck and you spin. Stretch out and you stop. Do it when the water says OPEN."),
        controls: [
            { keys: [tr("hold action")], text: tr("After declaring, hold again. Let go at the top of the spring ring") },
            { keys: [tr("hold action")], text: tr("Hold to tuck in the air. Let go on OPEN") },
            { keys: ["left", "right"], text: tr("Stretched out: tap for a half twist") },
        ],
        better: "high",
        unit: "points",
        decimals: 2,
        record: 285,
        seed: "house",
        color: PALETTE.rose,
    },
    clays: {
        id: "clays",
        name: tr("Clay Shooting"),
        short: tr("Clays"),
        venue: "stadium",
        tagline: tr("Say when, and something round leaves in a hurry."),
        idea: tr("Swing your ring in front of the clay, and press once as it flies in."),
        controls: [
            { keys: ["left", "right"], text: tr("Swing your ring along the sky, and get in front of the clay") },
            { keys: ["action"], text: tr("One press as it flies in. The sooner, the more it is worth") },
            { keys: ["action"], text: tr("Pairs cross in the middle: one shot can have both") },
        ],
        better: "high",
        unit: "points",
        record: 88,
        seed: "house",
        color: PALETTE.claret,
    },
    weightlifting: {
        id: "weightlifting",
        name: tr("Weightlifting"),
        short: tr("Lifting"),
        venue: "stadium",
        tagline: tr("Name your weight. Everybody else will tell you when to push."),
        idea: tr("Press as each thing gets to the line, and keep the bar level while you stand up."),
        controls: [
            { keys: [tr("hold action")], text: tr("Press as your hands reach the marks. Hold to pull, and let go at the line") },
            { keys: ["action"], text: tr("Push each time the crowd shouts, until you are standing up") },
            { keys: ["left", "right"], text: tr("Keep the bar level. Hold it still for three lamps") },
        ],
        better: "high",
        unit: "weight",
        record: 225,
        seed: "world",
        color: PALETTE.cocoa,
    },
    archery: {
        id: "archery",
        name: tr("Archery"),
        short: tr("Archery"),
        venue: "stadium",
        tagline: tr("Seventy metres, six arrows, mind the wind."),
        idea: tr("Mind the wind, then let go between two heartbeats."),
        controls: [
            { keys: [tr("hold action")], text: tr("Draw the bow, release to shoot") },
            { keys: ["left", "right", "up", "down"], text: tr("Aim (or use the mouse / touch drag)") },
        ],
        better: "high",
        unit: "points",
        record: 60,
        seed: "perfect",
        color: PALETTE.plum,
    },
    relay: {
        id: "relay",
        name: tr("4×100m Relay"),
        short: tr("Relay"),
        venue: "stadium",
        tagline: tr("One lap, one baton, three chances to drop it."),
        idea: tr("Press when they reach the bright band: once to go, once to take the baton."),
        controls: [
            { keys: ["left", "right"], text: tr("Tap on the beat while you have the baton") },
            { keys: ["action"], text: tr("Press as your partner reaches the bright band, and set off") },
            { keys: ["action"], text: tr("Press again, both of you, as the hands meet") },
        ],
        better: "low",
        unit: "time",
        record: 36.84,
        seed: "world",
        color: PALETTE.indigo,
    },
};

/** The Half-time Show, on a ticket. */
export const HALF_TIME = {
    name: tr("Half-time Show"),
    venue: "stadium",
    tagline: tr("Three silly rounds, no medals, all the glory."),
    color: PALETTE.rose,
} as const;

/** What a stage is called, and where it is. */
export const stageInfo = (id: StageId): Pick<EventInfo, "name" | "color"> & { venue: EventInfo["venue"] } => (id === "halfTime" ? HALF_TIME : EVENT_INFOS[id]);

export const EVENT_ORDER: EventId[] = ["sprint", "longJump", "hurdles", "javelin", "highJump", "swim", "hammer", "trampoline", "clays", "poleVault", "dive", "weightlifting", "archery", "relay"];
