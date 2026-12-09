/**
 * Character authoring in Three.js.
 *
 * Builds a stylised "chibi" athlete (big head, round body, mitten hands, chunky shoes) out of
 * Three.js geometry: capsules, lathes, parametric hair caps, rounded boxes... Every body part
 * is vertex-coloured and merged per joint with BufferGeometryUtils so each joint ends up as a
 * single mesh. The output is a plain THREE.Object3D hierarchy (joints are named Object3Ds)
 * which the Three->Babylon bridge (../bridge.ts) converts into Babylon nodes at runtime.
 */
import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import type { Appearance } from "../appearance";
import { sculptHead } from "../sculpt/head";
import { BODY, JOINT_NAMES, JOINT_PARENT, MOUTH_VARIANTS, type FaceNodeName, type JointName } from "../rig";

// Colours are authored as sRGB hex values and consumed as-is by Babylon's StandardMaterial,
// so we keep Three's colour management out of the way.
THREE.ColorManagement.enabled = false;

type ColorFn = (p: THREE.Vector3) => THREE.Color;
type Paint = string | THREE.Color | ColorFn;

const tmpV = new THREE.Vector3();

function col(hex: string): THREE.Color {
    return new THREE.Color(hex);
}

function shade(hex: string, f: number): THREE.Color {
    return new THREE.Color(hex).multiplyScalar(f);
}

function mix(a: string, b: string, t: number): THREE.Color {
    return new THREE.Color(a).lerp(new THREE.Color(b), t);
}

/** Normalises a geometry to position+normal (smooth, indexed) and paints vertex colours. */
function finish(geo: THREE.BufferGeometry, paint: Paint, smooth = true): THREE.BufferGeometry {
    let g = geo.index ? geo.toNonIndexed() : geo;
    for (const name of Object.keys(g.attributes)) {
        if (name !== "position") {
            g.deleteAttribute(name);
        }
    }
    if (smooth) {
        g = mergeVertices(g, 1e-4);
    } else {
        g = g.toNonIndexed();
    }
    g.computeVertexNormals();
    const pos = g.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const fixed = typeof paint === "function" ? null : typeof paint === "string" ? col(paint) : paint;
    for (let i = 0; i < pos.count; i++) {
        tmpV.fromBufferAttribute(pos, i);
        const c = fixed ?? (paint as ColorFn)(tmpV);
        colors[i * 3] = c.r;
        colors[i * 3 + 1] = c.g;
        colors[i * 3 + 2] = c.b;
    }
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    return g;
}

/**
 * Like finish(), but each TRIANGLE takes one colour (sampled at its centroid) while normals stay
 * smooth. Kit stripes then snap to the mesh rows and print crisply instead of smearing between
 * vertices.
 */
function finishCrisp(geo: THREE.BufferGeometry, paint: ColorFn): THREE.BufferGeometry {
    let g = geo.index ? geo.toNonIndexed() : geo;
    for (const name of Object.keys(g.attributes)) {
        if (name !== "position") g.deleteAttribute(name);
    }
    g = mergeVertices(g, 1e-4);
    g.computeVertexNormals();
    g = g.toNonIndexed();
    const pos = g.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    for (let i = 0; i < pos.count; i += 3) {
        a.fromBufferAttribute(pos, i);
        b.fromBufferAttribute(pos, i + 1);
        c.fromBufferAttribute(pos, i + 2);
        const col = paint(a.add(b).add(c).divideScalar(3));
        for (let k = 0; k < 3; k++) {
            colors[(i + k) * 3] = col.r;
            colors[(i + k) * 3 + 1] = col.g;
            colors[(i + k) * 3 + 2] = col.b;
        }
    }
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    return g;
}

/**
 * The sculpted head (../sculpt/head.ts) as a vertex-coloured geometry: skin with a soft blush
 * on the cheeks and a warmer nose tip. The lower face's normals lean forward, the trick
 * cel-shaded games use so a face stays clean and lit instead of growing a shadow "beard"
 * under the chin.
 */
function sculptedHead(R: number, centre: THREE.Vector3, skin: string): THREE.BufferGeometry {
    const h = sculptHead(R);
    const n = h.positions.length / 3;
    const pos = new Float32Array(n * 3);
    const nrm = new Float32Array(n * 3);
    const colors = new Float32Array(n * 3);
    const base = col(skin);
    const blush = mix(skin, "#ee5f5a", 0.42);
    const nose = mix(skin, "#e07f6a", 0.22);
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
        const x = h.positions[i * 3];
        const y = h.positions[i * 3 + 1];
        const z = h.positions[i * 3 + 2];
        pos[i * 3] = x + centre.x;
        pos[i * 3 + 1] = y + centre.y;
        pos[i * 3 + 2] = z + centre.z;
        let nx = h.normals[i * 3];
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
        c.copy(base);
        for (const ch of h.cheeks) {
            const d2 = ((x - ch[0]) ** 2) / (0.2 * R) ** 2 + ((y - ch[1]) ** 2) / (0.13 * R) ** 2 + ((z - ch[2]) ** 2) / (0.2 * R) ** 2;
            const t = Math.exp(-d2 * 1.3);
            if (t > 0.01) c.lerp(blush, t);
        }
        const dn = Math.hypot(x - h.nose[0], y - h.nose[1], z - h.nose[2]) / (0.13 * R);
        if (dn < 1) c.lerp(nose, (1 - dn) * (1 - dn));
        colors[i * 3] = c.r;
        colors[i * 3 + 1] = c.g;
        colors[i * 3 + 2] = c.b;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(nrm, 3));
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    g.setIndex(new THREE.BufferAttribute(h.indices, 1));
    return g;
}

function place(geo: THREE.BufferGeometry, pos: THREE.Vector3 | [number, number, number], rot?: THREE.Euler | [number, number, number], scale?: [number, number, number]): THREE.BufferGeometry {
    const m = new THREE.Matrix4();
    const p = Array.isArray(pos) ? new THREE.Vector3(...pos) : pos;
    const q = new THREE.Quaternion();
    if (rot) {
        q.setFromEuler(Array.isArray(rot) ? new THREE.Euler(...rot) : rot);
    }
    m.compose(p, q, scale ? new THREE.Vector3(...scale) : new THREE.Vector3(1, 1, 1));
    geo.applyMatrix4(m);
    return geo;
}

function ellipsoid(rx: number, ry: number, rz: number, w = 18, h = 12): THREE.BufferGeometry {
    return new THREE.SphereGeometry(1, w, h).scale(rx, ry, rz);
}

function capsule(r: number, len: number, radial = 12, cap = 5): THREE.BufferGeometry {
    return new THREE.CapsuleGeometry(r, len, cap, radial);
}

/**
 * A tapered limb hanging from its joint (y = 0) down to the next joint (y = -len): rounded caps
 * centred `inset` inside each joint, radius r0 at the top and r1 at the bottom. Neighbouring
 * limbs share the radius at the joint between them, so a bent knee or elbow reads as one
 * continuous shape instead of two capsules of different sizes meeting at a ring.
 */
function limb(r0: number, r1: number, len: number, inset = 0.03, radial = 14, capSeg = 5): THREE.BufferGeometry {
    const pts: THREE.Vector2[] = [];
    const yTop = -inset;
    const yBot = -len + inset;
    for (let i = 0; i <= capSeg; i++) {
        const a = (i / capSeg) * (Math.PI / 2);
        pts.push(new THREE.Vector2(Math.max(1e-4, r0 * Math.sin(a)), yTop + r0 * Math.cos(a)));
    }
    const mid = 4;
    for (let i = 1; i < mid; i++) {
        const t = i / mid;
        pts.push(new THREE.Vector2(r0 + (r1 - r0) * t, yTop + (yBot - yTop) * t));
    }
    for (let i = 0; i <= capSeg; i++) {
        const a = (i / capSeg) * (Math.PI / 2);
        pts.push(new THREE.Vector2(Math.max(1e-4, r1 * Math.cos(a)), yBot - r1 * Math.sin(a)));
    }
    return new THREE.LatheGeometry(pts, radial);
}

/** A box whose edges are rounded with the given radius (smooth normals). */
function roundedBox(w: number, h: number, d: number, r: number, seg = 6): THREE.BufferGeometry {
    const box = new THREE.BoxGeometry(w, h, d, seg, seg, seg);
    const pos = box.attributes.position;
    const inner = new THREE.Vector3(w / 2 - r, h / 2 - r, d / 2 - r);
    const p = new THREE.Vector3();
    const c = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
        p.fromBufferAttribute(pos, i);
        c.set(THREE.MathUtils.clamp(p.x, -inner.x, inner.x), THREE.MathUtils.clamp(p.y, -inner.y, inner.y), THREE.MathUtils.clamp(p.z, -inner.z, inner.z));
        const n = p.clone().sub(c);
        if (n.lengthSq() > 1e-12) {
            n.normalize().multiplyScalar(r);
        }
        p.copy(c).add(n);
        pos.setXYZ(i, p.x, p.y, p.z);
    }
    return box;
}

/** Smooth lathe from a list of (radius, y) control points (Catmull-Rom resampled). */
function smoothLathe(points: [number, number][], samples = 24, segments = 20): THREE.BufferGeometry {
    const curve = new THREE.SplineCurve(points.map(([x, y]) => new THREE.Vector2(x, y)));
    const pts = curve.getPoints(samples).map((v) => new THREE.Vector2(Math.max(0, v.x), v.y));
    return new THREE.LatheGeometry(pts, segments);
}

/** Flips triangles so their normals point away from `center` (for star-shaped custom shells). */
function orientOutward(geo: THREE.BufferGeometry, center: THREE.Vector3): THREE.BufferGeometry {
    const pos = geo.attributes.position;
    const idx = geo.index!;
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    for (let i = 0; i < idx.count; i += 3) {
        a.fromBufferAttribute(pos, idx.getX(i));
        b.fromBufferAttribute(pos, idx.getX(i + 1));
        c.fromBufferAttribute(pos, idx.getX(i + 2));
        const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
        const centroid = a.clone().add(b).add(c).divideScalar(3).sub(center);
        if (n.dot(centroid) < 0) {
            const t = idx.getX(i + 1);
            idx.setX(i + 1, idx.getX(i + 2));
            idx.setX(i + 2, t);
        }
    }
    return geo;
}

/**
 * Parametric hair shell around the head. `thetaMax(phi)` gives how far down (from the crown)
 * the hair reaches for each azimuth (phi = 0 is the face), `radius(theta, phi)` its radius.
 */
function hairShell(thetaMax: (phi: number) => number, radius: (theta: number, phi: number) => number, segU = 40, segV = 16, rimRadius?: number): THREE.BufferGeometry {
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
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    g.setIndex(indices);
    return orientOutward(g, new THREE.Vector3(0, 0, 0));
}

/** Angle distance from the face direction, 0 (front) .. 1 (back). */
function backness(phi: number): number {
    return (1 - Math.cos(phi)) / 2;
}

export interface BuiltCharacter {
    root: THREE.Group;
    joints: Record<JointName, THREE.Object3D>;
    face: Record<FaceNodeName, THREE.Object3D>;
    /** Real measurements of this athlete after build/height scaling. */
    dims: { hipsHeight: number; legLength: number; height: number; shoulderX: number };
}

/** Builds one athlete. Pure Three.js - no Babylon dependency. */
export function buildChibi(app: Appearance): BuiltCharacter {
    const h = app.height;
    const w = 0.92 + app.build * 0.22;

    // ---------------- skeleton ----------------
    const root = new THREE.Group();
    root.name = "athlete";
    const joints = {} as Record<JointName, THREE.Object3D>;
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
        const o = new THREE.Object3D();
        o.name = name;
        o.position.set(...offsets[name]);
        joints[name] = o;
        const parent = JOINT_PARENT[name];
        (parent ? joints[parent] : root).add(o);
    }
    // The legs are measured from the ground: make sure the soles touch y = 0.
    const legLength = -(BODY.hipY * h) + BODY.thigh * h + BODY.shin * h + BODY.ankle;
    joints.hips.position.y = legLength;

    const parts: Partial<Record<JointName, THREE.BufferGeometry[]>> = {};
    const add = (joint: JointName, g: THREE.BufferGeometry) => {
        (parts[joint] ??= []).push(g);
    };

    const skin = app.skin;
    // The torso, neck and limbs are not built here: the body is one sculpted, skinned surface
    // (../sculpt/body.ts). This factory authors the head, face, hair and attachments.

    // ---------------- head ----------------
    const R = BODY.headRadius;
    const HC = new THREE.Vector3(0, BODY.headCenter, 0.015);
    // the sculpted head is its own (skin) mesh; hair and headwear are merged into another
    const headSkin = sculptedHead(R, HC, skin);
    const headParts: THREE.BufferGeometry[] = [];
    // headbands and laurels: off in the pool, under a swim cap
    const headwear: THREE.BufferGeometry[] = [];

    // ---------------- hair ----------------
    // Every style is a fitted cap with a clean, tucked hairline plus layers of tapered locks:
    // each lock swells off the scalp and thins to a point, its underside a shade darker, so
    // the silhouette reads as cut hair (fringes, feathered sides, spikes, ringlets) in print.
    const hair = app.hair;
    const hairDark = shade(hair, 0.8);
    const hairPaint: ColorFn = (p) => (p.y < HC.y - 0.02 ? hairDark : col(hair));
    const hr = R * 1.06;
    let tailGeo: THREE.BufferGeometry | null = null;
    let tailAnchor = new THREE.Vector3(0, HC.y + 0.12, HC.z - R * 0.95);

    const addHair = (g: THREE.BufferGeometry) => headParts.push(finish(g, hairPaint));
    // the sculpted head is fuller than a sphere low at the back: caps hug its real surface
    const headShape = sculptHead(R);
    const scalp = (t: number, p: number) => headShape.surface([Math.sin(t) * Math.sin(p), Math.cos(t), Math.sin(t) * Math.cos(p)]);
    const cap = (front: number, side: number, back: number, radFn: (t: number, p: number) => number = () => hr) => {
        const rad = (t: number, p: number) => Math.max(radFn(t, p), scalp(t, p) + 0.014);
        const g = hairShell((phi) => {
            // angle away from the face, 0..2 (front -> side -> back)
            let a = Math.abs(((phi + Math.PI) % (Math.PI * 2)) - Math.PI) / (Math.PI / 2);
            a = Math.min(2, a);
            const sm = (t: number) => t * t * (3 - 2 * t);
            // the nape hairline runs level across the back, dropping just behind the ears
            return (a < 1 ? front + (side - front) * sm(a) : side + (back - side) * sm(Math.min(1, (a - 1) * 1.9))) + fringe(phi);
        }, rad, 96, 22);
        place(g, HC.clone().add(new THREE.Vector3(0, 0.004, -0.004)));
        addHair(g);
    };
    // Fringe: lowers the hairline over the forehead with soft scallops (no separate blobs)
    let fringeDepth = 0;
    let fringeCount = 7;
    let fringeSkew = 0;
    const bangs = (count: number, _spread: number, len: number) => {
        fringeCount = count * 2 + 1;
        fringeDepth = len * 5.2;
        fringeSkew = 0.35;
    };
    const fringe = (phi: number) => {
        if (fringeDepth <= 0) return 0;
        const c = Math.cos(phi);
        if (c <= 0) return 0;
        const w = Math.pow(c, 1.5);
        const scallop = 0.55 + 0.45 * Math.cos((phi + fringeSkew * Math.sin(phi)) * fringeCount);
        return fringeDepth * w * scallop;
    };
    /** Unit direction from the head centre: theta from the crown, phi round from the face (+X = left). */
    const sph = (theta: number, phi: number) => new THREE.Vector3(Math.sin(theta) * Math.sin(phi), Math.cos(theta), Math.sin(theta) * Math.cos(phi));
    const lockColor = col(hair);
    /**
     * A tapered lock along `curve`: an elliptical section `width` wide (across the scalp) and
     * `thick` deep, swelling a little after the root and closing to a point at the tip. `out(p)`
     * gives the outward direction at a point (thickness axis); the side facing in is darker.
     */
    const taperedLock = (curve: THREE.Curve<THREE.Vector3>, width: number, thick: number, out: (p: THREE.Vector3) => THREE.Vector3, widthAxis?: THREE.Vector3, segs = 10, radial = 8, dark = hairDark): THREE.BufferGeometry => {
        const positions: number[] = [];
        const colors: number[] = [];
        const indices: number[] = [];
        const T = new THREE.Vector3();
        const W = new THREE.Vector3();
        const N = new THREE.Vector3();
        for (let i = 0; i <= segs; i++) {
            const t = i / segs;
            const c = curve.getPoint(t);
            curve.getTangent(t, T);
            if (widthAxis) W.copy(widthAxis).addScaledVector(T, -T.dot(widthAxis)).normalize();
            else W.crossVectors(T, out(c)).normalize();
            N.crossVectors(W, T).normalize();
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
        let g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
        g.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
        g.setIndex(indices);
        g.computeVertexNormals();
        // the tip ring collapses to a point: weld it so the normals there stay smooth
        g = mergeVertices(g, 1e-5);
        g.computeVertexNormals();
        return g;
    };
    const outFromHead = (p: THREE.Vector3) => p.clone().sub(HC).normalize();
    /** A lock lying on the head from direction d0 to d1 (radii r0 -> r1), tip lifting by `lift`. */
    const surfaceLock = (d0: THREE.Vector3, d1: THREE.Vector3, width: number, thick: number, r0 = hr * 0.97, r1 = hr * 1.03, lift = 0.0) => {
        d0 = d0.clone().normalize();
        d1 = d1.clone().normalize();
        const ang = d0.angleTo(d1);
        const rm = ((r0 + r1) / 2) / Math.max(0.35, Math.cos(ang / 2));
        const p0 = d0.clone().multiplyScalar(r0).add(HC);
        const p2 = d1.clone().multiplyScalar(r1 + lift).add(HC);
        const p1 = d0.clone().add(d1).normalize().multiplyScalar(rm).add(HC);
        headParts.push(taperedLock(new THREE.QuadraticBezierCurve3(p0, p1, p2), width, thick, outFromHead));
    };
    /** A lock leaving the scalp at `d0` along `sweep` for `len`, bowing outward by `bow`. */
    const freeLock = (d0: THREE.Vector3, sweep: THREE.Vector3, len: number, width: number, thick: number, bow = 0.25, r0 = hr * 0.9, widthAxis?: THREE.Vector3) => {
        d0 = d0.clone().normalize();
        sweep = sweep.clone().normalize();
        const p0 = d0.clone().multiplyScalar(r0).add(HC);
        const p2 = p0.clone().addScaledVector(sweep, len);
        const p1 = p0.clone().addScaledVector(sweep, len * 0.5).addScaledVector(d0, len * bow);
        headParts.push(taperedLock(new THREE.QuadraticBezierCurve3(p0, p1, p2), width, thick, outFromHead, widthAxis));
    };
    /** Down the scalp from (theta, phi): the surface tangent pointing toward the neck. */
    const downAt = (theta: number, phi: number) => new THREE.Vector3(Math.cos(theta) * Math.sin(phi), -Math.sin(theta), Math.cos(theta) * Math.cos(phi));
    /** Feathered layers round the sides and back: rows of short locks lying down the scalp. */
    const layers = (rows: [number, number, number][], phiFrom: number, phiTo: number, count: number, width: number, thick: number) => {
        for (const [theta, len, lift] of rows) {
            for (let i = 0; i < count; i++) {
                const k = count === 1 ? 0.5 : i / (count - 1);
                const phi = phiFrom + (phiTo - phiFrom) * k + (theta * 7.3) % 0.2;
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
    const tailBundle = (spec: { x: number; z: number; len: number; width: number; thick: number; swing: number }[], ref: THREE.Vector3) => {
        const geos = spec.map((s) => {
            const p0 = new THREE.Vector3(s.x * 0.4, 0.02, s.z * 0.4);
            const p1 = new THREE.Vector3(s.x * 1.1, -s.len * 0.45, s.z - 0.04);
            const p2 = new THREE.Vector3(s.x * 1.25 + s.swing, -s.len, s.z - 0.02);
            return taperedLock(new THREE.QuadraticBezierCurve3(p0, p1, p2), s.width, s.thick, (p) => p.clone().sub(ref).setY(0).normalize(), undefined, 12, 8);
        });
        tailGeo = mergeGeometries(geos.map((g) => (g.index ? g.toNonIndexed() : g)))!;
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
            // three rows of tapered spikes, the front ones kicking up over the brow
            const spikes: [number, number, number, number][] = [
                // theta, phi, length, width
                [0.55, -0.45, 0.15, 0.085],
                [0.55, 0.0, 0.17, 0.09],
                [0.55, 0.45, 0.15, 0.085],
                [0.25, -1.6, 0.17, 0.09],
                [0.15, 0.4, 0.19, 0.095],
                [0.25, 1.6, 0.17, 0.09],
                [0.6, 2.4, 0.16, 0.09],
                [0.6, -2.4, 0.16, 0.09],
                [0.55, Math.PI, 0.17, 0.09],
                [1.0, 1.4, 0.13, 0.08],
                [1.0, -1.4, 0.13, 0.08],
                [1.05, 2.4, 0.13, 0.08],
                [1.05, -2.4, 0.13, 0.08],
                [1.0, Math.PI, 0.14, 0.08],
            ];
            for (const [theta, phi, len, width] of spikes) {
                const d0 = sph(theta, phi);
                // up and out, with a little backward rake
                const sweep = d0.clone().multiplyScalar(0.8).add(new THREE.Vector3(0, 0.55, -0.18));
                freeLock(d0, sweep, len, width, width * 0.55, 0.12, hr * 0.88);
            }
            break;
        }
        case "ponytail": {
            // pulled back off the face: combed locks run from the hairline to the tie
            cap(0.98, 1.55, 2.45);
            tailAnchor = new THREE.Vector3(0, HC.y + 0.1, HC.z - R * 1.0);
            const tie = tailAnchor.clone().sub(HC).normalize();
            for (let i = 0; i < 9; i++) {
                const phi = -1.25 + (i / 8) * 2.5;
                surfaceLock(sph(0.92, phi), tie.clone().lerp(sph(0.9, phi), 0.12), 0.09, 0.022, hr * 0.99, hr * 1.0, 0);
            }
            tailBundle(
                [
                    { x: 0, z: -0.02, len: 0.34, width: 0.085, thick: 0.06, swing: 0 },
                    { x: 0.03, z: 0.0, len: 0.3, width: 0.07, thick: 0.05, swing: 0.03 },
                    { x: -0.03, z: 0.0, len: 0.31, width: 0.07, thick: 0.05, swing: -0.03 },
                    { x: 0.015, z: -0.04, len: 0.27, width: 0.065, thick: 0.045, swing: 0.015 },
                    { x: -0.015, z: -0.04, len: 0.28, width: 0.065, thick: 0.045, swing: -0.02 },
                ],
                new THREE.Vector3(0, -0.12, -0.05)
            );
            // hair tie
            headParts.push(finish(place(new THREE.TorusGeometry(0.045, 0.016, 6, 12), tailAnchor.clone().add(new THREE.Vector3(0, 0, -0.015)), [0.5, 0, 0]), app.accessoryColor));
            break;
        }
        case "bob": {
            // jaw-length, straight fringe, the ends turning under all round
            cap(1.02, 2.0, 2.5, (t) => hr * (1 + 0.08 * THREE.MathUtils.smoothstep(t, 1.2, 2.0)));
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
            place(g, HC.clone().add(new THREE.Vector3(0, 0.05, -0.04)));
            addHair(g);
            // a cloud silhouette: soft puffs round the outline
            const C2 = HC.clone().add(new THREE.Vector3(0, 0.05, -0.04));
            for (let i = 0; i < 22; i++) {
                const phi = (i / 22) * Math.PI * 2;
                const theta = 0.5 + 0.55 * ((i * 5) % 3) * 0.5 + 0.4 * backness(phi);
                if (Math.cos(phi) > 0.55 && theta > 0.7) continue;
                const d = sph(theta, phi);
                const r = 0.045 + 0.01 * ((i * 7) % 3);
                addHair(place(ellipsoid(r, r * 0.9, r, 10, 8), d.multiplyScalar(R * 1.27).add(C2)));
            }
            break;
        }
        case "buns": {
            cap(0.98, 1.55, 2.48);
            fringeLocks(5, 1.0, 0.45, 0.78, 0.06, -0.15);
            for (const side of [1, -1]) {
                const c = new THREE.Vector3(side * 0.15, HC.y + 0.2, HC.z - 0.05);
                addHair(place(ellipsoid(0.072, 0.072, 0.072, 14, 10), c));
                // the wrapped coil round the bun
                const coil = new THREE.TorusGeometry(0.062, 0.03, 8, 20);
                const dir = c.clone().sub(HC).normalize();
                coil.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir));
                coil.translate(c.x - dir.x * 0.012, c.y - dir.y * 0.012, c.z - dir.z * 0.012);
                addHair(coil);
                // combed up into the bun
                for (let i = 0; i < 4; i++) {
                    const phi = side * (0.9 + i * 0.45);
                    surfaceLock(sph(1.3, phi), dir.clone().lerp(sph(1.3, phi), 0.25), 0.08, 0.02, hr * 0.99, hr * 1.0, 0);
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
            place(sides, HC.clone());
            headParts.push(finish(sides, stubble));
            for (let i = 0; i < 7; i++) {
                const theta = -0.55 + i * 0.36;
                const d0 = new THREE.Vector3(0, Math.cos(theta), Math.sin(theta)).normalize();
                const len = 0.12 + Math.sin((i / 6) * Math.PI) * 0.07;
                const sweep = d0.clone().multiplyScalar(0.75).add(new THREE.Vector3(0, 0.25, -0.55));
                freeLock(d0, sweep, len, 0.11, 0.045, 0.15, R * 0.96, new THREE.Vector3(0, 0, 1));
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
                    freeLock(d0, new THREE.Vector3(side * 0.12, -1, -0.08 - i * 0.08), 0.2 - i * 0.02, 0.09, 0.04, 0.1, hr * 0.98);
                }
            }
            tailAnchor = new THREE.Vector3(0, HC.y + 0.02, HC.z - R * 0.72);
            tailBundle(
                [-0.15, -0.09, -0.03, 0.03, 0.09, 0.15].map((x, i) => ({ x, z: -0.02 - Math.cos(x * 6) * 0.03, len: 0.4 + (i % 2) * 0.04, width: 0.1, thick: 0.05, swing: x * 0.15 })),
                new THREE.Vector3(0, -0.15, 0.12)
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
                const base = d.clone().multiplyScalar(hr * 0.98).add(HC);
                const down = downAt(theta, phi).normalize();
                const side = new THREE.Vector3().crossVectors(down, d).normalize();
                const pts: THREE.Vector3[] = [];
                for (let k = 0; k <= 8; k++) {
                    const u = k / 8;
                    const a = u * Math.PI * 1.7 + i;
                    pts.push(
                        base
                            .clone()
                            .addScaledVector(down, u * 0.06)
                            .addScaledVector(d, 0.024 + Math.sin(a) * 0.02)
                            .addScaledVector(side, Math.cos(a) * 0.02)
                    );
                }
                headParts.push(taperedLock(new THREE.CatmullRomCurve3(pts), 0.058, 0.046, outFromHead, undefined, 14, 8));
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
            const dir = new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
            for (const side of [-1, 1]) {
                const leaf = ellipsoid(0.05, 0.02, 0.012, 8, 6);
                // lie along the ring, fanned up/down, tilted to follow the skull
                leaf.applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(lat * 0.8, a + Math.PI / 2, side * 0.5, "YXZ")));
                const p = dir.clone().multiplyScalar(ringR).add(new THREE.Vector3(0, ringY + side * 0.016, HC.z));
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
        const g = new THREE.TorusGeometry(r, 0.024, 8, 40);
        place(g, [0, HC.y + dy, HC.z - 0.012], [Math.PI / 2 + 0.1, 0, 0]);
        headwear.push(finish(g, app.accessoryColor));
    }
    if (headwear.length) {
        const m = new THREE.Mesh(mergeGeometries(headwear.map((g) => (g.index ? g.toNonIndexed() : g)))!, new THREE.MeshToonMaterial({ vertexColors: true }));
        m.name = "headwearMesh";
        m.userData.outline = true;
        m.userData.body = true;
        joints.head.add(m);
    }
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
        const capStripe = col(app.topAccent).getHex() === capColor.getHex() ? col("#f6eedc") : col(app.topAccent);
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
        place(g, HC.clone().add(new THREE.Vector3(0, big ? 0.012 : 0.004, -0.006)));
        const capGeo = finishCrisp(g, (p) => {
            const x = p.x - HC.x;
            // a racing stripe front to back over the crown
            if (Math.abs(x) < 0.03 && p.y > HC.y + 0.02) return capStripe;
            return capColor;
        });
        const cap = new THREE.Mesh(capGeo, new THREE.MeshToonMaterial({ vertexColors: true }));
        cap.name = "swimCap";
        cap.userData.outline = true;
        cap.userData.body = true;
        cap.visible = false;
        joints.head.add(cap);

        // goggles resting on the forehead of the cap, strap round the cap
        const gParts: THREE.BufferGeometry[] = [];
        const lensTint = "#3a8fc4";
        const frame = "#2a2440";
        const capOut = capR(0.62, 0) + 0.006;
        for (const side of [1, -1]) {
            const dir = new THREE.Vector3(side * 0.3, Math.sin(0.62), Math.cos(0.62)).normalize();
            const p = dir.clone().multiplyScalar(capOut).add(HC);
            const rim = new THREE.TorusGeometry(0.046, 0.012, 6, 18);
            rim.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir));
            rim.translate(p.x, p.y, p.z);
            gParts.push(finish(rim, frame));
            const lens = ellipsoid(0.042, 0.034, 0.012, 14, 8);
            lens.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir));
            lens.translate(p.x, p.y, p.z);
            gParts.push(finish(lens, (q) => (q.y > p.y + 0.012 && (q.x - p.x) * side > 0.004 ? col("#e9f4fa") : col(lensTint))));
        }
        // high across the forehead, low round the back of the head
        const strap = new THREE.TorusGeometry(capOut * 0.95, 0.009, 5, 44);
        place(strap, [0, HC.y + 0.07, HC.z - 0.012], [Math.PI / 2 - 0.3, 0, 0]);
        gParts.push(finish(strap, frame));
        const goggles = new THREE.Mesh(mergeGeometries(gParts.map((q) => (q.index ? q.toNonIndexed() : q)))!, new THREE.MeshToonMaterial({ vertexColors: true }));
        goggles.name = "goggles";
        goggles.userData.outline = true;
        goggles.userData.body = true;
        goggles.visible = false;
        joints.head.add(goggles);
    }
    {
        const m = new THREE.Mesh(headSkin, new THREE.MeshToonMaterial({ vertexColors: true }));
        m.material.userData.skin = true;
        m.name = "headSkinMesh";
        m.userData.outline = true;
        m.userData.body = true;
        m.userData.skin = true;
        joints.head.add(m);
    }
    if (headParts.length) {
        const m = new THREE.Mesh(mergeGeometries(headParts.map((g) => (g.index ? g.toNonIndexed() : g)))!, new THREE.MeshToonMaterial({ vertexColors: true }));
        m.name = "hairMesh";
        m.userData.outline = true;
        m.userData.body = true;
        m.userData.hair = true;
        joints.head.add(m);
    }

    // ---------------- face nodes ----------------
    const face = {} as Record<FaceNodeName, THREE.Object3D>;
    // `lift` is how far off the sculpted surface (as a fraction of the head radius) a node sits
    const faceNode = (name: FaceNodeName, parent: THREE.Object3D, dir: THREE.Vector3, lift: number) => {
        const o = new THREE.Object3D();
        o.name = name;
        dir.normalize();
        const dist = headShape.surface([dir.x, dir.y, dir.z]) + lift * R;
        o.position.copy(dir.clone().multiplyScalar(dist).add(HC));
        o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
        parent.add(o);
        face[name] = o;
        return o;
    };
    const faceMat = (hex: string | THREE.Color) => {
        const m = new THREE.MeshToonMaterial({ color: typeof hex === "string" ? col(hex) : hex });
        m.userData.flat = true;
        return m;
    };
    const glintMat = new THREE.MeshBasicMaterial({ color: col("#fbf5e6") });
    const mouthDark = "#3a1a24";

    for (const side of [1, -1] as const) {
        const eye = faceNode(side === 1 ? "eyeL" : "eyeR", joints.head, new THREE.Vector3(side * 0.34, 0.02, 0.94), -0.012);
        const open = new THREE.Group();
        open.name = "open";
        // a thin rim of eye-white behind the iris keeps eyes readable on every skin tone
        const white = new THREE.Mesh(ellipsoid(0.043, 0.063, 0.012, 16, 12), faceMat("#f6eedc"));
        white.position.set(0, -0.002, -0.003);
        open.add(white);
        const iris = new THREE.Mesh(ellipsoid(0.036, 0.056, 0.016, 16, 12), faceMat(app.eyes));
        open.add(iris);
        const g1 = new THREE.Mesh(ellipsoid(0.014, 0.017, 0.006, 8, 6), glintMat);
        g1.position.set(side * 0.009, 0.02, 0.013);
        open.add(g1);
        const g2 = new THREE.Mesh(ellipsoid(0.006, 0.006, 0.004, 6, 4), glintMat);
        g2.position.set(-side * 0.008, -0.022, 0.012);
        open.add(g2);
        if (app.lashes) {
            const lash = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.035, 6), faceMat(app.eyes));
            lash.position.set(side * 0.033, 0.036, 0.004);
            lash.rotation.set(0, 0, -side * 1.0);
            open.add(lash);
        }
        eye.add(open);
        const happy = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.009, 6, 14, Math.PI), faceMat(app.eyes));
        happy.name = "happy";
        happy.position.set(0, -0.01, 0.004);
        happy.visible = false;
        eye.add(happy);
        const closed = new THREE.Mesh(capsule(0.008, 0.045, 6, 3).rotateZ(Math.PI / 2), faceMat(app.eyes));
        closed.name = "closed";
        closed.position.set(0, -0.01, 0.006);
        closed.visible = false;
        eye.add(closed);

        // shades: dark lenses over each eye (the face behind them stays expressive via brows/mouth)
        if (app.accessory === "shades") {
            const shades = new THREE.Group();
            shades.name = "eyewear";
            const lens = new THREE.Mesh(ellipsoid(0.07, 0.056, 0.008, 18, 8), faceMat("#1f1a2e"));
            lens.position.set(side * 0.004, 0.002, 0.024);
            shades.add(lens);
            const glint = new THREE.Mesh(ellipsoid(0.018, 0.008, 0.003, 8, 4), glintMat);
            glint.position.set(side * 0.022, 0.026, 0.032);
            glint.rotation.z = -0.5;
            shades.add(glint);
            eye.add(shades);
        }
        // glasses frame around each eye
        if (app.accessory === "glasses") {
            const ring = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.011, 6, 20), faceMat(app.accessoryColor));
            ring.name = "eyewear";
            ring.position.set(0, 0, 0.022);
            eye.add(ring);
        }

        const brow = faceNode(side === 1 ? "browL" : "browR", joints.head, new THREE.Vector3(side * 0.35, 0.3, 0.9), 0.0);
        const bm = new THREE.Mesh(capsule(0.012, 0.045, 6, 3).rotateZ(Math.PI / 2), faceMat(app.hairStyle === "bald" ? shade(app.skin, 0.55) : app.hair));
        bm.position.z = 0.006;
        brow.add(bm);
    }
    if (app.accessory === "glasses" || app.accessory === "shades") {
        const bridge = new THREE.Mesh(capsule(0.008, 0.05, 5, 2).rotateZ(Math.PI / 2), faceMat(app.accessory === "shades" ? "#1f1a2e" : app.accessoryColor));
        bridge.name = "eyewear";
        bridge.position.copy(new THREE.Vector3(0, 0.0, 1).normalize().multiplyScalar(R * 1.07).add(HC));
        joints.head.add(bridge);
    }

    // the face is fuller than the analytic surface by a few mm: sit the mouth decals on top of it
    const mouth = faceNode("mouth", joints.head, new THREE.Vector3(0, -0.36, 0.93), 0.022);
    const mouthVariant = (name: string, mesh: THREE.Object3D) => {
        mesh.name = name;
        mesh.visible = name === "smile";
        mouth.add(mesh);
    };
    for (const v of MOUTH_VARIANTS) {
        switch (v) {
            case "smile": {
                const m = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.009, 6, 14, Math.PI).rotateZ(Math.PI), faceMat(mouthDark));
                m.position.set(0, 0.022, 0.004);
                mouthVariant(v, m);
                break;
            }
            case "grin": {
                const g = new THREE.Group();
                const hole = new THREE.Mesh(new THREE.CircleGeometry(0.05, 18, Math.PI, Math.PI).scale(1, 0.9, 1), faceMat(mouthDark));
                hole.position.set(0, 0.012, 0.006);
                const teeth = new THREE.Mesh(roundedBox(0.075, 0.016, 0.004, 0.002, 2), faceMat("#ffffff"));
                teeth.position.set(0, 0.004, 0.0085);
                const tongue = new THREE.Mesh(ellipsoid(0.026, 0.014, 0.004, 10, 6), faceMat("#ff6f86"));
                tongue.position.set(0, -0.022, 0.008);
                g.add(hole, teeth, tongue);
                mouthVariant(v, g);
                break;
            }
            case "open": {
                const g = new THREE.Group();
                const hole = new THREE.Mesh(ellipsoid(0.036, 0.044, 0.004, 16, 8), faceMat(mouthDark));
                hole.position.z = 0.006;
                const tongue = new THREE.Mesh(ellipsoid(0.022, 0.014, 0.004, 10, 6), faceMat("#ff6f86"));
                tongue.position.set(0, -0.022, 0.009);
                const teeth = new THREE.Mesh(roundedBox(0.046, 0.012, 0.004, 0.002, 2), faceMat("#ffffff"));
                teeth.position.set(0, 0.03, 0.009);
                g.add(hole, tongue, teeth);
                mouthVariant(v, g);
                break;
            }
            case "frown": {
                const m = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.009, 6, 14, Math.PI), faceMat(mouthDark));
                m.position.set(0, -0.022, 0.004);
                mouthVariant(v, m);
                break;
            }
            case "o": {
                const m = new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.009, 6, 14), faceMat(mouthDark));
                m.position.z = 0.004;
                mouthVariant(v, m);
                break;
            }
            case "flat": {
                const m = new THREE.Mesh(capsule(0.008, 0.04, 6, 3).rotateZ(Math.PI / 2), faceMat(mouthDark));
                m.position.z = 0.004;
                mouthVariant(v, m);
                break;
            }
            case "grit": {
                // clenched teeth: an ink-rimmed bar of teeth with the gaps drawn in
                const g = new THREE.Group();
                const rim = new THREE.Mesh(roundedBox(0.086, 0.036, 0.004, 0.012, 3), faceMat(mouthDark));
                rim.position.z = 0.005;
                const teeth = new THREE.Mesh(roundedBox(0.074, 0.025, 0.004, 0.008, 3), faceMat("#ffffff"));
                teeth.position.z = 0.0075;
                g.add(rim, teeth);
                const seam = new THREE.Mesh(roundedBox(0.07, 0.0035, 0.004, 0.0015, 1), faceMat(mouthDark));
                seam.position.z = 0.0095;
                g.add(seam);
                for (const x of [-0.024, -0.008, 0.008, 0.024]) {
                    const gap = new THREE.Mesh(roundedBox(0.003, 0.022, 0.004, 0.0012, 1), faceMat(mouthDark));
                    gap.position.set(x, 0, 0.0095);
                    g.add(gap);
                }
                mouthVariant(v, g);
                break;
            }
            case "gasp": {
                // a tall gulp of air
                const g = new THREE.Group();
                const hole = new THREE.Mesh(ellipsoid(0.03, 0.05, 0.004, 16, 8), faceMat(mouthDark));
                hole.position.z = 0.006;
                const tongue = new THREE.Mesh(ellipsoid(0.018, 0.012, 0.004, 10, 6), faceMat("#ff6f86"));
                tongue.position.set(0, -0.03, 0.009);
                g.add(hole, tongue);
                mouthVariant(v, g);
                break;
            }
        }
    }

    // hair tail (spring-driven at runtime)
    {
        const o = new THREE.Object3D();
        o.name = "hairTail";
        o.position.copy(tailAnchor);
        joints.head.add(o);
        face.hairTail = o;
        if (tailGeo) {
            const m = new THREE.Mesh(tailGeo, new THREE.MeshToonMaterial({ vertexColors: true }));
            m.name = "hairTailMesh";
            m.userData.outline = true;
            m.userData.body = true;
            o.add(m);
        }
    }

    // grip points in the hands (where held equipment is attached)
    for (const side of ["L", "R"] as const) {
        const grip = new THREE.Object3D();
        grip.name = `grip${side}`;
        grip.position.set(0, -0.06, 0.01);
        joints[`hand${side}`].add(grip);
        face[`grip${side}` as FaceNodeName] = grip;
    }

    // race bib anchor, sitting on the front of the singlet
    {
        const o = new THREE.Object3D();
        o.name = "bib";
        // placed on the sculpted chest surface by the runtime athlete (Athlete constructor)
        o.position.set(0, (0.29 - BODY.spineOffset - BODY.chestOffset) * h, 0.13 * w);
        joints.chest.add(o);
        face.bib = o;
    }

    // medal anchor (in front of the chest)
    {
        const o = new THREE.Object3D();
        o.name = "medal";
        o.position.set(0, 0.2 * h, 0.15 * w);
        joints.chest.add(o);
        face.medal = o;
    }

    // ---------------- merge per joint ----------------
    const bodyMat = new THREE.MeshToonMaterial({ vertexColors: true });
    for (const name of JOINT_NAMES) {
        const list = parts[name];
        if (!list || !list.length) continue;
        const mixed = list.some((g: THREE.BufferGeometry) => !g.index);
        const geos = mixed ? list.map((g: THREE.BufferGeometry) => (g.index ? g.toNonIndexed() : g)) : list;
        const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos)!;
        const mesh = new THREE.Mesh(merged, bodyMat);
        mesh.name = `${name}Mesh`;
        mesh.userData.outline = name === "head";
        mesh.userData.body = true;
        joints[name].add(mesh);
    }

    const height = legLength + BODY.spineOffset * h + BODY.chestOffset * h + BODY.neckOffset * h + BODY.headOffset + HC.y + R;
    return {
        root,
        joints,
        face,
        dims: { hipsHeight: legLength, legLength: legLength, height, shoulderX: BODY.shoulderX * w },
    };
}
