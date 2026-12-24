import { hands, slipAt } from "../game/hands";
import { chance } from "../core/chance";
import { query } from "../debug";
import { Color3, CreateCylinder, DynamicTexture, Mesh, Quaternion, StandardMaterial, Vector3, VertexData, type Scene, type TransformNode } from "../engine/babylon";
import { PALETTE } from "../engine/look";
import { Streamer } from "../core/fx";
import { toonMaterial } from "../engine/toon";
import type { Athlete } from "../characters/athlete";
import { flagDataUrl } from "../game/nations";
import type { BlooperId } from "../game/bloopers";
import type { ReplayRequest } from "../game/replay";
import type { Competitor } from "../game/types";
import { hex } from "../world/geo";
import { EVENTS_LAYOUT } from "../world/layout";
import { buildHammer } from "../world/props";
import { clamp, difficultyFactor, noise } from "./base";
import { FieldEvent } from "./fieldBase";
import { fieldTracking } from "./fieldCamera";
import { FieldLines } from "../world/broadcast";
import { TONE } from "../ui/tone";
import { turnGrade, turnWindow } from "./timing";
import { trait } from "../game/rivals";
import { t, tr } from "../text/t";

const HM = EVENTS_LAYOUT.hammer;
const SECTOR_HALF = (34.92 / 2) * (Math.PI / 180);
const RADIUS = 1.65;
/** Hammer angle (around the thrower) at which its velocity points straight down the sector (+X). */
const RELEASE_ANGLE = -Math.PI / 2;
/** Low point of the orbit where the rhythm presses are judged. */
const LOW_ANGLE = Math.PI / 2;
const TAU = Math.PI * 2;
const TURNS = 4;
/** What each turn adds to the hammer's speed (rad/s): on the beat, close to it, off it but not by much, and nowhere near. */
const TURN = { perfect: 3.2, good: 2.6, near: 1.9, miss: 0.6 } as const;
/** The greed turn: press at the bottom of the swing instead of letting go at the top. */
const GREED_WINDOW = 0.34;
const GREED_MAX = 3;
const GREED_BOOST = 0.28;
/** Release speed per unit of hand speed: a perfect throw with no greed lands ~87 m (a Legend win without greed), each greedy turn adds ~2.9 m. */
const RELEASE_K = 0.975;
/** Test harness: how many greed turns the automated player takes (URL flag `?greed=2`). */
const BOT_GREED = __PP_DEBUG__ ? clamp(Math.floor(Number(query("greed")) || 0), 0, GREED_MAX) : 0;
const TIME_SQUEEZE = 2.0;
/** How long somebody who will not let go is taken along for (s). */
const TOW = 0.95;
/** The release beam painted on the grass: length (m) and half-width (rad). */
const CONE_LEN = 30;
const CONE_HALF = 0.07;

/**
 * A flat fan on the turf from the circle out along the direction the hammer would fly if let go
 * now: a printed chalk wedge with distance ticks, tinted by whether that line is in the sector.
 */
function buildCone(scene: Scene): { mesh: Mesh; mat: StandardMaterial } {
    const N = 10;
    const pos: number[] = [0, 0, 0];
    const uv: number[] = [0.5, 0];
    const idx: number[] = [];
    for (let i = 0; i <= N; i++) {
        const a = -CONE_HALF + (2 * CONE_HALF * i) / N;
        pos.push(Math.cos(a) * CONE_LEN, 0, -Math.sin(a) * CONE_LEN);
        uv.push(i / N, 1);
        if (i > 0) idx.push(0, i, i + 1);
    }
    const mesh = new Mesh("hammerCone", scene);
    const vd = new VertexData();
    vd.positions = pos;
    vd.indices = idx;
    vd.uvs = uv;
    const normals: number[] = [];
    VertexData.ComputeNormals(pos, idx, normals);
    vd.normals = normals;
    vd.applyToMesh(mesh);
    const W = 64;
    const H = 256;
    const t = new DynamicTexture("hammerConeTex", { width: W, height: H }, scene, true);
    const c = t.getContext() as unknown as CanvasRenderingContext2D;
    c.clearRect(0, 0, W, H);
    // the wash fades with distance; v = 0 (the circle) is the canvas bottom
    const grad = c.createLinearGradient(0, H, 0, 0);
    grad.addColorStop(0, "rgba(255,255,255,0.85)");
    grad.addColorStop(0.55, "rgba(255,255,255,0.45)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = grad;
    c.fillRect(0, 0, W, H);
    // ink keylines along both edges and chalk ticks every five metres
    c.fillStyle = "rgba(31,26,46,0.85)";
    c.fillRect(0, 0, 5, H);
    c.fillRect(W - 5, 0, 5, H);
    c.fillStyle = "rgba(255,255,255,0.95)";
    for (let m = 5; m < CONE_LEN; m += 5) {
        const y = H - (m / CONE_LEN) * H;
        c.fillRect(6, y - 2, W - 12, 4);
    }
    t.hasAlpha = true;
    t.update(true);
    const mat = new StandardMaterial("hammerConeMat", scene);
    mat.diffuseTexture = t;
    mat.useAlphaFromDiffuseTexture = true;
    mat.disableLighting = true;
    mat.diffuseColor = new Color3(0, 0, 0);
    mat.emissiveColor = Color3.FromHexString(PALETTE.butter);
    mat.specularColor = new Color3(0, 0, 0);
    mat.backFaceCulling = false;
    mat.zOffset = -3;
    mesh.material = mat;
    mesh.isPickable = false;
    mesh.metadata = { noInk: true };
    mesh.setEnabled(false);
    return { mesh, mat };
}

interface Spin {
    c: Competitor;
    a: Athlete;
    phase: "wait" | "spin" | "release" | "flight" | "landed" | "done";
    angle: number;
    omega: number;
    turns: number;
    streak: number;
    pressedThisTurn: boolean;
    t: number;
    pos: Vector3;
    vel: Vector3;
    mark: number;
    foul: boolean;
    // AI
    accuracy: number;
    releaseErr: number;
    releaseLoops: number;
    /** perfect turns this attempt (player) */
    perfects: number;
    /** extra turns the player gambled on after the fourth (each narrows the window, each pays speed and hype) */
    extra: number;
    /** turns missed or mistimed badly; how it went wrong, and for how long it has been (s) */
    fluffs: number;
    oops: BlooperId | null;
    oopsT: number;
    /** where the hips are when the hands give up */
    drop: Vector3;
    /** release-phase loop on which the last greed turn was taken (one per loop) */
    greedLoop: number;
}

function wrap(a: number): number {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
}

export class Hammer extends FieldEvent {
    protected override reactSide: 1 | -1 = -1;
    private _spin: Spin | null = null;
    private readonly _ball: Mesh;
    private readonly _wire: Mesh;
    private readonly _handle: Mesh;
    protected override replayExtra: Partial<ReplayRequest> = { base: "lead" };
    protected override replayLines = {
        ok: [t("Round and round, all of it in the hips. Watch the release."), t("Here's the spin again, from the cheap seats."), t("Let go at exactly the right moment, and the hammer does the rest."), t("The wire never lies. Another look.")],
        foul: [t("Into the net, or near enough. Again, slower."), t("The hammer went where the hammer wanted."), t("Let's see where that left the cage."), t("Officials, look away. Replay, look closer.")],
    };
    private _trail: Streamer | null = null;
    private readonly _props: Mesh[] = [];
    private _slow = false;
    private readonly _cone: Mesh;
    private readonly _coneMat: StandardMaterial;
    private readonly _coneIn = Color3.FromHexString(PALETTE.butter);
    private readonly _coneBest = Color3.FromHexString(PALETTE.paper);
    private readonly _coneOut = Color3.FromHexString(PALETTE.vermilion);

    constructor(...args: ConstructorParameters<typeof FieldEvent>) {
        super(...args);
        const h = buildHammer(this.game.scene);
        this._ball = h.ball;
        this._wire = h.wire;
        this._handle = h.handle;
        this.game.renderer.addShadowCaster(this._ball);
        for (const m of [this._ball, this._wire, this._handle]) m.setEnabled(false);
        const cone = buildCone(this.game.scene);
        this._cone = cone.mesh;
        this._coneMat = cone.mat;
        const arc = (r: number, a: number) => new Vector3(HM.x + Math.cos(a) * r, 0.05, HM.z + Math.sin(a) * r);
        this.lines = new FieldLines(this.game.scene, {
            width: 0.45,
            points: (d) => Array.from({ length: 25 }, (_, i) => arc(d, -SECTOR_HALF + (2 * SECTOR_HALF * i) / 24)),
            label: (d) => ({ pos: arc(d, -SECTOR_HALF - 0.035).add(new Vector3(0, 1.7, 0)), size: 1.5 }),
        });
    }

    protected setup(): void {
        this.placeBench();
        for (const s of this.game.stadium.screens) this.game.stadium.drawScreen(s, t("HAMMER"), t("FINAL"), this.info.color);
    }

    protected benchPosition(i: number): { pos: Vector3; heading: number } {
        return { pos: new Vector3(HM.x - 7 + (i % 4) * 1.1, 0, HM.z - 6 - Math.floor(i / 4) * 1.2), heading: 0.8 };
    }

    public dispose(): void {
        this.game.renderer.removeShadowCaster(this._ball);
        this._trail?.dispose();
        this.disposeField();
        for (const m of [this._ball, this._wire, this._handle, this._cone, ...this._props]) m.dispose();
        this._coneMat.diffuseTexture?.dispose();
        this._coneMat.dispose();
        this.game.audio.build(0);
        this.game.hud.hideRing();
    }

    protected simulate(c: Competitor): number {
        const nerve = trait(c, "nerve");
        if (chance() < (0.1 + 0.08 * (1 - c.skill)) * (1 - 0.5 * nerve)) return NaN;
        return Math.max(34, 66 + 17 * c.skill + difficultyFactor(this.game) * 3 + noise() * 3 * (1 - 0.35 * nerve));
    }

    protected async script(): Promise<void> {
        const g = this.game;
        g.cam.shot({ position: new Vector3(HM.x - 7, 4.5, HM.z + 9), target: new Vector3(HM.x + 4, 0.8, HM.z), fov: 0.85 }, true);
        g.hud.badge(this.info, this.goes(t("Final · 3 attempts"), t("Final · 1 attempt")));
        await this.showIntro();
        await this.runRounds();
        await this.wait(0.6);
        await this.celebrateWinner("roar", t("HAMMER RESULTS"), -1);
        this.finishField();
    }

    protected async attempt(c: Competitor, _showcase: boolean): Promise<number> {
        const g = this.game;
        const a = this.ath(c);
        a.teleport(new Vector3(HM.x, 0, HM.z), 0);
        a.anim.params.aux = 0;
        a.anim.params.speed = 0;
        a.play("hammerSpin", { fade: 0.3 });
        a.setExpression("determined");
        for (const m of [this._ball, this._wire, this._handle]) m.setEnabled(true);
        this._slow = false;
        const s: Spin = {
            c,
            a,
            phase: "wait",
            angle: LOW_ANGLE + 0.98,
            omega: 0,
            turns: 0,
            streak: 0,
            pressedThisTurn: false,
            t: 0,
            pos: new Vector3(),
            vel: new Vector3(),
            mark: NaN,
            foul: false,
            accuracy: Math.min(0.97, 0.5 + 0.5 * c.skill + 0.08 * trait(c, "nerve")),
            releaseErr: noise() * (0.08 + 0.3 * (1 - c.skill)) * (1 - 0.35 * trait(c, "nerve")),
            releaseLoops: 0,
            perfects: 0,
            extra: 0,
            greedLoop: -1,
            fluffs: 0,
            oops: null,
            oopsT: 0,
            drop: new Vector3(),
        };
        this._spin = s;
        this.replayExtra = { base: "lead" };
        this._placeHammer(s);
        g.hud.lowerThird("", flagDataUrl(c.nation, 66, 44), c.name, this.attemptNote(c, this.round));
        g.cam.follow(() => this._shot(s), true, 3, 5);
        if (c.isPlayer) {
            const ctl = this.take(c);
            this.promptFor(c, ["action"], tr("Press to start the swings"));
            g.hud.touch(["a"], t("SPIN"));
            await this.until(() => ctl.pressed("action") || ctl.bot);
            this.promptFor(c, ["action"], tr("Tap at the bottom four times · Follow the beat"));
        } else {
            await this.wait(1.0);
        }
        g.hud.hideLowerThird();
        if (c.isPlayer) g.replay.begin([a], [this._ball, this._wire, this._handle]);
        s.phase = "spin";
        s.omega = 4.5;
        this._trail?.dispose();
        this._trail = new Streamer(g.scene, this._ball, { width: 0.12, length: 40, alpha: 0.5 });
        await this.until(() => s.phase === "done");
        g.hud.hideRing();
        g.hud.touch(null);
        g.hud.hidePrompt();
        this._trail?.dispose();
        this._trail = null;
        for (const m of [this._ball, this._wire, this._handle]) m.setEnabled(false);
        return s.mark;
    }

    private _shot(s: Spin): { position: Vector3; target: Vector3; fov: number } {
        if (s.oops && (s.phase === "flight" || s.phase === "landed")) {
            const a = s.a.position;
            if (s.oops !== "dizzy" || (s.phase === "landed" && s.t > 1.1)) return this._oopsShot(s.oops, a);
        }
        if (s.phase === "flight" || s.phase === "landed") {
            const p = s.pos;
            if (s.phase === "landed") return { position: new Vector3(p.x - 4, 2, p.z + 5), target: new Vector3(p.x, 0.3, p.z), fov: 0.7 };
            if (s.t < 0.29) return this._cageShot(s);
            return fieldTracking(p, s.vel.y);
        }
        return this._cageShot(s);
    }

    /** In the cage with them, looking in through the mouth of it; or alongside, across the grass. */
    private _oopsShot(id: BlooperId, a: Vector3): { position: Vector3; target: Vector3; fov: number } {
        if (id === "towed" && a.x > HM.x + 1.5) return { position: new Vector3(a.x + 3.1, 1.7, a.z + 5.6), target: new Vector3(a.x + 0.5, 1.15 + 0.4 * a.y, a.z), fov: 0.7 };
        const near = id === "dizzy" ? 1 : 0;
        return { position: new Vector3(HM.x + 6 - 1.2 * near, 2 - 0.35 * near, HM.z + 1.1 - 0.5 * near), target: new Vector3(HM.x + 0.1, 1.3 - 0.1 * near, HM.z), fov: 0.62 };
    }

    private _cageShot(s: Spin): { position: Vector3; target: Vector3; fov: number } {
        const k = clamp(s.omega / 16, 0, 1);
        // each greedy turn pushes the lens in, lower and wider
        const e = s.phase === "flight" ? 0 : s.extra;
        // out on the sector's axis, clear of the cord: the cage mouth frames the thrower, the poles
        // stand at the edges, and both sector lines and the release beam run out under the lens
        const locked = s.phase === "release" ? 1 : 0;
        const pos = new Vector3(HM.x + 9.9 + 1.3 * k - 0.45 * e, 2.5 + 1.2 * k + locked, HM.z + 1.6 * (1 - k));
        return { position: pos, target: new Vector3(HM.x + 0.55 + 0.6 * locked, 0.89, HM.z), fov: 0.4 + k * 0.051 + 0.014 * e };
    }

    /** The release beam on the grass: it sweeps with the hammer, lit while it points into the sector. */
    private _updateCone(s: Spin): void {
        const c = this._cone;
        if (s.phase !== "release") {
            c.setEnabled(false);
            return;
        }
        const dev = wrap(s.angle - RELEASE_ANGLE);
        const vis = clamp(1 - (Math.abs(dev) - SECTOR_HALF) / 0.9, 0, 1);
        if (vis <= 0) {
            c.setEnabled(false);
            return;
        }
        c.setEnabled(true);
        c.position.set(HM.x, 0.03, HM.z);
        c.rotation.y = -(s.angle + Math.PI / 2);
        // greedy turns narrow the beam with the window
        c.scaling.set(1, 1, Math.pow(0.78, s.extra));
        c.visibility = 0.35 + 0.65 * vis;
        const q = Math.abs(dev);
        this._coneMat.emissiveColor = q < 0.06 ? this._coneBest : q < SECTOR_HALF ? this._coneIn : this._coneOut;
    }

    private _placeHammer(s: Spin): void {
        const a = s.a;
        // face the hammer: forward (sin h, cos h) == (cos angle, sin angle)
        a.heading = Math.PI / 2 - s.angle;
        a.effort = clamp(s.omega / 17, 0, 1);
        // one footwork cycle per turn of the hammer (heel-toe pivot, lifted sweep, landing)
        a.anim.params.phase = s.angle / (Math.PI * 2);
        a.anim.params.speed = clamp(s.omega / 16, 0, 1);
        const center = a.position;
        const tilt = -Math.cos(s.angle - LOW_ANGLE);
        const ballPos = new Vector3(center.x + Math.cos(s.angle) * RADIUS, 1.0 + 0.55 * tilt * (0.4 + 0.6 * clamp(s.omega / 14, 0, 1)), center.z + Math.sin(s.angle) * RADIUS);
        this._ball.position.copyFrom(ballPos);
    }

    /** The wrists follow the solved skeleton. Read them after this frame's turn
     * and before replay capture so even the fastest swing stays in both hands. */
    public override afterPose(): void {
        const s = this._spin;
        if (!s || s.phase === "done" || s.phase === "landed" || (s.phase === "flight" && s.t > 0)) return;
        const hands = s.a.worldPos("gripR").addInPlace(s.a.worldPos("gripL")).scaleInPlace(0.5);
        this._handle.position.copyFrom(hands);
        this._orientWire(hands, this._ball.position);
    }

    private _orientWire(from: Vector3, to: Vector3): void {
        const d = to.subtract(from);
        const len = d.length();
        this._wire.position.copyFrom(from.add(to).scale(0.5));
        this._wire.scaling.set(1, len, 1);
        const up = new Vector3(0, 1, 0);
        const dir = d.normalize();
        const axis = Vector3.Cross(up, dir);
        const angle = Math.acos(clamp(Vector3.Dot(up, dir), -1, 1));
        this._wire.rotationQuaternion = axis.lengthSquared() < 1e-6 ? Quaternion.Identity() : Quaternion.RotationAxis(axis.normalize(), angle);
    }

    protected tick(dt: number): void {
        const s = this._spin;
        if (!s) return;
        const g = this.game;
        const isP = s.c.isPlayer;
        s.t += dt;
        if (s.oops) this._comeuppance(s, dt);
        switch (s.phase) {
            case "wait": {
                // Leave most of the first lap for the player to see the rhythm.
                s.angle = LOW_ANGLE + 0.98 + Math.sin(s.t * 2.5) * 0.34;
                this._placeHammer(s);
                break;
            }
            case "spin":
            case "release": {
                const prev = s.angle;
                s.angle += s.omega * dt;
                // One press has one job. In particular a late fourth beat can
                // never also release the instant the meter switches sides.
                if (s.phase === "spin") this._turn(s, prev);
                else this._finalTurn(s, prev);
                if (s.phase === "spin" || s.phase === "release") {
                    this._placeHammer(s);
                    if (isP) this._meter(s);
                }
                break;
            }
            case "flight": {
                if (s.oops === "towed" && s.oopsT < TOW) {
                    // it has a passenger: low, straight and in no hurry
                    s.pos.x += s.vel.x * dt;
                    s.pos.y += s.vel.y * dt;
                    s.pos.z += s.vel.z * dt;
                    this._ball.position.copyFrom(s.pos);
                    this._handle.position.copyFrom(s.pos.add(s.vel.normalizeToNew().scale(-1.2)));
                    this._orientWire(this._handle.position, s.pos);
                    break;
                }
                // Measure the first break in the turf. A whole extra display frame
                // of travel used to add more than a metre on slower devices.
                const gravity = 9.81;
                const left = (s.vel.y + Math.sqrt(s.vel.y * s.vel.y + 2 * gravity * Math.max(0, s.pos.y - 0.12))) / gravity;
                const h = Math.min(dt * TIME_SQUEEZE, left);
                s.pos.x += s.vel.x * h;
                s.pos.y += (s.vel.y - 0.5 * gravity * h) * h;
                s.pos.z += s.vel.z * h;
                s.vel.y -= gravity * h;
                this._ball.position.copyFrom(s.pos);
                const out = { x: s.pos.x - HM.x, z: s.pos.z - HM.z };
                if (s.oops === "caged" && s.vel.x * out.x + s.vel.z * out.z > 0 && Math.hypot(out.x, out.z) > HM.cageRadius - 0.35) {
                    // the net gives, thinks about it, and hands it back
                    s.vel.set(-0.12 * s.vel.x, 0.4, -0.12 * s.vel.z);
                    g.audio.clank();
                    g.fx.burst("chalk", s.pos.clone(), 12, 0.3, 0.8);
                }
                this._handle.position.copyFrom(s.pos.add(s.vel.normalizeToNew().scale(-1.2)));
                this._orientWire(this._handle.position, s.pos);
                if (!this._slow && s.pos.y < 5 && s.vel.y < 0) {
                    this._slow = true;
                    g.slowMo(0.35, 0.55);
                }
                if (!s.foul) this.trackLines(Math.hypot(s.pos.x - HM.x, s.pos.z - HM.z), s.pos);
                if (h >= left) this._land(s);
                break;
            }
            case "landed": {
                if (s.t > (s.oops === "dizzy" ? 3.6 : 2.6) && (!s.oops || s.oopsT > 3.4)) s.phase = "done";
                break;
            }
        }
    }

    private _turn(s: Spin, prev: number): void {
        const g = this.game;
        const ctl = s.c.isPlayer ? g.controls(s.c) : null;
        const scale = ctl ? g.hype.windowFor(s.c) : 1;
        const goal = LOW_ANGLE + (s.turns + 1) * TAU;
        const speed = s.omega;
        if (ctl) {
            g.beat(`turn:${s.c.id}:${this.round}:${s.turns}`, (goal - s.angle) / speed, (at) => g.audio.turn(Math.min(1, speed / 16), at));
            if (!s.pressedThisTurn && !ctl.bot && ctl.pressed("action")) {
                // judged where the hammer was in the picture they pressed on
                const late = g.lag * speed;
                const hit = turnGrade(prev - late, s.angle - late, goal, speed, scale);
                if (hit) {
                    s.pressedThisTurn = true;
                    const sign = hit.ms > 0 ? "+" : "";
                    const delta = t("{n} ms", { n: `${sign}${hit.ms}` });
                    if (hit.grade !== "miss") g.buzz("turn", s.c, hit.grade === "perfect" ? 1.6 : 1);
                    if (hit.grade === "perfect") {
                        s.streak++;
                        s.omega += TURN.perfect;
                        s.perfects++;
                        s.a.squash(-0.09);
                        g.hud.popup(`${t("PERFECT")}${s.streak > 1 ? ` ×${s.streak}` : ""} · ${delta}`, 50, 26, TONE.great);
                        g.audio.perfect();
                        g.impact("light", { stop: false });
                        if (this.isP1(s.c)) this.stats.perfectTurns = Math.max(this.stats.perfectTurns ?? 0, s.perfects);
                        this.credit(s.c, 0.35);
                    } else {
                        s.streak = 0;
                        if (hit.grade === "good") {
                            s.omega += TURN.good;
                            g.hud.popup(`${t("GOOD")} · ${delta}`, 50, 26, TONE.good);
                            g.audio.blip(1.4);
                        } else if (hit.grade === "near") {
                            // off the beat, but leaning the right way: it still helps
                            s.omega += TURN.near;
                            g.hud.popup(`${hit.ms < 0 ? t("EARLY") : t("LATE")} · ${delta}`, 50, 26, TONE.warn);
                            g.audio.blip(1.1);
                        } else {
                            s.fluffs++;
                            s.omega = Math.max(4, s.omega - 0.6);
                            s.a.setExpression("wince", 0.25, "determined");
                            g.hud.popup(`${hit.ms < 0 ? t("EARLY") : t("LATE")} · ${delta}`, 50, 26, TONE.warn);
                            g.audio.bad();
                        }
                    }
                }
            }
        }
        // (whoever has not pressed yet gets the rest of the beat to be late in)
        const window = turnWindow(speed, scale);
        if (s.angle - goal < (ctl && !ctl.bot && !s.pressedThisTurn ? window.good * 1.6 : window.good)) return;
        if (!ctl) s.omega += chance() < s.accuracy ? 2.5 + 0.5 * s.accuracy : 1.2;
        else if (ctl.bot) {
            const off = Math.abs(slipAt(`turn:${this.round}:${s.turns}`)) * speed;
            s.omega += TURN[off < window.perfect ? "perfect" : off < window.good ? "good" : off < window.near ? "near" : "miss"];
        }
        else if (!s.pressedThisTurn) {
            s.streak = 0;
            s.fluffs++;
            s.omega += 0.6;
            g.hud.popup(t("MISSED"), 50, 26, TONE.warn);
        }
        s.omega = Math.min(s.omega, 17.5);
        s.turns++;
        s.pressedThisTurn = false;
        g.audio.swish(Math.min(s.omega / 16, 1));
        if (s.turns < TURNS) return;
        s.phase = "release";
        s.a.setExpression("grit");
        if (ctl) {
            if (!ctl.bot || (__PP_DEBUG__ && hands.slop)) g.slowMo(0.39, 1.6, true);
            this.promptFor(s.c, ["action"], tr("Tap at the top to release · Bottom for an extra turn"));
            g.hud.touch(["a"], t("RELEASE"));
        }
    }

    /** Top is the release and bottom is the optional extra turn. Show exactly
     * the width that will be accepted, including SHOWTIME and greed modifiers. */
    private _meter(s: Spin): void {
        const g = this.game;
        const scale = g.hype.windowFor(s.c);
        const progress = ((s.angle - LOW_ANGLE) / TAU + 0.5) % 1;
        if (s.phase === "spin") {
            const band = turnWindow(s.omega, scale);
            const perfect = Math.abs(wrap(s.angle - LOW_ANGLE)) < band.perfect;
            g.hud.ring(progress, 0.5 - band.good / TAU, 0.5 + band.good / TAU, `${s.turns}/${TURNS}`, perfect);
            return;
        }
        this._updateCone(s);
        const width = this._extraWindow(s) / TAU;
        const greed = s.extra < GREED_MAX ? [0.5 - width, 0.5 + width] as const : undefined;
        const ready = Math.abs(wrap(s.angle - RELEASE_ANGLE)) <= SECTOR_HALF;
        g.hud.ring(progress, 1 - SECTOR_HALF / TAU, 1 + SECTOR_HALF / TAU, ready ? t("GO!") : s.extra ? `+${s.extra}` : t("TOP"), ready, "", 50, greed);
    }

    private _extraWindow(s: Spin): number {
        return GREED_WINDOW * Math.pow(0.78, s.extra) * this.game.hype.windowFor(s.c);
    }

    private _finalTurn(s: Spin, prev: number): void {
        const g = this.game;
        const ctl = s.c.isPlayer ? g.controls(s.c) : null;
        const lap = s.turns + s.releaseLoops + 1;
        const low = LOW_ANGLE + lap * TAU;
        const top = low - Math.PI;
        const greedWindow = this._extraWindow(s);
        const sample = (prev + s.angle) * 0.5 - (ctl && !ctl.bot ? g.lag * s.omega : 0);
        if (ctl && s.extra > 0) {
            const level = s.extra;
            g.beat(`boom:${s.c.id}:${this.round}:${lap}`, (low - s.angle) / s.omega, (at) => g.audio.boom(level, at));
        }
        let release: number | null = null;
        if (ctl && !ctl.bot && ctl.pressed("action")) {
            if (s.extra < GREED_MAX && s.greedLoop !== s.releaseLoops && Math.abs(sample - low) < greedWindow) {
                this._greed(s, sample - low);
                g.slowMo(0.39, 0.88);
                if (s.extra === GREED_MAX) this.promptFor(s.c, ["action"], tr("All turns banked · Tap at the top to release"));
            } else release = wrap(sample - top);
        } else if (!ctl || ctl.bot) {
            const aim = ctl ? slipAt(`go:${this.round}:${s.releaseLoops}`) * s.omega : s.releaseErr;
            if (ctl && s.extra < BOT_GREED && s.greedLoop !== s.releaseLoops) {
                if (s.angle >= low) this._greed(s, 0);
            } else if (prev < top + aim && s.angle >= top + aim) release = aim;
        }
        if (s.angle >= low + Math.max(0.42, greedWindow)) {
            s.releaseLoops++;
            g.audio.swish(1);
            if (ctl && s.extra > 0 && g.save.data.settings.cameraShake) g.cam.shake(0.03 * s.extra, 0.2);
            if (s.releaseLoops >= 3 + s.extra && release === null) {
                // round and round with no intention of letting go: next time past the front, it goes and so do they
                release = 0.1;
                if (ctl && !this.practicing) s.oops = "towed";
            }
        }
        if (release !== null) {
            s.angle = top + release;
            this._placeHammer(s);
            if (ctl && !ctl.bot) g.setTimeScale(1);
            this._release(s, release);
        }
    }

    /** One more turn: more speed, more hype, a narrower window next time, and a hammer that is harder to let go of cleanly. */
    private _greed(s: Spin, dLow: number): void {
        const g = this.game;
        s.extra++;
        s.greedLoop = s.releaseLoops;
        s.omega = Math.min(s.omega + GREED_BOOST, 17.5 + GREED_BOOST * GREED_MAX);
        // the greed turn has to complete before the next judging window, so the loop counter keeps up
        const tight = Math.abs(dLow) < 0.1;
        g.hud.popup(tight ? t("ONE MORE!") : t("GREEDY!"), 50, 26, TONE.great);
        g.audio.perfect();
        g.audio.build(s.extra, s.omega / (Math.PI * 2));
        g.audio.boom(s.extra);
        g.audio.bandHush(4);
        g.cam.kickFov(0.06 + 0.03 * s.extra);
        if (g.save.data.settings.cameraShake) g.cam.shake(0.05 + 0.03 * s.extra, 0.3);
        g.impact("light", { stop: false });
        g.stadium.crowd.cheer(0.5 + 0.2 * s.extra, 0.3);
        this.credit(s.c, tight ? 0.6 : 0.4);
        if (this.isP1(s.c)) this.stats.greedTurns = Math.max(this.stats.greedTurns ?? 0, s.extra);
        g.replay.mark(s.extra > 1 ? t("GREEDY AGAIN") : t("ONE MORE TURN"), { cam: "lead", slow: 0.45, hold: 0.8, core: 0.4 });
    }

    private _release(s: Spin, dev: number): void {
        const g = this.game;
        s.phase = "flight";
        s.t = 0;
        const elev = (42 * Math.PI) / 180;
        // clean releases near the centre line get a little extra
        let v = s.omega * RADIUS * RELEASE_K * (1 + 0.05 * Math.max(0, 1 - Math.abs(dev) / SECTOR_HALF));
        if (!s.c.isPlayer) {
            // rivals throw to a skill-based mark (frame-rate independent); fouls go wide
            const m = this.simulate(s.c);
            if (isFinite(m)) v = Math.sqrt((m * 9.81) / Math.sin(2 * elev)) * 0.985;
            else {
                dev = SECTOR_HALF * 1.4 * Math.sign(dev || 1);
                s.angle = RELEASE_ANGLE + dev;
            }
        }
        const dir = new Vector3(-Math.sin(s.angle), 0, Math.cos(s.angle));
        s.pos.copyFrom(this._ball.position);
        s.vel.set(dir.x * v * Math.cos(elev), v * Math.sin(elev), dir.z * v * Math.cos(elev));
        s.foul = Math.abs(dev) > SECTOR_HALF || s.oops === "towed";
        if (s.c.isPlayer && !this.practicing && !s.oops) s.oops = s.foul ? "caged" : s.fluffs >= 3 ? "dizzy" : null;
        if (s.c.isPlayer) {
            const deg = Math.round(((Math.abs(dev) - SECTOR_HALF) * 180) / Math.PI);
            this.verdict = s.oops === "towed" ? t("left the circle with the hammer") : s.foul ? t("released {n}° wide of the sector", { n: Math.max(1, deg) }) : t("released {n}° off the centre line", { n: Math.round((Math.abs(dev) * 180) / Math.PI) });
        }
        s.a.play("hammerRelease", { fade: 0.1, restart: true });
        s.a.heading = Math.PI / 2 - s.angle;
        s.a.setExpression("grit");
        s.a.effort = 1;
        g.audio.whoosh(1.2, 0.5);
        if (s.extra > 0) {
            g.audio.build(0);
            g.audio.bandHit();
        }
        this._cone.setEnabled(false);
        g.cam.follow(() => this._shot(s), false, 40, 50);
        g.hud.hideRing();
        g.hud.hidePrompt();
        g.hud.touch(null);
        if (s.oops) this._replayOops(s.oops, s.a);
        if (s.oops === "towed") {
            s.vel.set(dir.x * 9.2, 0.55, dir.z * 9.2);
            s.pos.y = Math.max(1.15, s.pos.y);
            g.buzz("crash", s.c);
            this.credit(s.c, -0.6, "fouls");
            this.mishap("towed", s.c, { cam: "tele", slow: 0.42, hold: 2.6, core: 1.8 });
            g.hud.stamp(t("Foul"), { tone: TONE.bad, sub: this.verdict, ms: 1800 });
            return;
        }
        if (s.c.isPlayer) {
            const q = Math.abs(dev);
            // the deciding frame: where the release pointed, in degrees off the sector's centre line
            const deg = Math.round((q * 180) / Math.PI);
            this.decider(s.c, t(q < 0.06 ? "PERFECT RELEASE · {n}°" : q < SECTOR_HALF ? "IN · {n}° off centre" : "WIDE · {n}° off centre", { n: deg }), q < SECTOR_HALF ? t("Released with the ball pointing down the sector") : dev > 0 ? t("Out of the sector: let go earlier in the turn") : t("Out of the sector: let go later in the turn"), q < 0.06 ? TONE.great : q < SECTOR_HALF ? TONE.good : TONE.bad);
            g.impact(q < 0.06 ? "medium" : "light");
            g.replay.mark(q < 0.06 ? t("PERFECT RELEASE") : q < SECTOR_HALF ? t("RELEASE") : t("WIDE!"), { cam: "lead", slow: 0.25 });
            if (s.oops !== "caged") g.replay.mark("", { cam: "prop", slow: 0.55, at: 0.35 });
            if (q >= SECTOR_HALF) this.credit(s.c, -0.6, "fouls");
            else if (q < 0.06) this.credit(s.c, 1, "perfectReleases");
        }
        if (s.foul) {
            // into the cage netting
            g.buzz("crash", s.c);
            s.vel.scaleInPlace(0.35);
            if (s.oops === "caged") s.vel.y *= 0.6;
            else g.audio.clank();
            g.hud.stamp(t("Foul"), { tone: TONE.bad, sub: s.c.isPlayer && this.verdict ? this.verdict : t("Out of the sector"), ms: 1800 });
        }
    }

    /** The replay looks from where the live cameras did: not through the net. */
    private _replayOops(id: BlooperId, a: Athlete): void {
        this.replayExtra = { base: "lead", frame: () => this._oopsShot(id, a.root.position) };
    }

    /** The thrower's side of it: ducking, being taken along, or waiting for the ground to hold still. */
    private _comeuppance(s: Spin, dt: number): void {
        if (s.phase !== "flight" && s.phase !== "landed") return;
        const g = this.game;
        const a = s.a;
        const was = s.oopsT;
        s.oopsT += dt;
        const at = (when: number) => was < when && s.oopsT >= when;
        if (s.oops === "caged") {
            if (at(0.16)) {
                a.play("duck", { fade: 0.1 });
                a.setExpression("shock");
                this.mishap("caged", s.c, { cam: "tele", slow: 0.45, hold: 2, core: 1.2 });
            }
            return;
        }
        if (s.oops === "dizzy") {
            if (at(0.55)) {
                a.play("dizzy", { fade: 0.25 });
                a.setExpression("surprised");
            }
            if (at(1.5)) this.mishap("dizzy", s.c, { cam: "lead", slow: 0.5, hold: 2.2, core: 1.4 });
            if (at(2.5)) {
                a.play("sitDown", { fade: 0.14, restart: true });
                g.audio.comic("splat");
            }
            return;
        }
        // along behind the handle like washing, until the hands give up
        if (s.oopsT < TOW) {
            if (a.anim.current !== "towed") {
                a.play("towed", { fade: 0.08 });
                a.setExpression("shock");
                a.groundY = 0;
            }
            const along = s.vel.normalizeToNew();
            const reach = a.dims.shoulderY + a.dims.armLength;
            const grip = this._handle.position;
            a.heading = Math.atan2(along.x, along.z);
            a.tumble = Math.acos(clamp(along.y, -1, 1));
            a.pivotHeight = reach;
            a.pivot = new Vector3(grip.x, Math.max(0.35, grip.y), grip.z);
            s.drop.copyFrom(a.pivot).subtractInPlace(along.scale(reach - a.dims.legLength));
            return;
        }
        if (at(TOW)) {
            // the hands have given up: down on the front, and a few metres more
            const along = Math.atan2(s.vel.x, s.vel.z);
            // rid of them at last, off it goes
            s.vel.scaleInPlace(1.3);
            s.vel.y = 9;
            a.pivot = null;
            a.tumble = 0;
            a.heading = along;
            s.drop.y = Math.max(0, s.drop.y - a.dims.legLength);
            a.position.copyFrom(s.drop);
            a.play("bellySlide", { fade: 0.1, restart: true });
            a.setExpression("wince");
        }
        const since = s.oopsT - TOW;
        const v = 7 * Math.exp(-since * 2.4);
        a.position.x += Math.sin(a.heading) * v * dt;
        a.position.z += Math.cos(a.heading) * v * dt;
        const falling = a.position.y > 0;
        a.position.y = Math.max(0, a.position.y - (1.5 + 9.8 * since) * dt);
        if (falling && a.position.y === 0) {
            g.audio.comic("splat");
            g.impact("medium", { stop: false });
            g.replay.mark(t("AND THE GRASS"), { more: true, cam: "close", slow: 0.4, fx: () => g.audio.comic("splat") });
        }
        if (a.position.y === 0 && v > 0.8 && Math.floor(since * 16) !== Math.floor((since - dt) * 16)) g.fx.burst("grass", a.position.add(new Vector3(0.6, 0.05, 0)), 6, 0.3, 0.8);
    }

    private _land(s: Spin): void {
        const g = this.game;
        s.phase = "landed";
        s.t = 0;
        // the ball beds into the turf; wire and handle fall flat behind it, still connected
        s.pos.y = 0.09;
        this._ball.position.copyFrom(s.pos);
        const back = new Vector3(-s.vel.x, 0, -s.vel.z);
        if (back.lengthSquared() < 1e-6) back.set(HM.x - s.pos.x, 0, HM.z - s.pos.z);
        back.normalize();
        const handle = s.pos.add(back.scale(1.15));
        handle.y = 0.035;
        this._handle.position.copyFrom(handle);
        this._orientWire(handle, s.pos.add(new Vector3(0, -0.04, 0)));
        // texture +u runs along the flight (the clod is thrown forward)
        g.stadium.marks.divot(s.pos.x - back.x * 0.12, s.pos.z - back.z * 0.12, Math.atan2(back.z, -back.x), 1);
        g.fx.burst("grass", s.pos, 50, 0.4, 1.2);
        g.fx.burst("turf", s.pos, 18, 0.3, 1.1);
        g.fx.burst("chalk", s.pos.add(new Vector3(0, 0.05, 0)), 6, 0.25, 0.6);
        g.audio.thud(0.9);
        g.cam.follow(() => this._shot(s), false, 3, 5);
        if (!s.foul) s.mark = Math.hypot(s.pos.x - HM.x, s.pos.z - HM.z);
        g.impact(s.foul ? "light" : s.mark >= 78 ? "heavy" : "medium", { stop: false });
        if (s.foul || !isFinite(s.mark)) {
            g.audio.aww();
            if (!s.oops) {
                s.a.setExpression("sad", 2.5);
                s.a.play("sadHands", { fade: 0.4 });
            }
            s.mark = NaN;
            return;
        }
        const great = s.mark >= 78;
        this.showMark(s.c, s.mark);
        g.audio.cheer(great ? 1.1 : 0.6, 2.5);
        g.stadium.crowd.cheer(great ? 1 : 0.6, 0.3);
        if (great) g.audio.applause(3, 1);
        if (!s.oops) {
            s.a.setExpression(great ? "joy" : "happy", 2.6);
            s.a.play(great ? "roar" : "watch", { fade: 0.3 });
        }
        const pin = CreateCylinder("hpin", { diameter: 0.05, height: 0.8, tessellation: 5 }, g.scene);
        pin.position.set(s.pos.x, 0.4, s.pos.z);
        pin.material = toonMaterial(g.scene, s.c.isPlayer ? "pinPlayer" : "pinAI", { color: hex(s.c.isPlayer ? TONE.great : TONE.bad) });
        this._props.push(pin);
    }
}

export type { TransformNode };
