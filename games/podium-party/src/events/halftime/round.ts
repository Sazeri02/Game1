import type { TransformNode, Vector3 } from "../../engine/babylon";
import type { Game } from "../../game/game";
import type { Competitor, RoundId, RoundLine } from "../../game/types";
import type { Tagged } from "../stage";
import type { HalfTimeShow } from "./show";
import { loud } from "../../text/t";

/** Something worth showing twice. */
export interface Moment {
    /** What it says on the replay. */
    label: string;
    sub: string;
    who: Competitor;
    /** When, in the take. */
    at: number;
    score: number;
}

/** One of the three rounds: about half a minute, one idea, and nothing to be proud of afterwards. */
export abstract class Round {
    public abstract readonly id: RoundId;
    public abstract readonly name: string;
    /** The one thing to know. */
    public abstract readonly idea: string;
    /** What everybody presses. */
    public abstract readonly cues: readonly string[];
    /** The booth, before and after. */
    public abstract readonly opening: readonly (readonly [string, string])[];
    protected readonly game: Game;
    /** The best thing to have gone wrong. */
    public moment: Moment | null = null;

    constructor(
        protected readonly show: HalfTimeShow,
        /** Who is in it. */
        protected readonly cast: Competitor[]
    ) {
        this.game = show.game;
    }

    /** Builds what it needs, out of sight. */
    public abstract build(): void;
    /** Props out, athletes in their places, camera on them. */
    public abstract stage(): void;
    /** Runs it, from the off to the last of them home. */
    public abstract play(): Promise<RoundLine[]>;
    public abstract tick(dt: number): void;
    public afterPose(): void {}
    public tagged(): readonly Tagged[] {
        return [];
    }
    /** Everything in the picture besides the athletes, moving or not: the highlights are shown when the rest has gone. */
    public get props(): TransformNode[] {
        return [];
    }
    /** Where to put the camera to see something happen to somebody again. */
    public shoot(_who: Competitor): { side?: Vector3; dist: number } {
        return { dist: 7 };
    }
    /** Clears its own things off the screen and out of the stadium. */
    public abstract strike(): void;
    public abstract dispose(): void;

    /** Something has gone wrong in public: the noise, the booth, and a place in the replay if it beats what is there. */
    protected oops(who: Competitor, label: string, sub: string, lines: readonly string[], noise: Parameters<Game["audio"]["comic"]>[0], score: number, shot: { at?: number; hold?: number; core?: number } = {}): void {
        const g = this.game;
        g.audio.comic(noise);
        g.replay.mark(loud(label), { cam: "close", slow: 0.4, hold: 1.5, core: 0.9, ...shot, fx: () => g.audio.comic(noise) });
        if (!who.isPlayer) return;
        const cm = g.commentary;
        cm.say(cm.pick([...lines]).replaceAll("{name}", cm.name(who)), 3, 2.8);
        if (!this.moment || score > this.moment.score) this.moment = { label, sub, who, at: g.replay.time, score };
    }
}
