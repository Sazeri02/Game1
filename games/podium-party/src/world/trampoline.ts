import { Mesh, VertexBuffer, type Scene } from "../engine/babylon";
import { PALETTE } from "../engine/look";
import { toonMaterial } from "../engine/toon";
import { BED } from "../events/bounce";
import { GeoBuilder, hex, mixColor } from "./geo";

/** The top of the bed, over the grass; and from one cross to the next. */
export const BED_Y = 1.06;
export const APART = 4.5;
/** The bed's own half-length and half-width; the steel it hangs from is a spring further out. */
const L = BED.half + 0.02;
const W = 0.98;
const SPRING = 0.2;
const FL = L + SPRING;
const FW = W + SPRING;

/**
 * One trampoline, long side to the cameras, with its middle at (x, z). The sheet hangs from the frame on
 * springs, and goes down wherever somebody is standing in it: `push(where, how far)`.
 */
export class Trampoline {
    public readonly frame: Mesh;
    public readonly sheet: Mesh;
    private readonly _flat: Float32Array;
    private readonly _now: Float32Array;
    private _at = 0;
    private _depth = 0;

    constructor(scene: Scene, public readonly x: number, public readonly z: number, tint: string) {
        const mat = toonMaterial(scene, "propVC", {});
        const steel = hex("#5d5874");
        const pad = hex(tint);
        const f = new GeoBuilder();
        // pads over the steel, a lighter piping round the outside of them, and the legs folded out underneath
        const trim = mixColor(pad, hex(PALETTE.paper), 0.55);
        for (const s of [1, -1]) {
            f.box(0, BED_Y + 0.02, s * (FW + 0.13), 2 * FL + 0.5, 0.1, 0.24, pad);
            f.box(0, BED_Y - 0.02, s * (FW + 0.255), 2 * FL + 0.52, 0.05, 0.02, trim);
            f.box(s * (FL + 0.12), BED_Y + 0.02, 0, 0.26, 0.1, 2 * FW + 0.02, pad);
            for (const e of [1, -1]) {
                f.tube([s * (FL + 0.1), BED_Y - 0.04, e * (FW + 0.1)], [s * (FL - 0.55), 0.03, e * (FW + 0.1)], 0.035, steel, 0.035, 7);
                f.tube([s * (FL - 0.75), BED_Y - 0.04, e * (FW + 0.1)], [s * (FL - 0.55), 0.03, e * (FW + 0.1)], 0.035, steel, 0.035, 7);
            }
            f.tube([s * (FL - 0.55), 0.035, FW + 0.1], [s * (FL - 0.55), 0.035, -FW - 0.1], 0.032, steel, 0.032, 6);
        }
        this.frame = f.build("trampFrame", scene, mat);
        this.frame.position.set(x, 0, z);
        this.frame.receiveShadows = true;

        const g = new GeoBuilder();
        const cloth = hex("#33305c");
        const lift = 0.006;
        const patch = (x0: number, x1: number, z0: number, z1: number, y: number, c: ReturnType<typeof hex>, nx: number, nz: number) => {
            for (let i = 0; i < nx; i++)
                for (let k = 0; k < nz; k++) {
                    const a = x0 + ((x1 - x0) * i) / nx, b = x0 + ((x1 - x0) * (i + 1)) / nx;
                    const p = z0 + ((z1 - z0) * k) / nz, q = z0 + ((z1 - z0) * (k + 1)) / nz;
                    g.quad(g.vertex(a, y, p, c), g.vertex(b, y, p, c), g.vertex(b, y, q, c), g.vertex(a, y, q, c));
                }
        };
        patch(-L, L, -W, W, 0, cloth, 24, 12);
        // the red box, the paper lines, and the cross everybody is meant to come down on
        const paper = hex(PALETTE.paper);
        const red = hex(PALETTE.vermilion);
        const bx = BED.box, bz = 0.56, t = 0.032;
        patch(-L + 0.1, L - 0.1, W - 0.1 - t, W - 0.1, lift, paper, 24, 1);
        patch(-L + 0.1, L - 0.1, -W + 0.1, -W + 0.1 + t, lift, paper, 24, 1);
        for (const s of [1, -1]) {
            patch(s * (L - 0.1) - t / 2, s * (L - 0.1) + t / 2, -W + 0.1, W - 0.1, lift, paper, 1, 12);
            patch(-bx, bx, s * bz - t, s * bz + t, lift, red, 14, 1);
            patch(s * bx - t, s * bx + t, -bz - t, bz + t, lift, red, 1, 8);
        }
        patch(-0.36, 0.36, -0.045, 0.045, lift * 1.5, red, 8, 1);
        patch(-0.045, 0.045, -0.3, 0.3, lift * 1.5, red, 1, 6);
        g.orient(() => [0, 1, 0]);
        // the springs: thin, pale, and a great many
        const coil = hex("#d9d2c4");
        const spring = (x0: number, z0: number, x1: number, z1: number) => g.tube([x0, 0, z0], [x1, 0.01, z1], 0.013, coil, 0.013, 4);
        for (let i = 0; i <= 22; i++) for (const s of [1, -1]) spring(-L + (2 * L * i) / 22, s * W, -L + (2 * L * i) / 22, s * FW);
        for (let i = 0; i <= 12; i++) for (const s of [1, -1]) spring(s * L, -W + (2 * W * i) / 12, s * FL, -W + (2 * W * i) / 12);
        this.sheet = g.build("trampSheet", scene, mat);
        this.sheet.position.set(x, BED_Y, z);
        this.sheet.receiveShadows = true;
        this._flat = new Float32Array(this.sheet.getVerticesData(VertexBuffer.PositionKind)!);
        this._now = new Float32Array(this._flat);
        this.sheet.setVerticesData(VertexBuffer.PositionKind, this._now, true);
    }

    /** Somebody is `at` metres along from the cross, `depth` metres down in it. */
    public push(at: number, depth: number): void {
        if (Math.abs(depth - this._depth) < 1e-4 && (Math.abs(at - this._at) < 1e-3 || Math.abs(depth) < 1e-4)) return;
        this._at = at;
        this._depth = depth;
        const f = this._flat;
        const p = this._now;
        const foot = Math.max(-FL + 0.25, Math.min(FL - 0.25, at));
        for (let i = 0; i < f.length; i += 3) {
            const x = f[i];
            const sx = Math.max(0, x < foot ? (x + FL) / (foot + FL) : (FL - x) / (FL - foot));
            const sz = Math.max(0, 1 - Math.abs(f[i + 2]) / FW);
            // (a flat place under the feet, a tent everywhere else)
            const s = Math.min(1, sx * 1.12) * Math.min(1, sz * 1.25);
            p[i + 1] = f[i + 1] - depth * s ** 1.25;
        }
        this.sheet.updateVerticesData(VertexBuffer.PositionKind, p);
    }

    public dispose(): void {
        this.frame.dispose();
        this.sheet.dispose();
    }
}

/** The mats at either end of the row, for anybody who runs out of trampolines. */
export function buildCrashMat(scene: Scene, x: number, z: number, side: number): Mesh {
    const g = new GeoBuilder();
    const blue = hex(PALETTE.cobalt);
    const stripe = hex(PALETTE.butter);
    g.box(0, 0.34, 0, 2.5, 0.68, 2.6, blue);
    g.box(0, 0.7, 0, 2.54, 0.05, 2.64, mixColor(blue, hex(PALETTE.paper), 0.18));
    g.box(-side * 1.262, 0.36, 0, 0.02, 0.16, 2.6, stripe);
    g.box(0, 0.36, 1.312, 2.5, 0.16, 0.02, stripe);
    const m = g.build("crashMat", scene, toonMaterial(scene, "propVC", {}));
    m.position.set(x, 0, z);
    m.receiveShadows = true;
    return m;
}
/** The top of one of those mats. */
export const MAT_Y = 0.72;
