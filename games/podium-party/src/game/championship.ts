import type { Game } from "./game";
import type { Nation } from "./nations";
import { EVENT_ORDER, type Competitor, type EventId, type EventOutcome } from "./types";

export interface MedalRow {
    nation: Nation;
    gold: number;
    silver: number;
    bronze: number;
    isPlayer: boolean;
}

/** "Summer Games" mode: the same 8 athletes compete across every event for a medal table. */
export class Championship {
    public readonly field: Competitor[];
    public readonly events: EventId[] = EVENT_ORDER.slice();
    public readonly results = new Map<EventId, EventOutcome>();
    public index = 0;
    /** The closing highlight reel has run. */
    public reelShown = false;

    constructor(game: Game) {
        this.field = [game.playerCompetitor(), ...game.makeOpponents(7)];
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
            if (!map.has(c.nation.code)) map.set(c.nation.code, { nation: c.nation, gold: 0, silver: 0, bronze: 0, isPlayer: c.isPlayer });
        }
        for (const o of this.results.values()) {
            for (const r of o.rows) {
                if (!isFinite(r.value)) continue;
                const row = map.get(r.competitor.nation.code)!;
                if (r.rank === 1) row.gold++;
                else if (r.rank === 2) row.silver++;
                else if (r.rank === 3) row.bronze++;
            }
        }
        return Array.from(map.values()).sort((a, b) => b.gold - a.gold || b.silver - a.silver || b.bronze - a.bronze || (a.isPlayer ? -1 : 1));
    }

    /** Medal the player won in an event (if any). */
    public playerMedal(id: EventId): "gold" | "silver" | "bronze" | null {
        const o = this.results.get(id);
        const r = o?.playerRow;
        if (!r || !isFinite(r.value)) return null;
        return r.rank === 1 ? "gold" : r.rank === 2 ? "silver" : r.rank === 3 ? "bronze" : null;
    }
}
