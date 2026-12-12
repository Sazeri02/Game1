import type { Scene } from "../engine/babylon";
import { INK_WEIGHT } from "../engine/look";
import { toonMaterial } from "../engine/toon";
import { GeoBuilder, hex, mixColor, type Point3 } from "./geo";

const trunk = hex("#885047");
const tip = hex("#c7da56");
const fronds = ["#127462", "#0d8d6e", "#53ab5d", "#73b54e"].map(hex);

/** Palms on the stadium terrace and in the pool garden. Each venue shares one batched grove. */
export class Palms {
    private readonly _g = new GeoBuilder();
    private _count = 0;

    public plant(x: number, y: number, z: number, h: number): void {
        const g = this._g;
        const phase = this._count++ * 2.39;
        const lean = h * (0.11 + Math.sin(phase) * 0.08);
        const scale = Math.min(1.2, h / 12);
        const stem = (t: number): Point3 => [
            x + Math.cos(phase) * lean * (t * 2 - t * t),
            y + h * t,
            z + Math.sin(phase) * lean * t,
        ];
        for (let i = 0; i < 4; i++) {
            g.tube(stem(i / 4), stem((i + 1) / 4), (0.38 - i * 0.044) * scale, trunk, (0.34 - i * 0.044) * scale);
        }
        const [cx, cy, cz] = stem(1);
        g.ellipsoid(cx, cy, cz, scale * 0.7, scale, scale * 0.7, fronds[0], 6, 3);
        for (let j = 0; j < 13; j++) {
            const a = phase + j * 2.4;
            const dx = Math.cos(a), dz = Math.sin(a);
            const length = scale * (j < 9 ? 5.5 + 0.5 * Math.sin(j) : 3.1);
            const lift = scale * (-2.6 + j * 0.45);
            const green = fronds[Math.floor(j / 4)];
            // A folded blade curves over from the crown. Gaps between pairs of
            // leaflets break up the silhouette without a transparency pass.
            const point = (t: number, side: number): number => {
                const w = scale * Math.sin(Math.PI * t) * side;
                return g.vertex(
                    cx + dx * length * t - dz * w,
                    cy + t * lift + 6.6 * scale * t * (1 - t) - Math.abs(w) * 0.48,
                    cz + dz * length * t + dx * w,
                    mixColor(green, tip, (side < 0 ? 0.03 : 0.17) + t * 0.2)
                );
            };
            const spine = [0, 0.25, 0.5, 0.75, 1].map((t) => point(t, 0));
            for (const side of [-1, 1]) {
                for (let i = 0; i < 4; i++) {
                    const t = i / 4;
                    const l = point(t + 0.09, side * 0.85);
                    const r = point(t + 0.24, side);
                    if (side < 0) g.quad(spine[i], spine[i + 1], r, l);
                    else g.quad(spine[i], l, r, spine[i + 1]);
                }
            }
        }
    }

    public build(scene: Scene) {
        const m = this._g.build("palms", scene, toonMaterial(scene, "palmLeaves", { backFaceCulling: false, halftone: 0.2, rim: 0.06 }));
        m.metadata = { inkWeight: INK_WEIGHT.hairline, noAO: true, clutter: true };
        return m;
    }
}
