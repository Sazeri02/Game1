/**
 * The athlete's body, sculpted as one continuous skin.
 *
 * The torso, neck, arms and legs are smooth unions of signed-distance shapes posed in an
 * A-pose, polygonised once (surfaceNets.ts) and skinned to the same 17-joint rig the animation
 * system drives. Knees, elbows, hips and shoulders bend as one surface instead of rigid toy
 * segments. Hands and shoes are separate rigid pieces sculpted the same way.
 *
 * The kit is not baked into vertex colours: each vertex carries a few signed distances to the
 * kit's edges (singlet hem, neckline, armholes, shorts waist and split hem, tube-sock tops, the
 * chest pattern). The kit shader (engine/kit.ts) thresholds them per pixel, so every garment
 * edge prints as a crisp, anti-aliased line no matter how coarse the mesh is.
 */
import { BODY, JOINT_COUNT, J } from "../rig";
import { capsule, Geo, mergeGeometries } from "../kit";
import { type Vec3, bounds, boxDist, ellipsoid, roundBox, roundCone, prepare, primDist, smin, unionDist, type Prim } from "./sdf";
import { polygonize } from "./surfaceNets";

export type KitPattern = "plain" | "band" | "hoops" | "sash" | "chevron" | "panels" | "yoke" | "split";
export const KIT_PATTERNS: KitPattern[] = ["band", "sash", "chevron", "hoops", "panels", "yoke", "plain", "split"];

export interface BodySpec {
    /** Height multiplier (Appearance.height). */
    height: number;
    /** 0 slim .. 1 stocky (Appearance.build). */
    build: number;
    pattern: KitPattern;
    wristbands: boolean;
}

export interface SkinnedBodyData {
    positions: Float32Array;
    normals: Float32Array;
    /** A second fitted surface on the same weights for the loose singlet and split shorts. */
    track: { positions: Float32Array; normals: Float32Array };
    indices: Uint32Array;
    /** Per vertex: shorts, singlet, sock, chest pattern (signed distances in metres, >0 inside). */
    kitA: Float32Array;
    /** Per vertex: singlet binding, shorts hem binding, wristband, distance round the thigh. */
    kitB: Float32Array;
    /** Per vertex: jammers, armguard, horizontal and vertical rest coordinates on the vest. */
    kitC: Float32Array;
    matricesIndices: Float32Array;
    matricesWeights: Float32Array;
    /** Bind rotation (radians about Z) per joint; translation is the rig's rest offset. */
    bindRollZ: Float32Array;
    /** Bind world (body space) position of every joint. */
    jointPos: Vec3[];
    /** Distance from the chest's centre line to the singlet surface where the bib sits. */
    bibZ: number;
    bibY: number;
    bib: Bib;
    /** Front surface depth where a medal hangs (0.14 h above the chest joint). */
    medalZ: number;
    medalY: number;
}

export interface Bib {
    positions: Float32Array;
    indices: Uint32Array;
    uvs: Float32Array;
}

// regions (labels carried by primitives)
const R_TORSO = 0;
const R_NECK = 1;
const R_ARM_L = 2;
const R_ARM_R = 3;
const R_LEG_L = 4;
const R_LEG_R = 5;
const REGIONS = 6;
const ADJACENT: number[][] = [
    [R_TORSO, R_NECK, R_ARM_L, R_ARM_R, R_LEG_L, R_LEG_R],
    [R_NECK, R_TORSO],
    [R_ARM_L, R_TORSO],
    [R_ARM_R, R_TORSO],
    [R_LEG_L, R_TORSO],
    [R_LEG_R, R_TORSO],
];

/** A-pose: arms out and down, legs a touch apart, so no limb fuses with the torso. */
export const BIND_ARM = 0.72;
export const BIND_LEG = 0.16;

const sm = (a: number, b: number, x: number) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
};
const rotZ = (v: Vec3, a: number): Vec3 => [v[0] * Math.cos(a) - v[1] * Math.sin(a), v[0] * Math.sin(a) + v[1] * Math.cos(a), v[2]];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];

interface Group {
    prims: Prim[];
    /** smooth-union radius used to join this group onto the core */
    join: number;
    box?: Float64Array;
}

function withBox(g: Group): Group {
    const [lo, hi] = bounds(g.prims, 0);
    g.box = new Float64Array([lo[0], lo[1], lo[2], hi[0], hi[1], hi[2]]);
    return g;
}

function hashString(s: string): number {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    return h >>> 0;
}

/** The kit pattern a nation wears (stable per nation code). */
export function patternForNation(code: string): KitPattern {
    return KIT_PATTERNS[hashString(code) % KIT_PATTERNS.length];
}

const cache = new Map<string, SkinnedBodyData>();
const shapeCache = new Map<string, Shape>();

/**
 * Sculpts (or reuses) a body for these proportions. Proportions are quantised so the field of
 * athletes shares a handful of sculpts; only the kit fields are computed per kit.
 */
export function sculptBody(spec: BodySpec): SkinnedBodyData {
    const h = Math.round(spec.height * 25) / 25;
    const build = Math.round(spec.build * 4) / 4;
    const key = `${h}|${build}|${spec.pattern}|${spec.wristbands ? 1 : 0}`;
    const hit = cache.get(key);
    if (hit) return hit;
    const shapeKey = `${h}|${build}`;
    let shape = shapeCache.get(shapeKey);
    if (!shape) {
        shape = sculptShape(h, build);
        shapeCache.set(shapeKey, shape);
    }
    const data = paintKit(shape, spec);
    cache.set(key, data);
    return data;
}

interface Shape {
    h: number;
    w: number;
    positions: Float32Array;
    normals: Float32Array;
    track?: SkinnedBodyData["track"];
    indices: Uint32Array;
    matricesIndices: Float32Array;
    matricesWeights: Float32Array;
    roll: Float32Array;
    pos: Vec3[];
    armL: [Vec3, Vec3, Vec3, Vec3];
    armR: [Vec3, Vec3, Vec3, Vec3];
    legL: [Vec3, Vec3, Vec3, Vec3];
    legR: [Vec3, Vec3, Vec3, Vec3];
    bibY: number;
    bibZ: number;
    bib: Bib;
    medalY: number;
    medalZ: number;
}

function sculptShape(h: number, build: number): Shape {
    const w = 0.92 + build * 0.22;
    const lw = 0.92 + build * 0.18;
    const armW = 0.84 + build * 0.38;
    const waist = 0.126 + build * 0.045;

    // ------------------------------------------------------------------ bind skeleton
    const legLength = -(BODY.hipY * h) + BODY.thigh * h + BODY.shin * h + BODY.ankle;
    const pos: Vec3[] = new Array(JOINT_COUNT);
    const roll = new Float32Array(JOINT_COUNT);
    roll[J.shoulderL] = BIND_ARM;
    roll[J.shoulderR] = -BIND_ARM;
    roll[J.thighL] = BIND_LEG;
    roll[J.thighR] = -BIND_LEG;
    const H: Vec3 = [0, legLength, 0];
    const S = add(H, [0, BODY.spineOffset * h, 0]);
    const C = add(S, [0, BODY.chestOffset * h, 0]);
    const N = add(C, [0, BODY.neckOffset * h, 0]);
    pos[J.hips] = H;
    pos[J.spine] = S;
    pos[J.chest] = C;
    pos[J.neck] = N;
    pos[J.head] = add(N, [0, BODY.headOffset, 0]);
    const limbChain = (root: Vec3, a: number, l1: number, l2: number): [Vec3, Vec3, Vec3, Vec3] => {
        const dir = rotZ([0, -1, 0], a);
        const mid = add(root, scale(dir, l1));
        const end = add(mid, scale(dir, l2));
        return [root, mid, end, dir];
    };
    const armL = limbChain(add(C, [BODY.shoulderX * w, BODY.shoulderY * h, 0]), BIND_ARM, BODY.upperArm * h, BODY.foreArm * h);
    const armR = limbChain(add(C, [-BODY.shoulderX * w, BODY.shoulderY * h, 0]), -BIND_ARM, BODY.upperArm * h, BODY.foreArm * h);
    const legL = limbChain(add(H, [BODY.hipX * w, BODY.hipY * h, 0]), BIND_LEG, BODY.thigh * h, BODY.shin * h);
    const legR = limbChain(add(H, [-BODY.hipX * w, BODY.hipY * h, 0]), -BIND_LEG, BODY.thigh * h, BODY.shin * h);
    [pos[J.shoulderL], pos[J.elbowL], pos[J.handL]] = armL;
    [pos[J.shoulderR], pos[J.elbowR], pos[J.handR]] = armR;
    [pos[J.thighL], pos[J.kneeL], pos[J.footL]] = legL;
    [pos[J.thighR], pos[J.kneeR], pos[J.footR]] = legR;

    // ------------------------------------------------------------------ sculpt
    const core: Group = {
        join: 0,
        prims: prepare([
            // pelvis and seat
            ellipsoid(add(H, [0, -0.02 * h, 0.0]), [0.142 * w, 0.098 * h, 0.106 * w], 0, R_TORSO),
            ellipsoid(add(H, [0.056 * w, -0.042 * h, -0.04 * w]), [0.068 * w, 0.066 * h, 0.06 * w], 0.04, R_TORSO),
            ellipsoid(add(H, [-0.056 * w, -0.042 * h, -0.04 * w]), [0.068 * w, 0.066 * h, 0.06 * w], 0.04, R_TORSO),
            // waist and belly
            ellipsoid(add(S, [0, 0.045 * h, 0.002]), [waist * w, 0.146 * h, (0.099 + 0.03 * build) * w], 0.085, R_TORSO),
            // ribcage, a touch wider at the top: an athletic V
            ellipsoid(add(C, [0, 0.055 * h, 0.008]), [(0.161 + 0.022 * build) * w, 0.133 * h, 0.119 * w], 0.076, R_TORSO),
            // Sloping trapezius from the neck into the head of each deltoid.
            roundCone(add(C, [-0.162 * w, 0.131 * h, -0.008]), add(C, [0, 0.168 * h, -0.013]), 0.055 * armW, 0.057 * lw, 0.055, R_TORSO),
            roundCone(add(C, [0.162 * w, 0.131 * h, -0.008]), add(C, [0, 0.168 * h, -0.013]), 0.055 * armW, 0.057 * lw, 0.055, R_TORSO),
            // neck
            roundCone(add(C, [0, 0.11 * h, -0.004]), add(N, [0, 0.05, -0.004]), 0.064, 0.052, 0.05, R_NECK),
        ]),
    };
    const arm = (chain: [Vec3, Vec3, Vec3, Vec3], region: number): Group => {
        const [sh, el, wr, dir] = chain;
        return {
            join: 0.05,
            prims: prepare([
                ellipsoid(add(sh, scale(dir, 0.033)), [0.062 * armW, 0.062 * armW, 0.069 * armW], 0, region),
                roundCone(sh, el, 0.054 * armW, 0.043 * armW, 0.033, region),
                ellipsoid(add(add(sh, scale(dir, 0.115 * h)), [0, 0, 0.008]), [0.049 * armW, 0.053 * armW, 0.057 * armW], 0.034, region),
                roundCone(el, wr, 0.045 * armW, 0.035 * lw, 0.023, region),
                ellipsoid(add(el, scale(dir, 0.052)), [0.046 * armW, 0.049 * armW, 0.047 * armW], 0.029, region),
            ]),
        };
    };
    const leg = (chain: [Vec3, Vec3, Vec3, Vec3], region: number): Group => {
        const [hip, knee, ankle, dir] = chain;
        return {
            join: 0.06,
            prims: prepare([
                roundCone(hip, knee, 0.088 * lw, 0.058 * lw, 0, region),
                ellipsoid(add(add(hip, scale(dir, 0.132 * h)), [0, 0, 0.013]), [0.084 * lw, 0.105 * h, 0.088 * armW], 0.045, region),
                roundCone(knee, ankle, 0.059 * lw, 0.042 * lw, 0.025, region),
                ellipsoid(add(add(knee, scale(dir, 0.108 * h)), [0, 0, -0.023]), [0.061 * lw, 0.099 * h, 0.06 * armW], 0.038, region),
            ]),
        };
    };
    const limbs = [arm(armL, R_ARM_L), arm(armR, R_ARM_R), leg(legL, R_LEG_L), leg(legR, R_LEG_R)].map(withBox);
    // core and each limb are smooth inside; every limb melts into the core, but the limbs
    // never melt into each other (no webbing between the thighs)
    const field = (x: number, y: number, z: number): number => {
        const c = unionDist(core.prims, x, y, z);
        let d = c;
        for (let i = 0; i < limbs.length; i++) {
            const g = limbs[i];
            if (boxDist(g.box!, x, y, z) >= c + g.join) continue;
            d = Math.min(d, smin(c, unionDist(g.prims, x, y, z), g.join));
        }
        return d;
    };
    const lo: Vec3 = [-0.54, 0.03, -0.22];
    const hi: Vec3 = [0.54, N[1] + 0.1, 0.22];
    const mesh = polygonize(field, lo, hi, 0.0112);
    const n = mesh.vertexCount;
    const P = mesh.positions;

    // ------------------------------------------------------------------ skin weights
    const allPrims: Prim[] = [...core.prims, ...limbs.flatMap((g) => g.prims)];
    const regionDist = new Float32Array(REGIONS);
    const acc = new Float32Array(JOINT_COUNT);
    const tmp = new Float32Array(JOINT_COUNT);
    const mi = new Float32Array(n * 4);
    const mw = new Float32Array(n * 4);
    const upperArm = BODY.upperArm * h;
    const thighLen = BODY.thigh * h;
    const regionWeights = (r: number, p: Vec3, out: Float32Array) => {
        out.fill(0);
        const y = p[1];
        switch (r) {
            case R_TORSO: {
                const wh = 1 - sm(S[1] - 0.03, S[1] + 0.045, y);
                const wc = sm(C[1] - 0.04, C[1] + 0.05, y);
                out[J.hips] = wh;
                out[J.chest] = wc;
                out[J.spine] = Math.max(0, 1 - wh - wc);
                // the top of the shoulders follows the arm a little
                for (const [sh, bone] of [
                    [armL[0], J.shoulderL],
                    [armR[0], J.shoulderR],
                ] as [Vec3, number][]) {
                    const dd = Math.hypot(p[0] - sh[0], p[1] - sh[1], p[2] - sh[2]);
                    const k = (1 - sm(0.03, 0.1, dd)) * 0.3;
                    out[bone] += out[J.chest] * k;
                    out[J.chest] *= 1 - k;
                }
                break;
            }
            case R_NECK: {
                const wNeck = sm(C[1] + 0.1 * h, N[1] - 0.005, y);
                const wHead = sm(N[1] + 0.005, N[1] + 0.05, y);
                out[J.chest] = 1 - wNeck;
                out[J.neck] = wNeck * (1 - wHead);
                out[J.head] = wNeck * wHead;
                break;
            }
            case R_ARM_L:
            case R_ARM_R: {
                const chain = r === R_ARM_L ? armL : armR;
                const s = sArm(p, chain);
                const wSh = sm(-0.05, 0.05, s);
                const wEl = sm(upperArm - 0.03, upperArm + 0.035, s);
                out[J.chest] = 1 - wSh;
                out[r === R_ARM_L ? J.shoulderL : J.shoulderR] = wSh * (1 - wEl);
                out[r === R_ARM_L ? J.elbowL : J.elbowR] = wSh * wEl;
                break;
            }
            case R_LEG_L:
            case R_LEG_R: {
                const chain = r === R_LEG_L ? legL : legR;
                const s = sArm(p, chain);
                const wTh = sm(-0.04, 0.08, s);
                const wKn = sm(thighLen - 0.035, thighLen + 0.04, s);
                out[J.hips] = 1 - wTh;
                out[r === R_LEG_L ? J.thighL : J.thighR] = wTh * (1 - wKn);
                out[r === R_LEG_L ? J.kneeL : J.kneeR] = wTh * wKn;
                break;
            }
        }
    };
    const p: Vec3 = [0, 0, 0];
    for (let v = 0; v < n; v++) {
        p[0] = P[v * 3];
        p[1] = P[v * 3 + 1];
        p[2] = P[v * 3 + 2];
        regionDist.fill(1e9);
        for (const pr of allPrims) {
            const d = primDist(pr, p[0], p[1], p[2]);
            if (d < regionDist[pr.region]) regionDist[pr.region] = d;
        }
        let r0 = 0;
        for (let r = 1; r < REGIONS; r++) if (regionDist[r] < regionDist[r0]) r0 = r;
        acc.fill(0);
        let total = 0;
        for (const r of ADJACENT[r0]) {
            const e = Math.exp(-(regionDist[r] - regionDist[r0]) / 0.012);
            if (e < 0.01) continue;
            regionWeights(r, p, tmp);
            for (let j = 0; j < JOINT_COUNT; j++) acc[j] += tmp[j] * e;
            total += e;
        }
        // keep the four strongest influences
        for (let k = 0; k < 4; k++) {
            let best = -1;
            let bw = 0;
            for (let j = 0; j < JOINT_COUNT; j++) {
                if (acc[j] > bw) {
                    bw = acc[j];
                    best = j;
                }
            }
            if (best < 0) break;
            mi[v * 4 + k] = best;
            mw[v * 4 + k] = bw / total;
            acc[best] = 0;
        }
        const sum = mw[v * 4] + mw[v * 4 + 1] + mw[v * 4 + 2] + mw[v * 4 + 3];
        for (let k = 0; k < 4; k++) mw[v * 4 + k] /= sum || 1;
    }

    // ------------------------------------------------------------------ bib and medal spots
    const frontZ = (yy: number, xx = 0) => {
        let low = 0;
        let high = 0.3;
        for (let i = 0; i < 12; i++) {
            const z = (low + high) / 2;
            if (field(xx, yy, z) > 0) high = z;
            else low = z;
        }
        return high;
    };
    const bibY = H[1] + 0.246 * h;
    const bibZ = frontZ(bibY);
    // Pin the bib to the actual chest contour. At the corners the paper lifts slightly.
    const points: number[] = [];
    const triangles: number[] = [];
    const uv: number[] = [];
    const cols = 8;
    const rows = 5;
    for (let i = 0; i <= rows; i++) {
        for (let j = 0; j <= cols; j++) {
            const u = j / cols;
            const v = i / rows;
            const x = (u - 0.5) * 0.17 * w;
            const y = (v - 0.5) * 0.115 * h;
            points.push(x, y, frontZ(y + bibY, x) - bibZ + 0.004 * Math.pow(2 * u - 1, 4));
            uv.push(u, v);
            if (i < rows && j < cols) {
                const a = i * (cols + 1) + j;
                const b = a + cols + 1;
                triangles.push(a, a + 1, b, b, a + 1, b + 1);
            }
        }
    }
    const bib: Bib = { positions: new Float32Array(points), indices: new Uint32Array(triangles), uvs: new Float32Array(uv) };
    const medalY = C[1] + 0.14 * h;
    return {
        h,
        w,
        positions: mesh.positions,
        normals: mesh.normals,
        indices: mesh.indices,
        matricesIndices: mi,
        matricesWeights: mw,
        roll,
        pos,
        armL,
        armR,
        legL,
        legR,
        bibY,
        bibZ,
        bib,
        medalY,
        medalZ: frontZ(medalY),
    };
}

const sArm = (p: Vec3, chain: [Vec3, Vec3, Vec3, Vec3]) => {
    const [o, , , d] = chain;
    return (p[0] - o[0]) * d[0] + (p[1] - o[1]) * d[1] + (p[2] - o[2]) * d[2];
};

/** Signed distances to every kit edge, per vertex (see the file comment). */
function paintKit(shape: Shape, spec: BodySpec): SkinnedBodyData {
    const { h, w, pos, armL, armR, legL, legR } = shape;
    const P = shape.positions;
    const n = P.length / 3;
    const p: Vec3 = [0, 0, 0];
    const S = pos[J.spine];
    const C = pos[J.chest];
    const N = pos[J.neck];
    const upperArm = BODY.upperArm * h;
    const kitA = new Float32Array(n * 4);
    const kitB = new Float32Array(n * 4);
    const kitC = new Float32Array(n * 4);
    const cloth = shape.track ? null : P.slice();
    // swim jammers stop a hand above the knee; the armguard wraps the bow arm's forearm
    const jamHem = BODY.thigh * h - 0.05;
    const guardMid = upperArm + BODY.foreArm * h * 0.56;
    const guardHalf = BODY.foreArm * h * 0.3;
    const waistY = S[1] - 0.001 * h;
    const topHemY = S[1] - 0.022 * h;
    const neckY = N[1] - 0.009;
    const hemS = 0.145 * h;
    const splitS = 0.07 * h;
    const legLen = (BODY.thigh + BODY.shin) * h;
    const sockTop = legLen - 0.166;
    const foreLen = upperArm + BODY.foreArm * h;
    const chestY = C[1] + 0.072 * h;
    for (let v = 0; v < n; v++) {
        const x = P[v * 3];
        const y = P[v * 3 + 1];
        const z = P[v * 3 + 2];
        p[0] = x;
        p[1] = y;
        p[2] = z;
        const ax = Math.abs(x);
        // ---- singlet: above the hem, outside the neck hole and both armholes, inside the shoulders
        const front = sm(-0.04, 0.05, z);
        const nrx = 0.084 * w;
        const nry = 0.028 + 0.047 * front;
        const neckField = (Math.hypot(x / nrx, Math.min(0, y - neckY) / nry) - 1) * Math.min(nrx, nry);
        const sh = x >= 0 ? armL[0] : armR[0];
        const ahx = ax - (Math.abs(sh[0]) + 0.004);
        const ahy = y - (sh[1] - 0.028 * h);
        const ahz = z + 0.004;
        const armholeEll = (Math.hypot(ahx / 0.072, ahy / (0.127 * h), ahz / (0.094 * w)) - 1) * 0.072;
        const shoulderPlane = Math.abs(sh[0]) - 0.005 - ax;
        const holes = Math.min(neckField, armholeEll, shoulderPlane);
        const singlet = Math.min(y - topHemY, holes);
        // ---- shorts: below the waist and above the split hem on each thigh
        const lc = x >= 0 ? legL : legR;
        const sLeg = sArm(p, lc);
        // how far round the thigh toward the outside (-1 inner .. 1 outer)
        const ox = (x - (lc[0][0] + lc[3][0] * sLeg)) * (x >= 0 ? 1 : -1);
        const oz = z - (lc[0][2] + lc[3][2] * sLeg);
        const outer = ox / (Math.hypot(ox, oz) || 1);
        const hem = hemS - splitS * sm(0.35, 1, outer) - sLeg;
        // only round the pelvis and thighs (never an arm that hangs past the hips)
        const shorts = Math.min(waistY - y, hem, 0.17 - Math.hypot(ox, oz));
        // ---- tube socks
        const sock = sLeg - sockTop;
        // ---- wristbands (accessory)
        const ac = x >= 0 ? armL : armR;
        const sA = sArm(p, ac);
        const wrist = spec.wristbands ? 0.031 - Math.abs(sA - (foreLen - 0.045)) : -1;
        if (cloth) {
            // The thin folds, elastic waistband and flared hem are real geometry. Keep this
            // surface on the same skinning data as the fitted suit, including in the shadow pass.
            const top = sm(-0.005, 0.012, singlet);
            const waist = y - topHemY;
            const lateral = sm(0.054, 0.16, ax);
            const folds = Math.sin(waist * 122 + x * 11 + z * 18) * (1 - sm(0.032, 0.16, waist));
            const vest = (0.005 + (0.005 + folds * 0.0024) * (1 - sm(0.046, 0.168, waist))) * top;
            const flare = 1 - sm(0, 0.105, hem);
            const pleat = Math.sin(93 * x + 57 * z + 12 * y);
            const loose = 0.007 + flare * (0.009 + pleat * 0.002) + 0.002 * lateral;
            const leg = loose * sm(-0.01, 0.019, shorts) * sm(0.002, 0.06, ax + Math.abs(z));
            const elastic = 0.006 * (1 - sm(0.01, 0.029, Math.abs(waist + 0.016))) * sm(0.24, 0.19, ax);
            const cuff = sm(-0.006, 0.009, sock) * (0.0025 + 0.002 * (1 - sm(0.0, 0.028, sock)));
            const lift = Math.max(vest, leg, cuff) + elastic;
            for (let k = 0; k < 3; k++) cloth[3 * v + k] += shape.normals[3 * v + k] * lift;
        }
        // ---- chest pattern (<0 = accent)
        let pat = 1;
        switch (spec.pattern) {
            case "band":
                pat = Math.abs(y - chestY + 0.104 * h) - 0.035;
                break;
            case "hoops": {
                const per = 0.083;
                const u = (y - topHemY) / per;
                pat = Math.max((Math.abs(u - Math.floor(u) - 0.5) - 0.25) * per, y - (neckY - 0.07));
                break;
            }
            case "sash":
                pat = Math.abs(x * 0.66 - (y - chestY + 0.06) * 0.75) - 0.038;
                break;
            case "chevron":
                pat = Math.abs(y - (chestY - 0.135 + ax * 0.62)) * 0.85 - 0.03;
                break;
            case "panels":
                pat = 0.088 * w - ax;
                break;
            case "yoke":
                pat = chestY + 0.012 - y;
                break;
            case "split":
                pat = x;
                break;
            case "plain":
            default:
                pat = 1;
        }
        kitA[v * 4] = shorts;
        kitA[v * 4 + 1] = singlet;
        kitA[v * 4 + 2] = sock;
        kitA[v * 4 + 3] = pat;
        kitB[v * 4] = holes;
        kitB[v * 4 + 1] = hem;
        kitB[v * 4 + 2] = wrist;
        kitB[v * 4 + 3] = 0.09 * Math.atan2(Math.abs(oz), ox);
        kitC[v * 4] = Math.min(waistY - y, jamHem - sLeg, 0.17 - Math.hypot(ox, oz));
        if (x >= 0) {
            // only round the forearm itself, never the hip it hangs beside
            const ox0 = x - (ac[0][0] + ac[3][0] * sA);
            const oy0 = y - (ac[0][1] + ac[3][1] * sA);
            const oz0 = z - (ac[0][2] + ac[3][2] * sA);
            kitC[v * 4 + 1] = Math.min(guardHalf - Math.abs(sA - guardMid), 0.07 - Math.hypot(ox0, oy0, oz0));
        } else kitC[v * 4 + 1] = -1;
        kitC[v * 4 + 2] = x / w;
        kitC[v * 4 + 3] = (y - chestY) / h;
    }

    if (cloth) {
        const normals = new Geo(cloth, shape.indices).computeVertexNormals().normals!;
        shape.track = { positions: cloth, normals };
    }
    return {
        positions: shape.positions,
        normals: shape.normals,
        track: shape.track!,
        indices: shape.indices,
        kitA,
        kitB,
        kitC,
        matricesIndices: shape.matricesIndices,
        matricesWeights: shape.matricesWeights,
        bindRollZ: shape.roll,
        jointPos: pos,
        bibZ: shape.bibZ,
        bibY: shape.bibY,
        bib: shape.bib,
        medalZ: shape.medalZ,
        medalY: shape.medalY,
    };
}

// ---------------------------------------------------------------------- hands and shoes
export interface RigidPart {
    positions: Float32Array;
    normals: Float32Array;
    indices: Uint32Array;
    /** Hands: 0..1 per vertex where a fingernail is. */
    nail?: Float32Array;
    /** First vertex of raised laces on a shoe. */
    laces?: number;
}

const partCache = new Map<string, RigidPart>();

export type HandPose = "relaxed" | "fist" | "open" | "grip" | "stride";
export const HAND_POSES: HandPose[] = ["relaxed", "fist", "open", "grip", "stride"];

/**
 * A cartoon hand in the hand joint's space (hangs along -Y, palm toward the body, thumb
 * forward). The runner keeps the index and thumb loose, with the other fingers curled.
 */
/** Finger curl per pose: [knuckle, middle, end] flexion toward the palm (rad), index to little. */
const FINGER_CURL: Record<HandPose, [number, number, number][]> = {
    relaxed: [
        [0.28, 0.42, 0.28],
        [0.36, 0.52, 0.32],
        [0.44, 0.6, 0.36],
        [0.52, 0.68, 0.4],
    ],
    open: [
        [0.04, 0.06, 0.04],
        [0.03, 0.05, 0.04],
        [0.05, 0.07, 0.05],
        [0.08, 0.1, 0.06],
    ],
    fist: [
        [1.5, 1.72, 0.95],
        [1.52, 1.74, 0.95],
        [1.54, 1.74, 0.95],
        [1.56, 1.72, 0.95],
    ],
    grip: [
        [1.12, 1.34, 0.8],
        [1.14, 1.36, 0.8],
        [1.16, 1.36, 0.8],
        [1.2, 1.36, 0.8],
    ],
    stride: [
        [0.87, 1.08, 0.66],
        [1.01, 1.29, 0.73],
        [1.12, 1.38, 0.82],
        [1.19, 1.5, 0.87],
    ],
};
/** Fan of the fingers (rad, + toward the thumb side), index to little. */
const FINGER_SPLAY: Record<HandPose, number[]> = {
    relaxed: [0.06, 0.01, -0.04, -0.09],
    open: [0.17, 0.05, -0.07, -0.2],
    fist: [0.02, 0, -0.02, -0.04],
    grip: [0.02, 0, -0.02, -0.04],
    stride: [0.035, 0, -0.018, -0.05],
};
/** Thumb bones as directions (thumb side +x, palm +z): metacarpal, first and last phalanx. */
const THUMB_DIRS: Record<HandPose, [number, number, number][]> = {
    relaxed: [
        [0.38, -0.78, 0.5],
        [0.16, -0.84, 0.52],
        [0.02, -0.8, 0.6],
    ],
    open: [
        [0.62, -0.58, 0.52],
        [0.6, -0.5, 0.62],
        [0.5, -0.44, 0.74],
    ],
    fist: [
        [0.26, -0.72, 0.64],
        [-0.62, -0.5, 0.6],
        [-0.92, -0.25, 0.3],
    ],
    grip: [
        [0.3, -0.68, 0.66],
        [-0.34, -0.74, 0.58],
        [-0.6, -0.68, 0.32],
    ],
    stride: [
        [0.36, -0.74, 0.55],
        [-0.12, -0.84, 0.45],
        [-0.35, -0.91, 0.25],
    ],
};

/**
 * A chibi hand in the hand joint's space (wrist at the origin, fingers down -Y, palm toward +Z,
 * thumb on the outside): a soft palm with its thumb and heel pads, knuckles, and four jointed
 * fingers and a thumb posed per grip. Fingernails are marked per vertex (`nail`) for painting.
 */
export function sculptHand(side: 1 | -1, limbW: number, pose: HandPose = "relaxed"): RigidPart {
    const lw = Math.round(limbW * 20) / 20;
    const key = `hand|${side}|${lw}|${pose}`;
    const hit = partCache.get(key);
    if (hit) return hit;
    // every hand is one sculpt per pose, scaled to the athlete and mirrored for the right hand
    const base = sculptHandBase(pose);
    const n = base.positions.length / 3;
    const positions = new Float32Array(base.positions.length);
    const normals = new Float32Array(base.normals.length);
    for (let i = 0; i < n; i++) {
        positions[i * 3] = base.positions[i * 3] * lw * side;
        positions[i * 3 + 1] = base.positions[i * 3 + 1] * lw;
        positions[i * 3 + 2] = base.positions[i * 3 + 2] * lw;
        normals[i * 3] = base.normals[i * 3] * side;
        normals[i * 3 + 1] = base.normals[i * 3 + 1];
        normals[i * 3 + 2] = base.normals[i * 3 + 2];
    }
    let indices = base.indices;
    if (side < 0) {
        // a mirror turns the triangles inside out: swap their winding back
        indices = new Uint32Array(base.indices.length);
        for (let i = 0; i < indices.length; i += 3) {
            indices[i] = base.indices[i];
            indices[i + 1] = base.indices[i + 2];
            indices[i + 2] = base.indices[i + 1];
        }
    }
    const part: RigidPart = { positions, normals, indices, nail: base.nail };
    partCache.set(key, part);
    return part;
}

/** The left hand (thumb toward +X) at unit build, sculpted once per pose. */
function sculptHandBase(pose: HandPose): RigidPart {
    const key = `handBase|${pose}`;
    const hit = partCache.get(key);
    if (hit) return hit;
    const side = 1;
    const s = 1;
    const prims: Prim[] = [
        // wrist: a short taper out of the forearm
        roundCone([0, 0.0, 0], [0, -0.03 * s, 0], 0.029 * s, 0.031 * s, 0.02, 0),
        // palm, with the pads at the base of the thumb and the little finger
        roundBox([0, -0.052 * s, 0.0], [0.031 * s, 0.031 * s, 0.0135 * s], 0.012 * s, 0.012, 0),
        ellipsoid([side * 0.019 * s, -0.046 * s, 0.011 * s], [0.014 * s, 0.021 * s, 0.011 * s], 0.012, 0),
        ellipsoid([-side * 0.021 * s, -0.058 * s, 0.008 * s], [0.0105 * s, 0.02 * s, 0.0095 * s], 0.01, 0),
    ];
    // tips (centre, dorsal normal, radius, bone direction) of every finger for the nails
    const tips: { c: Vec3; n: Vec3; d: Vec3; r: number; len: number }[] = [];
    const LEN = [
        [0.025, 0.016, 0.014],
        [0.027, 0.018, 0.015],
        [0.025, 0.017, 0.014],
        [0.02, 0.013, 0.012],
    ];
    const RAD = [0.0085, 0.0088, 0.0083, 0.0074];
    const curl = FINGER_CURL[pose];
    const splay = FINGER_SPLAY[pose];
    for (let f = 0; f < 4; f++) {
        const k = 1.5 - f;
        const sp = side * splay[f];
        const sx = Math.sin(sp);
        const cy = Math.cos(sp);
        let p: Vec3 = [side * k * 0.0172 * s, (-0.079 - (f === 1 ? 0.004 : f === 3 ? -0.004 : 0)) * s, 0.0];
        // a knuckle on the back of the hand
        prims.push(ellipsoid([p[0], p[1] + 0.003 * s, p[2] - 0.003 * s], [RAD[f] * 1.12 * s, RAD[f] * 1.05 * s, RAD[f] * 1.05 * s], 0.008, 0));
        let theta = 0;
        for (let j = 0; j < 3; j++) {
            theta += curl[f][j];
            const d: Vec3 = [sx * Math.cos(theta), -cy * Math.cos(theta), Math.sin(theta)];
            const len = LEN[f][j] * s;
            const q: Vec3 = [p[0] + d[0] * len, p[1] + d[1] * len, p[2] + d[2] * len];
            const r0 = RAD[f] * s * (1 - j * 0.08);
            const r1 = RAD[f] * s * (j === 2 ? 0.8 : 1 - (j + 1) * 0.08);
            prims.push(roundCone(p, q, r0, r1, j === 0 ? 0.004 : 0.0025, 0));
            // the back of the bone: the hand's back (-z) turned through the same curl, square to d
            if (j === 2) tips.push({ c: p, n: [sx * Math.sin(theta), -cy * Math.sin(theta), -Math.cos(theta)], d, r: r1, len });
            p = q;
        }
    }
    // thumb
    {
        const dirs = THUMB_DIRS[pose];
        const lens = [0.024 * s, 0.019 * s, 0.017 * s];
        const rads = [0.0118 * s, 0.0102 * s, 0.0094 * s, 0.0084 * s];
        let p: Vec3 = [side * 0.021 * s, -0.026 * s, 0.006 * s];
        for (let j = 0; j < 3; j++) {
            const [dx, dy, dz] = dirs[j];
            const l = Math.hypot(dx, dy, dz);
            const d: Vec3 = [(side * dx) / l, dy / l, dz / l];
            const q: Vec3 = [p[0] + d[0] * lens[j], p[1] + d[1] * lens[j], p[2] + d[2] * lens[j]];
            prims.push(roundCone(p, q, rads[j], rads[j + 1], j === 0 ? 0.012 : 0.003, 0));
            if (j === 2) {
                // the nail faces away from the palm, square to the bone
                const up: Vec3 = [0, 0, -1];
                const dd = up[0] * d[0] + up[1] * d[1] + up[2] * d[2];
                const n: Vec3 = [up[0] - d[0] * dd, up[1] - d[1] * dd, up[2] - d[2] * dd];
                const nl = Math.hypot(...n) || 1;
                tips.push({ c: p, n: [n[0] / nl, n[1] / nl, n[2] / nl], d, r: rads[3], len: lens[2] });
            }
            p = q;
        }
    }
    const pr = prepare(prims);
    const fd = (x: number, y: number, z: number) => unionDist(pr, x, y, z);
    const m = polygonize(fd, [-0.085, -0.17, -0.06], [0.085, 0.03, 0.1], pose === "stride" ? 0.0034 : 0.0027);
    // nails: the back of each last finger bone, toward its tip
    const n = m.positions.length / 3;
    const nail = new Float32Array(n);
    for (let i = 0; i < n; i++) {
        const x = m.positions[i * 3];
        const y = m.positions[i * 3 + 1];
        const z = m.positions[i * 3 + 2];
        let best = 0;
        for (const t of tips) {
            const rx = x - t.c[0];
            const ry = y - t.c[1];
            const rz = z - t.c[2];
            const a = rx * t.d[0] + ry * t.d[1] + rz * t.d[2];
            const along = a / t.len;
            if (along < 0.2 || along > 1.25) continue;
            // only this finger's own skin: off its bone by no more than its radius (plus the
            // sculpt's rounding), so the back of the hand and the next finger stay skin
            const px = rx - t.d[0] * a;
            const py = ry - t.d[1] * a;
            const pz = rz - t.d[2] * a;
            const off = Math.hypot(px, py, pz) / t.r;
            if (off > 1.6) continue;
            const up = (px * t.n[0] + py * t.n[1] + pz * t.n[2]) / t.r;
            const lateral = Math.sqrt(Math.max(0, off * off - up * up));
            const w =
                Math.min(1, Math.max(0, (up - 0.35) / 0.25)) *
                Math.min(1, Math.max(0, (along - 0.2) / 0.15)) *
                Math.min(1, Math.max(0, (0.95 - lateral) / 0.25));
            if (w > best) best = w;
        }
        nail[i] = best;
    }
    const part: RigidPart = { positions: m.positions, normals: m.normals, indices: m.indices, nail };
    partCache.set(key, part);
    return part;
}

/**
 * A bare chibi foot in the foot joint's space (ankle at the origin, sole flat at y = -0.1): a
 * rounded instep, a soft heel and five toes stepping down from the big toe on the inside.
 */
export function sculptFoot(side: 1 | -1, limbW: number): RigidPart {
    const lw = Math.round(limbW * 20) / 20;
    const key = `foot|${side}|${lw}`;
    const hit = partCache.get(key);
    if (hit) return hit;
    const s = lw;
    const inner = -side;
    const toes: Prim[] = [];
    for (let i = 0; i < 5; i++) {
        const k = i / 4;
        const r = (i === 0 ? 0.017 : 0.0115 - k * 0.002) * s;
        const x = inner * (0.026 - k * 0.058) * s;
        const z = 0.142 - k * k * 0.03 - (i === 0 ? 0 : 0.004);
        toes.push(ellipsoid([x, -0.098 + r * 0.95, z], [r, r * 0.92, r * 1.15], 0.008, 0));
    }
    const pr = prepare([
        // ankle out of the shin
        roundCone([0, 0.012, -0.012], [0, -0.05, -0.016], 0.042 * s, 0.04 * s, 0.02, 0),
        // heel
        ellipsoid([0, -0.07, -0.034], [0.038 * s, 0.03, 0.042], 0.03, 0),
        // instep, sloping down to the ball of the foot
        roundBox([0, -0.078, 0.04], [0.04 * s, 0.018, 0.07], 0.016, 0.034, 0),
        ellipsoid([inner * 0.004, -0.082, 0.108], [0.047 * s, 0.017, 0.034], 0.022, 0),
        ...toes,
    ]);
    const f = (x: number, y: number, z: number) => Math.max(unionDist(pr, x, y, z), -0.1 - y);
    const m = polygonize(f, [-0.09, -0.125, -0.11], [0.09, 0.03, 0.2], 0.0048);
    const part = { positions: m.positions, normals: m.normals, indices: m.indices };
    partCache.set(key, part);
    return part;
}

/** A low 1970s spike shoe in the foot joint's space (ankle at the origin, sole at y = -0.1). */
export function sculptShoe(limbW: number): RigidPart {
    const lw = Math.round(limbW * 20) / 20;
    const key = `shoe|${lw}`;
    const hit = partCache.get(key);
    if (hit) return hit;
    const s = lw;
    const upper = prepare([
        ellipsoid([0, -0.051, -0.035], [0.052 * s, 0.048, 0.05], 0, 0),
        roundBox([0, -0.055, 0.047], [0.051 * s, 0.03, 0.091], 0.029, 0.028, 0),
        ellipsoid([0, -0.061, 0.115], [0.055 * s, 0.029, 0.057], 0.024, 0),
        roundCone([0, -0.05, -0.012], [0, -0.012, -0.012], 0.05 * s, 0.048 * s, 0.027, 0),
        // A raised tongue from the ankle to the toe panel.
        roundCone([0, -0.042, 0.046], [0, -0.056, 0.108], 0.035 * s, 0.029 * s, 0.014, 0),
    ]);
    const f = (x: number, y: number, z: number) => {
        // Round heel, narrow waist and a sweeping toe spring. The flat under the ball
        // stays at the contact height used by the jump-board and foot plant measurements.
        const taper = sm(0.035, 0.112, z);
        const rx = s * (0.054 + 0.005 * taper - 0.004 * sm(0.0, 0.04, z) * (1 - taper));
        const capZ = z - Math.max(-0.023, Math.min(0.115, z));
        const outer = Math.hypot(x * 0.055 / rx, capZ) - 0.055;
        const soleY = y - 0.008 * sm(0.117, 0.17, z);
        const vertical = Math.abs(soleY + 0.087) - 0.014;
        const sole = -smin(-vertical, -outer, 0.008);
        return Math.max(-0.101 - y, smin(unionDist(upper, x, y, z), sole, 0.008));
    };
    const m = polygonize(f, [-0.09, -0.125, -0.11], [0.09, 0.055, 0.2], 0.0049);
    const pieces = [new Geo(m.positions, m.indices, m.normals)];
    // Four raised laces. Sample the tongue rather than assuming a standard instep height.
    for (let k = 0; k < 4; k++) {
        const z = 0.048 + 0.016 * k;
        let y = 0.01;
        while (y > -0.04 && f(0, y, z) > 0) y -= 0.001;
        pieces.push(capsule(0.0042, (0.05 - k * 0.002) * s, 2, 8).place([0, y + 0.001, z], [0, k % 2 ? -0.08 : 0.08, Math.PI / 2]));
    }
    const shoe = mergeGeometries(pieces);
    const part = { positions: shoe.positions, normals: shoe.normals!, indices: shoe.index!, laces: m.vertexCount };
    partCache.set(key, part);
    return part;
}
