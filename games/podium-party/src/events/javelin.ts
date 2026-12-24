import { slipAt } from "../game/hands";
import { chance } from "../core/chance";
import { CreateCylinder, CreatePlane, Mesh, Quaternion, Vector3 } from "../engine/babylon";
import { Streamer } from "../core/fx";
import { toonMaterial } from "../engine/toon";
import type { Athlete } from "../characters/athlete";
import { flagDataUrl } from "../game/nations";
import type { BlooperId } from "../game/bloopers";
import type { Competitor } from "../game/types";
import { hex } from "../world/geo";
import { EVENTS_LAYOUT } from "../world/layout";
import { buildJavelin } from "../world/props";
import { clamp, difficultyFactor, noise, runStrideLength } from "./base";
import { FieldRunup } from "./runup";
import { FieldEvent } from "./fieldBase";
import { fieldTracking } from "./fieldCamera";
import { FieldLines } from "../world/broadcast";
import { TONE } from "../ui/tone";
import { trait } from "../game/rivals";
import { AERO, AeroGauge } from "../ui/aero";
import { say, tn, tr } from "../text/t";

const D2R = Math.PI / 180;
/** Aerodynamics: lift and induced drag per (m/s)^2, and the stall ramp (degrees). */
const LIFT = 0.007;
const DRAG = 0.03;
const STALL = [12, 16] as const;
/** The spear's own trim: let go of the controls and it settles nose-down. */
const TRIM = -1.5;
/**
 * Crossover: the zone (m before the line) where withdrawing the javelin is worth it. A clean run-up
 * strides about 2.55 m, so from 13 m four crossover steps and a legal block always fit (from 11 m a
 * good tapper only ever reached three).
 */
const CROSS = { from: 13, to: 6.5 } as const;
/**
 * Test bot: the block must go down at least this far (m) from the line, so the windup and release
 * carry the thrower up to it but not over (the release fouls with a foot past the line).
 */
const BOT_BLOCK_ROOM = 2.6;

const JV = EVENTS_LAYOUT.javelin;
const ARC_CX = JV.lineX - JV.arcRadius;
const TIME_SQUEEZE = 2.2; // flight plays faster than real physics (same range)
/** Wind along the throw for one attempt (m/s, + tail). */
const windDraw = (wet: boolean): number => (chance() * 2 - 1) * (wet ? 3.2 : 2.4);

interface Throw {
    c: Competitor;
    a: Athlete;
    phase: "wait" | "run" | "windup" | "release" | "flight" | "stuck" | "done";
    x: number;
    speed: number;
    t: number;
    angle: number;
    targetAngle: number;
    foul: boolean;
    vmax: number;
    throwAt: number;
    pos: Vector3;
    vel: Vector3;
    mark: number;
    wobble: number;
    lastFoot: number;
    pitch: number;
    runup: FieldRunup | null;
    /** crossover: withdrawn and stepping sideways, where it began (m to the line), clean steps */
    cross: boolean;
    crossFrom: number;
    crossSteps: number;
    /** test bot: block on this frame (set on the beat of its last crossover step) */
    botBlock: boolean;
    /** wind along the throw (m/s, + tail), gust phase; angle of attack (deg) and whether it stalled */
    wind: number;
    gust: number;
    alpha: number;
    stalled: boolean;
    stalls: number;
    /** how this one is going wrong, how long since (s), and how far a flat one has left to skid (m/s) */
    oops: BlooperId | null;
    oopsT: number;
    skid: number;
}

export class Javelin extends FieldEvent {
    protected override liveDrill = { title: say("CROSSOVER AND BLOCK"), coach: say("Withdraw, cross over on the beat, then block on the beat. We stop at the release and measure the block.") };
    private _throw: Throw | null = null;
    private _runup: FieldRunup | null = null;
    private readonly _javelin: Mesh;
    private readonly _props: Mesh[] = [];
    protected override replayLines = {
        ok: [say("Watch the block, then the hand. Everything comes through the arm."), say("Spear's-eye view of that one."), say("Another look at the release. That's textbook, or close to it."), say("And away it goes, one more time.")],
        foul: [say("Over the line. The replay doesn't lie."), say("The arc is lovely; the foot is not."), say("Let's see how far past the line that was."), say("Right, that's a foul in high definition.")],
    };
    private _slow = false;
    private _trail: Streamer | null = null;
    private _aero: AeroGauge | null = null;

    constructor(...args: ConstructorParameters<typeof FieldEvent>) {
        super(...args);
        this._javelin = buildJavelin(this.game.scene);
        this._javelin.rotationQuaternion = Quaternion.Identity();
        this.game.renderer.addShadowCaster(this._javelin);
        this._javelin.setEnabled(false);
        const SECTOR = ((28.96 / 2) * Math.PI) / 180;
        const arc = (r: number, a: number) => new Vector3(ARC_CX + Math.cos(a) * r, 0.05, JV.z + Math.sin(a) * r);
        this.lines = new FieldLines(this.game.scene, {
            width: 0.45,
            points: (d) => Array.from({ length: 25 }, (_, i) => arc(JV.arcRadius + d, -SECTOR + (2 * SECTOR * i) / 24)),
            label: (d) => ({ pos: arc(JV.arcRadius + d, -SECTOR - 0.035).add(new Vector3(0, 1.7, 0)), size: 1.5 }),
        });
    }

    protected setup(): void {
        this.placeBench();
        for (const s of this.game.stadium.screens) this.game.stadium.drawScreen(s, say("JAVELIN"), say("FINAL"), this.info.color);
    }

    protected benchPosition(i: number): { pos: Vector3; heading: number } {
        return { pos: new Vector3(JV.runwayStartX + 2 + (i % 4) * 1.1, 0, JV.z - 4.5 - Math.floor(i / 4) * 1.2), heading: 0.4 };
    }

    public dispose(): void {
        this.game.renderer.removeShadowCaster(this._javelin);
        this._javelin.dispose();
        this._trail?.dispose();
        this.disposeField();
        for (const p of this._props) p.dispose();
        this.game.hud.speedlines(0);
        this._runup?.dispose();
        for (const c of this.field) this.ath(c).anim.overlay("carry", null, { fade: 0 });
    }

    protected simulate(c: Competitor): number {
        const nerve = trait(c, "nerve");
        if (chance() < (0.07 + 0.08 * (1 - c.skill)) * (1 - 0.5 * nerve)) return NaN;
        // the same wind draw as a live attempt. Fitted from the live rival steer and aero: a
        // headwind lifts the spear a little, a tailwind costs more the faster the thrower
        const wind = windDraw(this.game.wet);
        return Math.max(55, 71 + 19 * c.skill + difficultyFactor(this.game) * 3 - wind * (0.05 + 0.25 * c.skill) + noise() * 3.5 * (1 - 0.35 * nerve));
    }

    protected async script(): Promise<void> {
        const g = this.game;
        g.cam.shot({ position: new Vector3(JV.lineX - 6, 4, JV.z + 12), target: new Vector3(JV.lineX + 20, 0, JV.z), fov: 0.85 }, true);
        g.hud.badge(this.info, this.goes(say("Final · 3 attempts"), say("Final · 1 attempt")));
        await this.showIntro();
        await this.runRounds();
        await this.wait(0.6);
        await this.celebrateWinner("celebrateAirplane", say("JAVELIN RESULTS"));
        this.finishField();
    }

    protected async attempt(c: Competitor, _showcase: boolean): Promise<number> {
        const g = this.game;
        const a = this.ath(c);
        const startX = JV.lineX - 24;
        a.teleport(new Vector3(startX, 0, JV.z), Math.PI / 2);
        a.play("ready", { fade: 0.2 });
        a.anim.overlay("carry", "javelinCarry", { mask: "upper", ik: "armR", fade: 0.3 });
        a.setExpression("determined");
        this._runup?.dispose();
        this._runup = null;
        g.input.resetMash();
        g.input.consumeMash();
        this._slow = false;
        this._javelin.setEnabled(true);
        const t: Throw = {
            c,
            a,
            phase: "wait",
            x: startX,
            speed: 0,
            t: 0,
            angle: 0,
            targetAngle: 39 + noise() * (3 + 7 * (1 - c.skill)) * (1 - 0.35 * trait(c, "nerve")),
            foul: false,
            vmax: 8.4 + 1.5 * c.skill + difficultyFactor(g) * 0.2,
            throwAt: JV.lineX - 4.2 - chance() * 1.5,
            pos: new Vector3(),
            vel: new Vector3(),
            mark: NaN,
            wobble: 0,
            lastFoot: 0,
            pitch: 0.15,
            runup: null,
            cross: false,
            crossFrom: 0,
            crossSteps: 0,
            botBlock: false,
            wind: windDraw(this.game.wet),
            gust: chance() * 6,
            alpha: 0,
            stalled: false,
            stalls: 0,
            oops: null,
            oopsT: 0,
            skid: 0,
        };
        this._throw = t;
        g.hud.lowerThird("", flagDataUrl(c.nation, 66, 44), c.name, this.attemptNote(c, this.round));
        g.cam.follow(() => this._shot(t), true, 4, 6);
        if (c.isPlayer) {
            this._aero = new AeroGauge();
            g.hud.custom("aero", this._aero.el);
            this._aero.update(t.wind, null, false);
            const runup = (this._runup = new FieldRunup(g, a, 10, this.take(c)));
            runup.onPlant = (grade) => {
                if (!t.cross || t.phase !== "run") return;
                if (grade === "perfect" || grade === "good") {
                    t.crossSteps++;
                    g.hud.popup(say("Cross {n}", { n: t.crossSteps }), 50, 66, TONE.good);
                    g.audio.blip(0.9 + t.crossSteps * 0.12);
                } else g.hud.popup(say("Stumbled cross"), 50, 66, TONE.warn);
                // the test bot plays it like a skilled thrower: the block goes down on the beat of the
                // fourth crossover, or of the last one that still leaves room to throw before the line
                if (runup.stride.bot) {
                    const st = runup.stride;
                    const step = st.speed / Math.max(1, st.cadence);
                    const nextBeat = JV.lineX - t.x - step;
                    if (t.crossSteps >= 4 || nextBeat < BOT_BLOCK_ROOM) t.botBlock = true;
                    // and it plants the block step itself with care, as a thrower does
                    else if (t.crossSteps >= 3 || nextBeat - step < BOT_BLOCK_ROOM) st.focus = true;
                }
            };
            this.promptFor(c, ["left", "right"], tr("Tap on the beat to run up"));
            g.hud.touch(["l", "r", "a"], say("THROW"));
            await this.until(() => runup.wantsStart());
            t.runup = runup;
            runup.begin();
            g.replay.begin([a], [this._javelin]);
        } else {
            await this.wait(1.2);
        }
        g.hud.hideLowerThird();
        t.phase = "run";
        await this.until(() => t.phase === "done");
        a.anim.overlay("carry", null, { fade: 0.2 });
        g.hud.hideGauge();
        g.hud.hideMeter();
        g.hud.touch(null);
        g.hud.custom("aero", null);
        this._aero = null;
        this._runup?.dispose();
        this._runup = null;
        return t.mark;
    }

    private _shot(t: Throw): { position: Vector3; target: Vector3; fov: number } {
        if (t.oops && t.oops !== "wormBurner" && (t.phase === "flight" || t.phase === "stuck")) {
            // never mind the spear: stay with the thrower
            const x = t.a.position.x;
            return t.oops === "moonshot"
                ? { position: new Vector3(x + 4.6, 1.5, JV.z + 8.4), target: new Vector3(x + 2.6, 1.75, JV.z), fov: 0.74 }
                : { position: new Vector3(x + 2.9, 1.5, JV.z + 4.9), target: new Vector3(x + 0.55, 1.25, JV.z), fov: 0.68 };
        }
        if (t.phase === "flight" || t.phase === "stuck") {
            const p = t.pos;
            if (t.phase === "stuck") return { position: new Vector3(p.x - 3.5, 1.6, p.z + 4.5), target: new Vector3(p.x, 0.6, p.z), fov: 0.65 };
            if (t.t < 0.3) return this._releaseShot(t.a.position.x);
            return fieldTracking(p, t.vel.y, 1.05);
        }
        const x = t.a.position.x;
        const k = clamp(t.speed / 10, 0, 1);
        if (t.phase === "windup" || t.phase === "release") return this._releaseShot(x);
        // Start close on the athlete, then open a view of the runway and line.
        const wide = clamp(k + (t.cross ? 0.12 : 0), 0, 1);
        return {
            position: new Vector3(x + 2.8 + wide, 2.05 + 0.38 * wide, JV.z + 3.5 + 1.47 * wide),
            target: new Vector3(x + 0.34 + 1.99 * wide, 0.96 + 0.08 * wide, JV.z),
            fov: 0.62 + wide * 0.16,
        };
    }

    private _releaseShot(x: number): { position: Vector3; target: Vector3; fov: number } {
        return { position: new Vector3(x + 1.6, 2.17, JV.z + 4.7), target: new Vector3(x + 1.07, 1.09, JV.z), fov: 0.68 };
    }

    protected tick(dt: number): void {
        const t = this._throw;
        if (!t) return;
        const g = this.game;
        const a = t.a;
        const isP = t.c.isPlayer;
        t.t += dt;
        // the javelin follows the hand until it is released
        if (t.phase === "wait" || t.phase === "run" || t.phase === "windup") {
            const hand = a.worldPos("gripR");
            const pitch = t.phase === "windup" ? (Math.max(t.angle, 15) * Math.PI) / 180 : t.cross ? 0.08 : 0.12;
            t.pitch = pitch;
            this._javelin.position.copyFrom(hand);
            // withdrawn for the crossover the spear lies along the throwing side, clear of the head
            Quaternion.RotationYawPitchRollToRef(t.cross && t.phase === "run" ? 0.24 : 0, 0, pitch, this._javelin.rotationQuaternion!);
        }
        switch (t.phase) {
            case "run": {
                if (isP) {
                    t.speed = this._runup!.update(dt);
                    g.hud.speedlines((t.speed - 8) / 2.5);
                    const toLine = JV.lineX - t.x;
                    const ctl = g.controls(t.c);
                    if (!t.cross && toLine < CROSS.from + 3) this.promptFor(t.c, ["action"], toLine > CROSS.from ? say("Withdraw for the crossover in {n} m", { n: (toLine - CROSS.from).toFixed(1) }) : toLine > CROSS.to ? tr("WITHDRAW! Crossover steps") : tr("Too late to cross: block now!"));
                    else if (t.cross) this.promptFor(t.c, ["left", "right", "action"], say("Crossover on the beat, block before the line: {n} m", { n: toLine.toFixed(1) }));
                    const press = ctl.pressed("action");
                    // the bot withdraws as soon as it may (more crossover steps), and blocks on a beat
                    // (see onPlant), or at the last moment that still leaves room to throw
                    const bot = ctl.bot;
                    const botCross = bot && !t.cross && toLine <= CROSS.from;
                    if ((press || botCross) && !t.cross && toLine > CROSS.to) this._withdraw(t, toLine);
                    else if (press || (bot && (t.botBlock || t.x + t.speed * dt > JV.lineX - BOT_BLOCK_ROOM))) this._windup(t);
                    if (t.cross) {
                        // crossovers are side-on: a touch slower than running, the javelin drawn right back
                        this._runup!.stride.speed *= Math.exp(-dt * 0.09);
                        a.heading += (Math.PI / 2 - 0.6 - a.heading) * (1 - Math.exp(-dt * 8));
                    }
                } else {
                    t.speed = t.vmax * (1 - Math.exp(-t.t / 1.1));
                    if (t.x + t.speed * dt >= t.throwAt) {
                        t.x = t.throwAt;
                        this._windup(t);
                    }
                }
                t.x += t.speed * dt;
                a.position.x = t.x;
                if (!isP) {
                    a.anim.params.strideDistance = runStrideLength(t.speed);
                    a.anim.params.drive = 0;
                    a.anim.params.wobble = 0;
                    a.anim.params.phase += (t.speed * dt) / a.anim.params.strideDistance;
                }
                a.anim.params.speed = clamp(t.speed / 11, 0, 0.85);
                if (!isP && t.phase === "run") a.play("run", { fade: 0.2 });
                if (t.phase === "run" && t.x > JV.lineX + 0.3) {
                    t.foul = true;
                    if (isP) this.verdict = say("ran over the line before the throw");
                    this._windup(t);
                }
                break;
            }
            case "windup": {
                // crossover steps decelerating; hold to raise the angle
                const ctl = isP ? g.controls(t.c) : null;
                const holding = ctl ? ctl.held || (ctl.bot && t.angle < 39 + 80 * slipAt(`angle:${this.round}`, 1, 1)) : t.angle < t.targetAngle;
                // the needle runs in real time (slow motion doesn't slow it) but holds while the
                // world is frozen on the deciding frame, so the run-up can't keep its speed through it
                if (holding && dt > 0) t.angle = Math.min(75, t.angle + g.realDt * 80);
                g.hud.gauge(t.angle, 40, 5 * g.hype.window);
                t.speed *= Math.exp(-dt * 0.6);
                t.x += t.speed * 0.5 * dt;
                a.anim.params.phase += t.speed * 0.5 * dt / 2.45;
                a.position.x = t.x;
                // freeze the clip in the withdrawal pose while aiming
                if (a.anim.time > 0.22) a.play("javelinThrow", { speed: 0 });
                if (!holding || t.angle >= 75) {
                    t.phase = "release";
                    t.t = 0;
                    g.setTimeScale(1);
                    a.play("javelinThrow", { speed: 1.25 });
                    a.anim.overlay("carry", null, { fade: 0.05 });
                    g.audio.whoosh(1.3, 0.4);
                    a.setExpression("grit");
                    a.effort = 1;
                }
                break;
            }
            case "release": {
                t.x += t.speed * 0.4 * dt;
                a.anim.params.phase += t.speed * 0.4 * dt / 2.45;
                a.position.x = t.x;
                const hand = a.worldPos("gripR");
                this._javelin.position.copyFrom(hand);
                if (a.anim.time >= 0.42) this._release(t, hand);
                break;
            }
            case "flight": {
                this._steer(t, dt);
                const steps = Math.max(2, Math.ceil((dt * TIME_SQUEEZE) / 0.01));
                const h = (dt * TIME_SQUEEZE) / steps;
                for (let i = 0; i < steps; i++) {
                    t.gust += h;
                    this._aeroStep(t, h);
                    t.vel.y -= 9.81 * h;
                    t.pos.addInPlace(t.vel.scale(h));
                }
                // the spear points where it is pitched, not just along its path
                const pitch = Math.atan2(t.vel.y, t.vel.x) + t.alpha * D2R;
                this._javelin.position.copyFrom(t.pos);
                Quaternion.RotationYawPitchRollToRef(0, 0, pitch, this._javelin.rotationQuaternion!);
                if (!this._slow && t.pos.y < 6 && t.vel.y < 0) {
                    this._slow = true;
                    g.slowMo(0.3, 0.6);
                }
                if (!t.foul) this.trackLines(Math.hypot(t.pos.x - ARC_CX, t.pos.z - JV.z) - JV.arcRadius, t.pos);
                if (t.pos.y <= 0.35 && t.vel.y < 0) this._land(t, pitch);
                break;
            }
            case "stuck": {
                t.wobble *= Math.exp(-dt * 3);
                if (t.oops === "wormBurner") {
                    // flat along the grass, mowing as it goes
                    t.skid *= Math.exp(-dt * 1.7);
                    t.pos.x += t.skid * dt;
                    t.pitch *= Math.exp(-dt * 14);
                    this._javelin.position.copyFrom(t.pos);
                    if (t.skid > 0.8 && Math.floor(t.t * 22) !== Math.floor((t.t - dt) * 22)) g.fx.burst("grass", new Vector3(t.pos.x + 1.2, 0.05, t.pos.z), 7, 0.2, 0.9);
                    Quaternion.RotationYawPitchRollToRef(0.05 * Math.sin(t.t * 21) * Math.min(1, t.skid / 4), 0, t.pitch, this._javelin.rotationQuaternion!);
                    if (t.t > 2.8) t.phase = "done";
                    break;
                }
                const pitch = t.pitch + Math.sin(t.t * 40) * t.wobble;
                Quaternion.RotationYawPitchRollToRef(0, 0, pitch, this._javelin.rotationQuaternion!);
                if (t.t > 2.8) t.phase = "done";
                break;
            }
        }
        if (t.oops && t.oops !== "wormBurner") return this._comeuppance(t, dt);
        // the thrower watches the flight
        if ((t.phase === "flight" || t.phase === "stuck") && a.anim.done) {
            a.play("watch", { fade: 0.4 });
        }
    }

    /** The thrower's side of a throw gone wrong: over the line with the arms going, or underneath it. */
    private _comeuppance(t: Throw, dt: number): void {
        const g = this.game;
        // (nobody is reading the wind now)
        if (!t.oopsT) g.hud.custom("aero", null);
        const a = t.a;
        const was = t.oopsT;
        t.oopsT += dt;
        const at = (when: number) => was < when && t.oopsT >= when;
        if (t.oops === "teeter") {
            if (at(0.32)) {
                a.play("windmill", { fade: 0.12 });
                a.setExpression("shock");
                this.mishap("teeter", t.c, { cam: "close", slow: 0.45, hold: 2.4, core: 1.6 });
            }
            a.anim.params.amount = clamp((t.oopsT - 0.6) / 0.9, 0, 1);
            if (at(1.55)) {
                a.play("bellySlide", { fade: 0.12, restart: true });
                a.setExpression("wince", 1.2, "sad");
                g.audio.comic("splat");
                g.audio.aww();
                g.fx.burst("dust", new Vector3(a.position.x + 0.8, 0.05, a.position.z), 10, 0.3);
                g.replay.mark(say("AND DOWN"), { more: true, cam: "lead", slow: 0.4, fx: () => g.audio.comic("splat") });
            }
            if (t.oopsT > 1.55) a.position.x += 1.1 * Math.exp(-(t.oopsT - 1.55) * 4) * dt;
            return;
        }
        // straight up: watch it go, think about it, get down
        if (at(0.35)) {
            a.play("watch", { fade: 0.3 });
            a.setExpression("surprised");
        }
        if (at(0.85)) {
            a.play("duck", { fade: 0.12 });
            a.setExpression("shock");
            this.mishap("moonshot", t.c, { cam: "tele", slow: 0.5, hold: 2.2, core: 1.4 });
        }
    }

    /** Withdraw: the javelin goes back and the crossover steps begin. */
    private _withdraw(t: Throw, toLine: number): void {
        const g = this.game;
        t.cross = true;
        t.crossFrom = toLine;
        t.crossSteps = 0;
        g.audio.whoosh(0.7, 0.15);
        g.hud.popup(toLine > CROSS.from ? say("Withdrew early") : say("Withdraw!"), 50, 70, toLine > CROSS.from ? TONE.warn : TONE.good);
        t.a.anim.overlay("carry", "javelinThrow", { mask: "upper", ik: "armR", fade: 0.12, speed: 0 });
    }

    private _windup(t: Throw): void {
        const g = this.game;
        t.phase = "windup";
        t.t = 0;
        t.angle = 10;
        t.a.anim.params.strideDistance = 2.45;
        t.a.anim.params.speed = Math.min(0.55, t.speed / 20);
        t.a.play("javelinThrow", { fade: 0.15, restart: true });
        // the block: the last foot plants on the beat and the run turns into the throw. A flat plant
        // leaves you throwing with the arm alone.
        const plant = t.runup?.judge();
        t.a.heading = Math.PI / 2;
        if (t.c.isPlayer && !t.foul) {
            // the crossover turns the run into a throw: clean cross steps carry the speed into the
            // block; withdrawing too early bleeds it, not crossing at all leaves the hips square
            if (t.cross) {
                const q = Math.min(4, t.crossSteps) / 4;
                t.speed *= 1 + 0.07 * q - (t.crossFrom > CROSS.from ? 0.03 : 0);
                g.hud.popup(q >= 0.75 ? tn(t.crossSteps, say("{n} CROSSOVER!"), say("{n} CROSSOVERS!")) : tn(t.crossSteps, "{n} crossover", "{n} crossovers"), 50, 54, q >= 0.75 ? TONE.great : TONE.good);
                if (q >= 0.75) this.credit(t.c, 0.4, "crossovers");
            } else {
                t.speed *= 0.94;
                g.hud.popup(say("No crossover"), 50, 54, TONE.warn);
            }
        }
        if (plant && !t.foul) {
            t.speed *= plant.quality === "perfect" ? 1.07 : plant.quality === "good" ? 1 : 0.88;
            // the deciding frame: the block foot against the beat, in milliseconds
            const line = { perfect: say("SOLID BLOCK"), good: say("BLOCK"), off: say("ARM ONLY") }[plant.quality];
            this.repClean = plant.quality !== "off" && t.cross && t.crossSteps >= 3;
            const ms = Math.round(Math.abs(plant.err) * 1000);
            this.decider(t.c, `${line} · ${say(plant.quality === "perfect" ? "{n} ms" : plant.err < 0 ? "{n} ms early" : "{n} ms late", { n: ms })}`, plant.quality === "perfect" ? say("The block foot landed on the beat") : plant.err < 0 ? say("Blocked before the beat: let the last step land first") : say("Blocked after the beat: press as the last foot lands"), plant.quality === "perfect" ? TONE.great : plant.quality === "good" ? TONE.good : TONE.warn);
            if (plant.quality === "perfect") {
                g.audio.perfect();
                this.credit(t.c, 0.6, "perfectBlocks");
            }
        }
        if (plant && !t.foul) g.replay.mark(plant.quality === "perfect" ? say("SOLID BLOCK") : plant.quality === "off" ? say("ARM ONLY") : "", { cam: "close", slow: 0.4 });
        t.runup?.dispose();
        g.setTimeScale(0.35);
        g.hud.speedlines(0);
        if (t.c.isPlayer) this.promptFor(t.c, [tr("hold action")], tr("Release inside the marked angle"));
    }

    /** Gusting wind along the throw (m/s, + tail) at the current flight time. */
    private _windNow(t: Throw): number {
        return t.wind + 0.9 * Math.sin(t.gust * 2.3) + 0.5 * Math.sin(t.gust * 5.1 + 1.3);
    }

    /**
     * Pitch control (real time): → raises the nose, ← lowers it; hands off and the spear trims back
     * nose-down. In a stall the nose falls on its own. Rivals fly an angle of attack set by skill,
     * reading the wind by skill and nerve; the bot holds the middle of the lift band.
     */
    private _steer(t: Throw, dt: number): void {
        const g = this.game;
        const rdt = g.realDt;
        void dt;
        if (t.c.isPlayer) {
            const i = g.controls(t.c);
            let input = (i.down("right") ? 1 : 0) - (i.down("left") ? 1 : 0);
            if (i.bot) input = t.alpha < 6.5 ? 1 : t.alpha > 8 ? -1 : 0;
            if (input !== 0 && !t.stalled) t.alpha += input * 34 * rdt;
            else t.alpha += (TRIM - t.alpha) * (1 - Math.exp(-rdt * (t.stalled ? 5 : 1.8)));
            t.alpha = clamp(t.alpha, -8, 22);
            this._aero?.update(this._windNow(t), this._alphaAir(t), t.stalled);
        } else {
            // rivals fly the lift band against the moving air: how much of the gust they read and
            // trim out is skill and nerve (a poor read climbs into the stall in a headwind)
            const want = 2.5 + 5 * t.c.skill;
            const read = clamp(0.3 + 0.6 * t.c.skill + 0.15 * trait(t.c, "nerve"), 0, 1);
            const gust = this._alphaAir(t) - t.alpha;
            t.alpha += (want - read * gust - t.alpha) * (1 - Math.exp(-rdt * 3));
        }
    }

    /** Angle of attack against the moving air (degrees). */
    private _alphaAir(t: Throw): number {
        const ax = t.vel.x - this._windNow(t);
        const gGround = Math.atan2(t.vel.y, t.vel.x);
        const gAir = Math.atan2(t.vel.y, ax);
        return t.alpha + (gGround - gAir) / D2R;
    }

    /** One physics sub-step of lift and drag. */
    private _aeroStep(t: Throw, h: number): void {
        const ax = t.vel.x - this._windNow(t);
        const ay = t.vel.y;
        const va = Math.hypot(ax, ay);
        if (va < 1) return;
        const a = this._alphaAir(t) * D2R;
        const st = clamp((Math.abs(a) / D2R - STALL[0]) / (STALL[1] - STALL[0]), 0, 1);
        const lift = LIFT * va * va * Math.sin(2 * a) * (1 - 0.6 * st);
        const drag = DRAG * va * va * Math.sin(a) ** 2 * (1 + 2.5 * st);
        const ux = ax / va;
        const uy = ay / va;
        t.vel.x += (-uy * lift - ux * drag) * h;
        t.vel.y += (ux * lift - uy * drag) * h;
        const stalled = Math.abs(a) / D2R > AERO.stall;
        if (stalled && !t.stalled && t.c.isPlayer) {
            t.stalls++;
            this.game.audio.blip(0.5);
            this.game.hud.popup(say("STALL!"), 50, 40, TONE.bad);
        }
        t.stalled = stalled;
    }

    private _release(t: Throw, hand: Vector3): void {
        const g = this.game;
        t.phase = "flight";
        t.t = 0;
        // foul if the thrower is over the line
        const over = t.a.position.x + 0.25 - JV.lineX;
        if (over > 0) t.foul = true;
        if (t.c.isPlayer && !this.verdict && over < -1) this.verdict = say("front foot {n} m behind the line", { n: (-over).toFixed(1) });
        else if (t.c.isPlayer && !this.verdict) this.verdict = say(over > 0 ? "front foot {n} cm over the line" : "front foot {n} cm behind the line", { n: Math.max(over > 0 ? 1 : 0, Math.round(Math.abs(over) * 100)) });
        if (over > 0) this.decider(t.c, say("{n} cm over", { n: Math.max(1, Math.round(over * 100)) }), say("Front foot past the line: foul. Block a stride earlier"), TONE.bad);
        // practice stops at the release: the run-up, the crossover and the block were the rep
        if (this.practicing && t.c.isPlayer) {
            if (t.foul) this.repClean = false;
            t.phase = "done";
            return;
        }
        const vr = 15.5 + t.speed * 1.75;
        const th = (t.angle * Math.PI) / 180;
        const eff = 1 - 0.3 * Math.pow((t.angle - 40) / 30, 2);
        // real release velocity; the flight is fast-forwarded by TIME_SQUEEZE (same range)
        let v = vr * Math.sqrt(Math.max(0.3, eff));
        // a player's own special ways of doing it: over the line, straight up, or straight along the grass
        if (t.c.isPlayer && !this.practicing) {
            t.oops = t.foul ? "teeter" : t.angle >= 66 ? "moonshot" : t.angle <= 17 ? "wormBurner" : null;
            // the wrist has gone right under it: all the pace goes into the sky, and comes back
            if (t.oops === "moonshot") v = 14.5;
        }
        t.pos.copyFrom(hand);
        t.vel.set(Math.cos(th) * v, Math.sin(th) * v, 0);
        t.alpha = 0;
        t.stalled = false;
        if (t.c.isPlayer) this.promptFor(t.c, ["left", "right"], tr("Fly it: keep the nose in the lift band, don't stall"));
        g.hud.hideGauge();
        g.hud.hidePrompt();
        g.hud.hideMeter();
        const inZone = Math.abs(t.angle - 40) <= 5 * g.hype.window;
        g.hud.popup(`${Math.round(t.angle)}°`, 50, 62, inZone ? TONE.good : TONE.warn);
        if (t.foul) this.credit(t.c, -0.6, "fouls");
        else if (Math.abs(t.angle - 40) <= 1.5 * g.hype.window) this.credit(t.c, 1, "perfectReleases");
        else if (inZone) this.credit(t.c, 0.3);
        g.buzz("good", t.c);
        g.audio.whoosh(1.6, 0.5);
        if (t.oops === "teeter") t.a.setExpression("shock");
        const clean = Math.abs(t.angle - 40) <= 1.5 * g.hype.window;
        g.replay.mark(t.foul ? say("OVER THE LINE") : clean ? say("PERFECT RELEASE") : inZone ? say("RELEASE") : say("RELEASE?"), { cam: "close", slow: 0.25 });
        if (!t.oops || t.oops === "wormBurner") g.replay.mark("", { cam: "prop", slow: 0.6, at: 0.45 });
        // rigid tracking in flight (it is fast-forwarded), soften again on landing
        g.cam.follow(() => this._shot(t), false, 40, 50);
        this._trail?.dispose();
        this._trail = new Streamer(g.scene, this._javelin, { width: 0.1, length: 30, alpha: 0.55 });
        if (t.c.isPlayer && !t.foul) g.impact(Math.abs(t.angle - 40) <= 1.5 * g.hype.window ? "medium" : "light");
        if (t.foul) {
            g.hud.stamp(say("Foul"), { tone: TONE.bad, sub: t.c.isPlayer && this.verdict ? this.verdict : say("Over the line"), ms: 1800 });
            g.audio.bad();
        }
    }

    private _land(t: Throw, pitch: number): void {
        const g = this.game;
        t.phase = "stuck";
        t.t = 0;
        t.pos.y = 0.3;
        t.pitch = Math.min(-0.5, pitch);
        t.wobble = 0.18;
        if (t.oops === "wormBurner") {
            t.pos.y = 0.1;
            t.pitch = pitch;
            t.skid = 13;
            this.mishap("wormBurner", t.c, { cam: "prop", slow: 0.6, hold: 2, core: 1 });
        }
        this._javelin.position.copyFrom(t.pos);
        g.fx.burst("grass", new Vector3(t.pos.x + 1.1, 0.05, t.pos.z), 40, 0.3);
        g.fx.burst("turf", new Vector3(t.pos.x + 1.1, 0.05, t.pos.z), 8, 0.15, 0.8);
        g.stadium.marks.pock(t.pos.x + 1.1, t.pos.z, 0);
        g.cam.follow(() => this._shot(t), false, 3, 5);
        this._trail?.dispose();
        this._trail = null;
        g.audio.thunk();
        g.impact(t.foul ? "light" : "medium", { stop: false });
        const tip = t.pos.x + Math.cos(t.pitch) * 1.3;
        t.mark = t.foul ? NaN : Math.hypot(tip - ARC_CX, t.pos.z - JV.z) - JV.arcRadius;
        this._pin(tip, t.c.isPlayer);
        if (!t.foul) this.trackLines(t.mark);
        if (!t.foul) {
            const great = t.mark >= 88;
            this.showMark(t.c, t.mark);
            g.audio.cheer(great ? 1.1 : 0.6, 2.5);
            g.stadium.crowd.cheer(great ? 1 : 0.6, 0.3);
            if (great) g.audio.applause(3, 1);
            t.a.setExpression(great ? "joy" : "happy", 2.6);
            if (great) t.a.play("celebrateJump", { fade: 0.3 });
        } else {
            g.audio.aww();
            if (t.oops) return;
            t.a.setExpression("sad", 2.5);
            t.a.play("sadHands", { fade: 0.3 });
        }
    }

    private _pin(x: number, player: boolean): void {
        const s = this.game.scene;
        const pole = CreateCylinder("jpin", { diameter: 0.05, height: 0.9, tessellation: 5 }, s);
        pole.position.set(x, 0.45, JV.z + 0.8);
        pole.material = toonMaterial(s, "steel", { color: hex("#5d5874") });
        const flag = CreatePlane("jpinFlag", { width: 0.4, height: 0.26, sideOrientation: Mesh.DOUBLESIDE }, s);
        flag.parent = pole;
        flag.position.set(0.2, 0.3, 0);
        flag.material = toonMaterial(s, player ? "pinPlayer" : "pinAI", { color: hex(player ? TONE.great : TONE.bad), backFaceCulling: false });
        this._props.push(pole);
    }
}
