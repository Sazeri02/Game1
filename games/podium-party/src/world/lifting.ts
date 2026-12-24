import { Mesh, Quaternion, Vector3, type Scene } from "../engine/babylon";
import { PALETTE } from "../engine/look";
import { toonMaterial } from "../engine/toon";
import { GeoBuilder, hex, mixColor } from "./geo";

/** The platform: half its width and depth, and how high the boards are off the grass (m). */
export const STAGE = { w: 2.75, d: 2.05, y: 0.26 } as const;
/** The box of lamps on it. */
const LAMPS = { x: 2.12, y: 1.42, z: -1.75 } as const;
/** Half the bar, where the hands go on it, and where the plates begin (m from the middle). */
export const BELL = { half: 1.2, grip: 0.44, from: 0.7, thick: 0.021 } as const;

type Rgb = ReturnType<typeof hex>;
/** What there is to put on the bar: the colours are the ones every gym in the world uses. */
const PLATES = [
    { kg: 25, r: 0.3, w: 0.085, tint: PALETTE.vermilion, many: 4 },
    { kg: 20, r: 0.3, w: 0.075, tint: PALETTE.cobalt, many: 1 },
    { kg: 15, r: 0.3, w: 0.064, tint: PALETTE.butter, many: 1 },
    { kg: 10, r: 0.3, w: 0.052, tint: "#3aa06a", many: 1 },
    { kg: 5, r: 0.2, w: 0.045, tint: PALETTE.paper, many: 1 },
    { kg: 2.5, r: 0.16, w: 0.036, tint: PALETTE.coral, many: 1 },
] as const;
const COLLAR = 0.04;

/** A disc on its edge, facing along x: rim, face and the hub let into it. */
function disc(g: GeoBuilder, x0: number, x1: number, r: number, c: Rgb, hub: Rgb, mark: Rgb, seg = 26): void {
    const ring = (x: number, rad: number, col: Rgb) => Array.from({ length: seg }, (_, k) => g.vertex(x, rad * Math.cos((k / seg) * 2 * Math.PI), rad * Math.sin((k / seg) * 2 * Math.PI), col));
    const band = (a: number[], b: number[], hint: (x: number, y: number, z: number) => [number, number, number]) => {
        const from = g.indices.length;
        for (let k = 0; k < seg; k++) g.quad(a[k], a[(k + 1) % seg], b[(k + 1) % seg], b[k]);
        g.orient(hint, from);
    };
    const edge = 0.012;
    band(ring(x0 + edge, r, c), ring(x1 - edge, r, c), (_x, y, z) => [0, y, z]);
    for (const [x, s] of [[x0, -1], [x1, 1]] as const) {
        const out: (x: number, y: number, z: number) => [number, number, number] = () => [s, 0, 0];
        band(ring(x - s * edge, r, c), ring(x, r - edge, c), (_x, y, z) => [s * 0.2, y, z]);
        band(ring(x, r - edge, c), ring(x, r * 0.8, c), out);
        // a pale ring to read the turning by, with a gap in it
        const pale = mixColor(c, mark, 0.62);
        const a = Array.from({ length: seg }, (_, k) => g.vertex(x, r * 0.8 * Math.cos((k / seg) * 2 * Math.PI), r * 0.8 * Math.sin((k / seg) * 2 * Math.PI), k % 13 < 3 ? c : pale));
        const b = Array.from({ length: seg }, (_, k) => g.vertex(x, r * 0.68 * Math.cos((k / seg) * 2 * Math.PI), r * 0.68 * Math.sin((k / seg) * 2 * Math.PI), k % 13 < 3 ? c : pale));
        band(a, b, out);
        band(ring(x, r * 0.68, c), ring(x, r * 0.3, c), out);
        band(ring(x, r * 0.3, hub), ring(x, 0.001, hub), out);
    }
}

interface Plate {
    mesh: Mesh;
    kg: number;
    r: number;
    w: number;
    side: 1 | -1;
    /** Where it sits on the bar (m from the middle); null: in the box. */
    at: number | null;
    /** Off the bar, and on its own. */
    loose: { v: Vector3; spin: number; wait: number; rang: boolean } | null;
}

/** A bar that bends, and everything on it. Its parts are separate, so that a replay can have them come off. */
export class Barbell {
    /** The middle of the bar, and how it lies: which way it points, how far one end is down (radians, right end positive), how far it has rolled. */
    public readonly at = new Vector3();
    public yaw = 0;
    public tilt = 0;
    public roll = 0;
    public kg = 0;
    /** How far the ends hang (radians), and the spring they hang on. */
    public droop = 0;
    private _sag = 0;
    private _whip = 0;
    private readonly _halves: Mesh[];
    private readonly _plates: Plate[] = [];
    /** Everything there is, for the shadows. */
    public readonly meshes: Mesh[] = [];
    public onRing: ((kg: number, at: Vector3) => void) | null = null;

    constructor(scene: Scene, private readonly _floor: number) {
        const mat = toonMaterial(scene, "propVC", {});
        const steel = hex("#cfcadb");
        const dark = hex("#8f8aa6");
        const ink = hex(PALETTE.ink);
        this._halves = ([-1, 1] as const).map((s) => {
            const g = new GeoBuilder();
            const { thick, from, half, grip } = BELL;
            g.tube([0, 0, 0], [s * (from - 0.03), 0, 0], thick, steel, thick, 10);
            // (where the hands go: a rougher stretch, and a painted ring at the place)
            g.tube([s * 0.1, 0, 0], [s * (from - 0.09), 0, 0], thick + 0.003, dark, thick + 0.003, 10);
            g.tube([s * (grip - 0.012), 0, 0], [s * (grip + 0.012), 0, 0], thick + 0.008, hex(PALETTE.butter), thick + 0.008, 10);
            disc(g, s > 0 ? from - 0.03 : -from, s > 0 ? from : -from + 0.03, 0.052, dark, ink, steel, 14);
            g.tube([s * from, 0, 0], [s * half, 0, 0], thick + 0.012, steel, thick + 0.012, 12);
            disc(g, s > 0 ? half - 0.012 : -half, s > 0 ? half : -half + 0.012, thick + 0.012, steel, dark, steel, 12);
            return this._made(g.build(`bar${s}`, scene, mat));
        });
        const hub = hex("#3b3654");
        for (const p of PLATES) {
            const g = new GeoBuilder();
            disc(g, -p.w / 2, p.w / 2, p.r, hex(p.tint), hub, hex(p.kg === 5 ? PALETTE.ink : PALETTE.paper));
            const first = g.build(`plate${p.kg}`, scene, mat);
            for (const side of [-1, 1] as const)
                for (let i = 0; i < p.many; i++) {
                    const mesh = this._made(side < 0 && i === 0 ? first : first.clone(`plate${p.kg}-${side}${i}`));
                    mesh.setEnabled(false);
                    this._plates.push({ mesh, kg: p.kg, r: p.r, w: p.w, side, at: null, loose: null });
                }
        }
    }

    private _made(m: Mesh): Mesh {
        m.rotationQuaternion = new Quaternion();
        m.receiveShadows = true;
        this.meshes.push(m);
        return m;
    }

    /** What it stands on: the biggest plate there is on it. */
    public get radius(): number {
        return this.kg >= 40 ? 0.3 : 0.2;
    }

    /** What a replay needs: the bar, and whatever is on it today. */
    public get parts(): Mesh[] {
        return [...this._halves, ...this._plates.filter((p) => p.at !== null).map((p) => p.mesh)];
    }

    /** So many kilos, biggest against the collar, the same both ends. */
    public load(kg: number): void {
        if (kg === this.kg && !this._plates.some((p) => p.loose)) return;
        this.kg = kg;
        for (const side of [-1, 1] as const) {
            let left = (kg - 20) / 2;
            let x: number = BELL.from;
            for (const p of this._plates) if (p.side === side) {
                p.loose = null;
                const on = p.kg <= left + 1e-6;
                p.at = on ? x + p.w / 2 : null;
                if (on) (left -= p.kg), (x += p.w + 0.004);
                p.mesh.setEnabled(on);
            }
        }
        this.place();
    }

    /** Back on the floor, the right way round, in the middle. */
    public rest(x: number, z: number): void {
        this.at.set(x, this._floor + this.radius, z);
        this.yaw = this.tilt = this.roll = this._sag = this._whip = this.droop = 0;
        for (const p of this._plates) p.loose = null;
        this.place();
    }

    /** Whether it is hanging from somebody (the ends go down) or has just been stopped (they go on). */
    public whip(v: number): void {
        this._whip += v;
    }

    /** `carried`: 0 standing on its own plates .. 1 held up by the middle. */
    public update(dt: number, carried: number): void {
        const want = carried * (0.012 + 0.00062 * Math.max(0, this.kg - 60));
        this._whip += ((want - this._sag) * 190 - this._whip * 5.5) * dt;
        this._sag += this._whip * dt;
        this.droop = carried > 0 || Math.abs(this._sag) > 0.004 ? this._sag : 0;
        for (const p of this._plates) {
            const l = p.loose;
            if (!l || (l.wait -= dt) > 0) continue;
            const m = p.mesh.position;
            l.v.y -= 9.5 * dt;
            m.addInPlaceFromFloats(l.v.x * dt, l.v.y * dt, l.v.z * dt);
            const on = Math.abs(m.x - this._home.x) < STAGE.w && Math.abs(m.z - this._home.z) < STAGE.d;
            const low = (on ? this._floor : 0) + p.r;
            if (m.y < low && l.v.y < 0) {
                if (!l.rang || l.v.y < -1.6) this.onRing?.(p.kg, m);
                l.rang = true;
                m.y = low;
                l.v.y = l.v.y < -1.2 ? -l.v.y * 0.34 : 0;
                l.v.x *= 0.8;
            }
            l.v.z *= Math.exp(-dt * 0.35);
            // (it rolls the way it is going: along z, on its edge)
            l.spin += (l.v.z / p.r) * dt;
            p.mesh.rotationQuaternion!.copyFrom(Quaternion.RotationAxis(X, l.spin));
        }
        this.place();
    }
    private readonly _home = new Vector3();
    /** The middle of the platform, for plates that want to know where the floor stops. */
    public home(x: number, z: number): void {
        this._home.set(x, 0, z);
    }

    /** The next one at this end lets go of the bar. Returns what is left there. */
    public shed(side: 1 | -1, push: number): number {
        const on = this._plates.filter((p) => p.side === side && p.at !== null && !p.loose).sort((a, b) => b.at! - a.at!);
        const p = on[0];
        if (!p) return 0;
        p.loose = { v: new Vector3(side * (1.1 + push), 0.35, 0.55 + 0.5 * on.length * (on.length % 2 ? 1 : -1)), spin: 0, wait: 0, rang: false };
        return on.length - 1;
    }

    /** A point on the bar, so far from the middle of it. */
    public point(x: number, out = new Vector3()): Vector3 {
        const a = -this.tilt - Math.sign(x) * this.droop;
        const y = Math.sin(a) * x;
        const r = Math.cos(a) * x;
        return out.set(this.at.x + r * Math.cos(this.yaw), this.at.y + y, this.at.z - r * Math.sin(this.yaw));
    }

    /** Puts every part where the bar says it is. */
    public place(): void {
        const turn = Quaternion.RotationAxis(Vector3.UpReadOnly, this.yaw);
        const own = Quaternion.RotationAxis(X, this.roll);
        const of = ([-1, 1] as const).map((s) => turn.multiply(Quaternion.RotationAxis(Z, -this.tilt - s * this.droop)).multiply(own));
        this._halves.forEach((m, i) => {
            m.position.copyFrom(this.at);
            m.rotationQuaternion!.copyFrom(of[i]);
        });
        for (const p of this._plates) {
            if (p.at === null || p.loose) continue;
            this.point(p.side * p.at, p.mesh.position);
            p.mesh.rotationQuaternion!.copyFrom(of[p.side < 0 ? 0 : 1]);
        }
    }

    /** How far out the plates at an end go (m from the middle). */
    public reach(side: 1 | -1): number {
        return Math.max(BELL.from, ...this._plates.filter((p) => p.side === side && p.at !== null && !p.loose).map((p) => p.at! + p.w / 2)) + COLLAR;
    }

    public dispose(): void {
        for (const m of this.meshes) m.dispose();
    }
}

const X = new Vector3(1, 0, 0);
const Z = new Vector3(0, 0, 1);

/** Boards to stand on, rubber either side to drop things on, and a bowl of chalk on a stick. */
export class Platform {
    public readonly mesh: Mesh;
    private readonly _lit: Mesh[];
    public readonly meshes: Mesh[];

    constructor(scene: Scene, x: number, z: number) {
        const mat = toonMaterial(scene, "propVC", {});
        const g = new GeoBuilder();
        const { w, d, y } = STAGE;
        const ink = hex(PALETTE.ink);
        const wood = hex("#d99a5b");
        const pads = hex("#4a3f7a");
        g.box(0, y / 2 - 0.02, 0, 2 * w + 0.1, y - 0.04, 2 * d + 0.1, ink);
        // planks, no two quite alike
        const n = 11;
        for (let i = 0; i < n; i++) {
            const at = -d + ((i + 0.5) * 2 * d) / n;
            g.box(0, y - 0.03, at, 2.5, 0.06, (2 * d) / n - 0.012, mixColor(wood, hex(i % 3 === 0 ? "#b9743c" : "#f0bd7d"), 0.16 + 0.12 * ((i * 7) % 3)));
        }
        for (const s of [-1, 1]) {
            g.box(s * (1.25 + (w - 1.25) / 2), y - 0.03, 0, w - 1.27, 0.06, 2 * d, pads);
            g.box(s * 1.258, y - 0.028, 0, 0.03, 0.062, 2 * d, hex(PALETTE.paper));
        }
        // the five bands, all along the front of it
        const bands = [PALETTE.vermilion, PALETTE.tangerine, PALETTE.butter, PALETTE.teal, PALETTE.cobalt];
        const each = (2 * w + 0.1) / bands.length;
        bands.forEach((c, i) => g.box(-w - 0.05 + (i + 0.5) * each, y * 0.48, d + 0.056, each, y * 0.62, 0.02, hex(c)));
        // chalk, on a stand, on the grass beside it
        const cx = -w - 0.75;
        g.cylinder(cx, 0, 0.5, 0.2, 0.05, 0.08, ink, 12);
        g.cylinder(cx, 0.05, 0.5, 0.03, 0.03, 0.72, hex("#8f8aa6"), 8);
        g.cylinder(cx, 0.7, 0.5, 0.1, 0.24, 0.84, hex(PALETTE.vermilion), 14);
        g.cylinder(cx, 0.8, 0.5, 0.21, 0.13, 0.9, hex(PALETTE.paper), 12);
        // three judges, or their lamps at least: on the back corner, where the lifter cannot see them and everybody else can
        const lx = LAMPS.x;
        g.box(lx, y + 0.5, LAMPS.z, 0.07, 1, 0.07, ink);
        g.box(lx, LAMPS.y, LAMPS.z, 1.08, 0.44, 0.12, ink);
        g.box(lx, y + 0.02, LAMPS.z, 0.5, 0.05, 0.34, ink);
        for (const i of [-1, 0, 1]) this._lamp(g, lx + i * 0.33, hex("#4f4870"));
        this.mesh = g.build("liftStage", scene, mat);
        this.mesh.position.set(x, 0, z);
        this.mesh.receiveShadows = true;
        this._lit = [-1, 0, 1].map((i) => {
            const l = new GeoBuilder();
            this._lamp(l, lx + i * 0.33, hex("#fffdf2"), 0.012);
            const m = l.build(`liftLamp${i}`, scene, mat);
            m.position.set(x, 0, z);
            m.setEnabled(false);
            return m;
        });
        this.meshes = [this.mesh, ...this._lit];
    }

    private _lamp(g: GeoBuilder, x: number, c: Rgb, proud = 0): void {
        const from = g.indices.length;
        const r = 0.13;
        const { y, z } = LAMPS;
        const mid = g.vertex(x, y, z + 0.062 + proud, c);
        const rim = Array.from({ length: 16 }, (_, k) => g.vertex(x + r * Math.cos((k / 16) * 2 * Math.PI), y + r * Math.sin((k / 16) * 2 * Math.PI), z + 0.062 + proud, c));
        rim.forEach((v, k) => g.tri(mid, v, rim[(k + 1) % 16]));
        g.orient(() => [0, 0, 1], from);
    }

    /** So many judges are satisfied. */
    public lamps(n: number): void {
        this._lit.forEach((m, i) => m.setEnabled(i < n));
    }

    public dispose(): void {
        for (const m of this.meshes) m.dispose();
    }
}
