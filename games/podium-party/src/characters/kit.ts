/**
 * A small, scene-free geometry kit for authoring the athletes on Babylon's math types.
 *
 * The character factory (chibiFactory.ts) builds a tree of {@link Part}s: named nodes with a
 * transform, and on the visible ones a {@link Geo} (positions, normals, vertex colours, index)
 * and a material kind. The bridge (bridge.ts) turns that tree into Babylon nodes and meshes.
 *
 * The generators and helpers reproduce, vertex for vertex, the three.js (r0.187) ones the factory
 * was first written with: sphere, capsule, torus, cone, circle and box geometry, the
 * BufferGeometryUtils vertex welding and merging, area-weighted smooth normals, the quadratic
 * Bezier and centripetal Catmull-Rom curves. Buffers are Float32 like GPU attributes, and the
 * arithmetic follows the same order, so the welds (and so every silhouette and seam) come out
 * exactly as before.
 */
import { Quaternion, Vector3, type Color3 } from "../engine/babylon";

/** A 4x4 matrix in Babylon's (and three's) element order: translation in 12..14. */
type Mat4 = number[];

/** An indexed or non-indexed triangle list. */
export class Geo {
    constructor(
        public positions: Float32Array,
        public index: Uint32Array | null = null,
        public normals: Float32Array | null = null,
        public colors: Float32Array | null = null
    ) {}

    /** From plain arrays (positions xyz, colours rgb, triangle indices). */
    public static from(positions: number[], index?: number[], colors?: number[]): Geo {
        return new Geo(new Float32Array(positions), index ? new Uint32Array(index) : null, null, colors ? new Float32Array(colors) : null);
    }

    public get count(): number {
        return this.positions.length / 3;
    }

    public clone(): Geo {
        return new Geo(this.positions.slice(), this.index?.slice() ?? null, this.normals?.slice() ?? null, this.colors?.slice() ?? null);
    }

    /** Just the positions (and the index): normals and colours are rebuilt afterwards. */
    public positionsOnly(): Geo {
        return new Geo(this.positions, this.index);
    }

    /** Positions by the matrix, normals by its normal matrix (inverse transpose), renormalised. */
    public applyMatrix(e: Mat4): this {
        const p = this.positions;
        for (let i = 0; i < p.length; i += 3) {
            const x = p[i];
            const y = p[i + 1];
            const z = p[i + 2];
            const w = 1 / (e[3] * x + e[7] * y + e[11] * z + e[15]);
            p[i] = (e[0] * x + e[4] * y + e[8] * z + e[12]) * w;
            p[i + 1] = (e[1] * x + e[5] * y + e[9] * z + e[13]) * w;
            p[i + 2] = (e[2] * x + e[6] * y + e[10] * z + e[14]) * w;
        }
        const n = this.normals;
        if (n) {
            const m = normalMatrix(e);
            for (let i = 0; i < n.length; i += 3) {
                const x = n[i];
                const y = n[i + 1];
                const z = n[i + 2];
                setUnit(n, i, m[0] * x + m[3] * y + m[6] * z, m[1] * x + m[4] * y + m[7] * z, m[2] * x + m[5] * y + m[8] * z);
            }
        }
        return this;
    }

    public translate(x: number, y: number, z: number): this {
        return this.applyMatrix([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
    }

    public scale(x: number, y: number, z: number): this {
        return this.applyMatrix([x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1]);
    }

    public rotateZ(angle: number): this {
        const c = Math.cos(angle);
        const s = Math.sin(angle);
        return this.applyMatrix([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    }

    public rotate(q: Quaternion): this {
        return this.applyMatrix(compose(Vector3.Zero(), q, Vector3.One()));
    }

    /** Moves, turns (Euler XYZ, radians) and scales the geometry, in that composition. */
    public place(pos: Vector3 | [number, number, number], rot?: Quaternion | [number, number, number], scale?: [number, number, number]): this {
        const p = Array.isArray(pos) ? new Vector3(...pos) : pos;
        const q = !rot ? Quaternion.Identity() : Array.isArray(rot) ? euler(rot[0], rot[1], rot[2]) : rot;
        return this.applyMatrix(compose(p, q, scale ? new Vector3(...scale) : Vector3.One()));
    }

    /** One vertex per triangle corner. */
    public toNonIndexed(): Geo {
        const idx = this.index;
        if (!idx) return this;
        const spread = (a: Float32Array | null, size: number): Float32Array | null => {
            if (!a) return null;
            const out = new Float32Array(idx.length * size);
            for (let i = 0; i < idx.length; i++) for (let k = 0; k < size; k++) out[i * size + k] = a[idx[i] * size + k];
            return out;
        };
        return new Geo(spread(this.positions, 3)!, null, spread(this.normals, 3), spread(this.colors, 3));
    }

    /** Smooth normals: each vertex takes the area-weighted sum of its triangles' normals. */
    public computeVertexNormals(): this {
        const p = this.positions;
        const n = new Float32Array(p.length);
        const idx = this.index;
        const tris = idx ? idx.length : this.count;
        for (let i = 0; i < tris; i += 3) {
            const a = (idx ? idx[i] : i) * 3;
            const b = (idx ? idx[i + 1] : i + 1) * 3;
            const c = (idx ? idx[i + 2] : i + 2) * 3;
            // (C - B) x (A - B)
            const cbx = p[c] - p[b];
            const cby = p[c + 1] - p[b + 1];
            const cbz = p[c + 2] - p[b + 2];
            const abx = p[a] - p[b];
            const aby = p[a + 1] - p[b + 1];
            const abz = p[a + 2] - p[b + 2];
            const x = cby * abz - cbz * aby;
            const y = cbz * abx - cbx * abz;
            const z = cbx * aby - cby * abx;
            if (idx) {
                // read all three corners before writing any: a degenerate triangle (two corners
                // welded into one vertex) adds its normal once, not twice
                const na = [n[a] + x, n[a + 1] + y, n[a + 2] + z];
                const nb = [n[b] + x, n[b + 1] + y, n[b + 2] + z];
                const nc = [n[c] + x, n[c + 1] + y, n[c + 2] + z];
                n.set(na, a);
                n.set(nb, b);
                n.set(nc, c);
            } else {
                for (const v of [a, b, c]) {
                    n[v] = x;
                    n[v + 1] = y;
                    n[v + 2] = z;
                }
            }
        }
        for (let i = 0; i < n.length; i += 3) setUnit(n, i, n[i], n[i + 1], n[i + 2]);
        this.normals = n;
        return this;
    }

    /** Vertex colours from a painter called with each vertex position. */
    public paint(color: (p: Vector3) => Color3): this {
        const p = this.positions;
        const out = new Float32Array(p.length);
        const v = new Vector3();
        for (let i = 0; i < p.length; i += 3) {
            v.set(p[i], p[i + 1], p[i + 2]);
            const c = color(v);
            out[i] = c.r;
            out[i + 1] = c.g;
            out[i + 2] = c.b;
        }
        this.colors = out;
        return this;
    }
}

/** Writes (x, y, z) scaled to unit length (left alone if zero). */
function setUnit(a: Float32Array, i: number, x: number, y: number, z: number): void {
    const s = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
    a[i] = x * s;
    a[i + 1] = y * s;
    a[i + 2] = z * s;
}

/** The inverse transpose of the matrix's upper 3x3 (column-major 3x3). */
function normalMatrix(me: Mat4): number[] {
    const n11 = me[0];
    const n21 = me[1];
    const n31 = me[2];
    const n12 = me[4];
    const n22 = me[5];
    const n32 = me[6];
    const n13 = me[8];
    const n23 = me[9];
    const n33 = me[10];
    const t11 = n33 * n22 - n32 * n23;
    const t12 = n32 * n13 - n33 * n12;
    const t13 = n23 * n12 - n22 * n13;
    const det = n11 * t11 + n21 * t12 + n31 * t13;
    if (det === 0) return [0, 0, 0, 0, 0, 0, 0, 0, 0];
    const d = 1 / det;
    // the inverse, then transposed
    const inv = [t11 * d, (n31 * n23 - n33 * n21) * d, (n32 * n21 - n31 * n22) * d, t12 * d, (n33 * n11 - n31 * n13) * d, (n31 * n12 - n32 * n11) * d, t13 * d, (n21 * n13 - n23 * n11) * d, (n22 * n11 - n21 * n12) * d];
    return [inv[0], inv[3], inv[6], inv[1], inv[4], inv[7], inv[2], inv[5], inv[8]];
}

/** Translation, rotation and scale as one matrix (scale first, then rotation, then translation). */
export function compose(p: Vector3, q: Quaternion, s: Vector3): Mat4 {
    const { x, y, z, w } = q;
    const x2 = x + x;
    const y2 = y + y;
    const z2 = z + z;
    const xx = x * x2;
    const xy = x * y2;
    const xz = x * z2;
    const yy = y * y2;
    const yz = y * z2;
    const zz = z * z2;
    const wx = w * x2;
    const wy = w * y2;
    const wz = w * z2;
    return [
        (1 - (yy + zz)) * s.x,
        (xy + wz) * s.x,
        (xz - wy) * s.x,
        0,
        (xy - wz) * s.y,
        (1 - (xx + zz)) * s.y,
        (yz + wx) * s.y,
        0,
        (xz + wy) * s.z,
        (yz - wx) * s.z,
        (1 - (xx + yy)) * s.z,
        0,
        p.x,
        p.y,
        p.z,
        1,
    ];
}

// ------------------------------------------------------------------ rotations

/** Euler angles (radians) to a quaternion: XYZ order (the default) or YXZ (yaw, pitch, roll). */
export function euler(x: number, y: number, z: number, order: "XYZ" | "YXZ" = "XYZ"): Quaternion {
    const c1 = Math.cos(x / 2);
    const c2 = Math.cos(y / 2);
    const c3 = Math.cos(z / 2);
    const s1 = Math.sin(x / 2);
    const s2 = Math.sin(y / 2);
    const s3 = Math.sin(z / 2);
    return order === "XYZ"
        ? new Quaternion(s1 * c2 * c3 + c1 * s2 * s3, c1 * s2 * c3 - s1 * c2 * s3, c1 * c2 * s3 + s1 * s2 * c3, c1 * c2 * c3 - s1 * s2 * s3)
        : new Quaternion(s1 * c2 * c3 + c1 * s2 * s3, c1 * s2 * c3 - s1 * c2 * s3, c1 * c2 * s3 - s1 * s2 * c3, c1 * c2 * c3 + s1 * s2 * s3);
}

/** The shortest rotation taking unit vector `from` onto unit vector `to`. */
export function fromTo(from: Vector3, to: Vector3): Quaternion {
    let r = from.x * to.x + from.y * to.y + from.z * to.z + 1;
    let q: [number, number, number, number];
    if (r < 1e-8) {
        // opposite: any perpendicular axis
        r = 0;
        q = Math.abs(from.x) > Math.abs(from.z) ? [-from.y, from.x, 0, r] : [0, -from.z, from.y, r];
    } else q = [from.y * to.z - from.z * to.y, from.z * to.x - from.x * to.z, from.x * to.y - from.y * to.x, r];
    const l = Math.sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3]);
    if (l === 0) return Quaternion.Identity();
    const k = 1 / l;
    return new Quaternion(q[0] * k, q[1] * k, q[2] * k, q[3] * k);
}

// ------------------------------------------------------------------ welding and merging

/**
 * Welds vertices whose every attribute (position, colour, normal) matches to `tolerance`, and
 * returns the indexed result. Vertices keep the order they are first met in.
 */
export function mergeVertices(g: Geo, tolerance = 1e-4): Geo {
    tolerance = Math.max(tolerance, Number.EPSILON);
    const exponent = Math.log10(1 / tolerance);
    const mult = Math.pow(10, exponent);
    const add = tolerance * 0.5 * mult;
    const attrs = [g.positions, g.colors, g.normals].filter((a): a is Float32Array => !!a);
    const idx = g.index;
    const n = idx ? idx.length : g.count;
    const seen = new Map<string, number>();
    const source: number[] = [];
    const out = new Uint32Array(n);
    for (let i = 0; i < n; i++) {
        const v = idx ? idx[i] : i;
        let hash = "";
        for (const a of attrs) for (let k = 0; k < 3; k++) hash += `${Math.trunc(a[v * 3 + k] * mult + add)},`;
        let to = seen.get(hash);
        if (to === undefined) {
            to = source.length;
            seen.set(hash, to);
            source.push(v);
        }
        out[i] = to;
    }
    const pick = (a: Float32Array | null): Float32Array | null => {
        if (!a) return null;
        const r = new Float32Array(source.length * 3);
        source.forEach((v, i) => r.set(a.subarray(v * 3, v * 3 + 3), i * 3));
        return r;
    };
    return new Geo(pick(g.positions)!, out, pick(g.normals), pick(g.colors));
}

/** Joins geometries that carry the same attributes. Keep shared indices through skinning. */
export function mergeGeometries(list: Geo[]): Geo {
    const join = (get: (g: Geo) => Float32Array | null): Float32Array | null => {
        if (!get(list[0])) return null;
        const out = new Float32Array(list.reduce((s, g) => s + get(g)!.length, 0));
        let at = 0;
        for (const g of list) {
            const a = get(g);
            if (!a) throw new Error("mergeGeometries: the pieces must have the same attributes");
            out.set(a, at);
            at += a.length;
        }
        return out;
    };
    const indices = new Uint32Array(list.reduce((n, g) => n + (g.index?.length ?? g.count), 0));
    let at = 0;
    let base = 0;
    for (const g of list) {
        const count = g.index?.length ?? g.count;
        for (let i = 0; i < count; i++) indices[at++] = base + (g.index ? g.index[i] : i);
        base += g.count;
    }
    return new Geo(join((g) => g.positions)!, indices, join((g) => g.normals), join((g) => g.colors));
}

// ------------------------------------------------------------------ generators

/** A UV sphere (the poles are single triangles fans), radius r. */
export function sphere(r: number, widthSegments: number, heightSegments: number): Geo {
    widthSegments = Math.max(3, Math.floor(widthSegments));
    heightSegments = Math.max(2, Math.floor(heightSegments));
    const pos: number[] = [];
    const nrm: number[] = [];
    const idx: number[] = [];
    const grid: number[][] = [];
    let index = 0;
    const v = new Vector3();
    for (let iy = 0; iy <= heightSegments; iy++) {
        const row: number[] = [];
        const theta = (iy / heightSegments) * Math.PI;
        const y = r * Math.cos(theta);
        const ring = Math.sqrt(r * r - y * y);
        for (let ix = 0; ix <= widthSegments; ix++) {
            const phi = (ix / widthSegments) * Math.PI * 2;
            v.set(-ring * Math.cos(phi), y, ring * Math.sin(phi));
            pos.push(v.x, v.y, v.z);
            pushUnit(nrm, v.x, v.y, v.z);
            row.push(index++);
        }
        grid.push(row);
    }
    for (let iy = 0; iy < heightSegments; iy++) {
        for (let ix = 0; ix < widthSegments; ix++) {
            const a = grid[iy][ix + 1];
            const b = grid[iy][ix];
            const c = grid[iy + 1][ix];
            const d = grid[iy + 1][ix + 1];
            if (iy !== 0) idx.push(a, b, d);
            if (iy !== heightSegments - 1) idx.push(b, c, d);
        }
    }
    return withNormals(pos, idx, nrm);
}

/** A capsule along Y: radius r, `length` of straight side between the two hemispheres. */
export function capsule(r: number, length: number, capSegments = 4, radialSegments = 8): Geo {
    length = Math.max(0, length);
    capSegments = Math.max(1, Math.floor(capSegments));
    radialSegments = Math.max(3, Math.floor(radialSegments));
    const half = length / 2;
    const rows = capSegments * 2 + 1;
    const perRow = radialSegments + 1;
    const pos: number[] = [];
    const nrm: number[] = [];
    const idx: number[] = [];
    for (let iy = 0; iy <= rows; iy++) {
        let y = 0;
        let ring = 0;
        let ny = 0;
        if (iy <= capSegments) {
            const a = ((iy / capSegments) * Math.PI) / 2;
            y = -half - r * Math.cos(a);
            ring = r * Math.sin(a);
            ny = -r * Math.cos(a);
        } else if (iy <= capSegments + 1) {
            y = -half + (iy - capSegments) * length;
            ring = r;
        } else {
            const a = (((iy - capSegments - 1) / capSegments) * Math.PI) / 2;
            y = half + r * Math.sin(a);
            ring = r * Math.cos(a);
            ny = r * Math.sin(a);
        }
        for (let ix = 0; ix <= radialSegments; ix++) {
            const theta = (ix / radialSegments) * Math.PI * 2;
            const s = Math.sin(theta);
            const c = Math.cos(theta);
            pos.push(-ring * c, y, ring * s);
            pushUnit(nrm, -ring * c, ny, ring * s);
        }
        if (iy > 0) {
            const prev = (iy - 1) * perRow;
            for (let ix = 0; ix < radialSegments; ix++) {
                const i1 = prev + ix;
                const i2 = prev + ix + 1;
                const i3 = iy * perRow + ix;
                const i4 = iy * perRow + ix + 1;
                idx.push(i1, i2, i3, i2, i4, i3);
            }
        }
    }
    return withNormals(pos, idx, nrm);
}

/** A torus in the XY plane: ring radius, tube radius, an `arc` of it (radians) from +X. */
export function torus(radius: number, tube: number, radialSegments: number, tubularSegments: number, arc = Math.PI * 2): Geo {
    radialSegments = Math.floor(radialSegments);
    tubularSegments = Math.floor(tubularSegments);
    const pos: number[] = [];
    const nrm: number[] = [];
    const idx: number[] = [];
    for (let j = 0; j <= radialSegments; j++) {
        const v = (j / radialSegments) * Math.PI * 2;
        for (let i = 0; i <= tubularSegments; i++) {
            const u = (i / tubularSegments) * arc;
            const x = (radius + tube * Math.cos(v)) * Math.cos(u);
            const y = (radius + tube * Math.cos(v)) * Math.sin(u);
            const z = tube * Math.sin(v);
            pos.push(x, y, z);
            pushUnit(nrm, x - radius * Math.cos(u), y - radius * Math.sin(u), z);
        }
    }
    for (let j = 1; j <= radialSegments; j++) {
        for (let i = 1; i <= tubularSegments; i++) {
            const a = (tubularSegments + 1) * j + i - 1;
            const b = (tubularSegments + 1) * (j - 1) + i - 1;
            const c = (tubularSegments + 1) * (j - 1) + i;
            const d = (tubularSegments + 1) * j + i;
            idx.push(a, b, d, b, c, d);
        }
    }
    return withNormals(pos, idx, nrm);
}

/** A cone along Y (point up), base radius r, closed at the base. */
export function cone(r: number, height: number, radialSegments: number): Geo {
    radialSegments = Math.floor(radialSegments);
    const half = height / 2;
    const slope = r / height;
    const pos: number[] = [];
    const nrm: number[] = [];
    const idx: number[] = [];
    // the sides: the apex row (radius 0) and the base row
    for (let y = 0; y <= 1; y++) {
        const ring = y * r;
        for (let x = 0; x <= radialSegments; x++) {
            const theta = (x / radialSegments) * Math.PI * 2;
            const s = Math.sin(theta);
            const c = Math.cos(theta);
            pos.push(ring * s, -y * height + half, ring * c);
            pushUnit(nrm, s, slope, c);
        }
    }
    for (let x = 0; x < radialSegments; x++) idx.push(radialSegments + 1 + x, radialSegments + 2 + x, x + 1);
    // the base cap: a centre per segment, then the rim
    const centre = pos.length / 3;
    for (let x = 1; x <= radialSegments; x++) {
        pos.push(0, -half, 0);
        nrm.push(0, -1, 0);
    }
    const rim = pos.length / 3;
    for (let x = 0; x <= radialSegments; x++) {
        const theta = (x / radialSegments) * Math.PI * 2;
        pos.push(r * Math.sin(theta), -half, r * Math.cos(theta));
        nrm.push(0, -1, 0);
    }
    for (let x = 0; x < radialSegments; x++) idx.push(rim + x + 1, rim + x, centre + x);
    return withNormals(pos, idx, nrm);
}

/** A flat disc (or sector from thetaStart over thetaLength) in the XY plane, facing +Z. */
export function circle(r: number, segments: number, thetaStart = 0, thetaLength = Math.PI * 2): Geo {
    segments = Math.max(3, segments);
    const pos: number[] = [0, 0, 0];
    const nrm: number[] = [0, 0, 1];
    const idx: number[] = [];
    for (let s = 0; s <= segments; s++) {
        const a = thetaStart + (s / segments) * thetaLength;
        pos.push(r * Math.cos(a), r * Math.sin(a), 0);
        nrm.push(0, 0, 1);
    }
    for (let i = 1; i <= segments; i++) idx.push(i, i + 1, 0);
    return withNormals(pos, idx, nrm);
}

/** A box centred on the origin, each face a grid of `seg` x `seg` quads with flat normals. */
export function box(width: number, height: number, depth: number, seg: number): Geo {
    seg = Math.floor(seg);
    const pos: number[] = [];
    const nrm: number[] = [];
    const idx: number[] = [];
    let base = 0;
    type Axis = 0 | 1 | 2;
    const plane = (u: Axis, v: Axis, w: Axis, udir: number, vdir: number, pw: number, ph: number, pd: number): void => {
        const sw = pw / seg;
        const sh = ph / seg;
        const v3 = [0, 0, 0];
        for (let iy = 0; iy <= seg; iy++) {
            const y = iy * sh - ph / 2;
            for (let ix = 0; ix <= seg; ix++) {
                const x = ix * sw - pw / 2;
                v3[u] = x * udir;
                v3[v] = y * vdir;
                v3[w] = pd / 2;
                pos.push(v3[0], v3[1], v3[2]);
                v3[u] = 0;
                v3[v] = 0;
                v3[w] = pd > 0 ? 1 : -1;
                nrm.push(v3[0], v3[1], v3[2]);
            }
        }
        const row = seg + 1;
        for (let iy = 0; iy < seg; iy++) {
            for (let ix = 0; ix < seg; ix++) {
                const a = base + ix + row * iy;
                const b = base + ix + row * (iy + 1);
                const c = base + ix + 1 + row * (iy + 1);
                const d = base + ix + 1 + row * iy;
                idx.push(a, b, d, b, c, d);
            }
        }
        base += row * row;
    };
    plane(2, 1, 0, -1, -1, depth, height, width);
    plane(2, 1, 0, 1, -1, depth, height, -width);
    plane(0, 2, 1, 1, 1, width, depth, height);
    plane(0, 2, 1, 1, -1, width, depth, -height);
    plane(0, 1, 2, 1, -1, width, height, depth);
    plane(0, 1, 2, -1, -1, width, height, -depth);
    return withNormals(pos, idx, nrm);
}

function pushUnit(out: number[], x: number, y: number, z: number): void {
    const s = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
    out.push(x * s, y * s, z * s);
}

function withNormals(pos: number[], idx: number[], nrm: number[]): Geo {
    return new Geo(new Float32Array(pos), new Uint32Array(idx), new Float32Array(nrm));
}

// ------------------------------------------------------------------ curves

/** A curve over t in 0..1. */
export interface Curve {
    point(t: number): Vector3;
}

/** The unit tangent at t, by a small central difference (clamped to the ends). */
export function tangent(curve: Curve, t: number, out: Vector3): Vector3 {
    const delta = 0.0001;
    const a = curve.point(Math.max(0, t - delta));
    const b = curve.point(Math.min(1, t + delta));
    out.set(b.x - a.x, b.y - a.y, b.z - a.z);
    const s = 1 / (out.length() || 1);
    return out.set(out.x * s, out.y * s, out.z * s);
}

/** A quadratic Bezier from p0 to p2 pulled toward p1. */
export function bezier(p0: Vector3, p1: Vector3, p2: Vector3): Curve {
    const q = (t: number, a: number, b: number, c: number): number => {
        const k = 1 - t;
        return k * k * a + 2 * (1 - t) * t * b + t * t * c;
    };
    return { point: (t) => new Vector3(q(t, p0.x, p1.x, p2.x), q(t, p0.y, p1.y, p2.y), q(t, p0.z, p1.z, p2.z)) };
}

/** An open centripetal Catmull-Rom spline through the points. */
export function catmullRom(points: Vector3[]): Curve {
    const l = points.length;
    const poly = (x0: number, x1: number, x2: number, x3: number, dt0: number, dt1: number, dt2: number, t: number): number => {
        let t1 = (x1 - x0) / dt0 - (x2 - x0) / (dt0 + dt1) + (x2 - x1) / dt1;
        let t2 = (x2 - x1) / dt1 - (x3 - x1) / (dt1 + dt2) + (x3 - x2) / dt2;
        t1 *= dt1;
        t2 *= dt1;
        const c2 = -3 * x1 + 3 * x2 - 2 * t1 - t2;
        const c3 = 2 * x1 - 2 * x2 + t1 + t2;
        const tt = t * t;
        const ttt = tt * t;
        return x1 + t1 * t + c2 * tt + c3 * ttt;
    };
    const d2 = (a: Vector3, b: Vector3): number => {
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        const dz = a.z - b.z;
        return dx * dx + dy * dy + dz * dz;
    };
    return {
        point: (t) => {
            const p = (l - 1) * t;
            let i = Math.floor(p);
            let w = p - i;
            if (w === 0 && i === l - 1) {
                i = l - 2;
                w = 1;
            }
            const p0 = i > 0 ? points[i - 1] : points[0].subtract(points[1]).addInPlace(points[0]);
            const p1 = points[i];
            const p2 = points[i + 1];
            const p3 = i + 2 < l ? points[i + 2] : points[l - 1].subtract(points[l - 2]).addInPlace(points[l - 1]);
            let dt0 = Math.pow(d2(p0, p1), 0.25);
            let dt1 = Math.pow(d2(p1, p2), 0.25);
            let dt2 = Math.pow(d2(p2, p3), 0.25);
            if (dt1 < 1e-4) dt1 = 1.0;
            if (dt0 < 1e-4) dt0 = dt1;
            if (dt2 < 1e-4) dt2 = dt1;
            return new Vector3(poly(p0.x, p1.x, p2.x, p3.x, dt0, dt1, dt2, w), poly(p0.y, p1.y, p2.y, p3.y, dt0, dt1, dt2, w), poly(p0.z, p1.z, p2.z, p3.z, dt0, dt1, dt2, w));
        },
    };
}

// ------------------------------------------------------------------ the authored tree

/**
 * How a part is shaded: vertex colours (`vc`, or `skin` for the face and head), a flat painted-on
 * colour (`flat`: eyes, brows, mouths) or unlit (`unlit`: the glints in the eyes).
 */
export type PartMaterial = { kind: "vc" } | { kind: "skin" } | { kind: "flat"; color: Color3 } | { kind: "unlit"; color: Color3 };

/** A node of the authored character: a transform, and on the visible ones a mesh. */
export class Part {
    public readonly position = Vector3.Zero();
    public readonly rotationQuaternion = Quaternion.Identity();
    public readonly scaling = Vector3.One();
    public visible = true;
    public readonly children: Part[] = [];
    public readonly userData: Record<string, unknown> = {};

    constructor(
        public name = "",
        public geo: Geo | null = null,
        public material: PartMaterial | null = null
    ) {}

    public add(...parts: Part[]): this {
        this.children.push(...parts);
        return this;
    }

    /** Sets the rotation from Euler angles (XYZ, radians). */
    public turn(x: number, y: number, z: number): this {
        this.rotationQuaternion.copyFrom(euler(x, y, z));
        return this;
    }
}
