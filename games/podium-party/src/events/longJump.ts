import { slipAt } from "../game/hands";
import { chance } from "../core/chance";
import { CreateCylinder, CreatePlane, Mesh, Vector3 } from "../engine/babylon";
import { toonMaterial } from "../engine/toon";
import type { Athlete } from "../characters/athlete";
import { flagDataUrl } from "../game/nations";
import type { BlooperId } from "../game/bloopers";
import type { ClipName } from "../anim/clips";
import type { Competitor } from "../game/types";
import { hex } from "../world/geo";
import { EVENTS_LAYOUT } from "../world/layout";
import { clamp, difficultyFactor, noise, runStrideLength } from "./base";
import { FieldRunup } from "./runup";
import { FieldEvent } from "./fieldBase";
import { FieldLines } from "../world/broadcast";
import { TONE } from "../ui/tone";
import { trait } from "../game/rivals";
import { strikeToe } from "../anim/locomotion";
import { t, tr } from "../text/t";

const LJ = EVENTS_LAYOUT.longJump;

interface Jump {
    c: Competitor;
    a: Athlete;
    phase: "wait" | "run" | "angle" | "air" | "land" | "done";
    x: number;
    speed: number;
    t: number;
    angle: number;
    targetAngle: number;
    takeoffX: number;
    landX: number;
    flightT: number;
    height: number;
    mark: number;
    foul: boolean;
    vmax: number;
    err: number;
    lastFoot: number;
    /** the stride, for the human jumper */
    runup: FieldRunup | null;
    /** how far into the flight the legs-out reach was made, and what it was worth (metres) */
    reachU: number;
    reachBonus: number;
    reached: boolean;
    /** the last three steps were steered onto the board cleanly */
    microOk: boolean;
    /** hitch-kick: alternating taps in the air (0..1 rotation control), the last leg, the leg cycle */
    hitch: number;
    hitchLast: "left" | "right" | null;
    hitchPhase: number;
    /** test bot: the foot strike it steers onto the board and takes off on (0: none yet) */
    botBeat: number;
    /** this jumper's shoe toe ahead of the hips on a foot strike, and heels ahead of them on landing (m) */
    toe: number;
    heel: number;
    /** the planted shoe's toe at take-off: the board is judged against it */
    toeX: number;
    /** rivals: the stride phase they steer a foot strike onto the take-off spot with (NaN: not yet) */
    strike: number;
    /** the heels have broken the sand: the mark is where they did */
    touched: boolean;
    /** how this one is going wrong, and how fast they are still going along the sand (m/s) */
    oops: BlooperId | null;
    skid: number;
    /** seconds until the board comes up */
    late: number;
}

/** Run-up length (m): short and sharp, the whole approach fits a broadcast shot. */
const RUNUP = 26;
/**
 * The human run-up's top speed (m/s), and the rivals' base take-off speed (+1.55 x skill, +0.25 x
 * difficulty). Balanced so a clean jump (board, beat, penultimate drop, 45 degrees, hitch-kick,
 * legs out) wins on Legend, where the rivals land just past the 8.95 m record.
 */
const RUNUP_TOP = 11.4;
const RIVAL_VMAX = 9.42;
/** Landing: the heels break the sand this far ahead of the hips, per metre of leg. */
const HEEL_PER_LEG = 0.82;
/** The run clip's stride phase at a foot strike (either foot: every half cycle). */
const STRIKE_PHASE = 0;

export class LongJump extends FieldEvent {
    private _jump: Jump | null = null;
    private readonly _props: Mesh[] = [];
    private _slowmoDone = false;
    private _runup: FieldRunup | null = null;
    protected override liveDrill = { title: t("THE LAST THREE STRIDES"), coach: t("Run it in and steer the last three steps onto the board. We stop on the board and measure the toe.") };
    protected override ghostSize = 0.5;
    protected override ghostOffset = new Vector3(0, 0.45, 0);
    protected override pipLabel = t("Take-off");
    protected override replayLines = {
        ok: [t("The plant is the whole jump. Watch the foot."), t("And again, from the side-on camera."), t("Look at the feet at the board. That's the distance."), t("Another look, because the sand deserves one.")],
        foul: [t("The board has opinions. Here they are again."), t("Let's see exactly how far over that was."), t("Red flag, replayed in loving detail."), t("A toe on the wrong side of history.")],
    };

    protected setup(): void {
        const half = LJ.pitWidth / 2 + 0.15;
        this.lines = new FieldLines(this.game.scene, {
            width: 0.1,
            points: (d) => [new Vector3(LJ.boardX + d, 0.07, LJ.z - half), new Vector3(LJ.boardX + d, 0.07, LJ.z + half)],
            // the boards stand beyond the pit, so the jumper lands in front of them, never behind
            label: (d) => ({ pos: new Vector3(LJ.boardX + d, 0.3, LJ.z - half - 0.55), size: 0.4 }),
        });
        this.placeBench();
        for (const s of this.game.stadium.screens) this.game.stadium.drawScreen(s, t("LONG JUMP"), t("FINAL"), this.info.color);
        this.game.stadium.crowd.excitement = 0.3;
    }

    protected benchPosition(i: number): { pos: Vector3; heading: number } {
        return { pos: new Vector3(LJ.runwayStartX - 6 + (i % 4) * 1.1, 0, LJ.z - 3.2 - Math.floor(i / 4) * 1.2), heading: 0.3 };
    }

    public dispose(): void {
        for (const p of this._props) p.dispose();
        this._runup?.dispose();
        this.disposeField();
        this.game.hud.speedlines(0);
    }

    protected simulate(c: Competitor): number {
        const nerve = trait(c, "nerve");
        const foul = chance() < (0.08 + 0.1 * (1 - c.skill)) * (1 - 0.5 * nerve);
        if (foul) return NaN;
        const base = 7.05 + 1.3 * c.skill + difficultyFactor(this.game) * 0.3;
        return Math.max(5.5, base + noise() * 0.25 * (1 - 0.35 * nerve));
    }

    protected async script(): Promise<void> {
        const g = this.game;
        g.cam.shot({ position: new Vector3(LJ.boardX + 6, 3.5, LJ.z + 11), target: new Vector3(LJ.boardX - 4, 0.6, LJ.z), fov: 0.8 }, true);
        g.hud.badge(this.info, this.goes(t("Final · 3 attempts"), t("Final · 1 attempt")));
        await this.showIntro();
        await this.runRounds();
        g.hud.hidePrompt();
        await this.wait(0.8);
        await this.celebrateWinner("celebrateJump", t("LONG JUMP RESULTS"));
        this.finishField();
    }

    protected async attempt(c: Competitor, showcase: boolean): Promise<number> {
        const g = this.game;
        const a = this.ath(c);
        const startX = LJ.boardX - RUNUP;
        a.teleport(new Vector3(startX, 0, LJ.z), Math.PI / 2);
        a.play("ready", { fade: 0.2 });
        a.setExpression("determined");
        this._runup?.dispose();
        this._runup = null;
        g.input.resetMash();
        g.input.consumeMash();
        this._slowmoDone = false;
        const j: Jump = {
            c,
            a,
            phase: "wait",
            x: startX,
            speed: 0,
            t: 0,
            angle: 0,
            targetAngle: 41 + noise() * (4 + 6 * (1 - c.skill)),
            takeoffX: 0,
            landX: 0,
            flightT: 1,
            height: 1,
            mark: NaN,
            foul: false,
            vmax: RIVAL_VMAX + 1.55 * c.skill + difficultyFactor(g) * 0.25 + noise() * 0.15,
            err: Math.abs(noise()) * (0.12 + 0.35 * (1 - c.skill)) * (1 - 0.35 * trait(c, "nerve")),
            lastFoot: 0,
            runup: null,
            reachU: 0,
            reachBonus: 0,
            reached: false,
            microOk: false,
            hitch: 0,
            hitchLast: null,
            botBeat: 0,
            hitchPhase: 0,
            toe: strikeToe(a.dims.legLength),
            heel: HEEL_PER_LEG * a.dims.legLength,
            toeX: 0,
            strike: NaN,
            touched: false,
            oops: null,
            skid: 0,
            late: 0,
        };
        this._jump = j;
        g.hud.lowerThird("", flagDataUrl(c.nation, 66, 44), c.name, this.attemptNote(c, this.round));
        g.cam.follow(() => this._shot(j), true, 4, 6);
        if (c.isPlayer) {
            this._runup = j.runup = new FieldRunup(g, a, RUNUP_TOP, this.take(c));
            j.runup.onMicro = (n, grade) => {
                const ok = grade === "perfect" || grade === "good";
                g.hud.popup(ok ? t("Step {n}", { n }) : grade === "early" ? t("Short step") : t("Long step"), 50, 66, ok ? TONE.good : TONE.warn);
                g.audio.blip(0.9 + n * 0.15);
                if (n >= 3 && !j.microOk) {
                    j.microOk = true;
                    g.hud.popup(t("PENULTIMATE DROP!"), 50, 58, TONE.great);
                    j.a.squash(-0.1);
                }
            };
            this.promptFor(c, ["left", "right"], tr("Tap on the beat down the runway"));
            g.hud.touch(["l", "r", "a"], t("JUMP"));
            await this.until(() => j.runup!.wantsStart());
            j.runup.begin();
            g.replay.begin([a]);
        } else {
            await this.wait(1.2);
        }
        g.hud.hideLowerThird();
        j.phase = "run";
        await this.until(() => j.phase === "done");
        g.hud.hideGauge();
        g.hud.hideMeter();
        g.hud.touch(null);
        this._runup?.dispose();
        this._runup = null;
        return j.mark;
    }

    private _shot(j: Jump): { position: Vector3; target: Vector3; fov: number } {
        const x = j.a.position.x;
        if (j.phase === "land" || j.phase === "done") {
            return {
                position: new Vector3(x + 1.53, 1.14, LJ.z + 4.13),
                target: new Vector3(x + 0.45, 0.57, LJ.z),
                fov: 0.69,
            };
        }
        if (j.phase === "air") {
            const arc = clamp(j.t / j.flightT, 0, 1);
            // Track the chest through the arc, then settle onto the heels in the sand.
            return {
                position: new Vector3(x + 3.22 - 1.8 * arc, 1.24 + 0.34 * j.a.position.y, LJ.z + 5.5),
                target: new Vector3(x + 1.4 - 0.76 * arc, 0.83 + 0.78 * j.a.position.y, LJ.z),
                fov: 0.73 - 0.084 * arc,
            };
        }
        const drive = clamp(j.speed / 11, 0, 1);
        const board = clamp((x - LJ.boardX + 8) / 8, 0, 1);
        return {
            position: new Vector3(x + 2.9 + drive, 1.41 + 0.48 * drive, LJ.z + 4.36 + drive + 0.35 * board),
            target: new Vector3(x + 0.385 + 1.82 * drive - 0.81 * board, 0.98 - 0.15 * board, LJ.z),
            fov: 0.71 + 0.11 * drive - 0.16 * board,
        };
    }

    protected tick(dt: number): void {
        const j = this._jump;
        if (!j) return;
        const g = this.game;
        const a = j.a;
        const isP = j.c.isPlayer;
        j.t += dt;
        switch (j.phase) {
            case "run": {
                if (isP) {
                    const drawn = a.anim.params.phase;
                    j.speed = j.runup!.update(dt);
                    g.hud.speedlines((j.speed - 9) / 3);
                    const toBoard = LJ.boardX - (j.x + j.toe);
                    this._boardFinder(j, toBoard, dt);
                    const ctl = g.controls(j.c);
                    if (toBoard < 9) this.promptFor(j.c, ["action"], toBoard > 0 ? (j.runup!.micro ? tr("Steer the last steps: tap early to shorten, late to stretch") : t("Plant on the beat at the board, {n} m to go", { n: toBoard.toFixed(1) })) : tr("JUMP!"));
                    if (!ctl.bot && ctl.pressed("action")) this._takeoff(j);
                    else if (ctl.bot) this._botBoard(j, dt, toBoard);
                    // the take-off grows from the stride as drawn, the one its toe was judged on
                    if (j.phase !== "run") a.anim.params.phase = drawn;
                } else {
                    j.speed = j.vmax * (1 - Math.exp(-j.t / 1.0));
                    // take off from the strike steered onto the chosen spot, as drawn last frame: the
                    // planted shoe is judged where it is
                    if (a.anim.params.phase === j.strike) this._takeoff(j);
                }
                let dx = j.speed * dt;
                if (!isP && j.phase === "run") {
                    // steer the last strides so a foot comes down on the take-off spot, as a jumper does
                    const len = runStrideLength(j.speed);
                    a.anim.params.strideDistance = len;
                    a.anim.params.drive = 0;
                    a.anim.params.wobble = 0;
                    const toGo = LJ.boardX - j.err - j.toe - j.x;
                    const ph = a.anim.params.phase;
                    if (toGo < 6) {
                        if (isNaN(j.strike)) {
                            j.strike = Math.round((ph + toGo / len - STRIKE_PHASE) * 2) / 2 + STRIKE_PHASE;
                            if (j.strike - ph < (0.5 * toGo) / len) j.strike += 0.5;
                        }
                        // the strike lands on the spot within this frame: put it there exactly
                        if (toGo <= dx) {
                            a.anim.params.phase = j.strike;
                            dx = Math.max(0, toGo);
                        } else a.anim.params.phase += ((j.strike - ph) * dx) / toGo;
                    } else a.anim.params.phase += dx / len;
                }
                // (a take-off this frame leaves the hips over the planted foot)
                if (j.phase !== "run") break;
                j.x += dx;
                a.position.x = j.x;
                a.anim.params.speed = clamp(j.speed / 10.5, 0, 1);
                if (!isP) a.play("run", { fade: 0.2 });
                if (j.phase === "run" && j.x > LJ.pitStartX - 0.6) {
                    // ran through without jumping
                    j.foul = true;
                    j.mark = NaN;
                    j.phase = "land";
                    j.touched = true;
                    j.t = 0;
                    if (isP) this.verdict = t("ran through without taking off");
                    // off the end of the runway at full tilt, and down
                    a.play("bellySlide", { fade: 0.1, restart: true });
                    j.skid = Math.max(4, j.speed);
                    g.audio.sand();
                    this.mishap("sandSlide", j.c, { cam: "close", hold: 1.8, core: 1 });
                    this._result(j);
                }
                break;
            }
            case "angle": {
                const ctl = isP ? g.controls(j.c) : null;
                const holding = ctl ? ctl.held || ctl.bot : j.angle < j.targetAngle;
                // real time (slow motion doesn't slow the needle), held on a frozen deciding frame
                if (holding && dt > 0) j.angle = Math.min(80, j.angle + g.realDt * 100);
                g.hud.gauge(j.angle, 45, 6 * g.hype.window);
                // the take-off foot stays planted on the board, its toe where it was judged; the free
                // knee drives as the angle builds
                a.anim.params.amount = clamp((j.angle - 8) / 40, 0, 1);
                a.anim.params.aux += (j.toeX - a.footBounds(a.anim.params.side >= 0 ? "L" : "R").max.x) * 0.5;
                if (ctl?.bot && j.angle >= 44 + 100 * slipAt(`angle:${this.round}`, 1, 1)) this._launch(j);
                else if (!holding || j.angle >= 80) this._launch(j);
                break;
            }
            case "air": {
                const u = clamp(j.t / j.flightT, 0, 1);
                if (isP) this._hitchKick(j, u, dt);
                if (isP) this._reach(j, u);
                a.anim.params.touch = isP ? (j.reached ? clamp((u - j.reachU) / 0.085, 0, 1) : 0) : clamp((u - 0.71) / 0.21, 0, 1);
                // the reach pulls the landing in smoothly rather than snapping it
                const pull = j.reached ? j.reachBonus * clamp((u - j.reachU) / Math.max(0.08, 1 - j.reachU), 0, 1) : 0;
                j.x = j.takeoffX + (j.landX + pull - j.heel - j.takeoffX) * u;
                a.position.x = j.x;
                a.position.y = 4 * j.height * u * (1 - u);
                if (!j.foul) this.trackLines(j.x + j.heel - LJ.boardX, a.position.add(new Vector3(0, 1, 0)));
                a.anim.params.amount = u;
                if (u > 0.72 && !this._slowmoDone) {
                    this._slowmoDone = true;
                    g.slowMo(0.3, 0.45);
                }
                if (u >= 1) {
                    if (j.reached && !j.foul) {
                        j.landX += j.reachBonus;
                        j.mark = Math.max(0.3, j.landX - LJ.boardX);
                    }
                    g.hud.hidePrompt();
                    a.position.y = 0;
                    j.phase = "land";
                    j.t = 0;
                    // nothing done in the air at all: the body has gone right over by the time it lands
                    if (isP && !j.foul && !j.oops && !j.reached && j.hitch < 0.34 && !this.practicing) j.oops = "ostrich";
                    const oops = j.oops;
                    if (oops) {
                        a.play(({ ostrich: "ostrich", flop: "bellySlide", satDown: "sitDown" } as Partial<Record<BlooperId, ClipName>>)[oops] ?? "windmill", { fade: 0.06, restart: true });
                        a.anim.params.amount = 0.4;
                        if (oops === "flop") j.skid = 3.4;
                        this.mishap(oops, j.c, { cam: oops === "pogo" ? "lead" : "close" });
                        this._touch(j, j.landX);
                    } else {
                        a.play("sandLand", { fade: 0.08, restart: true });
                        g.replay.mark("", { cam: "close", slow: 0.35 });
                    }
                }
                break;
            }
            case "land": {
                if (j.skid > 0) {
                    // sliding, with a bow wave
                    j.skid *= Math.exp(-dt * 2.6);
                    if (j.skid < 0.3) j.skid = 0;
                    j.x += j.skid * dt;
                    a.position.x = j.x;
                    if (j.x > LJ.pitStartX && Math.floor(j.t * 16) !== Math.floor((j.t - dt) * 16)) g.fx.burst("sand", new Vector3(j.x + 0.75, 0.08, LJ.z), Math.round(4 + 5 * j.skid), 0.35, 0.35 + 0.1 * j.skid);
                }
                // up to the knees, and in no position to argue
                if (j.oops === "pogo") a.position.y = -0.24 * Math.min(1, j.t / 0.08);
                if (!j.touched) {
                    // the mark is the nearest break in the sand: where the heels come down
                    const L = a.footBounds("L");
                    const R = a.footBounds("R");
                    if (Math.min(L.min.y, R.min.y) < 0.03 || j.t > 0.3) this._touch(j, Math.min(L.min.x, R.min.x));
                }
                if (j.late > 0 && (j.late -= dt) <= 0) this.showMark(j.c, j.mark);
                if (j.t > (j.oops ? 3.7 : 2.6)) {
                    j.phase = "done";
                    a.position.y = 0;
                }
                break;
            }
        }
    }

    /**
     * Legs out! Late in the flight (in the slow-mo) the action button throws the feet forward for the sand. Too
     * soon and you sit down early; the sand takes the distance back.
     */
    private _reach(j: Jump, u: number): void {
        const g = this.game;
        if (j.reached || j.foul) return;
        const w = g.hype.window;
        const GOOD = 0.72;
        const PERFECT = 0.84 - 0.02 * (w - 1);
        const ctl = g.controls(j.c);
        const bot = ctl.bot;
        if (u >= GOOD) this.promptFor(j.c, ["action"], tr("Legs out!"));
        const press = bot ? u >= 0.88 + slipAt(`legs:${this.round}`) : ctl.pressed("action");
        if (!press) return;
        j.reached = true;
        g.hud.hidePrompt();
        j.reachU = u;
        if (u >= GOOD) g.replay.mark(u < PERFECT ? t("LEGS OUT") : u <= 0.97 ? t("LEGS OUT!") : "", { cam: "lead", slow: 0.3 });
        if (u < GOOD) {
            j.reachBonus = -0.28;
            g.hud.popup(t("Sat down early!"), 50, 17, TONE.bad);
            j.a.setExpression("wince", 1.2);
            if (!j.oops && !this.practicing) j.oops = "satDown";
        } else if (u < PERFECT) {
            j.reachBonus = 0.1 * (0.55 + 0.45 * j.hitch);
            g.hud.popup(t("Legs out"), 50, 17, TONE.good);
        } else if (u <= 0.97) {
            // without the hitch-kick the body rotates forward and the legs cannot come up far
            j.reachBonus = 0.3 * (0.55 + 0.45 * j.hitch) + (j.hitch >= 1 ? 0.06 : 0);
            g.hud.popup(j.hitch >= 1 ? t("HITCH-KICK, LEGS OUT!") : t("LEGS OUT!"), 50, 17, TONE.great);
            g.audio.perfect();
            g.impact("light");
            j.a.squash(0.18);
            this.credit(j.c, 0.7, "perfectReaches");
        } else {
            j.reachBonus = 0;
        }
    }

    /**
     * The board finder: inside the last three strides the ribbon shows where the next take-off foot
     * will land against the board, and the steps follow your taps (micro-strides) so you can steer it.
     */
    private _boardFinder(j: Jump, toBoard: number, dt: number): void {
        const ru = j.runup!;
        const st = ru.stride;
        const stride = j.speed / Math.max(0.1, st.cadence);
        // Start half a beat before the first of the three steering taps.
        const inZone = toBoard > -0.2 && toBoard < stride * 3.5 && st.speed > 4;
        if (inZone && !ru.micro) {
            ru.micro = true;
            ru.ribbon.gauge("board", t("Board"), [
                [0.89, 0.985, "sweet"],
                [0.985, 1, "danger"],
            ]);
        }
        if (!ru.micro) return;
        // the strike that lands nearest the board, behind or past it
        let best = Infinity;
        for (let k = 0; k < 5; k++) {
            const t = (st.nextBeat() + k - st.steps) / st.cadence;
            // Steps have advanced through this frame, whereas the rendered toe is
            // still on the last frame. Include the same ground travel as the athlete.
            const off = toBoard - j.speed * (dt + t);
            if (Math.abs(off) < Math.abs(best)) best = off;
        }
        // 0..1: 2 m behind the board .. on it; past it is a foul
        const v = best < 0 ? 1 : 1 - best / 2;
        ru.ribbon.setGauge("board", v * 0.985, best < 0 ? "danger" : best < 0.22 ? "sweet" : "");
    }

    /**
     * Test bot: it steers the last strides onto the board the way a skilled jumper does (a micro
     * tap a little behind the beat stretches the stride, ahead of it shortens it), then takes off
     * on the beat of the board strike. It never runs through: on the last frame before the foot
     * would cross the board it takes off where it is.
     */
    private _botBoard(j: Jump, dt: number, toBoard: number): void {
        const ru = j.runup!;
        const st = ru.stride;
        // The shoe sweeps back at ground speed into contact. As on the board finder,
        // project the current frame and leave a small margin for timing error.
        const aim = 0.13 + j.speed * dt;
        if (ru.micro) {
            // the strike nearest the aim point, and how many taps are left to steer it there
            let k = 0;
            let miss = Infinity;
            let off = 0;
            for (let i = 0; i < 5; i++) {
                const o = toBoard - (j.speed * (st.nextBeat() + i - st.steps)) / st.cadence;
                if (Math.abs(o - aim) < miss) {
                    miss = Math.abs(o - aim);
                    k = i;
                    off = o;
                }
            }
            j.botBeat = st.nextBeat() + k;
            // a tap e seconds late puts every later strike 0.9 e later: share the shift out (and,
            // like a jumper eyeing the board, plant these last steps with care)
            st.botAim = k > 0 ? clamp((off - aim) / j.speed / (0.9 * k), -0.06, 0.06) : 0;
            st.focus = true;
        }
        const onBeat = j.botBeat > 0 && st.steps >= j.botBeat - (st.cadence * dt) / 2 + slipAt(`board:${this.round}`, 0.7) * st.cadence;
        if (onBeat || j.x + j.toe + j.speed * dt > LJ.boardX) this._takeoff(j);
    }

    /** Hitch-kick: alternate left and right in the air to keep the body upright (it buys the legs-out reach). */
    private _hitchKick(j: Jump, u: number, dt: number): void {
        const g = this.game;
        const i = g.controls(j.c);
        let side: "left" | "right" | null = i.pressed("left") ? "left" : i.pressed("right") ? "right" : null;
        if (i.bot && Math.floor(j.t / 0.16) !== Math.floor((j.t - dt) / 0.16)) side = j.hitchLast === "left" ? "right" : "left";
        if (!j.reached && u <= 0.72 && side && side !== j.hitchLast) {
            const complete = j.hitch >= 1;
            j.hitchLast = side;
            j.hitch = Math.min(1, j.hitch + 0.34);
            j.hitchPhase += Math.PI;
            g.audio.whoosh(0.5 + j.hitch * 0.3, 0.12);
            if (j.hitch >= 1 && !complete) {
                g.hud.popup(t("Hitch-kick!"), 50, 70, TONE.good);
                if (this.isP1(j.c)) this.bump("hitchKicks");
            }
        }
        // Let the last kick finish as the legs extend into the landing.
        const cur = j.a.anim.params.aux;
        j.a.anim.params.aux = cur + (Math.max(0.01, j.hitchPhase) - cur) * (1 - Math.exp(-dt * 14));
    }

    private _takeoff(j: Jump): void {
        const g = this.game;
        j.phase = "angle";
        if (j.c.isPlayer) {
            this.game.controls(j.c).grip();
            this.game.buzz("plant", j.c);
        }
        j.t = 0;
        j.takeoffX = j.x;
        // the foot that has just come down takes off (the front one on the ground); its toe against
        // the board decides the foul
        const L = j.a.footBounds("L");
        const R = j.a.footBounds("R");
        const down = (b: { min: Vector3 }) => b.min.y < Math.min(L.min.y, R.min.y) + 0.06;
        const side = down(L) && down(R) ? (L.max.x >= R.max.x ? "L" : "R") : L.min.y <= R.min.y ? "L" : "R";
        j.toeX = (side === "L" ? L : R).max.x;
        j.foul = j.toeX > LJ.boardX;
        if (j.c.isPlayer) this.verdict = t(j.foul ? "toe {n} cm over the board" : "toe {n} cm behind the board", { n: Math.max(j.foul ? 1 : 0, Math.round(Math.abs(j.toeX - LJ.boardX) * 100)) });
        // ...and it stays planted where it came down while the angle builds
        const foot = j.a.worldPos(`foot${side}`);
        j.a.anim.params.side = side === "L" ? 1 : -1;
        j.a.anim.params.aux = foot.x - j.x;
        j.a.anim.params.amount = 0;
        j.a.play("takeoff", { fade: 0.05 });
        j.angle = 8;
        // the plant: did the take-off foot come down on the beat? It decides how much speed survives
        // into the air (a flat-footed plant bleeds it).
        const plant = j.runup?.judge();
        if (plant) j.speed *= plant.quality === "perfect" ? 1.025 : plant.quality === "good" ? 1 : 0.93;
        // the penultimate drop: three steered steps lower the hips and keep the speed into the board
        if (j.microOk) j.speed *= 1.012;
        j.runup?.ribbon.hideGauge("board");
        j.runup?.dispose();
        g.setTimeScale(0.3);
        j.a.squash(-0.12);
        g.audio.thud(0.4);
        if (j.c.isPlayer) {
            this.promptFor(j.c, [tr("hold action")], tr("Release inside the marked angle"));
            g.hud.speedlines(0);
            const off = LJ.boardX - j.toeX;
            const perfect = off < 0.08 * g.hype.window;
            // the deciding frame: the toe against the board, in centimetres
            // a foul is never "0 cm over": any part of the shoe past the board counts
            const cm = Math.max(j.foul ? 1 : 0, Math.round(Math.abs(off) * 100));
            if (j.foul) this.decider(j.c, t("{n} cm over", { n: cm }), t("Toe past the board: foul. Plant a stride earlier"), TONE.bad);
            else this.decider(j.c, perfect ? t("{n} cm · PERFECT BOARD", { n: cm }) : t("{n} cm short", { n: cm }), perfect ? t("Toe right on the board") : t("Behind the board: that much is lost from the jump. Stretch the last strides"), perfect ? TONE.great : TONE.paper);
            if (plant && !j.foul) {
                const line = { perfect: t("On the beat!"), good: t("Solid plant"), off: t("Flat-footed") }[plant.quality];
                g.hud.popup(line, 50, 69, plant.quality === "perfect" ? TONE.great : plant.quality === "good" ? TONE.good : TONE.warn);
                if (plant.quality === "perfect") {
                    g.audio.perfect();
                    g.hype.add(0.5, j.c);
                }
            }
            g.impact(perfect && !j.foul ? "medium" : "light");
            g.replay.mark(j.foul ? t("OVER THE BOARD · {n} CM", { n: Math.max(1, Math.round(-off * 100)) }) : plant?.quality === "perfect" ? t("ON THE BEAT") : plant?.quality === "off" ? t("FLAT-FOOTED") : perfect ? t("PERFECT BOARD") : t("TAKE-OFF · {n} CM SHORT", { n: Math.round(off * 100) }), { cam: "close", slow: 0.25 });
            if (j.foul) this.credit(j.c, -0.6, "fouls");
            else if (perfect) this.credit(j.c, 1.2, "perfectBoards");
        }
        // practice stops here, on the board: the deciding frame stays up while you choose
        if (this.practicing && j.c.isPlayer) {
            this.repClean = !j.foul && LJ.boardX - j.toeX < 0.2 && plant?.quality !== "off";
            j.phase = "done";
        }
    }

    private _launch(j: Jump): void {
        const g = this.game;
        g.setTimeScale(1);
        const th = (j.angle * Math.PI) / 180;
        const v = j.speed;
        let d = (0.74 * v * v * Math.sin(2 * th)) / 9.81;
        d *= 1 - 0.25 * Math.pow((j.angle - 44) / 30, 2);
        d = Math.max(1.5, d);
        j.landX = j.toeX + d;
        j.mark = j.foul ? NaN : Math.max(0.3, j.landX - LJ.boardX); // a leap from the car park is still a (tiny) mark
        j.flightT = 0.5 + d * 0.065;
        j.height = clamp(d * Math.tan(th) * 0.12, 0.3, 1.3);
        // held for ever: straight up, and a long time to think about it. Barely held at all: straight along
        if (j.c.isPlayer && !j.foul && !this.practicing && j.angle >= 70) {
            j.oops = "pogo";
            j.landX = Math.max(j.landX, LJ.pitStartX + 0.9);
            j.height = 2.3;
            j.flightT = 1.25;
            g.audio.comic("slideUp");
        } else if (j.c.isPlayer && !j.foul && !this.practicing && j.angle <= 17) j.oops = "flop";
        j.phase = "air";
        j.t = 0;
        j.a.play("jumpAir", { fade: 0.08 });
        j.a.anim.params.amount = 0;
        j.a.anim.params.aux = j.c.isPlayer ? 0.01 : 0;
        j.a.anim.params.touch = 0;
        j.hitchPhase = 0.01;
        j.a.squash(0.25);
        j.a.setExpression(j.c.isPlayer ? "surprised" : "determined");
        g.audio.whoosh(0.9, 0.3);
        g.hud.hideGauge();
        g.hud.hidePrompt();
        if (j.c.isPlayer) this.promptFor(j.c, ["left", "right"], tr("Hitch-kick in the air. {action} to reach"));
        g.hud.hideMeter();
        const inZone = Math.abs(j.angle - 45) <= 6 * g.hype.window;
        g.hud.popup(`${Math.round(j.angle)}°`, 50, 62, inZone ? TONE.good : TONE.warn);
        if (!j.foul) {
            if (Math.abs(j.angle - 45) <= 2 * g.hype.window) this.credit(j.c, 0.6, "perfectAngles");
            else if (inZone) this.credit(j.c, 0.2);
        }
        g.fx.burst("dust", new Vector3(j.takeoffX + 0.2, 0.05, LJ.z), 10, 0.2);
    }

    /** The heels hit the sand at `heelX`: the mark, the sand, the pin. */
    private _touch(j: Jump, heelX: number): void {
        const g = this.game;
        j.touched = true;
        j.landX = heelX;
        if (!j.foul) j.mark = Math.max(0.3, heelX - LJ.boardX);
        j.a.squash(-0.3);
        g.buzz("land", j.c);
        g.audio.sand();
        g.fx.burst("sand", new Vector3(heelX, 0.1, LJ.z), 90, 0.35, 1);
        g.stadium.marks.crater(heelX, LJ.z, 0.045, 1);
        g.impact(j.foul ? "light" : j.mark >= 8.2 ? "heavy" : "medium", { stop: false });
        this._pin(j);
        this._result(j);
    }

    private _result(j: Jump): void {
        const g = this.game;
        const isP = j.c.isPlayer;
        if (j.oops) {
            // a mark is a mark, but nobody is cheering it (and it comes up once they have been seen)
            j.late = 1.3;
            g.audio.aww();
            g.audio.applause(1.8, 0.5);
            j.a.setExpression("wince", 2.4);
            return;
        }
        if (j.foul || !isFinite(j.mark)) {
            g.hud.stamp(t("Foul"), { tone: TONE.bad, sub: isP && this.verdict ? this.verdict : t("Red flag"), ms: 1800 });
            g.audio.aww();
            g.audio.bad();
            j.a.setExpression("sad", 2.5);
            return;
        }
        const great = j.mark >= 8.2;
        this.showMark(j.c, j.mark);
        g.audio.cheer(great ? 1 : 0.6, 2.5);
        g.stadium.crowd.cheer(great ? 1 : 0.6, 0.3);
        if (great) g.audio.applause(3, 1);
        j.a.setExpression(great ? "joy" : "happy", 2.4);
    }

    private _pin(j: Jump): void {
        const s = this.game.scene;
        const pole = CreateCylinder("pin", { diameter: 0.03, height: 0.5, tessellation: 5 }, s);
        pole.position.set(j.landX, 0.25, LJ.z - LJ.pitWidth / 2 - 0.15);
        pole.material = toonMaterial(s, "steel", { color: hex("#5d5874") });
        const flag = CreatePlane("pinFlag", { width: 0.22, height: 0.15, sideOrientation: Mesh.DOUBLESIDE }, s);
        flag.parent = pole;
        flag.position.set(0.11, 0.17, 0);
        flag.material = toonMaterial(s, j.c.isPlayer ? "pinPlayer" : "pinAI", { color: hex(j.c.isPlayer ? TONE.great : TONE.bad), backFaceCulling: false });
        this._props.push(pole);
    }
}
