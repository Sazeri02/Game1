import { capsule, Geo, mergeGeometries, sphere, torus } from "../kit";
import type { RigidPart } from "./body";
import type { Footwear } from "../wardrobe";

/** Panel colours are assigned at assembly time so all athletes of one build share the mesh. */
export const SPIKE_PANELS = ["upper", "suede", "welt", "rubber", "stripe", "team", "eyelet", "laces", "lining"] as const;
export type SpikePanel = typeof SPIKE_PANELS[number];
interface Shoe extends RigidPart {
    panels: Uint8Array;
}
const cache = new Map<string, Shoe>();

// The last in ankle space, in millimetres. Heel to toe, half-width and instep height.
// The long flat under the ball, rounded toe spring and heel match the contact solver.
const LAST = [
    [-85, 0, -61], [-83, 16, -36], [-78, 29, -14], [-69, 42, 5], [-56, 51, 17], [-41, 55, 22],
    [-26, 55, 24], [-7, 54, 26], [12, 53, 26], [33, 52, 20], [49, 52, 9], [64, 55, -3],
    [80, 59, -13], [95, 62, -21], [108, 63, -24], [119, 63, -25], [132, 60, -26],
    [144, 54, -27], [154, 45, -29], [163, 34, -34], [169, 21, -42], [172.3, 0, -62],
];
type Point = [number, number, number];
type Patch = (u: number, v: number) => Point;
const clamp = (u: number) => Math.max(0, Math.min(1, u));
const mix = (a: number, b: number, t: number) => a + t * (b - a);
const ramp = (t: number) => t * t * (3 - 2 * t);
const base = (z: number) => -101 + 8 * ramp(clamp((z - 119) / 53));
const zAt = (i: number) => LAST[Math.round(i * (LAST.length - 1))][0];
const widthHeight = (z: number) => {
    let i = 1;
    while (i < LAST.length - 1 && z > LAST[i][0]) i++;
    const a = LAST[i - 1];
    const b = LAST[i];
    const t = clamp((z - a[0]) / (b[0] - a[0]));
    return [mix(a[1], b[1], t), mix(a[2], b[2], t)];
};

/** A stitched low-cut racing shoe. Each curved panel has a crisp join with its neighbours.
 * Assembly is indexed and batched, including the lace crossings and metal eyelets. */
export function sculptShoe(limbW: number, style?: Footwear): Shoe {
    const w = Math.round(limbW * 20) / 20;
    const soft = style === "slippers";
    const boot = style === "wellies";
    const key = `${w}|${soft || boot || style === "quicks" ? style : ""}`;
    const existing = cache.get(key);
    if (existing) return existing;
    const pieces: Geo[] = [];
    const ids: number[] = [];
    const add = (piece: Geo, panel: SpikePanel) => {
        pieces.push(piece);
        const k = SPIKE_PANELS.indexOf(panel);
        for (let i = 0; i < piece.count; i++) ids.push(k);
    };
    const patch = (n: number, m: number, panel: SpikePanel, sample: Patch, reverse = false) => {
        const positions: number[] = [];
        const indices: number[] = [];
        for (let i = 0; i <= n; ++i) {
            for (let j = 0; j <= m; ++j) {
                const [x, y, z] = sample(i / n, j / m);
                positions.push(x, y, z);
                if (i === n || j === m) continue;
                const a = i * (m + 1) + j;
                const b = a + m + 1;
                if (reverse) indices.push(a, a + 1, b, b, a + 1, b + 1);
                else indices.push(a, b, a + 1, b, b + 1, a + 1);
            }
        }
        add(Geo.from(positions, indices).computeVertexNormals(), panel);
    };
    const start = (z: number) => base(z) + 28 + 8 * ramp(clamp((50 - z) / 116));
    const upper = (z: number, theta: number, raised = 0): Point => {
        const [radius, crown] = widthHeight(z);
        const cos = Math.max(0, Math.cos(theta));
        const foot = start(z);
        return [(radius * 0.94 + raised) * Math.sin(theta), foot + (crown - foot + raised) * Math.pow(cos, 0.79), z];
    };
    const steps = LAST.length - 1;
    const half = Math.PI / 2;
    if (soft) {
        // a good loud tartan, a square at a time so that the weave prints crisply
        for (let i = 0; i < 9; i++) for (let j = 0; j < 8; j++) {
            const colour = (["upper", "suede", "team"] as const)[i % 3 === 1 && j % 3 === 1 ? 2 : (i % 3 === 1 ? 1 : 0) + (j % 3 === 1 ? 1 : 0) ? 1 : 0];
            patch(3, 3, colour, (t, u) => upper(mix(-85, 172.3, ((i + t) / 9)), ((j + u) / 8 - 0.5) * Math.PI));
        }
    } else patch(steps, 16, "upper", (t, u) => upper(zAt(t), (u - 0.5) * Math.PI));
    // A suede toe cap with a curved seam and an extended heel counter.
    if (!soft) patch(7, 16, "suede", (t, u) => {
        const angle = (u - 0.5) * Math.PI;
        const z = mix(141 - 19 * Math.sin(angle) ** 2, 172.3, t);
        return upper(z, angle, 1.75 * (1 - t ** 8));
    });
    for (const side of [-1, 1]) {
        const layer = (panel: SpikePanel, from: number, to: number, inward: number, outward: number) =>
            patch(steps, 1, panel, (t, u) => {
                const z = zAt(t);
                const [r] = widthHeight(z);
                const height = start(z) - base(z);
                return [r * side * mix(inward, outward, u), base(z) + mix(from, to, u) * height, z];
            }, side > 0);
        layer("rubber", 0, 0.22, 0.91, 1.01);
        layer("welt", 0.22, 0.67, 1.01, 1.02);
        layer("team", 0.67, 0.83, 1.02, 1.006);
        layer("welt", 0.83, 1, 1.006, 0.94);
        // Sweep the speed marks toward the heel. Each strip is fitted to the actual instep.
        if (!soft && !boot) for (const [offset, thickness, panel] of [[8, 33, "stripe"], [-11, 10, "team"]] as const) {
            patch(10, 4, panel, (u, v) => {
                const theta = side * mix(0.59, 1.51, u);
                const z = offset + 56 * (1 - u) ** 2 - 18 * u + v * thickness * (0.58 + 0.48 * u);
                return upper(z, theta, 2.3);
            }, side > 0);
        }
        if (!soft) patch(8, 7, "suede", (t, u) => {
            const z = mix(-85, -38 - u * 6, t);
            return upper(z, side * u * half, 1.75 * (1 - (1 - t) ** 7));
        }, side < 0);
        if (!soft && !boot) patch(7, 4, "team", (t, u) => {
            const z = mix(-82, -49, t);
            return upper(z, side * u * 0.77, 3.2 + t * 0.5);
        }, side < 0);
    }
    // The rubber sole has inset diagonal tread bars. Keep the blocks flush with the pose
    // solver's contact plane. A single pair of sections spans each coloured block.
    for (let i = 1; i < LAST.length; i++) {
        const a = LAST[i - 1], b = LAST[i];
        patch(1, 4, i % 3 === 0 ? "suede" : "rubber", (t, u) => {
            const row = t ? b : a;
            const z = row[0] + 4.3 * (1 - Math.abs(u * 2 - 1)) * clamp(row[1] / 50);
            return [row[1] * (u * 2 - 1) * 0.91, base(z), z];
        }, true);
    }
    const finished = () => {
        const mesh = mergeGeometries(pieces).scale(0.001 * w, 0.001, 0.001);
        const shoe = { positions: mesh.positions, normals: mesh.normals!, indices: mesh.index!, panels: new Uint8Array(ids) };
        cache.set(key, shoe);
        return shoe;
    };
    if (soft) {
        // a fleece collar, folded over, and a pompom that has been chewed
        add(torus(50, 13, 9, 26).scale(1, 1.05, 1).place([0, 14, -6], [half + 0.1, 0, 0]), "lining");
        const top = upper(96, 0, 14);
        add(sphere(21, 14, 9).place(top), "stripe");
        for (let i = 0; i < 26; i++) {
            const y = 1 - (2 * (i + 0.5)) / 26;
            const a = i * 2.39996;
            const q = Math.sqrt(1 - y * y);
            add(sphere(7.5, 6, 5).place([top[0] + q * Math.cos(a) * 19, top[1] + y * 19, top[2] + q * Math.sin(a) * 19]), i % 2 ? "stripe" : "laces");
        }
        return finished();
    }
    if (boot) {
        // up to the calf, with a band round the top and a buckle nobody has ever undone
        const ring = (y: number, r: number): [number, number, number, number] => [y, r, r * 1.1, -7 - y * 0.03];
        const shaft = [ring(4, 57), ring(40, 58), ring(80, 63), ring(124, 70), ring(158, 73)];
        for (let i = 1; i < shaft.length; i++) patch(1, 20, i === shaft.length - 1 ? "stripe" : "upper", (t, u) => {
            const [y, rx, rz, z] = t ? shaft[i] : shaft[i - 1];
            const a = u * Math.PI * 2;
            return [Math.sin(a) * rx, y, z + Math.cos(a) * rz];
        }, true);
        add(torus(73, 5.5, 7, 24).scale(1, 1.1, 1).place([0, 158, -12], [half, 0, 0]), "stripe");
        for (const s of [-1, 1]) {
            add(capsule(6, 34, 3, 7).place([s * 72, 140, -10], [half, 0, 0]), "lining");
            add(sphere(8, 9, 6).place([s * 77, 140, 12]), "eyelet");
        }
        return finished();
    }
    if (style === "quicks") {
        // three feathers a side: they are not real, and Vance will tell you they are
        for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
            add(sphere(1, 12, 7).scale(6, 15 - i * 2, 62 - i * 11).place([s * (56 + i * 5), 0 + i * 24, -88 - i * 4], [0.5 + i * 0.16, s * -0.55, 0]), i === 1 ? "stripe" : "laces");
        }
    }
    // Padded collar, tongue underlay and a small woven tongue tab.
    add(torus(48, 6, 7, 24).scale(1, 1.05, 1).place([0, 12, -6], [half + 0.1, 0, 0]), "lining");
    patch(8, 7, "suede", (u, v) => upper(37 + u * 81, (v * 2 - 1) * 0.57, 2));
    patch(2, 6, "team", (u, v) => upper(40 + u * 17, (v * 2 - 1) * 0.33, 4.2));
    // Laces pass over the curved tongue between pairs of metal eyelets.
    for (let k = 0; k < 4; k++) {
        const z = 55 + k * 17;
        for (const s of [-1, 1]) {
            const a = upper(z, s * 0.49, 4.2);
            add(sphere(1, 9, 5).scale(7.3, 4.2, 6.1).place(a), "eyelet");
        }
        const cross = (u: number, j: number) => {
            const angle = mix(-0.49, 0.49, u);
            return upper(z - 12 * (j === 0 ? u : 1 - u), angle, 7.4 + j * 2.9);
        };
        for (let j = 0; j < 2; j++) {
            patch(7, 6, "laces", (u, v) => {
                const p = cross(u, j);
                const a = v * Math.PI * 2;
                return [p[0], p[1] + Math.cos(a) * 2.2, p[2] + Math.sin(a) * 3.6];
            }, true);
        }
    }
    // Small raised reflective tab on the heel.
    add(capsule(3, 21, 2, 6).place([0, -33, -80], [0.18, 0, Math.PI / 2]), "stripe");
    return finished();
}
