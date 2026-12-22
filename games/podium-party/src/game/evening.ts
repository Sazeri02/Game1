import type { EventOutcome, ShowOutcome, StageId } from "./types";
import type { Seat } from "../core/input";
import { t } from "../text/t";

/** What one event was worth to somebody on the sofa. */
export interface EveningLine {
    seat: Seat;
    /** 3 for each friend left behind */
    beaten: number;
    /** 3, 2, 1 for a medal against the whole field */
    medal: number;
    /** 2 for the best calls from the sofa while the others were up */
    calls: number;
    /** whatever they won in the Half-time Show */
    show?: number;
    /** the last event of a party night: everything counted twice */
    double?: boolean;
    points: number;
}

export interface EveningEvent {
    event: StageId;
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

    /** `double`: the last event of a party night. */
    public add(o: EventOutcome, double = false): EveningEvent {
        const lines = eveningLines(o.rows, o.calls);
        const e = { event: o.eventId, lines: double ? lines.map((l) => ({ ...l, double, points: l.points * 2 })) : lines };
        this.events.push(e);
        return e;
    }

    /** The Half-time Show: silly, but it goes on the board. */
    public addShow(o: ShowOutcome): EveningEvent {
        const lines = Array.from({ length: this.players }, (_, i) => {
            const seat = (i + 1) as Seat;
            const show = o.rounds.reduce((n, r) => n + (r.lines.find((l) => l.seat === seat)?.points ?? 0), 0);
            return { seat, beaten: 0, medal: 0, calls: 0, show, points: show };
        });
        const e: EveningEvent = { event: "halfTime", lines };
        this.events.push(e);
        return e;
    }

    public total(seat: Seat): number {
        return this.events.reduce((n, e) => n + (e.lines.find((l) => l.seat === seat)?.points ?? 0), 0);
    }

    /**
     * Something nice to say about each of them at the end of the night, no two the same. Whoever is last
     * chooses first: they have earned it.
     */
    public honours(): Map<Seat, string> {
        const sum = (seat: Seat, of: (l: EveningLine) => number) => this.events.reduce((n, e) => n + of(e.lines.find((l) => l.seat === seat)!), 0);
        const first = this.events[0], last = this.events[this.events.length - 1];
        const cards: { name: string; worth: (s: Seat) => number }[] = [
            { name: t("Star of the Half-time Show"), worth: (s) => sum(s, (l) => l.show ?? 0) },
            { name: t("Best eye on the sofa"), worth: (s) => sum(s, (l) => l.calls) },
            { name: t("Most silverware"), worth: (s) => sum(s, (l) => l.medal) },
            { name: t("Strongest finish"), worth: (s) => last?.lines.find((l) => l.seat === s)?.points ?? 0 },
            { name: t("Quickest start"), worth: (s) => first?.lines.find((l) => l.seat === s)?.points ?? 0 },
        ];
        const out = new Map<Seat, string>();
        const table = this.table();
        for (const { seat } of table.slice().reverse()) {
            const best = cards.findIndex((c) => c.worth(seat) > 0 && table.every((o) => c.worth(o.seat) <= c.worth(seat)));
            out.set(seat, best < 0 ? t("Best company") : cards.splice(best, 1)[0].name);
        }
        return out;
    }

    /** Everyone with their total, leaders first. Level scores share a place. */
    public table(): { seat: Seat; points: number; place: number }[] {
        const all = Array.from({ length: this.players }, (_, i) => ({ seat: (i + 1) as Seat, points: this.total((i + 1) as Seat) })).sort((a, b) => b.points - a.points || a.seat - b.seat);
        return all.map((r) => ({ ...r, place: 1 + all.filter((o) => o.points > r.points).length }));
    }
}
