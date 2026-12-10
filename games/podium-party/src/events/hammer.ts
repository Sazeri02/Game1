import { Color3, CreateCylinder, DynamicTexture, Mesh, Quaternion, StandardMaterial, TrailMesh, Vector3, VertexData, type Scene, type TransformNode } from "../engine/babylon";
import { PALETTE } from "../engine/look";
import { toonMaterial } from "../engine/toon";
import type { Athlete } from "../characters/athlete";
import { flagDataUrl } from "../game/nations";
import type { Competitor } from "../game/types";
import { hex } from "../world/geo";
import { EVENTS_LAYOUT } from "../world/layout";
import { buildHammer } from "../world/props";
import { clamp, difficultyFactor, noise } from "./base";
import { FieldEvent } from "./fieldBase";
import { FieldLines } from "../world/broadcast";
import { TONE } from "../ui/tone";
import { trait } from "../game/rivals";

const HM = EVENTS_LAYOUT.hammer;
const SECTOR_HALF = (34.92 / 2) * (Math.PI / 180);
const RADIUS = 1.65;
/** Hammer angle (around the thrower) at which its velocity points straight down the sector (+X). */
const RELEASE_ANGLE = -Math.PI / 2;
/** Low point of the orbit where the rhythm presses are judged. */
const LOW_ANGLE = Math.PI / 2;
const WINDOW = 0.42;
const PERFECT = 0.16;
const TURNS = 4;
/** The greed turn: press at the bottom of the swing instead of letting go at the top. */
const GREED_WINDOW = 0.34;
const GREED_MAX = 3;
const GREED_BOOST = 0.28;
/** Release speed per unit of hand speed: a perfect throw with no greed lands ~87 m (a Legend win without greed), each greedy turn adds ~2.9 m. */
const RELEASE_K = 0.975;
/** Test harness: how many greed turns the automated player takes (URL flag `?greed=2`). */
const BOT_GREED = Number(new URLSearchParams(location.search).get("greed") ?? 0);
const TIME_SQUEEZE = 2.0;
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
    judged: boolean;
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
    protected override replayExtra = { base: "lead" as const };
    protected override replayLines = {
        ok: ["Three turns, all of it in the hips. Watch the release.", "Here's the spin again, from the cheap seats.", "Let go at exactly the right moment, and the hammer does the rest.", "The wire never lies. Another look."],
        foul: ["Into the net, or near enough. Again, slower.", "The hammer went where the hammer wanted.", "Let's see where that left the cage.", "Officials, look away. Replay, look closer."],
    };
    private _trail: TrailMesh | null = null;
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
        for (const s of this.game.stadium.screens) this.game.stadium.drawScreen(s, "HAMMER", "FINAL", this.info.color);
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
        if (Math.random() < (0.1 + 0.08 * (1 - c.skill)) * (1 - 0.5 * nerve)) return NaN;
        return Math.max(52, 66 + 17 * c.skill + difficultyFactor(this.game) * 3 + noise() * 3 * (1 - 0.35 * nerve));
    }

    protected async script(): Promise<void> {
        const g = this.game;
        g.cam.shot({ position: new Vector3(HM.x - 7, 4.5, HM.z + 9), target: new Vector3(HM.x + 4, 0.8, HM.z), fov: 0.85 }, true);
        g.hud.badge(this.info, "Final, three attempts");
        await this.showIntro();
        await this.runRounds();
        await this.wait(0.6);
        await this.celebrateWinner("roar", "HAMMER RESULTS", -1);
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
            angle: LOW_ANGLE + 0.6,
            omega: 0,
            turns: 0,
            judged: false,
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
        };
        this._spin = s;
        this._placeHammer(s);
        g.hud.lowerThird("", flagDataUrl(c.nation, 66, 44), c.name, this.attemptNote(c, this.round));
        g.cam.follow(() => this._shot(s), true, 3, 5);
        if (c.isPlayer) {
            const ctl = this.take(c);
            this.promptFor(c, ["SPACE"], "Press to start the swings");
            g.hud.touch(["a"], "SPIN");
            await this.until(() => ctl.pressed("action") || ctl.bot);
            this.promptFor(c, ["SPACE"], "Tap as the dot crosses the lit zone");
        } else {
            await this.wait(1.0);
        }
        g.hud.hideLowerThird();
        if (c.isPlayer) g.replay.begin([a], [this._ball, this._wire, this._handle]);
        s.phase = "spin";
        s.omega = 4.5;
        this._trail?.dispose();
        this._trail = new TrailMesh("hammerTrail", this._ball, g.scene, 0.12, 40, true);
        this._trail.material = toonMaterial(g.scene, "trail", { color: hex("#f6eedc"), alpha: 0.5, unlit: true, backFaceCulling: false });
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
        if (s.phase === "flight" || s.phase === "landed") {
            const p = s.pos;
            if (s.phase === "landed") return { position: new Vector3(p.x - 4, 2, p.z + 5), target: new Vector3(p.x, 0.3, p.z), fov: 0.7 };
            // high tracking shot so the ball, its trail and the sector lines share the frame
            // a beat on the release, then a rigid side-on tracking shot of the ball
            if (s.phase === "flight" && s.t < 0.35) return this._cageShot(s);
            return { position: new Vector3(p.x - 5, Math.max(2.4, p.y * 0.85 + 1.6), p.z + 10), target: new Vector3(p.x + 3, Math.max(0.4, p.y * 0.95), p.z), fov: 0.62 };
        }
        return this._cageShot(s);
    }

    private _cageShot(s: Spin): { position: Vector3; target: Vector3; fov: number } {
        const k = clamp(s.omega / 16, 0, 1);
        // each greedy turn pushes the lens in, lower and wider
        const e = s.phase === "flight" ? 0 : s.extra;
        // out on the sector's axis, clear of the cord: the cage mouth frames the thrower, the poles
        // stand at the edges, and both sector lines and the release beam run out under the lens
        const pos = new Vector3(HM.x + 16 - 2 * e, 5.4 - 0.5 * e, HM.z + 1.2);
        return { position: pos, target: new Vector3(HM.x + 2.4, 1.0, HM.z + 0.1), fov: 0.44 + k * 0.04 + 0.05 * e };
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
        a.anim.params.aux = Math.sin(s.t * 3) * 0.08;
        // one footwork cycle per turn of the hammer (heel-toe pivot, lifted sweep, landing)
        a.anim.params.phase = s.angle / (Math.PI * 2);
        a.anim.params.speed = clamp(s.omega / 16, 0, 1);
        const center = a.position;
        const tilt = Math.sin(s.angle - LOW_ANGLE + Math.PI / 2); // +1 high at release side
        const ballPos = new Vector3(center.x + Math.cos(s.angle) * RADIUS, 1.0 + 0.55 * tilt * (0.4 + 0.6 * clamp(s.omega / 14, 0, 1)), center.z + Math.sin(s.angle) * RADIUS);
        this._ball.position.copyFrom(ballPos);
        const hands = a.worldPos("gripR").add(a.worldPos("gripL")).scale(0.5);
        this._handle.position.copyFrom(hands);
        this._orientWire(hands, ballPos);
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
        switch (s.phase) {
            case "wait": {
                // gentle pre-swings
                s.angle = LOW_ANGLE + Math.sin(s.t * 2.5) * 0.8;
                this._placeHammer(s);
                break;
            }
            case "spin":
            case "release": {
                const prev = s.angle;
                s.angle += s.omega * dt;
                // crossed the low point -> a new turn
                const dLow = wrap(s.angle - LOW_ANGLE);
                const inWindow = Math.abs(dLow) < WINDOW * (isP ? g.hype.window : 1);
                const ctl = isP ? g.controls(s.c) : null;
                const bot = !!ctl?.bot;
                if (s.phase === "spin") {
                    if (isP) {
                        const pressed = ctl!.pressed("action");
                        if (pressed && !s.pressedThisTurn) {
                            s.pressedThisTurn = true;
                            if (Math.abs(dLow) < PERFECT * g.hype.window) {
                                s.omega += 3.2;
                                g.hud.popup("PERFECT!", 50, 30, TONE.great);
                                g.audio.perfect();
                                g.impact("light", { stop: false });
                                s.perfects++;
                                if (this.isP1(s.c)) this.stats.perfectTurns = Math.max(this.stats.perfectTurns ?? 0, s.perfects);
                                this.credit(s.c, 0.35);
                            } else if (inWindow) {
                                s.omega += 2.4;
                                g.hud.popup("GOOD", 50, 30, TONE.good);
                                g.audio.blip(1.4);
                            } else {
                                s.omega = Math.max(4, s.omega - 0.6);
                                g.hud.popup("OFF BEAT", 50, 30, TONE.warn);
                                g.audio.bad();
                            }
                        }
                    }
                }
                if (wrap(prev - LOW_ANGLE) < WINDOW && dLow >= WINDOW) {
                    // window passed: count the turn
                    if (s.phase === "spin") {
                        // AI timing is resolved per turn so it doesn't depend on frame rate
                        if (!isP) s.omega += Math.random() < s.accuracy ? 2.5 + 0.5 * s.accuracy : 1.2;
                        else if (bot) s.omega += 3.2;
                        else if (!s.pressedThisTurn) s.omega += 0.6;
                        s.turns++;
                        s.pressedThisTurn = false;
                        g.audio.swish(clamp(s.omega / 16, 0, 1));
                        if (s.turns >= TURNS) {
                            s.phase = "release";
                            if (isP) {
                                g.hud.stamp("Release!", { tone: TONE.great, size: "md", ms: 900 });
                                this.promptFor(s.c, ["SPACE"], "Top: let go  ·  Bottom: one more turn (greedy)");
                                g.hud.touch(["a"], "RELEASE");
                            }
                        }
                    } else {
                        s.releaseLoops++;
                        g.audio.swish(1);
                        if (isP && s.extra > 0) g.cam.shake(0.03 * s.extra, 0.2);
                    }
                }
                // the build thumps on every pass through the bottom once greed is in play: each pass
                // is predicted from the spin and scheduled on the audio clock, so it lands on the ball
                if (isP && s.phase === "release" && s.extra > 0 && s.releaseLoops > s.greedLoop) {
                    const lap = Math.floor((s.angle - LOW_ANGLE) / (Math.PI * 2)) + 1;
                    const ahead = (LOW_ANGLE + lap * Math.PI * 2 - s.angle) / Math.max(1, s.omega);
                    const lv = s.extra;
                    g.beat(`boom:${s.c.id}:${lap}`, ahead, (at) => g.audio.boom(lv, at));
                }
                s.omega = Math.min(s.omega, 17.5 + GREED_BOOST * s.extra);
                this._placeHammer(s);
                if (isP) this._updateCone(s);
                // HUD ring: dot = hammer angle, zone = timing window
                if (isP) {
                    const prog = (((s.angle - LOW_ANGLE) / (Math.PI * 2)) % 1 + 1) % 1;
                    if (s.phase === "spin") g.hud.ring(prog, 1 - WINDOW / (Math.PI * 2), 1 + WINDOW / (Math.PI * 2), `${s.turns}/${TURNS}`);
                    else {
                        const relProg = (RELEASE_ANGLE - LOW_ANGLE) / (Math.PI * 2);
                        const r0 = ((relProg - SECTOR_HALF / (Math.PI * 2)) % 1 + 1) % 1;
                        g.hud.ring(prog, r0, r0 + (2 * SECTOR_HALF) / (Math.PI * 2), "GO!", true);
                    }
                }
                if (s.phase === "release") {
                    const dRel = wrap(s.angle - RELEASE_ANGLE);
                    const aim = isP ? 0 : s.releaseErr;
                    // did the hammer sweep through the chosen release angle this frame?
                    const before = wrap(prev - RELEASE_ANGLE - aim);
                    const after = wrap(s.angle - RELEASE_ANGLE - aim);
                    const crossed = before < 0 && after >= 0 && after - before < Math.PI;
                    const greedWin = GREED_WINDOW * Math.pow(0.78, s.extra) * g.hype.window;
                    // the test bot takes its greedy turn as the hammer sweeps through the bottom (a fast
                    // spin can step clean over a fixed window between two frames)
                    const lowSwept = wrap(prev - LOW_ANGLE) < 0 && dLow >= 0 && dLow - wrap(prev - LOW_ANGLE) < Math.PI;
                    if (isP && bot && s.extra < BOT_GREED && s.greedLoop !== s.releaseLoops && (Math.abs(dLow) < 0.1 || lowSwept)) this._greed(s, dLow);
                    if (isP && !bot && ctl!.pressed("action")) {
                        if (s.extra < GREED_MAX && s.greedLoop !== s.releaseLoops && Math.abs(dLow) < greedWin) this._greed(s, dLow);
                        else this._release(s, dRel);
                    } else if ((!isP || bot) && crossed && !(isP && s.extra < BOT_GREED)) {
                        s.angle = RELEASE_ANGLE + aim;
                        this._placeHammer(s);
                        this._release(s, aim);
                    } else if (s.releaseLoops >= 3 + s.extra) this._release(s, Math.PI);
                }
                break;
            }
            case "flight": {
                const steps = Math.max(2, Math.ceil((dt * TIME_SQUEEZE) / 0.01));
                const h = (dt * TIME_SQUEEZE) / steps;
                for (let i = 0; i < steps; i++) {
                    s.vel.y -= 9.81 * h;
                    s.pos.addInPlace(s.vel.scale(h));
                }
                this._ball.position.copyFrom(s.pos);
                this._handle.position.copyFrom(s.pos.add(s.vel.normalizeToNew().scale(-1.2)));
                this._orientWire(this._handle.position, s.pos);
                if (!this._slow && s.pos.y < 5 && s.vel.y < 0) {
                    this._slow = true;
                    g.slowMo(0.35, 0.55);
                }
                if (!s.foul) this.trackLines(Math.hypot(s.pos.x - HM.x, s.pos.z - HM.z), s.pos);
                if (s.pos.y <= 0.12) this._land(s);
                break;
            }
            case "landed": {
                if (s.t > 2.6) s.phase = "done";
                break;
            }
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
        g.hud.popup(tight ? "ONE MORE!" : "GREEDY!", 50, 26, TONE.great);
        g.audio.perfect();
        g.audio.build(s.extra, s.omega / (Math.PI * 2));
        g.audio.boom(s.extra);
        g.audio.bandHush(4);
        g.cam.kickFov(0.06 + 0.03 * s.extra);
        g.cam.shake(0.05 + 0.03 * s.extra, 0.3);
        g.impact("light", { stop: false });
        g.stadium.crowd.cheer(0.5 + 0.2 * s.extra, 0.3);
        this.credit(s.c, tight ? 0.6 : 0.4);
        if (this.isP1(s.c)) this.stats.greedTurns = Math.max(this.stats.greedTurns ?? 0, s.extra);
        g.replay.mark(s.extra > 1 ? "GREEDY AGAIN" : "ONE MORE TURN", { cam: "lead", slow: 0.45, hold: 0.8, core: 0.4 });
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
        s.foul = Math.abs(dev) > SECTOR_HALF;
        if (s.c.isPlayer) {
            const deg = Math.round(((Math.abs(dev) - SECTOR_HALF) * 180) / Math.PI);
            this.verdict = s.foul ? `released ${Math.max(1, deg)}° wide of the sector` : `released ${Math.round((Math.abs(dev) * 180) / Math.PI)}° off the centre line`;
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
        if (s.c.isPlayer) {
            const q = Math.abs(dev);
            // the deciding frame: where the release pointed, in degrees off the sector's centre line
            const deg = Math.round((q * 180) / Math.PI);
            this.decider(s.c, q < 0.06 ? `PERFECT RELEASE · ${deg}°` : q < SECTOR_HALF ? `IN · ${deg}° off centre` : `WIDE · ${deg}° off centre`, q < SECTOR_HALF ? "Released with the ball pointing down the sector" : `Out of the sector: let go ${dev > 0 ? "earlier" : "later"} in the turn`, q < 0.06 ? TONE.great : q < SECTOR_HALF ? TONE.good : TONE.bad);
            g.impact(q < 0.06 ? "medium" : "light");
            g.replay.mark(q < 0.06 ? "PERFECT RELEASE" : q < SECTOR_HALF ? "RELEASE" : "WIDE!", { cam: "lead", slow: 0.25 });
            g.replay.mark("", { cam: "prop", slow: 0.55, at: 0.35 });
            if (q >= SECTOR_HALF) this.credit(s.c, -0.6, "fouls");
            else if (q < 0.06) this.credit(s.c, 1, "perfectReleases");
        }
        if (s.foul) {
            // into the cage netting
            s.vel.scaleInPlace(0.35);
            g.audio.clank();
            g.hud.stamp("Foul", { tone: TONE.bad, sub: s.c.isPlayer && this.verdict ? this.verdict : "Out of the sector", ms: 1800 });
        }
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
        g.impact(s.foul ? "light" : s.mark >= 78 ? "heavy" : "medium", { stop: false });
        if (!s.foul) s.mark = Math.hypot(s.pos.x - HM.x, s.pos.z - HM.z);
        if (s.foul || !isFinite(s.mark)) {
            g.audio.aww();
            s.a.setExpression("sad", 2.5);
            s.a.play("sadHands", { fade: 0.4 });
            s.mark = NaN;
            return;
        }
        const great = s.mark >= 78;
        this.showMark(s.c, s.mark);
        g.audio.cheer(great ? 1.1 : 0.6, 2.5);
        g.stadium.crowd.cheer(great ? 1 : 0.6, 0.3);
        if (great) g.audio.applause(3, 1);
        s.a.setExpression(great ? "joy" : "happy", 2.6);
        s.a.play(great ? "roar" : "watch", { fade: 0.3 });
        const pin = CreateCylinder("hpin", { diameter: 0.05, height: 0.8, tessellation: 5 }, g.scene);
        pin.position.set(s.pos.x, 0.4, s.pos.z);
        pin.material = toonMaterial(g.scene, s.c.isPlayer ? "pinPlayer" : "pinAI", { color: hex(s.c.isPlayer ? TONE.great : TONE.bad) });
        this._props.push(pin);
    }
}

export type { TransformNode };
