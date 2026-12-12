/**
 * The athlete's head, sculpted from a few signed-distance shapes (cranium, full cheeks and
 * jaw, a button nose, ears) and shrink-wrapped by a UV sphere: every sphere vertex is moved
 * along its direction from the head centre onto the surface. The head is star-shaped from its
 * centre, so this gives clean, even topology at a fraction of a voxel mesher's triangles.
 */
import { type Vec3, ellipsoid, prepare, unionDist, type Prim } from "./sdf";

export interface HeadMesh {
    positions: Float32Array;
    normals: Float32Array;
    /** Counter-clockwise seen from outside. */
    indices: Uint32Array;
    /** Distance from the head centre to the surface along a (normalised) direction. */
    surface: (dir: Vec3) => number;
    /** Where the nose tip and cheeks are (head-centre space), for painting. */
    nose: Vec3;
    cheeks: [Vec3, Vec3];
}

// The upper cranium is shared, so hats and hair fit every face. Below the temples we vary
// the cheek planes, projected bridge of the nose and the width and depth of the jaw.
const PROFILES = {
    oval:   { cheek: 0.905, jaw: 0.59, chin: 0.91, nose: 0.135, tip: 0.115 },
    heart:  { cheek: 0.965, jaw: 0.48, chin: 0.89, nose: 0.105, tip: 0.11 },
    round:  { cheek: 0.995, jaw: 0.60, chin: 0.86, nose: 0.133, tip: 0.105 },
    square: { cheek: 0.975, jaw: 0.78, chin: 0.94, nose: 0.164, tip: 0.14 },
    lean:   { cheek: 0.865, jaw: 0.52, chin: 0.95, nose: 0.108, tip: 0.155 },
};
export type HeadShape = keyof typeof PROFILES;
const cache = new Map<string, HeadMesh>();

/** Head geometry centred on (0, 0, 0) for head radius R. */
export function sculptHead(R: number, shape: HeadShape = "oval"): HeadMesh {
    const key = `${R}|${shape}`;
    const cached = cache.get(key);
    if (cached) return cached;
    const profile = PROFILES[shape];
    const nose: Vec3 = [0, -0.178 * R, 0.994 * R];
    const prims: Prim[] = prepare([
        ellipsoid([0, 0.13 * R, -0.025 * R], [1.0 * R, 0.88 * R, 0.98 * R], 0, 0),
        ellipsoid([0, -0.235 * R, 0.105 * R], [profile.cheek * R, 0.56 * R, 0.875 * R], 0.175 * R, 0),
        ellipsoid([0, -0.585 * R, 0.25 * R], [profile.jaw * R, (profile.chin - 0.585) * R, 0.59 * R], 0.16 * R, 0),
        ellipsoid([0, -0.09 * R, 0.945 * R], [0.09 * R, 0.21 * R, 0.09 * R], 0.08 * R, 0),
        ellipsoid(nose, [profile.nose * R, 0.114 * R, profile.tip * R], 0.055 * R, 0),
        // Ears sit proud of the temples. A warm inner fold is painted in the head colours.
        ellipsoid([0.995 * R, -0.145 * R, 0.014 * R], [0.165 * R, 0.222 * R, 0.152 * R], 0.07 * R, 0),
        ellipsoid([-0.995 * R, -0.145 * R, 0.014 * R], [0.165 * R, 0.222 * R, 0.152 * R], 0.07 * R, 0),
    ]);
    const f = (x: number, y: number, z: number) => unionDist(prims, x, y, z);
    const surface = (d: Vec3): number => {
        let lo = 0.3 * R;
        let hi = 1.8 * R;
        for (let i = 0; i < 24; i++) {
            const m = (lo + hi) * 0.5;
            if (f(d[0] * m, d[1] * m, d[2] * m) < 0) lo = m;
            else hi = m;
        }
        return (lo + hi) * 0.5;
    };
    const lat = 56;
    const lon = 84;
    const count = (lat + 1) * (lon + 1);
    const positions = new Float32Array(count * 3);
    const normals = new Float32Array(count * 3);
    const e = R * 0.01;
    let v = 0;
    for (let i = 0; i <= lat; i++) {
        const th = (i / lat) * Math.PI;
        for (let j = 0; j <= lon; j++, v++) {
            const ph = (j / lon) * Math.PI * 2;
            const d: Vec3 = [Math.sin(th) * Math.sin(ph), Math.cos(th), Math.sin(th) * Math.cos(ph)];
            const r = surface(d);
            const x = d[0] * r;
            const y = d[1] * r;
            const z = d[2] * r;
            positions[v * 3] = x;
            positions[v * 3 + 1] = y;
            positions[v * 3 + 2] = z;
            const gx = f(x + e, y, z) - f(x - e, y, z);
            const gy = f(x, y + e, z) - f(x, y - e, z);
            const gz = f(x, y, z + e) - f(x, y, z - e);
            const gl = Math.hypot(gx, gy, gz) || 1;
            normals[v * 3] = gx / gl;
            normals[v * 3 + 1] = gy / gl;
            normals[v * 3 + 2] = gz / gl;
        }
    }
    const indices: number[] = [];
    const row = lon + 1;
    for (let i = 0; i < lat; i++) {
        for (let j = 0; j < lon; j++) {
            const a = i * row + j;
            const b = a + 1;
            const c = a + row;
            const d = c + 1;
            // seen from outside: a (top-left), c (below), d, b
            if (i > 0) indices.push(a, c, b);
            if (i < lat - 1) indices.push(b, c, d);
        }
    }
    const cheekY = -0.36 * R;
    const mesh: HeadMesh = {
        positions,
        normals,
        indices: new Uint32Array(indices),
        surface,
        nose,
        cheeks: [
            [0.5 * R, cheekY, 0.0],
            [-0.5 * R, cheekY, 0.0],
        ],
    };
    // put the cheek points on the surface
    for (const c of mesh.cheeks) {
        const dir: Vec3 = [c[0], c[1], 0.72 * R];
        const l = Math.hypot(...dir);
        const n: Vec3 = [dir[0] / l, dir[1] / l, dir[2] / l];
        const r = surface(n);
        c[0] = n[0] * r;
        c[1] = n[1] * r;
        c[2] = n[2] * r;
    }
    cache.set(key, mesh);
    return mesh;
}
