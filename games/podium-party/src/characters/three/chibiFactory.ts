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

    // ---------------- hair ----------------
    const hair = app.hair;
    const hairDark = shade(hair, 0.82);
    const hairPaint: ColorFn = (p) => (p.y < HC.y - 0.02 ? hairDark : col(hair));
    const hr = R * 1.06;
    let tailGeo: THREE.BufferGeometry | null = null;
    let tailAnchor = new THREE.Vector3(0, HC.y + 0.12, HC.z - R * 0.95);

    const addHair = (g: THREE.BufferGeometry) => headParts.push(finish(g, hairPaint));
    const cap = (front: number, side: number, back: number, rad: (t: number, p: number) => number = () => hr) => {
        const g = hairShell((phi) => {
            // angle away from the face, 0..2 (front -> side -> back)
            let a = Math.abs(((phi + Math.PI) % (Math.PI * 2)) - Math.PI) / (Math.PI / 2);
            a = Math.min(2, a);
            const sm = (t: number) => t * t * (3 - 2 * t);
            return (a < 1 ? front + (side - front) * sm(a) : side + (back - side) * sm(a - 1)) + fringe(phi);
        }, rad, 96, 18);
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
    const spike = (dir: THREE.Vector3, len: number, r: number) => {
        dir.normalize();
        const g = new THREE.ConeGeometry(r, len, 8, 1);
        g.translate(0, len / 2, 0);
        g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
        const p = dir.clone().multiplyScalar(hr * 0.86).add(HC);
        g.translate(p.x, p.y, p.z);
        addHair(g);
    };

    switch (app.hairStyle) {
        case "crop":
            bangs(3, 0.9, 0.045);
            cap(0.9, 1.45, 1.9);
            break;
        case "spiky": {
            bangs(3, 0.7, 0.04);
            cap(0.92, 1.4, 1.85);
            const dirs: [number, number, number][] = [
                [0, 1, 0.55],
                [0.45, 0.95, 0.35],
                [-0.45, 0.95, 0.35],
                [0.2, 1, -0.3],
                [-0.25, 1, -0.25],
                [0.65, 0.6, -0.2],
                [-0.65, 0.6, -0.2],
                [0, 0.7, -0.75],
            ];
            dirs.forEach(([x, y, z], i) => spike(new THREE.Vector3(x, y, z), 0.15 + (i % 3) * 0.025, 0.075));
            break;
        }
        case "ponytail": {
            bangs(4, 1.2, 0.05);
            cap(0.95, 1.5, 1.85);
            tailAnchor = new THREE.Vector3(0, HC.y + 0.1, HC.z - R * 1.0);
            const t = smoothLathe(
                [
                    [0.0, 0.02],
                    [0.05, 0.0],
                    [0.075, -0.08],
                    [0.07, -0.2],
                    [0.04, -0.3],
                    [0.0, -0.33],
                ],
                16,
                12
            );
            place(t, [0, 0, -0.04], [0.5, 0, 0]);
            tailGeo = finish(t, hair);
            // hair tie
            headParts.push(finish(place(new THREE.TorusGeometry(0.045, 0.016, 6, 12), tailAnchor.clone().add(new THREE.Vector3(0, 0, -0.015)), [0.5, 0, 0]), app.accessoryColor));
            break;
        }
        case "bob":
            bangs(5, 1.3, 0.042);
            cap(1.0, 2.15, 2.1, (t) => hr * (1 + 0.1 * THREE.MathUtils.smoothstep(t, 1.3, 2.1)));
            break;
        case "afro": {
            const bump = (t: number, p: number) => R * 1.36 * (1 + 0.045 * Math.sin(p * 9) * Math.sin(t * 7));
            const g = hairShell((phi) => 1.12 + 1.05 * backness(phi), bump, 48, 20, R * 0.98);
            place(g, HC.clone().add(new THREE.Vector3(0, 0.05, -0.04)));
            addHair(g);
            break;
        }
        case "buns":
            bangs(3, 0.9, 0.05);
            cap(0.95, 1.5, 1.85);
            for (const side of [1, -1]) {
                addHair(place(ellipsoid(0.085, 0.085, 0.085, 14, 10), [side * 0.15, HC.y + 0.2, HC.z - 0.05]));
            }
            break;
        case "mohawk":
            cap(0.85, 1.6, 1.9, () => R * 1.012);
            for (let i = 0; i < 6; i++) {
                const a = -0.35 + i * 0.38;
                spike(new THREE.Vector3(0, Math.cos(a), -Math.sin(a)), 0.13 + Math.sin((i / 5) * Math.PI) * 0.06, 0.06);
            }
            break;
        case "long": {
            bangs(4, 1.1, 0.045);
            cap(1.0, 1.8, 1.75);
            tailAnchor = new THREE.Vector3(0, HC.y + 0.02, HC.z - R * 0.72);
            const t = roundedBox(0.4, 0.42, 0.09, 0.04, 5);
            place(t, [0, -0.17, -0.03], [0.12, 0, 0]);
            tailGeo = finish(t, (p) => (p.y < -0.33 ? hairDark : col(hair)));
            break;
        }
        case "curly": {
            cap(0.95, 1.5, 1.9);
            for (let i = 0; i < 26; i++) {
                const phi = (i / 26) * Math.PI * 2 * 3.1;
                const theta = 0.25 + (i / 26) * 1.35;
                const dir = new THREE.Vector3(Math.sin(theta) * Math.sin(phi), Math.cos(theta), Math.sin(theta) * Math.cos(phi));
                if (dir.z > 0.55 && dir.y < 0.75) continue;
                addHair(place(ellipsoid(0.05, 0.05, 0.05, 10, 8), dir.multiplyScalar(hr * 1.02).add(HC)));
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
                headParts.push(finish(leaf, gold));
            }
        }
    }
    if (app.accessory === "headband" || app.accessory === "sweatbands") {
        const r = app.hairStyle === "afro" ? R * 1.32 : hr * 0.99;
        const g = new THREE.TorusGeometry(r, 0.024, 8, 36);
        place(g, [0, HC.y + 0.07, HC.z - 0.01], [Math.PI / 2 + 0.18, 0, 0]);
        headParts.push(finish(g, app.accessoryColor));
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
    const headShape = sculptHead(R);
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
            const lens = new THREE.Mesh(ellipsoid(0.07, 0.056, 0.008, 18, 8), faceMat("#1f1a2e"));
            lens.position.set(side * 0.004, 0.002, 0.024);
            eye.add(lens);
            const glint = new THREE.Mesh(ellipsoid(0.018, 0.008, 0.003, 8, 4), glintMat);
            glint.position.set(side * 0.022, 0.026, 0.032);
            glint.rotation.z = -0.5;
            eye.add(glint);
        }
        // glasses frame around each eye
        if (app.accessory === "glasses") {
            const ring = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.011, 6, 20), faceMat(app.accessoryColor));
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
        bridge.position.copy(new THREE.Vector3(0, 0.0, 1).normalize().multiplyScalar(R * 1.07).add(HC));
        joints.head.add(bridge);
    }

    const mouth = faceNode("mouth", joints.head, new THREE.Vector3(0, -0.36, 0.93), -0.012);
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
