import { chance } from "../../core/chance";
import type { Controls, Seat } from "../../core/input";
import { Vector3, type Mesh, type TransformNode } from "../../engine/babylon";
import type { Athlete } from "../../characters/athlete";
import type { Competitor, RoundLine } from "../../game/types";
import { CallRing } from "../../ui/halftime";
import { TONE } from "../../ui/tone";
import { buildBunting, buildPaddlingPool, buildRope } from "../../world/halftime";
import { EVENTS_LAYOUT } from "../../world/layout";
import type { Tagged } from "../stage";
import { Round } from "./round";
import { TUG, heave, pull, tugCalls, tugLines, tugSides, type Call } from "./rules";
import { t, tn } from "../../text/t";
import { list } from "../../ui/parts";

const L = EVENTS_LAYOUT.halfTime.tug;
const POOL = 1.15;
/** From the ribbon to the first pair of hands, and between each pair and the next (m). */
const FRONT = 2.45;
const GAP = 1.2;
const HIGH = 0.83;
/** A press this far from a call belongs to it (s). */
const NEAR = 0.36;

interface Puller {
    c: Competitor;
    a: Athlete;
    seat: Seat | 0;
    ctl: Controls | null;
    side: 0 | 1;
    /** 0 nearest the pool. */
    slot: number;
    skill: number;
    /** What they gave the call that is coming up (null: nothing yet). */
    gave: number | null;
    /** Sitting on the grass until then. */
    down: number;
    /** When a bot or a rival means to pull, seconds from the call. */
    aim: number;
    strain: number;
}

/** Three a side, a rope, and a paddling pool in the middle of it. */
export class TugOfWar extends Round {
    public readonly id = "tugOfWar";
    public readonly name = t("Tug of War");
    public readonly idea = t("Everybody press on the heave, all together. When it says wait for it, wait for it.");
    public readonly cues = ["action"];
    public readonly opening = [
        [t("Tug of War, Babs. Three a side, and four inches of very cold water."), t("I filled it myself. This morning. From the harbour.")],
        [t("Whoever loses this one is going paddling."), t("The duck stays, whatever happens.")],
    ] as const;

    private readonly _pullers: Puller[] = [];
    private _sides: [Seat[], Seat[]] = [[], []];
    private _rope!: Mesh;
    private _pool!: ReturnType<typeof buildPaddlingPool>;
    private _bunting!: Mesh;
    private _ring!: CallRing;
    private _calls: Call[] = [];
    private _next = 0;
    private _clock = 0;
    /** How long after a call to wait for the last of them (the kindest timing on the sofa). */
    private _kind = 1;
    private _on = false;
    /** Where the ribbon is and where it is going: minus is the left's way. */
    private _pos = 0;
    private _want = 0;
    private _v = 0;
    private _over: 0 | 1 | null = null;
    private _duck = { up: 0, v: 0, spin: 0 };
    private _t = 0;
    private readonly _tags: Tagged[] = [];

    public build(): void {
        const g = this.game;
        const seats = this.cast.filter((c) => c.playerIndex).map((c) => c.playerIndex!);
        // the pairs change every time there is a show, so nobody is stuck with anybody
        this._sides = tugSides(seats, g.tonight.events.filter((e) => e.event === "halfTime").length);
        const spare = this.cast.filter((c) => !c.playerIndex);
        for (const side of [0, 1] as const) {
            const team = this._sides[side].map((s) => this.cast.find((c) => c.playerIndex === s)!);
            while (team.length < 3 && spare.length) team.push(spare.shift()!);
            for (const [slot, c] of team.entries()) {
                const seat = c.playerIndex ?? 0;
                this._pullers.push({ c, a: this.show.ath(c), seat, ctl: c.isPlayer ? g.controls(c) : null, side, slot, skill: c.isPlayer ? 0.7 : 0.45 + 0.4 * c.skill, gave: null, down: 0, aim: 0, strain: 0 });
                if (seat) this._tags.push({ seat, at: new Vector3() });
            }
        }
        this._rope = buildRope(g.scene, FRONT + GAP * 3 + 0.5);
        this._rope.rotationQuaternion = null;
        this._pool = buildPaddlingPool(g.scene, POOL);
        this._pool.root.position.set(L.x, 0, L.z);
        this._pool.duck.position.set(L.x + 0.25, 0.3, L.z + 0.5);
        this._bunting = buildBunting(g.scene, L.x - 11, L.x + 11, L.z - 3.4);
        this._show(false);
    }

    private _show(on: boolean): void {
        this._rope.setEnabled(on);
        this._pool.root.setEnabled(on);
        this._pool.duck.setEnabled(on);
        this._bunting.setEnabled(on);
    }

    public override get props(): TransformNode[] {
        return [this._rope, this._pool.duck, this._pool.root, this._bunting];
    }

    private _at(p: Puller): Vector3 {
        const s = p.side ? 1 : -1;
        return new Vector3(L.x + this._pos + s * (FRONT + p.slot * GAP), 0, L.z - 0.2);
    }

    public stage(): void {
        this._show(true);
        this._pos = this._want = this._v = 0;
        this._over = null;
        for (const p of this._pullers) {
            p.a.setVisible(true);
            p.a.teleport(this._at(p), p.side ? -Math.PI / 2 : Math.PI / 2);
            p.a.play("tug", { fade: 0, restart: true, time: p.slot * 0.4 + p.side * 0.2 });
        }
        const cam = this.game.cam;
        cam.shot({ position: new Vector3(L.x + 2.6, 0.95, L.z + 3.9), target: new Vector3(L.x - 0.2, 0.62, L.z), fov: 0.75 }, true);
        cam.shot({ position: new Vector3(L.x - 2.2, 1.15, L.z + 4.6), target: new Vector3(L.x, 0.66, L.z), fov: 0.75 });
        cam.stiffness = 0.35;
    }

    public async play(): Promise<RoundLine[]> {
        const g = this.game;
        const { hud } = g;
        const cm = g.commentary;
        g.replay.begin(this._pullers.map((p) => p.a), this.props);
        g.cam.stiffness = 5;
        g.cam.follow(() => this._wide(), true, 3, 4);
        this._ring = new CallRing(this._sides);
        hud.custom("tug", this._ring.el);
        hud.touch(["a"], t("HEAVE"));
        this._kind = Math.max(1, ...this._pullers.filter((p) => p.seat).map((p) => g.hype.windowFor(p.c)));
        this._calls = tugCalls(chance);
        this._next = 0;
        this._clock = 0;
        for (const p of this._pullers) this._plan(p);
        cm.say(t("Take the strain..."), 2, 1.6, "babs");
        await this.show.wait(0.7);
        g.input.resetMash();
        this._on = true;
        await this.show.until(() => this._over !== null);
        this._on = false;
        hud.touch(null);
        hud.custom("tug", null);
        const wet = this._over!;
        const dry = wet ? 0 : 1;
        // in they go
        g.audio.whistle();
        await this.show.wait(0.32);
        this._plunge(wet);
        await this.show.wait(0.75);
        const winners = this._pullers.filter((p) => p.side === dry);
        for (const p of winners) p.a.play("sitDown", { fade: 0.1, restart: true });
        await this.show.wait(0.9);
        const names = this._sides[dry];
        hud.stamp(t("SPLASH!"), { sub: names.length ? tn(names.length, "{names} stays dry", "{names} stay dry", { names: list(names.map((s) => cm.name(this.cast.find((c) => c.playerIndex === s)!))) }) : t("Nobody from here stays dry"), tone: TONE.great, size: "lg", ms: 2200 });
        await this.show.wait(0.8);
        for (const p of winners) p.a.play("celebrateJump", { fade: 0.25, restart: true });
        await this.show.wait(1.4);
        return tugLines(this._sides[dry], this._sides[wet]);
    }

    private _wide(): { position: Vector3; target: Vector3; fov: number } {
        const x = L.x + this._pos * 0.6;
        return { position: new Vector3(x + 0.6, 2.7, L.z + 10.9), target: new Vector3(x, 0.42, L.z), fov: 0.6 };
    }

    /** When they mean to pull next: near the call, if they are any good. */
    private _plan(p: Puller): void {
        const spread = 0.05 + 0.13 * (1 - p.skill);
        p.aim = (chance() + chance() - 1) * 2 * spread;
        p.gave = null;
    }

    public tick(dt: number): void {
        const g = this.game;
        this._t += dt;
        if (this._on) {
            this._clock += dt;
            this._listen();
        }
        // the rope is on a spring: a heave is a lurch, not a slide
        const go = this._over !== null && this._on === false ? (this._over ? -1 : 1) * 2.1 : this._want;
        this._v += ((go - this._pos) * 70 - this._v * 13) * dt;
        this._pos += this._v * dt;
        for (const p of this._pullers) {
            p.strain = Math.max(0, p.strain - dt * 3.2);
            p.down = Math.max(0, p.down - dt);
            const q = p.a.anim.params;
            q.amount = p.strain;
            // giving ground: the heels go
            q.aux = Math.max(0, Math.min(1, (p.side ? -this._v : this._v) * 0.5));
            if (this._over === null || this._on) {
                p.a.position.x = this._at(p).x;
                if (p.down > 0 && p.down - dt <= 0) p.a.play("tug", { fade: 0.25 });
            }
        }
        const d = this._duck;
        if (d.v || d.up > 0) {
            d.v -= 9.8 * dt;
            d.up = Math.max(0, d.up + d.v * dt);
            d.spin += dt * 9;
            if (!d.up) d.v = 0;
        }
        const duck = this._pool.duck;
        duck.position.y = 0.3 + d.up + 0.012 * Math.sin(this._t * 2.6);
        duck.rotation.set(d.up ? d.spin : 0.05 * Math.sin(this._t * 2.1), 0.7 + 0.4 * Math.sin(this._t * 0.5) + d.spin * 0.4, 0.06 * Math.sin(this._t * 2.9));
        g.fx.setTimeScale(1);
    }

    /** The calls, and who answers them. */
    private _listen(): void {
        const g = this.game;
        const call = this._calls[this._next];
        const last = this._next === this._calls.length - 1;
        const before = this._next ? this._calls[this._next - 1].at : -0.4;
        const due = call.at - this._clock;
        this._ring.set(last ? "last" : call.kind, due / (call.at - before));
        if (call.kind === "heave") {
            // three notes: two to get set, and one to go on
            const gap = Math.min(0.42, (call.at - before) / 3);
            for (const k of [2, 1]) g.beat(`tug${this._next}-${k}`, due - gap * k, (at) => g.audio.blip(0.7, at));
            g.beat(`tug${this._next}`, due, (at) => g.audio.blip(1.4, at));
        }
        for (const p of this._pullers) {
            const pressed = p.ctl && !p.ctl.bot ? p.ctl.pressed("action") : p.gave === null && (call.kind === "heave" ? -due >= p.aim : due < 0.1 && chance() < 0.012 * (1.15 - p.skill));
            if (!pressed || p.gave !== null || p.down > 0) continue;
            if (call.kind === "wait") {
                if (due < (call.at - before) * 0.75) this._sit(p);
                continue;
            }
            // what they were looking at when they pressed
            const mine = p.ctl && !p.ctl.bot;
            const seen = due + (mine ? g.lag : 0);
            // (well before it is due is just somebody fidgeting)
            if (seen > NEAR) {
                this._say(p, t("Early"), "bad");
                p.gave = 0.1;
                continue;
            }
            p.gave = pull(seen, mine ? g.hype.windowFor(p.c) : 1);
            p.strain = 0.45 + 0.55 * p.gave;
            this._say(p, p.gave >= 1 ? t("Heave!") : p.gave >= 0.7 ? t("Good") : seen > 0 ? t("Early") : t("Late"), p.gave >= 1 ? "great" : p.gave >= 0.7 ? "good" : "bad");
            g.buzz("step", p.c);
        }
        // answered, or gone by
        if (due > -TUG.good * this._kind - g.lag) return;
        if (call.kind === "heave") this._haul(last);
        else if (this._pullers.every((p) => p.down <= 0)) g.stadium.crowd.cheer(0.2, 0.1);
        this._next++;
        for (const p of this._pullers) this._plan(p);
        const now = this._calls[this._next];
        if (now?.kind === "wait") g.commentary.say(t("Wait for it..."), 2, 1.3, "babs");
        if (this._next === this._calls.length - 1) {
            g.commentary.say(t("Last heave! This one counts double!"), 3, 1.8);
            g.stadium.crowd.cheer(0.8, 0.4);
        }
    }

    private _haul(last: boolean): void {
        const g = this.game;
        const of = (side: 0 | 1) => heave(this._pullers.filter((p) => p.side === side).map((p) => p.gave ?? 0));
        const left = of(0), right = of(1);
        const by = (right - left) * 0.75;
        this._want += by * (last ? 2 : 1);
        g.audio.impact(Math.abs(by) > 0.3 ? "medium" : "light");
        g.audio.step(0.8);
        const strong = right > left ? 1 : 0;
        if (Math.max(left, right) >= 1.2 && this._sides[strong].length > 1) g.hud.popup(t("Together!"), strong ? 78 : 22, 40, TONE.great);
        for (const p of this._pullers) if (p.side !== strong && Math.abs(by) > 0.3) g.fx.burst("grass", p.a.position, 4, 0.2, 0.5);
        // the last heave always puts somebody in: a tie goes to whoever has the wind behind them
        if (Math.abs(this._want) >= TUG.swim || last) this._over = (this._want || chance() - 0.5) > 0 ? 0 : 1;
    }

    /** Pulled on nothing. */
    private _sit(p: Puller): void {
        const g = this.game;
        p.down = 1.25;
        p.gave = 0;
        p.a.play("sitDown", { fade: 0.06, restart: true });
        p.a.setExpression("shock", 1);
        this._want += p.side ? -0.16 : 0.16;
        this._say(p, t("Sat down"), "bad");
        g.audio.thud(0.5);
        g.fx.burst("grass", p.a.position, 8, 0.3, 0.7);
        this.oops(p.c, t("Pulled on nothing"), t("It said wait. It could not have said it more clearly."), [t("{name} pulled on nothing! Down they go."), t("You were told to wait, {name}!"), t("{name} has sat down. It does happen.")], "boing", 1.1);
        g.buzz("crash", p.c);
    }

    private _say(p: Puller, said: string, tone: "great" | "good" | "bad"): void {
        if (p.seat) this._ring.tap(p.seat, said, tone);
    }

    /** The front one goes in head first, and the other two find somewhere to sit. */
    private _plunge(wet: 0 | 1): void {
        const g = this.game;
        const team = this._pullers.filter((p) => p.side === wet).sort((a, b) => a.slot - b.slot);
        const s = wet ? 1 : -1;
        const front = team[0];
        const swimmer = team.find((p) => p.seat) ?? front;
        for (const p of team) {
            p.a.hold = null;
            p.a.play(p === front ? "bellySlide" : p.slot === 1 ? "splits" : "sitDown", { fade: 0.08, restart: true });
        }
        front.a.position.x = L.x + s * 0.55;
        front.a.groundY = null;
        const at = new Vector3(L.x, 0.35, L.z);
        g.fx.burst("splash", at, 150, 0.7, 1.7);
        g.fx.burst("spray", at, 30, 0.6, 1.1);
        g.audio.splash(1);
        g.impact("heavy", { flash: true, stop: false });
        g.stadium.crowd.cheer(1, 0.6);
        g.audio.cheer(1, 3);
        this._duck = { up: 0.01, v: 5.4, spin: 0 };
        this.oops(swimmer.c, t("In the pool"), t("The duck saw it coming."), [t("In they go! And the duck has gone up!"), t("{name} is in the paddling pool! Fully dressed!"), t("Splash! That is one way to cool off.")], "splat", 2.2, { hold: 1.7 });
    }

    /** Both hands on the rope, one either side of where they stand. */
    public override afterPose(): void {
        this._rope.position.set(L.x + this._pos, HIGH, L.z);
        this._rope.rotation.x = 0.4 * Math.sin(this._t * 2.4);
        for (const p of this._pullers) {
            const free = p.down > 0 || (this._over !== null && !this._on);
            if (free) {
                p.a.hold = null;
                continue;
            }
            const s = p.side ? 1 : -1;
            const x = p.a.position.x - s * (0.34 - 0.12 * p.strain);
            const hold = (p.a.hold ??= { L: new Vector3(), R: new Vector3(), weight: 1 });
            hold.L!.set(x - s * 0.13, HIGH, L.z);
            hold.R!.set(x + s * 0.1, HIGH, L.z);
        }
    }

    public override tagged(): readonly Tagged[] {
        if (!this._on) return [];
        let i = 0;
        for (const p of this._pullers) {
            if (!p.seat) continue;
            const t = this._tags[i++];
            t.at.copyFrom(p.a.position);
            t.at.x += (p.side ? 1 : -1) * 0.3;
            t.at.y += (p.down > 0 ? 0.9 : p.a.dims.height) + 0.15;
        }
        return this._tags;
    }

    public strike(): void {
        this._show(false);
        for (const p of this._pullers) {
            p.a.hold = null;
            p.a.groundY = 0;
        }
        this.game.hud.clear();
    }

    public dispose(): void {
        this._rope?.dispose(false, false);
        this._pool?.dispose();
        this._bunting?.dispose(false, false);
    }
}
