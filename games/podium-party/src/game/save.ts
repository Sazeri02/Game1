import { randomAppearance, rng, type Appearance } from "../characters/appearance";
import { NATIONS, nationByCode } from "./nations";
import { EVENT_INFOS, isBetter, type Difficulty, type EventId, type EventOutcome } from "./types";
import { dailyCard, circuitDay, type CircuitSave } from "./circuitRules";
import type { MoodName } from "../world/mood";
import { NOTES, UNLOCKS, type Note, type Unlock } from "./notes";

export interface RecordEntry {
    value: number;
    name: string;
    nation: string;
    date: number;
}

/** A competitor as stored in a Games checkpoint (nation and rival by id). */
export interface StoredCompetitor {
    id: string;
    name: string;
    nation: string;
    appearance: Appearance;
    isPlayer: boolean;
    skill: number;
    playerIndex?: 1 | 2;
    rival?: string;
}

/** A Summer Games in progress, written after every result so it survives a closed tab. */
export interface GamesCheckpoint {
    party: boolean;
    difficulty: Difficulty;
    /** the Games' events, in order */
    events: EventId[];
    field: StoredCompetitor[];
    /** finished events in order: each row names its competitor by id */
    results: { eventId: EventId; newRecord: boolean; personalBest: boolean; rows: { id: string; value: number | null; display: string; note?: string; rank: number }[] }[];
    /** the events the forecast has rain for (older checkpoints: none) */
    showers?: EventId[];
    /** bands in each stripe (solo, P1, P2), carried into the next event as momentum */
    hype: number[];
    savedAt: number;
}

export type PlayerNo = 1 | 2;

export interface SaveData {
    version: number;
    profile: { name: string; nation: string; appearance: Appearance };
    /** Second player for party mode. */
    profile2: { name: string; nation: string; appearance: Appearance };
    settings: { time: MoodName; /** Quick Play in the rain */ rain: boolean; master: number; music: number; sfx: number; difficulty: Difficulty; shadows: boolean; post: boolean; resolution: number; cameraShake: boolean; replays: boolean };
    records: Partial<Record<EventId, RecordEntry>>;
    personalBests: Partial<Record<EventId, number>>;
    /** Player 2's personal bests (their own profile's). */
    personalBests2: Partial<Record<EventId, number>>;
    medals: { gold: number; silver: number; bronze: number };
    championships: { played: number; won: number };
    /** Coach's notes earned, by event (note ids). */
    notes: Partial<Record<EventId, string[]>>;
    /** Head-to-head against each rival: player 1 finished ahead (w) or behind (l). */
    rivalry: Record<string, { w: number; l: number }>;
    /** Player 2's head-to-head against each rival. */
    rivalry2: Record<string, { w: number; l: number }>;
    /** Highest difficulty beaten for each card in the Rival Tour. */
    tour: Record<string, Difficulty>;
    circuit: CircuitSave;
    /** Party duels: how often each player finished ahead of the other, per event. */
    duel: Partial<Record<EventId, { p1: number; p2: number }>>;
    /** The Summer Games in progress, if any. */
    games: GamesCheckpoint | null;
    /** One-time hints already shown. */
    hints: string[];
}

const KEY = "podium-party-save-v1";
/**
 * Save format. 2: the 50 m freestyle is short course (two 25 m lengths), seeded with the 19.90
 * short-course mark instead of the 20.91 long-course one.
 */
const VERSION = 2;
/** The long-course seed the swim record used to start from. */
const OLD_SWIM_SEED = 20.91;

function defaults(): SaveData {
    const nation = NATIONS[1];
    // A matched pair of starters. Existing player customisations always win when loading.
    const app: Appearance = {
        ...randomAppearance(rng(1976), nation.kit),
        skin: "#eab38f", hairStyle: "spiky", hair: "#51251f", eyes: "#18334d", lashes: false, accessory: "headband",
        accessoryColor: "#fff0c8", shoes: "#ffd23f", build: 0.58, height: 1,
    };
    const nation2 = NATIONS[2];
    const app2: Appearance = {
        ...randomAppearance(rng(1977), nation2.kit),
        skin: "#97603f", hairStyle: "ponytail", hair: "#321c1a", eyes: "#291b14", lashes: true, accessory: "wristbands",
        accessoryColor: "#ffd23f", shoes: "#ff4f6d", build: 0.46, height: 0.99,
    };
    return {
        version: VERSION,
        profile: { name: "Player One", nation: nation.code, appearance: app },
        profile2: { name: "Player Two", nation: nation2.code, appearance: app2 },
        settings: { time: "day", rain: false, master: 1, music: 0.55, sfx: 0.9, difficulty: "normal", shadows: true, post: true, resolution: 1, cameraShake: true, replays: true },
        records: {},
        personalBests: {},
        personalBests2: {},
        medals: { gold: 0, silver: 0, bronze: 0 },
        championships: { played: 0, won: 0 },
        notes: {},
        rivalry: {},
        rivalry2: {},
        tour: {},
        circuit: dailyCard(circuitDay()),
        duel: {},
        games: null,
        hints: [],
    };
}

export class Save {
    public data: SaveData;

    constructor() {
        this.data = defaults();
        try {
            const raw = localStorage.getItem(KEY);
            if (raw) {
                const parsed = JSON.parse(raw) as SaveData;
                const d = defaults();
                this.data = {
                    ...d,
                    ...parsed,
                    profile: { ...d.profile, ...parsed.profile, appearance: { ...d.profile.appearance, ...parsed.profile?.appearance } },
                    profile2: { ...d.profile2, ...parsed.profile2, appearance: { ...d.profile2.appearance, ...parsed.profile2?.appearance } },
                    settings: { ...d.settings, ...parsed.settings, time: parsed.settings?.time === "night" || parsed.settings?.time === "dusk" ? parsed.settings.time : "day", rain: parsed.settings?.rain === true },
                    medals: { ...d.medals, ...parsed.medals },
                    championships: { ...d.championships, ...parsed.championships },
                    notes: { ...parsed.notes },
                    rivalry: { ...parsed.rivalry },
                    rivalry2: { ...parsed.rivalry2 },
                    personalBests: { ...parsed.personalBests },
                    personalBests2: { ...parsed.personalBests2 },
                    tour: { ...parsed.tour },
                    circuit: dailyCard(circuitDay(), parsed.circuit),
                    duel: { ...parsed.duel },
                    games: parsed.games && Array.isArray(parsed.games.field) && Array.isArray(parsed.games.results) ? parsed.games : null,
                    hints: Array.isArray(parsed.hints) ? parsed.hints : [],
                    version: typeof parsed.version === "number" ? parsed.version : 1,
                };
                this._migrate();
            }
        } catch {
            // storage unavailable (private mode etc.) - play without persistence
        }
    }

    /**
     * Brings an older save up to date. v2: the swim became two 25 m lengths with a short-course seed
     * (19.90). A stored swim record that is still the old long-course seed, or a rival's mark set
     * against it, is reset so the new seed shows; a record a player set is kept.
     */
    private _migrate(): void {
        const d = this.data;
        if (d.version >= VERSION) return;
        const swim = d.records.swim;
        if (swim && !this._playerSet(swim, "swim")) delete d.records.swim;
        d.version = VERSION;
        this.write();
    }

    /** Was this record set by one of the players (rather than seeded, or set by a rival)? */
    private _playerSet(rec: RecordEntry, id: EventId): boolean {
        if (!isFinite(rec.value) || Math.abs(rec.value - OLD_SWIM_SEED) < 0.005 || !rec.date || rec.name === "World Record") return false;
        const d = this.data;
        // player 1's PB is their own mark, whatever they were called when they set it
        const pb = d.personalBests[id];
        if (pb !== undefined && Math.abs(pb - rec.value) < 1e-6) return true;
        const pb2 = d.personalBests2?.[id];
        if (pb2 !== undefined && Math.abs(pb2 - rec.value) < 1e-6) return true;
        return [d.profile, d.profile2].some((p) => p.name === rec.name && p.nation === rec.nation);
    }

    public write(): void {
        try {
            localStorage.setItem(KEY, JSON.stringify(this.data));
        } catch {
            // ignore
        }
    }

    public get nation() {
        return nationByCode(this.data.profile.nation);
    }

    /** Current game record for an event (seeded with real-world-like marks). */
    public record(id: EventId): RecordEntry {
        return this.data.records[id] ?? { value: EVENT_INFOS[id].record, name: "World Record", nation: "", date: 0 };
    }

    /** Returns true if `value` beat the game record (and stores it). */
    public submitRecord(id: EventId, value: number, name: string, nation: string): boolean {
        const info = EVENT_INFOS[id];
        if (!isBetter(info, value, this.record(id).value)) return false;
        this.data.records[id] = { value, name, nation, date: Date.now() };
        this.write();
        return true;
    }

    // ---------------------------------------------------------------- coach's notes & stars
    public hasNote(id: EventId, note: string): boolean {
        return !!this.data.notes[id]?.includes(note);
    }

    public get stars(): number {
        return Object.values(this.data.notes).reduce((n, l) => n + (l?.length ?? 0), 0);
    }

    public unlocked(id: Unlock["id"]): boolean {
        const u = UNLOCKS.find((x) => x.id === id);
        return !!u && this.stars >= u.stars;
    }

    /** Checks an outcome against the event's notes; returns the notes earned for the first time. */
    public earnNotes(o: EventOutcome): { notes: Note[]; unlocks: Unlock[] } {
        const before = this.stars;
        const earned: Note[] = [];
        for (const n of NOTES[o.eventId]) {
            if (this.hasNote(o.eventId, n.id)) continue;
            let ok = false;
            try {
                ok = n.check(o);
            } catch {
                ok = false;
            }
            if (ok) {
                (this.data.notes[o.eventId] ??= []).push(n.id);
                earned.push(n);
            }
        }
        const after = this.stars;
        const unlocks = UNLOCKS.filter((u) => u.stars > before && u.stars <= after);
        if (earned.length) this.write();
        return { notes: earned, unlocks };
    }

    /** A player's personal bests (player 1's or player 2's own profile). */
    public pbs(player: PlayerNo = 1): Partial<Record<EventId, number>> {
        return player === 2 ? this.data.personalBests2 : this.data.personalBests;
    }

    /** A player's head-to-head records against the named rivals. */
    public rivals(player: PlayerNo = 1): Record<string, { w: number; l: number }> {
        return player === 2 ? this.data.rivalry2 : this.data.rivalry;
    }

    /**
     * Updates each human's head-to-head against the named rivals in an outcome, on their own
     * profile, and in a party the duel between the two players.
     */
    public recordRivalry(o: EventOutcome): void {
        const place = (r: { value: number; rank: number }) => (isFinite(r.value) ? r.rank : 99);
        const humans = o.rows.filter((r) => r.competitor.isPlayer);
        for (const me of humans) {
            const mine = place(me);
            const book = this.rivals(me.competitor.playerIndex === 2 ? 2 : 1);
            for (const r of o.rows) {
                const rv = r.competitor.rival;
                if (!rv) continue;
                const theirs = place(r);
                if (mine === theirs) continue;
                const rec = (book[rv.id] ??= { w: 0, l: 0 });
                if (mine < theirs) rec.w++;
                else rec.l++;
            }
        }
        const p1 = humans.find((r) => r.competitor.playerIndex !== 2);
        const p2 = humans.find((r) => r.competitor.playerIndex === 2);
        if (p1 && p2 && place(p1) !== place(p2)) {
            const d = (this.data.duel[o.eventId] ??= { p1: 0, p2: 0 });
            if (place(p1) < place(p2)) d.p1++;
            else d.p2++;
        }
        this.write();
    }

    /** The party duel summed over every event. */
    public get duelTotal(): { p1: number; p2: number } {
        return Object.values(this.data.duel).reduce((t, d) => ({ p1: t.p1 + (d?.p1 ?? 0), p2: t.p2 + (d?.p2 ?? 0) }), { p1: 0, p2: 0 });
    }

    public submitPB(id: EventId, value: number, player: PlayerNo = 1): boolean {
        const info = EVENT_INFOS[id];
        const book = this.pbs(player);
        const pb = book[id];
        if (pb !== undefined && !isBetter(info, value, pb)) return false;
        if (!isFinite(value)) return false;
        book[id] = value;
        this.write();
        return true;
    }

    /** Stores (or clears) the Summer Games in progress. */
    public checkpoint(games: GamesCheckpoint | null): void {
        this.data.games = games;
        this.write();
    }
}
