import { Mesh, Quaternion, TransformNode, Vector3, type Scene } from "../engine/babylon";
import { PALETTE } from "../engine/look";
import { toonMaterial } from "../engine/toon";
import { GeoBuilder, hex, mixColor } from "./geo";
import { EVENTS_LAYOUT } from "./layout";

/** From one stand to the next, how far off the clays go over, and half the width of the sky (m). */
export const APART = 1.9;
export const AWAY = 9;
export const HALF = 8;
/** The clays' road: how high it starts, how much it climbs, and from one person's to the next when there are several. */
const ROAD = { low: 1.5, climb: 5.4, few: 3.3, gap: 1.28 } as const;
export const DISC = 0.36;
const BITS = 5;
const AWAYS = -30;

const { x: OX, z: OZ, turn: TURN } = EVENTS_LAYOUT.clays;
const COS = Math.cos(TURN);
const SIN = Math.sin(TURN);
/** The way a shooter faces. */
export const FACE = Math.PI + TURN;

/** From the range to the field: `x` to the right of the middle stand, `z` behind it (the clays are in front, below nought). */
export function put(x: number, y: number, z: number, out = new Vector3()): Vector3 {
    return out.set(OX + x * COS + z * SIN, y, OZ - x * SIN + z * COS);
}

/** A direction on the field, as somebody on the range would give it. */
export function bearing(v: Vector3, out = new Vector3()): Vector3 {
    return out.set(v.x * COS - v.z * SIN, v.y, v.x * SIN + v.z * COS);
}

/** Where `x` along the sky is, for whoever has road number `row` of `rows`. */
export function road(x: number, row: number, rows: number, out = new Vector3()): Vector3 {
    const climb = rows > 1 ? ROAD.few : ROAD.climb;
    return put(x * HALF, ROAD.low + climb * (1 - x * x) + (row + (rows > 2 ? 0.35 : 0)) * ROAD.gap, -AWAY, out);
}

/** A clay: a saucer upside down, which comes apart into five. */
export class Target {
    public readonly whole: Mesh;
    public readonly bits: Mesh[];
    private readonly _v = Array.from({ length: BITS }, () => new Vector3());
    private _age = -1;
    private _spin = 0;

    constructor(scene: Scene, tint: string, big = 1) {
        // Printed rather than lit: it is as bright in the rain at dusk as it is at noon, with an edge that shows
        // against a pale sky and a rim that shows against everything else.
        const mat = toonMaterial(scene, "clayVC", { unlit: true });
        const c = hex(tint);
        const pale = mixColor(c, hex(PALETTE.paper), 0.86);
        const dark = hex(PALETTE.ink);
        const r = DISC * big;
        const seg = 25;
        /** Rings of the saucer, from the rim up to the middle: how far out, how high, and which colour. */
        const rings = [
            [0.93, -0.07, dark], [1.02, -0.04, dark], [0.99, 0.02, dark], [0.94, 0.035, dark], [0.93, 0.04, pale], [0.72, 0.13, pale], [0.71, 0.135, c], [0.42, 0.21, c], [0.41, 0.215, pale], [0.28, 0.225, pale], [0.27, 0.225, c], [0, 0.23, c],
        ] as const;
        const slice = (g: GeoBuilder, from: number, to: number) => {
            const at = (k: number, i: number) => {
                const a = (k / seg) * Math.PI * 2;
                const [d, y, col] = rings[i];
                return g.vertex(Math.cos(a) * d * r, y * r, Math.sin(a) * d * r, col);
            };
            for (let k = from; k < to; k++) for (let i = 0; i + 1 < rings.length; i++) g.quad(at(k, i), at(k + 1, i), at(k + 1, i + 1), at(k, i + 1));
            // (and the hollow underneath)
            for (let k = from; k < to; k++) {
                const a = (k / seg) * Math.PI * 2, b = ((k + 1) / seg) * Math.PI * 2;
                const rim = (x: number) => g.vertex(Math.cos(x) * 0.93 * r, -0.07 * r, Math.sin(x) * 0.93 * r, dark);
                g.tri(rim(a), rim(b), g.vertex(0, 0.08 * r, 0, dark));
            }
            g.orient((x, y, z) => (y < -0.02 * r && x * x + z * z < 0.8 * r * r ? [0, -1, 0] : [x * 0.4, 1, z * 0.4]));
        };
        const made = (name: string, from: number, to: number) => {
            const g = new GeoBuilder();
            slice(g, from, to);
            const m = g.build(name, scene, mat);
            m.rotationQuaternion = new Quaternion();
            m.position.y = AWAYS;
            return m;
        };
        this.whole = made("clay", 0, seg);
        this.bits = Array.from({ length: BITS }, (_, i) => made(`clayBit${i}`, (i * seg) / BITS, ((i + 1) * seg) / BITS));
    }

    /** In one piece, here, tipped towards whoever is looking; `t` turns it. */
    public fly(at: Vector3, bank: number, t: number): void {
        this.whole.position.copyFrom(at);
        Quaternion.RotationYawPitchRollToRef(t * 9, 0, 0, this.whole.rotationQuaternion!);
        const tip = Quaternion.RotationYawPitchRoll(TURN, 0, bank).multiply(Quaternion.RotationYawPitchRoll(0, 0.86 + 0.06 * Math.sin(t * 13), 0));
        tip.multiplyToRef(this.whole.rotationQuaternion!, this.whole.rotationQuaternion!);
        for (const b of this.bits) b.position.y = AWAYS;
        this._age = -1;
    }

    /** In five, all going somewhere else. `v`: what it was doing at the time. */
    public shatter(v: Vector3, luck: () => number, hard = 1): void {
        const at = this.whole.position;
        this.bits.forEach((b, i) => {
            const a = ((i + 0.5) / BITS) * Math.PI * 2 + luck() * 0.5;
            b.position.copyFrom(at);
            b.rotationQuaternion!.copyFrom(this.whole.rotationQuaternion!);
            this._v[i].set(v.x * 0.45 + Math.cos(a) * (2.2 + luck() * 1.6) * hard, v.y * 0.3 + (1.2 + Math.sin(a) * 2.6 + luck()) * hard, (luck() - 0.8) * 2.4 * hard);
        });
        this._spin = 7 + luck() * 6;
        at.y = AWAYS;
        this._age = 0;
    }

    public update(dt: number): void {
        if (this._age < 0) return;
        this._age += dt;
        this.bits.forEach((b, i) => {
            const v = this._v[i];
            if (b.position.y < 0.03) {
                if (b.position.y > AWAYS / 2) b.position.y = 0.025;
                return void v.setAll(0);
            }
            v.y -= 9.8 * dt;
            b.position.addInPlaceFromFloats(v.x * dt, v.y * dt, v.z * dt);
            Quaternion.RotationYawPitchRoll(this._spin * dt * (i % 2 ? 1 : -1), this._spin * 0.8 * dt, this._spin * 0.5 * dt * (i % 3 ? 1 : -1)).multiplyToRef(b.rotationQuaternion!, b.rotationQuaternion!);
        });
        if (this._age > 2.4) this.hide();
    }

    public hide(): void {
        this._age = -1;
        for (const m of [this.whole, ...this.bits]) m.position.y = AWAYS;
    }

    public get busy(): boolean {
        return this._age >= 0;
    }

    public get nodes(): Mesh[] {
        return [this.whole, ...this.bits];
    }

    public dispose(): void {
        for (const m of this.nodes) m.dispose();
    }
}

/** Two barrels, one on top of the other, and a stock painted for the occasion. The hand is at the middle of it, pointing along +Z. */
export function buildGun(scene: Scene, tint: string): Mesh {
    const g = new GeoBuilder();
    const steel = hex("#5d5874");
    const dark = hex("#3b3654");
    const wood = hex("#b8713c");
    const c = hex(tint);
    for (const y of [0.05, 0.088]) {
        g.tube([0, y, 0.09], [0, y, 0.82], 0.021, steel, 0.021, 9);
        g.tube([0, y, 0.8], [0, y, 0.825], 0.025, dark, 0.025, 9);
    }
    g.box(0, 0.052, 0.04, 0.056, 0.092, 0.15, dark);
    // the wood under the barrels, and the painted band everybody knows theirs by
    g.tube([0, 0.022, 0.13], [0, 0.026, 0.44], 0.034, wood, 0.027, 9);
    g.tube([0, 0.068, 0.47], [0, 0.068, 0.53], 0.05, c, 0.05, 10);
    // from the hand back to the shoulder
    g.tube([0, 0.03, -0.02], [0, -0.03, -0.15], 0.034, wood, 0.03, 9);
    g.tube([0, -0.03, -0.15], [0, -0.055, -0.37], 0.034, wood, 0.052, 9);
    g.box(0, -0.055, -0.4, 0.07, 0.15, 0.05, c);
    g.tube([0, -0.03, 0.03], [0, -0.04, 0.07], 0.007, dark, 0.007, 5);
    g.box(0, 0.115, 0.79, 0.014, 0.018, 0.018, hex(PALETTE.butter));
    const m = g.build("gun", scene, toonMaterial(scene, "propVC", {}));
    m.rotationQuaternion = new Quaternion();
    m.receiveShadows = true;
    return m;
}
/** Where the hands go on it, and the end of the barrels. */
export const GRIP = { back: new Vector3(0, 0.005, -0.05), front: new Vector3(0, 0.02, 0.33), muzzle: new Vector3(0, 0.07, 0.86) } as const;

/** Four squares to stand on, each with its number in dots, and a rail of cartridges in front. */
export function buildStands(scene: Scene, at: readonly number[], tints: readonly string[]): Mesh {
    const g = new GeoBuilder();
    const board = hex("#d9a066");
    const seam = hex("#b07a48");
    const paper = hex(PALETTE.paper);
    const ink = hex(PALETTE.ink);
    at.forEach((x, i) => {
        const c = hex(tints[i]);
        g.box(x, 0.045, 0, 1.44, 0.09, 1.44, c);
        for (let k = 0; k < 5; k++) g.box(x, 0.1, -0.52 + k * 0.26, 1.24, 0.03, 0.235, k % 2 ? board : mixColor(board, seam, 0.35));
        // the number, the way a die has it
        for (let k = 0; k <= i; k++) g.cylinder(x + (k - i / 2) * 0.2, 0.09, 0.66, 0.06, 0.06, 0.1, paper, 12);
        // a post with a box of cartridges on it, in front and to the right
        const px = x + 0.62, pz = -0.94;
        g.tube([px, 0, pz], [px, 0.62, pz], 0.03, ink, 0.03, 7);
        g.box(px, 0.68, pz, 0.34, 0.13, 0.2, c);
        g.box(px, 0.7, pz + 0.102, 0.34, 0.035, 0.006, paper);
        for (let k = 0; k < 5; k++) {
            g.cylinder(px - 0.12 + k * 0.06, 0.74, pz, 0.023, 0.023, 0.8, hex(k % 2 ? PALETTE.vermilion : PALETTE.teal), 8);
            g.cylinder(px - 0.12 + k * 0.06, 0.8, pz, 0.024, 0.024, 0.825, hex(PALETTE.butter), 8);
        }
    });
    const m = g.build("stands", scene, toonMaterial(scene, "propVC", {}));
    put(0, 0, 0, m.position);
    m.rotation.y = TURN;
    m.receiveShadows = true;
    return m;
}

/** One of the two huts everything comes out of: `side` −1 is the left-hand one. It opens towards the middle. */
export function buildTrap(scene: Scene, side: -1 | 1): Mesh {
    const g = new GeoBuilder();
    const wall = hex(side < 0 ? PALETTE.butter : PALETTE.lagoon);
    const paper = hex(PALETTE.paper);
    const ink = hex(PALETTE.ink);
    const roof = hex(PALETTE.vermilion);
    const w = 1.5, d = 1.5, high = 1.75;
    // planks, a dark slot with a lip under it, and a roof with its brim turned up
    for (let k = 0; k < 6; k++) g.box(0, 0.15 + k * 0.29, 0, w, 0.285, d, k % 2 ? wall : mixColor(wall, paper, 0.3));
    g.box(-side * (w / 2 + 0.005), 1.36, 0, 0.05, 0.42, 1.0, ink);
    g.box(-side * (w / 2 + 0.09), 1.12, 0, 0.22, 0.06, 1.12, paper);
    g.box(0, high + 0.05, 0, w + 0.36, 0.1, d + 0.36, roof);
    g.box(0, high + 0.16, 0, w + 0.06, 0.14, d + 0.06, mixColor(roof, ink, 0.25));
    g.box(0, high + 0.27, 0, w - 0.35, 0.1, d - 0.35, roof);
    // which one it is, in dots: one for the left, two for the right
    for (let k = 0; k < (side < 0 ? 1 : 2); k++) g.ellipsoid((k - (side < 0 ? 0 : 0.5)) * 0.46, 0.86, d / 2 + 0.01, 0.17, 0.17, 0.02, paper, 16, 8);
    g.tube([side * 0.45, high, -0.3], [side * 0.45, high + 1.5, -0.3], 0.028, ink, 0.022, 7);
    const m = g.build("trapHouse", scene, toonMaterial(scene, "propVC", {}));
    put(side * (HALF + 0.95), 0, -AWAY, m.position);
    m.rotation.y = TURN;
    m.receiveShadows = true;
    return m;
}

/** The arm in the slot, and how it lies: it goes round when one leaves. */
export const armYaw = (side: -1 | 1, swing: number): number => TURN + (side > 0 ? Math.PI : 0) + side * swing;

export function buildArm(scene: Scene, side: -1 | 1): TransformNode {
    const node = new TransformNode("trapArm", scene);
    const g = new GeoBuilder();
    g.box(0.24, 0, 0, 0.5, 0.05, 0.1, hex("#8f8aa6"));
    g.box(0.46, 0.04, 0, 0.1, 0.06, 0.24, hex(PALETTE.tangerine));
    g.build("trapArm", scene, toonMaterial(scene, "propVC", {})).parent = node;
    put(side * (HALF + 0.35), 1.34, -AWAY, node.position);
    return node;
}
