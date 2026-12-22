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
import { bezier, capsule as capsuleGeo, catmullRom, euler, fromTo, Geo, mergeGeometries, mergeVertices, Part, sphere, tangent, torus, type Curve, type PartMaterial } from "./kit";
import { sculptHead, type HeadMesh } from "./sculpt/head";
import { faceLook, portraitFor } from "./portrait";
import { headKeepsake, shellNecklace, wristWatch } from "./keepsakes";
import { HATS } from "./wardrobe";
import { BODY, JOINT_NAMES, JOINT_PARENT, type FaceNodeName, type JointName } from "./rig";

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
    // The round primitives already have exact normals. Only weld custom shells.
    const g = geo.normals ? geo : mergeVertices(geo.positionsOnly(), 1e-4).computeVertexNormals();
    const fixed = typeof paint === "function" ? null : typeof paint === "string" ? col(paint) : paint;
    return g.paint(fixed ? () => fixed : (paint as ColorFn));
}

/**
 * Like finish(), but each TRIANGLE takes one colour (sampled at its centroid) while normals stay
 * smooth. Kit stripes then snap to the mesh rows and print crisply instead of smearing between
 * vertices.
 */
function finishCrisp(geo: Geo, paint: ColorFn): Geo {
    const g = mergeVertices(geo.positionsOnly(), 1e-4).computeVertexNormals();
    const p = g.positions;
    const positions: number[] = [];
    const normals: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];
    const byColour = new Map<number, number>();
    const c = new Vector3();
    const src = g.index!;
    for (let i = 0; i < src.length; i += 3) {
        const a = 3 * src[i], b = 3 * src[i + 1], d = 3 * src[i + 2];
        c.set((p[a] + p[b] + p[d]) / 3, (p[a + 1] + p[b + 1] + p[d + 1]) / 3, (p[a + 2] + p[b + 2] + p[d + 2]) / 3);
        const colour = paint(c);
        const rgb = Math.round(colour.r * 255) * 65536 + Math.round(colour.g * 255) * 256 + Math.round(colour.b * 255);
        for (let v = 0; v < 3; v++) {
            // Duplicate vertices at paint boundaries only.
            const key = src[i + v] * 0x1000000 + rgb;
            let id = byColour.get(key);
            if (id === undefined) {
                id = positions.length / 3;
                byColour.set(key, id);
                const j = src[i + v] * 3;
                positions.push(p[j], p[j + 1], p[j + 2]);
                normals.push(g.normals![j], g.normals![j + 1], g.normals![j + 2]);
                colors.push(colour.r, colour.g, colour.b);
            }
            indices.push(id);
        }
    }
    return new Geo(new Float32Array(positions), new Uint32Array(indices), new Float32Array(normals), new Float32Array(colors));
}

/**
 * The sculpted head (./sculpt/head.ts) as a vertex-coloured geometry: skin with a soft blush
 * on the cheeks and a warmer nose tip. The lower face's normals lean forward, the trick
 * cel-shaded games use so a face stays clean and lit instead of growing a shadow "beard"
 * under the chin.
 */
function sculptedHead(h: HeadMesh, R: number, centre: Vector3, skin: string): Geo {
    const n = h.positions.length / 3;
    const pos = new Float32Array(n * 3);
    const nrm = new Float32Array(n * 3);
    const colors = new Float32Array(n * 3);
    const base = col(skin);
    const blush = mix(skin, "#f85042", 0.20);
    const nose = mix(skin, "#da5642", 0.23);
    const ear = mix(skin, "#9c352c", 0.58);
    const shadow = mix(skin, "#562133", 0.36);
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
        ny += front * 0.25;
        nz += front * 0.32;
        const nl = Math.hypot(nx, ny, nz);
        nrm[i * 3] = nx / nl;
        nrm[i * 3 + 1] = ny / nl;
        nrm[i * 3 + 2] = nz / nl;
        c.copyFrom(base);
        // A warm falloff on the temples and beneath the chin unifies the cel cut and key light.
        const peripheral = smoothstep(Math.abs(x) / R, 0.52, 1) * 0.46 + smoothstep(-y / R, 0.49, 0.9) * 0.72;
        const temple = smoothstep(y / R, 0.205, 0.52) * (1 - smoothstep(y / R, 0.47, 0.75));
        const cheek = Math.exp(-((Math.abs(x / R) - 0.48) ** 2 * 11 + (y / R + 0.24) ** 2 * 67)) * front;
        lerpTo(shadow, Math.min(1, peripheral + 0.28 * temple));
        const softLight = 0.056 * cheek;
        c.r += softLight;
        c.g += softLight * 0.77;
        c.b += softLight * 0.71;
        for (const ch of h.cheeks) {
            const d2 = (x - ch[0]) ** 2 / (0.2 * R) ** 2 + (y - ch[1]) ** 2 / (0.13 * R) ** 2 + (z - ch[2]) ** 2 / (0.2 * R) ** 2;
            const t = Math.exp(-d2 * 1.3);
            if (t > 0.01) lerpTo(blush, t);
        }
        const dn = Math.hypot(x - h.nose[0], y - h.nose[1], z - h.nose[2]) / (0.18 * R);
        if (dn < 1) lerpTo(nose, (1 - smoothstep(dn, 0.48, 1)) * 0.95);
        if (Math.abs(x) > 0.91 * R && z > 0) {
            const d = Math.hypot((Math.abs(x) / R - 1.013) / 0.075, (y / R + 0.15) / 0.135);
            const conch = (1 - smoothstep(d, 0.68, 1.26)) * smoothstep(z / R, 0.05, 0.11);
            lerpTo(ear, conch);
            lerpTo(base, 0.58 * conch * (1 - smoothstep(d, 0.16, 0.62)));
        }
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

/** A rounded wire from one measured point to another. Used for bridges and spectacle arms. */
function wire(a: Vector3, b: Vector3, radius: number, colour: string): Geo {
    const d = b.subtract(a);
    const enamel = col(colour);
    return capsule(radius, d.length(), 8, 2).place(lerpV(a, b, 0.5), fromTo(new Vector3(0, 1, 0), unit(d))).paint(() => enamel);
}

/** Gasket and enamel trim with a curved, mirrored lens. The reflected sky has two hard glints. */
const lenses = new Map<string, Geo>();
function lens(rx: number, ry: number, dark = false): Geo {
    const key = `${rx},${ry},${dark}`;
    const cached = lenses.get(key);
    if (cached) return cached.clone();
    const gasket = torus(rx, dark ? 0.006 : 0.0105, 7, 28).scale(1, ry / rx, 1);
    const trim = torus(rx - 0.006, 0.0038, 5, 28).scale(1, ry / rx, 1).translate(0, 0, 0.009);
    const sky = col(dark ? "#6a6288" : "#73e2ec");
    const ground = col(dark ? "#21152b" : "#185491");
    const mirror = ellipsoid(rx - 0.003, ry - 0.003, 0.012, 22, 12).translate(0, 0, 0.008);
    mirror.paint((p) => lerpColor(ground, sky, smoothstep((p.y - p.x * 0.18) / ry, -0.15, 0.68)));
    const glint = ellipsoid(rx * 0.31, ry * 0.11, 0.0025, 10, 5).place([-rx * 0.22, ry * 0.4, 0.019], [0, 0, 0.53]);
    const fleck = ellipsoid(0.004, 0.004, 0.0015, 8, 5).translate(rx * 0.45, -ry * 0.39, 0.0185);
    const shape = mergeGeometries([
        finish(gasket, "#20172f"), finish(trim, dark ? "#ebaf55" : "#3f4890"), mirror,
        finish(glint, "#fff9ec"), finish(fleck, "#e5ffff"),
    ]);
    lenses.set(key, shape);
    return shape.clone();
}

/** One eye of a pair of star-shaped sunglasses: a fat pink frame round a dark lens. */
function starFrame(side: number): Geo {
    const at = (i: number, r: number, z: number): [number, number, number] => {
        const a = (i / 10) * Math.PI * 2 + side * 0.09;
        const k = i % 2 ? 0.6 : 1;
        return [Math.sin(a) * r * k, Math.cos(a) * r * k, z];
    };
    const ring = (r0: number, z0: number, r1: number, z1: number, colour: string) => {
        const p: number[] = [];
        const idx: number[] = [];
        for (let i = 0; i < 10; i++) {
            const v = p.length / 3;
            p.push(...at(i, r0, z0), ...at(i + 1, r0, z0), ...at(i, r1, z1), ...at(i + 1, r1, z1));
            idx.push(v, v + 2, v + 1, v + 1, v + 2, v + 3);
        }
        return finish(Geo.from(p, idx).computeVertexNormals(), colour);
    };
    return mergeGeometries([
        ring(0.112, -0.006, 0.112, 0.012, "#c93a68"), ring(0.112, 0.012, 0.084, 0.018, "#ff5f8f"),
        ring(0.084, 0.018, 0.078, 0.01, "#ffd1de"), ring(0.078, 0.01, 0.0001, 0.018, "#2a1c3a"),
        finish(ellipsoid(0.017, 0.006, 0.002, 10, 5).place([-0.02, 0.022, 0.0175], [0, 0, 0.6]), "#fff9ec"),
    ]);
}

/** The elastic terminates at the rim, leaving the glass clear both on the forehead and in use. */
function goggleStrap(centre: Vector3, radius: number, up: boolean): Geo {
    const pos: number[] = [];
    const idx: number[] = [];
    const steps = 48;
    const a0 = up ? 0.55 : 0.59;
    for (let i = 0; i <= steps; i++) {
        const a = a0 + (Math.PI * 2 - a0 * 2) * i / steps;
        const c = Math.cos(a);
        const h = up ? 0.098 + 0.055 * c : 0.028 - 0.030 * c;
        // A thick cap bulges at the sides, but a lowered lens always sits on the face.
        const r = up ? radius : 0.267 + (radius - 0.267) * smoothstep(1 - c, 0.17, 0.78);
        for (const y of [h - 0.011, h + 0.011]) {
            const radial = Math.sqrt(r * r - y * y);
            const ears = (up ? 0 : Math.max(0, 0.268 - r)) * Math.exp(-c * c * 14);
            pos.push(centre.x + Math.sin(a) * (radial + ears), centre.y + y, centre.z + c * radial - 0.004);
        }
        const v = 2 * i;
        if (i < steps) idx.push(v, v + 2, v + 1, v + 2, v + 3, v + 1);
    }
    return finish(Geo.from(pos, idx), "#211e37");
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
export function buildChibi(wants: Appearance): BuiltCharacter {
    // tall hair is combed flat under a hat
    const flat: Partial<Record<Appearance["hairStyle"], Appearance["hairStyle"]>> = { spiky: "crop", mohawk: "crop", afro: "crop", curly: "crop", buns: "bob", ponytail: "long" };
    const app = HATS.includes(wants.accessory) ? { ...wants, hairStyle: flat[wants.hairStyle] ?? wants.hairStyle } : wants;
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
    const HC = new Vector3(0, BODY.headCenter + 0.024, 0.018);
    // the sculpted head is its own (skin) mesh; hair and headwear are merged into another
    const headShape = sculptHead(R, portraitFor(app).shape);
    const headSkin = sculptedHead(headShape, R, HC, skin);
    const headParts: Geo[] = [];
    // headbands and laurels: off in the pool, under a swim cap
    const headwear: Geo[] = [];

    // ---------------- hair ----------------
    // Every style is a fitted cap with a clean, tucked hairline plus layers of tapered locks:
    // each lock swells off the scalp and thins to a point, its underside a shade darker, so
    // the silhouette reads as cut hair (fringes, feathered sides, spikes, ringlets) in print.
    const hair = app.hair;
    const hairDark = mix(hair, "#160e23", 0.57);
    const hairTop = mix(hair, "#ffac69", 0.055);
    const hairPaint: ColorFn = (p) => lerpColor(hairDark, hairTop, smoothstep(p.y - HC.y, -0.12, 0.23));
    const hr = R * 1.06;
    let tailGeo: Geo | null = null;
    let tailAnchor = new Vector3(0, HC.y + 0.12, HC.z - R * 0.95);

    const addHair = (g: Geo) => headParts.push(finish(g, hairPaint));
    // the sculpted head is fuller than a sphere low at the back: caps hug its real surface
    const scalp = (t: number, p: number) => headShape.surface([Math.sin(t) * Math.sin(p), Math.cos(t), Math.sin(t) * Math.cos(p)]);
    // The lower skull narrows sharply behind the ears, particularly on lean heads.
    // Sink the open edge into the actual skull after placement, including the cap offset.
    const tuckRim = (g: Geo, segments: number) => {
        const positions = g.positions;
        for (let i = (g.count - segments - 1) * 3; i < positions.length; i += 3) {
            const dir = unit(new Vector3(positions[i] - HC.x, positions[i + 1] - HC.y, positions[i + 2] - HC.z));
            const r = headShape.surface([dir.x, dir.y, dir.z]) - 0.005;
            positions[i] = HC.x + r * dir.x;
            positions[i + 1] = HC.y + r * dir.y;
            positions[i + 2] = HC.z + r * dir.z;
        }
    };
    const cap = (front: number, side: number, back: number, radFn: (t: number, p: number) => number = () => hr) => {
        // Cut the short styles just above the ear so the sculpted lobes come through cleanly.
        const rad = (t: number, p: number) => Math.max(radFn(t, p), Math.min(scalp(t, p), R * 1.02) + 0.01);
        const g = hairShell(
            (phi) => {
                // angle away from the face, 0..2 (front -> side -> back)
                let a = Math.abs(((phi + Math.PI) % (Math.PI * 2)) - Math.PI) / (Math.PI / 2);
                a = Math.min(2, a);
                const sm = (t: number) => t * t * (3 - 2 * t);
                // the nape hairline runs level across the back, dropping just behind the ears
                const cut = side < 1.7 ? 1.36 : side;
                return a < 1 ? front + (cut - front) * sm(a) : cut + (back - cut) * sm(Math.min(1, (a - 1) * 1.9));
            },
            rad,
            96,
            22
        );
        g.place(HC.add(new Vector3(0, 0.004, -0.004)));
        tuckRim(g, 96);
        addHair(g);
    };
    /** Unit direction from the head centre: theta from the crown, phi round from the face (+X = left). */
    const sph = (theta: number, phi: number) => new Vector3(Math.sin(theta) * Math.sin(phi), Math.cos(theta), Math.sin(theta) * Math.cos(phi));
    const lockColor = mix(hair, "#ffc284", 0.135);
    // Each strand retains its tangent and cross-section coordinate through the draw-call
    // merge, so the sheen travels along a curved lock even when it leaves the scalp.
    const hairFlow = new Map<Geo, Float32Array>();
    const mergeHair = (parts: Geo[]) => {
        const geo = mergeGeometries(parts);
        const flow = new Float32Array(geo.count * 4);
        let offset = 0;
        for (const part of parts) {
            const data = hairFlow.get(part);
            if (data) flow.set(data, offset);
            offset += part.count * 4;
        }
        hairFlow.set(geo, flow);
        return geo;
    };
    /**
     * A tapered lock along `curve`: an elliptical section `width` wide (across the scalp) and
     * `thick` deep, swelling a little after the root and closing to a point at the tip. `out(p)`
     * gives the outward direction at a point (thickness axis); the side facing in is darker.
     */
    const taperedLock = (curve: Curve, width: number, thick: number, out: (p: Vector3) => Vector3, widthAxis?: Vector3, segs = 10, radial = 8, dark = hairDark): Geo => {
        const positions: number[] = [];
        const colors: number[] = [];
        const indices: number[] = [];
        const flow = new Float32Array((radial * segs + 2) * 4);
        const T = new Vector3();
        const W = new Vector3();
        const N = new Vector3();
        for (let i = 0; i < segs; i++) {
            const t = i / segs;
            const c = curve.point(t);
            tangent(curve, t, T);
            if (widthAxis) unit(addScaled(W.copyFrom(widthAxis), T, -dot(T, widthAxis)));
            else unit(crossInto(W, T, out(c)));
            unit(crossInto(N, W, T));
            const taper = Math.pow(1 - Math.pow(t, 2.08), 1.09) * (0.86 + 0.42 * Math.sin(Math.min(1, t * 1.8) * Math.PI * 0.5));
            const hw = (width / 2) * taper;
            const ht = (thick / 2) * taper;
            for (let k = 0; k < radial; k++) {
                const a = (k / radial) * Math.PI * 2;
                const ca = Math.cos(a);
                const sa = Math.sin(a);
                // A shallow groove cuts into the outside of larger locks. A travelling
                // highlight runs beside it, narrowing toward the tip with the taper.
                const groove = radial > 10 && sa > 0.4 ? Math.exp(-((ca - 0.22) ** 2) * 20) : 0;
                const depth = ht * (sa - 0.195 * groove);
                const px = c.x + W.x * hw * ca + N.x * depth;
                const py = c.y + W.y * hw * ca + N.y * depth;
                const pz = c.z + W.z * hw * ca + N.z * depth;
                const j = 4 * (i * radial + k);
                flow[j] = T.x;
                flow[j + 1] = T.y;
                flow[j + 2] = T.z;
                flow[j + 3] = ca * Math.min(1.1, width * 8.5) + 0.035 * Math.sin(4 * t);
                positions.push(px, py, pz);
                const cc = lerpColor(dark, lockColor, (0.54 + 0.48 * Math.sin(t * 2.92)) * (0.21 + 0.85 * smoothstep(sa, -0.34, 0.9) - groove * 0.5));
                colors.push(cc.r, cc.g, cc.b);
            }
        }
        // A single vertex at the tip and one at the root. Closing the section prevents
        // visible holes when a long or tightly curled lock lifts above its neighbours.
        const tip = curve.point(1);
        const root = curve.point(0);
        const end = segs * radial;
        positions.push(tip.x, tip.y, tip.z, root.x, root.y, root.z);
        colors.push(lockColor.r, lockColor.g, lockColor.b, dark.r, dark.g, dark.b);
        for (let i = 0; i < segs; i++) {
            for (let k = 0; k < radial; k++) {
                const a = i * radial + k;
                const b = i * radial + ((k + 1) % radial);
                if (i === 0) indices.push(end + 1, a, b);
                if (i === segs - 1) indices.push(a, end, b);
                else indices.push(a, a + radial, b, b, a + radial, b + radial);
            }
        }
        const geo = Geo.from(positions, indices, colors).computeVertexNormals();
        flow.copyWithin(end * 4, (end - 1) * 4, end * 4);
        flow.copyWithin((end + 1) * 4, 0, 4);
        flow[end * 4 + 3] = 0;
        flow[(end + 1) * 4 + 3] = 0;
        hairFlow.set(geo, flow);
        return geo;
    };
    const outFromHead = (p: Vector3) => unit(p.subtract(HC));
    // Art-directed waves in head-radius units. These keep a broad, smooth section through
    // the crest, even where a tuft reverses direction and its tangent points off the scalp.
    type Point = [number, number, number];
    const wave = (points: Point[], width: number, thick: number, axis?: Point) => {
        const path = catmullRom(points.map(([x, y, z]) => new Vector3(R * x, R * y, R * z).addInPlace(HC)));
        headParts.push(taperedLock(path, width * R, thick * R, outFromHead, axis ? new Vector3(...axis) : undefined, 16, width > 0.36 ? 14 : 9));
    };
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
        tailGeo = mergeHair(geos);
    };

    const hasBand = app.accessory === "headband" || app.accessory === "sweatbands";
    const templeLocks = (length: number, sweep = 0) => {
        for (const side of [-1, 1]) {
            const phi = side * 1.17;
            surfaceLock(sph(0.95, phi - sweep), sph(length, phi), 0.069, 0.04, hr * 0.95, hr * 0.992);
            surfaceLock(sph(0.86, phi + side * 0.18), sph(length - 0.15, phi + side * 0.115), 0.062, 0.042, hr * 0.97, hr);
        }
    };

    switch (app.hairStyle) {
        case "crop": {
            // Part on the right. The fringe sweeps across the forehead in one big comma.
            cap(1.02, 1.46, 2.31);
            wave([[-0.68, 0.52, 0.38], [-0.41, 0.78, 0.68], [0.23, 0.79, 0.78], [0.69, 0.54, 0.74], [0.79, 0.28, 0.6]], 0.5, 0.28);
            wave([[-0.59, 0.5, 0.48], [-0.36, 0.64, 0.85], [0.1, 0.55, 0.96], [0.49, 0.41, 0.94]], 0.3, 0.2);
            wave([[-0.52, 0.52, 0.44], [-0.81, 0.58, 0.45], [-0.96, 0.37, 0.38], [-0.96, 0.15, 0.36]], 0.33, 0.16);
            wave([[-0.4, 0.7, 0.33], [-0.05, 1.02, 0.43], [0.5, 1.04, 0.26], [0.77, 0.83, -0.09]], 0.52, 0.24);
            templeLocks(1.68);
            layers([[1.06, 0.55, 0.005], [1.53, 0.58, 0.002]], 1.93, Math.PI * 2 - 1.93, 7, 0.102, 0.04);
            break;
        }
        case "spiky": {
            // Vance combs his peaks back into a high fan. The player's cut is a side part
            // with a wide breaking wave and split tips at the crown.
            cap(1.075, 1.48, 2.405);
            const comet = app.portrait === "vance";
            if (comet) {
                for (let i = -2; i <= 2; i++) {
                    const x = i * 0.34;
                    const h = 1.58 - Math.abs(i) * 0.26;
                    wave([[x * 0.71, 0.52, 0.58], [x, 0.83, 0.61], [x * 1.31, h * 0.9, 0.31], [x * 1.51 + 0.13, h, -0.19], [x * 1.43 + 0.19, h + 0.07, -0.55]], 0.51, 0.39, [-1, 0, 0]);
                }
                wave([[-0.67, 0.44, 0.45], [-0.44, 0.74, 0.81], [-0.16, 1.11, 0.85], [0.27, 1.28, 0.66], [0.62, 1.25, 0.42]], 0.49, 0.32);
            } else {
                wave([[-0.38, 0.67, 0.22], [-0.46, 1.09, 0.13], [-0.26, 1.42, -0.06], [0.23, 1.54, -0.44]], 0.89, 0.45, [-1, 0, 0]);
                wave([[0.05, 0.57, 0.28], [0.37, 1.04, 0.3], [0.78, 1.23, -0.02], [1.04, 1.09, -0.67]], 0.73, 0.53, [-1, 0, 0]);
                wave([[-0.69, 0.4, 0.35], [-0.54, 0.85, 0.52], [-0.19, 1.22, 0.51], [0.46, 1.45, 0.25], [0.87, 1.59, -0.28]], 0.83, 0.53);
                wave([[-0.53, 0.48, 0.44], [-0.41, 0.74, 0.86], [-0.04, 0.91, 0.96], [0.47, 1.12, 0.68], [0.74, 1.34, 0.25], [0.72, 1.44, -0.10]], 0.53, 0.29);
                wave([[-0.31, 0.57, 0.64], [0.04, 0.72, 0.91], [0.59, 0.85, 0.71], [0.96, 1.07, 0.33], [1.11, 1.22, -0.1]], 0.39, 0.28);
                wave([[-0.38, 0.65, 0.45], [-0.58, 0.63, 0.78], [-0.68, 0.51, 0.83], [-0.61, 0.32, 0.93], [-0.49, 0.26, 0.96]], 0.245, 0.15);
                wave([[-0.68, 0.54, 0.11], [-0.85, 0.94, 0.09], [-0.83, 1.18, -0.16], [-0.62, 1.3, -0.63]], 0.47, 0.27);
                wave([[-0.46, 0.63, 0.11], [-0.59, 1.12, 0.01], [-0.42, 1.45, 0.01], [0.02, 1.61, -0.14]], 0.185, 0.164);
            }
            wave([[-0.6, 0.36, 0.42], [-0.87, 0.65, 0.31], [-1.04, 0.72, -0.17], [-0.92, 0.92, -0.65]], 0.46, 0.39);
            wave([[0.5, 0.48, 0.43], [0.87, 0.62, 0.41], [1.08, 0.67, 0.05], [1.18, 0.81, -0.43]], 0.45, 0.31);
            for (const side of [-1, 1]) {
                wave([[0.32 * side, 0.62, -0.4], [0.5 * side, 0.87, -0.56], [0.44 * side, 0.85, -0.92], [0.3 * side, 0.61, -1.12]], 0.68, 0.39);
            }
            templeLocks(1.81, 0.12);
            layers([[1.08, 0.61, 0.017], [1.55, 0.7, 0.002]], 1.73, Math.PI * 2 - 1.73, 7, 0.125, 0.061);
            for (const side of [-1, 1]) {
                wave([[side * 0.89, 0.24, -0.17], [side * 0.94, -0.09, -0.51], [side * 0.84, -0.29, -0.69], [side * 0.93, -0.51, -0.68]], 0.32, 0.23);
            }
            break;
        }
        case "ponytail": {
            // A high, tied cascade. The whole fan follows the spring, including the flipped ends.
            cap(1.07, 1.48, 2.36);
            tailAnchor = new Vector3(0.093, HC.y + 0.201, HC.z - 0.133);
            const tie = unit(tailAnchor.subtract(HC));
            for (let i = 0; i < 9; i++) {
                const phi = -1.48 + (i / 8) * 2.96;
                surfaceLock(sph(1.03, phi), lerpV(tie, sph(0.9, phi), 0.09), 0.106, 0.047, hr * 0.93, hr * 1.06);
            }
            wave([[-0.48, 0.58, 0.35], [-0.07, 0.84, 0.79], [0.51, 0.66, 0.88], [0.87, 0.19, 0.63]], 0.48, 0.29);
            wave([[-0.6, 0.54, 0.35], [-0.84, 0.45, 0.64], [-0.98, 0.06, 0.49], [-0.96, -0.17, 0.46]], 0.22, 0.13);
            wave([[-0.15, 0.56, 0.59], [0, 0.52, 0.95], [0.35, 0.42, 0.92], [0.55, 0.4, 0.9]], 0.21, 0.105);
            templeLocks(1.86, 0.18);
            const cascade: Geo[] = [];
            // A scarf knotted at the tie, with the two ends caught in the wind.
            for (const sign of [-1, 1]) {
                const petal = ellipsoid(0.077, 0.035, 0.024, 14, 9).place(tailAnchor.add(new Vector3(sign * 0.063, 0.038, 0.064)), [0.03, 0, sign * 0.57]);
                headParts.push(finish(petal, app.accessoryColor));
            }
            headParts.push(finish(ellipsoid(0.032, 0.028, 0.028, 12, 8).place(tailAnchor.add(new Vector3(0, 0.015, 0.076))), "#ffe9ba"));
            for (let i = -2; i <= 2; i++) {
                const lateral = i * 0.038;
                const lift = 0.035 * Math.abs(i);
                const path = catmullRom([
                    new Vector3(lateral * 0.25, -0.013, 0.015),
                    new Vector3(lateral * 0.64 + 0.053, 0.071 - lift * 0.36, -0.075),
                    new Vector3(lateral + 0.132, 0.05 - lift, -0.157),
                    new Vector3(lateral * 1.16 + 0.194, -0.115, -0.241 + lift),
                    new Vector3(lateral + 0.184, -0.328 - lift * 0.62, -0.23 + lift),
                    new Vector3(lateral + 0.259, -0.398 - lift * 0.65, -0.284 + lift * 0.8),
                ]);
                cascade.push(taperedLock(path, 0.146, 0.128, outFromHead, new Vector3(-1, 0, 0), 20, 14));
            }
            tailGeo = mergeHair(cascade);
            for (const [d, color] of [[0.01, app.accessoryColor], [0.032, "#ffc24a"]] as const) {
                const ring = torus(0.063, 0.015, 7, 20).place(tailAnchor.add(tie.scale(d)), fromTo(new Vector3(0, 0, 1), tie));
                headParts.push(finish(ring, color));
            }
            break;
        }
        case "bob": {
            // Jaw-length pageboy with two large curving panels turning back under the chin.
            cap(1.03, 2.14, 2.49, (t) => hr * (1 + 0.132 * smoothstep(t, 0.72, 1.67)));
            fringeLocks(6, 1.6, 0.42, 1.09, 0.095, -0.08, 0.002);
            wave([[0.4, 0.72, 0.24], [0.19, 0.85, 0.68], [-0.25, 0.69, 0.90], [-0.77, 0.36, 0.72], [-0.94, 0.18, 0.46]], 0.43, 0.29);
            wave([[0.43, 0.69, 0.38], [0.65, 0.66, 0.65], [0.88, 0.32, 0.65], [0.9, -0.37, 0.47]], 0.37, 0.26);
            for (const side of [-1, 1]) {
                for (let i = 0; i < 4; i++) {
                    const phi = (1.1 + i * 0.35) * side;
                    const x = Math.sin(phi);
                    const z = Math.cos(phi);
                    wave([[x * 0.35, 0.64, z * 0.35], [x * 0.72, 0.73, z * 0.72], [x * 1.14, -0.07, z * 1.14], [x * 1.1, -0.49, z * 1.1], [x * 0.77, -0.64, z * 0.99]], 0.63, 0.23);
                }
            }
            layers([[1.37, 0.97, -0.008]], 2.24, 4.04, 6, 0.143, 0.076);
            break;
        }
        case "afro": {
            // A continuous rounded silhouette under staggered, overlapping clouds of curls.
            cap(1.11, 1.39, 2.37);
            const bump = (t: number, p: number) => R * 1.31 * (1 + 0.035 * Math.sin(p * 9) * Math.sin(t * 7));
            const shell = hairShell((phi) => 1.32 + 1.15 * backness(phi) ** 1.5, bump, 60, 24, R * 0.93);
            const centre = HC.add(new Vector3(0, 0.036, -0.026));
            addHair(shell.place(centre));
            for (const [row, count] of [[0.24, 5], [0.66, 10], [1.03, 13], [1.36, 14]]) {
                for (let i = 0; i < count; i++) {
                    const phi = (i + row * 1.67) * Math.PI * 2 / count;
                    const theta = row + backness(phi) * row * 0.54 + 0.075 * Math.sin(5 * i);
                    if (Math.cos(phi) > 0.47 && theta > 1.17) continue;
                    const radius = (0.057 + 0.009 * Math.sin(i * 29 + row * 40)) * (row > 1.32 ? 0.88 : 1);
                    const p = sph(theta, phi).scaleInPlace(R * 1.19).addInPlace(centre);
                    addHair(ellipsoid(radius, radius, radius, 10, 8).place(p));
                }
            }
            // Short curls break up the overhang at the hairline.
            for (let i = 0; i < 8; i++) {
                const p = (i - 3.5) * 0.239;
                const theta = 1.14 + 0.085 * Math.cos(1.75 * i);
                const radius = 0.048 + 0.007 * Math.cos(i * 4.3);
                addHair(ellipsoid(radius, radius, radius, 10, 6).place(sph(theta, p).scaleInPlace(R * 1.224).addInPlace(centre)));
            }
            templeLocks(1.73);
            break;
        }
        case "buns": {
            cap(1.11, 1.5, 2.41);
            templeLocks(1.8);
            wave([[0.47, 0.62, 0.39], [0.15, 0.75, 0.82], [-0.23, 0.56, 0.94], [-0.56, 0.57, 0.82], [-0.69, 0.63, 0.53]], 0.32, 0.19);
            wave([[-0.6, 0.48, 0.51], [-0.12, 0.87, 0.75], [0.47, 0.62, 0.82], [0.79, 0.37, 0.66]], 0.47, 0.26);
            for (const side of [1, -1]) {
                const c = new Vector3(side * 0.224, HC.y + 0.239, HC.z - 0.032);
                const dir = unit(c.subtract(HC));
                addHair(ellipsoid(0.134, 0.138, 0.131, 18, 12).place(c));
                // Two staggered tiers of tightly twisted puffs tied in gold at the base.
                for (let i = 0; i < 13; i++) {
                    const p = sph(0.26 + Math.acos(1 - i / 7.0) * 0.88, 2.399 * i);
                    const r = 0.065 + 0.007 * Math.cos(4.5 * i);
                    addHair(ellipsoid(r, r, r, 9, 7).place(c.add(p.scale(0.095))));
                }
                for (const distance of [0.063, 0.086]) {
                    const cord = torus(0.127, 0.012, 6, 28).place(c.subtract(dir.scale(distance)), fromTo(new Vector3(0, 0, 1), dir));
                    headParts.push(finish(cord, distance < 0.07 ? "#ffb331" : "#fff2a2"));
                }
                const jewel = HC.add(new Vector3(side * 0.219, 0.129, 0.097));
                for (let i = 0; i < 3; i++) {
                    headParts.push(finish(ellipsoid(0.015, 0.015, 0.015, 10, 6).place(jewel.add(new Vector3(-side * 0.009 * i, i * 0.013, i * 0.021))), "#ffcc6e"));
                }
                for (let i = 0; i < 5; i++) {
                    const phi = side * (0.75 + i * 0.45);
                    surfaceLock(sph(1.34, phi), lerpV(dir, sph(1.3, phi), 0.18), 0.12, 0.045, hr * 0.955, hr * 1.04);
                }
            }
            break;
        }
        case "mohawk": {
            // A blunt, close fade beneath a fan of tall swept points.
            const sides = hairShell(
                (phi) => 1.02 + 0.29 * smoothstep(backness(phi), 0, 0.5) + 0.91 * smoothstep(backness(phi), 0.5, 0.88),
                (t, p) => Math.min(scalp(t, p), R * 1.01) + 0.008, 68, 18
            );
            const stubble = mix(hair, app.skin, 0.55);
            headParts.push(finish(sides.place(HC), (p) => lerpColor(stubble, col(hair), smoothstep(p.y - HC.y, 0.06, 0.195))));
            for (let i = 0; i < 9; i++) {
                const theta = -1.46 + i * 0.285;
                const d0 = unit(new Vector3(0, Math.cos(theta), Math.sin(theta)));
                const len = 0.077 + Math.sin((i / 8) * Math.PI) * 0.095;
                const sweep = d0.scale(0.82).addInPlace(new Vector3(Math.sin(i * 2.8) * 0.16, 0.34, -0.6));
                freeLock(d0, sweep, len, 0.143, 0.102, 0.19, R * 0.9, new Vector3(-1, 0, 0));
            }
            wave([[-0.14, 0.56, 0.45], [-0.15, 0.96, 0.71], [0.04, 1.22, 0.72], [0.07, 1.41, 0.53]], 0.41, 0.32, [-1, 0, 0]);
            break;
        }
        case "long": {
            // Centre part, windswept curtains and flipped ends framing the cheeks.
            cap(0.98, 1.82, 2.45);
            for (const side of [-1, 1]) {
                wave([[0.03 * side, 0.64, 0.39], [0.42 * side, 0.82, 0.64], [0.84 * side, 0.51, 0.64], [1.01 * side, -0.22, 0.48], [1.18 * side, -0.66, 0.34], [0.96 * side, -0.93, 0.1]], 0.59, 0.41);
                wave([[0.13 * side, 0.6, 0.48], [0.56 * side, 0.88, 0.29], [1.07 * side, 0.31, 0.08], [1.09 * side, -0.51, -0.03], [1.24 * side, -0.85, -0.35], [0.94 * side, -1.2, -0.44]], 0.64, 0.42);
                wave([[0.08 * side, 0.68, 0.34], [0.64 * side, 0.63, -0.48], [1.0 * side, -0.12, -0.53], [0.82 * side, -0.69, -0.74], [1.04 * side, -1.18, -0.92]], 0.72, 0.43);
                surfaceLock(sph(0.47, side * 0.08), sph(1.3, side * 0.97), 0.089, 0.051, hr * 0.97, hr * 1.1, 0.016);
            }
            tailAnchor = new Vector3(0, HC.y + 0.02, HC.z - R * 0.72);
            tailBundle(
                [-0.15, -0.09, -0.03, 0.03, 0.09, 0.15].map((x, i) => ({ x, z: -0.02 - Math.cos(x * 6) * 0.03, len: 0.4 + (i % 2) * 0.04, width: 0.1, thick: 0.05, swing: x * 0.15 })),
                new Vector3(0, -0.15, 0.12)
            );
            break;
        }
        case "curly": {
            cap(1.08, 1.43, 2.4, (t, p) => hr * (1.05 + 0.047 * Math.cos(p * 11) * Math.sin(t * 8)));
            templeLocks(1.72);
            // ringlets: little helical locks all over, tighter at the front
            for (let i = 0; i < 43; i++) {
                const phi = i * 2.39996;
                const theta = 0.11 + Math.sqrt(i / 43) * 1.66;
                const d = sph(theta, phi);
                if (d.z > 0.38 && d.y < 0.5) continue;
                const base = d.scale(hr * 1.035).addInPlace(HC);
                const down = unit(downAt(theta, phi));
                const side = unit(crossInto(new Vector3(), down, d));
                const pts: Vector3[] = [];
                for (let k = 0; k <= 8; k++) {
                    const u = k / 8;
                    const a = u * Math.PI * 1.7 + i;
                    const p = addScaled(base.clone(), down, u * 0.06);
                    addScaled(p, d, 0.025 + Math.sin(a) * 0.025);
                    pts.push(addScaled(p, side, Math.cos(a) * 0.02));
                }
                addHair(ellipsoid(0.037, 0.037, 0.037, 8, 6).place(addScaled(base.clone(), down, 0.027)));
                headParts.push(taperedLock(catmullRom(pts), 0.077, 0.064, outFromHead, down, 12, 8));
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
    if (hasBand) {
        // Ribbed terry band. Each adjacent ribbon shares a contour but has its own colour
        // vertices, keeping the stripes crisp right around the head. Edges turn into the hair.
        const scale = app.hairStyle === "afro" ? 1.39 : app.hairStyle === "curly" ? 1.22 : app.hairStyle === "bald" ? 1.02 : 1.12;
        const main = app.accessoryColor;
        const stripe = sameColor(col(main), col(app.top)) ? app.topAccent : app.top;
        const highlight = sameColor(col(main), col(app.topAccent)) ? "#fff4da" : app.topAccent;
        const bands: [number, number, string][] = [
            [-0.034, -0.03, stripe], [-0.03, -0.022, main], [-0.022, -0.012, stripe], [-0.012, -0.006, main],
            [-0.006, 0.012, highlight], [0.012, 0.018, main], [0.018, 0.025, stripe], [0.025, 0.03, main], [0.03, 0.034, stripe],
        ];
        const size = 64;
        const positions: number[] = [];
        const colors: number[] = [];
        const indices: number[] = [];
        for (const [y0, y1, hex] of bands) {
            const color = col(hex);
            const base = positions.length / 3;
            for (let k = 0; k < size; k++) {
                const a = k * Math.PI * 2 / size;
                for (const dy of [y0, y1]) {
                    const y = 0.086 + 0.047 * Math.cos(a) + 0.006 * Math.sin(a * 2) + dy;
                    const inset = Math.abs(dy) > 0.033 ? 0.035 : 0;
                    const radius = Math.sqrt((R * scale) ** 2 - y * y) + 0.006 - 0.007 * (dy / 0.032) ** 4 - inset;
                    positions.push(HC.x + Math.sin(a) * radius, HC.y + y, HC.z + Math.cos(a) * radius);
                    colors.push(color.r, color.g, color.b);
                }
                const v = base + k * 2;
                const next = base + ((k + 1) % size) * 2;
                indices.push(v, next, v + 1, next, next + 1, v + 1);
            }
        }
        headwear.push(Geo.from(positions, indices, colors).computeVertexNormals());
        // A small enamel sunrise clasp sits on the outside of the knit band.
        const angle = 0.52;
        const h = 0.086 + 0.047 * Math.cos(angle) + 0.006 * Math.sin(angle * 2);
        const r = R * scale + 0.008;
        const normal = sph(Math.acos(h / r), angle);
        const place = fromTo(new Vector3(0, 0, 1), normal);
        const centre = normal.scale(r).addInPlace(HC);
        headwear.push(finish(ellipsoid(0.026, 0.026, 0.006, 18, 8).place(centre, place), "#221630"));
        headwear.push(finish(torus(0.022, 0.0031, 6, 22).translate(0, 0, 0.004).place(centre, place), "#fff3d1"));
        headwear.push(finish(ellipsoid(0.012, 0.011, 0.003, 14, 8).translate(0, 0.004, 0.006).place(centre, place), "#ffb024"));
        for (let i = 0; i < 2; i++) {
            const line = capsule(0.002, 0.025 - i * 0.005, 6, 2).rotateZ(Math.PI / 2).translate(0, -0.004 - i * 0.006, 0.008);
            headwear.push(finish(line.place(centre, place), i ? "#ffd127" : "#f24b26"));
        }
    }
    headwear.push(...headKeepsake({
        accessory: app.accessory, centre: HC, R, surface: (d) => headShape.surface(d), finish,
        hair: app.hairStyle === "afro" ? 1.41 : app.hairStyle === "curly" ? 1.24 : app.hairStyle === "bald" ? 1.03 : 1.14,
    }));
    if (app.accessory === "shells") joints.chest.add(bodyPart("shells", shellNecklace(finish, h, w)));
    if (app.accessory === "watch") joints.handL.add(bodyPart("watch", wristWatch(finish, w)));
    if (headwear.length) joints.head.add(bodyPart("headwearMesh", mergeGeometries(headwear)));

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
            (t, p) => {
                const fit = scalp(t, p) + 0.012;
                const nape = smoothstep(t, 1.59, 2.28) * smoothstep(backness(p), 0.52, 0.82);
                return fit + Math.max(0, capR(t, p) - fit) * (1 - nape);
            },
            96,
            18
        );
        g.place(HC.add(new Vector3(0, big ? 0.012 : 0.004, -0.006)));
        tuckRim(g, 96);
        const capGeo = finishCrisp(g, (p) => {
            // Snap the racing stripes to the meridians of the cap so the edges stay clean.
            const a = Math.atan2(Math.abs(p.x - HC.x), Math.abs(p.z - HC.z + 0.006));
            if (a < 0.131) return capStripe;
            if (a < 0.1964) return col("#fff4da");
            return capColor;
        });
        const swimCap = bodyPart("swimCap", capGeo);
        swimCap.visible = false;
        joints.head.add(swimCap);

        // goggles resting on the forehead of the cap, strap round the cap
        const gParts: Geo[] = [];
        const capOut = capR(0.62, 0) + 0.016;
        for (const side of [1, -1]) {
            const dir = unit(new Vector3(side * 0.3, Math.sin(0.68), Math.cos(0.68)));
            const p = dir.scale(capOut).addInPlace(HC);
            gParts.push(lens(0.055, 0.042).place(p, fromTo(new Vector3(0, 0, 1), dir)));
        }
        gParts.push(goggleStrap(HC, capOut, true));
        const bridge = HC.add(new Vector3(0, capOut * 0.63, capOut * 0.77));
        gParts.push(wire(bridge.add(new Vector3(-0.036, 0, 0)), bridge.add(new Vector3(0.036, 0, 0)), 0.008, "#211e37"));
        const goggles = bodyPart("goggles", mergeGeometries(gParts));
        goggles.visible = false;
        joints.head.add(goggles);
        const capSide = R * (big ? 1.16 : 1.045);
        const raceStrap = bodyPart("raceStrap", mergeGeometries([
            goggleStrap(HC, capSide + 0.01, false),
            wire(HC.add(new Vector3(-0.035, 0.001, 0.26)), HC.add(new Vector3(0.035, 0.001, 0.26)), 0.009, "#211e37"),
        ]));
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
        // the face material paints eyes, brows and mouth in head-centre space
        m.userData.face = { centre: [HC.x, HC.y, HC.z], radius: R };
        joints.head.add(m);
    }
    if (headParts.length) {
        const mainHair = mergeHair(headParts);
        const m = bodyPart("hairMesh", mainHair);
        // strands are combed down from a centre above the roots: the hair material lights them
        // across the strand, and the athlete swings what hangs below the crown
        const curls = app.hairStyle === "afro" || app.hairStyle === "curly" || app.hairStyle === "buns";
        const swing = app.hairStyle === "mohawk" || app.hairStyle === "afro" ? 0.35 : app.hairStyle === "bob" || app.hairStyle === "long" ? 1.2 : 1;
        m.userData.hair = { flow: hairFlow.get(mainHair), centre: [HC.x, HC.y + 0.02, HC.z], swingFrom: HC.y + 0.06, swing, strands: curls ? 0.3 : 1, shine: curls ? 0.55 : 1 };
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
    // Painted and worn details share anchors. Both temples follow the skull to the ears.
    const look = faceLook(app);
    const eyewear: Geo[] = [];
    const star = app.accessory === "filmShades";
    const tinted = app.accessory === "shades" || star;
    const enamel = star ? "#ff5f8f" : tinted ? "#282038" : app.accessoryColor;
    for (const side of [1, -1] as const) {
        const dir = new Vector3(side * Math.sin(look.eyeX / R), Math.tan(look.eyeY / R), Math.cos(look.eyeX / R));
        const eye = faceNode(side === 1 ? "eyeL" : "eyeR", joints.head, dir, -0.012);
        const goggles = bodyPart(side === 1 ? "raceGogglesL" : "raceGogglesR", lens(0.066, 0.056).translate(0, 0, 0.021));
        goggles.visible = false;
        eye.add(goggles);
        if (app.accessory === "glasses" || tinted) {
            const frame = star
                ? starFrame(side)
                : tinted
                ? lens(0.072, 0.059, true)
                : finish(torus(0.069, 0.008, 8, 32).scale(1, 0.948, 1), enamel);
            const centre = eye.position.add(dir.scale(0.026));
            eyewear.push(frame.place(centre, eye.rotationQuaternion));
            const hinge = centre.add(new Vector3(side * 0.063, 0.011, -0.022));
            if (!tinted) {
                const temple = torus(0.069, 0.003, 5, 32).scale(1, 0.948, 1).translate(0, 0, 0.0075);
                eyewear.push(finish(temple.place(centre, eye.rotationQuaternion), "#ffd579"));
            }
            const bend = HC.add(new Vector3(side * 0.226, 0.023, 0.141));
            const tip = HC.add(new Vector3(side * 0.256, 0.012, 0.006));
            eyewear.push(wire(hinge, bend, 0.0068, enamel), wire(bend, tip, 0.006, enamel));
            eyewear.push(finish(ellipsoid(0.011, 0.008, 0.011, 8, 6).place(hinge), "#ffda7d"));
        }
        faceNode(side === 1 ? "browL" : "browR", joints.head, new Vector3(side * 0.35, 0.3, 0.9), 0.0);
    }
    if (eyewear.length) {
        const centre = HC.add(new Vector3(0, 0.014, R * 1.072));
        eyewear.push(wire(centre.add(new Vector3(-0.027, 0, 0)), centre.add(new Vector3(0.027, 0, 0)), 0.0065, enamel));
        const frames = bodyPart("eyewear", mergeGeometries(eyewear));
        frames.userData.outline = false;
        frames.userData.fine = true;
        joints.head.add(frames);
    }
    faceNode("mouth", joints.head, new Vector3(0, Math.sin(look.mouthY / R), Math.cos(look.mouthY / R)), 0.022);

    // hair tail (spring-driven at runtime)
    {
        const o = new Part("hairTail");
        o.position.copyFrom(tailAnchor);
        joints.head.add(o);
        face.hairTail = o;
        if (tailGeo) {
            const t = bodyPart("hairTailMesh", tailGeo);
            // the tail swings on its own spring node: its strands hang from the tie
            t.userData.hair = { flow: hairFlow.get(tailGeo), centre: [0, 0.12, 0], swingFrom: 0, swing: 0, strands: 1, shine: 1, tail: true };
            o.add(t);
        }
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

    const height = legLength + BODY.spineOffset * h + BODY.chestOffset * h + BODY.neckOffset * h + BODY.headOffset + BODY.headCenter + R;
    return {
        root,
        joints,
        face,
        dims: { hipsHeight: legLength, legLength: legLength, height, shoulderX: BODY.shoulderX * w },
    };
}
