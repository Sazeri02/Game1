import type { Game } from "./game";
import { nationByCode, type Nation } from "./nations";
import { rivalById } from "./rivals";
import type { GamesCheckpoint } from "./save";
import type { MoodName } from "../world/mood";
import { SEATS, type Seat } from "../core/input";
import { EVENT_INFOS, EVENT_ORDER, type Competitor, type Difficulty, type EventId, type EventOutcome } from "./types";
import { t } from "../text/t";

export interface MedalRow {
    nation: Nation;
    /** Nation name, or "Player 1 · Nation" in a party's Games. */
    label: string;
    gold: number;
    silver: number;
    bronze: number;
    isPlayer: boolean;
    /** The seat of a human's row (0 for a nation of rivals). */
    player: 0 | Seat;
    /** Placing points (8 for a win down to 1 for eighth): breaks ties on medals. */
    points: number;
}

/** A programme runs from the afternoon into the night. */
export function hourOf(index: number, of: number): MoodName {
    const fraction = index / Math.max(1, of - 1);
    return fraction < 0.4 ? "day" : fraction < 0.75 ? "dusk" : "night";
}

/** Two showers, never on the opening event and never back to back: a front, then a second one. */
function forecast(events: EventId[]): EventId[] {
    const open = events.filter((id, i) => i > 0 && EVENT_INFOS[id].venue === "stadium");
    const first = open[Math.floor(Math.random() * open.length)];
    const apart = open.filter((id) => Math.abs(events.indexOf(id) - events.indexOf(first)) > 1);
    return apart.length ? [first, apart[Math.floor(Math.random() * apart.length)]] : [first];
}

/**
 * "Summer Games" mode: the same 8 athletes compete across every event for a medal table. In a
 * party's Games every human is in the field and each gets their own row on the table.
 */
export class Championship {
    public readonly field: Competitor[];
    public readonly party: boolean;
    /** the seats taking part */
    public readonly humans: readonly Seat[];
    public readonly events: EventId[] = EVENT_ORDER.slice();
    public readonly results = new Map<EventId, EventOutcome>();
    public index = 0;
    /** The forecast: two of the stadium events are run in the rain. */
    public readonly showers: EventId[] = [];
    /** The programme: finals run from the afternoon into the night. */
    public timeOf(index: number): MoodName {
        return hourOf(index, this.events.length);
    }

    /** The closing highlight reel has run. */
    public reelShown = false;

    /** `season`: the Games at the end of one, with the field that earned it and the strength it is run at. */
    constructor(game: Game, from?: GamesCheckpoint | null, public readonly season?: { field: Competitor[]; level: Difficulty }) {
        this.party = from ? from.party : game.party;
        if (from) {
            // a Games resumed from its checkpoint: the same field, the results so far
            this.field = from.field.map((s) => ({ id: s.id, name: s.name, nation: nationByCode(s.nation), appearance: s.appearance, isPlayer: s.isPlayer, skill: s.skill, playerIndex: s.playerIndex, rival: s.rival ? rivalById(s.rival) : undefined }));
            if (Array.isArray(from.events) && from.events.length) this.events.splice(0, this.events.length, ...from.events);
            const byId = new Map(this.field.map((c) => [c.id, c]));
            for (const r of from.results) {
                const rows = r.rows.filter((x) => byId.has(x.id)).map((x) => ({ competitor: byId.get(x.id)!, value: x.value ?? NaN, display: x.display, note: x.note, rank: x.rank, assist: x.assist }));
                const playerRow = rows.find((x) => x.competitor.isPlayer && (x.competitor.playerIndex ?? 1) === 1);
                this.results.set(r.eventId, { eventId: r.eventId, rows, playerRow, newRecord: r.newRecord, personalBest: r.personalBest, stats: {} });
            }
            this.index = Math.min(this.events.length, from.results.length);
            this.showers.push(...(from.showers ?? []).filter((id) => this.events.includes(id)));
        } else {
            this.showers.push(...forecast(this.events));
            this.field = season?.field ?? game.makeField();
        }
        this.humans = SEATS.slice(0, Math.max(1, this.field.filter((c) => c.isPlayer).length));
    }

    /** The Games as it stands, for the save: written after every result. */
    public checkpoint(game: Game): GamesCheckpoint {
        return {
            party: this.party,
            difficulty: this.season?.level ?? game.save.data.settings.difficulty,
            events: this.events.slice(),
            field: this.field.map((c) => ({ id: c.id, name: c.name, nation: c.nation.code, appearance: c.appearance, isPlayer: c.isPlayer, skill: c.skill, playerIndex: c.playerIndex, rival: c.rival?.id })),
            results: this.events
                .filter((id) => this.results.has(id))
                .map((id) => {
                    const o = this.results.get(id)!;
                    return { eventId: id, newRecord: o.newRecord, personalBest: o.personalBest, rows: o.rows.map((r) => ({ id: r.competitor.id, value: isFinite(r.value) ? r.value : null, display: r.display, note: r.note, rank: r.rank, assist: r.assist })) };
                }),
            showers: this.showers.slice(),
            hype: game.hype.snapshot(),
            savedAt: Date.now(),
        };
    }

    /** Medal-table row key: a nation, or each human on their own in a two-player Games. */
    private _key(c: Competitor): string {
        return this.party && c.isPlayer ? `P${c.playerIndex ?? 1}` : c.nation.code;
    }

    public get next(): EventId | null {
        return this.index < this.events.length ? this.events[this.index] : null;
    }

    public get finished(): boolean {
        return this.index >= this.events.length;
    }

    public record(o: EventOutcome): void {
        this.results.set(o.eventId, o);
        this.index++;
    }

    public medalTable(): MedalRow[] {
        const map = new Map<string, MedalRow>();
        for (const c of this.field) {
            const k = this._key(c);
            const player = c.isPlayer ? (c.playerIndex ?? 1) : 0;
            if (!map.has(k)) map.set(k, { nation: c.nation, label: this.party && player ? t("Player {n} · {name}", { n: player, name: c.nation.name }) : c.nation.name, gold: 0, silver: 0, bronze: 0, isPlayer: c.isPlayer, player, points: 0 });
        }
        for (const o of this.results.values()) {
            for (const r of o.rows) {
                if (!isFinite(r.value)) continue;
                const row = map.get(this._key(r.competitor));
                if (!row) continue;
                row.points += Math.max(0, 9 - r.rank);
                if (r.rank === 1) row.gold++;
                else if (r.rank === 2) row.silver++;
                else if (r.rank === 3) row.bronze++;
            }
        }
        return Array.from(map.values()).sort((a, b) => b.gold - a.gold || b.silver - a.silver || b.bronze - a.bronze || b.points - a.points || (a.isPlayer ? -1 : 1));
    }

    /** A human's result row in an event (player 1 unless asked). */
    public row(id: EventId, player = 1) {
        return this.results.get(id)?.rows.find((r) => r.competitor.isPlayer && (r.competitor.playerIndex ?? 1) === player);
    }

    /** Medal a player won in an event (if any). */
    public playerMedal(id: EventId, player = 1): "gold" | "silver" | "bronze" | null {
        const r = this.row(id, player);
        if (!r || !isFinite(r.value)) return null;
        return r.rank === 1 ? "gold" : r.rank === 2 ? "silver" : r.rank === 3 ? "bronze" : null;
    }
}
