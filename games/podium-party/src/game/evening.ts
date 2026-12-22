import type { EventId, EventOutcome } from "./types";
import type { Seat } from "../core/input";

/** What one event was worth to somebody on the sofa. */
export interface EveningLine {
    seat: Seat;
    /** 3 for each friend left behind */
    beaten: number;
    /** 3, 2, 1 for a medal against the whole field */
    medal: number;
    /** 2 for the best calls from the sofa while the others were up */
    calls: number;
    points: number;
}

export interface EveningEvent {
    event: EventId;
    lines: EveningLine[];
}

/**
 * What an event was worth: three points for every friend you beat (one for a dead heat), a little more for
 * a medal against the rest of the field, and two for the best eye on the sofa. `calls` is how many
 * attempts each seat called correctly, by seat number.
 */
export function eveningLines(rows: EventOutcome["rows"], calls: readonly number[] = []): EveningLine[] {
    const humans = rows.filter((r) => r.competitor.isPlayer);
    const bestEye = Math.max(0, ...calls);
    return humans
        .map((r) => {
            const seat = r.competitor.playerIndex ?? 1;
            const placed = isFinite(r.value);
            const beaten = !placed ? 0 : humans.reduce((n, o) => n + (o === r ? 0 : !isFinite(o.value) || o.rank > r.rank ? 3 : o.rank === r.rank ? 1 : 0), 0);
            const medal = placed && r.rank <= 3 ? 4 - r.rank : 0;
            const eye = bestEye > 0 && (calls[seat] ?? 0) === bestEye ? 2 : 0;
            return { seat, beaten, medal, calls: eye, points: beaten + medal + eye };
        })
        .sort((a, b) => a.seat - b.seat);
}

/** Tonight's running score between the people on this sofa. Kept while they stay, and never saved. */
export class Evening {
    public readonly events: EveningEvent[] = [];

    constructor(public readonly players: number) {}

    public add(o: EventOutcome): EveningEvent {
        const e = { event: o.eventId, lines: eveningLines(o.rows, o.calls) };
        this.events.push(e);
        return e;
    }

    public total(seat: Seat): number {
        return this.events.reduce((n, e) => n + (e.lines.find((l) => l.seat === seat)?.points ?? 0), 0);
    }

    /** Everyone with their total, leaders first. Level scores share a place. */
    public table(): { seat: Seat; points: number; place: number }[] {
        const all = Array.from({ length: this.players }, (_, i) => ({ seat: (i + 1) as Seat, points: this.total((i + 1) as Seat) })).sort((a, b) => b.points - a.points || a.seat - b.seat);
        return all.map((r) => ({ ...r, place: 1 + all.filter((o) => o.points > r.points).length }));
    }
}
