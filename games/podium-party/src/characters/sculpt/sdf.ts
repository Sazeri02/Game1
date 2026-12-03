/**
 * Signed-distance sculpting kit.
 *
 * Athletes' bodies, hands and shoes are sculpted as smooth unions of a few analytic shapes
 * (ellipsoids, tapered capsules, rounded boxes) and polygonised with surface nets
 * (surfaceNets.ts). Each primitive carries a region label so the mesher can tell which part
 * of the body a vertex belongs to (used for skin weights and kit painting).
 */

export type Vec3 = [number, number, number];

// Plain numbers (not an enum) keep the hot distance loop free of property lookups.
export const PrimType = { Ellipsoid: 0, RoundCone: 1, RoundBox: 2 } as const;
type PrimTypeId = 0 | 1 | 2;
const ELLIPSOID = 0;
const ROUNDCONE = 1;
const ROUNDBOX = 2;

export interface Prim {
    type: PrimTypeId;
    /** Centre (ellipsoid, box) or start point (round cone). */
    a: Vec3;
    /** End point (round cone). */
    b: Vec3;
    /** Radii (ellipsoid) or half extents (box). */
    r: Vec3;
    /** Radius at `a` (round cone) or corner radius (box). */
    r1: number;
    /** Radius at `b` (round cone). */
    r2: number;
    /** Smooth-union radius used when this primitive joins the shapes before it. */
    k: number;
    /** Free label (body region) carried to the mesher. */
    region: number;
    /** Subtract instead of union (smooth subtraction with radius k). */
    cut?: boolean;
    // ---- precomputed (see prepare) ----
    _ba?: Vec3;
    _l2?: number;
    _rr?: number;
    _a2?: number;
    _il2?: number;
    /** Axis-aligned bounds (min xyz, max xyz) for culling. */
    _box?: Float64Array;
}

export function ellipsoid(c: Vec3, r: Vec3, k: number, region: number): Prim {
    return { type: ELLIPSOID, a: c, b: c, r, r1: 0, r2: 0, k, region };
}

export function roundCone(a: Vec3, b: Vec3, r1: number, r2: number, k: number, region: number): Prim {
    return { type: ROUNDCONE, a, b, r: [0, 0, 0], r1, r2, k, region };
}

export function roundBox(c: Vec3, half: Vec3, radius: number, k: number, region: number): Prim {
    return { type: ROUNDBOX, a: c, b: c, r: half, r1: radius, r2: 0, k, region };
}

/** Precomputes per-primitive constants. Call once before evaluating. */
export function prepare(prims: Prim[]): Prim[] {
    for (const p of prims) {
        const [lo, hi] = bounds([p], 0);
        p._box = new Float64Array([lo[0], lo[1], lo[2], hi[0], hi[1], hi[2]]);
        if (p.type === ROUNDCONE) {
            const ba: Vec3 = [p.b[0] - p.a[0], p.b[1] - p.a[1], p.b[2] - p.a[2]];
            const l2 = ba[0] * ba[0] + ba[1] * ba[1] + ba[2] * ba[2];
            const rr = p.r1 - p.r2;
            p._ba = ba;
            p._l2 = l2;
            p._rr = rr;
            p._a2 = l2 - rr * rr;
            p._il2 = 1 / l2;
        }
    }
    return prims;
}

/** Distance to one primitive. */
export function primDist(p: Prim, x: number, y: number, z: number): number {
    switch (p.type) {
        case ELLIPSOID: {
            const px = x - p.a[0];
            const py = y - p.a[1];
            const pz = z - p.a[2];
            const rx = p.r[0];
            const ry = p.r[1];
            const rz = p.r[2];
            const k0 = Math.sqrt((px * px) / (rx * rx) + (py * py) / (ry * ry) + (pz * pz) / (rz * rz));
            const k1 = Math.sqrt((px * px) / (rx * rx * rx * rx) + (py * py) / (ry * ry * ry * ry) + (pz * pz) / (rz * rz * rz * rz));
            return k1 < 1e-9 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
        }
        case ROUNDCONE: {
            // Inigo Quilez's exact round cone (capsule with two radii)
            const ba = p._ba!;
            const l2 = p._l2!;
            const rr = p._rr!;
            const a2 = p._a2!;
            const il2 = p._il2!;
            const pax = x - p.a[0];
            const pay = y - p.a[1];
            const paz = z - p.a[2];
            const yv = pax * ba[0] + pay * ba[1] + paz * ba[2];
            const zv = yv - l2;
            const qx = pax * l2 - ba[0] * yv;
            const qy = pay * l2 - ba[1] * yv;
            const qz = paz * l2 - ba[2] * yv;
            const x2 = qx * qx + qy * qy + qz * qz;
            const y2 = yv * yv * l2;
            const z2 = zv * zv * l2;
            const kk = Math.sign(rr) * rr * rr * x2;
            if (Math.sign(zv) * a2 * z2 > kk) return Math.sqrt(x2 + z2) * il2 - p.r2;
            if (Math.sign(yv) * a2 * y2 < kk) return Math.sqrt(x2 + y2) * il2 - p.r1;
            return (Math.sqrt(x2 * a2 * il2) + yv * rr) * il2 - p.r1;
        }
        case ROUNDBOX: {
            const r = p.r1;
            const qx = Math.abs(x - p.a[0]) - p.r[0] + r;
            const qy = Math.abs(y - p.a[1]) - p.r[1] + r;
            const qz = Math.abs(z - p.a[2]) - p.r[2] + r;
            const ox = Math.max(qx, 0);
            const oy = Math.max(qy, 0);
            const oz = Math.max(qz, 0);
            return Math.sqrt(ox * ox + oy * oy + oz * oz) + Math.min(Math.max(qx, qy, qz), 0) - r;
        }
    }
    return 1e9;
}

/** Polynomial smooth minimum. */
export function smin(a: number, b: number, k: number): number {
    if (k <= 0) return Math.min(a, b);
    const h = Math.max(k - Math.abs(a - b), 0) / k;
    return Math.min(a, b) - h * h * k * 0.25;
}

/** Polynomial smooth maximum (for subtraction). */
export function smax(a: number, b: number, k: number): number {
    return -smin(-a, -b, k);
}

/** Lower bound of the distance from (x, y, z) to anything inside an axis-aligned box. */
export function boxDist(b: ArrayLike<number>, x: number, y: number, z: number): number {
    const dx = Math.max(b[0] - x, 0, x - b[3]);
    const dy = Math.max(b[1] - y, 0, y - b[4]);
    const dz = Math.max(b[2] - z, 0, z - b[5]);
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

/**
 * Smooth union of a list of primitives (each joining with its own radius), skipping any
 * primitive whose bounding box is too far away to change the result.
 */
export function unionDist(prims: Prim[], x: number, y: number, z: number): number {
    let d = primDist(prims[0], x, y, z);
    for (let i = 1; i < prims.length; i++) {
        const p = prims[i];
        if (boxDist(p._box!, x, y, z) >= d + p.k) continue;
        d = smin(d, primDist(p, x, y, z), p.k);
    }
    return d;
}

/** Distance to the smooth union of all primitives. */
export function fieldDist(prims: Prim[], x: number, y: number, z: number): number {
    let d = 1e9;
    for (let i = 0; i < prims.length; i++) {
        const p = prims[i];
        const di = primDist(p, x, y, z);
        d = p.cut ? smax(d, -di, p.k) : i === 0 ? di : smin(d, di, p.k);
    }
    return d;
}

/** Bounding box (min, max) of the primitives, padded by `pad`. */
export function bounds(prims: Prim[], pad: number): [Vec3, Vec3] {
    const lo: Vec3 = [1e9, 1e9, 1e9];
    const hi: Vec3 = [-1e9, -1e9, -1e9];
    const grow = (c: Vec3, r: Vec3) => {
        for (let i = 0; i < 3; i++) {
            lo[i] = Math.min(lo[i], c[i] - r[i]);
            hi[i] = Math.max(hi[i], c[i] + r[i]);
        }
    };
    for (const p of prims) {
        if (p.cut) continue;
        if (p.type === ELLIPSOID || p.type === ROUNDBOX) grow(p.a, p.r);
        else {
            grow(p.a, [p.r1, p.r1, p.r1]);
            grow(p.b, [p.r2, p.r2, p.r2]);
        }
    }
    for (let i = 0; i < 3; i++) {
        lo[i] -= pad;
        hi[i] += pad;
    }
    return [lo, hi];
}
