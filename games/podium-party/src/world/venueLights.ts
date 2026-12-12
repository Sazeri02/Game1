import { Color3, Constants, StandardMaterial, type Scene, type Mesh } from "../engine/babylon";
import { GeoBuilder, type Point3 } from "./geo";

export type NightControl = (night: number) => void;

/**
 * Static, depth-tested strips and soft light spill. All the fixtures in a venue
 * share a single opaque pass. A second, additive pass fades in after sunset.
 * No per-lamp lights, blur targets or scene-wide postprocess are required.
 */
export class VenueLights {
    private readonly _bulbs = new GeoBuilder();
    private readonly _spill = new GeoBuilder();

    /** A diffuser or section of illuminated glazing, optionally graduated by height. */
    public panel(a: Point3, b: Point3, c: Point3, d: Point3, tint: Color3, end = tint): void {
        const g = this._bulbs;
        g.quad(g.vertex(...a, tint), g.vertex(...b, tint), g.vertex(...c, end), g.vertex(...d, end));
    }

    /** Linear falloff between a pair of points on a fixture and a pair in shade. */
    public wash(a: Point3, b: Point3, c: Point3, d: Point3, tint: Color3, strength: number): void {
        const g = this._spill;
        const col = tint.scale(strength);
        g.quad(g.vertex(...a, col), g.vertex(...b, col), g.vertex(...c, [0, 0, 0]), g.vertex(...d, [0, 0, 0]));
    }

    /** A lamp and/or a pool of light in any plane. Axes include the radii. */
    public disc(origin: Point3, u: Point3, v: Point3, tint: Color3, glow = 0, steps = 12): void {
        const g = glow ? this._spill : this._bulbs;
        const [x, y, z] = origin;
        const s = g.vertex(x, y, z, glow ? tint.scale(glow) : tint);
        const col = glow ? Color3.Black() : tint;
        for (let i = 0; i < steps; i++) {
            const a = i * 2 * Math.PI / steps;
            const c = Math.cos(a), h = Math.sin(a);
            const k = g.vertex(x + c * u[0] + h * v[0], y + c * u[1] + h * v[1], z + c * u[2] + h * v[2], col);
            g.tri(s, k, s + 1 + (i + 1) % steps);
        }
    }

    public build(scene: Scene, name: string, add: (m: Mesh) => void): NightControl {
        const make = (label: string, g: GeoBuilder) => {
            const mat = new StandardMaterial(name + label, scene);
            mat.backFaceCulling = false;
            mat.disableLighting = true;
            mat.emissiveColor = Color3.White();
            const mesh = g.build(name + label, scene, mat);
            mesh.metadata = { noInk: true };
            add(mesh);
            return { mesh, mat };
        };
        const lamps = make("Lamps", this._bulbs);
        const spill = make("LightSpill", this._spill);
        spill.mat.fogEnabled = false;
        spill.mat.alphaMode = Constants.ALPHA_ADD;
        spill.mat.disableDepthWrite = true;
        spill.mesh.alphaIndex = 12;
        const adjust = (night: number) => {
            // Warm enough to start reading at dusk, soft enough to preserve the hue in a final.
            const level = Math.sqrt(night);
            lamps.mat.emissiveColor.set(0.74 + level * 0.31, 0.75 + level * 0.32, 0.84 + level * 0.28);
            spill.mat.alpha = level * 0.99;
            spill.mesh.setEnabled(level > 0.001);
        };
        adjust(0);
        return adjust;
    }
}
