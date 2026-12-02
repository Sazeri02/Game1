import { shortName } from "./nations";
import type { Game } from "./game";
import type { Competitor } from "./types";

/**
 * The broadcast's voice: short caption lines reacting to what actually happens - who got the start,
 * who's coming late, a foul, a photo finish - in the words of a period TV commentator. Rivals are
 * called by their surname or nickname, so their personas show up while you play, not just in menus.
 *
 * Lines have a priority; a new line only replaces the current one if it matters at least as much
 * or the current one has been up long enough to read.
 */
export class Commentary {
    private _until = 0;
    private _priority = 0;
    private _clock = 0;
    private _last = "";

    constructor(private readonly _game: Game) {}

    public update(realDt: number): void {
        this._clock += realDt;
        if (this._until && this._clock > this._until) {
            this._until = 0;
            this._priority = 0;
            this._game.hud.caption(null);
        }
    }

    /** Shows a line. `hold` in seconds; higher `priority` wins over a line still on screen. */
    public say(text: string, priority = 1, hold = 2.6): void {
        if (!text || text === this._last) return;
        const busy = this._until && this._clock < this._until - hold * 0.45;
        if (busy && priority < this._priority) return;
        this._last = text;
        this._priority = priority;
        this._until = this._clock + hold;
        this._game.hud.caption(text);
    }

    public clear(): void {
        this._until = 0;
        this._priority = 0;
        this._last = "";
        this._game.hud.caption(null);
    }

    /** How the commentator refers to someone. */
    public name(c: Competitor): string {
        if (c.isPlayer) {
            if (/^Player (One|Two)$/.test(c.name)) return this._game.party ? `Player ${c.playerIndex}` : c.nation.name;
            return shortName(c.name).split(" ").slice(1).join(" ") || c.name;
        }
        return c.name.split(" ").slice(1).join(" ") || c.name;
    }

    /** Name or nickname, mixed up so it doesn't get repetitive. */
    public call(c: Competitor): string {
        if (c.rival && Math.random() < 0.45) return c.rival.nickname;
        return this.name(c);
    }

    public pick(lines: string[]): string {
        return lines[Math.floor(Math.random() * lines.length)];
    }
}
