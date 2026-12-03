import type { Vec3 } from "./sdf";

export interface SculptMesh {
    positions: Float32Array;
    normals: Float32Array;
    indices: Uint32Array;
    vertexCount: number;
}

// the 12 cube edges as corner pairs; corners are numbered x + 2y + 4z
const EDGE_A = [0, 2, 4, 6, 0, 1, 4, 5, 0, 1, 2, 3];
const EDGE_B = [1, 3, 5, 7, 2, 3, 6, 7, 4, 5, 6, 7];

/**
 * Polygonises the zero level of `fieldDist` (inside the box lo..hi) with naive surface nets on
 * a regular grid of `cell`-sized voxels. Blocks of the grid that are clearly away from the
 * surface are filled from one sample, so only the shell around the surface is evaluated in
 * full. Each vertex sits at the mean of its cell's edge crossings and gets a normal from the
 * trilinearly interpolated field gradient, so the result shades as smoothly as the field it
 * came from. Triangles are counter-clockwise seen from
 * outside.
 */
export function polygonize(fieldDist: (x: number, y: number, z: number) => number, lo: Vec3, hi: Vec3, cell: number): SculptMesh {
    const nx = Math.ceil((hi[0] - lo[0]) / cell) + 1;
    const ny = Math.ceil((hi[1] - lo[1]) / cell) + 1;
    const nz = Math.ceil((hi[2] - lo[2]) / cell) + 1;
    const sy = nx;
    const sz = nx * ny;
    const field = new Float32Array(nx * ny * nz);
    const B = 3;
    const far = Math.sqrt(3) * B * cell * 0.5 * 1.25 + cell * 1.5;
    for (let bz = 0; bz < nz; bz += B) {
        const ez = Math.min(nz, bz + B + 1);
        for (let by = 0; by < ny; by += B) {
            const ey = Math.min(ny, by + B + 1);
            for (let bx = 0; bx < nx; bx += B) {
                const ex = Math.min(nx, bx + B + 1);
                const dc = fieldDist(lo[0] + (bx + ex - 1) * 0.5 * cell, lo[1] + (by + ey - 1) * 0.5 * cell, lo[2] + (bz + ez - 1) * 0.5 * cell);
                const skip = Math.abs(dc) > far;
                for (let z = bz; z < ez; z++) {
                    const pz = lo[2] + z * cell;
                    for (let y = by; y < ey; y++) {
                        const py = lo[1] + y * cell;
                        let idx = bx + y * sy + z * sz;
                        for (let x = bx; x < ex; x++, idx++) field[idx] = skip ? dc : fieldDist(lo[0] + x * cell, py, pz);
                    }
                }
            }
        }
    }

    // ---- one vertex per surface cell (mean of the edge crossings)
    const cx = nx - 1;
    const cy = ny - 1;
    const cellIndex = new Int32Array(cx * cy * (nz - 1)).fill(-1);
    const verts: number[] = [];
    const corner = new Float64Array(8);
    const off = [0, 1, sy, sy + 1, sz, sz + 1, sz + sy, sz + sy + 1];
    for (let z = 0; z < nz - 1; z++) {
        for (let y = 0; y < ny - 1; y++) {
            let base = y * sy + z * sz;
            for (let x = 0; x < nx - 1; x++, base++) {
                let neg = 0;
                for (let c = 0; c < 8; c++) {
                    const v = field[base + off[c]];
                    corner[c] = v;
                    if (v < 0) neg++;
                }
                if (neg === 0 || neg === 8) continue;
                let px = 0;
                let py = 0;
                let pz = 0;
                let n = 0;
                for (let e = 0; e < 12; e++) {
                    const a = EDGE_A[e];
                    const b = EDGE_B[e];
                    const va = corner[a];
                    const vb = corner[b];
                    if (va < 0 === vb < 0) continue;
                    const t = va / (va - vb);
                    const ax = a & 1;
                    const ay = (a >> 1) & 1;
                    const az = (a >> 2) & 1;
                    px += ax + ((b & 1) - ax) * t;
                    py += ay + (((b >> 1) & 1) - ay) * t;
                    pz += az + (((b >> 2) & 1) - az) * t;
                    n++;
                }
                cellIndex[x + y * cx + z * cx * cy] = verts.length / 3;
                verts.push(lo[0] + (x + px / n) * cell, lo[1] + (y + py / n) * cell, lo[2] + (z + pz / n) * cell);
            }
        }
    }

    // ---- one quad across every sign-changing grid edge
    const quads: number[] = [];
    const ci = (x: number, y: number, z: number) => cellIndex[x + y * cx + z * cx * cy];
    const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
        if (a < 0 || b < 0 || c < 0 || d < 0) return;
        if (flip) quads.push(a, d, c, b);
        else quads.push(a, b, c, d);
    };
    for (let z = 1; z < nz - 1; z++) {
        for (let y = 1; y < ny - 1; y++) {
            for (let x = 1; x < nx - 1; x++) {
                const i0 = x + y * sy + z * sz;
                const v0 = field[i0] < 0;
                if (v0 !== field[i0 + 1] < 0) quad(ci(x, y - 1, z - 1), ci(x, y, z - 1), ci(x, y, z), ci(x, y - 1, z), !v0);
                if (v0 !== field[i0 + sy] < 0) quad(ci(x - 1, y, z - 1), ci(x, y, z - 1), ci(x, y, z), ci(x - 1, y, z), v0);
                if (v0 !== field[i0 + sz] < 0) quad(ci(x - 1, y - 1, z), ci(x, y - 1, z), ci(x, y, z), ci(x - 1, y, z), !v0);
            }
        }
    }

    // ---- normals: trilinear gradient of the sampled field (every vertex sits in the exact shell)
    const count = verts.length / 3;
    const positions = new Float32Array(verts);
    const normals = new Float32Array(count * 3);
    const at = (x: number, y: number, z: number) => field[x + y * sy + z * sz];
    const grad = (x: number, y: number, z: number, out: Float64Array) => {
        const x0 = Math.max(1, Math.min(nx - 2, x));
        const y0 = Math.max(1, Math.min(ny - 2, y));
        const z0 = Math.max(1, Math.min(nz - 2, z));
        out[0] = at(x0 + 1, y0, z0) - at(x0 - 1, y0, z0);
        out[1] = at(x0, y0 + 1, z0) - at(x0, y0 - 1, z0);
        out[2] = at(x0, y0, z0 + 1) - at(x0, y0, z0 - 1);
    };
    const g = new Float64Array(3);
    for (let i = 0; i < count; i++) {
        const fx = (positions[i * 3] - lo[0]) / cell;
        const fy = (positions[i * 3 + 1] - lo[1]) / cell;
        const fz = (positions[i * 3 + 2] - lo[2]) / cell;
        const ix = Math.floor(fx);
        const iy = Math.floor(fy);
        const iz = Math.floor(fz);
        const tx = fx - ix;
        const ty = fy - iy;
        const tz = fz - iz;
        let nxv = 0;
        let nyv = 0;
        let nzv = 0;
        for (let c = 0; c < 8; c++) {
            const ox = c & 1;
            const oy = (c >> 1) & 1;
            const oz = (c >> 2) & 1;
            const wgt = (ox ? tx : 1 - tx) * (oy ? ty : 1 - ty) * (oz ? tz : 1 - tz);
            grad(ix + ox, iy + oy, iz + oz, g);
            nxv += g[0] * wgt;
            nyv += g[1] * wgt;
            nzv += g[2] * wgt;
        }
        const gl = Math.hypot(nxv, nyv, nzv) || 1;
        normals[i * 3] = nxv / gl;
        normals[i * 3 + 1] = nyv / gl;
        normals[i * 3 + 2] = nzv / gl;
    }

    // ---- triangulate quads along the shorter diagonal
    const indices = new Uint32Array((quads.length / 4) * 6);
    let k = 0;
    const dist2 = (i: number, j: number) => {
        const dx = positions[i * 3] - positions[j * 3];
        const dy = positions[i * 3 + 1] - positions[j * 3 + 1];
        const dz = positions[i * 3 + 2] - positions[j * 3 + 2];
        return dx * dx + dy * dy + dz * dz;
    };
    for (let q = 0; q < quads.length; q += 4) {
        const a = quads[q];
        const b = quads[q + 1];
        const c = quads[q + 2];
        const d = quads[q + 3];
        if (dist2(a, c) <= dist2(b, d)) {
            indices[k++] = a;
            indices[k++] = b;
            indices[k++] = c;
            indices[k++] = a;
            indices[k++] = c;
            indices[k++] = d;
        } else {
            indices[k++] = a;
            indices[k++] = b;
            indices[k++] = d;
            indices[k++] = b;
            indices[k++] = c;
            indices[k++] = d;
        }
    }
    return { positions, normals, indices, vertexCount: count };
}
