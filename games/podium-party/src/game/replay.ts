import { InstancedMesh, Matrix, Quaternion, TransformNode, Vector3, Viewport } from "../engine/babylon";
import type { Athlete } from "../characters/athlete";
import type { CameraState } from "../core/camera";
import { ReplayOverlay, type Chalk } from "../ui/replay";
import type { Game } from "./game";
import type { MoodName } from "../world/mood";
import type { StageId } from "./types";
import { t } from "../text/t";

/**
 * The broadcast replay. While an attempt is live the recorder keeps a rolling take of every
 * athlete's pose (and any props you register: the spear, the hammer, the hurdles) in simulation
 * time. When the event asks for it, the take is played back as a TV director would cut it:
 * a side-on telephoto, a low close-up as the key moment lands, a head-on cut, all slowed down
 * around the moments the event flagged with `mark()` - and a telestrator circles the athlete and
 * writes the call on screen.
 *
 * Playback only moves the recorded nodes; the event's own script is simply parked until the
 * replay hands control back, so a replay can never change a result.
 */

export type ReplayCam = "tele" | "close" | "lead" | "prop";

export interface ReplayMark {
    /** Seconds into the take. */
    t: number;
    /** Telestrator caption; empty for a pure slow-motion beat. */
    label: string;
    cam: ReplayCam;
    /** Playback rate around the moment (1 = real time). */
    slow: number;
    /** How long the shot stays on after the moment, seconds. */
    hold: number;
    /** How long the slow-motion lasts after the moment, seconds. */
    core: number;
    /** Belongs with the moment before it (see ReplayRequest.only). */
    more?: boolean;
    /** Fired when the playhead reaches the moment (particles and sounds are not recorded, so the replay re-creates them). */
    fx?: () => void;
}

export interface ReplayRequest {
    focus: Athlete;
    /** Headline in the caption plate. */
    title: string;
    /** The commentator's line under it. */
    sub?: string;
    /** Direction from the athlete to the cameras (default +Z, the grandstand side). */
    side?: Vector3;
    /** Direction of travel (default +X). */
    dir?: Vector3;
    /** The establishing shot between flagged moments: side-on telephoto (default) or head-on. */
    base?: ReplayCam;
    /** Distance of the telephoto, metres (default 11). */
    dist?: number;
    /** Replay only the last N seconds of the take. */
    last?: number;
    /** Or an explicit window in take time. */
    from?: number;
    to?: number;
    /** Frame the athlete at their own height (tall dives) instead of near the ground. */
    air?: boolean;
    /** Lifts every shot by this many metres (the swimmers sit below the deck; the cameras don't). */
    raise?: number;
    /** Where the telestrator circle sits on the body, as a fraction of its height from the feet (default 0.5; a swimmer lies low). */
    chalkMid?: number;
    /** Scales the telestrator circle (a swimmer is long and low, not tall). */
    chalkScale?: number;
    /** How much quicker than life the stretches between flagged moments go (default 1), when there is a lot of holding still. */
    brisk?: number;
    /** Seconds to trim off the end of the take (the athlete standing around after the result). */
    tail?: number;
    /** Offer this replay to the end-of-Games highlight reel, with how replayable the moment was. */
    reel?: { event: StageId; score: number };
    /** The one moment this is about (its label): nothing else is flagged but what follows from it, and the take starts just ahead of it. */
    only?: string;
    /** The event's own shots, asked every frame after the pose is set (null: the standard one for this mode). */
    frame?: (mode: ReplayCam) => { position: Vector3; target: Vector3; fov: number } | null;
    /** The corner bug's text (default "Replay"). */
    bug?: string;
}

/** A replay kept for the highlight reel: a trimmed copy of the take and how to direct it. */
export interface Clip {
    time: MoodName;
    rain: boolean;
    event: StageId;
    score: number;
    take: Take;
    req: ReplayRequest;
    /** Stand-ins for the event's props (the event disposes the originals). */
    clones: TransformNode[];
    /** The originals, while they last. */
    props: readonly TransformNode[];
}

const FLOATS = 11;
const MAX_FRAMES = 1500;
const NONE: readonly TransformNode[] = [];
/** A frame of the recording for at least every so many seconds. */
const GRAIN = 1 / 61;

const smooth = (x: number): number => {
    const k = Math.max(0, Math.min(1, x));
    return k * k * (3 - 2 * k);
};

export interface Take {
    nodes: TransformNode[];
    hasQ: boolean[];
    athletes: { athlete: Athlete; from: number; count: number; restoreKit: () => void }[];
    propFrom: number;
    /** the nodes from `propFrom` on */
    loose: readonly TransformNode[];
    frames: Float32Array[];
    times: number[];
    marks: ReplayMark[];
    t: number;
    /** A copy kept for the highlight reel (never recorded into). */
    isClip?: boolean;
}

export class Replay {
    public recording = false;
    public playing = false;

    private _take: Take | null = null;
    private _req: ReplayRequest | null = null;
    private _overlay: ReplayOverlay | null = null;
    /** What is printed over the replay that is playing. */
    public get graphics(): ReplayOverlay | null {
        return this._overlay;
    }
    private _camState: CameraState | null = null;
    private _done: (() => void) | null = null;
    private _tp = 0;
    private _from = 0;
    private _to = 0;
    private _idx = 0;
    private _age = 0;
    private _ending = -1;
    private _mode: ReplayCam | "" = "";
    private _rate = 1;
    /** How fast the picture is running now (1 = real time). */
    public get rate(): number {
        return this._rate;
    }
    private _marks: ReplayMark[] = [];
    private readonly _qa = new Quaternion();
    private readonly _qb = new Quaternion();
    private readonly _side = new Vector3(0, 0, 1);
    private readonly _dir = new Vector3(1, 0, 0);
    private readonly _tmpC = new Vector3();
    private readonly _f = new Vector3();
    /** How fast the subject is moving, 0..1 of a run: a runner is led, somebody going nowhere is centred. */
    private _pace = 0;
    private readonly _tmpA = new Vector3();
    private readonly _tmpB = new Vector3();

    constructor(private readonly _game: Game) {}

    /** Seconds into the current take (what `mark` stamps). */
    public get time(): number {
        return this._take?.t ?? 0;
    }

    public get hasTake(): boolean {
        return !!this._take && this._take.frames.length > 12;
    }

    /** True while this athlete's pose is being driven by the replay rather than the simulation. */
    public owns(a: Athlete): boolean {
        return this.playing && !!this._take?.athletes.some((e) => e.athlete === a);
    }

    // ------------------------------------------------------------------ recording
    /** Starts a fresh take of these athletes (and props). Anything earlier is forgotten. */
    public begin(athletes: Athlete[], props: TransformNode[] = []): void {
        if (this.playing) return;
        if (!this._game.save.data.settings.replays) {
            this.cancel();
            return;
        }
        const nodes: TransformNode[] = [];
        const slices: Take["athletes"] = [];
        for (const a of athletes) {
            const list = a.replayNodes();
            slices.push({ athlete: a, from: nodes.length, count: list.length, restoreKit: a.captureKit() });
            nodes.push(...list);
        }
        const propFrom = nodes.length;
        nodes.push(...props);
        this._take = { nodes, hasQ: nodes.map((n) => !!n.rotationQuaternion), athletes: slices, propFrom, loose: props, frames: [], times: [], marks: [], t: 0 };
        this.recording = true;
    }

    /** The props in the live take, besides the athletes. */
    public get props(): readonly TransformNode[] {
        return this.recording && this._take ? this._take.loose : NONE;
    }

    /** Stops recording (the take stays available for a replay). */
    public stop(): void {
        this.recording = false;
    }

    /** Flags a moment in the live take: the replay slows down here, cuts in and (with a label) draws on it. */
    public mark(label = "", opts: { cam?: ReplayCam; slow?: number; at?: number; hold?: number; core?: number; more?: boolean; fx?: () => void } = {}): void {
        if (!this.recording || !this._take) return;
        const cam = opts.cam ?? "close";
        // a shot that follows a flying prop needs to stay on it for the whole flight
        this._take.marks.push({ t: this._take.t + (opts.at ?? 0), label, cam, slow: opts.slow ?? 0.28, hold: opts.hold ?? (cam === "prop" ? 2.6 : 1.0), core: opts.core ?? (cam === "prop" ? 1.3 : 0.55), more: opts.more, fx: opts.fx });
    }

    /** Called by the game after every simulation step with the step's duration. */
    public capture(dt: number): void {
        const take = this._take;
        if (!this.recording || !take || dt <= 0) return;
        take.t += dt;
        // (played back in between, so it need not keep every tick)
        const last = take.times.length ? take.times[take.times.length - 1] : -1;
        if (take.t - last < GRAIN) return;
        take.frames.push(this._look(take.nodes));
        take.times.push(take.t);
        if (take.frames.length > MAX_FRAMES) {
            take.frames.shift();
            take.times.shift();
        }
    }

    /** Where everything is. */
    private _look(nodes: readonly TransformNode[]): Float32Array {
        const n = nodes.length;
        const f = new Float32Array(n * FLOATS);
        for (let i = 0; i < n; i++) {
            const node = nodes[i];
            const o = i * FLOATS;
            const p = node.position;
            const s = node.scaling;
            f[o] = p.x;
            f[o + 1] = p.y;
            f[o + 2] = p.z;
            const q = node.rotationQuaternion;
            if (q) {
                f[o + 3] = q.x;
                f[o + 4] = q.y;
                f[o + 5] = q.z;
                f[o + 6] = q.w;
            } else {
                f[o + 3] = node.rotation.x;
                f[o + 4] = node.rotation.y;
                f[o + 5] = node.rotation.z;
            }
            f[o + 7] = s.x;
            f[o + 8] = s.y;
            f[o + 9] = s.z;
            f[o + 10] = node.isEnabled(false) ? 1 : 0;
        }
        return f;
    }

    // ------------------------------------------------------------------ playback
    /** Plays the take back as a broadcast replay. Resolves when it ends or the player skips it. */
    public play(req: ReplayRequest): Promise<void> {
        const g = this._game;
        const take = this._take;
        this.recording = false;
        if (this.playing || !take || take.frames.length < 12 || !g.save.data.settings.replays) return Promise.resolve();

        const end = take.times[take.times.length - 1];
        const start = take.times[0];
        const about = req.only ? take.marks.filter((m) => m.label === req.only).pop() : undefined;
        let from = req.from ?? (about ? about.t - 2.1 : undefined) ?? (req.last !== undefined ? end - req.last : start);
        let to = req.to ?? end - (req.tail ?? 0);
        from = Math.max(start, Math.min(from, end - 0.5));
        to = Math.max(from + 0.5, Math.min(to, end));
        if (req.reel && !take.isClip && g.reel.wants(req.reel.event, req.reel.score)) g.reel.add(this._clip(take, req, from, to));
        this._req = req;
        this._from = from;
        this._to = to;
        this._tp = from;
        this._idx = 0;
        this._age = 0;
        this._ending = -1;
        this._mode = "";
        this._rate = 1;
        this._marks = take.marks.filter((m) => (about ? m === about || (m.more && m.t >= about.t) : m.t >= from - 0.4) && m.t <= to + 0.2);
        this._side.copyFrom(req.side ?? new Vector3(0, 0, 1)).normalize();
        this._dir.copyFrom(req.dir ?? new Vector3(1, 0, 0)).normalize();

        g.setTimeScale(1);
        g.fastForward = 1;
        g.hud.hidePrompt();
        g.hud.touch(null);
        g.hud.el.classList.add("replaying");
        this._camState = g.cam.save();
        g.cam.stiffness = 9;
        g.cam.targetStiffness = 12;
        const faces: Athlete[] = take.athletes.map((e) => e.athlete);
        for (const a of faces) a.setExpression(a === req.focus ? "determined" : "neutral");

        const overlay = new ReplayOverlay(() => this._skip());
        this._overlay = overlay;
        overlay.setCaption(req.title, req.sub ?? "");
        if (req.bug) overlay.setBug(req.bug);
        overlay.setMarks(this._marks.map((m) => (m.t - from) / (to - from)));
        g.hud.custom("replay", overlay.el);
        g.audio.bandHit();
        g.audio.whoosh(0.7, 0.4);
        g.audio.blip(0.7);
        this.playing = true;
        this._apply();
        return new Promise<void>((resolve) => {
            this._done = resolve;
        });
    }

    /** A trimmed, thinned copy of the take for the highlight reel (props are cloned: the event disposes them). */
    private _clip(take: Take, req: ReplayRequest, from: number, to: number): Clip {
        const pad = 0.25;
        const keep: number[] = [];
        for (let i = 0; i < take.times.length; i++) if (take.times[i] >= from - pad && take.times[i] <= to + pad) keep.push(i);
        // a long window is thinned to every other frame: playback interpolates anyway
        const step = keep.length > 260 ? 2 : 1;
        const picked = keep.filter((_, k) => k % step === 0 || k === keep.length - 1);
        const clones: TransformNode[] = [];
        const nodes = take.nodes.map((n, i) => {
            if (i < take.propFrom) return n;
            let c: TransformNode | null = null;
            // (something they were wearing stays on them)
            if (!(n instanceof InstancedMesh)) c = n.clone(`${n.name}-hl`, n.parent instanceof TransformNode && take.nodes.includes(n.parent) ? n.parent : null);
            const stand = c ?? new TransformNode(`${n.name}-hl`, this._game.scene);
            stand.setEnabled(false);
            clones.push(stand);
            return stand;
        });
        const clip: Take = {
            ...take,
            nodes,
            frames: picked.map((i) => take.frames[i]),
            times: picked.map((i) => take.times[i]),
            marks: take.marks.filter((m) => m.t >= from - 0.5 && m.t <= to + 0.3),
            isClip: true,
        };
        return { time: this._game.mood.current, rain: this._game.wet, event: req.reel!.event, score: req.reel!.score, take: clip, req: { ...req, from, to, reel: undefined }, clones, props: take.loose };
    }

    /** Plays a kept clip as part of the highlight reel. */
    public playClip(clip: Clip, bug: string, sub?: string): Promise<void> {
        if (this.playing) return Promise.resolve();
        this._take = clip.take;
        return this.play({ ...clip.req, bug, sub: sub ?? clip.req.sub });
    }

    /**
     * Plays a kept clip where it happened, with the event still standing round it, and leaves
     * everything as it was. (The reel, which has the venue to itself, uses `playClip`.)
     */
    public async again(clip: Clip): Promise<void> {
        const { take, clones, props } = clip;
        if (this.playing) return;
        const before = this._look(take.nodes);
        const kits = take.athletes.map((e) => [e.athlete, e.athlete.captureKit(), e.athlete.root.isEnabled(false)] as const);
        const shown = props.filter((p) => !p.isDisposed() && p.isEnabled(false));
        for (const p of shown) p.setEnabled(false);
        for (const e of take.athletes) {
            e.restoreKit();
            e.athlete.setVisible(true);
        }
        await this.playClip(clip, t("Replay"));
        this._pose(take, before, before, 0);
        for (const c of clones) c.setEnabled(false);
        for (const p of shown) p.setEnabled(true);
        for (const [a, kit, on] of kits) {
            kit();
            a.setVisible(on);
        }
    }

    /** Ends the current replay at once (the highlight reel's own skip). */
    public endNow(): void {
        if (this.playing && this._ending < 0) this._beginEnding();
    }

    private _skip(): void {
        if (this.playing && this._ending < 0 && this._age > 0.5 && !this._game.film.rolling) this._beginEnding();
    }

    private _beginEnding(): void {
        this._ending = 0;
        this._overlay?.wipeOut();
    }

    /** Per-frame playback (real time). Called by the game in place of the event's update. */
    public update(realDt: number): void {
        const take = this._take;
        if (!this.playing || !take) return;
        const g = this._game;
        this._age += realDt;
        if (this._ending >= 0) {
            this._ending += realDt;
            if (this._ending > 0.4) this._finish(true);
            return;
        }
        // (nobody means to cut a film short by drumming their fingers: Esc stops it)
        if (this._age > 0.5 && g.input.anyAction && !g.film.rolling) {
            this._beginEnding();
            return;
        }
        this._rate = this._rateAt(this._tp);
        const before = this._tp;
        this._tp += realDt * this._rate;
        for (const m of this._marks) if (m.fx && before < m.t && this._tp >= m.t) m.fx();
        if (this._tp >= this._to) {
            this._tp = this._to;
            this._beginEnding();
        }
        this._apply();
        for (const e of take.athletes) e.athlete.tickFace(realDt);
    }

    /** Playback speed: real time between the key moments, a crawl across them. */
    private _rateAt(tp: number): number {
        const plain = this._req?.brisk ?? 1;
        let rate = plain;
        for (const m of this._marks) {
            const before = tp < m.t - 0.2 ? m.t - 0.2 - tp : 0;
            const after = tp > m.t + m.core ? tp - (m.t + m.core) : 0;
            const ramp = smooth(Math.max(before, after) / 0.45);
            rate = Math.min(rate, m.slow + (plain - m.slow) * ramp);
        }
        return rate;
    }

    private _modeAt(tp: number): ReplayCam {
        // the nearest flagged moment owns the shot
        let best: ReplayMark | null = null;
        for (const m of this._marks) {
            if (tp < m.t - 0.7 || tp > m.t + m.hold) continue;
            if (!best || Math.abs(tp - m.t) < Math.abs(tp - best.t)) best = m;
        }
        return best ? best.cam : (this._req?.base ?? "tele");
    }

    /** Poses every recorded node at the playhead (interpolated between the two nearest frames). */
    private _apply(): void {
        const take = this._take!;
        const times = take.times;
        while (this._idx < times.length - 2 && times[this._idx + 1] <= this._tp) this._idx++;
        const i0 = this._idx;
        const i1 = Math.min(i0 + 1, times.length - 1);
        const span = times[i1] - times[i0];
        const k = span > 1e-6 ? Math.max(0, Math.min(1, (this._tp - times[i0]) / span)) : 1;
        this._pose(take, take.frames[i0], take.frames[i1], k);
        const focus = this._req!.focus;
        this._f.copyFrom(focus.root.position);
        const root = take.nodes.indexOf(focus.root) * FLOATS;
        if (root >= 0 && span > 1e-6) {
            const [a, b] = [take.frames[i0], take.frames[i1]];
            const pace = Math.min(1, Math.hypot(b[root] - a[root], b[root + 2] - a[root + 2]) / span / 6);
            this._pace += (pace - this._pace) * (this._mode === "" ? 1 : 0.05);
        }
        this._directCamera();
    }

    private _pose(take: Take, a: Float32Array, b: Float32Array, k: number): void {
        const n = take.nodes.length;
        for (let i = 0; i < n; i++) {
            const node = take.nodes[i];
            const o = i * FLOATS;
            node.position.set(a[o] + (b[o] - a[o]) * k, a[o + 1] + (b[o + 1] - a[o + 1]) * k, a[o + 2] + (b[o + 2] - a[o + 2]) * k);
            node.scaling.set(a[o + 7] + (b[o + 7] - a[o + 7]) * k, a[o + 8] + (b[o + 8] - a[o + 8]) * k, a[o + 9] + (b[o + 9] - a[o + 9]) * k);
            if (take.hasQ[i]) {
                Quaternion.FromArrayToRef(a, o + 3, this._qa);
                Quaternion.FromArrayToRef(b, o + 3, this._qb);
                Quaternion.SlerpToRef(this._qa, this._qb, k, node.rotationQuaternion!);
            } else {
                node.rotation.set(a[o + 3] + (b[o + 3] - a[o + 3]) * k, a[o + 4] + (b[o + 4] - a[o + 4]) * k, a[o + 5] + (b[o + 5] - a[o + 5]) * k);
            }
            if (i >= take.propFrom) {
                const on = (k < 0.5 ? a[o + 10] : b[o + 10]) > 0.5;
                if (node.isEnabled(false) !== on) node.setEnabled(on);
            }
        }
        for (const e of take.athletes) e.athlete.syncBlob();
    }

    /** The director: a telephoto side-on for the run, cutting in close for each flagged moment. */
    private _directCamera(): void {
        const g = this._game;
        const take = this._take!;
        const req = this._req!;
        let mode = this._modeAt(this._tp);
        const prop = take.propFrom < take.nodes.length ? take.nodes[take.propFrom] : null;
        if (mode === "prop" && !prop) mode = "close";
        const f = this._f;
        const side = this._side;
        const dir = this._dir;
        const dist = req.dist ?? 11;
        // tall, airborne subjects (the diver) are framed at their own height; jumpers and throwers keep the ground-referenced shots
        const fy = req.air ? 0 : f.y;
        const lift = fy * 0.6;
        let pos: Vector3;
        let target: Vector3;
        let fov: number;
        switch (mode) {
            case "close":
                pos = f.add(side.scale(req.air ? 5.2 : 4.3)).addInPlace(dir.scale(req.air ? 0.8 : 3.3)).addInPlace(new Vector3(0, req.air ? 0.4 : 0.85 + lift, 0));
                target = f.add(new Vector3(0, req.air ? (f.y < 4 ? -0.45 : 0.2) : 1.1 + fy * 0.4, 0)).addInPlace(dir.scale(req.air ? 0 : 0.25));
                fov = 0.64;
                break;
            case "lead":
                pos = f.add(dir.scale(8.5)).addInPlace(side.scale(2.6)).addInPlace(new Vector3(0, 0.75, 0));
                target = f.add(new Vector3(0, 1.1 + fy * 0.4, 0));
                fov = 0.56;
                break;
            case "prop": {
                const p = prop!.position;
                pos = p.add(side.scale(dist * 0.55)).addInPlace(dir.scale(-2)).addInPlace(new Vector3(0, 1.2 + p.y * 0.2, 0));
                target = p.add(dir.scale(0.8));
                fov = 0.42;
                break;
            }
            default:
                if (req.air) {
                    // a falling body is framed dead centre, not led like a runner
                    pos = f.add(side.scale(dist)).addInPlace(new Vector3(0, 0.6, 0));
                    target = f.add(new Vector3(0, 0.25, 0));
                    fov = 0.5;
                    break;
                }
                pos = f.add(side.scale(dist)).addInPlace(dir.scale(0.8 + 2.4 * this._pace)).addInPlace(new Vector3(0, 1.7 + lift, 0));
                target = f.add(new Vector3(0, 1.0 + fy * 0.5, 0)).addInPlace(dir.scale(2.2 * this._pace));
                fov = 0.5;
        }
        const own = req.frame?.(mode);
        if (own) {
            pos = own.position;
            target = own.target;
            fov = own.fov;
        }
        if (req.raise) {
            pos.y += req.raise;
            target.y += req.raise * 0.4;
        }
        // a flying prop or a falling diver is tracked rigidly; everything else is smoothed
        const rigid = mode === "prop" || !!req.air || !!own;
        g.cam.stiffness = rigid ? 20 : 9;
        g.cam.targetStiffness = rigid ? 26 : 12;
        const cut = mode !== this._mode;
        if (cut && this._mode !== "") {
            g.audio.blip(1.4);
            g.cam.shot({ position: pos, target, fov }, true);
        } else g.cam.shot({ position: pos, target, fov }, cut);
        this._mode = mode;
    }

    /** After the camera has moved: lay the telestrator over the frame. */
    public late(): void {
        const overlay = this._overlay;
        if (!this.playing || !overlay || !this._take) return;
        const g = this._game;
        const span = this._to - this._from;
        overlay.setProgress((this._tp - this._from) / span);
        overlay.setRate(this._rate);
        const chalks: Chalk[] = [];
        const req = this._req!;
        const cut = this._age < 0.05;
        if (!cut) {
            const eng = g.renderer.engine;
            const w = eng.getRenderWidth();
            const hgt = eng.getRenderHeight();
            // the overlay's own pixels, whatever size the interface is printed at
            const hud = { width: g.hud.el.clientWidth, height: g.hud.el.clientHeight };
            const sx = hud.width / w;
            const sy = hud.height / hgt;
            const scene = g.scene;
            g.renderer.camera.getViewMatrix(true);
            scene.updateTransformMatrix(true);
            const vp = new Viewport(0, 0, w, hgt);
            const matrix = scene.getTransformMatrix();
            // the body's own up axis (a faceplant tips it over), from the root rather than the last
            // rendered world matrices, which lag a frame behind the pose we have just applied
            const root = req.focus.root;
            const up = this._tmpB.set(0, req.focus.dims.height, 0);
            up.rotateByQuaternionToRef(root.rotationQuaternion!, up);
            const feet = this._f;
            const head = feet.add(up);
            const mid = feet.add(up.scale(req.chalkMid ?? 0.5));
            const pm = Vector3.Project(mid, Matrix.IdentityReadOnly, matrix, vp);
            const ph = Vector3.Project(head, Matrix.IdentityReadOnly, matrix, vp);
            const pf = Vector3.Project(feet, Matrix.IdentityReadOnly, matrix, vp);
            const hpx = Math.hypot(pf.x - ph.x, pf.y - ph.y) * Math.max(sx, sy);
            // somebody in a heap is not standing up in their own circle: draw it round what there is of them
            const heap = req.only ? this._around(req.focus, matrix, vp, sx, sy, hpx) : null;
            // one tag at a time: the next moment rubs out the last
            const newest = this._marks.reduce((k, m, i) => (m.label && this._tp > m.t - 0.15 ? i : k), 0);
            for (let i = 0; i < this._marks.length; i++) {
                const m = this._marks[i];
                if (!m.label) continue;
                const p = (this._tp - (m.t - 0.15)) / 0.38;
                const out = i < newest ? 0 : (m.t + 1.9 - this._tp) / 0.3;
                if (p <= 0 || out <= 0) continue;
                chalks.push({ id: i, label: m.label, draw: Math.min(1, p), alpha: Math.min(1, out), cx: pm.x * sx, cy: pm.y * sy, ry: Math.max(46, hpx * 0.62 * (req.chalkScale ?? 1)), ...heap, w: hud.width, h: hud.height });
            }
        }
        overlay.setChalks(chalks);
    }

    /** The oval round a body in any position, in the overlay's pixels. */
    private _around(a: Athlete, matrix: Matrix, vp: Viewport, sx: number, sy: number, tall: number): { cx: number; cy: number; rx: number; ry: number } {
        const box = { l: Infinity, r: -Infinity, t: Infinity, b: -Infinity };
        for (const n of ["head", "hips", "footL", "footR"]) {
            const p = Vector3.Project(a.worldPos(n, this._tmpC), Matrix.IdentityReadOnly, matrix, vp);
            // (the head is a third of anybody here)
            const pad = tall * (n === "head" ? 0.24 : 0.12);
            box.l = Math.min(box.l, p.x * sx - pad);
            box.r = Math.max(box.r, p.x * sx + pad);
            box.t = Math.min(box.t, p.y * sy - pad * (n === "head" ? 1.5 : 1));
            box.b = Math.max(box.b, p.y * sy + pad);
        }
        return { cx: (box.l + box.r) / 2, cy: (box.t + box.b) / 2, rx: Math.max(40, (box.r - box.l) * 0.62), ry: Math.max(40, (box.b - box.t) * 0.6) };
    }

    private _finish(restore: boolean): void {
        const take = this._take;
        const g = this._game;
        if (restore && take) {
            // hand the world back exactly as the live attempt left it
            const last = take.frames[take.frames.length - 1];
            this._pose(take, last, last, 0);
            if (this._camState) g.cam.restore(this._camState);
        }
        g.hud.el.classList.remove("replaying");
        g.hud.custom("replay", null);
        this._overlay = null;
        this._camState = null;
        this.playing = false;
        this._take = null;
        const done = this._done;
        this._done = null;
        done?.();
    }

    /** The event was torn down mid-replay (quit, crash): drop everything without restoring. */
    public cancel(): void {
        this.recording = false;
        if (this.playing) this._finish(false);
        this._take = null;
    }
}
