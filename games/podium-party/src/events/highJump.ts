import { chance } from "../core/chance";
import { query } from "../debug";
import { Vector3 } from "../engine/babylon";
import type { Athlete } from "../characters/athlete";
import { hands, slipAt } from "../game/hands";
import { flagDataUrl } from "../game/nations";
import type { Competitor } from "../game/types";
import type { ReplayCam } from "../game/replay";
import { loud, say, t, tr } from "../text/t";
import { ClapCard, FlopStrip, PART_NAME, type Part } from "../ui/flop";
import { StrideRibbon } from "../ui/stride";
import { TONE } from "../ui/tone";
import { HIGH, type BarStand } from "../world/barStand";
import { Approach, CLAPS, JUMP, RHYTHM, RUN, STRIDES, metresAt } from "./approach";
import { BarEvent } from "./barEvent";
import { clamp, lerp, noise } from "./base";
import { WINDOW } from "./stride";

/**
 * High jump. Three attempts at heights you name yourself, like the vault, with nothing to help you up but
 * a crowd. They clap you in, faster and faster round the bend; you put your feet on the claps and jump on
 * the ninth. Then, going over backwards, the body has to pass over the bar a piece at a time: arch from the
 * moment your shoulders are across, and let go once your hips are, so that the heels come up out of the way.
 *
 * What the run and the jump were worth is a height. Each part of the body takes off a little of it, or a lot,
 * and the lowest part is the one the bar meets.
 */

const PRACTICE_BAR = 2;
/** The last foot goes down here (m from the bar, and from the middle of the bed), going this far round from straight at it. */
const FOOT = { x: 1.12, z: 1.0 } as const;
const ROUND = (52 * Math.PI) / 180;
/** The bend: the last four strides. */
const BEND = STRIDES.slice(5).reduce((a, b) => a + b, 0);
const RADIUS = BEND / ROUND;

/** One flight (s), how slowly it is shown, and when each part of the body is over the bar (0..1). */
const AIR = 1.2;
const SLOW = 0.5;
const OVER: Record<Part, number> = { shoulders: 0.36, hips: 0.66, heels: 0.84 };
const TOP = 0.6;
const DOWN = 1.06;
/** Half a gold window (of a flight): shoulders to hips is all of it, and this much either way is as good. */
const GOLD = 0.015;

/** What a clean jump off a fair run clears (m), and what each part of the body can add to that or take off. */
const CLEAN = 2.28;
const ARCHED = 0.05;
const FLAT = -0.24;
/** The hips' own thickness, lying on their back (m). */
const THICK = 0.18;
/** A clearance under this only just stays up (m). */
const BRUSH = 0.015;
/** How near the ninth clap counts as on it (s), and what each second beyond a sixtieth of one costs (m). */
const ON = 0.045;
const DRIFT = 1.25;
/** Jumping more than this long before the ninth clap (s) is not a jump at that bar at all. */
const TOO_SOON = 0.3;

const CENTRE = new Vector3(HIGH.barX - FOOT.x - RADIUS * Math.sin(ROUND), 0, HIGH.z + FOOT.z - RADIUS * Math.cos(ROUND));

/** Where the feet are after so many metres of the run, and which way they are going (yaw). */
export function runUp(metres: number): { x: number; z: number; yaw: number; bend: number } {
    const left = RUN - metres;
    if (left >= BEND) return { x: CENTRE.x - (left - BEND), z: CENTRE.z + RADIUS, yaw: Math.PI / 2, bend: 0 };
    const a = ROUND - Math.max(0, left) / RADIUS;
    const past = Math.max(0, -left);
    return { x: CENTRE.x + RADIUS * Math.sin(a) + Math.cos(a) * past, z: CENTRE.z + RADIUS * Math.cos(a) - Math.sin(a) * past, yaw: Math.PI / 2 + a, bend: clamp(a / 0.3, 0, 1) };
}

/** A smooth line through [at, value] points. */
function glide(keys: readonly (readonly [number, number])[], u: number): number {
    const last = keys.length - 1;
    if (u <= keys[0][0]) return keys[0][1];
    if (u >= keys[last][0]) return keys[last][1];
    let i = 0;
    while (u > keys[i + 1][0]) i++;
    const slope = (k: number) => (k <= 0 || k >= last ? 0 : (keys[k + 1][1] - keys[k - 1][1]) / (keys[k + 1][0] - keys[k - 1][0]));
    const [t0, v0] = keys[i];
    const [t1, v1] = keys[i + 1];
    const w = t1 - t0;
    const x = (u - t0) / w;
    const m0 = i === 0 ? (v1 - v0) / w : slope(i);
    const m1 = i + 1 === last ? (v1 - v0) / w : slope(i + 1);
    return v0 * (2 * x ** 3 - 3 * x * x + 1) + m0 * w * (x ** 3 - 2 * x * x + x) + v1 * (3 * x * x - 2 * x ** 3) + m1 * w * (x ** 3 - x * x);
}

const ease = (x: number) => {
    const k = clamp(x, 0, 1);
    return k * k * (3 - 2 * k);
};

/** How far tipped backwards, from leaving the ground to landing on the shoulders. */
const TIP = [[0, 0.08], [0.12, -0.16], [OVER.shoulders, -1.12], [0.5, -1.32], [OVER.hips, -1.6], [OVER.heels, -1.98], [DOWN, -2.12]] as const;

/** Test bot: how many quicker claps it asks for (`?greed=2`). */
const BOT_CLAPS = __PP_DEBUG__ ? clamp(Math.floor(Number(query("greed")) || 0), 0, CLAPS.most) : 0;

interface Jumper {
    c: Competitor;
    a: Athlete;
    phase: "wait" | "run" | "fly" | "land" | "limbo" | "short" | "hung" | "done";
    t: number;
    bar: number;
    /** Hips above the ground, standing (m). */
    hip: number;
    /** The claps, and the feet: whose the rhythm is depends on who is jumping. */
    run: Approach;
    clock: number;
    ribbon: StrideRibbon | null;
    side: 1 | -1;
    lastFoot: number;
    lastClap: number;
    hips: Vector3;
    /** Where they left the ground, going which way. */
    from: Vector3;
    yaw: number;
    /** The flight's own clock (0..1 and a bit). */
    u: number;
    /** What the run and the jump made: the height a body with no mistakes in it would clear (m). */
    height: number;
    /** When the arch began and ended on the flight's clock (NaN: not yet). */
    arched: number;
    kicked: number;
    /** The button that jumped is still down. */
    still: boolean;
    /** How far the body has gone into the arch, and out of it with the heels coming up: what is drawn. */
    arch: number;
    kick: number;
    /** What each part had to spare as it went over (m), once it has. */
    spare: Partial<Record<Part, number>>;
    /** Rivals: which part gives, if anything does, and what the jump was worth. */
    gives: Part;
    power: number;
    /** The part that met the bar. */
    hit: Part | null;
    /** What went wrong, for the coach: the worst of these is what they are told. */
    cost: { what: string; m: number }[];
    cleared: boolean;
    touched: boolean;
    /** Never let go: still arched on the bed, and rocking. */
    rock: boolean;
    tip: number;
    /** Metres a second along the ground, when it is not the run's. */
    speed: number;
    bump: boolean;
    warned: boolean;
}

export class HighJump extends BarEvent {
    private _jump: Jumper | null = null;
    private _strip: FlopStrip | null = null;
    private _card: ClapCard | null = null;
    private _view: Vector3 | null = null;
    protected override readonly stand: BarStand = this.game.stadium.high;
    protected override readonly rules = {
        low: 1.9,
        high: 2.6,
        step: 0.02,
        start: 2.16,
        under: 0.12,
        rival: { base: 2.08, skill: 0.32, hard: 0.045, wobble: 0.07, slip: 0.12, care: 0.42 },
        bot: [2.3, 2.38, 2.42],
        botCare: 1.5,
        lines: [tr("How high? It is only a bar. It has never hurt anybody much."), tr("Pick a number, and then go and lie on top of it."), tr("Higher than the last one, that is all they ask.")],
    };
    protected override liveDrill = { title: t("HOLD, AND LET GO"), coach: t("The whole jump, at a friendly bar. Hold as your shoulders cross it, and let go once your hips have.") };
    protected override replayLines = {
        ok: [t("Watch the hips. Up, over, and thank you."), t("Backwards, over a bar, on purpose. Here it is again."), t("Look at the heels tuck up at the end. Beautiful."), t("The crowd clapped that one over.")],
        foul: [t("Most of that jump was very good. Here is the rest."), t("One part of the body did not get the message."), t("The bar was only standing there."), t("Let us find out which bit it was.")],
    };

    protected setup(): void {
        this.placeBench();
        this.stand.raise(2.1, true);
        for (const s of this.game.stadium.screens) this.game.stadium.drawScreen(s, t("HIGH JUMP"), say("FINAL"), this.info.color);
        this.game.stadium.crowd.excitement = 0.3;
    }

    protected benchPosition(i: number): { pos: Vector3; heading: number } {
        return { pos: new Vector3(HIGH.barX - 13.2 + (i % 4) * 1.15, 0, HIGH.z - 5.6 - Math.floor(i / 4) * 1.2), heading: 0.55 };
    }

    protected override returnToBench(c: Competitor): void {
        super.returnToBench(c);
        const a = this.ath(c);
        a.groundY = 0;
        a.bank = 0;
    }

    public dispose(): void {
        this._jump?.ribbon?.el.remove();
        this.stand.reset();
        for (const c of this.field) {
            const a = this.ath(c);
            a.pivot = null;
            a.tumble = 0;
            a.bank = 0;
            a.groundY = 0;
        }
        this._clear();
        this.disposeField();
        this.game.hud.speedlines(0);
    }

    protected override pickShot(): { position: Vector3; target: Vector3; fov: number } {
        return { position: new Vector3(HIGH.barX - 5.6, 1.45, HIGH.z + 5.4), target: new Vector3(HIGH.barX - 0.2, 1.62, HIGH.z - 0.1), fov: 0.72 };
    }

    // ------------------------------------------------------------------ the attempt

    protected async script(): Promise<void> {
        const g = this.game;
        g.cam.shot({ position: new Vector3(HIGH.barX - 10.5, 3.3, HIGH.z + 9.6), target: new Vector3(HIGH.barX - 1, 1.4, HIGH.z), fov: 0.8 }, true);
        g.hud.badge(this.info, this.goes(t("Final · 3 attempts"), t("Final · 1 attempt")));
        await this.showIntro();
        await this.runRounds();
        g.hud.hidePrompt();
        await this.wait(0.8);
        await this.celebrateWinner("celebrateJump", t("HIGH JUMP RESULTS"));
        this.finishField();
    }

    private _clear(): void {
        const hud = this.game.hud;
        hud.custom("flop", null);
        hud.custom("claps", null);
        hud.custom("stride1", null);
        this._strip = null;
        this._card = null;
    }

    protected async attempt(c: Competitor, showcase: boolean): Promise<number> {
        const g = this.game;
        const a = this.ath(c);
        this._jump = null;
        this._clear();
        g.input.resetMash();
        const human = c.isPlayer;
        const bar = this.practicing ? PRACTICE_BAR : human ? await this.nameHeight(c) : this.rivalBar(c);
        this.asked.set(c.id, bar);
        this.stand.raise(bar);
        this.putToSofa(c, bar);

        const at = runUp(0);
        a.teleport(new Vector3(at.x, 0, at.z), at.yaw);
        a.groundY = 0;
        a.bank = 0;
        a.play("askClaps", { fade: 0 });
        a.setExpression("determined");
        const ctl = human ? this.take(c) : null;
        const power = human ? 0 : this.rivalWorth(c);
        const roll = chance();
        const j: Jumper = {
            c, a, phase: "wait", t: 0, bar, hip: a.dims.legLength * 1.05, run: new Approach(!!ctl?.bot), clock: 0, ribbon: null, side: 1, lastFoot: 0, lastClap: 0,
            hips: new Vector3(at.x, a.dims.legLength, at.z), from: new Vector3(), yaw: at.yaw, u: 0, height: 0, arched: NaN, kicked: NaN, still: false, arch: 0, kick: 0, spare: {},
            gives: roll < 0.5 ? "heels" : roll < 0.85 ? "hips" : "shoulders", power, hit: null, cost: [], cleared: false, touched: false, rock: false, tip: 0, speed: 0, bump: false, warned: false,
        };
        this._jump = j;
        const note = this.attemptNote(c, this.round);
        g.hud.lowerThird("", flagDataUrl(c.nation, 66, 44), c.name, this.practicing ? note : t("{bar} m · {note}", { bar: bar.toFixed(2), note }));
        this._view = null;
        g.cam.follow((dt) => this._shot(j, dt), true, 5, 7);
        this.replayExtra = { frame: this._replayFrame(j), last: 6.4, tail: 0.9 };
        if (ctl) {
            j.ribbon = new StrideRibbon({ leanGauge: false });
            g.hud.custom("stride1", j.ribbon.el);
            const ask = () => {
                j.run.claps = (j.run.claps + 1) % (CLAPS.most + 1);
                this._card?.set(j.run.claps, Math.round(j.run.claps * CLAPS.worth * 100));
                g.audio.blip(0.9 + 0.25 * j.run.claps);
                a.setExpression(j.run.claps ? "joy" : "determined");
            };
            this._card = new ClapCard(ask, g.party ? { player: c.playerIndex ?? 1 } : {});
            g.hud.custom("claps", this._card.el);
            this.promptFor(c, ["left", "right"], t("Set off, and tap on the claps"));
            g.hud.touch(["l", "r", "a"], say("CLAPS"));
            const t0 = this.time;
            let set = false;
            await this.until(() => {
                if (ctl.bot) {
                    if (!set && this.time - t0 > 0.5) {
                        set = true;
                        while (j.run.claps < BOT_CLAPS) ask();
                    }
                    return this.time - t0 > 1;
                }
                if (this.time - t0 > 0.3 && ctl.pressed("action")) ask();
                return ctl.pressed("left") || ctl.pressed("right");
            });
            j.side = ctl.pressed("left") ? 1 : -1;
            j.run.begin(j.side > 0 ? "left" : "right");
            g.hud.custom("claps", null);
            this._card = null;
            g.replay.begin([a], [this.stand.bar, this.stand.pegs]);
            g.hud.touch(["l", "r", "a"], say("JUMP"));
        } else await this.wait(showcase ? 1.4 : 1);
        g.hud.hideLowerThird();
        a.play("run", { fade: 0.16 });
        j.phase = "run";
        j.t = 0;
        await this.until(() => j.phase === "done");
        g.hud.hidePrompt();
        g.hud.touch(null);
        this._clear();
        a.bank = 0;
        return j.cleared ? j.bar : NaN;
    }

    // ------------------------------------------------------------------ cameras

    private _shot(j: Jumper, dt: number): { position: Vector3; target: Vector3; fov: number } {
        const { barX, z } = HIGH;
        const h = j.hips;
        const want = { position: new Vector3(), target: new Vector3(), fov: 0.7 };
        if (j.phase === "fly") {
            // almost along the bar: what is over it and what is not can be seen
            const k = clamp(j.u / 0.5, 0, 1);
            const y = lerp(h.y, j.bar, 0.3 + 0.45 * k);
            want.position.set(barX - 3.1 + 0.6 * k, Math.max(1.75, y * 0.82 + 0.42), z + 5.6 - 0.5 * k);
            want.target.set(lerp(h.x, barX, 0.35 + 0.35 * k), y - 0.06, z - 0.1);
            want.fov = 0.56;
        } else if (j.phase === "land" || j.phase === "done" || j.phase === "hung") {
            want.position.set(h.x + 1.6, 1.95, z + 5.4);
            want.target.set(h.x - 0.3, lerp(1.45, h.y, 0.3), z - 0.3);
            want.fov = 0.6;
        } else if (j.phase === "limbo") {
            // level with the bar, to see how far under it they are
            want.position.set(barX - 1.3, 1.25, z + 5);
            want.target.set(barX - 0.15, 1.25, z - 0.6);
            want.fov = 0.6;
        } else if (j.phase === "short") {
            want.position.set(barX - 2.7, 1.55, z + 5.4);
            want.target.set(lerp(h.x, barX, 0.5), 1.25, z);
            want.fov = 0.64;
        } else {
            // alongside down the straight, and then left standing on the outside of the bend as they lean away round it
            const near = ease((j.run.steps - 3.2) / 4.6);
            const lead = clamp(j.run.steps / 3, 0, 1);
            const far = new Vector3(barX - 4.3, 1.7, z + 6.3);
            const beside = new Vector3(h.x + 1.1 + 1.1 * lead, 1.4, h.z + 4.9);
            Vector3.LerpToRef(beside, far, near, want.position);
            Vector3.LerpToRef(new Vector3(h.x + 0.5 + 1.1 * lead, 1.15, h.z), new Vector3(lerp(h.x, barX, 0.55), 1.4, z + 0.3), near, want.target);
            want.fov = 0.68;
        }
        if (!this._view) this._view = want.target.clone();
        else Vector3.LerpToRef(this._view, want.target, 1 - Math.exp(-dt * 9), this._view);
        return want;
    }

    /** The replay's own angles: along the bar, from the far side of the bed, and close. */
    private _replayFrame(j: Jumper): (mode: ReplayCam) => { position: Vector3; target: Vector3; fov: number } | null {
        const root = j.a.root;
        const { barX, z } = HIGH;
        return (mode) => {
            const p = root.position.add(new Vector3(0, j.hip, 0).applyRotationQuaternion(root.rotationQuaternion!));
            if (p.x < barX - 5.4) return null;
            if (j.bar - p.y > 0.9 && p.x < barX + 0.6 && mode === "tele") return { position: new Vector3(barX - 1.3, 1.25, z + 5.2), target: new Vector3(barX - 0.2, 1.25, z - 0.6), fov: 0.6 };
            const outside = mode === "tele" || p.x < barX - 2.2;
            if (!outside && mode === "lead") return { position: new Vector3(barX + 5.2, 2.3, z + 2.4), target: new Vector3(lerp(p.x, barX, 0.5), clamp(p.y, 1.2, 2.7) - 0.05, z), fov: 0.6 };
            if (!outside) return { position: new Vector3(barX - 1.5, Math.max(1.3, p.y + 0.15), z + 3.9), target: new Vector3(lerp(p.x, barX, 0.4), p.y, z), fov: 0.56 };
            // from the outside of the bend: with them round it, and closing on the bar as they get there
            const near = ease((p.x - barX + 4.4) / 3.2);
            return { position: new Vector3(barX - 4.4, 1.7, z + 9.4), target: new Vector3(lerp(p.x, barX - 0.2, 0.5 * near), 1.05 + 0.42 * p.y, lerp(p.z, z, near)), fov: lerp(0.62, 0.4, near) };
        };
    }

    // ------------------------------------------------------------------ simulation

    protected tick(dt: number): void {
        this.stand.update(dt);
        const j = this._jump;
        if (!j) return;
        j.t += dt;
        switch (j.phase) {
            case "wait":
                this._claps(j, dt);
                break;
            case "run":
                this._run(j, dt);
                break;
            case "fly":
                this._fly(j, dt);
                break;
            case "land":
                this._bed(j);
                break;
            case "limbo":
                this._limbo(j, dt);
                break;
            case "short":
                this._short(j, dt);
                break;
            case "hung":
                this._hung(j, dt);
                break;
        }
    }

    /** Standing at the end of the run, clapping along with a stadium. */
    private _claps(j: Jumper, dt: number): void {
        const g = this.game;
        j.clock += dt * (1 + 1.5 * CLAPS.quicker * j.run.claps) * 1.75;
        j.a.anim.params.phase = j.clock;
        g.stadium.crowd.clapAlong(j.clock, clamp(j.t * 1.5, 0, 1));
        const n = Math.floor(j.clock);
        if (n !== j.lastClap) {
            j.lastClap = n;
            g.audio.claps(j.c.isPlayer ? 0.6 + 0.2 * j.run.claps : 0.4);
            this._card?.beat();
        }
    }

    private _run(j: Jumper, dt: number): void {
        const g = this.game;
        const a = j.a;
        const run = j.run;
        const ctl = j.c.isPlayer ? g.controls(j.c) : null;
        if (ctl) {
            run.window = g.hype.window;
            run.lag = g.lag;
            const taps = { left: !ctl.bot && ctl.pressed("left"), right: !ctl.bot && ctl.pressed("right") };
            // (the tap they set off with was the first foot)
            for (const e of run.update(dt, j.t <= dt * 1.5 ? { left: false, right: false } : taps)) {
                if (e.kind === "groove" && e.on) {
                    g.hud.popup(t("In step!"), 50, 70, TONE.great);
                    g.hype.add(0.3);
                }
                if (e.kind !== "plant") continue;
                j.ribbon!.result(e.beat, e.grade, e.err);
                g.rumble.play(e.grade === "perfect" || e.grade === "good" ? "step" : "scuff", ctl.channel);
            }
            j.ribbon!.update(dt, run, t("{n} km/h", { n: (run.speed * 3.6).toFixed(0) }));
            g.hud.litKey("left", ctl.down("left"), ctl.channel);
            g.hud.litKey("right", ctl.down("right"), ctl.channel);
        } else run.update(dt, { left: false, right: false });
        // (a rival's feet are their own affair: only the clock is used)
        const steps = run.steps;
        const metres = run.metres;
        const at = runUp(metres);
        a.position.set(at.x, 0, at.z);
        a.heading = at.yaw;
        a.bank = -0.36 * at.bend * clamp(run.speed / 6.5, 0, 1);
        const i = Math.min(JUMP - 1, Math.floor(steps));
        a.anim.params.phase = (j.side > 0 ? 0 : 0.5) + steps / 2;
        a.anim.params.strideDistance = 2 * STRIDES[i];
        a.anim.params.speed = clamp(run.speed / 9.5, 0, 1);
        a.anim.params.drive = 0;
        a.anim.params.wobble = 0;
        a.play("run", { fade: 0.16 });
        if (a.expression !== "effort" && steps > 4) a.setExpression("effort");
        j.hips.set(at.x, j.hip, at.z);
        g.hud.speedlines((run.speed - 6.4) / 3);
        // the stand claps every foot down, and the last of them loudest
        g.stadium.crowd.clapAlong(steps, 1);
        const n = Math.floor(steps) + 1;
        if (n <= JUMP) {
            g.beat(`claps:${this.round}:${n}`, run.timeTo(n), (when) => {
                g.audio.claps((j.c.isPlayer ? 0.55 : 0.35) + 0.05 * n + (n === JUMP ? 0.25 : 0), when);
                g.audio.step(0.5 + 0.06 * n, when);
            });
        }
        if (Math.floor(steps) !== j.lastFoot) {
            j.lastFoot = Math.floor(steps);
            if (g.wet) g.fx.burst("dust", new Vector3(at.x - 0.1, 0.05, at.z), 3, 0.1, 0.6);
        }
        const err = run.jumpError();
        if (!ctl) {
            if (steps >= JUMP) this._takeOff(j, 0);
            return;
        }
        if (steps > JUMP - 3.4) this.promptFor(j.c, ["action"], t("Jump on the last clap!"));
        const pressed = ctl.bot ? err + dt >= slipAt(`jump:${this.round}`, 0.8) : ctl.pressed("action");
        if (pressed) {
            if (steps < 3) {
                if (!j.warned) g.hud.popup(t("Not yet"), 50, 60, TONE.warn);
                j.warned = true;
            } else if (err < -TOO_SOON) return this._tooSoon(j);
            else return this._takeOff(j, err);
        }
        if (err > Math.max(WINDOW.outer, WINDOW.good * g.hype.window + 0.03)) this._ranOn(j);
    }

    /** Off the ground: what the run and the jump were worth is settled here, and the rest is shape. */
    private _takeOff(j: Jumper, err: number): void {
        const g = this.game;
        const a = j.a;
        j.phase = "fly";
        j.t = 0;
        j.u = 0;
        j.from.set(a.position.x, j.hip * 0.98, a.position.z);
        j.yaw = a.heading;
        this.sofa?.lock();
        g.audio.thud(0.6);
        g.audio.whoosh(1.1, 0.35);
        g.fx.burst("dust", new Vector3(a.position.x, 0.05, a.position.z), 6, 0.16, 0.8);
        g.buzz("plant", j.c);
        g.hud.speedlines(0);
        a.anim.params.side = j.side;
        a.anim.params.amount = 0;
        a.anim.params.aux = 0;
        a.anim.params.drive = 0;
        a.play("flop", { fade: 0.1 });
        this._clear();
        g.stadium.crowd.cheer(0.45, 0.3);
        if (!j.c.isPlayer) {
            j.height = j.power;
            g.setTimeScale(0.7);
            return;
        }
        const ctl = g.controls(j.c);
        const w = g.hype.window;
        const e = Math.abs(err);
        const q = e <= ON * w ? "perfect" : e <= WINDOW.good * w ? "good" : "off";
        const run = (j.run.form - 0.82) * 0.4;
        const jump = Math.max(-0.26, 0.05 - DRIFT * Math.max(0, e / w - 1 / 60));
        // the quicker claps pay whoever was still on them at the end
        const claps = j.run.claps * CLAPS.worth * clamp((j.run.form - 0.45) / 0.35, 0, 1);
        j.height = CLEAN + run + jump + claps + (g.hype.speed - 1) * 0.8;
        const ms = Math.round(e * 1000);
        j.cost.push({ what: t("feet off the claps"), m: Math.max(0, -run) }, { what: err < 0 ? t("jumping {n} ms early", { n: ms }) : t("jumping {n} ms late", { n: ms }), m: Math.max(0, 0.02 - jump) });
        j.still = true;
        ctl.loosen();
        g.hud.popup(q === "perfect" ? t("On the clap!") : q === "good" ? t("Good spring") : err < 0 ? t("Early! {n} ms", { n: ms }) : t("Late! {n} ms", { n: ms }), 50, 66, q === "perfect" ? TONE.great : q === "good" ? TONE.good : TONE.warn);
        if (q === "perfect") {
            g.audio.perfect();
            this.credit(j.c, 0.5, "perfectJumps");
        }
        if (j.run.form >= 0.85) this.credit(j.c, 0.5, "cleanRuns");
        this.verdict = "";
        g.impact("light");
        g.replay.mark(q === "perfect" ? t("ON THE CLAP") : q === "off" ? (err < 0 ? t("EARLY") : t("LATE")) : t("UP"), { cam: "tele", slow: 0.45 });
        this._strip = new FlopStrip({ ...OVER, gold: GOLD * w });
        g.hud.custom("flop", this._strip.el);
        this.promptFor(j.c, [tr("hold action")], t("Hold as your shoulders reach the bar, let go when your hips are over"));
        g.hud.touch(["a"], say("HOLD"));
        g.setTimeScale(SLOW);
    }

    /** What the arch is doing for the hips, for as long as it has been held (m against a clean jump). */
    private _lift(j: Jumper, u: number): number {
        if (!j.c.isPlayer) return ARCHED;
        if (isNaN(j.arched)) return FLAT;
        const to = Math.min(u, OVER.hips, isNaN(j.kicked) ? Infinity : j.kicked + GOLD * 0.5 * this.game.hype.window);
        const held = clamp((to - Math.max(OVER.shoulders, j.arched - GOLD * 0.5)) / (OVER.hips - OVER.shoulders), 0, 1);
        return FLAT + (ARCHED - FLAT) * (1 - (1 - held) ** 1.2);
    }

    /** What the shoulders had: leaning back before they were up there costs a little, however early it was. */
    private _backOff(j: Jumper): number {
        const early = (OVER.shoulders - (isNaN(j.arched) ? 1 : j.arched)) * AIR;
        return ARCHED - clamp((early - GOLD * AIR * this.game.hype.window) * 2, 0, 0.12);
    }

    /** What the heels had: they need a moment to come up, and get it only once the arch is let go. */
    private _heels(j: Jumper): number {
        const go = isNaN(j.kicked) ? OVER.heels + 0.02 : j.kicked;
        return ARCHED - Math.max(0, (go - OVER.hips) * AIR - (GOLD * this.game.hype.window + 0.008) * AIR) * 3;
    }

    private _fly(j: Jumper, dt: number): void {
        const g = this.game;
        const a = j.a;
        const human = j.c.isPlayer;
        const was = j.u;
        j.u += dt / AIR;
        const u = j.u;
        if (human) this._shape(j, u);
        else {
            if (u >= OVER.shoulders && isNaN(j.arched)) j.arched = OVER.shoulders;
            if (u >= OVER.hips && isNaN(j.kicked)) j.kicked = OVER.hips;
        }
        const arching = !isNaN(j.arched) && isNaN(j.kicked);
        j.arch += ((arching ? 1 : 0) - j.arch) * (1 - Math.exp((-dt / AIR) * (arching ? 15 : 22)));
        j.kick += ((isNaN(j.kicked) ? 0 : 1) - j.kick) * (1 - Math.exp((-dt / AIR) * 14));
        // up to the top and down again: the hips ride on the arch
        const rise = j.height + THICK - j.from.y;
        const lift = this._lift(j, u) * ease((u - 0.22) / 0.36) * (1 - ease((u - OVER.heels) / 0.2));
        const y = u < TOP ? j.from.y + rise * (1 - (1 - u / TOP) ** 3) : j.from.y + rise - 4.7 * ((u - TOP) * AIR) ** 2;
        const x0 = j.from.x - HIGH.barX;
        j.hips.set(HIGH.barX + glide([[0, x0], [OVER.shoulders, -0.38], [OVER.hips, 0.03], [OVER.heels, 0.42], [DOWN, 0.95]], u), y + lift, lerp(j.from.z, HIGH.z - 0.55, clamp(u / DOWN, 0, 1)));
        a.anim.params.amount = clamp(u, 0, 1);
        a.anim.params.aux = j.arch;
        a.anim.params.drive = j.kick;
        a.pivot = j.hips;
        a.pivotHeight = j.hip;
        a.bank *= Math.exp(-dt * 7);
        a.heading = lerp(j.yaw, 1.5 * Math.PI, ease(u / 0.44));
        a.tumble = j.tip = glide(TIP, u);
        this._strip?.update(u, arching, !isNaN(j.kicked) || !!j.hit);
        for (const part of ["shoulders", "hips", "heels"] as const) if (was < OVER[part] && u >= OVER[part]) this._cross(j, part);
        if (j.phase !== "fly") return;
        if (u > 0.9 && j.hips.y <= HIGH.bedTop + 0.24) this._touchdown(j);
    }

    /** The hold: from the shoulders to the hips. Somebody who never let go of the jump is arching already. */
    private _shape(j: Jumper, u: number): void {
        const g = this.game;
        const ctl = g.controls(j.c);
        const late = ctl.bot ? 0 : g.lag / AIR;
        const say = (text: string, tone: string, y = 58) => g.hud.popup(text, 50, y, tone);
        const ms = (d: number) => Math.round((Math.abs(d) * AIR * 1000) / Math.max(0.05, g.timeScale * g.speed));
        let down: boolean;
        if (ctl.bot) {
            const from = OVER.shoulders + slipAt(`arch:${this.round}`) / AIR;
            const to = OVER.hips + 0.008 + slipAt(`kick:${this.round}`) / AIR;
            down = u >= from && u < Math.max(to, from + 0.02);
            j.still = false;
        } else down = ctl.held;
        if (j.still) {
            if (!down) j.still = false;
            else if (u > 0.14 && isNaN(j.arched)) j.arched = 0.14;
        }
        if (isNaN(j.arched)) {
            if (!down || j.still || u >= OVER.heels) return;
            j.arched = u - late;
            const d = j.arched - OVER.shoulders;
            const gold = Math.abs(d) <= GOLD * g.hype.window;
            const soon = d < 0;
            say(gold ? t("ARCH!") : soon ? t("Too soon! {n} ms", { n: ms(d) }) : t("Late arch! {n} ms", { n: ms(d) }), gold ? TONE.great : TONE.warn);
            j.cost.push({ what: soon ? t("arching {n} ms too soon", { n: ms(d) }) : t("arching {n} ms late", { n: ms(d) }), m: gold ? 0 : 0.011 });
            if (gold) {
                g.audio.perfect();
                this.credit(j.c, 0.5, "perfectArches");
            }
            g.audio.whoosh(1.25, 0.25);
            g.replay.mark(gold ? t("THE ARCH") : "", { cam: "close", slow: 0.3 });
            this.promptFor(j.c, ["action"], t("Hold it... and let go when your hips are over"));
            return;
        }
        if (!isNaN(j.kicked) || down) return;
        // let go of before it did anything: there is still time to have another go at it
        if (u - late < OVER.shoulders) {
            j.arched = NaN;
            return;
        }
        j.kicked = u - late;
        const d = j.kicked - OVER.hips;
        const gold = Math.abs(d) <= (GOLD + 0.008) * g.hype.window;
        say(gold ? t("KICK!") : d < 0 ? t("Let go too soon! {n} ms", { n: ms(d) }) : t("Let go late! {n} ms", { n: ms(d) }), gold ? TONE.great : TONE.warn, 50);
        j.cost.push({ what: d < 0 ? t("letting go {n} ms too soon", { n: ms(d) }) : t("letting go {n} ms late", { n: ms(d) }), m: gold ? 0 : 0.012 });
        if (gold) {
            g.audio.perfect();
            this.credit(j.c, 0.5, "perfectKicks");
        }
        g.audio.whoosh(1.5, 0.3);
        g.hud.hidePrompt();
    }

    /** A part of the body goes over the bar, or does not. */
    private _cross(j: Jumper, part: Part): void {
        const g = this.game;
        const human = j.c.isPlayer;
        let own: number;
        if (!human) own = part === j.gives ? 0 : 0.05;
        else own = part === "shoulders" ? this._backOff(j) : part === "hips" ? this._lift(j, OVER.hips) : this._heels(j);
        const spare = (j.spare[part] = j.height + own - j.bar);
        const cm = Math.round(spare * 100);
        if (human && !j.hit) this._strip?.stamp(part, spare < 0 ? Math.min(-1, cm) : cm);
        if (j.hit) return;
        if (spare < -1e-6) {
            j.hit = part;
            // never arched at all, and near enough to be sitting on it
            if (human && !this.practicing && part === "hips" && isNaN(j.arched) && spare > -0.34) return this._hang(j);
            this.stand.knock(part === "heels" ? 0.5 : 1.1 + chance() * 0.4, part === "heels" ? 1.1 : 0.4, chance() < 0.5 ? 1 : -1);
            g.audio.clank();
            this._measure(j);
        } else if (part === "heels") this._measure(j);
    }

    /** All of them over, or one of them not: the picture holds and says which, by how much, and why. */
    private _measure(j: Jumper): void {
        const g = this.game;
        const parts = Object.entries(j.spare) as [Part, number][];
        const [part, spare] = parts.reduce((a, b) => (b[1] < a[1] ? b : a));
        j.cleared = !j.hit;
        const cm = Math.max(j.cleared ? 0 : 1, Math.round(Math.abs(spare) * 100));
        if (j.cleared && spare < BRUSH) {
            this.stand.rattle(1);
            g.audio.clank();
        }
        if (j.c.isPlayer) {
            // the shape's own mistakes are worth what they cost the part that was lowest
            const lost = ARCHED - (spare + j.bar - j.height);
            const shape = j.cost.slice(2).filter((c) => c.m > 0);
            for (const c of shape) c.m = lost * (shape.length > 1 && c !== shape[part === "shoulders" ? 0 : shape.length - 1] ? 0.4 : 1);
            if (isNaN(j.arched) && part === "hips") j.cost.push({ what: t("no arch: hold it as your shoulders cross"), m: ARCHED - FLAT });
            if (!isNaN(j.arched) && isNaN(j.kicked) && part === "heels") j.cost.push({ what: t("never letting go"), m: lost });
            const worst = j.cost.reduce((a, b) => (b.m > a.m ? b : a), { what: "", m: 0 });
            const why = worst.m >= 0.02 ? t("Biggest cost: {what} ({n} cm)", { what: worst.what, n: Math.round(worst.m * 100) }) : "";
            const name = t(PART_NAME[part]);
            if (j.cleared) {
                const brush = spare < BRUSH;
                g.replay.mark(brush ? t("IT STAYS UP!") : t("{n} CM TO SPARE", { n: cm }), { cam: "lead", slow: 0.22 });
                this.decider(j.c, brush ? t("IT STAYS UP!") : t("CLEARED BY {n} CM", { n: cm }), brush ? t("{part} had a word with it on the way past", { part: name }) : spare >= 0.12 ? t("Daylight under there. Ask for more next time") : why || t("Every part of you, in the right order"), brush || spare >= 0.12 ? TONE.great : TONE.good, 0.55);
                this.credit(j.c, brush ? 1.2 : 0.7, "clears");
                if (j.run.claps) this.credit(j.c, 0.4, "quickClears");
                if (j.run.claps === CLAPS.most && j.bar >= 2.399) this.credit(j.c, 0.4, "flyingClears");
                if (spare >= 0.12) this.credit(j.c, 0.4, "skyClears");
            } else {
                g.replay.mark(t("{part}, {n} CM", { part: loud(name), n: cm }), { cam: "lead", slow: 0.22 });
                this.verdict = t("{part}, {n} cm", { part: name, n: cm });
                this.decider(j.c, t("{part}, {n} CM", { part: loud(name), n: cm }), why || t("There was nothing wrong with it. The bar was just higher"), TONE.bad, 0.55);
                this.credit(j.c, -0.4, "fouls");
            }
        }
        if (this.practicing && j.c.isPlayer) {
            this.repClean = j.cleared;
            j.phase = "done";
            g.setTimeScale(1);
        }
    }

    private _touchdown(j: Jumper): void {
        const g = this.game;
        const a = j.a;
        j.phase = "land";
        j.t = 0;
        j.touched = false;
        g.setTimeScale(1);
        g.hud.hidePrompt();
        a.heading = -Math.PI / 2;
        a.bank = 0;
        a.groundY = HIGH.bedTop;
        j.rock = j.c.isPlayer && !this.practicing && !isNaN(j.arched) && isNaN(j.kicked);
        if (!j.rock) a.play("matLand", { fade: 0.12, restart: true });
        g.buzz("land", j.c);
        g.audio.thud(0.7);
        g.impact("light", { stop: false });
        g.cam.follow((dt) => this._shot(j, dt), true, 5, 7);
        this._clear();
        if (!j.rock) this.callBar(j.c, j.bar, j.cleared, 2.38);
        this._bed(j);
    }

    /** A bounce, a moment to lie there, and up on the feet. (Or, for a banana, some rocking first.) */
    private _bed(j: Jumper): void {
        const a = j.a;
        const t0 = j.t;
        const lie = HIGH.bedTop + 0.17;
        if (j.rock) return this._banana(j);
        const up = ease((t0 - 1) / 0.5);
        const bounce = t0 < 0.4 ? 0.26 * Math.sin((Math.PI * t0) / 0.4) : t0 < 0.66 ? 0.08 * Math.sin((Math.PI * (t0 - 0.4)) / 0.26) : 0;
        const flat = -Math.PI / 2 + (j.tip + Math.PI / 2) * (1 - ease(t0 / 0.3));
        j.hips.y = lerp(lie + bounce, HIGH.bedTop + j.hip, up);
        a.pivot = j.hips;
        a.tumble = flat * (1 - up);
        if (up > 0 && !j.touched) {
            j.touched = true;
            const best = this.best(j.c);
            a.play(j.cleared && (!isFinite(best) || j.bar > best) ? "celebrateJump" : "sadHands", { fade: 0.35 });
        }
        if (t0 > 2.6) this._offBed(j);
    }

    private _offBed(j: Jumper): void {
        j.a.pivot = null;
        j.a.tumble = 0;
        j.a.position.y = HIGH.bedTop;
        j.phase = "done";
    }

    /** Still arched, so there is no lying down: on over the head and onto the front, and there they rock. */
    private _banana(j: Jumper): void {
        const g = this.game;
        const a = j.a;
        const t0 = j.t;
        const over = 0.62;
        const k = clamp(t0 / over, 0, 1);
        const up = ease((t0 - 2.9) / 0.5);
        const rock = t0 > over ? 0.46 * Math.sin((t0 - over) * 7.4) * Math.exp(-(t0 - over) * 0.62) * (1 - up) : 0;
        const front = -1.5 * Math.PI;
        if (t0 >= over && !j.bump) {
            j.bump = true;
            a.play("banana", { fade: 0.1, restart: true });
            a.setExpression("shock", 2, "wince");
            this.mishap("banana", j.c, { cam: "close", slow: 0.6, hold: 2.2, core: 1.4 });
            g.audio.thud(0.6);
            g.buzz("land", j.c);
        }
        j.hips.x = HIGH.barX + 0.95 + 1.25 * ease(k);
        j.hips.y = lerp(HIGH.bedTop + 0.17 + 0.62 * Math.sin(Math.PI * k) + 0.05 * Math.abs(rock), HIGH.bedTop + j.hip, up);
        a.pivot = j.hips;
        a.tumble = up > 0 ? lerp(front, -2 * Math.PI, up) : lerp(j.tip, front, k) + rock;
        a.anim.params.aux = 1;
        a.anim.params.amount = 1;
        if (t0 > 2.5 && !j.touched) {
            j.touched = true;
            this.callBar(j.c, j.bar, j.cleared, 2.38);
        }
        if (up > 0) a.play("sadHands", { fade: 0.35 });
        if (t0 > 4) this._offBed(j);
    }

    // ------------------------------------------------------------------ going wrong

    private _lost(j: Jumper, verdict: string): void {
        const g = this.game;
        j.t = 0;
        j.cleared = false;
        this.sofa?.lock();
        this.verdict = verdict;
        this._clear();
        g.hud.speedlines(0);
        g.hud.hidePrompt();
        g.setTimeScale(1);
        this.credit(j.c, -0.5, "fouls");
        if (this.practicing) {
            g.hud.stamp(t("No jump"), { tone: TONE.bad, sub: verdict, ms: 1700 });
            this.repClean = false;
        }
    }

    /** No jump at all: they arrive at the bar with nothing planned, and go under it. */
    private _ranOn(j: Jumper): void {
        this._lost(j, t("no jump on the ninth clap"));
        const a = j.a;
        j.phase = "limbo";
        j.speed = 3;
        j.yaw = a.heading;
        a.setExpression("shock", 0.6, "happy");
        a.play("limbo", { fade: 0.22 });
        a.anim.params.amount = 0;
        this.game.audio.comic("wobble");
        g_replay(this, t("ALWAYS ROOM"), "tele");
    }

    private _limbo(j: Jumper, dt: number): void {
        const g = this.game;
        const a = j.a;
        const edge = HIGH.bedFrom - 0.12;
        if (!j.bump) {
            // brakes on, a step back to look at it, and then all the way down to go under something a head higher than they are
            j.speed += (0 - j.speed) * (1 - Math.exp(-dt * 7));
            const turn = ease(j.t / 0.35);
            a.heading = lerp(j.yaw, Math.PI / 2, turn);
            a.bank *= Math.exp(-dt * 8);
            const back = 0.75 * Math.exp(-(((j.t - 0.45) / 0.16) ** 2) / 2);
            const go = 0.78 * ease((j.t - 0.7) / 0.35);
            const dx = Math.sin(a.heading) * j.speed + go - back;
            a.position.x = Math.min(edge, a.position.x + dx * dt);
            a.position.z += Math.cos(a.heading) * j.speed * dt;
            a.anim.params.phase += dt * (0.5 + 1.1 * ease((j.t - 0.5) / 0.3));
            a.anim.params.amount = ease((j.t - 0.35) / 0.4);
            j.hips.set(a.position.x, 0.9, a.position.z);
            if (a.position.x >= edge) {
                // it was going so well
                j.bump = true;
                j.t = 0;
                this.mishap("limbo", j.c, { cam: "tele", slow: 0.6, hold: 2.2, core: 1.8 });
            }
            return;
        }
        // shins against the bed, still leaning the other way; then over, face first
        const wait = 0.7;
        const over = ease((j.t - wait) / 0.42);
        a.anim.params.amount = 1 - over;
        a.tumble = 1.5 * over;
        a.position.y = (HIGH.bedTop + 0.12) * over;
        a.position.x = edge - 0.12 * over;
        if (over >= 1 && !j.touched) {
            j.touched = true;
            a.play("matLand", { fade: 0.12, restart: true });
            a.setExpression("wince", 2);
            g.audio.comic("splat");
            g.audio.thud(0.7);
            g.buzz("land", j.c);
            g.impact("medium", { stop: false });
            g.hud.stamp(t("No jump"), { tone: TONE.bad, sub: this.verdict, ms: 1800 });
        }
        if (j.t > 2.9) {
            a.tumble = 0;
            a.position.y = 0;
            j.phase = "done";
        }
    }

    /** Off the ground a whole stride before anybody else thought it was time. */
    private _tooSoon(j: Jumper): void {
        const g = this.game;
        const a = j.a;
        const ms = Math.round(-j.run.jumpError() * 1000);
        this._lost(j, t("jumped {n} ms too soon", { n: ms }));
        j.phase = "short";
        j.from.set(a.position.x, j.hip, a.position.z);
        j.yaw = a.heading;
        a.anim.params.side = j.side;
        a.anim.params.aux = 0;
        a.anim.params.drive = 0;
        a.play("flop", { fade: 0.1 });
        a.setExpression("joy", 0.5, "shock");
        g.audio.whoosh(1.1, 0.35);
        g.buzz("plant", j.c);
        g_replay(this, t("TOO SOON"), "tele");
    }

    private _short(j: Jumper, dt: number): void {
        const g = this.game;
        const a = j.a;
        const air = 0.78;
        const k = Math.min(1, j.t / air);
        // flat on the back on the apron, and sliding until the bed is in the way
        const stop = HIGH.bedFrom - 0.62;
        const land = Math.min(stop - 0.5, j.from.x + 2.2);
        const slide = ease((j.t - air) / 0.55);
        j.hips.set(k < 1 ? lerp(j.from.x, land, k) : lerp(land, stop, slide), k < 1 ? lerp(j.from.y, 0.17, k * k) + 2.1 * k * (1 - k) : 0.17, lerp(j.from.z, HIGH.z, ease(j.t / (air + 0.5))));
        a.pivot = j.hips;
        a.pivotHeight = j.hip;
        a.bank *= Math.exp(-dt * 7);
        a.anim.params.amount = 0.6 * k;
        a.heading = lerp(j.yaw, 1.5 * Math.PI, ease(k * 1.4));
        a.tumble = (-Math.PI / 2) * ease(k * 1.05);
        if (k >= 1 && !j.touched) {
            j.touched = true;
            a.play("matLand", { fade: 0.08, restart: true });
            a.setExpression("wince", 2.6);
            g.audio.thud(0.9);
            g.audio.sand();
            g.buzz("land", j.c);
            g.impact("medium", { stop: false });
            g.fx.burst("dust", new Vector3(land, 0.06, j.hips.z), 12, 0.3);
        }
        // the bump is enough to shake the bar off its pegs, and there is somebody under it
        if (j.t > air + 0.42 && !this.stand.down) this.stand.knock(-0.95, 0.25, 1);
        if (this.stand.down && !j.bump && this.stand.bar.position.y < 0.5) {
            j.bump = true;
            g.audio.comic("bonk");
            this.mishap("tooSoon", j.c, { cam: "close", slow: 0.4, hold: 1.8, core: 1.1 });
            g.hud.stamp(t("No jump"), { tone: TONE.bad, sub: this.verdict, ms: 1800 });
        }
        if (j.bump) this.stand.carry(new Vector3(j.hips.x + 0.28, 0.36 + 0.05 * Math.abs(Math.sin(j.t * 9)) * Math.exp(-(j.t - air) * 2), j.hips.z));
        if (j.t > air + 3) {
            a.pivot = null;
            a.tumble = 0;
            a.position.set(j.hips.x - 0.4, 0, j.hips.z);
            j.phase = "done";
        }
    }

    /** Sat across it. The pegs think about this for a moment, and start to slide. */
    private _hang(j: Jumper): void {
        const g = this.game;
        const a = j.a;
        this._lost(j, t("sat on it: hold to arch"));
        j.phase = "hung";
        a.play("draped", { fade: 0.12 });
        a.anim.params.amount = 0;
        a.anim.params.aux = 1;
        a.setExpression("shock", 1, "wince");
        g.audio.clank();
        this.stand.rattle(1.5);
        g.cam.follow((dt) => this._shot(j, dt), true, 5, 7);
        g_replay(this, t("NO ARCH"), "lead");
    }

    private _hung(j: Jumper, _dt: number): void {
        const g = this.game;
        const a = j.a;
        const wait = 0.85;
        const down = 1.25;
        const k = clamp((j.t - wait) / down, 0, 1);
        const floor = HIGH.bedTop + 0.1;
        const bar = lerp(j.bar, floor, k * k * 0.35 + k * 0.65);
        a.anim.params.aux = clamp((bar - HIGH.bedTop - 0.1) / 0.7, 0, 1);
        if (j.t > wait && !j.bump) {
            j.bump = true;
            a.anim.params.amount = 1;
            this.mishap("goingDown", j.c, { cam: "lead", slow: 0.7, hold: 2.4, core: 1.6 });
        }
        if (j.t > wait) this.stand.raise(bar, true);
        j.hips.set(HIGH.barX + 0.02, bar + THICK + 0.03, lerp(j.hips.z, HIGH.z - 0.1, 0.05));
        a.pivot = j.hips;
        a.pivotHeight = j.hip;
        a.heading = 1.5 * Math.PI;
        a.bank = 0;
        a.tumble = lerp(j.tip, -Math.PI / 2 - 0.08, ease(j.t / 0.25)) + 0.06 * Math.sin(j.t * 3) * (1 - k);
        if (k < 1) return;
        if (!j.touched) {
            j.touched = true;
            j.tip = a.tumble;
            g.audio.comic("splat");
            g.audio.thud(0.6);
            g.buzz("land", j.c);
        }
        // tipped off the end of the ride
        const off = ease((j.t - wait - down) / 0.4);
        j.hips.x = HIGH.barX + 0.02 + 1.0 * off;
        j.hips.y = lerp(bar + THICK, HIGH.bedTop + 0.17, off);
        if (off >= 1) {
            this.stand.show(j.bar);
            a.play("matLand", { fade: 0.15, restart: true });
            j.phase = "land";
            j.t = 0.42;
            j.touched = false;
            a.groundY = HIGH.bedTop;
            a.heading = -Math.PI / 2;
            this.callBar(j.c, j.bar, false, 9);
        }
    }
}

/** A chapter in the replay, for the ones that end before the bar does. */
function g_replay(e: HighJump, title: string, cam: ReplayCam): void {
    (e as unknown as { game: { replay: { mark(title: string, shot: object): void } } }).game.replay.mark(title, { cam, slow: 0.5 });
}
