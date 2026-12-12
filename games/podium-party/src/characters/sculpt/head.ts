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
    oval:   { cheek: 0.858, jaw: 0.609, chin: 0.975, nose: 0.139, tip: 0.153, malar: 0.46 },
    heart:  { cheek: 0.915, jaw: 0.526, chin: 0.935, nose: 0.127, tip: 0.134, malar: 0.51 },
    round:  { cheek: 0.990, jaw: 0.65, chin: 0.88, nose: 0.146, tip: 0.141, malar: 0.53 },
    square: { cheek: 0.942, jaw: 0.785, chin: 1.00, nose: 0.170, tip: 0.178, malar: 0.485 },
    lean:   { cheek: 0.805, jaw: 0.52, chin: 1.025, nose: 0.121, tip: 0.198, malar: 0.43 },
};
export type HeadShape = keyof typeof PROFILES;
const cache = new Map<string, HeadMesh>();

/** Head geometry centred on (0, 0, 0) for head radius R. */
export function sculptHead(R: number, shape: HeadShape = "oval"): HeadMesh {
    const key = `${R}|${shape}`;
    const cached = cache.get(key);
    if (cached) return cached;
    const profile = PROFILES[shape];
    const nose: Vec3 = [0, -0.179 * R, 1.002 * R];
    const prims: Prim[] = prepare([
        ellipsoid([0, 0.162 * R, -0.044 * R], [0.979 * R, 0.85 * R, 0.99 * R], 0, 0),
        ellipsoid([0, -0.205 * R, 0.074 * R], [profile.cheek * R, 0.555 * R, 0.864 * R], 0.154 * R, 0),
        // A forward chin and separate planes for the jaw and the soft roll around the lips.
        ellipsoid([0, -0.564 * R, 0.23 * R], [profile.jaw * R, (profile.chin - 0.564) * R, 0.59 * R], 0.22 * R, 0),
        ellipsoid([0, -0.465 * R, 0.606 * R], [0.44 * R, 0.278 * R, 0.255 * R], 0.18 * R, 0),
        ellipsoid([0, -0.675 * R, 0.514 * R], [0.32 * R, 0.158 * R, 0.219 * R], 0.1 * R, 0),
        // Paired cheekbones below the eyes catch the sun in three-quarter view.
        ...[-1, 1].map((s) => ellipsoid([s * profile.malar * R, -0.275 * R, 0.574 * R], [0.288 * R, 0.247 * R, 0.228 * R], 0.154 * R, 0)),
        ellipsoid([0, -0.047 * R, 0.92 * R], [0.10 * R, 0.245 * R, 0.101 * R], 0.093 * R, 0),
        ellipsoid(nose, [profile.nose * R, 0.125 * R, profile.tip * R], 0.068 * R, 0),
        ...[-1, 1].map((s) => ellipsoid([s * 0.976 * R, -0.17 * R, 0.024 * R], [0.158 * R, 0.224 * R, 0.154 * R], 0.088 * R, 0)),
    ]);
    const f = (x: number, y: number, z: number) => unionDist(prims, x, y, z);
    const surface = (d: Vec3): number => {
        let lo = 0.3 * R;
        let hi = 1.8 * R;
        for (let i = 0; i < 17; i++) {
            const m = (lo + hi) * 0.5;
            if (f(d[0] * m, d[1] * m, d[2] * m) < 0) lo = m;
            else hi = m;
        }
        return (lo + hi) * 0.5;
    };
    // Concentrate loops over the face, leaving the back of the cranium coarser under hair.
    // This gives the nose and flexing lips nearly twice the resolution at the same vertex cost.
    const lat = 56;
    const lon = 84;
    const count = (lat + 1) * (lon + 1);
    const positions = new Float32Array(count * 3);
    const normals = new Float32Array(count * 3);
    const e = R * 0.01;
    let v = 0;
    for (let i = 0; i <= lat; i++) {
        const pole = (i / lat) * Math.PI;
        const th = pole + 0.17 * Math.sin(2 * pole);
        for (let j = 0; j <= lon; j++, v++) {
            const azimuth = (j / lon) * Math.PI * 2;
            const ph = azimuth - 0.49 * Math.sin(azimuth);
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
