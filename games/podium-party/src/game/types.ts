import type { Appearance } from "../characters/appearance";
import type { Nation } from "./nations";

export type EventId = "sprint" | "hurdles" | "longJump" | "javelin" | "hammer" | "swim" | "archery";
export type Difficulty = "easy" | "normal" | "hard";

export interface Competitor {
    id: string;
    name: string;
    nation: Nation;
    appearance: Appearance;
    isPlayer: boolean;
    /** AI strength 0..1 */
    skill: number;
    /** Party mode: which human player (1 or 2) controls this athlete. */
    playerIndex?: 1 | 2;
}

export interface ResultRow {
    competitor: Competitor;
    /** time (s), distance (m) or points; NaN = no mark */
    value: number;
    display: string;
    note?: string;
    rank: number;
}

export interface EventOutcome {
    eventId: EventId;
    rows: ResultRow[];
    playerRow?: ResultRow;
    newRecord: boolean;
    personalBest: boolean;
}

export interface EventInfo {
    id: EventId;
    name: string;
    short: string;
    icon: string;
    venue: "stadium" | "pool";
    tagline: string;
    controls: { keys: string[]; text: string }[];
    better: "low" | "high";
    unit: "time" | "distance" | "points";
    /** Seed record for the game ("world record"). */
    record: number;
    color: string;
}

export function formatValue(info: EventInfo, v: number): string {
    if (!isFinite(v)) return info.unit === "points" ? "0" : info.unit === "time" ? "DNF" : "NM";
    if (info.unit === "time") return v.toFixed(2);
    if (info.unit === "distance") return `${v.toFixed(2)} m`;
    return `${Math.round(v)}`;
}

export function isBetter(info: EventInfo, a: number, b: number): boolean {
    if (!isFinite(a)) return false;
    if (!isFinite(b)) return true;
    return info.better === "low" ? a < b : a > b;
}

export const EVENT_INFOS: Record<EventId, EventInfo> = {
    sprint: {
        id: "sprint",
        name: "100m Dash",
        short: "100m",
        icon: "🏃",
        venue: "stadium",
        tagline: "Pure speed. Mash your way to glory!",
        controls: [
            { keys: ["←", "→"], text: "Alternate as fast as you can to run" },
            { keys: ["SPACE"], text: "Dip at the line for a few hundredths" },
        ],
        better: "low",
        unit: "time",
        record: 9.58,
        color: "#ff4d6d",
    },
    hurdles: {
        id: "hurdles",
        name: "110m Hurdles",
        short: "Hurdles",
        icon: "🚧",
        venue: "stadium",
        tagline: "Rhythm, speed and ten barriers in your way.",
        controls: [
            { keys: ["←", "→"], text: "Alternate to run" },
            { keys: ["SPACE"], text: "Jump just before each hurdle" },
        ],
        better: "low",
        unit: "time",
        record: 12.8,
        color: "#ff9f1c",
    },
    longJump: {
        id: "longJump",
        name: "Long Jump",
        short: "Long Jump",
        icon: "🦘",
        venue: "stadium",
        tagline: "Hit the board, find the angle, fly!",
        controls: [
            { keys: ["←", "→"], text: "Alternate to sprint down the runway" },
            { keys: ["HOLD SPACE"], text: "Take off at the board, release at ~45°" },
        ],
        better: "high",
        unit: "distance",
        record: 8.95,
        color: "#ffd166",
    },
    javelin: {
        id: "javelin",
        name: "Javelin Throw",
        short: "Javelin",
        icon: "🎯",
        venue: "stadium",
        tagline: "Build speed and launch it into orbit.",
        controls: [
            { keys: ["←", "→"], text: "Alternate to run up" },
            { keys: ["HOLD SPACE"], text: "Before the line: hold, release at ~40°" },
        ],
        better: "high",
        unit: "distance",
        record: 98.48,
        color: "#06d6a0",
    },
    hammer: {
        id: "hammer",
        name: "Hammer Throw",
        short: "Hammer",
        icon: "🔨",
        venue: "stadium",
        tagline: "Spin in rhythm, let go at just the right moment.",
        controls: [
            { keys: ["SPACE"], text: "Tap in the green zone to spin faster" },
            { keys: ["SPACE"], text: "Release when the arrow points down the field" },
        ],
        better: "high",
        unit: "distance",
        record: 86.74,
        color: "#118ab2",
    },
    swim: {
        id: "swim",
        name: "50m Freestyle",
        short: "Swim",
        icon: "🏊",
        venue: "pool",
        tagline: "Dive, stroke in rhythm, don't forget to breathe!",
        controls: [
            { keys: ["SPACE"], text: "Dive on the horn · breathe when the bubble flashes" },
            { keys: ["←", "→"], text: "Alternate in time with the stroke ring" },
        ],
        better: "low",
        unit: "time",
        record: 20.91,
        color: "#4cc9f0",
    },
    archery: {
        id: "archery",
        name: "Archery",
        short: "Archery",
        icon: "🏹",
        venue: "stadium",
        tagline: "Steady breath, mind the wind, hit the gold.",
        controls: [
            { keys: ["HOLD SPACE"], text: "Draw the bow, release to shoot" },
            { keys: ["←", "→", "↑", "↓"], text: "Aim (or use the mouse / touch drag)" },
        ],
        better: "high",
        unit: "points",
        record: 60,
        color: "#9b5de5",
    },
};

export const EVENT_ORDER: EventId[] = ["sprint", "longJump", "hurdles", "javelin", "swim", "hammer", "archery"];
