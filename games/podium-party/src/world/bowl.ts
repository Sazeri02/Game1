import { Color3, DynamicTexture, MaterialPluginBase, Matrix, Mesh, Quaternion, Vector3, type Material, type Scene, type UniformBuffer } from "../engine/babylon";
import { PALETTE } from "../engine/look";
import { toonMaterial } from "../engine/toon";
import { NATIONS, drawFlag } from "../game/nations";
import type { Seat } from "./crowd";
import { GeoBuilder, hex, mixColor } from "./geo";
import { TRACK, TRACK_WIDTH, ovalAt } from "./layout";

/**
 * The bowl: a 1970s concrete stadium drawn as one strong, rhythmic piece of architecture.
 *
 *  - Two tiers of seating wrapped round the oval. The seats themselves carry the five-band
 *    podium stripe (concrete treads, coloured bucket seats), so the bowl still reads as one
 *    giant stripe while looking like a real place.
 *  - Aisles, vomitories (the tunnel mouths fans pour out of) and a marathon gate the sprint chute
 *    runs into, with the upper tier bridging over it.
 *  - A cantilevered roof hung from a crown of sculpted concrete fins: the stadium's silhouette
 *    against the sky, and a long printed shadow across the seats and the track.
 *  - Floodlight pylons with lamp grids and fan flags on the crown.
 *
 * Everything is authored as offsets (o, metres out from the inner curb) and heights, swept round
 * the oval, so the architecture stays true on the straights and the bends.
 */

/** Radius offsets (from the inner curb) of the stand structure. */
export const STAND = {
    front: TRACK_WIDTH + 5.2,
    lowerRows: 16,
    lowerDepth: 0.85,
    lowerRise: 0.48,
    lowerY0: 1.1,
    concourse: 2.4,
    concourseRise: 2.2,
    upperRows: 13,
    upperDepth: 0.85,
    upperRise: 0.62,
};

const LOWER_BACK = STAND.front + STAND.lowerRows * STAND.lowerDepth;
const LOWER_TOP = STAND.lowerY0 + STAND.lowerRows * STAND.lowerRise;
const UPPER_FRONT = LOWER_BACK + STAND.concourse;
const UPPER_Y0 = LOWER_TOP + STAND.concourseRise;
const UPPER_BACK = UPPER_FRONT + STAND.upperRows * STAND.upperDepth;
const UPPER_TOP = UPPER_Y0 + STAND.upperRows * STAND.upperRise;
/** Outer wall of the bowl. */
export const BOWL_BACK = UPPER_BACK + 1.0;
const BACK_WALL_TOP = UPPER_TOP + 3.2;

/** Roof: inner edge offset, and the top surface height along it. */
export const ROOF = { inner: LOWER_BACK - 2.2, outer: BOWL_BACK + 4.6, yInner: 27.4, yOuter: 26.5, thick: 0.55 };
const roofTop = (o: number) => ROOF.yInner + ((o - ROOF.inner) / (ROOF.outer - ROOF.inner)) * (ROOF.yOuter - ROOF.yInner);

/** Height of a stand seat's pan above the tread. */
export const SEAT_TOP = 0.25;

/** Which stripe band a seat row belongs to (lower tier rows 0-15, upper tier 16-28). */
export function bandOfRow(row: number): number {
    if (row < 6) return 0;
    if (row < 11) return 1;
    if (row < 16) return 2;
    if (row < 22) return 3;
    return 4;
}

// ------------------------------------------------------------------------------------- oval maths
const LS = TRACK.straight;
const R = TRACK.radius;
const ARC = Math.PI * R;
const CURB = 2 * LS + 2 * ARC;

/** Length of a row at offset o (the straights stay the same, the bends grow). */
function rowPerimeter(o: number): number {
    return 2 * LS + 2 * Math.PI * (R + o);
}

/** Curb parameter u for an arc length s along the row at offset o. */
function uAtRow(s: number, o: number): number {
    const arcO = Math.PI * (R + o);
    const per = 2 * LS + 2 * arcO;
    s = ((s % per) + per) % per;
    if (s < LS) return s;
    if (s < LS + arcO) return LS + ((s - LS) * R) / (R + o);
    if (s < 2 * LS + arcO) return LS + ARC + (s - LS - arcO);
    return 2 * LS + ARC + ((s - 2 * LS - arcO) * R) / (R + o);
}

/** Arc length along the row at offset o for curb parameter u. */
function sAtRow(u: number, o: number): number {
    u = ((u % CURB) + CURB) % CURB;
    const arcO = Math.PI * (R + o);
    if (u < LS) return u;
    if (u < LS + ARC) return LS + ((u - LS) * (R + o)) / R;
    if (u < 2 * LS + ARC) return LS + arcO + (u - LS - ARC);
    return 2 * LS + arcO + ((u - 2 * LS - ARC) * (R + o)) / R;
}

/** World point at curb parameter u, offset o, height y. */
function at(u: number, o: number, y: number): [number, number, number] {
    const p = ovalAt(u);
    return [p.x + p.nx * o, y, p.z + p.nz * o];
}

/** Unit tangent (direction of increasing u) at u. */
function tangent(u: number): [number, number] {
    const p = ovalAt(u);
    return [p.nz, -p.nx];
}

// ------------------------------------------------------------------------------------- landmarks
/** The marathon gate: the sprint chute runs out of the bowl through a gap in the lower tier. */
const GATE_DEG = [112, 138];
export function inGate(u: number): boolean {
    const p = ovalAt(u);
    if (p.x > -LS / 2 + 0.01) return false;
    const deg = (Math.atan2(p.nz, p.nx) * 180) / Math.PI;
    return deg >= GATE_DEG[0] && deg <= GATE_DEG[1];
}
function gateEdges(): [number, number] {
    // west bend: angle a = -pi/2 - (u - (2LS + ARC)) / R
    const base = 2 * LS + ARC;
    const toU = (deg: number) => base + (-Math.PI / 2 - ((deg - 360) * Math.PI) / 180) * R;
    return [toU(GATE_DEG[1]), toU(GATE_DEG[0])];
}

/** Aisles: radial stairs, evenly spaced round the curb. */
const AISLES = 26;
const AISLE_STEP = CURB / AISLES;
const aisleU = (k: number) => LS / 2 + AISLE_STEP / 2 + k * AISLE_STEP;
/** Vomitories sit on every other aisle, through lower-tier rows 5-10. */
const VOM_ROWS = [5, 11];
const VOM_HALF = 1.7;
function vomitories(): { u0: number; u1: number; uc: number }[] {
    const out: { u0: number; u1: number; uc: number }[] = [];
    const o = STAND.front + 8 * STAND.lowerDepth;
    for (let k = 0; k < AISLES; k += 2) {
        const uc = aisleU(k);
        const s = sAtRow(uc, o);
        const u0 = uAtRow(s - VOM_HALF, o);
        const u1 = uAtRow(s + VOM_HALF, o);
        if (inGate(u0) || inGate(u1) || inGate(uc)) continue;
        // keep the finish line clear of a tunnel mouth
        out.push({ u0, u1, uc });
    }
    return out;
}

// ------------------------------------------------------------------------------------- profiles
interface ProfPt {
    o: number;
    y: number;
    /** seat row whose tread ends here (-1 = not a tread) */
    row: number;
    kind: "tread" | "riser" | "wall" | "concourse";
}

/** The stepped section of the bowl, front to back. */
function standProfile(mode: "normal" | "vom" | "gate"): ProfPt[] {
    const P: ProfPt[] = [];
    let o = STAND.front;
    let y = STAND.lowerY0;
    P.push({ o, y: 0, row: -1, kind: "wall" });
    if (mode === "gate") {
        // the chute floor runs straight through to the tunnel portal
        P.push({ o: LOWER_BACK, y: 0, row: -1, kind: "concourse" });
        P.push({ o: LOWER_BACK, y: LOWER_TOP, row: -1, kind: "wall" });
        o = LOWER_BACK;
        y = LOWER_TOP;
    } else {
        P.push({ o, y, row: -1, kind: "wall" });
        for (let r = 0; r < STAND.lowerRows; r++) {
            if (mode === "vom" && r === VOM_ROWS[0]) {
                // a flat landing, then the tunnel mouth up to the row above
                o += (VOM_ROWS[1] - VOM_ROWS[0]) * STAND.lowerDepth;
                P.push({ o, y, row: -1, kind: "concourse" });
                y += (VOM_ROWS[1] - VOM_ROWS[0]) * STAND.lowerRise;
                P.push({ o, y, row: -1, kind: "wall" });
                r = VOM_ROWS[1] - 1;
                continue;
            }
            o += STAND.lowerDepth;
            P.push({ o, y, row: r, kind: "tread" });
            y += STAND.lowerRise;
            P.push({ o, y, row: r, kind: "riser" });
        }
    }
    o += STAND.concourse;
    P.push({ o, y, row: -1, kind: "concourse" });
    y += STAND.concourseRise;
    P.push({ o, y, row: -1, kind: "wall" });
    for (let r = 0; r < STAND.upperRows; r++) {
        o += STAND.upperDepth;
        P.push({ o, y, row: STAND.lowerRows + r, kind: "tread" });
        y += STAND.upperRise;
        P.push({ o, y, row: STAND.lowerRows + r, kind: "riser" });
    }
    o += 1.0;
    P.push({ o, y, row: -1, kind: "concourse" });
    P.push({ o, y: BACK_WALL_TOP, row: -1, kind: "wall" });
    return P;
}

/** Height of the stepped surface (top of the tread) at offset o in the normal profile. */
function stepHeight(o: number): number {
    if (o <= STAND.front) return STAND.lowerY0;
    if (o < LOWER_BACK) return STAND.lowerY0 + Math.floor((o - STAND.front) / STAND.lowerDepth) * STAND.lowerRise;
    if (o < UPPER_FRONT) return LOWER_TOP;
    if (o < UPPER_BACK) return UPPER_Y0 + Math.floor((o - UPPER_FRONT) / STAND.upperDepth) * STAND.upperRise;
    return UPPER_TOP;
}

// ------------------------------------------------------------------------------------- colours
const C = {
    concrete: hex("#e8dcc2"),
    concreteDeep: hex("#d3c4a6"),
    concreteShade: hex("#bfae90"),
    fin: hex("#efe5cf"),
    ink: hex(PALETTE.ink),
    tunnel: hex("#2a2340"),
    bands: PALETTE.stripe.map(hex),
    roofTop: hex("#ddd0b4"),
    roofUnder: hex("#efe6d2"),
    steel: hex("#5d5874"),
    paper: hex(PALETTE.paper),
};

/** Flags on the crown wave in the wind (vertex shader, amplitude grows away from the pole). */
class FlagWavePlugin extends MaterialPluginBase {
    public static time = 0;
    constructor(material: Material) {
        super(material, "FlagWave", 130, { FLAGWAVE: false }, true, true);
    }
    public override prepareDefines(defines: any): void {
        defines.FLAGWAVE = true;
    }
    public override getClassName(): string {
        return "FlagWavePlugin";
    }
    public override getUniforms() {
        return { ubo: [{ name: "flagTime", size: 1, type: "float" }], vertex: `#ifdef FLAGWAVE\nuniform float flagTime;\n#endif` };
    }
    public override bindForSubMesh(ubo: UniformBuffer): void {
        ubo.updateFloat("flagTime", FlagWavePlugin.time);
    }
    public override getCustomCode(shaderType: string): { [k: string]: string } | null {
        if (shaderType !== "vertex") return null;
        return {
            CUSTOM_VERTEX_UPDATE_POSITION: `
                #ifdef FLAGWAVE
                {
                    // uv.x: 0 at the pole, 1 at the fly. Colour.a carries a per-flag phase.
                    float k = uv.x;
                    float ph = color.a * 6.2831;
                    positionUpdated.z += sin(k * 5.0 - flagTime * 6.5 + ph) * 0.42 * k + sin(k * 9.0 - flagTime * 9.0 + ph) * 0.12 * k;
                    positionUpdated.y += sin(k * 4.0 - flagTime * 5.0 + ph) * 0.12 * k - 0.25 * k * k;
                }
                #endif`,
        };
    }
}

export interface BowlBuild {
    seats: Seat[];
    shadeCasters: Mesh[];
    meshes: Mesh[];
    /** Lamp meshes whose glow follows the mood (dusk lights up). */
    lamps: Mesh[];
    update(dt: number): void;
}

/** Builds the bowl, roof, crown, gate and pylons. Meshes are returned unparented. */
export function buildBowl(scene: Scene): BowlBuild {
    const meshes: Mesh[] = [];
    const casters: Mesh[] = [];
    const lamps: Mesh[] = [];
    const add = (m: Mesh, cast = true) => {
        meshes.push(m);
        if (cast) casters.push(m);
        return m;
    };

    // samples round the oval, with the edges of the gate and the vomitories inserted so every
    // special section starts and ends exactly on a sample
    const voms = vomitories();
    const [gate0, gate1] = gateEdges();
    const base: number[] = [];
    const curveN = 60;
    const straightN = 16;
    for (let i = 0; i < straightN; i++) base.push((LS * i) / straightN);
    for (let i = 0; i < curveN; i++) base.push(LS + (ARC * i) / curveN);
    for (let i = 0; i < straightN; i++) base.push(LS + ARC + (LS * i) / straightN);
    for (let i = 0; i < curveN; i++) base.push(2 * LS + ARC + (ARC * i) / curveN);
    const extra = [gate0, gate1, ...voms.flatMap((v) => [v.u0, v.u1])];
    const samples = [...base, ...extra].sort((a, b) => a - b).filter((u, i, a) => i === 0 || u - a[i - 1] > 0.05);
    const list = [...samples, samples[0] + CURB];
    const segMode = (u0: number, u1: number): "normal" | "vom" | "gate" => {
        const um = (u0 + u1) / 2;
        if (um > gate0 && um < gate1) return "gate";
        for (const v of voms) if (um > v.u0 && um < v.u1) return "vom";
        return "normal";
    };

    // ---------------------------------------------------------------- the stepped bowl
    {
        const g = new GeoBuilder();
        const profiles = { normal: standProfile("normal"), vom: standProfile("vom"), gate: standProfile("gate") };
        const faceColor = (a: ProfPt, b: ProfPt): Color3 => {
            if (b.kind === "wall" && a.o === b.o && b.o === STAND.front) return C.ink;
            if (b.kind === "wall" && a.o === b.o) return a.y === 0 && b.y >= LOWER_TOP - 0.01 && b.o === LOWER_BACK ? C.concreteShade : C.concreteDeep;
            if (b.kind === "concourse") return C.concrete;
            const row = b.row;
            if (row < 0) return C.concrete;
            const band = C.bands[bandOfRow(row)];
            // concrete treads with a wash of the band colour; risers darker
            return b.kind === "tread" ? mixColor(C.concrete, band, 0.28) : mixColor(mixColor(C.concreteDeep, band, 0.35), C.ink, 0.18);
        };
        for (let i = 0; i < list.length - 1; i++) {
            const u0 = list[i];
            const u1 = list[i + 1];
            const prof = profiles[segMode(u0, u1)];
            for (let k = 0; k < prof.length - 1; k++) {
                const a = prof[k];
                const b = prof[k + 1];
                const c = faceColor(a, b);
                const v0 = g.vertex(...at(u0, a.o, a.y), c);
                const v1 = g.vertex(...at(u1, a.o, a.y), c);
                const v2 = g.vertex(...at(u1, b.o, b.y), c);
                const v3 = g.vertex(...at(u0, b.o, b.y), c);
                g.quad(v0, v1, v2, v3);
            }
        }
        g.orient((x, _y, z) => {
            const len = Math.hypot(x, z) || 1;
            return [(-x / len) * 0.8, 1, (-z / len) * 0.8];
        });
        // outer face of the back wall
        const from = g.indices.length;
        for (let i = 0; i < list.length - 1; i++) {
            const u0 = list[i];
            const u1 = list[i + 1];
            const v0 = g.vertex(...at(u0, BOWL_BACK, 0), C.concreteDeep);
            const v1 = g.vertex(...at(u1, BOWL_BACK, 0), C.concreteDeep);
            const v2 = g.vertex(...at(u1, BOWL_BACK, BACK_WALL_TOP), C.concreteDeep);
            const v3 = g.vertex(...at(u0, BOWL_BACK, BACK_WALL_TOP), C.concreteDeep);
            g.quad(v0, v1, v2, v3);
        }
        g.orient((x, _y, z) => [x, 0, z], from);
        add(g.build("bowl", scene, toonMaterial(scene, "bowl", { rim: 0.04 }), { flat: true }));
    }

    // ---------------------------------------------------------------- side walls, portals, aisles
    {
        const g = new GeoBuilder();
        /** A convex polygon in (o, y) extruded along the tangent at u (centred, thickness t). */
        const prism = (u: number, poly: [number, number][], t: number, col: Color3, shift = 0) => {
            const [tx, tz] = tangent(u);
            const from = g.indices.length;
            const side = (sgn: number) =>
                poly.map(([o, y]) => {
                    const [x, yy, z] = at(u, o, y);
                    return g.vertex(x + tx * (sgn * t * 0.5 + shift), yy, z + tz * (sgn * t * 0.5 + shift), col);
                });
            const A = side(-1);
            const B = side(1);
            for (let i = 1; i < poly.length - 1; i++) {
                g.tri(A[0], A[i], A[i + 1]);
                g.tri(B[0], B[i + 1], B[i]);
            }
            for (let i = 0; i < poly.length; i++) {
                const j = (i + 1) % poly.length;
                g.quad(A[i], A[j], B[j], B[i]);
            }
            let cx = 0,
                cy = 0,
                cz = 0;
            for (const [o, y] of poly) {
                const p = at(u, o, y);
                cx += p[0];
                cy += p[1];
                cz += p[2];
            }
            cx /= poly.length;
            cy /= poly.length;
            cz /= poly.length;
            cx += tx * shift;
            cz += tz * shift;
            g.orient((x, y, z) => [x - cx, y - cy, z - cz], from);
        };
        // vomitory side walls with a parapet, and the dark tunnel mouth
        const vo0 = STAND.front + VOM_ROWS[0] * STAND.lowerDepth;
        const vo1 = STAND.front + VOM_ROWS[1] * STAND.lowerDepth;
        const vy0 = STAND.lowerY0 + VOM_ROWS[0] * STAND.lowerRise;
        const vy1 = STAND.lowerY0 + VOM_ROWS[1] * STAND.lowerRise;
        for (const v of voms) {
            for (const [u, sgn] of [
                [v.u0, 1],
                [v.u1, -1],
            ] as const) {
                prism(u, [
                    [vo0 - 0.05, vy0 - 0.05],
                    [vo1 + 0.05, vy0 - 0.05],
                    [vo1 + 0.05, vy1 + 0.95],
                    [vo0 - 0.05, stepHeight(vo0) + 0.95],
                ], 0.28, C.concrete, sgn * 0.14);
                // a thin ink cap on the parapet reads as a handrail
                prism(u, [
                    [vo0 - 0.05, stepHeight(vo0) + 0.95],
                    [vo1 + 0.05, vy1 + 0.95],
                    [vo1 + 0.05, vy1 + 1.03],
                    [vo0 - 0.05, stepHeight(vo0) + 1.03],
                ], 0.3, C.ink, sgn * 0.14);
            }
            // the tunnel mouth: a dark recess framed by a lintel
            const mid = v.uc;
            prism(mid, [
                [vo1 - 0.02, vy0],
                [vo1 + 0.01, vy0],
                [vo1 + 0.01, vy1 - 0.35],
                [vo1 - 0.02, vy1 - 0.35],
            ], 2.6, C.tunnel);
        }
        // aisle stairs: paper nosings on every tread
        for (let k = 0; k < AISLES; k++) {
            const u = aisleU(k);
            if (inGate(u)) continue;
            const isVom = voms.some((v) => Math.abs(v.uc - u) < 0.01);
            for (let r = 0; r < STAND.lowerRows + STAND.upperRows; r++) {
                if (isVom && r >= VOM_ROWS[0] && r < VOM_ROWS[1]) continue;
                const lower = r < STAND.lowerRows;
                const rr = lower ? r : r - STAND.lowerRows;
                const o0 = lower ? STAND.front + rr * STAND.lowerDepth : UPPER_FRONT + rr * STAND.upperDepth;
                const y0 = lower ? STAND.lowerY0 + rr * STAND.lowerRise : UPPER_Y0 + rr * STAND.upperRise;
                const d = lower ? STAND.lowerDepth : STAND.upperDepth;
                const rise = lower ? STAND.lowerRise : STAND.upperRise;
                // two half steps per row, like real stadium stairs, in pale concrete
                const stair = mixColor(C.paper, C.concrete, 0.3);
                prism(u, [
                    [o0 + 0.01, y0],
                    [o0 + d * 0.5, y0],
                    [o0 + d * 0.5, y0 + 0.03],
                    [o0 + 0.01, y0 + 0.03],
                ], 1.1, stair);
                prism(u, [
                    [o0 + d * 0.5, y0],
                    [o0 + d - 0.01, y0],
                    [o0 + d - 0.01, y0 + rise * 0.5],
                    [o0 + d * 0.5, y0 + rise * 0.5],
                ], 1.1, stair);
            }
        }
        // the marathon gate: tall side walls and the dark tunnel portal under the bridge
        for (const [u, sgn] of [
            [gate0, 1],
            [gate1, -1],
        ] as const) {
            prism(u, [
                [STAND.front - 0.3, 0],
                [LOWER_BACK, 0],
                [LOWER_BACK, LOWER_TOP + 1.1],
                [STAND.front - 0.3, STAND.lowerY0 + 1.1],
            ], 0.9, C.concrete, sgn * 0.45);
            // the stripe painted down the gate's cheek
            PALETTE.stripe.forEach((col, i) => {
                const o = STAND.front + 0.6 + i * 0.5;
                prism(u, [
                    [o, 0.4],
                    [o + 0.5, 0.4],
                    [o + 0.5, stepHeight(o + 0.5) + 0.6],
                    [o, stepHeight(o) + 0.6],
                ], 0.94, hex(col), sgn * 0.45);
            });
        }
        const gm = (gate0 + gate1) / 2;
        const gw = sAtRow(gate1, LOWER_BACK) - sAtRow(gate0, LOWER_BACK);
        prism(gm, [
            [LOWER_BACK - 0.03, 0],
            [LOWER_BACK + 0.02, 0],
            [LOWER_BACK + 0.02, 5.2],
            [LOWER_BACK - 0.03, 5.2],
        ], Math.min(9, gw * 0.55), C.tunnel);
        // concrete frame round the portal
        prism(gm, [
            [LOWER_BACK - 0.25, 5.2],
            [LOWER_BACK + 0.02, 5.2],
            [LOWER_BACK + 0.02, 6.0],
            [LOWER_BACK - 0.25, 6.0],
        ], Math.min(9, gw * 0.55) + 1.2, C.paper);
        add(g.build("bowlDetail", scene, toonMaterial(scene, "bowlDetail", { rim: 0.04 }), { flat: true }));

        // ------------------------------------------------------------ the roof and its crown
        const roof = new GeoBuilder();
        const ribbon = (offs: number[], ys: number[], col: (oi: number) => Color3) => {
            const start = roof.vertexCount;
            for (const u of list) {
                offs.forEach((o, oi) => roof.vertex(...at(u, o, ys[oi]), col(oi)));
            }
            const n = offs.length;
            for (let i = 0; i < list.length - 1; i++) {
                for (let k = 0; k < n - 1; k++) {
                    const a = start + i * n + k;
                    roof.quad(a, a + n, a + n + 1, a + 1);
                }
            }
        };
        const top0 = roofTop(ROOF.inner);
        const top1 = roofTop(ROOF.outer);
        // top surface
        let f = roof.indices.length;
        ribbon([ROOF.inner, ROOF.outer], [top0, top1], () => C.roofTop);
        roof.orient(() => [0, 1, 0], f);
        // underside, with a lighter soffit strip near the front
        f = roof.indices.length;
        ribbon([ROOF.inner, ROOF.inner + 3, ROOF.outer], [top0 - ROOF.thick, roofTop(ROOF.inner + 3) - ROOF.thick, top1 - ROOF.thick], (oi) => (oi === 0 ? C.paper : C.roofUnder));
        roof.orient(() => [0, -1, 0], f);
        // the fascia: the podium stripe all the way round the roof edge, ink below
        f = roof.indices.length;
        const bh = 0.3;
        for (let b = 0; b < 5; b++) ribbon([ROOF.inner, ROOF.inner], [top0 + 0.05 - b * bh, top0 + 0.05 - (b + 1) * bh], () => C.bands[b]);
        ribbon([ROOF.inner, ROOF.inner], [top0 + 0.05 - 5 * bh, top0 - 5 * bh - 0.25], () => C.ink);
        roof.orient((x, _y, z) => [-x, 0, -z], f);
        // fascia's top lip and back edge
        f = roof.indices.length;
        ribbon([ROOF.inner, ROOF.inner], [top0 - ROOF.thick, top0 + 0.05 - 5 * bh], () => C.paper);
        roof.orient((x, _y, z) => [x, 0, z], f);
        f = roof.indices.length;
        ribbon([ROOF.outer, ROOF.outer], [top1, top1 - ROOF.thick - 0.3], () => C.concreteDeep);
        roof.orient((x, _y, z) => [x, 0, z], f);
        const roofMesh = roof.build("roof", scene, toonMaterial(scene, "roof", { rim: 0.04 }));
        add(roofMesh);
    }

    // ---------------------------------------------------------------- crown fins and roof beams
    const finUs: number[] = [];
    {
        const g = new GeoBuilder();
        const o = BOWL_BACK + 1.5;
        const per = rowPerimeter(o);
        const n = 44;
        for (let i = 0; i < n; i++) {
            const u = uAtRow((per * (i + 0.5)) / n + sAtRow(LS / 2, o), o);
            finUs.push(u);
        }
        const prismAt = (u: number, poly: [number, number][], t: number, col: Color3) => {
            const [tx, tz] = tangent(u);
            const from = g.indices.length;
            const side = (sgn: number) =>
                poly.map(([oo, y]) => {
                    const [x, yy, z] = at(u, oo, y);
                    return g.vertex(x + tx * sgn * t * 0.5, yy, z + tz * sgn * t * 0.5, col);
                });
            const A = side(-1);
            const B = side(1);
            for (let i = 1; i < poly.length - 1; i++) {
                g.tri(A[0], A[i], A[i + 1]);
                g.tri(B[0], B[i + 1], B[i]);
            }
            for (let i = 0; i < poly.length; i++) {
                const j = (i + 1) % poly.length;
                g.quad(A[i], A[j], B[j], B[i]);
            }
            let cx = 0,
                cy = 0,
                cz = 0;
            for (const [oo, y] of poly) {
                const p = at(u, oo, y);
                cx += p[0];
                cy += p[1];
                cz += p[2];
            }
            g.orient((x, y, z) => [x - cx / poly.length, y - cy / poly.length, z - cz / poly.length], from);
        };
        const B = BOWL_BACK;
        const yi = roofTop(ROOF.inner);
        for (const u of finUs) {
            // the column: wide at the foot, rising behind the bowl
            prismAt(u, [
                [B + 0.05, 0],
                [B + 3.6, 0],
                [B + 4.1, 30.5],
                [B + 2.9, 35.6],
                [B + 0.05, roofTop(B) + 0.4],
            ], 0.75, C.fin);
            // the arm: a tapering cantilever down to the roof's front edge
            prismAt(u, [
                [B + 0.05, roofTop(B) + 0.4],
                [B + 2.9, 35.6],
                [ROOF.inner + 0.3, yi + 0.6],
                [ROOF.inner + 0.3, yi - 0.02],
            ], 0.6, C.fin);
            // beam under the roof
            prismAt(u, [
                [ROOF.inner + 0.6, yi - ROOF.thick],
                [B, roofTop(B) - ROOF.thick],
                [B, roofTop(B) - ROOF.thick - 1.3],
                [ROOF.inner + 0.6, yi - ROOF.thick - 0.35],
            ], 0.4, C.concreteDeep);
        }
        add(g.build("crown", scene, toonMaterial(scene, "crown", { rim: 0.06 }), { flat: true }));
    }

    // ---------------------------------------------------------------- flags on the crown
    let flagMesh: Mesh | null = null;
    {
        const cols = 8;
        const rows = 4;
        const fw = 96;
        const fh = 64;
        const tex = new DynamicTexture("crownFlags", { width: cols * fw, height: rows * fh }, scene, true);
        const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
        const picks = NATIONS.slice(0, cols * rows);
        picks.forEach((n, i) => drawFlag(ctx, n, (i % cols) * fw, Math.floor(i / cols) * fh, fw, fh));
        tex.update(true);
        const g = new GeoBuilder();
        const poles = new GeoBuilder();
        let k = 0;
        for (let i = 0; i < finUs.length; i += 2) {
            const u = finUs[i];
            const [x, , z] = at(u, BOWL_BACK + 2.9, 35.6);
            poles.cylinder(x, 35.4, z, 0.09, 0.07, 41.5, C.steel, 6);
            const [tx, tz] = tangent(u);
            const idx = k++ % picks.length;
            const cu = (idx % cols) / cols;
            const cv = Math.floor(idx / cols) / rows;
            const phase = (k * 0.37) % 1;
            const W = 3.4;
            const H = 2.2;
            const nx = 8;
            const ny = 3;
            const start = g.vertexCount;
            for (let iy = 0; iy <= ny; iy++) {
                for (let ix = 0; ix <= nx; ix++) {
                    const fx = ix / nx;
                    const fy = iy / ny;
                    // flags fly along the tangent; local z of the wave is the radial direction
                    g.vertex(x + tx * fx * W, 41.3 - (1 - fy) * H, z + tz * fx * W, [1, 1, 1], cu + fx / cols, 1 - (cv + (1 - fy) / rows));
                    g.colors[g.colors.length - 1] = phase;
                }
            }
            for (let iy = 0; iy < ny; iy++) {
                for (let ix = 0; ix < nx; ix++) {
                    const a = start + iy * (nx + 1) + ix;
                    g.quad(a, a + 1, a + nx + 2, a + nx + 1);
                }
            }
        }
        const fm = toonMaterial(scene, "crownFlagMat", { backFaceCulling: false, rim: 0, halftone: 0.3 });
        fm.diffuseTexture = tex;
        new FlagWavePlugin(fm);
        flagMesh = g.build("crownFlags", scene, fm);
        flagMesh.hasVertexAlpha = false;
        add(flagMesh, false);
        add(poles.build("flagPoles", scene, toonMaterial(scene, "steel", { color: new Color3(1, 1, 1) })), false);
    }

    // ---------------------------------------------------------------- floodlight pylons
    {
        const g = new GeoBuilder();
        const lampG = new GeoBuilder();
        const centres: [number, number, number][] = [
            [LS / 2, 1, 45],
            [LS / 2, -1, -45],
            [-LS / 2, -1, 225],
            [-LS / 2, 1, 132],
        ];
        for (const [cx, , deg] of centres) {
            const a = (deg * Math.PI) / 180;
            const r = R + BOWL_BACK + 12;
            const px = cx + Math.cos(a) * r;
            const pz = Math.sin(a) * r;
            const H = 66;
            // tapered square column with a recessed groove on each face
            const from = g.indices.length;
            const seg = 4;
            const ring = (y: number, w: number) => {
                const out: number[] = [];
                for (let i = 0; i < seg; i++) {
                    const t = (i / seg) * Math.PI * 2 + Math.PI / 4;
                    out.push(g.vertex(px + Math.cos(t) * w, y, pz + Math.sin(t) * w, C.fin));
                }
                return out;
            };
            const b0 = ring(0, 2.2);
            const b1 = ring(H - 4, 1.05);
            for (let i = 0; i < seg; i++) {
                const j = (i + 1) % seg;
                g.quad(b0[i], b0[j], b1[j], b1[i]);
            }
            g.orient((x, _y, z) => [x - px, 0, z - pz], from);
            // the head: a deep ink frame tilted toward the centre spot, with a grid of lamps
            const head = new GeoBuilder();
            head.box(0, 0, 0, 13, 8, 0.9, C.ink);
            head.box(0, -4.6, 1.2, 13, 0.25, 2.4, C.steel);
            for (let k = -2; k <= 2; k++) head.box(k * 2.8, -2.4, -0.9, 0.25, 4.4, 0.25, C.steel);
            const hm = head.build("pylonHead", scene, toonMaterial(scene, "pylonHead", { rim: 0.05 }));
            hm.position.set(px, H, pz);
            hm.lookAt(new Vector3(0, 0, 0));
            hm.rotation.x -= 0.05;
            add(hm);
            for (let ix = 0; ix < 6; ix++) {
                for (let iy = 0; iy < 4; iy++) {
                    lampG.cylinder(-5.4 + ix * 2.16, -0.32, 2.85 - iy * 1.9, 0.82, 0.82, 0.12, C.paper, 12);
                }
            }
            const lm = lampG.build(`pylonLamps${deg}`, scene, toonMaterial(scene, "pylonLamp", { color: hex("#fff4d6"), unlit: true }));
            lampG.positions.length = 0;
            lampG.colors.length = 0;
            lampG.uvs.length = 0;
            lampG.indices.length = 0;
            lm.parent = hm;
            lm.rotation.x = Math.PI / 2;
            lm.position.z = 0.5;
            lm.metadata = { noInk: true };
            lamps.push(lm);
        }
        add(g.build("pylons", scene, toonMaterial(scene, "pylons", { rim: 0.05 }), { flat: true }));
    }

    // ---------------------------------------------------------------- fan banners on the balcony
    {
        // hand-painted bedsheets hung over the upper tier's front, between the vomitories
        const msgs: { text: string; bg: string; fg: string; flag?: number; stripe?: boolean }[] = [
            { text: "GO GO GO!", bg: PALETTE.butter, fg: PALETTE.ink },
            { text: "RUN LIKE THE WIND", bg: PALETTE.paper, fg: PALETTE.vermilion, stripe: true },
            { text: "FASTER!", bg: PALETTE.cobalt, fg: PALETTE.paper },
            { text: "WE LOVE SPRINTERS", bg: PALETTE.vermilion, fg: PALETTE.paper },
            { text: "HOP HOP HOP", bg: PALETTE.teal, fg: PALETTE.butter },
            { text: "GO", bg: PALETTE.paper, fg: PALETTE.ink, flag: 0 },
            { text: "ALLEZ!", bg: PALETTE.paper, fg: PALETTE.cobalt, flag: 5 },
            { text: "VAMOS!", bg: PALETTE.butter, fg: PALETTE.vermilion, flag: 3 },
            { text: "PODIUM OR BUST", bg: PALETTE.ink, fg: PALETTE.butter, stripe: true },
            { text: "HI MUM!", bg: PALETTE.paper, fg: PALETTE.ink },
            { text: "SUMMER GAMES", bg: PALETTE.tangerine, fg: PALETTE.ink, stripe: true },
            { text: "SHOWTIME!", bg: PALETTE.plum, fg: PALETTE.paper },
        ];
        const bw = 512;
        const bh = 112;
        const tex = new DynamicTexture("fanBanners", { width: bw * 2, height: bh * 6 }, scene, true);
        const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
        msgs.forEach((m, i) => {
            const x0 = (i % 2) * bw;
            const y0 = Math.floor(i / 2) * bh;
            ctx.save();
            ctx.translate(x0, y0);
            ctx.fillStyle = m.bg;
            ctx.fillRect(0, 0, bw, bh);
            if (m.stripe) PALETTE.stripe.forEach((c, k) => ((ctx.fillStyle = c), ctx.fillRect(0, bh - 22 + k * 4, bw, 4)));
            let tx = bw / 2;
            if (m.flag !== undefined) {
                const n = NATIONS[m.flag % NATIONS.length];
                drawFlag(ctx, n, 18, 16, 120, 80);
                tx = bw / 2 + 60;
                m = { ...m, text: m.text === "GO" ? `GO ${n.code}!` : m.text };
            }
            ctx.fillStyle = m.fg;
            ctx.font = `italic 900 ${m.text.length > 12 ? 54 : 74}px "Barlow Condensed", "Arial Narrow", sans-serif`;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            // a slightly wobbly, painted baseline
            ctx.rotate(((i % 3) - 1) * 0.012);
            ctx.fillText(m.text, tx, bh / 2 + (m.stripe ? -6 : 2), bw - 40 - (m.flag !== undefined ? 130 : 0));
            ctx.restore();
        });
        tex.update(true);
        const g = new GeoBuilder();
        const o = UPPER_FRONT - 0.08;
        const top = UPPER_Y0 + 0.35;
        const spots = [0.12, 0.31, 0.47, 0.66, 0.83, 0.97].flatMap((f) => [f * LS, LS + ARC + f * LS]).concat([LS + ARC * 0.3, LS + ARC * 0.7, 2 * LS + ARC * 1.75, 2 * LS + ARC * 1.2]);
        spots.forEach((u0, i) => {
            const m = i % msgs.length;
            const cu = (m % 2) / 2;
            const cv = Math.floor(m / 2) / 6;
            const W = 8.5 + (i % 3) * 1.3;
            const H = W * (bh / bw) * 1.05;
            const n = 6;
            const start = g.vertexCount;
            for (let k = 0; k <= n; k++) {
                // banners hang along the row; texture runs against u so it reads from the field
                const u = u0 + W / 2 - (W * k) / n;
                const sag = Math.sin((k / n) * Math.PI) * 0.12;
                const [x, , z] = at(u, o, 0);
                g.vertex(x, top - sag, z, [1, 1, 1], cu + (k / n) / 2, 1 - cv);
                g.vertex(x, top - H - sag * 0.6, z, [1, 1, 1], cu + (k / n) / 2, 1 - (cv + 1 / 6));
            }
            for (let k = 0; k < n; k++) {
                const a = start + k * 2;
                g.quad(a, a + 1, a + 3, a + 2);
            }
        });
        const bm = toonMaterial(scene, "fanBannerMat", { backFaceCulling: false, rim: 0, halftone: 0.35 });
        bm.diffuseTexture = tex;
        const mesh = g.build("fanBanners", scene, bm);
        mesh.metadata = { noInk: true };
        add(mesh, false);
    }

    // ---------------------------------------------------------------- seats (thin instances)
    const seats: Seat[] = [];
    {
        const seat = new GeoBuilder();
        // chibi-scale bucket seats (the pan's top is SEAT_TOP: the fans sit on it)
        seat.box(0, SEAT_TOP - 0.035, 0.02, 0.46, 0.07, 0.4, [1, 1, 1]);
        seat.box(0, SEAT_TOP + 0.205, -0.2, 0.46, 0.44, 0.06, [1, 1, 1]);
        seat.box(0, (SEAT_TOP - 0.07) / 2, 0.0, 0.08, SEAT_TOP - 0.07, 0.08, [0.6, 0.6, 0.6]);
        const seatMesh = seat.build("seats", scene, toonMaterial(scene, "seatMat", { rim: 0.04, halftone: 0.4 }), { flat: true });
        const mats: number[] = [];
        const cols: number[] = [];
        const m = new Matrix();
        const q = new Quaternion();
        const sc = new Vector3(1, 1, 1);
        const pos = new Vector3();
        let rs = 5;
        const rnd = () => {
            rs = (rs * 16807) % 2147483647;
            return rs / 2147483647;
        };
        const aisleHalf = 0.62;
        const rowsTotal = STAND.lowerRows + STAND.upperRows;
        for (let r = 0; r < rowsTotal; r++) {
            const lower = r < STAND.lowerRows;
            const rr = lower ? r : r - STAND.lowerRows;
            const d = lower ? STAND.lowerDepth : STAND.upperDepth;
            const o = (lower ? STAND.front : UPPER_FRONT) + rr * d + d * 0.55;
            const y = lower ? STAND.lowerY0 + rr * STAND.lowerRise : UPPER_Y0 + rr * STAND.upperRise;
            const per = rowPerimeter(o);
            const spacing = 0.58;
            const count = Math.floor(per / spacing);
            const band = bandOfRow(r);
            const col = C.bands[band];
            for (let i = 0; i < count; i++) {
                const s = (i + 0.5) * (per / count);
                const u = uAtRow(s, o);
                if (lower && inGate(u)) continue;
                if (lower && rr >= VOM_ROWS[0] && rr < VOM_ROWS[1] && voms.some((v) => u > v.u0 - 0.15 && u < v.u1 + 0.15)) continue;
                // aisles (measured along the row, so they stay one stair wide on the bends)
                let nearAisle = false;
                for (let k = 0; k < AISLES && !nearAisle; k++) {
                    const ds = Math.abs(sAtRow(aisleU(k), o) - s);
                    if (Math.min(ds, per - ds) < aisleHalf) nearAisle = true;
                }
                if (nearAisle) continue;
                const p = ovalAt(u);
                pos.set(p.x + p.nx * o, y, p.z + p.nz * o);
                const yaw = Math.atan2(-p.nx, -p.nz);
                Quaternion.RotationYawPitchRollToRef(yaw, 0, 0, q);
                Matrix.ComposeToRef(sc, q, pos, m);
                m.copyToArray(mats, mats.length);
                // a few faded seats keep the colour fields from looking flat
                const fade = rnd() < 0.08 ? 0.25 : 0;
                cols.push(col.r + (C.paper.r - col.r) * fade, col.g + (C.paper.g - col.g) * fade, col.b + (C.paper.b - col.b) * fade, 1);
                seats.push({ x: pos.x, y, z: pos.z, yaw, band, row: r, s: s / per, u });
            }
        }
        seatMesh.thinInstanceSetBuffer("matrix", new Float32Array(mats), 16, true);
        seatMesh.thinInstanceSetBuffer("color", new Float32Array(cols), 4, true);
        seatMesh.alwaysSelectAsActiveMesh = true;
        seatMesh.doNotSyncBoundingInfo = true;
        seatMesh.metadata = { noInk: true };
        meshes.push(seatMesh);
    }

    let t = 0;
    return {
        seats,
        shadeCasters: casters,
        meshes,
        lamps,
        update(dt: number) {
            t += dt;
            FlagWavePlugin.time = t;
        },
    };
}
