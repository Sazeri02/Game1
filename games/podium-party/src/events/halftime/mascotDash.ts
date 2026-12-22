import { chance } from "../../core/chance";
import type { Controls, Seat } from "../../core/input";
import { Vector3, type TransformNode } from "../../engine/babylon";
import type { Athlete } from "../../characters/athlete";
import type { Competitor, RoundLine } from "../../game/types";
import { LeanDial } from "../../ui/halftime";
import { TONE, seatTag } from "../../ui/tone";
import { MASCOTS, buildBunting, buildGantry, buildMascot } from "../../world/halftime";
import { EVENTS_LAYOUT } from "../../world/layout";
import type { Mesh } from "../../engine/babylon";
import type { Tagged } from "../stage";
import { Round } from "./round";
import { LEAN, Wobble, raceLines } from "./rules";
import { ordinal, t } from "../../text/t";

const L = EVENTS_LAYOUT.halfTime.dash;
/** On the back like a beetle for this long, and running for the wrong end for this long (s). */
const FLOORED = 1.5;
const LOST = 0.95;
/** Nobody is made to wait longer than this after the first one home. */
const PATIENCE = 7;

interface Runner {
    c: Competitor;
    a: Athlete;
    seat: Seat | 0;
    ctl: Controls | null;
    lane: number;
    head: { root: TransformNode; dispose: () => void };
    dial: LeanDial | null;
    wobble: Wobble;
    x: number;
    v: number;
    /** Half-steps taken, and how far through them the legs have got. */
    feet: number;
    phase: number;
    state: "run" | "floored" | "lost" | "home";
    /** Time in that state. */
    t: number;
    /** How far round the head has got: 0 the right way, 1 back to front. */
    turned: number;
    time: number | null;
    /** The bots' and the rivals' idea of when to step. */
    nerve: number;
    skill: number;
    dozing: number;
}

/** Forty-six metres under a foam head. */
export class MascotDash extends Round {
    public readonly id = "mascotDash";
    public readonly name = t("Mascot Dash");
    public readonly idea = t("The head is falling. Put a foot under it, on the side it is falling to. Leave it late for a longer stride.");
    public readonly cues = ["left", "right"];
    public readonly opening = [
        [t("Here come the mascots, Babs. I am told they cannot see a thing."), t("I am told that every year, and every year it is true.")],
        [t("Four foam heads, no eyeholes, one finishing line."), t("I had a go in the crab once. We do not talk about it.")],
    ] as const;

    private readonly _runners: Runner[] = [];
    private readonly _home: Runner[] = [];
    private _gantry!: Mesh;
    private _bunting: Mesh[] = [];
    private _on = false;
    private _clock = 0;
    private _gust = 0;
    private _blow = { at: 0, left: 0, side: 1 as 1 | -1 };
    private readonly _tags: Tagged[] = [];

    public build(): void {
        const g = this.game;
        for (const [i, c] of this.cast.entries()) {
            const seat = c.playerIndex ?? 0;
            const r: Runner = {
                c, a: this.show.ath(c), seat, ctl: c.isPlayer ? g.controls(c) : null, lane: LANE_ORDER[i],
                head: buildMascot(g.scene, MASCOTS[i], seat), dial: seat ? new LeanDial(seat, LEAN.good, LEAN.great) : null,
                wobble: new Wobble(chance() < 0.5 ? -1 : 1), x: L.startX, v: 0, feet: 0, phase: 0, state: "run", t: 0, turned: 0, time: null, nerve: 0.6, skill: c.isPlayer ? 0.65 : 0.4 + 0.5 * c.skill, dozing: 0,
            };
            r.head.root.setEnabled(false);
            r.a.attach(r.head.root, "head");
            this._runners.push(r);
            if (seat) this._tags.push({ seat, at: new Vector3() });
        }
        this._gantry = buildGantry(g.scene, 2 * L.lane + 0.3);
        this._gantry.position.set(L.finishX, 0, L.z);
        this._bunting = [-1, 1].map((s) => buildBunting(g.scene, L.startX - 2, L.finishX, L.z + s * (2 * L.lane + 0.5)));
        this._show(false);
    }

    private _show(on: boolean): void {
        this._gantry.setEnabled(on);
        for (const b of this._bunting) b.setEnabled(on);
    }

    public override get props(): TransformNode[] {
        return [...this._runners.map((r) => r.head.root), this._gantry, ...this._bunting];
    }

    public stage(): void {
        this._show(true);
        for (const r of this._runners) {
            r.a.setVisible(true);
            r.a.teleport(new Vector3(L.startX, 0, L.z + (r.lane - 1.5) * L.lane), Math.PI / 2);
            r.head.root.setEnabled(true);
            r.a.tuckHair(true);
            r.a.anim.params.amount = 0;
            r.a.anim.params.aux = 0;
            r.a.play("idle", { fade: 0, restart: true, time: r.lane * 0.7 });
            this._wear(r, 0);
        }
        // from the front first: the backs of their heads are what everybody gets for the rest of it
        const cam = this.game.cam;
        cam.shot({ position: new Vector3(L.startX + 7.4, 1.25, L.z + 1.6), target: new Vector3(L.startX, 1.05, L.z), fov: 0.72 }, true);
        cam.shot({ position: new Vector3(L.startX + 6.4, 1.1, L.z - 1.6), target: new Vector3(L.startX, 1.05, L.z), fov: 0.72 });
        cam.stiffness = 0.35;
    }

    public async play(): Promise<RoundLine[]> {
        const g = this.game;
        const { hud } = g;
        g.replay.begin(this._runners.map((r) => r.a), this.props);
        g.cam.stiffness = 5;
        g.cam.follow(() => this._behind(), true, 4, 5);
        for (const r of this._runners) {
            if (!r.dial) continue;
            hud.custom(`dial${r.seat}`, r.dial.el);
            r.a.play("waddle", { fade: 0.2 });
        }
        for (const r of this._runners) r.a.play("waddle", { fade: 0.2 });
        hud.touch(["l", "r"]);
        hud.cue(t("Heads on"), 1, 0);
        g.audio.beep(false);
        await this.show.wait(1);
        hud.cue(t("Steady"), 2, 0);
        g.audio.beep(false);
        await this.show.wait(1);
        g.input.resetMash();
        this._on = true;
        this._clock = 0;
        this._blow = { at: 5.5 + chance() * 3, left: 0, side: chance() < 0.5 ? -1 : 1 };
        hud.cue(t("GO!"), 3, 700, true);
        g.audio.gun();
        g.audio.cheer(0.8, 3);
        g.stadium.crowd.cheer(0.8, 0.5);
        await this.show.until(() => this._home.length === this._runners.length || (this._home.length > 0 && this._clock - this._home[0].time! > PATIENCE) || this._clock > 32);
        this._on = false;
        hud.touch(null);
        // whoever is still out there is placed by how near they got
        const order = [...this._home, ...this._runners.filter((r) => !this._home.includes(r)).sort((a, b) => b.x - a.x)];
        const first = order[0];
        g.cam.shot({ position: new Vector3(L.finishX + 9.4, 1.15, L.z + 1.7), target: new Vector3(L.finishX + 3, 1.95, L.z), fov: 0.72 }, true);
        for (const r of order) if (r.dial) hud.custom(`dial${r.seat}`, null);
        for (const [i, r] of order.entries()) {
            r.a.teleport(new Vector3(L.finishX + (i ? 2.6 : 3.9), 0, L.z + [0, -1.7, 1.7, -3.3][i]), Math.PI * 0.45);
            r.a.bank = 0;
            r.turned = 0;
            r.wobble.right(1);
            r.state = "home";
            r.t = 0;
            r.a.play(i ? "clap" : "celebrateJump", { fade: 0, restart: true });
        }
        g.fx.confettiRain(first.a.position.add(new Vector3(0, 2.5, 0)), 4, 3);
        g.audio.cheer(1, 3);
        const cm = g.commentary;
        cm.say(first.c.isPlayer ? cm.pick([t("{name} takes it, and still has no idea where the line was!", { name: cm.name(first.c) }), t("{name} wins the Mascot Dash! Somebody turn them round.", { name: cm.name(first.c) })]) : cm.pick([t("Beaten by a professional foam head. No shame in that."), t("{name} takes it. The rest are asking for directions.", { name: cm.name(first.c) })]), 4, 3);
        hud.stamp(first.seat ? t("{who} WINS", { who: seatTag(first.seat) }) : t("WINS"), { sub: `${first.time !== null ? t("{time} s for {finishX} metres", { time: first.time.toFixed(1), finishX: L.finishX - L.startX }) : t("Nearest to the line")}`, tone: TONE.great, size: "lg", ms: 2200 });
        await this.show.wait(2.6);
        return raceLines(order.map((r) => r.seat || null));
    }

    public override shoot(who: Competitor): { side: Vector3; dist: number } {
        // from up the track on their own side, so that nobody else is in the way
        const far = this._runners.find((r) => r.c === who)!.lane < 2;
        return { side: new Vector3(1.5, 0, far ? -1 : 1), dist: 8 };
    }

    /** Over their shoulders, wide enough for the last of them and looking where the first is going. */
    private _behind(): { position: Vector3; target: Vector3; fov: number } {
        const racing = this._runners.filter((r) => r.state !== "home");
        const xs = (racing.length ? racing : this._runners).map((r) => r.x);
        const back = Math.min(...xs), front = Math.max(...xs);
        const spread = Math.min(12, front - back);
        return { position: new Vector3(back - 7.4 - spread * 0.1, 3.5 + spread * 0.08, L.z), target: new Vector3(back + 1.8 + spread * 0.42, 0.1 + 0.16 * this._home.length, L.z), fov: 0.72 };
    }

    public tick(dt: number): void {
        const g = this.game;
        if (this._on) {
            this._clock += dt;
            g.hud.clock(this._clock.toFixed(1), "s");
            this._wind(dt);
        }
        for (const r of this._runners) this._run(r, dt);
    }

    /** Once, about half-way: a gust off the harbour, the same for everybody. */
    private _wind(dt: number): void {
        const g = this.game;
        const b = this._blow;
        if (b.at && this._clock >= b.at) {
            b.at = 0;
            b.left = 0.9;
            g.audio.whoosh(0.6, 0.6);
            g.hud.stamp(b.side < 0 ? t("◀ Gust!") : t("Gust! ▶"), { sub: t("Straight off the harbour"), tone: TONE.warn, size: "md", ms: 1100 });
            g.commentary.say(t("And there is the wind. Hold on to your heads!"), 2, 2.4);
        }
        this._gust = b.left > 0 ? b.side * 1.5 : 0;
        b.left -= dt;
    }

    private _run(r: Runner, dt: number): void {
        const g = this.game;
        const { a, wobble } = r;
        r.t += dt;
        if (this._on && r.state === "run") {
            wobble.loose = 2.35 + 1.05 * Math.min(1, (r.x - L.startX) / (L.finishX - L.startX));
            // the wind works on whatever is already on its way over
            wobble.shove(this._gust * dt);
            wobble.update(dt);
            const side = this._foot(r, dt);
            if (side) this._step(r, side);
            if (wobble.gone) this._floor(r);
        } else if (r.state === "floored" && r.t > FLOORED) {
            this._up(r, "run");
        } else if (r.state === "lost" && r.t > LOST) {
            this._up(r, "run");
        }
        // where that gets them
        const want = !this._on && r.state !== "home" ? 0 : r.state === "run" ? wobble.pace : r.state === "lost" ? -2.3 : r.state === "home" ? 0 : 0;
        r.v += (want - r.v) * (1 - Math.exp(-dt * (r.state === "floored" ? 9 : 6)));
        if (this._on || r.state !== "home") r.x = Math.max(L.startX - 2.5, r.x + r.v * dt);
        if (r.state === "lost") r.feet += dt * 5.2;
        r.phase += (r.feet * 0.5 - r.phase) * (1 - Math.exp(-dt * 11));
        if (this._on && r.time === null && r.x >= L.finishX) this._finish(r);
        const back = r.state === "lost" ? 1 : 0;
        r.turned += (back - r.turned) * (1 - Math.exp(-dt * 13));
        if (this._on || r.state !== "home") {
            a.position.x = r.x;
            a.heading = Math.PI / 2 + Math.PI * r.turned;
            a.anim.params.phase = r.phase;
            a.anim.params.aux = r.state === "run" ? wobble.lean : 0;
        }
        this._wear(r, dt);
        if (r.dial && this._on) r.dial.set(r.state === "run" ? Math.max(-1, Math.min(1, wobble.lean)) : 0, LEAN.good, r.state !== "run");
        // a party trick for whoever is home already
        if (r.state === "home" && this._on && r.seat && r.ctl!.pressed("action")) g.audio.noisemaker(r.seat);
    }

    /** Which foot goes down this tick, if one does. */
    private _foot(r: Runner, dt: number): -1 | 1 | 0 {
        if (r.ctl && !r.ctl.bot) return r.ctl.pressed("left") ? -1 : r.ctl.pressed("right") ? 1 : 0;
        r.dozing -= dt;
        if (Math.abs(r.wobble.lean) < r.nerve || r.dozing > 0) return 0;
        const side = Math.sign(r.wobble.lean) as -1 | 1;
        // how long they dare leave the next one; now and then, too long
        r.nerve = 0.3 + 0.42 * r.skill + (chance() - 0.5) * 0.3;
        if (chance() < 0.07 * (1.2 - r.skill)) r.dozing = 0.9;
        return side;
    }

    private _step(r: Runner, side: -1 | 1): void {
        const g = this.game;
        const got = r.wobble.step(side);
        r.dial?.tap(got);
        if (got === "wrong") return this._wander(r);
        r.feet++;
        g.audio.step(got === "tiny" ? 0.25 : 0.6, undefined, r.seat);
        if (got === "great") {
            if (r.seat) g.audio.blip(1.25);
            g.fx.burst("grass", r.a.position, 5, 0.15, 0.5);
        }
        g.buzz("step", r.c);
    }

    /** A foot on the wrong side: the head goes round, and so does whoever is in it. */
    private _wander(r: Runner): void {
        r.state = "lost";
        r.t = 0;
        this.oops(r.c, t("Wrong way"), t("The head went round. The legs went with it."), [t("{name} is going home! It is the other way, {name}!"), t("The head has turned round, and {name} has gone with it."), t("That is the start you are running to, {name}.")], "slideUp", 1.2, { hold: 1.2 });
        if (r.seat) this.game.hud.popup(t("Wrong foot!"), this.game.shoutX(r.c), 56, TONE.bad);
    }

    private _floor(r: Runner): void {
        const g = this.game;
        r.state = "floored";
        r.t = 0;
        r.a.play("beetle", { fade: 0.08, restart: true });
        r.a.setExpression("shock", 1.2);
        g.fx.burst("grass", r.a.position, 14, 0.5, 0.9);
        g.audio.thud(0.5);
        this.oops(r.c, t("Head over heels"), t("It weighs more than you do. That is the whole of the trouble."), [t("Down goes {name}! And we wait, while the legs work out which way is up."), t("Timber! {name} is on the grass, and waving at the sky."), t("{name} is down! Somebody turn them over.")], "bonk", 1.6);
        if (r.seat) g.hud.popup(t("Timber!"), g.shoutX(r.c), 56, TONE.bad);
        g.buzz("crash", r.c);
    }

    private _up(r: Runner, state: "run"): void {
        r.state = state;
        r.t = 0;
        r.v = 0;
        r.wobble.right(chance() < 0.5 ? -1 : 1);
        r.a.play("waddle", { fade: 0.18 });
    }

    private _finish(r: Runner): void {
        const g = this.game;
        r.state = "home";
        r.time = this._clock;
        r.t = 0;
        this._home.push(r);
        r.a.play("celebrateDance", { fade: 0.2, restart: true });
        if (!r.seat) return;
        const place = this._home.length;
        g.audio.perfect();
        g.hud.popup(place === 1 ? `${ordinal(1)}!` : ordinal(place), g.shoutX(r.c), 56, place === 1 ? TONE.great : TONE.good);
        g.hud.custom(`dial${r.seat}`, null);
    }

    /** The head on the head: it leans more than the neck under it does, and it never quite stops. */
    private _wear(r: Runner, _dt: number): void {
        const n = r.head.root;
        const lean = r.state === "run" ? r.wobble.lean : 0;
        n.rotation.z = lean * 0.62;
        n.rotation.x = 0.05 * Math.sin(r.phase * Math.PI * 4);
        n.rotation.y = Math.PI * 0.5 * Math.sin(Math.min(1, r.turned) * Math.PI);
        r.a.bank = lean * 0.2;
    }

    public override tagged(): readonly Tagged[] {
        if (!this._on) return [];
        let i = 0;
        for (const r of this._runners) {
            if (!r.seat) continue;
            const t = this._tags[i++];
            t.at.copyFrom(r.a.position);
            t.at.y += (r.state === "floored" ? 1 : r.a.dims.height + 1) + 0.15;
        }
        return this._tags;
    }

    public strike(): void {
        this._show(false);
        for (const r of this._runners) {
            r.head.root.setEnabled(false);
            r.a.tuckHair(false);
            r.a.bank = 0;
        }
        this.game.hud.clear();
    }

    public dispose(): void {
        for (const r of this._runners) {
            r.head.dispose();
            r.a.tuckHair(false);
        }
        this._gantry?.dispose(false, false);
        for (const b of this._bunting) b.dispose(false, false);
    }
}

/** Which lane each of the cast gets: players 1 to 4 from the left, as they are along the bottom of the screen. */
const LANE_ORDER = [0, 1, 2, 3];
