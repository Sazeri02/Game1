import { packGhost } from "./ghosts";
import { platform } from "../platform";
import { eventBoard, toScore } from "../platform/services";
import { ICONS, icon, pictogram } from "../ui/icons";
import { h } from "../ui/ui";
import "../ui/honours.css";
import { HONOURS, earnedBy, type Achievement, type AchievementId, type StatId } from "./achievements";
import type { Game } from "./game";
import { CIRCUIT_MEDALS, circuitTotal, possible } from "./circuitRules";
import { RIVALS } from "./rivals";
import { EVENT_INFOS, EVENT_ORDER, type EventOutcome } from "./types";
import { t } from "../text/t";

const byId = new Map<string, Achievement>(HONOURS.map((a) => [a.id, a]));
/** Steam asks that a demo has no achievements. They wait in the save, and the full game hands them over. */
const tell = (id: string) => (__PP_DEMO__ ? undefined : platform.services?.unlock(id));

export const honourMark = (a: Achievement): HTMLElement => (a.mark in ICONS ? icon(ICONS[a.mark as keyof typeof ICONS]) : pictogram(a.mark as never, "ico"));

/**
 * Awards the honours, once each. They live in the player's own save, so they are there with or
 * without Steam; when there is a Steam, it is told, and told again at every start in case it missed one.
 */
export class Honours {
    /** Waiting to be shown: never during an event. */
    private readonly _queue: Achievement[] = [];
    private _shown = 0;

    constructor(private readonly _game: Game) {
        this._lookBack();
        for (const id of Object.keys(this._board)) if (byId.has(id)) tell(id);
        this._tell();
    }

    private get _board(): Record<string, number> {
        return this._game.save.data.honours;
    }

    public has(id: string): boolean {
        return id in this._board;
    }

    public get count(): number {
        return HONOURS.filter((a) => this.has(a.id)).length;
    }

    public award(id: AchievementId): void {
        if (this.has(id) || !byId.has(id)) return;
        this._board[id] = Date.now();
        this._game.save.write();
        tell(id);
        this._queue.push(byId.get(id)!);
    }

    /** Judges a finished event. Call it once its stars are in the book. */
    public event(o: EventOutcome): void {
        const g = this._game;
        g.save.data.career.events++;
        const book = g.save.pbs(1);
        for (const id of earnedBy({ o, party: g.party, wet: g.wet, stars: g.save.data.notes[o.eventId]?.length ?? 0, marks: EVENT_ORDER.filter((e) => book[e] !== undefined).length, events: EVENT_ORDER.length, better: !!o.stats.better })) this.award(id);
        g.save.write();
        this._tell();
    }

    /** A Summer Games has ended, `won` if a player topped the table. */
    public games(won: boolean): void {
        this.award("GAMES_DONE");
        if (won) this.award("GAMES_WON");
        const { difficulty } = this._game.save.data.settings;
        if (won && (difficulty === "hard" || difficulty === "legend")) this.award("GAMES_WON_HARD");
        this._tell();
    }

    /** A Season has got to the end of its Games. */
    public season(won: boolean): void {
        this.award("SEASON_DONE");
        this.games(won);
        if (won) this.award("SEASON_WON");
    }

    /** The mark goes up on the world's board, if there is one and nothing was helping. */
    public async post(o: EventOutcome): Promise<{ rank: number; before: number; improved: boolean } | null> {
        const me = o.playerRow;
        if (!platform.services || !me || !isFinite(me.value) || me.assist || !possible(o.eventId, me.value)) return null;
        return platform.services.submit(eventBoard(o.eventId, EVENT_INFOS[o.eventId].better === "low"), toScore(me.value), [["easy", "normal", "hard", "legend"].indexOf(this._game.difficulty), this._game.wet ? 1 : 0, ...(o.trace ? packGhost(o.trace, this._game.save.profile(1).appearance) : [])]);
    }

    /** What an older save, or one from the browser, had already earned before there was a board. */
    private _lookBack(): void {
        const { save } = this._game;
        const d = save.data;
        const past: [AchievementId, boolean][] = [
            ["FIRST_EVENT", Object.keys(d.personalBests).length > 0],
            ["FIRST_MEDAL", d.medals.gold + d.medals.silver + d.medals.bronze > 0],
            ["FIRST_GOLD", d.medals.gold > 0],
            ["COACH_STAR", save.stars > 0],
            ["THREE_STARS", Object.values(d.notes).some((n) => (n?.length ?? 0) >= 3)],
            ["ALL_EVENTS", EVENT_ORDER.every((e) => d.personalBests[e] !== undefined)],
            ["PARTY", save.duelTotal.p1 + save.duelTotal.p2 > 0],
            ["SIX_METRES", (d.personalBests.poleVault ?? 0) >= 5.999],
            ["GAMES_WON", d.championships.won > 0],
            ["GAMES_DONE", d.championships.won > 0],
            ["TOUR_WIN", Object.keys(d.tour).length > 0],
            ["CIRCUIT_DONE", d.circuit.completed > 0],
            ["CIRCUIT_GOLD", d.circuit.record >= CIRCUIT_MEDALS[2]],
        ];
        let news = false;
        for (const [id, yes] of past) if (yes && byId.has(id) && !this.has(id)) ((this._board[id] = Date.now()), (news = true));
        if (news) save.write();
    }

    /** Steam's own copy of the numbers. */
    private _tell(): void {
        const service = platform.services;
        if (!service || __PP_DEMO__) return;
        const d = this._game.save.data;
        const now: Record<StatId, number> = {
            events_finished: d.career.events,
            golds: d.medals.gold,
            stars: this._game.save.stars,
            games_won: d.championships.won,
            rivals_stamped: RIVALS.filter((r) => d.tour[r.id]).length,
            circuit_best: Math.max(d.circuit.record, circuitTotal(d.circuit)),
        };
        for (const [id, value] of Object.entries(now)) service.stat(id, value);
    }

    /** After an import: a different career, with its own board. */
    public refresh(): void {
        this._queue.length = 0;
        this._lookBack();
        for (const id of Object.keys(this._board)) if (byId.has(id)) tell(id);
        this._tell();
    }

    /** Shows what has been won, one slip at a time, once nobody is competing. */
    public update(dt: number): void {
        this._shown -= dt;
        if (!this._queue.length || this._shown > 0 || this._game.competing) return;
        const a = this._queue.shift()!;
        this._shown = 3.6;
        const slip = h("div", { class: "honour-slip", role: "status" }, honourMark(a), h("div", {}, h("small", {}, t("On the honours board")), h("strong", {}, a.name), h("span", {}, a.what)));
        this._game.ui.root.append(slip);
        this._game.audio.perfect();
        this._game.fx.later(3.4, () => slip.remove());
    }
}
