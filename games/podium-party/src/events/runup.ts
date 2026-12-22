import { Vector3 } from "../engine/babylon";
import type { Athlete } from "../characters/athlete";
import type { Game } from "../game/game";
import type { Controls } from "../core/input";
import { TONE } from "../ui/tone";
import { StrideRibbon } from "../ui/stride";
import { StrideRunner, WINDOW, type PlantGrade, type StrideEvent } from "./stride";
import { clamp } from "./base";
import { t } from "../text/t";

export type PlantQuality = "perfect" | "good" | "off";

/**
 * A human run-up for the field events: the same feet-are-the-metronome stride as the sprint, with
 * the ribbon on screen, and a way to ask how well the final plant (take-off, block step) was
 * timed against the beat. The owning event keeps position and phase; this owns speed and feel.
 */
export class FieldRunup {
    public readonly stride: StrideRunner;
    public started = false;
    public perfects = 0;
    /**
     * Final steps: each foot strike follows the tap instead of the metronome, so tapping ahead of
     * the beat shortens the stride and behind it lengthens it (steer the take-off foot to the board).
     */
    public micro = false;
    /** clean micro-strides taken (good or perfect) */
    public microSteps = 0;
    public onMicro: ((n: number, grade: PlantGrade) => void) | null = null;
    /** every graded foot strike (the javelin counts its crossovers with it) */
    public onPlant: ((grade: PlantGrade) => void) | null = null;
    private readonly _ribbon: StrideRibbon;
    private _phase0 = 0;
    private _lastFoot = 0;

    constructor(
        private readonly _game: Game,
        private readonly _a: Athlete,
        maxSpeed: number,
        /** whose feet these are: in a party, only that player's keys run the run-up */
        private readonly _ctl: Controls
    ) {
        this.stride = new StrideRunner(maxSpeed, _ctl.bot);
        this._ribbon = new StrideRibbon({ leanGauge: false });
        _game.hud.custom("stride1", this._ribbon.el);
    }

    public get speed(): number {
        return this.stride.speed;
    }

    /** True when a first tap (or the bot) should start the run. */
    public wantsStart(): boolean {
        const i = this._ctl;
        return i.bot || i.pressed("left") || i.pressed("right");
    }

    public begin(): void {
        if (this.started) return;
        this.started = true;
        this.stride.begin();
        // whole half-cycles only: the run clip's feet strike at phase 0 and 0.5, so they land on the beat
        this._phase0 = this._ctl.pressed("right") && !this._ctl.pressed("left") ? 0.5 : 0;
    }

    /** Advance the stride. The action button is the take-off / throw here, so there is no lean on a runway. */
    public update(dt: number): number {
        const g = this._game;
        const i = this._ctl;
        const st = this.stride;
        st.window = g.hype.window;
        st.lag = g.lag;
        const a = this._a;
        const tapL = !i.bot && i.pressed("left");
        const tapR = !i.bot && i.pressed("right");
        const evs = st.update(dt, { left: tapL, right: tapR, lean: false }, { leanAllowed: false });
        for (const e of evs) this._on(e);
        this._ribbon.update(dt, st, t("{n} km/h", { n: (st.speed * 3.6).toFixed(0) }));
        g.hud.litKey("left", i.down("left"), i.channel);
        g.hud.litKey("right", i.down("right"), i.channel);
        // the feet land on the beat, so the animation is driven by the stride itself
        if (st.tumbling <= 0) {
            a.anim.params.phase = this._phase0 + (st.steps - 1) / 2;
            a.anim.params.strideDistance = (2 * st.speed * g.hype.speed) / st.cadence;
            a.anim.params.drive = 0.35 * clamp(1 - st.speed / 8, 0, 1);
            a.anim.params.wobble = 0;
            a.play("run", { fade: 0.2 });
        } else {
            a.play("stumble", { fade: 0.1 });
        }
        a.effort = clamp((st.speed / 10) * (0.4 + 0.6 * st.eff), 0, 1);
        if (a.expression !== "effort" && st.speed > 2) a.setExpression("effort");
        // the strike sound is scheduled on the audio clock for the beat itself (zero latency)
        if (st.tumbling <= 0) {
            const n = Math.floor(st.steps) + 1;
            const v = 0.6 + (st.speed / 12) * 0.6;
            g.beat(`runup:${n}`, (n - st.steps) / st.cadence, (at) => g.audio.step(v, at));
        }
        const foot = Math.floor(a.anim.params.phase * 2);
        if (foot !== this._lastFoot) {
            this._lastFoot = foot;
            if (g.wet || st.speed < 7) g.fx.burst("dust", new Vector3(a.position.x - 0.2, 0.05, a.position.z), 3, 0.1, 0.6);
        }
        // SHOWTIME carries you down the runway: +3 %
        return st.speed * g.hype.speed;
    }

    /** How well was a press right now timed against the foot strike? */
    public judge(): { quality: PlantQuality; err: number } {
        const st = this.stride;
        // the beat they were looking at, on a screen that shows it late
        const seen = st.steps - st.lag * st.cadence;
        const err = (seen - Math.round(seen)) / st.cadence;
        const w = Math.abs(err);
        const hype = this._game.hype.window;
        const quality: PlantQuality = w <= WINDOW.perfect * hype ? "perfect" : w <= WINDOW.good * hype ? "good" : "off";
        return { quality, err };
    }

    private _on(e: StrideEvent): void {
        const g = this._game;
        switch (e.kind) {
            case "plant":
                this._ribbon.result(e.beat, e.grade as PlantGrade, e.err);
                g.rumble.play(e.grade === "perfect" || e.grade === "good" ? "step" : "scuff", this._ctl.channel);
                if (e.foot) this.onPlant?.(e.grade);
                if (this.micro && e.foot && (e.grade === "perfect" || e.grade === "good" || e.grade === "early" || e.grade === "late")) {
                    // the foot comes down when you tap: re-phase the metronome to it
                    this.stride.steps -= e.err * this.stride.cadence * 0.9;
                    if (e.grade === "perfect" || e.grade === "good") this.microSteps++;
                    this.onMicro?.(this.microSteps, e.grade);
                }
                if (e.grade === "perfect") this.perfects++;
                if (e.grade === "miss" || e.grade === "double") g.audio.step(0.18);
                break;
            case "groove":
                if (e.on) {
                    g.hud.popup(t("In the groove!"), 50, 70, TONE.great);
                    g.hype.add(0.4);
                }
                break;
        }
    }

    /** A gauge row on the ribbon (the board finder). */
    public get ribbon(): StrideRibbon {
        return this._ribbon;
    }

    public dispose(): void {
        this._game.hud.custom("stride1", null);
    }
}
