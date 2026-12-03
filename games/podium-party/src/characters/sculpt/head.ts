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

let cached: { key: string; mesh: HeadMesh } | null = null;

/** Head geometry centred on (0, 0, 0) for head radius R. */
export function sculptHead(R: number): HeadMesh {
    const key = `${R}`;
    if (cached && cached.key === key) return cached.mesh;
    const nose: Vec3 = [0, -0.2 * R, 0.99 * R];
    const prims: Prim[] = prepare([
        // cranium, a little wider than tall
        ellipsoid([0, 0.02 * R, -0.02 * R], [1.04 * R, 0.97 * R, 0.98 * R], 0, 0),
        // full cheeks and a soft jaw: the lower face is the widest, friendliest part
        ellipsoid([0, -0.34 * R, 0.1 * R], [0.9 * R, 0.6 * R, 0.84 * R], 0.12 * R, 0),
        // button nose
        ellipsoid(nose, [0.12 * R, 0.1 * R, 0.1 * R], 0.07 * R, 0),
        // ears
        ellipsoid([1.0 * R, -0.06 * R, -0.04 * R], [0.12 * R, 0.21 * R, 0.17 * R], 0.06 * R, 0),
        ellipsoid([-1.0 * R, -0.06 * R, -0.04 * R], [0.12 * R, 0.21 * R, 0.17 * R], 0.06 * R, 0),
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
    cached = { key, mesh };
    return mesh;
}
