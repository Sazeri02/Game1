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
    indices: Uint32Array;
    /** Per vertex: shorts, singlet, sock, chest pattern (signed distances in metres, >0 inside). */
    kitA: Float32Array;
    /** Per vertex: singlet binding (neck/armholes), shorts hem binding, wristband, sock stripes. */
    kitB: Float32Array;
    /** Per vertex: swim jammers (waist to above the knee), archer's armguard (bow forearm), 0, 0. */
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
    /** Front surface depth where a medal hangs (0.14 h above the chest joint). */
    medalZ: number;
    medalY: number;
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
    medalY: number;
    medalZ: number;
}

function sculptShape(h: number, build: number): Shape {
    const w = 0.92 + build * 0.22;
    const lw = 0.92 + build * 0.18;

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
            ellipsoid(add(S, [0, 0.04 * h, 0.01]), [0.13 * w, 0.12 * h, 0.112 * w], 0.07, R_TORSO),
            // ribcage, a touch wider at the top: an athletic V
            ellipsoid(add(C, [0, 0.072 * h, 0.012]), [0.158 * w, 0.114 * h, 0.124 * w], 0.07, R_TORSO),
            // shoulder line: a soft bar between the shoulders
            roundCone(add(C, [-0.115 * w, 0.128 * h, -0.012]), add(C, [0.115 * w, 0.128 * h, -0.012]), 0.058 * lw, 0.058 * lw, 0.06, R_TORSO),
            // neck
            roundCone(add(C, [0, 0.11 * h, -0.004]), add(N, [0, 0.05, -0.004]), 0.064, 0.052, 0.05, R_NECK),
        ]),
    };
    const arm = (chain: [Vec3, Vec3, Vec3, Vec3], region: number): Group => {
        const [sh, el, wr, dir] = chain;
        return {
            join: 0.05,
            prims: prepare([
                ellipsoid(add(sh, scale(dir, 0.022)), [0.062 * lw, 0.066 * lw, 0.06 * lw], 0, region),
                roundCone(sh, el, 0.05 * lw, 0.043 * lw, 0.04, region),
                roundCone(el, wr, 0.044 * lw, 0.035 * lw, 0.025, region),
                ellipsoid(add(el, scale(dir, 0.04)), [0.045 * lw, 0.047 * lw, 0.044 * lw], 0.035, region),
            ]),
        };
    };
    const leg = (chain: [Vec3, Vec3, Vec3, Vec3], region: number): Group => {
        const [hip, knee, ankle, dir] = chain;
        return {
            join: 0.06,
            prims: prepare([
                roundCone(hip, knee, 0.088 * lw, 0.062 * lw, 0, region),
                ellipsoid(add(add(hip, scale(dir, 0.14 * h)), [0, 0, 0.012]), [0.082 * lw, 0.1 * h, 0.082 * lw], 0.05, region),
                roundCone(knee, ankle, 0.062 * lw, 0.042 * lw, 0.03, region),
                ellipsoid(add(add(knee, scale(dir, 0.1 * h)), [0, 0, -0.022]), [0.058 * lw, 0.085 * h, 0.056 * lw], 0.05, region),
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
    const frontZ = (yy: number) => {
        for (let zz = 0; zz < 0.3; zz += 0.002) if (field(0, yy, zz) > 0) return zz;
        return 0.1;
    };
    const bibY = H[1] + 0.29 * h;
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
        bibZ: frontZ(bibY),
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
    // swim jammers stop a hand above the knee; the armguard wraps the bow arm's forearm
    const jamHem = BODY.thigh * h - 0.05;
    const guardMid = upperArm + BODY.foreArm * h * 0.56;
    const guardHalf = BODY.foreArm * h * 0.3;
    const waistY = S[1] + 0.012 * h;
    const topHemY = S[1] - 0.03 * h;
    const neckY = N[1] - 0.012;
    const hemS = 0.125 * h;
    const splitS = 0.05 * h;
    const legLen = (BODY.thigh + BODY.shin) * h;
    const sockTop = legLen - 0.135;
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
        const nrx = 0.078 * w;
        const nry = 0.03 + 0.05 * front;
        const neckField = (Math.hypot(x / nrx, (y - neckY) / nry) - 1) * Math.min(nrx, nry);
        const sh = x >= 0 ? armL[0] : armR[0];
        const ahx = ax - (Math.abs(sh[0]) + 0.004);
        const ahy = y - (sh[1] - 0.028 * h);
        const ahz = z + 0.004;
        const armholeEll = (Math.hypot(ahx / 0.07, ahy / (0.105 * h), ahz / 0.088) - 1) * 0.07;
        const shoulderPlane = Math.abs(sh[0]) - 0.012 - ax;
        const holes = Math.min(neckField, armholeEll, shoulderPlane + 0.03);
        const singlet = Math.min(y - topHemY, holes);
        // ---- shorts: below the waist and above the split hem on each thigh
        const lc = x >= 0 ? legL : legR;
        const sLeg = sArm(p, lc);
        // how far round the thigh toward the outside (-1 inner .. 1 outer)
        const ox = (x - (lc[0][0] + lc[3][0] * sLeg)) * (x >= 0 ? 1 : -1);
        const oz = z - (lc[0][2] + lc[3][2] * sLeg);
        const outer = ox / (Math.hypot(ox, oz) || 1);
        const hem = hemS - splitS * sm(0.55, 0.97, outer) - sLeg;
        // only round the pelvis and thighs (never an arm that hangs past the hips)
        const shorts = Math.min(waistY - y, hem, 0.17 - Math.hypot(ox, oz));
        // ---- tube socks
        const sock = sLeg - sockTop;
        // ---- wristbands (accessory)
        const ac = x >= 0 ? armL : armR;
        const sA = sArm(p, ac);
        const wrist = spec.wristbands ? 0.024 - Math.abs(sA - (foreLen - 0.04)) : -1;
        // ---- chest pattern (<0 = accent)
        let pat = 1;
        switch (spec.pattern) {
            case "band":
                pat = Math.abs(y - chestY) - 0.032;
                break;
            case "hoops": {
                const per = 0.062;
                const u = (y - topHemY) / per;
                pat = Math.max((Math.abs(u - Math.floor(u) - 0.5) - 0.25) * per, y - (neckY - 0.07));
                break;
            }
            case "sash":
                pat = Math.abs(x * 0.74 - (y - chestY + 0.02) * 0.67) - 0.034;
                break;
            case "chevron":
                pat = Math.abs(y - (chestY + 0.035 - ax * 0.75)) * 0.8 - 0.024;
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
        kitB[v * 4 + 3] = 0;
        kitC[v * 4] = Math.min(waistY - y, jamHem - sLeg, 0.17 - Math.hypot(ox, oz));
        if (x >= 0) {
            // only round the forearm itself, never the hip it hangs beside
            const ox0 = x - (ac[0][0] + ac[3][0] * sA);
            const oy0 = y - (ac[0][1] + ac[3][1] * sA);
            const oz0 = z - (ac[0][2] + ac[3][2] * sA);
            kitC[v * 4 + 1] = Math.min(guardHalf - Math.abs(sA - guardMid), 0.07 - Math.hypot(ox0, oy0, oz0));
        } else kitC[v * 4 + 1] = -1;
    }

    return {
        positions: shape.positions,
        normals: shape.normals,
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
        medalZ: shape.medalZ,
        medalY: shape.medalY,
    };
}

// ---------------------------------------------------------------------- hands and shoes
export interface RigidPart {
    positions: Float32Array;
    normals: Float32Array;
    indices: Uint32Array;
}

const partCache = new Map<string, RigidPart>();

export type HandPose = "relaxed" | "fist" | "open" | "grip";
export const HAND_POSES: HandPose[] = ["relaxed", "fist", "open", "grip"];

/**
 * A cartoon hand in the hand joint's space (hangs along -Y, palm toward the body, thumb
 * forward). Four sculpted poses: a relaxed, softly curled mitt; a clenched fist with the thumb
 * across the knuckles; an open waving hand with parted fingers; and a grip whose fingers wrap
 * round a bar running forward through the grip point.
 */
export function sculptHand(side: 1 | -1, limbW: number, pose: HandPose = "relaxed"): RigidPart {
    const lw = Math.round(limbW * 20) / 20;
    const key = `hand|${side}|${lw}|${pose}`;
    const hit = partCache.get(key);
    if (hit) return hit;
    const s = lw;
    // wrist: a short taper out of the forearm
    const wrist = roundCone([0, 0.0, 0], [0, -0.028 * s, 0], 0.03 * s, 0.032 * s, 0.02, 0);
    let prims: Prim[];
    switch (pose) {
        case "fist":
            prims = [
                wrist,
                roundBox([0, -0.05 * s, 0.004], [0.036 * s, 0.036 * s, 0.03 * s], 0.026 * s, 0.01, 0),
                // the rolled fingers: a knuckle ridge in front of the palm
                roundBox([0, -0.072 * s, 0.022 * s], [0.035 * s, 0.018 * s, 0.022 * s], 0.017 * s, 0.012, 0),
                ...[-1, -0.33, 0.33, 1].map((k) => ellipsoid([k * 0.024 * s, -0.06 * s, 0.04 * s], [0.012 * s, 0.014 * s, 0.012 * s], 0.012, 0)),
                // thumb folded across the front of the fingers
                roundCone([side * 0.03 * s, -0.036 * s, 0.026 * s], [-side * 0.004 * s, -0.056 * s, 0.05 * s], 0.015 * s, 0.012 * s, 0.012, 0),
            ];
            break;
        case "grip":
            prims = [
                wrist,
                roundBox([0, -0.048 * s, 0.0], [0.036 * s, 0.036 * s, 0.024 * s], 0.022 * s, 0.01, 0),
                // fingers wrapped round the bar: a hooked band below and in front of the grip point
                roundBox([0, -0.088 * s, 0.006 * s], [0.035 * s, 0.014 * s, 0.022 * s], 0.013 * s, 0.014, 0),
                roundBox([0, -0.074 * s, 0.03 * s], [0.035 * s, 0.024 * s, 0.01 * s], 0.01 * s, 0.014, 0),
                // thumb closing over the top
                roundCone([side * 0.03 * s, -0.034 * s, 0.018 * s], [side * 0.004 * s, -0.05 * s, 0.04 * s], 0.015 * s, 0.012 * s, 0.012, 0),
            ];
            break;
        case "open":
            prims = [
                wrist,
                roundBox([0, -0.05 * s, 0.0], [0.038 * s, 0.04 * s, 0.017 * s], 0.016 * s, 0.01, 0),
                // four fingers, parted and fanned
                ...[-1.5, -0.5, 0.5, 1.5].map((k, i) =>
                    roundCone(
                        [k * 0.017 * s, -0.082 * s, 0.002],
                        [k * 0.026 * s, -(0.118 + (i === 1 || i === 2 ? 0.012 : 0)) * s, 0.004],
                        0.0115 * s,
                        0.0095 * s,
                        0.004,
                        0
                    )
                ),
                // thumb sticking out to the front
                roundCone([side * 0.026 * s, -0.036 * s, 0.012 * s], [side * 0.03 * s, -0.064 * s, 0.05 * s], 0.0135 * s, 0.011 * s, 0.01, 0),
            ];
            break;
        case "relaxed":
        default:
            prims = [
                wrist,
                roundBox([0, -0.048 * s, 0.002], [0.036 * s, 0.04 * s, 0.024 * s], 0.022 * s, 0, 0),
                // fingers, softly curled forward, with the little finger shorter
                roundBox([0, -0.08 * s, 0.012 * s], [0.034 * s, 0.024 * s, 0.022 * s], 0.02 * s, 0.016, 0),
                ...[-1, -0.33, 0.33, 1].map((k) => ellipsoid([k * 0.022 * s, (-0.1 + (Math.abs(k) > 0.5 ? 0.008 : 0)) * s, 0.024 * s], [0.0125 * s, 0.016 * s, 0.014 * s], 0.012, 0)),
                // thumb
                roundCone([side * 0.028 * s, -0.03 * s, 0.014 * s], [side * 0.036 * s, -0.064 * s, 0.038 * s], 0.015 * s, 0.012 * s, 0.012, 0),
            ];
    }
    const pr = prepare(prims);
    const f = (x: number, y: number, z: number) => unionDist(pr, x, y, z);
    const m = polygonize(f, [-0.09, -0.17, -0.07], [0.09, 0.04, 0.1], 0.005);
    const part = { positions: m.positions, normals: m.normals, indices: m.indices };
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
    const prims = prepare([
        // sole
        roundBox([0, -0.088, 0.046], [0.058 * s, 0.013, 0.124], 0.011, 0, 0),
        // upper: heel counter, vamp and a rounded toe box
        ellipsoid([0, -0.052, -0.035], [0.052 * s, 0.046, 0.05], 0.03, 0),
        roundBox([0, -0.056, 0.05], [0.052 * s, 0.03, 0.085], 0.03, 0.03, 0),
        ellipsoid([0, -0.064, 0.122], [0.052 * s, 0.03, 0.05], 0.03, 0),
        // collar round the ankle
        roundCone([0, -0.05, -0.012], [0, -0.012, -0.012], 0.05 * s, 0.047 * s, 0.03, 0),
    ]);
    const f = (x: number, y: number, z: number) => unionDist(prims, x, y, z);
    const m = polygonize(f, [-0.09, -0.125, -0.11], [0.09, 0.02, 0.2], 0.0055);
    const part = { positions: m.positions, normals: m.normals, indices: m.indices };
    partCache.set(key, part);
    return part;
}
