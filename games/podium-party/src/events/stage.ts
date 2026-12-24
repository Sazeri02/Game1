import type { Athlete } from "../characters/athlete";
import type { Controls, Seat } from "../core/input";
import type { TransformNode, Vector3 } from "../engine/babylon";
import type { Game } from "../game/game";
import { flagDataUrl, lastName, shortName } from "../game/nations";
import type { Competitor, EventId } from "../game/types";
import { shown } from "../text/t";

/** Someone to point out: a seat (0: you, playing alone) and where the top of their head is. */
export interface Tagged {
    seat: Seat | 0;
    at: Vector3;
}
const NOBODY: readonly Tagged[] = [];

export class EventAborted extends Error {}

interface Waiter {
    remaining: number;
    cond?: () => boolean;
    resolve: () => void;
    reject: (e: Error) => void;
    real: boolean;
}

/**
 * Anything that takes the stadium over for a while: every sport (events/base.ts) and the Half-time Show.
 * It has a cast, a clock that runs on game time, a script that waits on that clock, and an outcome.
 */
export abstract class Stage<Outcome> {
    protected time = 0;
    private readonly _waiters: Waiter[] = [];
    private _aborted = false;
    private _finished = false;
    /** (typed loosely so that the game can hold any stage at all) */
    private _resolve!: (o: never) => void;
    private _reject!: (e: unknown) => void;
    public readonly done: Promise<Outcome>;
    /** Whatever helped at any point in it: the results say so, once and plainly. */
    public readonly assists = new Set<string>();

    constructor(
        protected readonly game: Game,
        public readonly name: string,
        public readonly field: Competitor[]
    ) {
        this.done = new Promise((res, rej) => {
            this._resolve = res as (o: never) => void;
            this._reject = rej;
        });
    }

    /** Which event it is, if it is one. */
    public get eventId(): EventId | undefined {
        return undefined;
    }

    /** Seconds it has been going. */
    public get age(): number {
        return this.time;
    }

    /** It stays on screen behind its results, but by then the buttons belong to the menu. */
    public get canPause(): boolean {
        return !this._aborted && !this._finished;
    }

    /** The players to point out in the picture this frame, and where the tops of their heads are. */
    public tagged(): readonly Tagged[] {
        return NOBODY;
    }

    /** Everyone competes at once (a race): what happens to one of them must not stop the clock for the rest. */
    public get together(): boolean {
        return false;
    }

    /** What matters is a long way off, so the lens keeps the distance in focus. */
    public get sharp(): boolean {
        return false;
    }

    /** Props that fly: a fast screen draws them between ticks. */
    public get flying(): readonly TransformNode[] {
        return this.game.replay.props;
    }

    protected ath(c: Competitor): Athlete {
        return this.game.athleteFor(c);
    }

    protected flag(c: Competitor): string {
        return flagDataUrl(c.nation, 48, 32);
    }

    protected short(c: Competitor): string {
        return shortName(c.name);
    }

    /** What the caption of a replay calls them. */
    protected captionName(c: Competitor): string {
        const last = lastName(c.name);
        return this.game.party && c.isPlayer && !last.startsWith("Player ") ? `P${c.playerIndex} ${last}` : shown(last);
    }

    /** Is this competitor player 1 (whose stats and notes count)? */
    protected isP1(c: Competitor): boolean {
        return c.isPlayer && (c.playerIndex ?? 1) === 1;
    }

    /** Whose badge to print by a name: nobody's, unless there is more than one of you. */
    protected seatOf(c: Competitor): Seat | undefined {
        return this.game.party ? c.playerIndex : undefined;
    }

    /**
     * A human's turn starts: returns their controls and hands them the on-screen buttons (in a
     * party's turn-based events the one touch screen belongs to whoever is up).
     */
    protected take(c: Competitor): Controls {
        this.game.hud.touchChannel = this.game.party && c.playerIndex ? c.playerIndex : 0;
        return this.game.controls(c);
    }

    /** The prompt strip, in the buttons of whoever is up. `cues` and {cue}s in the text: see ui/glyphs. */
    protected promptFor(c: Competitor, cues: readonly string[], text: string): void {
        this.game.hud.prompt(cues, text, this.game.controls(c).channel);
    }

    /** Puts the props out and the athletes in their places. Then `start`, once all of it is ready to be drawn. */
    public build(): void {
        this.setup();
    }

    public start(): void {
        this.script().catch((e) => this.fail(e));
    }

    /**
     * Something in the event threw. Before the finish it ends the event, and whoever is waiting on
     * `done` gets the real error; after it the result stands, and the error only goes in the log.
     */
    public fail(error: unknown): void {
        if (error instanceof EventAborted || this._aborted) return;
        if (this._finished) this.game.log.report(`${this.name}, after the finish`, error);
        this._reject(error);
        this.abort();
    }

    /** Build props, place athletes. */
    protected abstract setup(): void;
    /** What happens, start to finish. Must end by calling `complete`. */
    protected abstract script(): Promise<void>;
    /** Per-frame gameplay update (game time). */
    protected abstract tick(dt: number): void;
    /** Whatever else goes on at the same time, on the wall clock. */
    protected meanwhile(_realDt: number): void {}
    /** Attach props to the evaluated pose before recording this frame. */
    public afterPose?(): void;
    /** Remove props etc. */
    public abstract dispose(): void;

    /** It is over, and this is what came of it. */
    protected complete(outcome: Outcome): void {
        this._finished = true;
        this._resolve(outcome as never);
    }

    public update(dt: number, realDt: number): void {
        if (this._aborted) return;
        this.time += dt;
        this.tick(dt);
        this.meanwhile(realDt);
        for (let i = this._waiters.length - 1; i >= 0; i--) {
            const w = this._waiters[i];
            w.remaining -= w.real ? realDt : dt;
            if ((w.cond && w.cond()) || (!w.cond && w.remaining <= 0)) {
                this._waiters.splice(i, 1);
                w.resolve();
            }
        }
    }

    protected wait(seconds: number, real = false): Promise<void> {
        if (this._aborted) return Promise.reject(new EventAborted());
        return new Promise((resolve, reject) => this._waiters.push({ remaining: seconds, resolve, reject, real }));
    }

    protected until(cond: () => boolean): Promise<void> {
        if (this._aborted) return Promise.reject(new EventAborted());
        return new Promise((resolve, reject) => this._waiters.push({ remaining: Infinity, cond, resolve, reject, real: false }));
    }

    /** Waits for the player to press action/confirm (or the timeout). */
    protected async waitPress(timeout = Infinity): Promise<void> {
        let t = 0;
        await this.until(() => {
            t += this.game.realDt;
            return this.game.input.pressed("action") || this.game.input.pressed("confirm") || t > timeout;
        });
    }

    public abort(): void {
        if (this._aborted) return;
        this._aborted = true;
        // Release the event's caller as well as the script waiting on its next cue.
        // If it already completed, the outcome stays intact.
        const reason = new EventAborted();
        this._reject(reason);
        for (const w of this._waiters) w.reject(reason);
        this._waiters.length = 0;
    }
}
