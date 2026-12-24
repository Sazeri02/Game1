import { query } from "../debug";
import { TIERS, circuitTotal, packCard, ruleOf, targetMark, weekScore } from "../game/circuitRules";
import { HAIR_STYLES } from "../characters/appearance";
import { packGhost, unpackGhost } from "../game/ghosts";
import type { EventId } from "../game/types";
import type { Board, Placing, Services } from "./services";

const NAMES = ["Marmalade", "Tin Whistle", "Aunt Doreen", "Left Sock", "The Vicar", "Pip"];

/** A stand-in for Steam inside a page (test builds: `?steam=mock`). It remembers everything it is told. */
export class MockServices implements Services {
    public readonly name = "mock";
    public readonly player = "Player One";
    public readonly language = query("steamlang") ?? "english";
    public readonly deck: boolean;
    public readonly unlocked: string[] = [];
    public readonly stats: Record<string, number> = {};
    public status: { status: string; tokens: Record<string, string> } | null = null;
    public readonly marks: Record<string, { score: number; details: number[] }> = {};
    public keyboards = 0;
    public invites = 0;
    public visits = 0;

    constructor(deck = false) {
        this.deck = deck;
    }

    public unlock(id: string): void {
        if (!this.unlocked.includes(id)) this.unlocked.push(id);
    }

    public stat(id: string, value: number): void {
        this.stats[id] = value;
    }

    public presence(status: string | null, tokens: Record<string, string> = {}): void {
        this.status = status === null ? null : { status, tokens };
    }

    private _list(b: Board): Placing[] {
        const mine = this.marks[b.name];
        const card = /^(?:daily|demo)_\d+_(week_)?(\d+)$/.exec(b.name);
        if (card) return this._circuit(Number(card[2]), !!card[1], mine);
        if (!mine) return [];
        const step = Math.max(1, Math.abs(mine.score) * 0.013);
        const all = NAMES.map((name, i) => ({ rank: 0, name, score: Math.round(mine.score + (i - 2.5) * step), me: false, details: [] as number[] }));
        // ...each of them having run the player's race, a little faster or slower
        const id = b.name.replace(/^(?:best|demo)_/, "") as EventId;
        const run = unpackGhost(id, mine.details.slice(2), mine.score / 1000, null);
        if (run) all.forEach((e, i) => (e.details = [1, 0, ...packGhost(run.at.map((x) => (x * e.score) / mine.score), { hairStyle: HAIR_STYLES[(i * 3) % HAIR_STYLES.length], height: 0.95 + i * 0.02, build: i / 5 })]));
        all.push({ rank: 0, name: this.player, score: mine.score, me: true, details: mine.details });
        all.sort((x, y) => (b.lowest ? x.score - y.score : y.score - x.score));
        return all.map((e, i) => ({ ...e, rank: i + 1 }));
    }

    /** A day's circuit, or a week's, as the others got on: one of them with a score nobody could have. */
    private _circuit(n: number, week: boolean, mine?: { score: number; details: number[] }): Placing[] {
        const all = NAMES.map((name, i) => {
            if (week) {
                const days = Array.from({ length: 7 }, (_, d) => ((d * 5 + i * 3) % 4 ? 480 + ((d * 137 + i * 211) % 900) : 0));
                return { rank: 0, name, score: i === 4 ? 99_999 : weekScore(days), me: false, details: days };
            }
            const double = ruleOf(n).noDouble ? -1 : i % 3;
            const legs = [0, 1, 2].map((leg) => {
                const tier = TIERS[(i + leg) % 3];
                const met = (i * 2 + leg) % 5 !== 0;
                return { tier, boost: leg === double, mark: met ? targetMark(n, leg, tier) : null };
            });
            return { rank: 0, name, score: i === 4 ? 99_999 : circuitTotal({ day: n, legs }), me: false, details: packCard({ legs }) };
        });
        if (mine) all.push({ rank: 0, name: this.player, score: mine.score, me: true, details: mine.details });
        return all.sort((x, y) => y.score - x.score).map((e, i) => ({ ...e, rank: i + 1 }));
    }

    public async submit(b: Board, score: number, details: number[] = []): Promise<{ rank: number; before: number; improved: boolean } | null> {
        const old = this.marks[b.name];
        const before = old ? this._list(b).find((e) => e.me)!.rank : 0;
        const improved = !old || (b.lowest ? score < old.score : score > old.score);
        if (improved) this.marks[b.name] = { score, details };
        return { rank: this._list(b).find((e) => e.me)!.rank, before, improved };
    }

    public async scores(b: Board, which: "top" | "around" | "friends", count: number): Promise<Placing[] | null> {
        return this._list(b).filter((e) => which !== "friends" || e.me || e.rank % 2 === 1).slice(0, count);
    }

    public async keyboard(): Promise<boolean> {
        this.keyboards++;
        return this.deck;
    }

    public async store(): Promise<boolean> {
        this.visits++;
        return true;
    }

    public async invite(): Promise<boolean> {
        this.invites++;
        return true;
    }
}
