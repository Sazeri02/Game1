import { chance } from "../../core/chance";
import type { Controls, Seat } from "../../core/input";
import { Quaternion, Vector3, type Mesh, type TransformNode } from "../../engine/babylon";
import type { Athlete } from "../../characters/athlete";
import type { Competitor, RoundLine } from "../../game/types";
import { SEAT_LOOK, TONE, seatTag } from "../../ui/tone";
import { SACK, buildBunting, buildPost, buildSack } from "../../world/halftime";
import { EVENTS_LAYOUT } from "../../world/layout";
import type { Tagged } from "../stage";
import { Round } from "./round";
import { HOP, Hopper, raceLines, type HopCall } from "./rules";
import { ordinal, t } from "../../text/t";

const L = EVENTS_LAYOUT.halfTime.sack;
const FLOORED = 1.5;
const PATIENCE = 7;
/** Where on the ring the landing is. */
const LAND = 0.84;

interface Runner {
    c: Competitor;
    a: Athlete;
    seat: Seat | 0;
    ctl: Controls | null;
    lane: number;
    sack: Mesh;
    hop: Hopper;
    /** Where this hop took off from. */
    from: number;
    x: number;
    state: "wait" | "hop" | "floored" | "home";
    t: number;
    time: number | null;
    skill: number;
    /** When a bot or a rival means to push, seconds from the landing. */
    aim: number;
    best: number;
}

/** Thirty-four metres with both feet in a bag. */
export class SackRace extends Round {
    public readonly id = "sackRace";
    public readonly name = t("Sack Race");
    public readonly idea = t("Press as you land. Get it right and the next hop is bigger, so the one after comes later.");
    public readonly cues = ["action"];
    public readonly opening = [
        [t("And to finish, the sacks. Potatoes out, athletes in."), t("They have not been washed, Ray. I did ask.")],
        [t("The Sack Race! Two feet, one bag, no dignity."), t("It is all in the knees, and the knees are in the bag.")],
    ] as const;

    private readonly _runners: Runner[] = [];
    private readonly _home: Runner[] = [];
    private _post!: Mesh;
    private _bunting!: Mesh;
    private _on = false;
    private _clock = 0;
    private readonly _tags: Tagged[] = [];

    public build(): void {
        const g = this.game;
        for (const [i, c] of this.cast.entries()) {
            const seat = c.playerIndex ?? 0;
            this._runners.push({
                c, a: this.show.ath(c), seat, ctl: c.isPlayer ? g.controls(c) : null, lane: i,
                sack: buildSack(g.scene, seat ? SEAT_LOOK[seat].color : "#8d8577"), hop: new Hopper(), from: L.startX, x: L.startX, state: "wait", t: 0, time: null, skill: c.isPlayer ? 0.65 : 0.35 + 0.5 * c.skill, aim: 0, best: 0,
            });
            if (seat) this._tags.push({ seat, at: new Vector3() });
        }
        this._post = buildPost(g.scene);
        this._post.position.set(L.finishX, 0, L.z - 2 * L.lane - 0.35);
        this._bunting = buildBunting(g.scene, L.startX - 6, L.finishX + 6, L.z - 2 * L.lane - 0.8);
        this._show(false);
    }

    private _show(on: boolean): void {
        this._post.setEnabled(on);
        this._bunting.setEnabled(on);
        for (const r of this._runners) r.sack.setEnabled(on);
    }

    public override get props(): TransformNode[] {
        return [...this._runners.map((r) => r.sack), this._post, this._bunting];
    }

    public override shoot(who: Competitor): { side: Vector3; dist: number } {
        // from up the course on the open side: anybody still hopping goes past, not through
        const first = this._runners.findIndex((r) => r.c === who) < this._runners.length / 2;
        return { side: new Vector3(1.6, 0, first ? -1 : 1), dist: 7 };
    }

    private _z(r: Runner): number {
        // player 1 is furthest from the camera, so that nobody's own hopper is behind anybody's back for long
        return L.z + (r.lane - 1.5) * L.lane;
    }

    public stage(): void {
        this._show(true);
        for (const r of this._runners) {
            r.a.setVisible(true);
            r.a.teleport(new Vector3(L.startX, 0, this._z(r)), Math.PI / 2);
            r.a.play("sackHop", { fade: 0, restart: true, time: r.lane * 0.6 });
            r.a.anim.params.amount = 0.15;
            r.a.anim.params.aux = 0;
        }
        const cam = this.game.cam;
        cam.shot({ position: new Vector3(L.startX + 5.6, 1.1, L.z + 4.4), target: new Vector3(L.startX, 0.8, L.z), fov: 0.74 }, true);
        cam.shot({ position: new Vector3(L.startX + 5.2, 1.3, L.z + 5.6), target: new Vector3(L.startX, 0.8, L.z), fov: 0.74 });
        cam.stiffness = 0.35;
    }

    public async play(): Promise<RoundLine[]> {
        const g = this.game;
        const { hud } = g;
        g.replay.begin(this._runners.map((r) => r.a), this.props);
        g.cam.stiffness = 5;
        g.cam.follow(() => this._side(), true, 4, 5);
        hud.touch(["a"], t("HOP"));
        hud.cue(t("Sacks up"), 1, 0);
        g.audio.beep(false);
        await this.show.wait(1);
        hud.cue(t("Steady"), 2, 0);
        g.audio.beep(false);
        await this.show.wait(1);
        g.input.resetMash();
        this._on = true;
        this._clock = 0;
        for (const r of this._runners) {
            r.state = "hop";
            r.from = r.x;
            this._plan(r);
        }
        hud.cue(t("GO!"), 3, 700, true);
        g.audio.gun();
        g.audio.cheer(0.8, 3);
        g.stadium.crowd.cheer(0.8, 0.5);
        await this.show.until(() => this._home.length === this._runners.length || (this._home.length > 0 && this._clock - this._home[0].time! > PATIENCE) || this._clock > 32);
        this._on = false;
        hud.touch(null);
        for (const r of this._runners) if (r.seat) hud.hideRing(String(r.seat));
        const order = [...this._home, ...this._runners.filter((r) => !this._home.includes(r)).sort((a, b) => b.x - a.x)];
        const first = order[0];
        const cm = g.commentary;
        g.fx.confettiRain(first.a.position.add(new Vector3(0, 2.5, 0)), 4, 3);
        g.audio.cheer(1, 3);
        cm.say(first.c.isPlayer ? cm.pick([t("{name} wins it by a sack!", { name: cm.name(first.c) }), t("{name}! Potatoes everywhere are proud tonight.", { name: cm.name(first.c) })]) : cm.pick([t("{name} takes it. Years of practice, and I do not want to know why.", { name: cm.name(first.c) }), t("The professionals have it. It is still a sack race.")]), 4, 3);
        const best = Math.max(...this._runners.filter((r) => r.seat).map((r) => r.best));
        hud.stamp(first.seat ? t("{who} WINS", { who: seatTag(first.seat) }) : t("WINS"), { sub: first.time !== null ? t("{s} s. Longest hop on the sofa: {mark} m", { s: first.time.toFixed(1), mark: best.toFixed(2) }) : t("Longest hop on the sofa: {mark} m", { mark: best.toFixed(2) }), tone: TONE.great, size: "lg", ms: 2200 });
        await this.show.wait(2.6);
        return raceLines(order.map((r) => r.seat || null));
    }

    /** Side on and a little ahead, high enough to keep the lanes apart, wide enough for all of them. */
    private _side(): { position: Vector3; target: Vector3; fov: number } {
        const racing = this._runners.filter((r) => r.state !== "home");
        const xs = (racing.length ? racing : this._runners).map((r) => r.x);
        const back = Math.min(...xs), front = Math.max(...xs);
        const spread = Math.min(11, front - back);
        const x = (Math.max(back, front - 11) + front) / 2;
        return { position: new Vector3(x + 3.4, 2.9 + spread * 0.08, L.z + 8.2 + spread * 0.62), target: new Vector3(x + 0.6, 0.35, L.z), fov: 0.56 };
    }

    private _plan(r: Runner): void {
        const spread = 0.05 + 0.13 * (1 - r.skill);
        r.aim = (chance() + chance() - 1) * 2 * spread + (chance() < 0.05 * (1.3 - r.skill) ? 0.42 : 0);
    }

    public tick(dt: number): void {
        const g = this.game;
        if (this._on) {
            this._clock += dt;
            g.hud.clock(this._clock.toFixed(1), "s");
        }
        for (const r of this._runners) this._run(r, dt);
    }

    private _run(r: Runner, dt: number): void {
        const { a, hop } = r;
        const q = a.anim.params;
        r.t += dt;
        if (r.state === "hop" && (this._on || r.time !== null)) {
            const mine = r.ctl && !r.ctl.bot;
            const lag = mine ? this.game.lag : 0;
            const wide = mine ? this.game.hype.windowFor(r.c) : 1;
            const pressed = mine ? r.ctl!.pressed("action") : hop.due <= r.aim;
            if (pressed && this._on) this._press(r, hop.press(lag, wide));
            if (r.state !== "hop") return;
            const go = hop.update(dt, lag, wide);
            if (go) this._takeOff(r, go);
            const k = hop.along;
            r.x = r.from + hop.length * k;
            a.position.x = r.x;
            a.position.y = 4 * hop.height * k * (1 - k);
            // folded for the push, long at the top
            q.amount = Math.max(1 - k / 0.22, (k - 0.72) / 0.28, 0) * (0.5 + 0.08 * hop.spring);
            q.aux = Math.sin(Math.PI * k) * Math.min(1, 0.35 + 0.13 * hop.spring);
            if (this._on && r.time === null && r.x >= L.finishX) this._finish(r);
        } else if (r.state === "floored") {
            // and a slide, for as long as there was any speed in it
            r.x += Math.max(0, 0.42 - r.t) * 3.4 * dt;
            a.position.x = r.x;
            if (r.t > FLOORED) {
                r.state = "hop";
                hop.floor();
                r.from = r.x;
                a.play("sackHop", { fade: 0.16 });
                this._plan(r);
            }
        } else if (r.state === "wait") {
            q.amount = 0.16 + 0.1 * Math.max(0, Math.sin(r.t * 5 + r.lane));
        }
        if (r.seat && this._on) this._dial(r);
        if (r.state === "home" && this._on && r.seat && r.ctl!.pressed("action")) this.game.audio.noisemaker(r.seat);
    }

    /** The landing, on a ring of their own: once round to a hop, however long the hop is. */
    private _dial(r: Runner): void {
        const { hud } = this.game;
        const key = String(r.seat);
        if (r.state !== "hop") return hud.hideRing(key);
        const { hop } = r;
        const at = (t: number) => (LAND * (hop.air + t)) / hop.air;
        const now = at(-hop.due);
        const wide = this.game.hype.windowFor(r.c);
        const from = at(-HOP.early * wide), to = at(HOP.late * wide);
        hud.ring(now, from, to, hop.spring >= HOP.top - 0.5 ? t("MAX") : `×${1 + Math.round(hop.spring)}`, now >= from && now <= to, key, this.game.columnX(r.c), [at(-HOP.great * wide), at(HOP.great * wide)]);
    }

    private _press(r: Runner, call: HopCall): void {
        const g = this.game;
        if (call === "none") return;
        if (call === "tangle") return this._floor(r);
        if (r.seat && call === "early") g.hud.popup(t("Too soon"), g.shoutX(r.c), 58, TONE.warn);
        if (r.seat && call === "great") g.audio.blip(1 + 0.08 * r.hop.spring);
        g.buzz("step", r.c);
    }

    private _takeOff(r: Runner, call: HopCall): void {
        const g = this.game;
        r.best = Math.max(r.best, r.x - r.from);
        r.from = r.x;
        this._plan(r);
        g.audio.step(0.3 + 0.08 * r.hop.spring, undefined, r.seat);
        r.a.squash(0.08 + 0.02 * r.hop.spring);
        if (r.hop.spring >= 3) g.fx.burst("grass", r.a.position, 4, 0.2, 0.5);
        if (r.seat && call === "great" && r.hop.spring >= HOP.top) g.stadium.crowd.cheer(0.4, 0.2);
    }

    /** Pushed off on thin air. */
    private _floor(r: Runner): void {
        const g = this.game;
        const high = r.hop.spring >= 3.5;
        r.state = "floored";
        r.t = 0;
        r.a.position.y = 0;
        r.a.play("caterpillar", { fade: 0.07, restart: true });
        r.a.setExpression("shock", 1.2);
        g.fx.burst("grass", r.a.position, 14, 0.5, 0.9);
        g.audio.thud(0.6);
        this.oops(r.c, t("In the bag"), t("There was nothing there to push on."), [t("{name} is down, and still in the bag!"), t("Face first! {name} is making for the line like a caterpillar."), t("{name} jumped before landing. It is usually the other way about.")], "splat", high ? 1.9 : 1.4);
        if (r.seat) g.hud.popup(t("Tangled!"), g.shoutX(r.c), 58, TONE.bad);
        g.buzz("crash", r.c);
    }

    private _finish(r: Runner): void {
        const g = this.game;
        r.state = "home";
        r.time = this._clock;
        r.t = 0;
        r.a.position.y = 0;
        this._home.push(r);
        r.a.anim.params.amount = 0;
        r.a.anim.params.aux = 0;
        r.a.play("celebrateFlex", { fade: 0.2, restart: true });
        if (!r.seat) return;
        const place = this._home.length;
        g.hud.hideRing(String(r.seat));
        g.audio.perfect();
        g.hud.popup(place === 1 ? `${ordinal(1)}!` : ordinal(place), g.shoutX(r.c), 56, place === 1 ? TONE.great : TONE.good);
    }

    /** The sack goes from the feet to the waist, wherever those have got to. */
    public override afterPose(): void {
        for (const r of this._runners) {
            if (!r.sack.isEnabled()) continue;
            const { a, sack } = r;
            const l = a.worldPos("footL"), rr = a.worldPos("footR"), hips = a.worldPos("hips");
            const foot = l.add(rr).scaleInPlace(0.5);
            const up = hips.subtract(foot);
            const len = Math.max(0.12, up.length());
            up.scaleInPlace(1 / len);
            const toe = 0.13;
            sack.position.copyFrom(foot).subtractInPlace(up.scale(toe));
            if (sack.position.y < 0 && a.position.y === 0 && up.y > 0.7) sack.position.y = 0;
            // short of the ribs: a sack that is not full gathers instead of stretching
            const tall = Math.min(1.15, (len + toe + 0.1) / SACK);
            const slack = 1 + 0.35 * Math.max(0, 1 - tall);
            // (and knees have to go somewhere)
            let knees = 0;
            for (const k of ["kneeL", "kneeR"]) {
                const d = a.worldPos(k).subtractInPlace(foot);
                knees = Math.max(knees, d.subtractInPlace(up.scale(Vector3.Dot(d, up))).length());
            }
            sack.scaling.set(Math.max(slack, (knees + 0.13) / 0.26), tall, slack);
            Quaternion.FromUnitVectorsToRef(Vector3.UpReadOnly as Vector3, up, sack.rotationQuaternion!);
        }
    }

    public override tagged(): readonly Tagged[] {
        if (!this._on) return [];
        let i = 0;
        for (const r of this._runners) {
            if (!r.seat) continue;
            const t = this._tags[i++];
            t.at.copyFrom(r.a.position);
            t.at.y += (r.state === "floored" ? 0.7 : r.a.dims.height) + 0.15;
        }
        return this._tags;
    }

    public strike(): void {
        this._show(false);
        this.game.hud.clear();
    }

    public dispose(): void {
        for (const r of this._runners) r.sack.dispose(false, false);
        this._post?.dispose(false, false);
        this._bunting?.dispose(false, false);
    }
}
