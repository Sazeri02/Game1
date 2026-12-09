import type { Game } from "./game";
import type { Nation } from "./nations";
import { EVENT_ORDER, type Competitor, type EventId, type EventOutcome } from "./types";

export interface MedalRow {
    nation: Nation;
    /** Nation name, or "Player 1 · Nation" in a two-player Games. */
    label: string;
    gold: number;
    silver: number;
    bronze: number;
    isPlayer: boolean;
    /** 1 or 2 for a human's row (0 for a nation of rivals). */
    player: number;
    /** Placing points (8 for a win down to 1 for eighth): breaks ties on medals. */
    points: number;
}

/**
 * "Summer Games" mode: the same 8 athletes compete across every event for a medal table. In a
 * two-player Games both humans are in the field and each gets their own row on the table.
 */
export class Championship {
    public readonly field: Competitor[];
    public readonly party: boolean;
    public readonly events: EventId[] = EVENT_ORDER.slice();
    public readonly results = new Map<EventId, EventOutcome>();
    public index = 0;
    /** The closing highlight reel has run. */
    public reelShown = false;

    constructor(game: Game) {
        this.party = game.party;
        this.field = this.party ? [game.playerCompetitor(), game.player2Competitor(), ...game.makeOpponents(6)] : [game.playerCompetitor(), ...game.makeOpponents(7)];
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
            if (!map.has(k)) map.set(k, { nation: c.nation, label: this.party && player ? `Player ${player} · ${c.nation.name}` : c.nation.name, gold: 0, silver: 0, bronze: 0, isPlayer: c.isPlayer, player, points: 0 });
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
