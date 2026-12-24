import { SQUAT } from "../anim/lifting";
import type { Athlete } from "../characters/athlete";
import { chance } from "../core/chance";
import { Vector3 } from "../engine/babylon";
import { slipAt } from "../game/hands";
import { flagDataUrl } from "../game/nations";
import type { ReplayCam } from "../game/replay";
import type { BlooperId } from "../game/bloopers";
import type { Competitor } from "../game/types";
import { t, tn, tr } from "../text/t";
import { LiftPanel, type Coming } from "../ui/lift";
import { TONE } from "../ui/tone";
import { BELL, Barbell, Platform, STAGE } from "../world/lifting";
import { EVENTS_LAYOUT } from "../world/layout";
import { BarEvent } from "./barEvent";
import { clamp, lerp } from "./base";
import { BAR, Brain, GRIP, LAMP, Lift, PULL, SHOUT, TILT, ripe, risen, tight, type Fall, type Grade, type Hands } from "./lift";

/**
 * Weightlifting. Three goes at weights you name yourself. The hands go on, the bar comes up, and for as long as
 * it takes you to stand under it there are eight thousand people shouting when to push.
 * The rules are in lift.ts; this is everybody else's job: the body, the bar, the crowd, and falling over.
 */

const L = EVENTS_LAYOUT.weightlifting;
const PRACTICE = 90;
/** The bar's place on the floor, in front of the feet (m). */
const FRONT = 0.17;
/** From the shoulders to a bar held over the head, and how much the arms give to get it there. */
const ABOVE = 0.63;
const GIVE = 1.75;
const FALL_ID: Record<Fall, BlooperId> = { nothing: "emptyHanded", over: "takenAlong", flat: "pinned", plates: "seesaw" };
/** Seconds each way of losing it takes. */
const LONG: Record<Fall, number> = { nothing: 3.3, over: 3.6, flat: 4, plates: 4 };

const ease = (x: number) => {
    const k = clamp(x, 0, 1);
    return k * k * (3 - 2 * k);
};

interface Lifter {
    c: Competitor;
    a: Athlete;
    phase: "wait" | "lift" | "won" | "fall" | "done";
    t: number;
    kg: number;
    l: Lift;
    brain: Brain | null;
    human: boolean;
    /** The legs as they are drawn: a shout is a heave, not a jump cut. */
    up: number;
    /** 1 bent over it .. 0 underneath it, and how far down. */
    over: number;
    down: number;
    /** Seconds since they went under. */
    under: number;
    /** The bar's own fall, once nobody has it. */
    vy: number;
    drops: number;
    /** Which step of a fall has been done. */
    step: number;
    /** Which end went down first (1: the right, as we see it). */
    side: 1 | -1;
    from: Vector3;
    beat: number;
    told: Set<string>;
}

export class Weightlifting extends BarEvent {
    private _lifter: Lifter | null = null;
    private _panel: LiftPanel | null = null;
    private _bell!: Barbell;
    private _stage!: Platform;
    private _eye: Vector3 | null = null;
    protected override bustCall(name: string): string {
        return t("{name} puts that one back where it came from.", { name });
    }

    protected override foulCalls(name: string): string[] {
        return [t("Down it goes! Nothing on the board for {name}.", { name }), t("The bar won that one. No lift for {name}.", { name }), t("Three red lights for {name}.", { name })];
    }

    protected override readonly stand = {
        raise: (kg: number): void => {
            const was = this._bell.kg;
            this._bell.load(kg);
            this._bell.rest(L.x, L.z + FRONT);
            if (kg !== was) this.game.audio.plate(15, 0.35);
        },
    };
    protected override readonly rules = {
        low: BAR.low,
        high: BAR.high,
        step: BAR.step,
        start: 130,
        under: 15,
        rival: { base: 88, skill: 125, hard: 4, wobble: 9, slip: 22, care: 62 },
        bot: [195, 210, 225],
        botCare: 520,
        lines: [tr("How much? They have more in the lorry."), tr("Pick a number you could say to your mother."), tr("It all weighs nothing until you pick it up.")],
        words: { ask: tr("Name your weight"), less: tr("Take off"), more: tr("Put on"), set: tr("Load the bar"), fails: tr("Drops it"), does: tr("Lifts it"), done: tr("Lifted"), miss: tr("No lift"), unit: tr("{n} kg"), digits: 0, tick: 25 },
    };
    protected override unit = tr("{n} kg");
    protected override foulWord = t("No lift");
    protected override liveDrill = { title: t("GRIP, PULL, STAND"), coach: t("The whole lift, with something friendly on the bar. Do each thing as it gets to the line.") };
    protected override replayLines = {
        ok: [t("Up it goes. And up they go after it."), t("Watch the elbows. No, the other elbows."), t("The crowd did a bit of that. Not all of it."), t("All that way up, and then they just drop it.")],
        foul: [t("Let us see where the weight went. Mostly down."), t("The bar had its own ideas about this one."), t("It was going so well, for something that heavy."), t("Here is the moment gravity noticed.")],
    };

    protected setup(): void {
        const g = this.game;
        this._stage = new Platform(g.scene, L.x, L.z);
        this._bell = new Barbell(g.scene, STAGE.y);
        this._bell.home(L.x, L.z);
        this._bell.onRing = (kg, at) => {
            g.audio.plate(kg, 0.8);
            g.fx.burst("dust", new Vector3(at.x, STAGE.y, at.z), 3, 0.12, 0.6);
        };
        for (const m of [...this._bell.meshes, this._stage.mesh]) g.renderer.addShadowCaster(m);
        this._bell.load(120);
        this._bell.rest(L.x, L.z + FRONT);
        this.placeBench();
        for (const s of g.stadium.screens) g.stadium.drawScreen(s, t("WEIGHTLIFTING"), t("FINAL"), this.info.color);
        g.stadium.crowd.excitement = 0.3;
    }

    protected benchPosition(i: number): { pos: Vector3; heading: number } {
        return { pos: new Vector3(L.x - 5.2 - (i % 4) * 1.05, 0, L.z - 1.6 - Math.floor(i / 4) * 1.2), heading: 0.75 };
    }

    protected override formatMark(v: number): string {
        return isFinite(v) ? String(Math.round(v)) : "X";
    }

    protected override returnToBench(c: Competitor): void {
        super.returnToBench(c);
        this._letGo(this.ath(c));
    }

    /** Arms their own length again, and nothing in the hands. */
    private _letGo(a: Athlete): void {
        a.hold = null;
        a.elastic = 1;
        a.pivot = null;
        a.tumble = 0;
        a.bank = 0;
        a.groundY = 0;
    }

    public dispose(): void {
        const g = this.game;
        for (const m of [...this._bell.meshes, this._stage.mesh]) g.renderer.removeShadowCaster(m);
        this._bell.dispose();
        this._stage.dispose();
        for (const c of this.field) this._letGo(this.ath(c));
        g.hud.custom("lift", null);
        this.disposeField();
    }

    protected override pickShot(): { position: Vector3; target: Vector3; fov: number } {
        return { position: new Vector3(L.x + 1.5, 1.5, L.z + 6.6), target: new Vector3(L.x, 0.28, L.z), fov: 0.7 };
    }

    // ------------------------------------------------------------------ the attempt

    protected async script(): Promise<void> {
        const g = this.game;
        g.cam.shot({ position: new Vector3(L.x + 6.5, 3.4, L.z + 9.5), target: new Vector3(L.x - 0.6, 1.1, L.z), fov: 0.72 }, true);
        g.hud.badge(this.info, this.goes(t("Final · 3 attempts"), t("Final · 1 attempt")));
        await this.showIntro();
        await this.runRounds();
        g.hud.hidePrompt();
        await this.wait(0.8);
        await this.celebrateWinner("celebrateFlex", t("WEIGHTLIFTING RESULTS"));
        this.finishField();
    }

    protected async attempt(c: Competitor, showcase: boolean): Promise<number> {
        const g = this.game;
        const a = this.ath(c);
        this._lifter = null;
        g.hud.custom("lift", null);
        this._panel = null;
        this._stage.lamps(0);
        g.input.resetMash();
        const human = c.isPlayer;
        // (they stand behind it while it is loaded)
        a.teleport(new Vector3(L.x, STAGE.y, L.z - 0.1), 0);
        a.groundY = STAGE.y;
        a.play("ready", { fade: 0 });
        a.setExpression("determined");
        const kg = this.practicing ? PRACTICE : human ? await this.nameHeight(c) : this.rivalBar(c);
        this.asked.set(c.id, kg);
        this.stand.raise(kg);
        this.putToSofa(c, kg);
        const ctl = human ? this.take(c) : null;
        const bot = !!ctl?.bot;
        const does = human || this.rivalWorth(c) >= kg;
        const roll = chance();
        const fault: Fall | null = does ? null : roll < 0.36 ? "flat" : roll < 0.6 && kg >= 140 ? "plates" : roll < 0.84 ? "over" : "nothing";
        const brain = !human ? new Brain(() => (chance() + chance() - 1) * 0.03, 0.1, fault) : bot ? new Brain((what) => slipAt(`${what}:${this.round}`), 0.1 + 2.4 * Math.abs(slipAt(`eye:${this.round}`))) : null;
        const j: Lifter = { c, a, phase: "wait", t: 0, kg, l: new Lift(kg, chance), brain, human, up: 0, over: 1, down: 0, under: 0, vy: 0, drops: 0, step: 0, side: 1, from: new Vector3(), beat: 0, told: new Set() };
        this._lifter = j;
        a.elastic = GIVE;
        const note = this.attemptNote(c, this.round);
        g.hud.lowerThird("", flagDataUrl(c.nation, 66, 44), c.name, this.practicing ? note : t("{kg} kg · {note}", { kg, note }));
        this._eye = null;
        g.cam.follow((dt) => this._view(j, dt), true, 5, 7);
        this.replayExtra = { frame: this._replayFrame(j), last: g.players > 2 ? 6.5 : 9.5, tail: 1, brisk: 1.7 };
        if (ctl) {
            this._panel = new LiftPanel(kg, g.party ? (c.playerIndex ?? 1) : 0);
            g.hud.custom("lift", this._panel.el);
            this._feed(j, 0);
            this.promptFor(c, ["action"], t("Take the bar"));
            g.hud.touch(["l", "r", "a"], t("GRIP"));
            const since = this.time;
            await this.until(() => (bot ? this.time - since > 0.9 : (this.time - since > 0.25 && ctl.pressed("action")) || this.time - since > 9));
            ctl.loosen();
            this.promptFor(c, [tr("hold action")], t("Press at the line and hold. Let go at the next one"));
            g.replay.begin([a], [...this._bell.parts, ...this._stage.meshes]);
        } else await this.wait(showcase ? 1.2 : 0.8);
        g.hud.hideLowerThird();
        a.play("lift", { fade: 0.2 });
        j.phase = "lift";
        j.t = 0;
        j.l.begin();
        g.audio.whoosh(0.7, 0.2);
        await this.until(() => j.phase === "done");
        g.hud.hidePrompt();
        g.hud.touch(null);
        g.hud.custom("lift", null);
        this._panel = null;
        return j.l.phase === "good" ? kg : NaN;
    }

    // ------------------------------------------------------------------ cameras

    private _view(j: Lifter, dt: number): { position: Vector3; target: Vector3; fov: number } {
        const { x, z } = L;
        // (the panel has the bottom third of the picture: the feet have to be above it)
        const want = { position: new Vector3(x + 0.85, 1.45, z + 5.1), target: new Vector3(x, 0.86, z), fov: 0.72 };
        const s = j.l.phase;
        if (j.phase === "fall") {
            const f = j.l.fall!;
            if (f === "over") {
                want.position.set(x + 2.6, 2.1, z + 3.4);
                want.target.set(x, 0.7, Math.min(z - 0.6, j.a.position.z - 0.8));
                want.fov = 0.62;
            } else if (f === "plates") {
                want.position.set(x - j.side * 0.6, 1.5, z + 5.9);
                want.target.set(x - j.side * 0.9 * ease(j.t), 1.1, z);
                want.fov = 0.68;
            } else if (f === "flat") {
                // (the referee's opinion goes across the top half: the face stays under it)
                want.position.set(x + 0.5, 1.15, z + 3.9);
                want.target.set(x, 1.16, z);
                want.fov = 0.72;
            } else {
                want.position.set(x + 0.55, 1.2, z + 4.5);
                want.target.set(x, 1.62, z);
                want.fov = 0.84;
            }
        } else if (s === "stand" || s === "hold" || s === "good") {
            // from low down, with the stand filling the picture behind them
            const near = ease(j.l.phase === "stand" ? 0.3 + 0.3 * j.up : 1);
            want.position.set(x + 0.7 - 0.45 * near, 1.0 - 0.3 * near, z + 5.1 - 0.35 * near);
            want.target.set(x, 0.9 + 0.12 * clamp(j.up, 0, 1), z);
            want.fov = 0.74;
        } else if (s === "pull") want.position.set(x + 0.8, 1.15, z + 4.8);
        if (!this._eye) this._eye = want.target.clone();
        else Vector3.LerpToRef(this._eye, want.target, 1 - Math.exp(-dt * 8), this._eye);
        return want;
    }

    private _replayFrame(j: Lifter): (mode: ReplayCam) => { position: Vector3; target: Vector3; fov: number } | null {
        const hips = new Vector3();
        const { x, z } = L;
        return (mode) => {
            j.a.worldPos("hips", hips);
            const y = clamp(hips.y + 0.25, 0.55, 1.35);
            const far = Math.max(0, z - 0.7 - hips.z);
            if (far > 0.4) return { position: new Vector3(x + 3.3, 1.7, hips.z + 3.2), target: new Vector3(x, 0.5, hips.z - 0.5), fov: 0.62 };
            if (mode === "tele") return { position: new Vector3(x + 0.2, 0.75, z + 6.4), target: new Vector3(lerp(x, hips.x, 0.6), y + 0.1, z), fov: 0.5 };
            if (mode === "lead") return { position: new Vector3(x - 4.1, 1.55, z + 3), target: new Vector3(lerp(x, hips.x, 0.7), y, z), fov: 0.58 };
            return { position: new Vector3(x + 1.7, 1.25, z + 3.4), target: new Vector3(lerp(x, hips.x, 0.8), y + 0.05, z), fov: 0.58 };
        };
    }

    // ------------------------------------------------------------------ simulation

    protected tick(dt: number): void {
        const j = this._lifter;
        if (!j) return void this._bell.update(dt, 0);
        j.t += dt;
        const s = j.l.phase;
        const held = j.phase === "lift" && (s === "stand" || s === "hold" || (s === "pull" && j.l.bar > 0.03));
        if (j.phase === "lift") this._lift(j, dt);
        else if (j.phase === "won") this._won(j, dt);
        else if (j.phase === "fall") this._fall(j, dt);
        this._bell.update(dt, held ? 1 : 0);
        if (j.phase === "wait") this._hands(j, 0.13, 0);
    }

    /** How much the stadium wants it (0..1). */
    private _will(c: Competitor): number {
        const h = this.game.hype;
        return c.isPlayer ? clamp(h.valueFor(c) / 5, 0, 1) * 0.5 + (h.activeFor(c) ? 0.5 : 0) : 0.6;
    }

    private _asks(j: Lifter): Hands {
        if (j.brain) return j.brain.hands(j.l);
        const g = this.game;
        const ctl = g.controls(j.c);
        const way = g.house.mirror ? -1 : 1;
        // (where a tap does for a hold, the tap that lets go of the pull is not another press)
        const press = ctl.pressed("action") && !(j.l.phase === "pull" && ctl.letGo);
        // (a tap that takes hold is one that finds the bar: before the hands have gone anywhere it is only a tap)
        if (press && j.l.phase === "grip") j.l.t > 0.3 ? ctl.grip() : ctl.loosen();
        return { press, held: ctl.held, steer: way * (Number(ctl.down("right")) - Number(ctl.down("left"))), lag: g.lag };
    }

    private _window(j: Lifter): number {
        return j.human ? this.game.hype.window : this.game.wet ? 1.2 : 1.35;
    }

    private _lift(j: Lifter, dt: number): void {
        const g = this.game;
        const l = j.l;
        const a = j.a;
        const was = l.phase;
        const hands = this._asks(j);
        const events = l.step(dt, hands, this._window(j), this._will(j.c));
        this._beats(j);
        for (const e of events) {
            if (e.kind === "grip") this._gripped(j, e.grade, e.ms, e.cm);
            else if (e.kind === "under") this._under(j, e.grade, e.ms);
            else if (e.kind === "shout") this._shouted(j, e.grade, e.ms);
            else if (e.kind === "up") this._stood(j);
            else if (e.kind === "lamp") {
                this._stage.lamps(e.n);
                g.audio.blip(1 + 0.22 * e.n);
                if (e.n === 3) g.audio.perfect();
            } else if (e.kind === "good") return this._good(j);
            else if (e.kind === "lost") return this._lost(j, e.fall, was);
        }
        this._body(j, dt);
        if (j.human) this._feed(j, dt, hands);
    }

    /** The shouts are on the audio's clock, and the stand claps along with them. */
    private _beats(j: Lifter): void {
        const g = this.game;
        const l = j.l;
        if (l.phase !== "stand") {
            if (l.phase === "hold") g.stadium.crowd.excitement = 0.85;
            return;
        }
        const beat = (l.t - SHOUT.first) / SHOUT.every;
        g.stadium.crowd.clapAlong(beat + 40, clamp(l.t * 2, 0, 1));
        const n = Math.max(0, Math.ceil(beat));
        g.beat(`hup:${this.round}:${this.practiceRep}:${j.c.id}:${n}`, SHOUT.first + n * SHOUT.every - l.t, (when) => {
            g.audio.shout(j.human ? 0.75 + 0.06 * n : 0.5, when);
            g.audio.claps(0.4, when);
        });
    }

    private _text(grade: Grade, ms: number): string {
        const n = Math.abs(ms);
        return grade === "perfect" ? t("On it!") : grade === "miss" && !ms ? t("Missed it") : ms < 0 ? t("{n} ms early", { n }) : t("{n} ms late", { n });
    }

    private _gripped(j: Lifter, grade: Grade, ms: number, cm: number): void {
        const g = this.game;
        g.audio.tock(1.2, 0.3);
        g.buzz("step", j.c);
        if (!j.human) return;
        this._panel?.say(grade, this._text(grade, ms));
        this.logDecision(j.c, `Grip ${ms} ms`, `${cm} cm`);
        if (grade === "perfect") {
            g.audio.perfect();
            this.credit(j.c, 0.4, "perfectGrips");
        }
        g.hud.touch(["l", "r", "a"], t("PULL"));
        j.a.setExpression("grit");
    }

    private _under(j: Lifter, grade: Grade, ms: number): void {
        const g = this.game;
        j.under = 0;
        j.up = j.l.up;
        g.audio.whoosh(1.25, 0.32);
        this._bell.whip(1.1 + 1.2 * clamp(j.l.load, 0, 1.3));
        g.buzz("plant", j.c);
        g.fx.burst("dust", new Vector3(L.x, STAGE.y + 0.05, L.z), 7, 0.24, 0.8);
        g.stadium.crowd.cheer(0.5, 0.45);
        j.a.squash(0.12);
        j.a.setExpression("shock", 0.35, "effort");
        this._panel?.stage("stand");
        if (!j.human) return;
        this._panel?.say(grade, this._text(grade, ms));
        this.logDecision(j.c, `Let go ${ms} ms`, "");
        if (grade === "perfect") {
            g.audio.perfect();
            this.credit(j.c, 0.7, "perfectPulls");
        }
        g.impact("light", { stop: false });
        g.replay.mark(grade === "perfect" ? t("UNDER IT") : ms < 0 ? t("EARLY") : t("LATE"), { cam: "close", slow: 0.45 });
        this.promptFor(j.c, ["action", "left", "right"], t("Push on every shout, and keep it level"));
        g.hud.touch(["l", "r", "a"], t("PUSH"));
    }

    private _shouted(j: Lifter, grade: Grade, ms: number): void {
        const g = this.game;
        if (grade !== "miss") {
            this._bell.whip(0.5);
            j.a.squash(-0.05);
        }
        if (!j.human) return;
        this._panel?.say(grade, this._text(grade, ms));
        g.buzz(grade === "perfect" || grade === "good" ? "good" : "scuff", j.c);
        if (grade === "perfect") this.credit(j.c, 0.25, "perfectShouts");
        else if (grade === "miss") g.audio.bad();
    }

    private _stood(j: Lifter): void {
        const g = this.game;
        this._bell.whip(1.4);
        this._panel?.stage("hold");
        g.stadium.crowd.cheer(0.8, 0.6);
        g.audio.cheer(0.5, 1.6);
        if (!j.human) return;
        g.replay.mark(t("STOOD UP WITH IT"), { cam: "tele", slow: 0.6 });
        this.promptFor(j.c, ["left", "right"], t("Hold it still. Three lamps and it is yours"));
        g.hud.touch(["l", "r"]);
    }

    private _good(j: Lifter): void {
        const g = this.game;
        const l = j.l;
        j.phase = "won";
        j.t = 0;
        j.from.copyFrom(this._bell.at);
        this.sofa?.lock();
        g.hud.hidePrompt();
        if (!j.human) return;
        const n = l.shouts.length;
        const deg = Math.round(l.worst);
        this._panel?.lamps(3, 1);
        const heavy = j.kg >= 200;
        this.decider(j.c, t("GOOD LIFT"), `${tn(n, "Up on one shout", "Up on {n} shouts")} · ${this._cost(j) || t("never more than {n}° off level", { n: deg })}`, heavy ? TONE.great : TONE.good, 0.5);
        g.replay.mark(t("THREE LAMPS"), { cam: "lead", slow: 0.5 });
        this.credit(j.c, heavy ? 1.2 : 0.8, "lifts");
        if (deg < 10) this.credit(j.c, 0.4, "steadyLifts");
        if (l.shouts.every((s) => s.grade === "perfect")) this.credit(j.c, 0.5, "cleanLifts");
        if (heavy) this.credit(j.c, 0.3, "bigLifts");
        this.stats.heaviest = Math.max(this.stats.heaviest ?? 0, this.isP1(j.c) ? j.kg : 0);
    }

    /** What went least well, in numbers. Empty if nothing much did. */
    private _cost(j: Lifter): string {
        const l = j.l;
        const w = this._window(j) * tight(j.kg) * 1000;
        const list: { bad: number; text: string }[] = [];
        if (l.let) list.push({ bad: Math.abs(l.let.ms) / (PULL.perfect * w), text: l.let.ms < 0 ? t("let go {n} ms early", { n: -l.let.ms }) : t("let go {n} ms late", { n: l.let.ms }) });
        if (l.took) list.push({ bad: Math.abs(l.took.ms) / (GRIP.perfect * this._window(j) * 1000), text: l.grip < 0 ? t("hands {n} cm too close", { n: Math.max(1, Math.round(-l.grip)) }) : t("hands {n} cm too wide", { n: Math.max(1, Math.round(l.grip)) }) });
        const missed = l.shouts.filter((s) => s.grade === "miss").length;
        if (missed) list.push({ bad: 3 + missed, text: tn(missed, "one shout missed", "{n} shouts missed") });
        else {
            const worst = l.shouts.reduce((a, b) => (Math.abs(b.ms) > Math.abs(a) ? b.ms : a), 0);
            list.push({ bad: Math.abs(worst) / (SHOUT.perfect * w), text: worst < 0 ? t("one push {n} ms early", { n: -worst }) : t("one push {n} ms late", { n: worst }) });
        }
        const top = list.sort((a, b) => b.bad - a.bad)[0];
        return top && top.bad > 1 ? top.text : "";
    }

    // ------------------------------------------------------------------ bodies

    private _floor(): number {
        return STAGE.y + this._bell.radius;
    }

    /** Where the bar is when they are this far up, held over the head. */
    private _above(j: Lifter, up: number): number {
        const d = j.a.dims;
        return STAGE.y + d.shoulderY + ABOVE - SQUAT * d.legLength * this._squat(up);
    }

    /** Sat on the floor at 1, stood up at 0. */
    private _squat(up: number): number {
        return clamp((1 - up) / 1.42, 0, 1);
    }

    /** Both hands on the bar, so far out from the middle of it. */
    private _hands(j: Lifter, out: number, weight: number): void {
        const h = (j.a.hold ??= { L: new Vector3(), R: new Vector3(), weight: 0 });
        this._bell.point(out, h.L!);
        this._bell.point(-out, h.R!);
        h.weight = weight;
    }

    private _body(j: Lifter, dt: number): void {
        const l = j.l;
        const a = j.a;
        const p = a.anim.params;
        const b = this._bell;
        const heavy = clamp(0.25 + 0.6 * l.load, 0, 1);
        const pulled = lerp(this._floor(), STAGE.y + a.dims.legLength + 0.16, 1);
        let y = this._floor();
        let z = FRONT;
        if (l.phase === "grip") {
            j.down += (1 - j.down) * (1 - Math.exp(-dt * 9));
            j.over = 1;
            p.drive = 0;
            const out = clamp(BELL.grip + (l.t - GRIP.at) * GRIP.slide, 0.12, BELL.from - 0.04);
            this._hands(j, out, ease(l.t / 0.35));
        } else if (l.phase === "pull") {
            const k = clamp(l.bar, 0, 1.2);
            y = lerp(this._floor(), pulled, k);
            z = lerp(FRONT, 0.12, clamp(k * 1.5, 0, 1));
            j.down = 1 - ease(clamp(k * 1.05, 0, 1));
            p.speed = clamp(k, 0, 1);
            p.drive = heavy;
        } else {
            j.under += dt;
            j.up += (l.up - j.up) * (1 - Math.exp(-dt * 8));
            const k = ease(j.under / 0.24);
            y = lerp(lerp(this._floor(), pulled, clamp(risen(j.kg, ripe(j.kg)), 0, 1.1)), this._above(j, j.up), k);
            z = lerp(0.12, -0.02, k) + 0.14 * Math.sin(Math.PI * k);
            j.over = 1 - k;
            j.down = lerp(0, this._squat(j.up), k);
            p.speed = 0;
            p.drive = clamp(heavy + 0.3 * (1 - j.up), 0, 1);
            b.tilt = (l.tilt * Math.PI) / 180;
            if (l.phase === "hold" && a.expression !== "grit") a.setExpression("grit");
        }
        b.at.set(L.x + 0.22 * Math.sin(b.tilt), y, L.z + z);
        b.place();
        if (l.phase !== "grip") this._hands(j, BELL.grip + l.grip / 100, 1);
        p.amount = j.down;
        p.aux = j.over;
        p.wobble = clamp(l.tilt / TILT.lost, -1, 1);
        a.position.set(L.x, STAGE.y, L.z - 0.1);
        a.play("lift", { fade: 0.2 });
    }

    // ------------------------------------------------------------------ the panel

    private _feed(j: Lifter, dt: number, hands?: Hands): void {
        const panel = this._panel;
        if (!panel) return;
        const l = j.l;
        const w = this._window(j);
        const list: Coming[] = [];
        const soft = tight(j.kg) * w;
        if (l.phase === "ready" || l.phase === "grip") {
            const at = l.phase === "ready" ? GRIP.at + 0.35 : GRIP.at - l.t;
            list.push({ id: "grip", at, kind: "press", word: t("Grip"), perfect: GRIP.perfect * w, good: GRIP.good * w });
            list.push({ id: "go", at: at + ripe(j.kg), kind: "release", word: t("Let go"), perfect: PULL.perfect * soft, good: PULL.good * soft });
        } else if (l.phase === "pull") list.push({ id: "go", at: l.next, kind: "release", word: t("Let go"), perfect: PULL.perfect * soft, good: PULL.good * soft });
        else if (l.phase === "stand") {
            const n = l.shouts.length;
            for (let i = n; i < n + 3; i++) list.push({ id: `s${i}`, at: SHOUT.first + i * SHOUT.every - l.t, kind: "press", word: t("Hup!"), perfect: SHOUT.perfect * soft, good: SHOUT.good * soft });
        }
        panel.show(list, l.phase === "pull", dt);
        panel.legs(l.up);
        const way = this.game.house.mirror ? -1 : 1;
        const steer = hands ? hands.steer * way : 0;
        panel.level(l.tilt * way, steer < 0, steer > 0);
        panel.lamps(l.lamps, l.phase === "hold" ? l.still / LAMP : 0);
    }

    // ------------------------------------------------------------------ after it

    /** Three lamps: let go of it, get out of the way, and be pleased. */
    private _won(j: Lifter, dt: number): void {
        const g = this.game;
        const a = j.a;
        const b = this._bell;
        const wait = 0.32;
        if (j.t < wait) return;
        if (j.step === 0) {
            j.step = 1;
            a.hold = null;
            a.play("celebrateJump", { fade: 0.16 });
            a.setExpression("joy", 2.4);
            g.audio.whoosh(0.7, 0.3);
        }
        this._drop(j, dt, FRONT + 0.32 * ease((j.t - wait) / 0.3));
        a.position.z = L.z - 0.1 - 0.35 * ease((j.t - wait) / 0.35);
        if (j.drops >= 1 && j.step === 1) {
            j.step = 2;
            this.callBar(j.c, j.kg, true, 200);
            if (this.practicing && j.human) {
                this.repClean = true;
                j.phase = "done";
            }
        }
        if (j.t > 2.7) j.phase = "done";
    }

    /** The bar on its way to the floor, and off it again, twice. */
    private _drop(j: Lifter, dt: number, z: number): void {
        const g = this.game;
        const b = this._bell;
        const floor = this._floor();
        j.vy -= 11 * dt;
        b.tilt *= Math.exp(-dt * 6);
        b.at.set(L.x, b.at.y + j.vy * dt, L.z + z);
        if (b.at.y <= floor && j.vy < 0) {
            b.at.y = floor;
            const hard = clamp(-j.vy / 5, 0, 1.2);
            if (hard > 0.12) {
                g.audio.plate(25, hard);
                g.audio.thud(0.9 * hard);
                b.whip(4 * hard);
                g.fx.burst("dust", new Vector3(L.x - 0.9, STAGE.y + 0.03, L.z + z), Math.round(7 * hard), 0.2, 0.9);
                g.fx.burst("dust", new Vector3(L.x + 0.9, STAGE.y + 0.03, L.z + z), Math.round(7 * hard), 0.2, 0.9);
                if (j.drops === 0) {
                    g.impact("medium", { stop: false });
                    g.buzz("crash", j.c);
                }
            }
            j.drops++;
            j.vy = hard > 0.12 ? -j.vy * 0.3 : 0;
        }
        b.place();
    }

    // ------------------------------------------------------------------ going wrong

    private _lost(j: Lifter, fall: Fall, was: string): void {
        const g = this.game;
        const l = j.l;
        const a = j.a;
        j.phase = "fall";
        j.t = 0;
        j.step = 0;
        j.side = l.tilt >= 0 ? 1 : -1;
        j.from.copyFrom(this._bell.at);
        this.sofa?.lock();
        g.hud.hidePrompt();
        g.hud.custom("lift", null);
        this._panel = null;
        const ms = l.let ? Math.abs(l.let.ms) : 0;
        const missed = l.shouts.filter((s) => s.grade === "miss").length;
        this.verdict =
            fall === "nothing" ? (was === "grip" ? t("the hands went off the ends") : t("let go {n} ms too soon", { n: ms }))
            : fall === "over" ? t("never let go of the pull")
            : fall === "plates" ? t("{n}° off level", { n: TILT.lost })
            : missed ? tn(missed, "one shout missed", "{n} shouts missed") : this._cost(j) || t("more than there was in the legs");
        if (j.human) {
            const [cam, title] = ({ nothing: ["tele", t("NOTHING ON IT")], over: ["lead", t("STILL HOLDING")], flat: ["close", t("GOING DOWN")], plates: ["tele", t("ONE END FIRST")] } as Record<Fall, [ReplayCam, string]>)[fall];
            g.replay.mark(title, { cam, slow: 0.55 });
            this.credit(j.c, -0.5, "fouls");
        }
        a.setExpression(fall === "nothing" ? "joy" : "shock", fall === "nothing" ? 0.95 : 0.7, fall === "nothing" ? "shock" : "gasp");
        if (fall === "nothing") {
            a.hold = null;
            a.play("emptyHanded", { fade: 0.14 });
            a.anim.params.amount = 1;
            a.anim.params.aux = 0;
            g.audio.whoosh(1.4, 0.35);
            g.stadium.crowd.cheer(0.4, 0.2);
        }
    }

    private _oops(j: Lifter, fall: Fall, shot: { cam?: ReplayCam; slow?: number; hold?: number; core?: number }): void {
        const g = this.game;
        this.mishap(FALL_ID[fall], j.c, shot);
        this.callBar(j.c, j.kg, false, 200);
        g.stadium.crowd.cheer(0.5, 0.25);
    }

    private _fall(j: Lifter, dt: number): void {
        const f = j.l.fall!;
        if (f === "nothing") this._empty(j, dt);
        else if (f === "over") this._along(j, dt);
        else if (f === "flat") this._sat(j, dt);
        else this._seesaw(j, dt);
        if (this.practicing && j.human && j.t > 2.2) {
            this.repClean = false;
            this._letGo(j.a);
            j.phase = "done";
        }
        if (j.t > LONG[f]) j.phase = "done";
    }

    /** Up like a shot, arms out, everything perfect, and the bar where it always was. */
    private _empty(j: Lifter, dt: number): void {
        const g = this.game;
        const p = j.a.anim.params;
        this._drop(j, dt, FRONT);
        p.amount = 1 - ease((j.t - 1) / 0.3);
        p.aux = ease((j.t - 1.25) / 0.4);
        if (j.t > 0.05 && j.step === 0) {
            j.step = 1;
            g.audio.cheer(0.5, 0.9);
        }
        if (j.t > 1.1 && j.step === 1) {
            j.step = 2;
            g.stadium.crowd.excitement = 0.05;
            this._oops(j, "nothing", { cam: "tele", slow: 0.8, hold: 1.4, core: 1.2 });
        }
    }

    /** It goes over the top and keeps going, and they have not let go. */
    private _along(j: Lifter, dt: number): void {
        const g = this.game;
        const a = j.a;
        const b = this._bell;
        const d = a.dims;
        const tip = 0.62;
        const k = clamp(j.t / tip, 0, 1);
        const long = d.shoulderY + ABOVE;
        if (j.t < tip) {
            // round the shoulders in front, and then the whole of them round the heels
            const lift = ease(j.t / 0.3);
            const back = ease((j.t - 0.2) / (tip - 0.2)) ** 1.6;
            a.tumble = (-Math.PI / 2) * back;
            const top = lerp(j.from.y - STAGE.y, long, lift);
            const out = lerp(j.from.z - (L.z - 0.1), 0.02, lift) + 0.3 * Math.sin(Math.PI * lift);
            const c = Math.cos(a.tumble);
            const s = Math.sin(a.tumble);
            b.at.set(L.x, Math.max(this._floor(), STAGE.y + top * c - out * s), L.z - 0.1 + top * s + out * c);
            a.position.set(L.x, STAGE.y + 0.13 * back, L.z - 0.1);
            a.anim.params.amount = 0.12 * (1 - lift);
            a.anim.params.aux = 1 - lift;
            a.anim.params.drive = 1;
            b.tilt = 0;
        } else {
            if (j.step === 0) {
                j.step = 1;
                a.play("towed", { fade: 0.1 });
                g.audio.plate(25, 1);
                g.audio.thud(0.9);
                g.impact("medium", { stop: false });
                g.buzz("crash", j.c);
                b.whip(3);
                j.vy = 0;
            }
            // and away, over the back of the platform and off across the grass
            const u = j.t - tip;
            const v = 0.5 + 2.6 * ease((u - 0.25) / 0.9);
            b.at.z -= v * dt;
            b.roll -= (v / b.radius) * dt;
            const edge = L.z - STAGE.d;
            const low = (z: number, r: number) => (z > edge ? STAGE.y : 0) + r;
            b.at.y += (low(b.at.z, b.radius) - b.at.y) * (1 - Math.exp(-dt * 16));
            a.position.z = b.at.z + long;
            const head = low(a.position.z - 1.4, 0.13);
            const feet = low(a.position.z, 0.13);
            a.position.y += (feet - a.position.y) * (1 - Math.exp(-dt * 14));
            a.tumble = -Math.PI / 2 - Math.atan2(feet - head, 1.4) * 0.8;
            a.anim.params.phase += v * dt;
            if (u > 0.35 && j.step === 1) {
                j.step = 2;
                a.setExpression("shock", 1.2, "wince");
                this._oops(j, "over", { cam: "lead", slow: 0.7, hold: 2, core: 1.6 });
            }
            if (b.at.z < edge && j.step === 2) {
                j.step = 3;
                g.audio.plate(20, 0.6);
                g.fx.burst("dust", new Vector3(L.x, 0.05, b.at.z), 8, 0.3, 0.9);
            }
        }
        b.place();
        this._hands(j, BELL.grip, 1);
        void k;
    }

    /** The legs go first. The bar arrives in the lap, and there it stays. */
    private _sat(j: Lifter, dt: number): void {
        const g = this.game;
        const a = j.a;
        const b = this._bell;
        const down = 0.75;
        const k = clamp(j.t / down, 0, 1);
        const p = a.anim.params;
        const fall = clamp((k - 0.35) / 0.65, 0, 1);
        const y = lerp(lerp(j.from.y, this._above(j, -0.42), ease(k / 0.4)), this._floor(), fall * fall);
        b.tilt *= Math.exp(-dt * 7);
        b.at.set(L.x, y, L.z + lerp(-0.02, 0.24, ease(fall)) + 0.2 * Math.sin(Math.PI * fall));
        b.place();
        if (k < 1) {
            p.amount = lerp(j.down, 1, ease(k / 0.5));
            p.aux = 0;
            if (fall > 0.25) a.play("pinned", { fade: 0.18 });
            if (fall > 0.25) (p.amount = 0), (p.aux = 0);
        } else {
            if (j.step === 0) {
                j.step = 1;
                g.audio.plate(25, 1);
                g.audio.thud(1);
                g.impact("medium", { stop: false });
                g.buzz("crash", j.c);
                b.whip(3);
                g.fx.burst("dust", new Vector3(L.x, STAGE.y + 0.05, L.z), 12, 0.4, 0.9);
                a.setExpression("wince", 0.7, "grit");
            }
            const u = j.t - down;
            // it is not moving; it is still not moving; well, it is somewhere to put the elbows
            p.amount = ease((u - 0.3) / 0.2) * (1 - ease((u - 1.7) / 0.3));
            p.aux = ease((u - 1.8) / 0.5);
            if (u > 0.55 && j.step === 1) {
                j.step = 2;
                this._oops(j, "flat", { cam: "close", slow: 0.8, hold: 2, core: 1.5 });
            }
            if (u > 1.9 && j.step === 2) {
                j.step = 3;
                a.setExpression("sad");
            }
        }
        this._hands(j, BELL.grip * 0.9, 1);
    }

    /** One end empties itself. The other end was only waiting for that. */
    private _seesaw(j: Lifter, dt: number): void {
        const g = this.game;
        const a = j.a;
        const b = this._bell;
        const s = j.side;
        const shed = 0.13;
        if (j.step < 90) {
            const n = Math.floor(j.t / shed);
            if (n >= j.step) {
                j.step = n + 1;
                g.audio.plate(20, 0.5);
                if (b.shed(s, chance() * 0.5) === 0) j.step = 100;
            }
            if (j.step === 100) {
                j.t = 0;
                j.from.copyFrom(b.at);
                j.vy = b.tilt;
            }
        }
        if (j.step < 100) {
            b.tilt = (s * (TILT.lost + 5 * Math.sin(j.t * 40)) * Math.PI) / 180;
            b.place();
            this._hands(j, BELL.grip, 1);
            return;
        }
        // the far end is on the floor and everything goes over the top of it, them included
        const arm = 1.02;
        const post = new Vector3(L.x - s * arm * 0.75, this._floor(), j.from.z);
        const steep = 1.05;
        const drop = 0.24;
        const swing = 0.52;
        const long = a.dims.shoulderY + ABOVE - a.dims.legLength;
        a.pivotHeight = a.dims.legLength;
        const place = (psi: number, bank: number, lift = 0) => {
            b.at.set(post.x + s * arm * Math.cos(psi), post.y + arm * Math.sin(psi) + lift, post.z);
            b.tilt = -s * psi;
            a.pivot ??= new Vector3();
            a.pivot.set(b.at.x + s * long * Math.sin(bank), b.at.y - long * Math.cos(bank), b.at.z - 0.02);
            a.bank = s * bank;
        };
        if (j.t < drop) {
            const k = ease(j.t / drop);
            const end = new Vector3(post.x + s * arm * Math.cos(steep), post.y + arm * Math.sin(steep), post.z);
            Vector3.LerpToRef(j.from, end, k, b.at);
            b.tilt = lerp(j.vy, -s * steep, k);
            a.position.set(L.x, STAGE.y, L.z - 0.1);
            a.bank = 0;
            a.anim.params.wobble = -s;
            a.anim.params.amount = lerp(j.down, 0.25, k);
        } else if (j.t < drop + swing) {
            if (j.step === 100) {
                j.step = 101;
                g.audio.plate(25, 1);
                g.audio.comic("slideUp");
                g.buzz("crash", j.c);
                a.setExpression("shock", 2);
            }
            const k = ((j.t - drop) / swing) ** 1.35;
            place(lerp(steep, Math.PI, k), Math.PI * k);
            a.anim.params.amount = 0.25 * (1 - k);
            a.anim.params.wobble = 0;
        } else {
            // upside down on the bar, for as long as that lasts
            const u = j.t - drop - swing;
            const stay = 0.95;
            const over = ease((u - stay) / 0.42);
            const sway = 0.12 * Math.sin(u * 9) * Math.min(1, u * 4) * (1 - over);
            if (j.step === 101) {
                j.step = 102;
                g.audio.plate(20, 0.9);
                g.impact("medium", { stop: false });
                b.whip(3);
                this._oops(j, "plates", { cam: "tele", slow: 0.6, hold: 2, core: 1.4 });
            }
            place(Math.PI, Math.PI + sway);
            if (u > stay) {
                a.hold = null;
                const hips = a.pivot!;
                hips.x -= s * 0.75 * over;
                hips.y = lerp(hips.y, STAGE.y + 0.17, over * over);
                a.bank = s * (Math.PI + (Math.PI / 2) * over);
                if (over >= 1 && j.step === 102) {
                    j.step = 103;
                    a.play("matLand", { fade: 0.12, restart: true });
                    a.setExpression("wince", 2);
                    g.audio.comic("splat");
                    g.audio.thud(0.8);
                    g.buzz("land", j.c);
                    g.fx.burst("dust", new Vector3(hips.x, STAGE.y + 0.05, hips.z), 8, 0.3, 0.9);
                }
            } else {
                const kick = 0.28 * Math.sin(u * 16) * Math.min(1, u * 3);
                a.anim.params.amount = Math.abs(kick) * 0.4;
            }
        }
        b.place();
        if (a.hold) this._hands(j, BELL.grip, 1);
    }
}
