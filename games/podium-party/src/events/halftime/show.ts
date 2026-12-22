import type { Seat } from "../../core/input";
import { SEATS } from "../../core/input";
import { Vector3 } from "../../engine/babylon";
import type { Athlete } from "../../characters/athlete";
import type { Game } from "../../game/game";
import { shortName } from "../../game/nations";
import { HALF_TIME, type Competitor, type RoundLine, type ShowOutcome } from "../../game/types";
import { roundBoard, roundCard } from "../../ui/halftime";
import { Stage, type Tagged } from "../stage";
import { MascotDash } from "./mascotDash";
import type { Round } from "./round";
import { SackRace } from "./sackRace";
import { TugOfWar } from "./tugOfWar";
import { loud, t } from "../../text/t";

/** Everyone on the sofa, and enough of the regulars to fill the lanes and both ends of a rope. */
export function castOf(game: Game): Competitor[] {
    const humans = game.humans();
    return [...humans, ...game.makeOpponents(6 - humans.length)];
}

const LANES = 4;

/**
 * The Half-time Show: Mascot Dash, Tug of War and Sack Race, one after another without leaving the grass.
 * It is only ever for a party, nothing in it is a record, and the points go on tonight's score.
 */
export class HalfTimeShow extends Stage<ShowOutcome> {
    private readonly _rounds: Round[] = [];
    private _round: Round | null = null;
    private readonly _points = [0, 0, 0, 0, 0];

    constructor(game: Game, field: Competitor[]) {
        super(game, HALF_TIME.name, field);
        const racers = field.slice(0, LANES);
        this._rounds.push(new MascotDash(this, racers));
        if (!__PP_DEMO__) this._rounds.push(new TugOfWar(this, field), new SackRace(this, racers));
    }

    // (the rounds are written the way the events are, so they need the same words)
    declare public readonly game: Game;
    public override ath(c: Competitor): Athlete {
        return super.ath(c);
    }
    public override wait(seconds: number, real = false): Promise<void> {
        return super.wait(seconds, real);
    }
    public override until(cond: () => boolean): Promise<void> {
        return super.until(cond);
    }

    public override get together(): boolean {
        return true;
    }

    public override tagged(): readonly Tagged[] {
        return this._round?.tagged() ?? [];
    }

    protected setup(): void {
        for (const r of this._rounds) r.build();
        this._enter(this._rounds[0]);
    }

    private _enter(round: Round): void {
        const g = this.game;
        g.hideAllAthletes();
        for (const c of this.field) this.ath(c).reset();
        this._round = round;
        g.stadium.turf.setEvent(round.id);
        round.stage();
    }

    protected async script(): Promise<void> {
        const g = this.game;
        const out: ShowOutcome["rounds"] = [];
        g.hud.badge({ ...HALF_TIME, id: "halfTime" }, t("Round 1 of {n}", { n: this._rounds.length }));
        g.audio.applause(2.5, 0.8);
        for (const [i, round] of this._rounds.entries()) {
            if (i) {
                await g.ui.fadeOut();
                this._enter(round);
                g.ui.fadeIn();
            }
            g.hud.badge({ ...HALF_TIME, id: "halfTime" }, t("Round {i} of {n}", { i: i + 1, n: this._rounds.length }));
            await this._introduce(round, i + 1);
            const lines = await round.play();
            for (const l of lines) this._points[l.seat] += l.points;
            out.push({ id: round.id, name: round.name, lines });
            await this._settle(round, lines);
            round.strike();
        }
        g.hud.clear();
        this.complete({ rounds: out });
    }

    private async _introduce(round: Round, no: number): Promise<void> {
        const g = this.game;
        if (g.brisk) return;
        const seats = SEATS.slice(0, g.players);
        g.hud.custom("round", roundCard(no, this._rounds.length, round.name, round.idea, round.cues, seats));
        g.audio.fanfare("short");
        const [ray, babs] = g.commentary.pick([...round.opening]);
        g.commentary.exchange(ray, babs, 2.6);
        await this._read(5.2);
        g.hud.custom("round", null);
    }

    /** Long enough to read, or until somebody has. */
    private async _read(seconds: number): Promise<void> {
        const g = this.game;
        let t = 0;
        await this.until(() => {
            t += g.realDt;
            const pressed = g.input.pressed("confirm") || seatsPressed(g);
            return t > seconds || (t > 0.9 && pressed);
        });
        g.input.resetMash();
    }

    /** The best of what went wrong, once more and slower, and then the damage. */
    private async _settle(round: Round, lines: RoundLine[]): Promise<void> {
        const g = this.game;
        const m = round.moment;
        if (m) {
            const a = this.ath(m.who);
            await g.replay.play({ focus: a, title: m.label, sub: m.sub, from: Math.max(0, m.at - 1.3), to: m.at + 1.9, only: loud(m.label), ...round.shoot(m.who), reel: { event: "halfTime", score: 1.5 + m.score } });
        } else g.replay.cancel();
        if (g.brisk) return;
        const who = (s: Seat) => shortName(g.seatProfile(s).name);
        g.hud.custom("round", roundBoard(round.name, lines, this._points, who));
        g.audio.select();
        await this._read(4.2);
        g.hud.custom("round", null);
    }

    protected tick(dt: number): void {
        this._round?.tick(dt);
    }

    public override afterPose(): void {
        this._round?.afterPose();
    }

    public dispose(): void {
        for (const r of this._rounds) r.dispose();
        for (const c of this.field) {
            const a = this.ath(c);
            a.bank = 0;
            a.hold = null;
            a.groundY = 0;
            a.setVisible(false);
        }
        this.game.stadium.turf.setEvent(null);
    }
}

/** Has anybody on the sofa pressed their action button? */
export const seatsPressed = (g: Game): boolean => SEATS.slice(0, g.players).some((s) => g.controlsOf(s).pressed("action"));

/** The middle of a few places at once. */
export const middle = (at: readonly Vector3[]): Vector3 => at.reduce((p, a) => p.addInPlace(a), new Vector3()).scaleInPlace(1 / Math.max(1, at.length));
