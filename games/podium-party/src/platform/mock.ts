import type { Board, Placing, Services } from "./services";

const NAMES = ["Marmalade", "Tin Whistle", "Aunt Doreen", "Left Sock", "The Vicar", "Pip"];

/** A stand-in for Steam inside a page (test builds: `?steam=mock`). It remembers everything it is told. */
export class MockServices implements Services {
    public readonly name = "mock";
    public readonly player = "Player One";
    public readonly language = "english";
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
        if (!mine) return [];
        const step = Math.max(1, Math.abs(mine.score) * 0.013);
        const all = NAMES.map((name, i) => ({ rank: 0, name, score: Math.round(mine.score + (i - 2.5) * step), me: false, details: [] as number[] }));
        all.push({ rank: 0, name: this.player, score: mine.score, me: true, details: mine.details });
        all.sort((x, y) => (b.lowest ? x.score - y.score : y.score - x.score));
        return all.map((e, i) => ({ ...e, rank: i + 1 }));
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
