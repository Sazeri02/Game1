import { Color3, CreateGround, DynamicTexture, Mesh, StandardMaterial, type Scene } from "../engine/babylon";
import { PALETTE } from "../engine/look";

/**
 * Marks left in the ground by the field events, printed like everything else: a landing crater
 * in the raked sand with the heel gouges and the jumper's footprints walking out of the pit; a
 * torn turf divot where the hammer lands; a small pock where a javelin sticks. They are flat,
 * alpha-tested decals drawn once onto canvases and reused from a small pool.
 */
type MarkKind = "crater" | "footprint" | "divot" | "pock";

interface MarkSpec {
    w: number;
    h: number;
    draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
}

const SAND_DARK = "#b98a4f";
const SAND_DEEP = "#9c6f3d";
const SAND_LIGHT = "#f1d6a2";
const EARTH = "#6b4a32";
const EARTH_DARK = "#4a3224";
const TURF = "#4f8a45";

const SPECS: Record<MarkKind, MarkSpec> = {
    // a scooped crater, deeper at the heels, with sand thrown forward and a light rim
    crater: {
        w: 256,
        h: 128,
        draw: (c, w, h) => {
            c.fillStyle = SAND_LIGHT;
            c.beginPath();
            c.ellipse(w * 0.5, h * 0.5, w * 0.46, h * 0.42, 0, 0, Math.PI * 2);
            c.fill();
            c.fillStyle = SAND_DARK;
            c.beginPath();
            c.ellipse(w * 0.48, h * 0.5, w * 0.38, h * 0.33, 0, 0, Math.PI * 2);
            c.fill();
            // heel gouges at the back (left) of the crater
            c.fillStyle = SAND_DEEP;
            for (const y of [0.36, 0.64]) {
                c.beginPath();
                c.ellipse(w * 0.24, h * y, w * 0.1, h * 0.1, 0, 0, Math.PI * 2);
                c.fill();
            }
            c.beginPath();
            c.ellipse(w * 0.56, h * 0.5, w * 0.16, h * 0.2, 0, 0, Math.PI * 2);
            c.fill();
            // ink hatching inside the scoop, screen-print style
            c.strokeStyle = "rgba(42,36,64,0.35)";
            c.lineWidth = 2;
            for (let i = 0; i < 7; i++) {
                const x = w * (0.2 + i * 0.07);
                c.beginPath();
                c.moveTo(x, h * 0.3);
                c.lineTo(x - w * 0.03, h * 0.7);
                c.stroke();
            }
            // thrown sand ahead of the crater
            c.fillStyle = SAND_DARK;
            for (let i = 0; i < 26; i++) {
                const a = (i / 26) * Math.PI - Math.PI / 2;
                const r = 0.38 + ((i * 37) % 11) / 90;
                c.beginPath();
                c.arc(w * 0.5 + Math.cos(a) * w * r * 0.95, h * 0.5 + Math.sin(a) * h * r, 2.5 + (i % 3), 0, Math.PI * 2);
                c.fill();
            }
        },
    },
    // a chibi bare/spiked footprint: ball, heel and a row of toe dots
    footprint: {
        w: 64,
        h: 64,
        draw: (c, w, h) => {
            c.fillStyle = SAND_DARK;
            c.beginPath();
            c.ellipse(w * 0.56, h * 0.5, w * 0.2, h * 0.17, 0, 0, Math.PI * 2);
            c.fill();
            c.beginPath();
            c.ellipse(w * 0.24, h * 0.5, w * 0.13, h * 0.13, 0, 0, Math.PI * 2);
            c.fill();
            for (let i = 0; i < 4; i++) {
                c.beginPath();
                c.arc(w * 0.82, h * (0.34 + i * 0.105), 3.4 - i * 0.35, 0, Math.PI * 2);
                c.fill();
            }
        },
    },
    // torn turf: an earth scar with a ragged grass lip and a flicked-up clod
    divot: {
        w: 128,
        h: 128,
        draw: (c, w, h) => {
            c.fillStyle = EARTH;
            c.beginPath();
            for (let i = 0; i <= 24; i++) {
                const a = (i / 24) * Math.PI * 2;
                const r = 0.36 + 0.07 * Math.sin(i * 2.7) + 0.04 * Math.cos(i * 5.3);
                const x = w * 0.5 + Math.cos(a) * w * r * 0.85;
                const y = h * 0.5 + Math.sin(a) * h * r * 0.62;
                if (i === 0) c.moveTo(x, y);
                else c.lineTo(x, y);
            }
            c.fill();
            c.lineWidth = 4;
            c.strokeStyle = PALETTE.ink;
            c.stroke();
            c.fillStyle = EARTH_DARK;
            c.beginPath();
            c.ellipse(w * 0.5, h * 0.52, w * 0.18, h * 0.12, 0, 0, Math.PI * 2);
            c.fill();
            // the clod of turf thrown past the scar
            c.fillStyle = TURF;
            c.beginPath();
            c.ellipse(w * 0.86, h * 0.5, w * 0.08, h * 0.12, 0.3, 0, Math.PI * 2);
            c.fill();
            c.lineWidth = 3;
            c.stroke();
        },
    },
    pock: {
        w: 32,
        h: 32,
        draw: (c, w, h) => {
            c.fillStyle = EARTH_DARK;
            c.beginPath();
            c.ellipse(w * 0.5, h * 0.5, w * 0.36, h * 0.2, 0, 0, Math.PI * 2);
            c.fill();
        },
    },
};

const SIZE: Record<MarkKind, [number, number]> = {
    crater: [1.3, 0.75],
    footprint: [0.22, 0.13],
    divot: [0.9, 0.9],
    pock: [0.2, 0.12],
};

export class GroundMarks {
    private readonly _mats = new Map<MarkKind, StandardMaterial>();
    private readonly _live: Mesh[] = [];
    private readonly _pool = new Map<MarkKind, Mesh[]>();

    constructor(private readonly _scene: Scene) {}

    private _mat(kind: MarkKind): StandardMaterial {
        let m = this._mats.get(kind);
        if (m) return m;
        const spec = SPECS[kind];
        const tex = new DynamicTexture(`mark-${kind}`, { width: spec.w, height: spec.h }, this._scene, true);
        const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
        ctx.clearRect(0, 0, spec.w, spec.h);
        spec.draw(ctx, spec.w, spec.h);
        tex.hasAlpha = true;
        tex.update(true);
        m = new StandardMaterial(`markMat-${kind}`, this._scene);
        m.diffuseTexture = tex;
        m.useAlphaFromDiffuseTexture = false;
        m.specularColor = new Color3(0, 0, 0);
        m.emissiveColor = new Color3(0.42, 0.42, 0.42);
        m.zOffset = -3;
        this._mats.set(kind, m);
        return m;
    }

    private _get(kind: MarkKind): Mesh {
        const pool = this._pool.get(kind) ?? [];
        this._pool.set(kind, pool);
        let mesh = pool.pop();
        if (!mesh) {
            const [w, h] = SIZE[kind];
            mesh = CreateGround(`mark-${kind}`, { width: w, height: h }, this._scene);
            mesh.material = this._mat(kind);
            mesh.isPickable = false;
            // decals print flat on the surface: no ink of their own, no AO
            mesh.metadata = { noInk: true, kind };
        }
        mesh.setEnabled(true);
        mesh.receiveShadows = true;
        this._live.push(mesh);
        return mesh;
    }

    /** One of each mark, put by. */
    public rehearse(): void {
        for (const kind of Object.keys(SPECS) as MarkKind[]) this._get(kind);
        this.clear();
    }

    private _place(kind: MarkKind, x: number, y: number, z: number, yaw: number, scale = 1): Mesh {
        const m = this._get(kind);
        m.position.set(x, y, z);
        m.rotation.set(0, yaw, 0);
        m.scaling.set(scale, 1, scale);
        return m;
    }

    /**
     * A landing in the sand at x (jumping along +x on the pit at z), with the jumper's
     * footprints leading out of the pit's side.
     */
    public crater(x: number, z: number, surfaceY: number, outSide = 1): void {
        // the pit is raked between jumps: only the latest landing shows
        this.clear("crater");
        this.clear("footprint");
        this._place("crater", x - 0.1, surfaceY + 0.004, z, 0);
        for (let i = 0; i < 6; i++) {
            const fx = x + 0.15 + i * 0.07;
            const fz = z + outSide * (0.35 + i * 0.27) + (i % 2 ? 0.07 : -0.07);
            this._place("footprint", fx, surfaceY + 0.005, fz, -outSide * Math.PI / 2 + (i % 2 ? 0.12 : -0.12));
        }
    }

    /** Turf torn up where a hammer lands; `yaw` points along the flight. */
    public divot(x: number, z: number, yaw: number, scale = 1): void {
        this._place("divot", x, 0.014, z, yaw, scale);
    }

    /** Where a javelin point went in. */
    public pock(x: number, z: number, yaw: number): void {
        this._place("pock", x, 0.014, z, yaw);
    }

    /** Smooths the sand and re-lays the turf (between events), or clears one kind of mark. */
    public clear(kind?: MarkKind): void {
        for (let i = this._live.length - 1; i >= 0; i--) {
            const m = this._live[i];
            if (kind && m.metadata.kind !== kind) continue;
            m.setEnabled(false);
            this._pool.get(m.metadata.kind as MarkKind)!.push(m);
            this._live.splice(i, 1);
        }
    }
}
