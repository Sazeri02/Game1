import { Color3, DynamicTexture, Mesh, StandardMaterial, TransformNode, Vector3, VertexData, type Scene } from "../engine/babylon";
import { PALETTE } from "../engine/look";
import { FONT_DISPLAY } from "./paint";
import { loud, shown } from "../text/t";

/**
 * Virtual broadcast graphics drawn into the venue: the lines a TV director lays over the field so
 * viewers can see what an attempt has to beat (record, leader, your best), and the record-pace
 * line that sweeps down the track or the pool during a race.
 *
 * They are deliberately flat and unlit - overlay graphics, not objects - and skip the ink pass.
 */

const paper = Color3.FromHexString(PALETTE.paper);

export interface TargetSpec {
    /** Stable key (record / leader / best). */
    id: string;
    /** Small caps label, e.g. "GAME RECORD". */
    label: string;
    /** Second line, e.g. a name or the mark itself. */
    value: string;
    /** Distance this line marks (same units as the event's marks). */
    at: number;
    color: string;
}

interface LineVisual {
    spec: TargetSpec;
    root: TransformNode;
    mat: StandardMaterial;
    base: Color3;
    passed: boolean;
    pulse: number;
}

/** Ground polyline for a target distance, plus where the label board stands. */
export interface LineGeometry {
    points(d: number): Vector3[];
    label(d: number): { pos: Vector3; size: number };
    width: number;
}

function ribbon(scene: Scene, name: string, pts: Vector3[], width: number): Mesh {
    const positions: number[] = [];
    const indices: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    for (let i = 0; i < pts.length; i++) {
        const a = pts[Math.max(0, i - 1)];
        const b = pts[Math.min(pts.length - 1, i + 1)];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const len = Math.hypot(dx, dz) || 1;
        const nx = (-dz / len) * width * 0.5;
        const nz = (dx / len) * width * 0.5;
        const p = pts[i];
        positions.push(p.x + nx, p.y, p.z + nz, p.x - nx, p.y, p.z - nz);
        normals.push(0, 1, 0, 0, 1, 0);
        uvs.push(i / (pts.length - 1), 0, i / (pts.length - 1), 1);
        if (i > 0) {
            const k = i * 2;
            indices.push(k - 2, k - 1, k, k - 1, k + 1, k);
        }
    }
    const vd = new VertexData();
    vd.positions = positions;
    vd.indices = indices;
    vd.normals = normals;
    vd.uvs = uvs;
    const m = new Mesh(name, scene);
    vd.applyToMesh(m);
    m.metadata = { noInk: true };
    m.isPickable = false;
    return m;
}

function flatMaterial(scene: Scene, name: string, color: string, alpha = 0.92): StandardMaterial {
    const mat = new StandardMaterial(name, scene);
    mat.disableLighting = true;
    mat.emissiveColor = Color3.FromHexString(color);
    mat.diffuseColor = new Color3(0, 0, 0);
    mat.specularColor = new Color3(0, 0, 0);
    mat.alpha = alpha;
    mat.backFaceCulling = false;
    mat.zOffset = -2;
    return mat;
}

/** A cut-paper timing plate. A stopwatch marks pace, a pennant marks a distance. */
function labelTexture(scene: Scene, spec: TargetSpec): DynamicTexture {
    const W = 512;
    const H = 176;
    const tex = new DynamicTexture(`tag-${spec.id}`, { width: W, height: H }, scene, true);
    tex.hasAlpha = true;
    const c = tex.getContext() as unknown as CanvasRenderingContext2D;
    c.clearRect(0, 0, W, H);
    // the board's uvs run bottom-up once billboarded: paint flipped so it reads upright
    c.save();
    c.translate(0, H);
    c.scale(1, -1);
    const slant = 22;
    // offset plate (hard shadow in the line colour)
    const slab = (x: number, y: number, w: number, h: number, fill: string) => {
        c.fillStyle = fill;
        c.beginPath();
        c.moveTo(x + slant, y);
        c.lineTo(x + w, y);
        c.lineTo(x + w - slant, y + h);
        c.lineTo(x, y + h);
        c.closePath();
        c.fill();
    };
    slab(15, 16, W - 20, H - 22, spec.color);
    slab(3, 3, W - 22, H - 23, PALETTE.paper);
    slab(7, 7, W - 30, H - 31, PALETTE.ink);
    slab(11, 11, 106, H - 39, spec.color);
    c.strokeStyle = PALETTE.ink;
    c.fillStyle = PALETTE.ink;
    c.lineWidth = 7;
    c.lineJoin = "round";
    c.lineCap = "round";
    if (spec.at === 0) {
        c.beginPath();
        c.arc(63, 83, 28, 0, 2 * Math.PI);
        c.moveTo(54, 43);
        c.lineTo(72, 43);
        c.moveTo(63, 43);
        c.lineTo(63, 55);
        c.moveTo(63, 68);
        c.lineTo(63, 83);
        c.lineTo(76, 87);
        c.stroke();
    } else {
        c.beginPath();
        c.moveTo(47, 111);
        c.lineTo(57, 43);
        c.stroke();
        c.beginPath();
        c.moveTo(57, 45);
        c.lineTo(94, 65);
        c.lineTo(51, 84);
        c.fill();
    }
    // Keep long surnames inside the trim on the leading athlete's board.
    c.fillStyle = PALETTE.paper;
    c.font = `italic 800 44px ${FONT_DISPLAY}`;
    c.textBaseline = "alphabetic";
    c.fillText(loud(spec.label), 130, 59, 330);
    c.fillStyle = spec.color;
    c.font = `italic 900 79px ${FONT_DISPLAY}`;
    c.fillText(shown(spec.value), 118, 134, 256);
    for (let i = 0; i < 3; i++) slab(389 + i * 22, 78, 34, 56, spec.color);
    c.restore();
    tex.update();
    return tex;
}

/**
 * Field-event target lines (long jump, javelin, hammer). Set them before an attempt; feed the
 * attempt's live distance to `track()` and it reports each line the attempt passes.
 */
export class FieldLines {
    private readonly _lines: LineVisual[] = [];
    private _t = 0;

    constructor(
        private readonly _scene: Scene,
        private readonly _geo: LineGeometry
    ) {}

    public set(specs: TargetSpec[]): void {
        this.clear();
        // drop lines that sit on top of each other (keep the first: record > leader > best)
        const keep: TargetSpec[] = [];
        for (const s of specs) {
            if (!isFinite(s.at) || s.at <= 0) continue;
            if (keep.some((k) => Math.abs(k.at - s.at) < 0.012 * Math.max(1, s.at))) continue;
            keep.push(s);
        }
        keep.sort((a, b) => a.at - b.at);
        let last: Vector3 | null = null;
        let level = 0;
        keep.forEach((spec) => {
            const root = new TransformNode(`target-${spec.id}`, this._scene);
            const stripe = ribbon(this._scene, `target-${spec.id}-line`, this._geo.points(spec.at), this._geo.width);
            const mat = flatMaterial(this._scene, `target-${spec.id}-mat`, spec.color);
            stripe.material = mat;
            stripe.parent = root;
            const { pos, size } = this._geo.label(spec.at);
            const plane = ribbon(this._scene, `target-${spec.id}-tag`, [new Vector3(-size * 1.45, 0, 0), new Vector3(size * 1.45, 0, 0)], size);
            plane.rotation.x = -Math.PI / 2;
            plane.position.copyFrom(pos);
            // Three nearby marks can fit inside a single board's width at long jump.
            level = last && Vector3.Distance(last, pos) < size * 3 ? level + 1 : 0;
            plane.position.y += level * size * 1.05;
            last = pos;
            plane.billboardMode = Mesh.BILLBOARDMODE_Y;
            const labelMat = flatMaterial(this._scene, `target-${spec.id}-tagmat`, "#ffffff", 1);
            const tex = labelTexture(this._scene, spec);
            labelMat.emissiveTexture = tex;
            labelMat.opacityTexture = tex;
            // emissive colour adds to the texture: keep it black so only the canvas shows
            labelMat.emissiveColor = new Color3(0, 0, 0);
            labelMat.zOffset = 0;
            plane.material = labelMat;
            plane.parent = root;
            // flip the uv so the canvas reads left-to-right, upright
            plane.scaling.y = -1;
            this._lines.push({ spec, root, mat, base: mat.emissiveColor.clone(), passed: false, pulse: 0 });
        });
    }

    /** Live distance of the attempt; returns lines passed since the last call. */
    public track(d: number): TargetSpec[] {
        const out: TargetSpec[] = [];
        for (const l of this._lines) {
            if (!l.passed && d >= l.spec.at) {
                l.passed = true;
                l.pulse = 1;
                out.push(l.spec);
            }
        }
        return out;
    }

    public reset(): void {
        for (const l of this._lines) {
            l.passed = false;
            l.pulse = 0;
        }
    }

    public update(dt: number): void {
        this._t += dt;
        for (const l of this._lines) {
            l.pulse = Math.max(0, l.pulse - dt * 1.6);
            const k = l.pulse * (0.5 + 0.5 * Math.sin(this._t * 40));
            Color3.LerpToRef(l.base, paper, k, l.mat.emissiveColor);
        }
    }

    public setVisible(v: boolean): void {
        for (const l of this._lines) l.root.setEnabled(v);
    }

    public clear(): void {
        for (const l of this._lines) {
            l.root.getChildMeshes().forEach((m) => {
                const mat = m.material as StandardMaterial | null;
                mat?.emissiveTexture?.dispose();
                mat?.dispose();
                m.dispose();
            });
            l.root.dispose();
        }
        this._lines.length = 0;
    }

    public dispose(): void {
        this.clear();
    }
}

/** Distance covered at time t by a runner/swimmer who would finish `length` in `total` seconds. */
export function paceDistance(t: number, total: number, length: number, tau: number, react: number): number {
    const T = total - react;
    if (t <= react) return 0;
    const run = (x: number) => x - tau * (1 - Math.exp(-x / tau));
    const v = length / run(T);
    return Math.min(length * 1.05, v * run(t - react));
}

/**
 * A pace line: a coloured band across every lane that moves at record (or personal-best) pace,
 * with a small tag riding at the outside edge.
 */
export class PaceLine {
    public readonly root: TransformNode;
    private readonly _band: Mesh;
    private readonly _tag: Mesh;
    private readonly _mat: StandardMaterial;

    constructor(
        scene: Scene,
        public readonly spec: TargetSpec,
        /** z from the inside edge to the outside edge of the lanes */
        z0: number,
        z1: number,
        y: number,
        tagScale = 1,
        tagFar = false
    ) {
        this.root = new TransformNode(`pace-${spec.id}`, scene);
        this._band = ribbon(scene, `pace-${spec.id}-band`, [new Vector3(0, y, z0), new Vector3(0, y, z1)], 0.32);
        this._mat = flatMaterial(scene, `pace-${spec.id}-mat`, spec.color, 0.85);
        this._band.material = this._mat;
        this._band.parent = this.root;
        const size = 0.9 * tagScale;
        this._tag = ribbon(scene, `pace-${spec.id}-tag`, [new Vector3(-size * 1.45, 0, 0), new Vector3(size * 1.45, 0, 0)], size);
        this._tag.rotation.x = -Math.PI / 2;
        this._tag.scaling.y = -1;
        // At the gun both lines share a coordinate. Stack the personal best above the record.
        this._tag.position.set(0, y + size * (spec.id === "best" ? 1.78 : 0.75), tagFar ? z0 - 0.6 : z1 + 0.6);
        this._tag.billboardMode = Mesh.BILLBOARDMODE_Y;
        const tm = flatMaterial(scene, `pace-${spec.id}-tagmat`, "#ffffff", 1);
        const tex = labelTexture(scene, spec);
        tm.emissiveTexture = tex;
        tm.opacityTexture = tex;
        tm.emissiveColor = new Color3(0, 0, 0);
        tm.zOffset = 0;
        this._tag.material = tm;
        this._tag.parent = this.root;
    }

    public set x(v: number) {
        this.root.position.x = v;
    }

    public setVisible(v: boolean): void {
        this.root.setEnabled(v);
    }

    public dispose(): void {
        for (const m of this.root.getChildMeshes()) {
            const mat = m.material as StandardMaterial | null;
            mat?.emissiveTexture?.dispose();
            mat?.dispose();
            m.dispose();
        }
        this.root.dispose();
    }
}

/** The pace lines of one race (record pace, your best pace), driven by the race clock. */
export class RacePace {
    private readonly _lines: { line: PaceLine; total: number }[] = [];

    constructor(
        scene: Scene,
        targets: { spec: TargetSpec; total: number }[],
        /** `tagFar`: the plate stands on the infield, where four players' panels do not cover it. */
        lanes: { z0: number; z1: number; y: number; tagScale?: number; tagFar?: boolean },
        private readonly _course: { startX: number; length: number; tau: number; react: number; fold?: number }
    ) {
        for (const t of targets) {
            if (!isFinite(t.total) || t.total <= 0) continue;
            const line = new PaceLine(scene, t.spec, lanes.z0, lanes.z1, lanes.y, lanes.tagScale ?? 1, lanes.tagFar);
            line.setVisible(false);
            this._lines.push({ line, total: t.total });
        }
    }

    /** raceT < 0 hides the lines (before the gun). */
    public update(raceT: number): void {
        const c = this._course;
        for (const { line, total } of this._lines) {
            const on = raceT >= 0 && raceT < total + 1.2;
            line.setVisible(on);
            if (!on) continue;
            const d = paceDistance(raceT, total, c.length, c.tau, c.react);
            // a short-course race folds back at the turn
            line.x = c.startX + (c.fold !== undefined && d > c.fold ? 2 * c.fold - d : d);
        }
    }

    public dispose(): void {
        for (const { line } of this._lines) line.dispose();
        this._lines.length = 0;
    }
}
