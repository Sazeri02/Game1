import type { MoodName } from "../world/mood";
import { hourOf } from "./championship";
import type { Game } from "./game";
import { drawNight, minutes } from "./playlist";
import { EVENT_INFOS, type Competitor, type EventId, type StageId } from "./types";

/**
 * A party night: seven events and the Half-time Show in one running order, the same rivals all evening, and
 * one score (`game.tonight`) with the last event counting double. It ends with a ceremony for the sofa and
 * the highlights. Nothing of it is saved: it is an evening, not a career.
 */
export class PartyNight {
    public readonly stages: StageId[];
    public readonly field: Competitor[];
    /** The one event that gets rained on, some nights. */
    public readonly shower: EventId | null;
    public index = 0;

    constructor(game: Game, last?: PartyNight) {
        this.stages = drawNight(Math.random, last?.stages);
        this.field = game.makeField();
        const open = this.stages.slice(2).filter((id): id is EventId => id !== "halfTime" && EVENT_INFOS[id].venue === "stadium");
        this.shower = Math.random() < 0.6 ? (open[Math.floor(Math.random() * open.length)] ?? null) : null;
    }

    public get next(): StageId | null {
        return this.stages[this.index] ?? null;
    }

    /** The last one, which counts double. */
    public get finale(): boolean {
        return this.index === this.stages.length - 1;
    }

    public get events(): number {
        return this.stages.length - 1;
    }

    public minutes(players: number): number {
        return Math.round(minutes(this.stages, players));
    }

    public timeOf(index: number): MoodName {
        return hourOf(index, this.stages.length);
    }
}
