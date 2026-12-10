/**
 * Character authoring.
 *
 * Builds a stylised "chibi" athlete's head (the sculpted head and face, hair, swim cap and
 * goggles, headwear, eyewear, eyes, brows and mouths) and skeleton as a tree of kit
 * {@link Part}s (./kit.ts): named nodes with a transform, the visible ones carrying
 * vertex-coloured geometry. The bridge (./bridge.ts) turns the tree into Babylon nodes and
 * meshes at runtime. The torso, neck and limbs are not built here: the body is one sculpted,
 * skinned surface (./sculpt/body.ts).
 */
import { Color3, Vector3 } from "../engine/babylon";
import type { Appearance } from "./appearance";
import { box, bezier, capsule as capsuleGeo, catmullRom, circle, cone, euler, fromTo, Geo, mergeGeometries, mergeVertices, Part, sphere, tangent, torus, type Curve, type PartMaterial } from "./kit";
import { sculptHead } from "./sculpt/head";
import { BODY, JOINT_NAMES, JOINT_PARENT, MOUTH_VARIANTS, type FaceNodeName, type JointName } from "./rig";

type ColorFn = (p: Vector3) => Color3;
type Paint = string | Color3 | ColorFn;

/** An sRGB hex colour (#rrggbb, or the #rgb shorthand), used as-is by the toon materials. */
function col(hex: string): Color3 {
    if (hex.length === 4) {
        const k = (i: number) => parseInt(hex.charAt(i), 16) / 15;
        return new Color3(k(1), k(2), k(3));
    }
    return Color3.FromHexString(hex);
}

function shade(hex: string, f: number): Color3 {
    return col(hex).scale(f);
}

function lerpColor(a: Color3, b: Color3, t: number): Color3 {
    return new Color3(a.r + (b.r - a.r) * t, a.g + (b.g - a.g) * t, a.b + (b.b - a.b) * t);
}

function mix(a: string, b: string, t: number): Color3 {
    return lerpColor(col(a), col(b), t);
}

/** The same colour once both are written as 8-bit hex. */
function sameColor(a: Color3, b: Color3): boolean {
    const hex = (c: Color3) => Math.round(c.r * 255) * 65536 + Math.round(c.g * 255) * 256 + Math.round(c.b * 255);
    return hex(a) === hex(b);
}

// ------------------------------------------------------------------ vector helpers

/** v += d * s (in place). */
function addScaled(v: Vector3, d: Vector3, s: number): Vector3 {
    v.x += d.x * s;
    v.y += d.y * s;
    v.z += d.z * s;
    return v;
}

/** a + (b - a) * t, as a new vector. */
function lerpV(a: Vector3, b: Vector3, t: number): Vector3 {
    return new Vector3(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t);
}

function dot(a: Vector3, b: Vector3): number {
    return a.x * b.x + a.y * b.y + a.z * b.z;
}

/** a x b into `out`. */
function crossInto(out: Vector3, a: Vector3, b: Vector3): Vector3 {
    return out.set(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
}

/** Scales to unit length in place (a zero vector stays zero). */
function unit(v: Vector3): Vector3 {
    const s = 1 / (Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z) || 1);
    return v.set(v.x * s, v.y * s, v.z * s);
}

/** The angle between two directions (radians). */
function angleTo(a: Vector3, b: Vector3): number {
    const den = Math.sqrt(dot(a, a) * dot(b, b));
    if (den === 0) return Math.PI / 2;
    return Math.acos(Math.min(1, Math.max(-1, dot(a, b) / den)));
}

function smoothstep(x: number, min: number, max: number): number {
    if (x <= min) return 0;
    if (x >= max) return 1;
    x = (x - min) / (max - min);
    return x * x * (3 - 2 * x);
}

// ------------------------------------------------------------------ finishing

/** Welds a geometry to smooth, indexed position + normal and paints vertex colours. */
function finish(geo: Geo, paint: Paint): Geo {
    const g = mergeVertices((geo.index ? geo.toNonIndexed() : geo).positionsOnly(), 1e-4).computeVertexNormals();
    const fixed = typeof paint === "function" ? null : typeof paint === "string" ? col(paint) : paint;
    return g.paint(fixed ? () => fixed : (paint as ColorFn));
}

/**
 * Like finish(), but each TRIANGLE takes one colour (sampled at its centroid) while normals stay
 * smooth. Kit stripes then snap to the mesh rows and print crisply instead of smearing between
 * vertices.
 */
function finishCrisp(geo: Geo, paint: ColorFn): Geo {
    const g = mergeVertices((geo.index ? geo.toNonIndexed() : geo).positionsOnly(), 1e-4).computeVertexNormals().toNonIndexed();
    const p = g.positions;
    const colors = new Float32Array(p.length);
    const c = new Vector3();
    for (let i = 0; i < p.length; i += 9) {
        const third = 1 / 3;
        c.set((p[i] + p[i + 3] + p[i + 6]) * third, (p[i + 1] + p[i + 4] + p[i + 7]) * third, (p[i + 2] + p[i + 5] + p[i + 8]) * third);
        const k = paint(c);
        for (let v = 0; v < 3; v++) {
            colors[i + v * 3] = k.r;
            colors[i + v * 3 + 1] = k.g;
            colors[i + v * 3 + 2] = k.b;
        }
    }
    g.colors = colors;
    return g;
}

/**
 * The sculpted head (./sculpt/head.ts) as a vertex-coloured geometry: skin with a soft blush
 * on the cheeks and a warmer nose tip. The lower face's normals lean forward, the trick
 * cel-shaded games use so a face stays clean and lit instead of growing a shadow "beard"
 * under the chin.
 */
function sculptedHead(R: number, centre: Vector3, skin: string): Geo {
    const h = sculptHead(R);
    const n = h.positions.length / 3;
    const pos = new Float32Array(n * 3);
    const nrm = new Float32Array(n * 3);
    const colors = new Float32Array(n * 3);
    const base = col(skin);
    const blush = mix(skin, "#ee5f5a", 0.42);
    const nose = mix(skin, "#e07f6a", 0.22);
    const c = new Color3();
    const lerpTo = (to: Color3, t: number) => {
        c.r += (to.r - c.r) * t;
        c.g += (to.g - c.g) * t;
        c.b += (to.b - c.b) * t;
    };
    for (let i = 0; i < n; i++) {
        const x = h.positions[i * 3];
        const y = h.positions[i * 3 + 1];
        const z = h.positions[i * 3 + 2];
        pos[i * 3] = x + centre.x;
        pos[i * 3 + 1] = y + centre.y;
        pos[i * 3 + 2] = z + centre.z;
        const nx = h.normals[i * 3];
        let ny = h.normals[i * 3 + 1];
        let nz = h.normals[i * 3 + 2];
        // the face: front-facing and below the brow
        const front = Math.max(0, Math.min(1, (z / R - 0.25) / 0.45)) * Math.max(0, Math.min(1, (0.25 - y / R) / 0.4));
        ny += front * 0.55;
        nz += front * 0.75;
        const nl = Math.hypot(nx, ny, nz);
        nrm[i * 3] = nx / nl;
        nrm[i * 3 + 1] = ny / nl;
        nrm[i * 3 + 2] = nz / nl;
        c.copyFrom(base);
        for (const ch of h.cheeks) {
            const d2 = (x - ch[0]) ** 2 / (0.2 * R) ** 2 + (y - ch[1]) ** 2 / (0.13 * R) ** 2 + (z - ch[2]) ** 2 / (0.2 * R) ** 2;
            const t = Math.exp(-d2 * 1.3);
            if (t > 0.01) lerpTo(blush, t);
        }
        const dn = Math.hypot(x - h.nose[0], y - h.nose[1], z - h.nose[2]) / (0.13 * R);
        if (dn < 1) lerpTo(nose, (1 - dn) * (1 - dn));
        colors[i * 3] = c.r;
        colors[i * 3 + 1] = c.g;
        colors[i * 3 + 2] = c.b;
    }
    return new Geo(pos, h.indices, nrm, colors);
}

function ellipsoid(rx: number, ry: number, rz: number, w = 18, h = 12): Geo {
    return sphere(1, w, h).scale(rx, ry, rz);
}

function capsule(r: number, len: number, radial = 12, cap = 5): Geo {
    return capsuleGeo(r, len, cap, radial);
}

/** A box whose edges are rounded with the given radius (the faces keep their flat normals). */
function roundedBox(w: number, h: number, d: number, r: number, seg = 6): Geo {
    const g = box(w, h, d, seg);
    const pos = g.positions;
    const ix = w / 2 - r;
    const iy = h / 2 - r;
    const iz = d / 2 - r;
    const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
    for (let i = 0; i < pos.length; i += 3) {
        const px = pos[i];
        const py = pos[i + 1];
        const pz = pos[i + 2];
        const cx = clamp(px, -ix, ix);
        const cy = clamp(py, -iy, iy);
        const cz = clamp(pz, -iz, iz);
        let nx = px - cx;
        let ny = py - cy;
        let nz = pz - cz;
        if (nx * nx + ny * ny + nz * nz > 1e-12) {
            const s = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
            nx = nx * s * r;
            ny = ny * s * r;
            nz = nz * s * r;
        }
        pos[i] = cx + nx;
        pos[i + 1] = cy + ny;
        pos[i + 2] = cz + nz;
    }
    return g;
}

/** Flips triangles so their normals point away from `center` (for star-shaped custom shells). */
function orientOutward(geo: Geo, center: Vector3): Geo {
    const p = geo.positions;
    const idx = geo.index!;
    for (let i = 0; i < idx.length; i += 3) {
        const a = idx[i] * 3;
        const b = idx[i + 1] * 3;
        const c = idx[i + 2] * 3;
        const ux = p[b] - p[a];
        const uy = p[b + 1] - p[a + 1];
        const uz = p[b + 2] - p[a + 2];
        const vx = p[c] - p[a];
        const vy = p[c + 1] - p[a + 1];
        const vz = p[c + 2] - p[a + 2];
        const nx = uy * vz - uz * vy;
        const ny = uz * vx - ux * vz;
        const nz = ux * vy - uy * vx;
        const third = 1 / 3;
        const mx = (p[a] + p[b] + p[c]) * third - center.x;
        const my = (p[a + 1] + p[b + 1] + p[c + 1]) * third - center.y;
        const mz = (p[a + 2] + p[b + 2] + p[c + 2]) * third - center.z;
        if (nx * mx + ny * my + nz * mz < 0) {
            const t = idx[i + 1];
            idx[i + 1] = idx[i + 2];
            idx[i + 2] = t;
        }
    }
    return geo;
}

/**
 * Parametric hair shell around the head. `thetaMax(phi)` gives how far down (from the crown)
 * the hair reaches for each azimuth (phi = 0 is the face), `radius(theta, phi)` its radius.
 */
function hairShell(thetaMax: (phi: number) => number, radius: (theta: number, phi: number) => number, segU = 40, segV = 16, rimRadius?: number): Geo {
    const positions: number[] = [];
    const indices: number[] = [];
    for (let v = 0; v <= segV; v++) {
        for (let u = 0; u <= segU; u++) {
            const phi = (u / segU) * Math.PI * 2;
            const tMax = thetaMax(phi);
            const theta = (v / segV) * tMax;
            let r = radius(theta, phi);
            if (rimRadius !== undefined && v >= segV - 2) {
                // big volumes (afro) curl back in so the rim meets the scalp
                r = v === segV ? rimRadius : (r + rimRadius) / 2;
            } else if (v === segV) {
                r *= 0.93; // tuck the edge into the scalp
            }
            positions.push(r * Math.sin(theta) * Math.sin(phi), r * Math.cos(theta), r * Math.sin(theta) * Math.cos(phi));
        }
    }
    const row = segU + 1;
    for (let v = 0; v < segV; v++) {
        for (let u = 0; u < segU; u++) {
            const a = v * row + u;
            const b = a + 1;
            const c = a + row;
            const d = c + 1;
            indices.push(a, c, b, b, c, d);
        }
    }
    return orientOutward(Geo.from(positions, indices), Vector3.Zero());
}

/** Angle distance from the face direction, 0 (front) .. 1 (back). */
function backness(phi: number): number {
    return (1 - Math.cos(phi)) / 2;
}

const VC: PartMaterial = { kind: "vc" };

/** A visible part with the outline and body flags every athlete mesh carries. */
function bodyPart(name: string, geo: Geo, material: PartMaterial = VC): Part {
    const p = new Part(name, geo, material);
    p.userData.outline = true;
    p.userData.body = true;
    return p;
}

export interface BuiltCharacter {
    root: Part;
    joints: Record<JointName, Part>;
    face: Record<FaceNodeName, Part>;
    /** Real measurements of this athlete after build/height scaling. */
    dims: { hipsHeight: number; legLength: number; height: number; shoulderX: number };
}

/** Builds one athlete (scene-free: the bridge makes the Babylon nodes). */
export function buildChibi(app: Appearance): BuiltCharacter {
    const h = app.height;
    const w = 0.92 + app.build * 0.22;

    // ---------------- skeleton ----------------
    const root = new Part("athlete");
    const joints = {} as Record<JointName, Part>;
    const offsets: Record<JointName, [number, number, number]> = {
        hips: [0, BODY.hipsHeight * h, 0],
        spine: [0, BODY.spineOffset * h, 0],
        chest: [0, BODY.chestOffset * h, 0],
        neck: [0, BODY.neckOffset * h, 0],
        head: [0, BODY.headOffset, 0],
        shoulderL: [BODY.shoulderX * w, BODY.shoulderY * h, 0],
        elbowL: [0, -BODY.upperArm * h, 0],
        handL: [0, -BODY.foreArm * h, 0],
        shoulderR: [-BODY.shoulderX * w, BODY.shoulderY * h, 0],
        elbowR: [0, -BODY.upperArm * h, 0],
        handR: [0, -BODY.foreArm * h, 0],
        thighL: [BODY.hipX * w, BODY.hipY * h, 0],
        kneeL: [0, -BODY.thigh * h, 0],
        footL: [0, -BODY.shin * h, 0],
        thighR: [-BODY.hipX * w, BODY.hipY * h, 0],
        kneeR: [0, -BODY.thigh * h, 0],
        footR: [0, -BODY.shin * h, 0],
    };
    for (const name of JOINT_NAMES) {
        const o = new Part(name);
        o.position.set(...offsets[name]);
        joints[name] = o;
        const parent = JOINT_PARENT[name];
        (parent ? joints[parent] : root).add(o);
    }
    // The legs are measured from the ground: make sure the soles touch y = 0.
    const legLength = -(BODY.hipY * h) + BODY.thigh * h + BODY.shin * h + BODY.ankle;
    joints.hips.position.y = legLength;

    const skin = app.skin;

    // ---------------- head ----------------
    const R = BODY.headRadius;
    const HC = new Vector3(0, BODY.headCenter, 0.015);
    // the sculpted head is its own (skin) mesh; hair and headwear are merged into another
    const headSkin = sculptedHead(R, HC, skin);
    const headParts: Geo[] = [];
    // headbands and laurels: off in the pool, under a swim cap
    const headwear: Geo[] = [];

    // ---------------- hair ----------------
    // Every style is a fitted cap with a clean, tucked hairline plus layers of tapered locks:
    // each lock swells off the scalp and thins to a point, its underside a shade darker, so
    // the silhouette reads as cut hair (fringes, feathered sides, spikes, ringlets) in print.
    const hair = app.hair;
    const hairDark = shade(hair, 0.8);
    const hairPaint: ColorFn = (p) => (p.y < HC.y - 0.02 ? hairDark : col(hair));
    const hr = R * 1.06;
    let tailGeo: Geo | null = null;
    let tailAnchor = new Vector3(0, HC.y + 0.12, HC.z - R * 0.95);

    const addHair = (g: Geo) => headParts.push(finish(g, hairPaint));
    // the sculpted head is fuller than a sphere low at the back: caps hug its real surface
    const headShape = sculptHead(R);
    const scalp = (t: number, p: number) => headShape.surface([Math.sin(t) * Math.sin(p), Math.cos(t), Math.sin(t) * Math.cos(p)]);
    const cap = (front: number, side: number, back: number, radFn: (t: number, p: number) => number = () => hr) => {
        const rad = (t: number, p: number) => Math.max(radFn(t, p), scalp(t, p) + 0.014);
        const g = hairShell(
            (phi) => {
                // angle away from the face, 0..2 (front -> side -> back)
                let a = Math.abs(((phi + Math.PI) % (Math.PI * 2)) - Math.PI) / (Math.PI / 2);
                a = Math.min(2, a);
                const sm = (t: number) => t * t * (3 - 2 * t);
                // the nape hairline runs level across the back, dropping just behind the ears
                return (a < 1 ? front + (side - front) * sm(a) : side + (back - side) * sm(Math.min(1, (a - 1) * 1.9))) + fringe(phi);
            },
            rad,
            96,
            22
        );
        g.place(HC.add(new Vector3(0, 0.004, -0.004)));
        addHair(g);
    };
    // Fringe: lowers the hairline over the forehead with soft scallops (no separate blobs)
    let fringeDepth = 0;
    let fringeCount = 7;
    let fringeSkew = 0;
    const fringe = (phi: number) => {
        if (fringeDepth <= 0) return 0;
        const c = Math.cos(phi);
        if (c <= 0) return 0;
        const w = Math.pow(c, 1.5);
        const scallop = 0.55 + 0.45 * Math.cos((phi + fringeSkew * Math.sin(phi)) * fringeCount);
        return fringeDepth * w * scallop;
    };
    /** Unit direction from the head centre: theta from the crown, phi round from the face (+X = left). */
    const sph = (theta: number, phi: number) => new Vector3(Math.sin(theta) * Math.sin(phi), Math.cos(theta), Math.sin(theta) * Math.cos(phi));
    const lockColor = col(hair);
    /**
     * A tapered lock along `curve`: an elliptical section `width` wide (across the scalp) and
     * `thick` deep, swelling a little after the root and closing to a point at the tip. `out(p)`
     * gives the outward direction at a point (thickness axis); the side facing in is darker.
     */
    const taperedLock = (curve: Curve, width: number, thick: number, out: (p: Vector3) => Vector3, widthAxis?: Vector3, segs = 10, radial = 8, dark = hairDark): Geo => {
        const positions: number[] = [];
        const colors: number[] = [];
        const indices: number[] = [];
        const T = new Vector3();
        const W = new Vector3();
        const N = new Vector3();
        for (let i = 0; i <= segs; i++) {
            const t = i / segs;
            const c = curve.point(t);
            tangent(curve, t, T);
            if (widthAxis) unit(addScaled(W.copyFrom(widthAxis), T, -dot(T, widthAxis)));
            else unit(crossInto(W, T, out(c)));
            unit(crossInto(N, W, T));
            const taper = (1 - Math.pow(t, 1.7)) * (0.78 + 0.32 * Math.sin(Math.min(1, t * 1.6) * Math.PI * 0.5));
            const hw = (width / 2) * taper;
            const ht = (thick / 2) * taper;
            for (let k = 0; k < radial; k++) {
                const a = (k / radial) * Math.PI * 2;
                const ca = Math.cos(a);
                const sa = Math.sin(a);
                // a lens-shaped section: flatter on the outside, fuller underneath
                const px = c.x + W.x * hw * ca + N.x * ht * sa;
                const py = c.y + W.y * hw * ca + N.y * ht * sa;
                const pz = c.z + W.z * hw * ca + N.z * ht * sa;
                positions.push(px, py, pz);
                const cc = sa < -0.2 ? dark : lockColor;
                colors.push(cc.r, cc.g, cc.b);
            }
        }
        for (let i = 0; i < segs; i++) {
            for (let k = 0; k < radial; k++) {
                const a = i * radial + k;
                const b = i * radial + ((k + 1) % radial);
                const c2 = a + radial;
                const d = b + radial;
                indices.push(a, c2, b, b, c2, d);
            }
        }
        // the tip ring collapses to a point: weld it so the normals there stay smooth
        return mergeVertices(Geo.from(positions, indices, colors).computeVertexNormals(), 1e-5).computeVertexNormals();
    };
    const outFromHead = (p: Vector3) => unit(p.subtract(HC));
    /** A lock lying on the head from direction d0 to d1 (radii r0 -> r1), tip lifting by `lift`. */
    const surfaceLock = (d0: Vector3, d1: Vector3, width: number, thick: number, r0 = hr * 0.97, r1 = hr * 1.03, lift = 0.0) => {
        d0 = unit(d0.clone());
        d1 = unit(d1.clone());
        const ang = angleTo(d0, d1);
        const rm = (r0 + r1) / 2 / Math.max(0.35, Math.cos(ang / 2));
        const p0 = d0.scale(r0).addInPlace(HC);
        const p2 = d1.scale(r1 + lift).addInPlace(HC);
        const p1 = unit(d0.add(d1)).scaleInPlace(rm).addInPlace(HC);
        headParts.push(taperedLock(bezier(p0, p1, p2), width, thick, outFromHead));
    };
    /** A lock leaving the scalp at `d0` along `sweep` for `len`, bowing outward by `bow`. */
    const freeLock = (d0: Vector3, sweep: Vector3, len: number, width: number, thick: number, bow = 0.25, r0 = hr * 0.9, widthAxis?: Vector3) => {
        d0 = unit(d0.clone());
        sweep = unit(sweep.clone());
        const p0 = d0.scale(r0).addInPlace(HC);
        const p2 = addScaled(p0.clone(), sweep, len);
        const p1 = addScaled(addScaled(p0.clone(), sweep, len * 0.5), d0, len * bow);
        headParts.push(taperedLock(bezier(p0, p1, p2), width, thick, outFromHead, widthAxis));
    };
    /** Down the scalp from (theta, phi): the surface tangent pointing toward the neck. */
    const downAt = (theta: number, phi: number) => new Vector3(Math.cos(theta) * Math.sin(phi), -Math.sin(theta), Math.cos(theta) * Math.cos(phi));
    /** Feathered layers round the sides and back: rows of short locks lying down the scalp. */
    const layers = (rows: [number, number, number][], phiFrom: number, phiTo: number, count: number, width: number, thick: number) => {
        for (const [theta, len, lift] of rows) {
            for (let i = 0; i < count; i++) {
                const k = count === 1 ? 0.5 : i / (count - 1);
                const phi = phiFrom + (phiTo - phiFrom) * k + ((theta * 7.3) % 0.2);
                const d0 = sph(theta, phi);
                const d1 = sph(theta + len, phi + Math.sin(i * 2.1) * 0.06);
                surfaceLock(d0, d1, width, thick, hr * 0.98, hr * 1.02, lift);
            }
        }
    };
    /** Fringe locks over the forehead, swept toward +X by `skew`. */
    const fringeLocks = (count: number, spread: number, theta0: number, theta1: number, width: number, skew = 0.0, lift = 0.012) => {
        for (let i = 0; i < count; i++) {
            const k = count === 1 ? 0 : i / (count - 1) - 0.5;
            const phi = k * spread;
            const d0 = sph(theta0, phi * 0.7);
            const d1 = sph(theta1 - Math.abs(k) * 0.12, phi + skew);
            surfaceLock(d0, d1, width, 0.03, hr * 0.97, hr * 1.04, lift);
        }
    };
    /** A tail made of a bundle of tapered locks hanging from the tail node. */
    const tailBundle = (spec: { x: number; z: number; len: number; width: number; thick: number; swing: number }[], ref: Vector3) => {
        const geos = spec.map((s) => {
            const p0 = new Vector3(s.x * 0.4, 0.02, s.z * 0.4);
            const p1 = new Vector3(s.x * 1.1, -s.len * 0.45, s.z - 0.04);
            const p2 = new Vector3(s.x * 1.25 + s.swing, -s.len, s.z - 0.02);
            return taperedLock(bezier(p0, p1, p2), s.width, s.thick, (p) => {
                const d = p.subtract(ref);
                d.y = 0;
                return unit(d);
            }, undefined, 12, 8);
        });
        tailGeo = mergeGeometries(geos.map((g) => g.toNonIndexed()));
    };

    switch (app.hairStyle) {
        case "crop": {
            // short back and sides, a soft side-swept fringe
            cap(0.95, 1.55, 2.5);
            fringeLocks(7, 1.5, 0.42, 0.8, 0.075, 0.22);
            layers(
                [
                    [0.95, 0.42, 0.006],
                    [1.32, 0.42, 0.004],
                ],
                1.0,
                Math.PI * 2 - 1.0,
                10,
                0.07,
                0.022
            );
            break;
        }
        case "spiky": {
            cap(0.94, 1.5, 2.42);
            // broad, flat locks all raked back over the crown, so the profile reads as combed hair
            // with a sharp back edge (not a ring of thorns); the fringe kicks up off the brow
            const spikes: [number, number, number, number, number][] = [
                // theta, phi, length, width, lift (how much the tip rises off the head)
                [0.62, -0.42, 0.16, 0.12, 0.5],
                [0.6, 0.0, 0.19, 0.13, 0.55],
                [0.62, 0.42, 0.16, 0.12, 0.5],
                [0.3, -0.9, 0.2, 0.13, 0.35],
                [0.22, 0.0, 0.22, 0.14, 0.4],
                [0.3, 0.9, 0.2, 0.13, 0.35],
                [0.55, -1.7, 0.18, 0.12, 0.2],
                [0.55, 1.7, 0.18, 0.12, 0.2],
                [0.5, -2.5, 0.17, 0.12, 0.25],
                [0.5, 2.5, 0.17, 0.12, 0.25],
                [0.55, Math.PI, 0.17, 0.12, 0.3],
                [1.0, -1.5, 0.13, 0.1, 0.05],
                [1.0, 1.5, 0.13, 0.1, 0.05],
                [1.05, -2.4, 0.13, 0.1, 0.1],
                [1.05, 2.4, 0.13, 0.1, 0.1],
            ];
            for (const [theta, phi, len, width, lift] of spikes) {
                const d0 = sph(theta, phi);
                // mostly backwards, a little up (more at the crown), following the side of the head
                const sweep = d0.scale(0.45).addInPlace(new Vector3(0, lift, -0.85));
                freeLock(d0, sweep, len, width, width * 0.42, 0.2, hr * 0.9);
            }
            break;
        }
        case "ponytail": {
            // pulled back off the face: combed locks run from the hairline to the tie
            cap(0.98, 1.55, 2.45);
            tailAnchor = new Vector3(0, HC.y + 0.1, HC.z - R * 1.0);
            const tie = unit(tailAnchor.subtract(HC));
            for (let i = 0; i < 9; i++) {
                const phi = -1.25 + (i / 8) * 2.5;
                surfaceLock(sph(0.92, phi), lerpV(tie, sph(0.9, phi), 0.12), 0.09, 0.022, hr * 0.99, hr * 1.0, 0);
            }
            tailBundle(
                [
                    { x: 0, z: -0.02, len: 0.34, width: 0.085, thick: 0.06, swing: 0 },
                    { x: 0.03, z: 0.0, len: 0.3, width: 0.07, thick: 0.05, swing: 0.03 },
                    { x: -0.03, z: 0.0, len: 0.31, width: 0.07, thick: 0.05, swing: -0.03 },
                    { x: 0.015, z: -0.04, len: 0.27, width: 0.065, thick: 0.045, swing: 0.015 },
                    { x: -0.015, z: -0.04, len: 0.28, width: 0.065, thick: 0.045, swing: -0.02 },
                ],
                new Vector3(0, -0.12, -0.05)
            );
            // hair tie
            headParts.push(finish(torus(0.045, 0.016, 6, 12).place(tailAnchor.add(new Vector3(0, 0, -0.015)), [0.5, 0, 0]), app.accessoryColor));
            break;
        }
        case "bob": {
            // jaw-length, straight fringe, the ends turning under all round
            cap(1.02, 2.0, 2.5, (t) => hr * (1 + 0.08 * smoothstep(t, 1.2, 2.0)));
            fringeLocks(8, 1.7, 0.4, 0.88, 0.07, 0.0, 0.006);
            for (let i = 0; i < 16; i++) {
                const phi = 1.05 + (i / 15) * (Math.PI * 2 - 2.1);
                const d0 = sph(1.45, phi);
                const d1 = sph(2.18, phi);
                surfaceLock(d0, d1, 0.1, 0.04, hr * 1.05, hr * 1.0, -0.02);
            }
            break;
        }
        case "afro": {
            const bump = (t: number, p: number) => R * 1.36 * (1 + 0.045 * Math.sin(p * 9) * Math.sin(t * 7));
            const g = hairShell((phi) => 1.12 + 1.32 * backness(phi) ** 1.5, bump, 48, 22, R * 0.98);
            g.place(HC.add(new Vector3(0, 0.05, -0.04)));
            addHair(g);
            // a cloud silhouette: soft puffs round the outline
            const C2 = HC.add(new Vector3(0, 0.05, -0.04));
            for (let i = 0; i < 22; i++) {
                const phi = (i / 22) * Math.PI * 2;
                const theta = 0.5 + 0.55 * ((i * 5) % 3) * 0.5 + 0.4 * backness(phi);
                if (Math.cos(phi) > 0.55 && theta > 0.7) continue;
                const d = sph(theta, phi);
                const r = 0.045 + 0.01 * ((i * 7) % 3);
                addHair(ellipsoid(r, r * 0.9, r, 10, 8).place(d.scaleInPlace(R * 1.27).addInPlace(C2)));
            }
            break;
        }
        case "buns": {
            cap(0.98, 1.55, 2.48);
            fringeLocks(5, 1.0, 0.45, 0.78, 0.06, -0.15);
            for (const side of [1, -1]) {
                const c = new Vector3(side * 0.15, HC.y + 0.2, HC.z - 0.05);
                addHair(ellipsoid(0.072, 0.072, 0.072, 14, 10).place(c));
                // the wrapped coil round the bun
                const dir = unit(c.subtract(HC));
                const coil = torus(0.062, 0.03, 8, 20).rotate(fromTo(new Vector3(0, 0, 1), dir));
                coil.translate(c.x - dir.x * 0.012, c.y - dir.y * 0.012, c.z - dir.z * 0.012);
                addHair(coil);
                // combed up into the bun
                for (let i = 0; i < 4; i++) {
                    const phi = side * (0.9 + i * 0.45);
                    surfaceLock(sph(1.3, phi), lerpV(dir, sph(1.3, phi), 0.25), 0.08, 0.02, hr * 0.99, hr * 1.0, 0);
                }
            }
            break;
        }
        case "mohawk": {
            // clipped sides, a crest of tall locks raked back
            const stubble = mix(hair, app.skin, 0.45);
            const sides = hairShell(
                (phi) => {
                    let a = Math.abs(((phi + Math.PI) % (Math.PI * 2)) - Math.PI) / (Math.PI / 2);
                    a = Math.min(2, a);
                    return a < 1 ? 0.85 + 0.75 * a * a : 1.6 + 0.8 * (a - 1);
                },
                () => R * 1.012,
                72,
                14
            );
            sides.place(HC.clone());
            headParts.push(finish(sides, stubble));
            for (let i = 0; i < 7; i++) {
                const theta = -0.55 + i * 0.36;
                const d0 = unit(new Vector3(0, Math.cos(theta), Math.sin(theta)));
                const len = 0.12 + Math.sin((i / 6) * Math.PI) * 0.07;
                const sweep = d0.scale(0.75).addInPlace(new Vector3(0, 0.25, -0.55));
                freeLock(d0, sweep, len, 0.11, 0.045, 0.15, R * 0.96, new Vector3(0, 0, 1));
            }
            break;
        }
        case "long": {
            // centre parting, locks framing the face, the length down the back on the spring tail
            cap(1.0, 1.8, 2.4);
            for (const side of [1, -1]) {
                for (let i = 0; i < 4; i++) {
                    const phi = side * (0.08 + i * 0.22);
                    surfaceLock(sph(0.25, side * 0.1), sph(1.05 + i * 0.12, phi + side * 0.35), 0.08, 0.026, hr * 0.98, hr * 1.04, 0.01);
                }
                // locks falling past the ears
                for (let i = 0; i < 3; i++) {
                    const d0 = sph(1.25 + i * 0.12, side * (1.25 + i * 0.25));
                    freeLock(d0, new Vector3(side * 0.12, -1, -0.08 - i * 0.08), 0.2 - i * 0.02, 0.09, 0.04, 0.1, hr * 0.98);
                }
            }
            tailAnchor = new Vector3(0, HC.y + 0.02, HC.z - R * 0.72);
            tailBundle(
                [-0.15, -0.09, -0.03, 0.03, 0.09, 0.15].map((x, i) => ({ x, z: -0.02 - Math.cos(x * 6) * 0.03, len: 0.4 + (i % 2) * 0.04, width: 0.1, thick: 0.05, swing: x * 0.15 })),
                new Vector3(0, -0.15, 0.12)
            );
            break;
        }
        case "curly": {
            cap(0.95, 1.55, 2.5);
            // ringlets: little helical locks all over, tighter at the front
            for (let i = 0; i < 26; i++) {
                const phi = (i / 26) * Math.PI * 2 * 3.1;
                const theta = 0.22 + (i / 26) * 1.45;
                const d = sph(theta, phi);
                if (d.z > 0.55 && d.y < 0.72) continue;
                const base = d.scale(hr * 0.98).addInPlace(HC);
                const down = unit(downAt(theta, phi));
                const side = unit(crossInto(new Vector3(), down, d));
                const pts: Vector3[] = [];
                for (let k = 0; k <= 8; k++) {
                    const u = k / 8;
                    const a = u * Math.PI * 1.7 + i;
                    const p = addScaled(base.clone(), down, u * 0.06);
                    addScaled(p, d, 0.024 + Math.sin(a) * 0.02);
                    pts.push(addScaled(p, side, Math.cos(a) * 0.02));
                }
                headParts.push(taperedLock(catmullRom(pts), 0.058, 0.046, outFromHead, undefined, 14, 8));
            }
            break;
        }
        case "bald":
        default:
            break;
    }

    // ---------------- accessories on the head ----------------
    if (app.accessory === "laurel") {
        // a gold laurel wreath crowning the head: leaf pairs on a ring above the hairline, open at
        // the front like the real thing
        const lat = 0.62; // ring elevation above the head centre (radians)
        const shell = (app.hairStyle === "afro" ? R * 1.36 : app.hairStyle === "bald" ? R * 1.02 : hr) * 1.03;
        const ringR = shell * Math.cos(lat);
        const ringY = HC.y + shell * Math.sin(lat);
        const gold = "#e8b23a";
        const leaves = 14;
        for (let i = 0; i < leaves; i++) {
            const a = Math.PI * 0.2 + (i / (leaves - 1)) * Math.PI * 1.6;
            const dir = new Vector3(Math.sin(a), 0, Math.cos(a));
            for (const side of [-1, 1]) {
                // lie along the ring, fanned up/down, tilted to follow the skull
                const leaf = ellipsoid(0.05, 0.02, 0.012, 8, 6).rotate(euler(lat * 0.8, a + Math.PI / 2, side * 0.5, "YXZ"));
                const p = dir.scale(ringR).addInPlace(new Vector3(0, ringY + side * 0.016, HC.z));
                leaf.translate(p.x, p.y, p.z);
                headwear.push(finish(leaf, gold));
            }
        }
    }
    if (app.accessory === "headband" || app.accessory === "sweatbands") {
        // across the forehead above the brows (never over the eyes), riding up at the back
        const shell = app.hairStyle === "afro" ? R * 1.3 : hr * 1.0;
        const dy = 0.1;
        const r = Math.sqrt(shell * shell - dy * dy) + 0.01;
        const g = torus(r, 0.024, 8, 40).place([0, HC.y + dy, HC.z - 0.012], [Math.PI / 2 + 0.1, 0, 0]);
        headwear.push(finish(g, app.accessoryColor));
    }
    if (headwear.length) joints.head.add(bodyPart("headwearMesh", mergeGeometries(headwear.map((g) => g.toNonIndexed()))));

    // ---------------- swim kit: a fitted cap (hair tucked in) and goggles pushed up on it ----------------
    {
        const big = app.hairStyle === "afro" || app.hairStyle === "curly";
        const bun = app.hairStyle === "buns" || app.hairStyle === "ponytail" || app.hairStyle === "long" || app.hairStyle === "bob";
        const capR = (t: number, p: number) => {
            let r = R * (big ? 1.16 : 1.045);
            // tucked-in hair makes a soft dome at the back of the crown
            if (bun) {
                const b = backness(p);
                r += R * 0.13 * Math.exp(-((t - 0.95) ** 2) / 0.18) * b * b;
            }
            return r;
        };
        const capColor = col(app.top);
        const capStripe = sameColor(col(app.topAccent), capColor) ? col("#f6eedc") : col(app.topAccent);
        const g = hairShell(
            (phi) => {
                let a = Math.abs(((phi + Math.PI) % (Math.PI * 2)) - Math.PI) / (Math.PI / 2);
                a = Math.min(2, a);
                const sm = (t: number) => t * t * (3 - 2 * t);
                // high on the forehead, over the ears, down to the nape
                return a < 1 ? 0.86 + (1.55 - 0.86) * sm(a) : 1.55 + (2.3 - 1.55) * sm(Math.min(1, (a - 1) * 1.9));
            },
            (t, p) => Math.max(capR(t, p), scalp(t, p) + 0.012),
            72,
            16,
            big ? R * 1.0 : undefined
        );
        g.place(HC.add(new Vector3(0, big ? 0.012 : 0.004, -0.006)));
        const capGeo = finishCrisp(g, (p) => {
            const x = p.x - HC.x;
            // a racing stripe front to back over the crown
            if (Math.abs(x) < 0.03 && p.y > HC.y + 0.02) return capStripe;
            return capColor;
        });
        const swimCap = bodyPart("swimCap", capGeo);
        swimCap.visible = false;
        joints.head.add(swimCap);

        // goggles resting on the forehead of the cap, strap round the cap
        const gParts: Geo[] = [];
        const lensTint = "#3a8fc4";
        const frame = "#2a2440";
        const capOut = capR(0.62, 0) + 0.006;
        for (const side of [1, -1]) {
            const dir = unit(new Vector3(side * 0.3, Math.sin(0.62), Math.cos(0.62)));
            const p = dir.scale(capOut).addInPlace(HC);
            const toDir = fromTo(new Vector3(0, 0, 1), dir);
            const rim = torus(0.046, 0.012, 6, 18).rotate(toDir);
            rim.translate(p.x, p.y, p.z);
            gParts.push(finish(rim, frame));
            const lens = ellipsoid(0.042, 0.034, 0.012, 14, 8).rotate(toDir);
            lens.translate(p.x, p.y, p.z);
            gParts.push(finish(lens, (q) => (q.y > p.y + 0.012 && (q.x - p.x) * side > 0.004 ? col("#e9f4fa") : col(lensTint))));
        }
        // high across the forehead, low round the back of the head
        const strap = torus(capOut * 0.95, 0.009, 5, 44).place([0, HC.y + 0.07, HC.z - 0.012], [Math.PI / 2 - 0.3, 0, 0]);
        gParts.push(finish(strap, frame));
        const goggles = bodyPart("goggles", mergeGeometries(gParts.map((q) => q.toNonIndexed())));
        goggles.visible = false;
        joints.head.add(goggles);
        // the race fit: the strap at eye height over the cap (its front is the nose bridge); the
        // lenses themselves sit on the eye nodes below
        const capSide = R * (big ? 1.16 : 1.045);
        // an ellipse hugging the cap at the sides and back, its front across the bridge of the nose
        const sx = Math.max(capSide, headShape.surface([1, 0, 0]) + 0.012) + 0.004;
        const front = headShape.surface([0, 0, 1]) + 0.012;
        const back = Math.max(capSide, headShape.surface([0, 0, -1]) + 0.012) + 0.004;
        const sz = (front + back) / 2;
        const strapGeo = torus(sx, 0.01, 5, 44).place([0, HC.y + 0.012, HC.z + (front - back) / 2], [Math.PI / 2, 0, 0], [1, sz / sx, 1]);
        const raceStrap = bodyPart("raceStrap", finish(strapGeo, frame));
        raceStrap.visible = false;
        joints.head.add(raceStrap);
        // anchors for a party player's seat mark, printed on both sides of the cap above the ears
        for (const side of [1, -1]) {
            const dir = unit(new Vector3(side * 0.9, 0.42, -0.12));
            const o = new Part(side === 1 ? "capMarkL" : "capMarkR");
            // the cap's own surface along that direction (its shell bulges over hair and ears)
            let r = capSide;
            const P = capGeo.positions;
            for (let i = 0; i < P.length; i += 3) {
                const v = new Vector3(P[i] - HC.x, P[i + 1] - HC.y, P[i + 2] - HC.z);
                const d = v.length();
                if (d > 0 && Vector3.Dot(v, dir) / d > 0.985) r = Math.max(r, d);
            }
            o.position.copyFrom(dir.scale(r + 0.022).addInPlace(HC));
            o.rotationQuaternion.copyFrom(fromTo(new Vector3(0, 0, 1), dir));
            joints.head.add(o);
        }
    }
    {
        const m = bodyPart("headSkinMesh", headSkin, { kind: "skin" });
        m.userData.skin = true;
        joints.head.add(m);
    }
    if (headParts.length) {
        const m = bodyPart("hairMesh", mergeGeometries(headParts.map((g) => g.toNonIndexed())));
        m.userData.hair = true;
        joints.head.add(m);
    }

    // ---------------- face nodes ----------------
    const face = {} as Record<FaceNodeName, Part>;
    // `lift` is how far off the sculpted surface (as a fraction of the head radius) a node sits
    const faceNode = (name: FaceNodeName, parent: Part, dir: Vector3, lift: number) => {
        const o = new Part(name);
        unit(dir);
        const dist = headShape.surface([dir.x, dir.y, dir.z]) + lift * R;
        o.position.copyFrom(dir.scale(dist).addInPlace(HC));
        o.rotationQuaternion.copyFrom(fromTo(new Vector3(0, 0, 1), dir));
        parent.add(o);
        face[name] = o;
        return o;
    };
    /** Painted-on face details: flat ink, no outline of their own. */
    const faceMat = (hex: string | Color3): PartMaterial => ({ kind: "flat", color: typeof hex === "string" ? col(hex) : hex });
    const glintMat: PartMaterial = { kind: "unlit", color: col("#fbf5e6") };
    const decal = (geo: Geo, material: PartMaterial, x = 0, y = 0, z = 0, name = "") => {
        const m = new Part(name, geo, material);
        m.position.set(x, y, z);
        return m;
    };
    const mouthDark = "#3a1a24";

    for (const side of [1, -1] as const) {
        const eye = faceNode(side === 1 ? "eyeL" : "eyeR", joints.head, new Vector3(side * 0.34, 0.02, 0.94), -0.012);
        const open = new Part("open");
        // a thin rim of eye-white behind the iris keeps eyes readable on every skin tone
        open.add(decal(ellipsoid(0.043, 0.063, 0.012, 16, 12), faceMat("#f6eedc"), 0, -0.002, -0.003));
        open.add(decal(ellipsoid(0.036, 0.056, 0.016, 16, 12), faceMat(app.eyes)));
        open.add(decal(ellipsoid(0.014, 0.017, 0.006, 8, 6), glintMat, side * 0.009, 0.02, 0.013));
        open.add(decal(ellipsoid(0.006, 0.006, 0.004, 6, 4), glintMat, -side * 0.008, -0.022, 0.012));
        if (app.lashes) open.add(decal(cone(0.012, 0.035, 6), faceMat(app.eyes), side * 0.033, 0.036, 0.004).turn(0, 0, -side * 1.0));
        eye.add(open);
        const happy = decal(torus(0.03, 0.009, 6, 14, Math.PI), faceMat(app.eyes), 0, -0.01, 0.004, "happy");
        happy.visible = false;
        eye.add(happy);
        const closed = decal(capsule(0.008, 0.045, 6, 3).rotateZ(Math.PI / 2), faceMat(app.eyes), 0, -0.01, 0.006, "closed");
        closed.visible = false;
        eye.add(closed);

        // race goggles: a tinted lens in a dark rim over each eye, down for the swim only
        {
            const rg = new Part(side === 1 ? "raceGogglesL" : "raceGogglesR");
            rg.add(decal(torus(0.058, 0.012, 6, 20), faceMat("#2a2440"), 0, 0, 0.02));
            rg.add(decal(ellipsoid(0.056, 0.056, 0.01, 16, 8), faceMat("#3a8fc4"), 0, 0, 0.022));
            rg.add(decal(ellipsoid(0.016, 0.01, 0.003, 8, 4), glintMat, side * 0.02, 0.026, 0.032).turn(0, 0, -0.5));
            rg.visible = false;
            eye.add(rg);
        }
        // shades: dark lenses over each eye (the face behind them stays expressive via brows/mouth)
        if (app.accessory === "shades") {
            const shades = new Part("eyewear");
            shades.add(decal(ellipsoid(0.07, 0.056, 0.008, 18, 8), faceMat("#1f1a2e"), side * 0.004, 0.002, 0.024));
            shades.add(decal(ellipsoid(0.018, 0.008, 0.003, 8, 4), glintMat, side * 0.022, 0.026, 0.032).turn(0, 0, -0.5));
            eye.add(shades);
        }
        // glasses frame around each eye
        if (app.accessory === "glasses") eye.add(decal(torus(0.058, 0.011, 6, 20), faceMat(app.accessoryColor), 0, 0, 0.022, "eyewear"));

        const brow = faceNode(side === 1 ? "browL" : "browR", joints.head, new Vector3(side * 0.35, 0.3, 0.9), 0.0);
        brow.add(decal(capsule(0.012, 0.045, 6, 3).rotateZ(Math.PI / 2), faceMat(app.hairStyle === "bald" ? shade(app.skin, 0.55) : col(app.hair)), 0, 0, 0.006));
    }
    if (app.accessory === "glasses" || app.accessory === "shades") {
        const bridge = new Part("eyewear", capsule(0.008, 0.05, 5, 2).rotateZ(Math.PI / 2), faceMat(app.accessory === "shades" ? "#1f1a2e" : app.accessoryColor));
        bridge.position.copyFrom(new Vector3(0, 0, R * 1.07).addInPlace(HC));
        joints.head.add(bridge);
    }

    // the face is fuller than the analytic surface by a few mm: sit the mouth decals on top of it
    const mouth = faceNode("mouth", joints.head, new Vector3(0, -0.36, 0.93), 0.022);
    const mouthVariant = (name: string, part: Part) => {
        part.name = name;
        part.visible = name === "smile";
        mouth.add(part);
    };
    const group = (...parts: Part[]) => new Part().add(...parts);
    for (const v of MOUTH_VARIANTS) {
        switch (v) {
            case "smile":
                mouthVariant(v, decal(torus(0.036, 0.009, 6, 14, Math.PI).rotateZ(Math.PI), faceMat(mouthDark), 0, 0.022, 0.004));
                break;
            case "grin":
                mouthVariant(
                    v,
                    group(
                        decal(circle(0.05, 18, Math.PI, Math.PI).scale(1, 0.9, 1), faceMat(mouthDark), 0, 0.012, 0.006),
                        decal(roundedBox(0.075, 0.016, 0.004, 0.002, 2), faceMat("#ffffff"), 0, 0.004, 0.0085),
                        decal(ellipsoid(0.026, 0.014, 0.004, 10, 6), faceMat("#ff6f86"), 0, -0.022, 0.008)
                    )
                );
                break;
            case "open":
                mouthVariant(
                    v,
                    group(
                        decal(ellipsoid(0.036, 0.044, 0.004, 16, 8), faceMat(mouthDark), 0, 0, 0.006),
                        decal(ellipsoid(0.022, 0.014, 0.004, 10, 6), faceMat("#ff6f86"), 0, -0.022, 0.009),
                        decal(roundedBox(0.046, 0.012, 0.004, 0.002, 2), faceMat("#ffffff"), 0, 0.03, 0.009)
                    )
                );
                break;
            case "frown":
                mouthVariant(v, decal(torus(0.03, 0.009, 6, 14, Math.PI), faceMat(mouthDark), 0, -0.022, 0.004));
                break;
            case "o":
                mouthVariant(v, decal(torus(0.018, 0.009, 6, 14), faceMat(mouthDark), 0, 0, 0.004));
                break;
            case "flat":
                mouthVariant(v, decal(capsule(0.008, 0.04, 6, 3).rotateZ(Math.PI / 2), faceMat(mouthDark), 0, 0, 0.004));
                break;
            case "grit": {
                // clenched teeth: an ink-rimmed bar of teeth with the gaps drawn in
                const g = group(
                    decal(roundedBox(0.086, 0.036, 0.004, 0.012, 3), faceMat(mouthDark), 0, 0, 0.005),
                    decal(roundedBox(0.074, 0.025, 0.004, 0.008, 3), faceMat("#ffffff"), 0, 0, 0.0075),
                    decal(roundedBox(0.07, 0.0035, 0.004, 0.0015, 1), faceMat(mouthDark), 0, 0, 0.0095)
                );
                for (const x of [-0.024, -0.008, 0.008, 0.024]) g.add(decal(roundedBox(0.003, 0.022, 0.004, 0.0012, 1), faceMat(mouthDark), x, 0, 0.0095));
                mouthVariant(v, g);
                break;
            }
            case "gasp":
                // a tall gulp of air
                mouthVariant(v, group(decal(ellipsoid(0.03, 0.05, 0.004, 16, 8), faceMat(mouthDark), 0, 0, 0.006), decal(ellipsoid(0.018, 0.012, 0.004, 10, 6), faceMat("#ff6f86"), 0, -0.03, 0.009)));
                break;
        }
    }

    // hair tail (spring-driven at runtime)
    {
        const o = new Part("hairTail");
        o.position.copyFrom(tailAnchor);
        joints.head.add(o);
        face.hairTail = o;
        if (tailGeo) o.add(bodyPart("hairTailMesh", tailGeo));
    }

    // grip points in the hands (where held equipment is attached)
    for (const side of ["L", "R"] as const) {
        const grip = new Part(`grip${side}`);
        grip.position.set(0, -0.06, 0.01);
        joints[`hand${side}`].add(grip);
        face[`grip${side}` as FaceNodeName] = grip;
    }

    // race bib anchor, sitting on the front of the singlet
    {
        const o = new Part("bib");
        // placed on the sculpted chest surface by the runtime athlete (Athlete constructor)
        o.position.set(0, (0.29 - BODY.spineOffset - BODY.chestOffset) * h, 0.13 * w);
        joints.chest.add(o);
        face.bib = o;
    }

    // medal anchor (in front of the chest)
    {
        const o = new Part("medal");
        o.position.set(0, 0.2 * h, 0.15 * w);
        joints.chest.add(o);
        face.medal = o;
    }

    const height = legLength + BODY.spineOffset * h + BODY.chestOffset * h + BODY.neckOffset * h + BODY.headOffset + HC.y + R;
    return {
        root,
        joints,
        face,
        dims: { hipsHeight: legLength, legLength: legLength, height, shoulderX: BODY.shoulderX * w },
    };
}
