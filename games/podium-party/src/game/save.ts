import { ACCESSORIES, HAIR_STYLES, randomAppearance, rng, type Appearance } from "../characters/appearance";
import { CELEBRATIONS } from "../anim/clips";
import { PARTY_PIECE_IDS } from "../anim/partyPieces";
import { KIT_PATTERNS } from "../characters/sculpt/body";
import { FOOTWEAR, VESTS } from "../characters/wardrobe";
import { NATIONS, nationByCode } from "./nations";
import { BUTTONS, defaultBindings, type Bindings, type Keys, type PadButtons, type Seat } from "../core/input";
import type { MachineData } from "./machine";
import { EVENT_INFOS, EVENT_ORDER, isBetter, type Difficulty, type EventId, type EventOutcome } from "./types";
import { dailyCard, circuitDay, type CircuitSave } from "./circuitRules";
import { colour, count, dict, flag, list, number, oneOf, rule, shape, text, whole, type Check } from "./saveRepair";
import { BrowserStore, type Store } from "./store";
import type { MoodName } from "../world/mood";
import { isBlooper, type BlooperId } from "./bloopers";
import { GHOSTLY, packGhost, unpackGhost, type Ghost } from "./ghosts";
import { LIST, NOTES, type Note } from "./notes";
import { readSeason, type SeasonSave } from "./season/season";
import { UNLOCKS, got, unlockById, type Unlock } from "./unlocks";
import { tr } from "../text/t";

export interface RecordEntry {
    value: number;
    name: string;
    nation: string;
    date: number;
    /** what was helping whoever set it, if anything was */
    assist?: string;
}

/** A competitor as stored in a Games checkpoint (nation and rival by id). */
export interface StoredCompetitor {
    id: string;
    name: string;
    nation: string;
    appearance: Appearance;
    isPlayer: boolean;
    skill: number;
    playerIndex?: Seat;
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
    results: { eventId: EventId; newRecord: boolean; personalBest: boolean; rows: { id: string; value: number | null; display: string; note?: string; rank: number; assist?: string }[] }[];
    /** the events the forecast has rain for (older checkpoints: none) */
    showers?: EventId[];
    /** bands in each stripe (solo, then each seat), carried into the next event as momentum */
    hype: number[];
    savedAt: number;
}

export type Profile = { name: string; nation: string; appearance: Appearance };
export type Tally = Record<string, { w: number; l: number }>;

/** The player's own choices. What belongs to the machine instead (resolution, lag) is in machine.ts. */
export interface Settings {
    /** what the game is printed in, as src/text/languages.ts spells it; empty is whatever Steam or the computer says */
    language: string;
    time: MoodName;
    /** Quick Play in the rain */
    rain: boolean;
    difficulty: Difficulty;
    replays: boolean;
    /** pause when the window loses focus */
    pauseOnBlur: boolean;
    // ---- sound
    master: number;
    music: number;
    /** the sport itself: feet, bars, splashes, and the menus */
    sfx: number;
    crowd: number;
    booth: number;
    mono: boolean;
    // ---- controls
    rumble: number;
    bindings: Bindings;
    // ---- accessibility
    /** 0 as designed .. 3 the widest timing windows */
    timing: Assist;
    /** tap to begin and tap to let go, instead of holding */
    taps: boolean;
    /** how fast time runs when playing alone */
    speed: number;
    /** camera flashes, paper flashes and strobing at full strength */
    flashes: boolean;
    /** the picture moves: shake, speed lines, sweeping wipes */
    motion: boolean;
    cameraShake: boolean;
    textSize: number;
    contrast: boolean;
    /** a word on screen for every sound that matters */
    soundCues: boolean;
}

export type Assist = 0 | 1 | 2 | 3;
/** How much wider each step makes the timing windows. */
export const TIMING = [1, 1.3, 1.65, 2.1] as const;
export const SPEEDS = [1, 0.85, 0.7, 0.55] as const;
export const TEXT_SIZES = [1, 1.15, 1.3] as const;

export interface SaveData {
    version: number;
    profile: Profile;
    /** The other players of a party. Each keeps a name, a nation and a face. */
    profile2: Profile;
    profile3: Profile;
    profile4: Profile;
    settings: Settings;
    records: Partial<Record<EventId, RecordEntry>>;
    personalBests: Partial<Record<EventId, number>>;
    /** The other players' personal bests (their own profiles'). */
    personalBests2: Partial<Record<EventId, number>>;
    personalBests3: Partial<Record<EventId, number>>;
    personalBests4: Partial<Record<EventId, number>>;
    medals: { gold: number; silver: number; bronze: number };
    championships: { played: number; won: number };
    /** Coach's notes earned, by event (note ids). */
    notes: Partial<Record<EventId, string[]>>;
    /** What has been ticked off on Babs’s list, which opens once the notes are done. */
    ticks: Partial<Record<EventId, string[]>>;
    /** Player 1's best race in each event that is one, as game/ghosts.ts packs it. */
    ghosts: Partial<Record<EventId, { mark: number; run: number[] }>>;
    /** Head-to-head against each rival: player 1 finished ahead (w) or behind (l). */
    rivalry: Tally;
    /** The other players' head-to-heads against each rival. */
    rivalry2: Tally;
    rivalry3: Tally;
    rivalry4: Tally;
    /** Highest difficulty beaten for each card in the Rival Tour. */
    tour: Record<string, Difficulty>;
    circuit: CircuitSave;
    /** Two-player duels: how often each finished ahead of the other, per event. */
    duel: Partial<Record<EventId, { p1: number; p2: number }>>;
    /** The Summer Games in progress, if any. */
    games: GamesCheckpoint | null;
    /** One-time hints already shown. */
    hints: string[];
    /** Every way of going wrong seen so far (see game/bloopers). */
    bloopers: string[];
    /** The honours board: when each achievement was won (achievements.ts). */
    honours: Record<string, number>;
    career: { events: number; parties: number };
    /** The Season in progress, if any (season/season.ts). */
    season: SeasonSave | null;
    /** Every Season so far: weeks on the air; finished and won, by slot; the best average; whose parcels have come. */
    seasons: { weeks: number; finished: number[]; won: number[]; best: number; parcels: string[] };
    /** Things unlocked that the player has been told about (unlocks.ts). */
    have: string[];
    /** How the broadcast is dressed: the picture, the band's tune, what the crowd brings, what the booth talks about. */
    studio: { look: string; song: string; crowd: string; booth: string[] };
}

const FULL_KEY = "podium-party-save-v1";
/** The demo's own save. The full game can read it, once, and leaves it where it is. */
const DEMO_KEY = "podium-party-save-demo-v1";
const KEY = __PP_DEMO__ ? DEMO_KEY : FULL_KEY;
/** The save before the last write. */
const PREVIOUS = __PP_DEMO__ ? "podium-party-save-demo-previous" : "podium-party-save-previous";
/** Files that could not be read, each under its own name. */
const DAMAGED = "podium-party-save-damaged-";
/** What an imported save replaced. */
const BEFORE_IMPORT = "podium-party-save-before-import";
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
    // two friends who turned up on the night
    const nation3 = nationByCode("JPN");
    const app3: Appearance = {
        ...randomAppearance(rng(1978), nation3.kit),
        skin: "#f3cba5", hairStyle: "buns", hair: "#24202c", eyes: "#2a1c18", lashes: true, accessory: "glasses",
        accessoryColor: "#1f1a2e", shoes: "#2a9d8f", build: 0.32, height: 0.95,
    };
    const nation4 = nationByCode("BRA");
    const app4: Appearance = {
        ...randomAppearance(rng(1979), nation4.kit),
        skin: "#6f4227", hairStyle: "afro", hair: "#1d1512", eyes: "#20130e", lashes: false, accessory: "sweatbands",
        accessoryColor: "#e4472f", shoes: "#7b4b8e", build: 0.86, height: 1.05,
    };
    return {
        version: VERSION,
        // (shown in the language in use, see UNNAMED in nations.ts: from here on, not to be translated)
        profile: { name: "Player One", nation: nation.code, appearance: app },
        profile2: { name: "Player Two", nation: nation2.code, appearance: app2 },
        profile3: { name: "Player Three", nation: nation3.code, appearance: app3 },
        profile4: { name: "Player Four", nation: nation4.code, appearance: app4 },
        // to here
        settings: {
            language: "", time: "day", rain: false, difficulty: "normal", replays: true, pauseOnBlur: true,
            master: 1, music: 0.55, sfx: 0.9, crowd: 0.9, booth: 0.9, mono: false,
            rumble: 0.7, bindings: defaultBindings(),
            timing: 0, taps: false, speed: 1, flashes: true, motion: !(typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches), cameraShake: true, textSize: 1, contrast: false, soundCues: false,
        },
        records: {},
        personalBests: {},
        personalBests2: {},
        personalBests3: {},
        personalBests4: {},
        medals: { gold: 0, silver: 0, bronze: 0 },
        championships: { played: 0, won: 0 },
        notes: {},
        ticks: {},
        ghosts: {},
        rivalry: {},
        rivalry2: {},
        rivalry3: {},
        rivalry4: {},
        tour: {},
        circuit: dailyCard(circuitDay()),
        duel: {},
        games: null,
        hints: [],
        bloopers: [],
        honours: {},
        career: { events: 0, parties: 0 },
        season: null,
        seasons: { weeks: 0, finished: [0, 0, 0, 0], won: [0, 0, 0, 0], best: 0, parcels: [] },
        have: [],
        studio: { look: "", song: "", crowd: "", booth: [] },
    };
}

// ---------------------------------------------------------------- what a sound save looks like
const DIFFICULTIES: Difficulty[] = ["easy", "normal", "hard", "legend"];
const EVENTS = Object.keys(EVENT_INFOS) as EventId[];
const NATION = oneOf(...NATIONS.map((n) => n.code));
const LOOK = shape<Appearance>(
    {
        portrait: text(40),
        skin: colour,
        hair: colour,
        hairStyle: oneOf(...HAIR_STYLES),
        eyes: colour,
        lashes: flag,
        top: colour,
        topAccent: colour,
        shorts: colour,
        shoes: colour,
        shoeAccent: colour,
        footwear: oneOf(...FOOTWEAR),
        vest: oneOf(...VESTS),
        party: oneOf(...CELEBRATIONS, ...PARTY_PIECE_IDS),
        accessory: oneOf(...ACCESSORIES),
        accessoryColor: colour,
        build: number(0, 1),
        height: number(0.8, 1.2),
        kitPattern: oneOf(...KIT_PATTERNS),
    },
    ["portrait", "kitPattern", "footwear", "vest", "party"]
);
const PROFILE = shape<SaveData["profile"]>({ name: text(24), nation: NATION, appearance: LOOK });
const MARKS = dict<number>(EVENTS, number(0, 1e6) as Check<number | undefined>);
const TALLY = dict<{ w: number; l: number }>(/^[a-z]{2,20}$/, shape({ w: count, l: count }) as Check<any>);
const present = <T>(check: Check<T>): Check<any> => (v, def, bad) => (v === undefined ? (bad(""), def) : check(v, def, bad));
const CHECKPOINT = whole<GamesCheckpoint>(
    rule(
        shape<GamesCheckpoint>(
            {
                party: flag,
                difficulty: oneOf(...DIFFICULTIES),
                events: list(oneOf(...EVENTS) as Check<any>, 40),
                field: list(shape({ id: text(60), name: text(60), nation: NATION, appearance: LOOK, isPlayer: flag, skill: number(0, 2), playerIndex: number(1, 4), rival: text(40) }, ["playerIndex", "rival"]) as Check<any>, 16),
                results: list(
                    shape({ eventId: oneOf(...EVENTS), newRecord: flag, personalBest: flag, rows: list(shape({ id: text(60), value: ((v, _d, bad) => (v === null || (typeof v === "number" && isFinite(v)) ? v : (bad(""), null))) as Check<number | null>, display: text(40), note: text(200), rank: number(1, 32), assist: text(60) }, ["note", "assist"]) as Check<any>, 16) }) as Check<any>,
                    40
                ),
                showers: list(oneOf(...EVENTS) as Check<any>, 40),
                hype: list(number(0, 10) as Check<any>, 8),
                savedAt: number(0),
            },
            ["showers"]
        ),
        // enough of it must be there to carry on: a field with a player in it, and results that belong to it
        (g) => !!g.field && g.field.length >= 2 && g.field.every((c) => !!c.id && !!c.nation && !!c.appearance?.skin) && g.field.some((c) => c.isPlayer) && Array.isArray(g.results) && g.results.every((r) => !!r.eventId && Array.isArray(r.rows)) && g.results.length <= Math.max(EVENT_ORDER.length, g.events?.length ?? 0)
    )
);
/** A season is whole or it is not there. (The Games at the end of it has its own check.) */
const SEASON: Check<SeasonSave | null> = (v, _def, bad) => {
    if (v === null || v === undefined) return null;
    const s = readSeason(v);
    if (!s) return bad(""), null;
    s.games = s.games ? CHECKPOINT(s.games, null as any, () => bad("games")) : null;
    return s;
};
const SLOTS4 = rule(list(count as Check<any>, 4), (l) => l.length === 4) as Check<number[]>;
const KEYS = shape<Keys>(Object.fromEntries(BUTTONS.map((b) => [b, list(text(24, /^[A-Za-z0-9]+$/) as Check<any>, 4)])) as any);
const LAYOUT = shape<PadButtons>(Object.fromEntries(BUTTONS.map((b) => [b, list(number(0, 31) as Check<any>, 8)])) as any);
const PADS: Check<Bindings["pads"]> = (v, def, bad) => {
    if (!Array.isArray(v) || v.length !== 4) {
        bad("");
        return def;
    }
    return v.map((x, i) => LAYOUT(x, def[i], (w) => bad(w ? `${i}.${w}` : String(i)))) as Bindings["pads"];
};
/** Nobody can be left without a way to run or to jump. */
const playable = (b: Bindings) => [b.solo, b.left, b.right, ...b.pads].every((set) => set.left.length && set.right.length && set.action.length);

const SOUND = shape<SaveData>({
    version: number(1, 9999),
    profile: PROFILE,
    profile2: PROFILE,
    profile3: PROFILE,
    profile4: PROFILE,
    settings: shape<Settings>({
        language: text(12),
        time: oneOf("day", "dusk", "night"),
        rain: flag,
        difficulty: oneOf(...DIFFICULTIES),
        replays: flag,
        pauseOnBlur: flag,
        master: number(0, 1),
        music: number(0, 1),
        sfx: number(0, 1),
        crowd: number(0, 1),
        booth: number(0, 1),
        mono: flag,
        rumble: number(0, 1),
        bindings: rule(shape<Bindings>({ solo: KEYS, left: KEYS, right: KEYS, pads: PADS }), playable),
        timing: number(0, 3) as Check<any>,
        taps: flag,
        speed: number(0.4, 1),
        flashes: flag,
        motion: flag,
        cameraShake: flag,
        textSize: number(1, 1.5),
        contrast: flag,
        soundCues: flag,
    }),
    records: dict<RecordEntry>(EVENTS, shape({ value: present(number(0, 1e6)), name: text(60), nation: text(4), date: number(0), assist: text(60) }) as Check<any>) as Check<any>,
    personalBests: MARKS as Check<any>,
    personalBests2: MARKS as Check<any>,
    personalBests3: MARKS as Check<any>,
    personalBests4: MARKS as Check<any>,
    medals: shape({ gold: count, silver: count, bronze: count }),
    championships: shape({ played: count, won: count }),
    notes: dict<string[]>(EVENTS, list(text(24) as Check<any>, 12) as Check<any>) as Check<any>,
    ticks: dict<string[]>(EVENTS, list(text(24) as Check<any>, 12) as Check<any>) as Check<any>,
    ghosts: dict(EVENTS, shape({ mark: present(number(0, 1e6)), run: list(number(0, 0x7fffffff) as Check<any>, 40) as Check<any> }) as Check<any>) as Check<any>,
    rivalry: TALLY as Check<any>,
    rivalry2: TALLY as Check<any>,
    rivalry3: TALLY as Check<any>,
    rivalry4: TALLY as Check<any>,
    tour: dict<Difficulty>(/^[a-z]{2,20}$/, oneOf(...DIFFICULTIES) as Check<any>) as Check<any>,
    circuit: ((v) => v) as Check<CircuitSave>,
    duel: dict<{ p1: number; p2: number }>(EVENTS, shape({ p1: count, p2: count }) as Check<any>) as Check<any>,
    games: CHECKPOINT,
    hints: list(text(40) as Check<any>, 100) as Check<any>,
    bloopers: list(text(24) as Check<any>, 200) as Check<any>,
    honours: dict<number>(/^[A-Z0-9_]{2,40}$/, number(0) as Check<any>) as Check<any>,
    career: shape({ events: count, parties: count }),
    season: SEASON,
    seasons: shape({ weeks: count, finished: SLOTS4, won: SLOTS4, best: number(0, 400), parcels: list(text(20) as Check<any>, 40) as Check<any> }),
    have: list(text(24) as Check<any>, 200) as Check<any>,
    studio: shape({ look: text(24), song: text(24), crowd: text(24), booth: list(text(24) as Check<any>, 20) as Check<any> }),
});

/** What happened to the save on the way in, for the player to be told once. */
export type SaveNotice =
    /** parts were unreadable and went back to their defaults */
    | { kind: "repaired"; what: string[] }
    /** the save was unreadable: the previous copy is in use */
    | { kind: "recovered"; at: number | null }
    /** the save was unreadable and so was the copy: a fresh start, the damaged file is kept */
    | { kind: "lost" }
    /** written by a newer version: left alone, and nothing is saved this session */
    | { kind: "newer"; version: number }
    /** writing failed: storage is full or blocked */
    | { kind: "unwritable" };

type Read = { data: SaveData; bad: string[]; display?: Partial<MachineData> } | { newer: number } | null;

/** Text to a sound save: null if it is not a save at all. */
export function readSave(raw: string): Read {
    let parsed: unknown;
    try {
        parsed = JSON.parse(raw);
    } catch {
        return null;
    }
    // an exported file wraps the save in an envelope
    if (parsed && typeof parsed === "object" && (parsed as { podiumParty?: unknown }).podiumParty === "save") parsed = (parsed as { data?: unknown }).data;
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
    const v = (parsed as { version?: unknown }).version;
    if (typeof v === "number" && Number.isSafeInteger(v) && v > VERSION && v < 10_000) return { newer: v };
    const known = parsed as Record<string, unknown>;
    // an empty or foreign object is not a career
    if (!["profile", "settings", "medals", "records"].some((k) => k in known)) return null;
    const bad: string[] = [];
    const d = defaults();
    const data = SOUND(parsed, d, (where) => bad.push(where));
    data.circuit = dailyCard(circuitDay(), typeof known.circuit === "object" && known.circuit ? (known.circuit as CircuitSave) : undefined);
    if (typeof v !== "number") data.version = 1;
    // until 0.6 the save also kept what the machine now keeps for itself, and one fader for all but the music
    const old = known.settings as Record<string, any> | undefined;
    if (typeof old?.sfx === "number" && old.crowd === undefined) data.settings.crowd = data.settings.booth = data.settings.sfx;
    const display = typeof old?.resolution === "number" ? { resolution: old.resolution, shadows: old.shadows, post: old.post } : undefined;
    return { data, bad, display };
}

/** Friendly names for what was repaired. */
function describe(bad: string[]): string[] {
    const NAMES: Record<string, string> = {
        profile: tr("an athlete"),
        profile2: tr("an athlete"),
        profile3: tr("an athlete"),
        profile4: tr("an athlete"),
        settings: tr("a setting"),
        records: tr("a record"),
        personalBests: tr("a personal best"),
        personalBests2: tr("a personal best"),
        personalBests3: tr("a personal best"),
        personalBests4: tr("a personal best"),
        medals: tr("the medal count"),
        championships: tr("the Games count"),
        notes: tr("the coach's notes"),
        ticks: tr("Babs’s list"),
        ghosts: tr("a ghost"),
        rivalry: tr("a head to head"),
        rivalry2: tr("a head to head"),
        rivalry3: tr("a head to head"),
        rivalry4: tr("a head to head"),
        tour: tr("a tour stamp"),
        duel: tr("the party duel"),
        games: tr("the Summer Games in progress"),
        hints: tr("the hints"),
        bloopers: tr("the bloopers"),
        season: tr("the Season in progress"),
        seasons: tr("the Season’s record"),
        have: tr("the unlocks"),
        studio: tr("the studio"),
    };
    return Array.from(new Set(bad.map((w) => NAMES[w.split(".")[0]] ?? tr("a detail"))));
}

export class Save {
    public data: SaveData;
    /** Something the player should be told about their save (the first menu shows it, once). */
    public notice: SaveNotice | null = null;
    /** The file belongs to a newer version of the game: never write over it. */
    private _locked = false;
    /** Display settings found in an older save (this machine takes them over). */
    public display: Partial<MachineData> | undefined;
    /** The last text that was read or written and known to be sound. */
    private _sound: string | null = null;

    constructor(private readonly _store: Store = new BrowserStore()) {
        this.data = defaults();
        const raw = this._store.read(KEY);
        const got = raw === null ? null : readSave(raw);
        if (got && "newer" in got) {
            this._locked = true;
            this.notice = { kind: "newer", version: got.newer };
            return;
        }
        if (got) {
            this.data = got.data;
            this.display = got.display;
            if (got.bad.length) {
                this._setAside(raw!);
                this.notice = { kind: "repaired", what: describe(got.bad) };
            } else this._sound = raw;
            this._migrate();
            return;
        }
        // nothing readable in the main slot: the previous copy, if there is one
        const copy = this._store.read(PREVIOUS);
        const old = copy === null ? null : readSave(copy);
        if (raw === null && copy === null) return; // a first launch
        if (raw !== null) this._setAside(raw);
        if (old && !("newer" in old)) {
            this.data = old.data;
            this.notice = { kind: "recovered", at: null };
            if (old.bad.length) this._setAside(copy!);
            else this._sound = copy;
            this._migrate();
            this.write();
        } else {
            if (copy !== null) this._setAside(copy);
            this.notice = { kind: "lost" };
        }
    }

    /** Keeps text that could not be (fully) read under a slot of its own, once. */
    private _setAside(raw: string): void {
        const kept = this._store.slots().filter((s) => s.startsWith(DAMAGED));
        if (kept.some((s) => this._store.read(s) === raw)) return;
        this._store.write(`${DAMAGED}${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}-${kept.length + 1}`, raw);
    }

    /**
     * Plays on with a copy of the career, and saves nothing, until the function this returns is called:
     * then everything is as it was. For when the game plays itself.
     */
    public rehearse(): () => void {
        const { data, _locked } = this;
        this.data = structuredClone(data);
        this._locked = true;
        return () => {
            this.data = data;
            this._locked = _locked;
        };
    }

    /** Can this session's progress be saved at all? */
    public get locked(): boolean {
        return this._locked;
    }

    /** The save as a file the player can keep, or carry to another computer. */
    public exportText(): string {
        return JSON.stringify({ podiumParty: "save", game: __PP_VERSION__, exported: new Date().toISOString(), data: this.data }, null, 1);
    }

    /** Reads a file made by `exportText` (or a raw save) without using it yet. */
    public inspect(textIn: string): { data: SaveData; bad: string[] } | { error: "newer" | "unreadable" } {
        const got = readSave(textIn);
        if (!got) return { error: "unreadable" };
        if ("newer" in got) return { error: "newer" };
        return got;
    }

    /**
     * What somebody did in the demo, ready to carry on from: null if there is no demo here, or nothing was
     * done in it. Its three-event Games and its shorter circuit stay behind; everything else comes along.
     */
    public fromDemo(): SaveData | null {
        const text = __PP_DEMO__ ? null : this._store.read(DEMO_KEY);
        const got = text === null ? null : readSave(text);
        if (!got || "newer" in got || !got.data.career.events) return null;
        const fresh = defaults();
        return { ...got.data, games: null, championships: fresh.championships, circuit: { ...fresh.circuit, streak: got.data.circuit.streak } };
    }

    /** A career nobody has started. The settings are about the person and the room, so they stay. */
    public blank(): SaveData {
        return { ...defaults(), settings: this.data.settings };
    }

    /** Replaces everything with an inspected save. What was there is kept in a slot of its own. */
    public adopt(data: SaveData): void {
        const now = this._store.read(KEY);
        if (now !== null) this._store.write(BEFORE_IMPORT, now);
        this.data = data;
        this._locked = false;
        this.notice = null;
        this._migrate();
        this.write();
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
        return [d.profile, d.profile2, d.profile3, d.profile4].some((p) => p.name === rec.name && p.nation === rec.nation);
    }

    /**
     * Writes the save. The last sound text moves to the previous slot first, so whatever happens to
     * the main one (a power cut, a full disk) there is a whole copy to go back to.
     */
    public write(): void {
        if (this._locked) return;
        const next = JSON.stringify(this.data);
        if (next === this._sound) return;
        if (this._sound !== null) this._store.write(PREVIOUS, this._sound);
        if (this._store.write(KEY, next)) this._sound = next;
        else if (!this.notice) this.notice = { kind: "unwritable" };
    }

    /** The store said yes and found out later that it could not (a file on a full disk). */
    public couldNotWrite(): void {
        this._sound = null;
        this.notice ??= { kind: "unwritable" };
    }

    public get nation() {
        return nationByCode(this.data.profile.nation);
    }

    /** Current game record for an event (seeded with real-world-like marks). */
    public record(id: EventId): RecordEntry {
        // not to be translated
        return this.data.records[id] ?? { value: EVENT_INFOS[id].record, name: "World Record", nation: "", date: 0 };
    }

    /** Returns true if `value` beat the game record (and stores it). */
    public submitRecord(id: EventId, value: number, name: string, nation: string, assist?: string): boolean {
        const info = EVENT_INFOS[id];
        if (!isBetter(info, value, this.record(id).value)) return false;
        this.data.records[id] = { value, name, nation, date: Date.now(), assist };
        this.write();
        return true;
    }

    // ---------------------------------------------------------------- bloopers
    /** How many of the bloopers there are have been seen. */
    public get bloopers(): number {
        return this.data.bloopers.filter(isBlooper).length;
    }

    /** Somebody has gone wrong in this way. True the first time. */
    public sawBlooper(id: BlooperId): boolean {
        if (this.data.bloopers.includes(id)) return false;
        this.data.bloopers.push(id);
        this.write();
        return true;
    }

    // ---------------------------------------------------------------- coach's notes & stars
    public hasNote(id: EventId, note: string): boolean {
        return !!this.data.notes[id]?.includes(note);
    }

    /** Player 1's best race, to run against. */
    public ghost(id: EventId): Ghost | null {
        const g = this.data.ghosts[id];
        return g ? unpackGhost(id, g.run, g.mark, null) : null;
    }

    /** Keeps a race if it is the best one yet, which the personal best may not be: that can have had help. */
    public keepGhost(id: EventId, at: readonly number[]): void {
        const mark = at[at.length - 1];
        if (!GHOSTLY.includes(id) || (this.ghost(id) && this.data.ghosts[id]!.mark <= mark)) return;
        this.data.ghosts[id] = { mark, run: packGhost(at, this.profile(1).appearance) };
        this.write();
    }

    /** Whether the coach has nothing left to say about an event: then Babs has a list. */
    public listed(id: EventId): boolean {
        return NOTES[id].every((n) => this.hasNote(id, n.id));
    }

    /** What there is still to do in an event, and what has been done: the coach's three, or Babs's. */
    public goals(id: EventId): { babs: boolean; notes: (Note & { done: boolean })[] } {
        const babs = this.listed(id);
        const done = (babs ? this.data.ticks : this.data.notes)[id] ?? [];
        return { babs, notes: (babs ? LIST : NOTES)[id].map((n) => ({ ...n, done: done.includes(n.id) })) };
    }

    public get ticks(): number {
        return Object.values(this.data.ticks).reduce((n, l) => n + (l?.length ?? 0), 0);
    }

    public get stars(): number {
        return Object.values(this.data.notes).reduce((n, l) => n + (l?.length ?? 0), 0);
    }

    /** Whether something has been earned. Things that were never locked are not in the table. */
    public unlocked(id: string): boolean {
        const u = unlockById(id);
        return !u || got(this.data, u);
    }

    /** What has been earned and not mentioned yet, a few at a time: the rest keep until next time. */
    public claim(most = 2): Unlock[] {
        const fresh = UNLOCKS.filter((u) => !this.data.have.includes(u.id) && got(this.data, u)).slice(0, most);
        if (fresh.length) {
            this.data.have.push(...fresh.map((u) => u.id));
            this.write();
        }
        return fresh;
    }

    /** Checks an outcome against what was asked for as it began; returns what was done for the first time. */
    public earnNotes(o: EventOutcome): Note[] {
        const { babs, notes } = this.goals(o.eventId);
        const earned = notes.filter((n) => {
            try {
                return !n.done && n.check(o);
            } catch {
                return false;
            }
        });
        if (earned.length) {
            (this.data[babs ? "ticks" : "notes"][o.eventId] ??= []).push(...earned.map((n) => n.id));
            this.write();
        }
        return earned;
    }

    /** Who sits in a seat: seat 1 is the owner of this save, the others are its guests. */
    public profile(player: Seat = 1): Profile {
        const d = this.data;
        return [d.profile, d.profile2, d.profile3, d.profile4][player - 1];
    }

    /** A player's personal bests (each on their own profile). */
    public pbs(player: Seat = 1): Partial<Record<EventId, number>> {
        const d = this.data;
        return [d.personalBests, d.personalBests2, d.personalBests3, d.personalBests4][player - 1];
    }

    /** A player's head-to-head records against the named rivals. */
    public rivals(player: Seat = 1): Tally {
        const d = this.data;
        return [d.rivalry, d.rivalry2, d.rivalry3, d.rivalry4][player - 1];
    }

    /**
     * Updates each human's head-to-head against the named rivals in an outcome, on their own
     * profile, and when two play, the duel between them.
     */
    public recordRivalry(o: EventOutcome): void {
        const place = (r: { value: number; rank: number }) => (isFinite(r.value) ? r.rank : 99);
        const humans = o.rows.filter((r) => r.competitor.isPlayer);
        for (const me of humans) {
            const mine = place(me);
            const book = this.rivals(me.competitor.playerIndex ?? 1);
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
        const p1 = humans.find((r) => (r.competitor.playerIndex ?? 1) === 1);
        const p2 = humans.find((r) => r.competitor.playerIndex === 2);
        if (humans.length === 2 && p1 && p2 && place(p1) !== place(p2)) {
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

    public submitPB(id: EventId, value: number, player: Seat = 1): boolean {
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
