import { Color3, DynamicTexture, MaterialPluginBase, Matrix, Mesh, Quaternion, Vector3, type Material, type Scene, type UniformBuffer } from "../engine/babylon";
import { PALETTE, INK_WEIGHT } from "../engine/look";
import { toonMaterial } from "../engine/toon";
import { NATIONS, drawFlag } from "../game/nations";
import type { Seat } from "./crowd";
import { GeoBuilder, hex, mixColor, type Point3 } from "./geo";
import type { VenueLights } from "./venueLights";
import { Palms } from "./palms";
import { FONT_DISPLAY, gamesSun } from "./paint";
import { TRACK, TRACK_WIDTH, ovalAt } from "./layout";

/**
 * The bowl: a 1970s concrete stadium drawn as one strong, rhythmic piece of architecture.
 *
 *  - Two tiers of seating wrapped round the oval. The seats themselves carry the five-band
 *    podium stripe (concrete treads, coloured bucket seats), so the bowl still reads as one
 *    giant stripe while looking like a real place.
 *  - Aisles, vomitories (the tunnel mouths fans pour out of) and a marathon gate the sprint chute
 *    runs into, with the upper tier bridging over it.
 *  - Sculpted wave canopies suspended from white arches: the stadium's silhouette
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
const BACK_WALL_TOP = UPPER_TOP + 1.45;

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
    roofTop: hex("#fff6df"),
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
                    // Colour.a stores the flag index and distance from its lanyard.
                    float k = fract(color.a) / 0.9;
                    float ph = floor(color.a) * 2.39;
                    vec2 radial = normalize(position.xz - vec2(clamp(position.x, -${LS / 2}, ${LS / 2}), 0.0));
                    positionUpdated.xz += radial * (sin(k * 5.0 - flagTime * 6.5 + ph) * 0.42 * k + sin(k * 9.0 - flagTime * 9.0 + ph) * 0.12 * k);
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
    update(dt: number): void;
}

/** Builds the bowl, roof, crown, gate and pylons. Meshes are returned unparented. */
export function buildBowl(scene: Scene, lights: VenueLights): BowlBuild {
    const meshes: Mesh[] = [];
    const casters: Mesh[] = [];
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
            if (b.kind === "wall" && Math.abs(b.o - UPPER_FRONT) < 0.001) return C.tunnel;
            if (b.kind === "concourse" && a.y === 0) return C.bands[3];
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
        const bowl = add(g.build("bowl", scene, toonMaterial(scene, "bowl", { rim: 0.04 }), { flat: true }));
        // Keep treads in the depth buffer, but don't ink their edges across the crowd.
        bowl.metadata = { noAO: true, inkWeight: 0.01, clutter: true };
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
        add(g.build("bowlDetail", scene, toonMaterial(scene, "bowlDetail", { rim: 0.04 }), { flat: true }));
    }

    // ---------------------------------------------------------------- marathon gate
    {
        const tex = new DynamicTexture("gateTiles", { width: 1536, height: 448 }, scene, true);
        const c = tex.getContext() as unknown as CanvasRenderingContext2D;
        c.fillStyle = "#173757";
        c.fillRect(0, 0, 1536, 448);
        c.fillStyle = PALETTE.paper;
        c.font = `italic 900 105px ${FONT_DISPLAY}`;
        c.textAlign = "center";
        c.fillText("SUMMER GAMES", 768, 101);
        for (const x of [90, 1276]) gamesSun(c, x, 31, 170);
        // A tiled arch around the actual entry, with each stripe turning the corner.
        PALETTE.stripe.forEach((col, k) => {
            const inset = 480 + 14 * k;
            const y = 136 + 13 * k;
            c.strokeStyle = col;
            c.lineWidth = 15;
            c.beginPath();
            c.moveTo(0, y + 93);
            c.lineTo(inset - 162, y + 93);
            c.bezierCurveTo(inset - 98, y + 93, inset - 118, y, inset, y);
            c.lineTo(1536 - inset, y);
            c.bezierCurveTo(1536 - inset + 118, y, 1536 - inset + 98, y + 93, 1536 - inset + 162, y + 93);
            c.lineTo(1536, y + 93);
            c.stroke();
        });
        c.fillStyle = "#121628";
        c.fillRect(524, 200, 488, 248);
        c.fillStyle = "#393448";
        for (let x = 26; x < 1500; x += 58) c.fillRect(x, 344, 36, 104);
        c.fillStyle = PALETTE.butter;
        for (let i = 0; i < 8; i++) c.fillRect(545 + 58 * i, 208, 38, 7);
        tex.update(true);
        const gate = new GeoBuilder();
        for (let i = 0; i <= 20; i++) {
            const u = gate1 - (gate1 - gate0) * i / 20;
            const v = gate.vertex(...at(u, LOWER_BACK - 0.09, 0), C.paper, i / 20, 0);
            gate.vertex(...at(u, LOWER_BACK - 0.09, LOWER_TOP), C.paper, i / 20, 1);
            if (i) gate.quad(v - 2, v, v + 1, v - 1);
        }
        const mm = toonMaterial(scene, "gateMural", { rim: 0, emissive: hex("#38373c") });
        mm.diffuseTexture = tex;
        add(gate.build("marathonGate", scene, mm), false);
    }

    // ---------------------------------------------------------------- balcony rails
    {
        const g = new GeoBuilder();
        const o = UPPER_FRONT - 0.06;
        for (let i = 0; i < list.length - 1; i++) {
            const u0 = list[i];
            const u1 = list[i + 1];
            const rail = (top: number, low: number, col: Color3) => g.quad(
                g.vertex(...at(u0, o, top), col), g.vertex(...at(u1, o, top), col),
                g.vertex(...at(u1, o, low), col), g.vertex(...at(u0, o, low), col)
            );
            rail(UPPER_Y0 + 0.16, UPPER_Y0 - 0.17, C.paper);
            rail(UPPER_Y0 - 0.17, UPPER_Y0 - 0.37, C.bands[2]);
            rail(LOWER_TOP + 0.25, LOWER_TOP, C.bands[3]);
        }
        for (const v of voms) {
            // Warm banding on each tunnel mouth helps the eye find the exits.
            const back = STAND.front + VOM_ROWS[1] * STAND.lowerDepth - 0.16;
            const top = STAND.lowerY0 + VOM_ROWS[1] * STAND.lowerRise;
            g.tube(at(v.u0, back, top - 0.18), at(v.u1, back, top - 0.18), 0.18, C.bands[2]);
            for (const u of [v.u0, v.u1]) {
                const front = STAND.front + VOM_ROWS[0] * STAND.lowerDepth;
                g.tube(at(u, front, top - 2.12), at(u, back, top + 0.89), 0.14, C.bands[3]);
            }
        }
        const face = add(g.build("standTrim", scene, toonMaterial(scene, "railTrim", { rim: 0.02 })), false);
        face.metadata = { noAO: true, inkWeight: INK_WEIGHT.thin };
    }

    // ------------------------------------------------------------- the two wave canopies
    const flagPosts: { u: number; y: number }[] = [];
    const amber = hex("#ffc85e");
    const ice = hex("#71f9ff");
    const lamp = hex("#fff1ca");
    {
        const roof = new GeoBuilder();
        const structure = new GeoBuilder();
        const palms = new Palms();
        const blue = hex("#10355b");
        const sea = hex("#018b98");
        const timber = hex("#b55c3c");
        const copper = hex("#ff8940");
        const datum = BOWL_BACK + 2;
        const halfLength = rowPerimeter(datum) / 2;
        const halfRoof = 103;
        const face = (a: Point3, b: Point3, c: Point3, d: Point3, col: Color3, lower = col) =>
            roof.quad(roof.vertex(...a, col), roof.vertex(...b, col), roof.vertex(...c, lower), roof.vertex(...d, lower));

        for (let side = 0; side < 2; side++) {
            // One surface swept round the straight and both shoulders. The inner rim dips
            // between the two wings. The outer rim climbs clear of it to form three sails.
            const u = (s: number) => uAtRow(LS / 2 + side * halfLength + s, datum);
            const pos = (t: number, d: number, drop = 0): Point3 => {
                const arch = Math.cos(2.55 * Math.PI * t);
                const wing = 1 - Math.abs(t) ** 10;
                const flare = side === 0 ? 7 + Math.max(0, 3.5 * arch) : -1;
                const front = 25 + flare - 2.4 * arch + 9 * (1 - wing);
                const edge = 24.4 + wing * (2.7 + 2.7 * arch) + Math.abs(t) ** 4 * 4;
                const back = 24.4 + 15.8 * (0.53 + 0.47 * arch) * wing;
                const y = edge + (back - edge) * d - d * (1 - d) * 7;
                return at(u(t * halfRoof), front + (datum + 7 - front) * d, y - drop);
            };
            const n = 96;
            for (let k = 0; k < n; k++) {
                const t0 = k * 2 / n - 1;
                const t1 = (k + 1) * 2 / n - 1;
                const lip = (top: number, bottom: number, color: Color3, inset: number) =>
                    face(pos(t0, inset, top), pos(t1, inset, top), pos(t1, inset, bottom), pos(t0, inset, bottom), color);
                lip(0, 0.44, C.paper, 0);
                lip(0.44, 1.32, C.bands[0], 0);
                lip(1.32, 2.36, blue, 0);
                face(pos(t0, 0, 2.36), pos(t1, 0, 2.36), pos(t1, 0.09, 1.03), pos(t0, 0.09, 1.03), sea);
                lights.panel(pos(t0, -0.002, 0.44), pos(t1, -0.002, 0.44), pos(t1, -0.002, 0.88), pos(t0, -0.002, 0.88), amber);
                lights.wash(pos(t0, -0.006, 0.72), pos(t1, -0.006, 0.72), pos(t1, -0.006, 1.68), pos(t0, -0.006, 1.68), copper, 0.57);
                for (let j = 0; j < 3; j++) {
                    const a = t0 + (j + 0.07) * (t1 - t0) / 3;
                    const b = t0 + (j + 0.93) * (t1 - t0) / 3;
                    lights.panel(pos(a, -0.003, 1.56), pos(b, -0.003, 1.56), pos(b, -0.003, 2.1), pos(a, -0.003, 2.1), lamp);
                }
                const depth = 4;
                for (let r = 0; r < depth; r++) {
                    const f = r / depth;
                    const b = (r + 1) / depth;
                    const sheet = k % 8 === 0 ? C.paper : C.roofTop;
                    face(pos(t0, f), pos(t0, b), pos(t1, b), pos(t1, f), sheet);
                    const shade = r === 0 ? timber : k % 8 === 0 ? sea : C.roofUnder;
                    face(pos(t0, f, 0.52), pos(t1, f, 0.52), pos(t1, b, 0.52), pos(t0, b, 0.52), shade, r === 0 ? copper : shade);
                    if (k % 4 === 0) structure.tube(pos(t0, f, 0.61), pos(t0, b, 0.61), 0.24, blue, 0.24, 4);
                    if (k % 8 === 0) {
                        lights.panel(pos(t0, f, 0.93), pos(t0 + 0.003, f, 0.93), pos(t0 + 0.003, b, 0.93), pos(t0, b, 0.93), ice);
                    }
                }
                // Reflected amber under each eave, fading into the cool soffit.
                lights.wash(pos(t0, 0, 2.43), pos(t1, 0, 2.43), pos(t1, 0.36, 1.06), pos(t0, 0.36, 1.06), amber, 0.65);
                lights.panel(pos(t0, 0.52, 0.8), pos(t1, 0.52, 0.8), pos(t1, 0.55, 0.8), pos(t0, 0.55, 0.8), ice);
                if (k % 8 === 0) {
                    structure.tube(at(u(t0 * halfRoof), datum, 0), pos(t0, 0.8), 1.26, C.fin, 0.62);
                    structure.tube(at(u(t0 * halfRoof), datum, 18), pos(t0, 0.35), 0.62, C.fin, 0.36);
                }
            }

            // White, canted arches spring off the shell above each wing. The vertical
            // hangers and light strip follow the span, leaving the ends open to the sea.
            for (const [centre, reach, rise] of [[0, 0.41, 17], [-0.7, 0.29, 11], [0.7, 0.29, 11]]) {
                const bridge = (f: number, drop: number) => {
                    const t = centre + reach * f;
                    const bow = 1 - f * f;
                    return at(u(t * halfRoof), datum - (side ? 6 : 1.3) * bow, 24 + rise * bow + 3.8 * bow - drop);
                };
                for (let k = 0; k < 24; k++) {
                    const f0 = k / 12 - 1;
                    const f1 = (k + 1) / 12 - 1;
                    structure.tube(bridge(f0, 0), bridge(f1, 0), 0.88, C.fin, 0.88, 6);
                    lights.panel(bridge(f0, 0.78), bridge(f1, 0.78), bridge(f1, 1.26), bridge(f0, 1.26), ice);
                    if (k % 3 === 0) {
                        structure.tube(bridge(f0, 0), pos(centre + reach * f0, 0.025), 0.13, blue);
                        structure.tube(bridge(f0, 0), pos(centre + reach * f0, 0.95), 0.14, C.fin);
                    }
                }
            }

            // Panorama club. Light from the hospitality suites reaches the upper tier
            // through a continuous glazed ribbon, broken up by the palm terraces.
            const panes = 126;
            for (let k = 0; k < panes; k++) {
                const s = (k / panes - 0.5) * halfLength;
                const u0 = u(s), u1 = u(s + halfLength / panes);
                const sill = BACK_WALL_TOP;
                const wall = (o: number, top: number, y: number, col: Color3, lower = col) =>
                    face(at(u0, o, top), at(u1, o, top), at(u1, o, y), at(u0, o, y), col, lower);
                wall(BOWL_BACK - 0.15, sill, sill - 0.76, blue);
                const open = Math.abs(s) > halfRoof;
                if (!open && k % 12 < 10) {
                    const o = datum - 1.3;
                    const low = sill - 0.25;
                    const high = sill + 2.44;
                    const glow = k % 5 === 2 || k % 5 === 4;
                    const glass = glow ? hex("#ffb56e") : hex("#389ec1");
                    lights.panel(at(u0, o, high), at(u1, o, high), at(u1, o, low), at(u0, o, low), blue, glass);
                    wall(o - 0.6, high + 0.59, high, C.fin);
                    structure.tube(at(u0, o - 0.11, sill), at(u0, o - 0.11, high), 0.09, C.paper, 0.09, 4);
                }
                const ledge = BOWL_BACK - 0.18;
                lights.panel(at(u0, ledge, sill), at(u1, ledge, sill), at(u1, ledge, sill - 0.24), at(u0, ledge, sill - 0.24), ice);
                if (open && Math.abs(s) < halfLength / 2 - 16) {
                    if (k % 4 === 1) flagPosts.push({ u: u0, y: sill });
                    if (k % 3) {
                        const [x, y, z] = at(u0, datum + 6 + 3 * Math.sin(k * 7), UPPER_TOP - 1);
                        palms.plant(x, y, z, 15 + 4 * Math.sin(k * 21));
                    }
                } else if (k % 12 === 10 && !open) {
                    const [x, y, z] = at(u0, datum + 7, UPPER_TOP - 1);
                    palms.plant(x, y, z, 11.4 + 2 * Math.sin(k));
                }
            }
        }
        const shell = add(roof.build("roof", scene, toonMaterial(scene, "roof", { rim: 0.05, halftone: 0.27, backFaceCulling: false })));
        shell.metadata = { inkWeight: INK_WEIGHT.light, noAO: true };
        const supports = add(structure.build("crown", scene, toonMaterial(scene, "crown", { rim: 0.04 })));
        supports.metadata = { inkWeight: INK_WEIGHT.thin, clutter: true };
        add(palms.build(scene), false);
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
        for (const { u, y } of flagPosts) {
            const [x, , z] = at(u, BOWL_BACK + 2, y);
            poles.cylinder(x, y - 0.2, z, 0.11, 0.07, y + 6, C.steel, 6);
            const [tx, tz] = tangent(u);
            const idx = k++ % picks.length;
            const cu = (idx % cols) / cols;
            const cv = Math.floor(idx / cols) / rows;
            const W = 4.2;
            const H = 2.7;
            const nx = 8;
            const ny = 3;
            const start = g.vertexCount;
            for (let iy = 0; iy <= ny; iy++) {
                for (let ix = 0; ix <= nx; ix++) {
                    const fx = ix / nx;
                    const fy = iy / ny;
                    // flags fly along the tangent; local z of the wave is the radial direction
                    g.vertex(x + tx * fx * W, y + 5.8 - (1 - fy) * H, z + tz * fx * W, [1, 1, 1], cu + fx / cols, 1 - (cv + (1 - fy) / rows));
                    g.colors[g.colors.length - 1] = idx + fx * 0.9;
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

    // ---------------------------------------------------------------- harbour floodlights
    {
        const g = new GeoBuilder();
        const casing = hex("#143459");
        for (const deg of [35, -35, 215, 145]) {
            const a = deg * Math.PI / 180;
            const r = R + BOWL_BACK + 10;
            const px = Math.sign(Math.cos(a)) * LS * 0.5 + Math.cos(a) * r;
            const pz = Math.sin(a) * r;
            const len = Math.hypot(px, pz);
            const nx = -px / len, nz = -pz / len;
            // Rack axes are tangent to the bowl, then tilted down onto the running track.
            const height = 52;
            const h = Math.hypot(len, height);
            const axis = (x: number, y: number, d = 0): Point3 => {
                const z = (y * height + len * d) / h;
                return [x * nz + z * nx, (y * len - height * d) / h, -x * nx + nz * z];
            };
            const pos = (x: number, y: number, d = 0): Point3 => {
                const p = axis(x, y, d);
                return [px + p[0], height + p[1], pz + p[2]];
            };
            const foot: Point3 = [px - 7 * nx, 0, pz - 7 * nz];
            const joint: Point3 = [px - 4 * nx, height - 18, pz - 4 * nz];
            g.tube(foot, joint, 2.4, C.fin, 1.4, 7);
            for (const side of [-1, 1]) {
                g.tube(joint, pos(side * 6, -3, -0.75), 1.38, C.fin, 0.88, 6);
                g.tube(pos(side * 6, -3, -0.75), pos(side * 6, 3, -0.75), 0.91, casing);
                g.tube(pos(side * 6, -3, -0.75), pos(0, -9), 0.22, C.bands[0]);
            }
            // The outline echoes the oval track. The bulbs and the edge all share
            // the same tilted plane and draw call, including all four towers.
            const rim = (i: number, radius: number, d: number) => {
                const a = (i - 0.5) * Math.PI / 12;
                return pos(5.8 * Math.sign(Math.cos(a)) + Math.cos(a) * radius, Math.sin(a) * radius, d);
            };
            const hub = g.vertex(...pos(0, 0, 0.5), casing);
            for (let i = 0; i < 24; i++) {
                g.tri(hub, g.vertex(...rim(i, 5.3, 0.5), casing), g.vertex(...rim(i + 1, 5.3, 0.5), casing));
                lights.panel(rim(i, 5.35, 0.56), rim(i + 1, 5.35, 0.56), rim(i + 1, 4.92, 0.56), rim(i, 4.92, 0.56), amber);
            }
            for (let iy = -2; iy <= 2; iy++) {
                const reach = Math.abs(iy) === 2 ? 4 : 5;
                for (let ix = -reach; ix <= reach; ix++) {
                    lights.disc(pos(ix * 1.81, iy * 1.78, 0.62), axis(0.77, 0), axis(0, 0.77), iy ? lamp : ice, 0, 8);
                }
            }
            lights.disc(pos(0, 0, 0.8), axis(21, 0), axis(0, 14), lamp, 0.57);
            lights.disc(pos(0, 0, 0.9), axis(36, 0), axis(0, 2), ice, 0.29);
        }
        const p = add(g.build("pylons", scene, toonMaterial(scene, "pylons", { rim: 0.06, backFaceCulling: false })));
        p.metadata = { inkWeight: INK_WEIGHT.thin, noAO: true };
    }

    // ---------------------------------------------------------------- club fascia and aisle lighting
    {
        // A continuous band behind the hanging supporter banners. Its paired
        // swells and gold lozenges carry the roof profile down into the stands.
        const W = 1024, H = 128;
        const tex = new DynamicTexture("waveFrieze", { width: W, height: H }, scene, true);
        const c = tex.getContext() as unknown as CanvasRenderingContext2D;
        c.fillStyle = "#112755";
        c.fillRect(0, 0, W, H);
        for (const side of [-1, 1]) {
            c.save();
            if (side < 0) {
                c.translate(W, 0);
                c.scale(-1, 1);
            }
            for (const [k, swatch] of PALETTE.stripe.entries()) {
                c.fillStyle = swatch;
                const y = 20 + k * 16;
                c.beginPath();
                c.moveTo(0, y);
                c.lineTo(98, y);
                c.bezierCurveTo(240, y, 165, y + 40, 345, y + 40);
                c.lineTo(356, y + 57);
                c.bezierCurveTo(172, y + 57, 236, y + 17, 98, y + 17);
                c.lineTo(0, y + 17);
                c.fill();
            }
            for (let i = 0; i < 3; i++) {
                c.fillStyle = i === 1 ? PALETTE.butter : PALETTE.paper;
                const x = 360 + i * 34;
                c.beginPath();
                c.moveTo(x, 47);
                c.lineTo(x + 21, 47);
                c.lineTo(x + 60, 131);
                c.lineTo(x + 39, 131);
                c.fill();
            }
            c.restore();
        }
        tex.wrapU = 1;
        tex.update(true);
        const face = new GeoBuilder();
        const off = UPPER_FRONT - 0.11;
        const n = AISLES * 8;
        const per = rowPerimeter(off);
        for (let k = 0; k <= n; k++) {
            const u = uAtRow(per * k / n + LS / 2, off);
            const v = face.vertex(...at(u, off, LOWER_TOP + 0.15), C.paper, k / 8, 0);
            face.vertex(...at(u, off, UPPER_Y0 - 0.18), C.paper, k / 8, 1);
            if (v) face.quad(v - 2, v - 1, v + 1, v);
            if (!k) continue;
            const u0 = uAtRow(per * (k - 1) / n + LS / 2, off);
            const line = (y: number, tint: Color3) => {
                lights.panel(at(u0, off - 0.015, y), at(u, off - 0.015, y), at(u, off - 0.015, y + 0.15), at(u0, off - 0.015, y + 0.15), tint);
            };
            line(UPPER_Y0 - 0.13, lamp);
            line(LOWER_TOP + 0.14, ice);
            lights.wash(at(u0, off - 0.03, LOWER_TOP + 0.16), at(u, off - 0.03, LOWER_TOP + 0.16),
                at(u, off - 0.03, LOWER_TOP + 0.8), at(u0, off - 0.03, LOWER_TOP + 0.8), ice, 0.31);
        }
        const mat = toonMaterial(scene, "waveFrieze", { rim: 0, emissive: hex("#5b5970") });
        mat.diffuseTexture = tex;
        const panel = add(face.build("balconyFrieze", scene, mat), false);
        panel.metadata = { noInk: true };

        // Continuous light reveals on the jambs, with pools of amber by the landings.
        for (const v of voms) {
            const o = STAND.front + VOM_ROWS[1] * STAND.lowerDepth - 0.15;
            const top = STAND.lowerY0 + VOM_ROWS[1] * STAND.lowerRise - 0.32;
            const bottom = STAND.lowerY0 + VOM_ROWS[0] * STAND.lowerRise;
            const edge = (dx: number, y: number) => at(uAtRow(sAtRow(v.uc, o) + dx, o), o - 0.11, y);
            for (const side of [-1, 1]) {
                const x = side * 1.28;
                lights.panel(edge(x, top), edge(x + side * 0.16, top), edge(x + side * 0.16, bottom), edge(x, bottom), ice);
            }
            lights.panel(edge(-1.44, top), edge(1.44, top), edge(1.44, top + 0.21), edge(-1.44, top + 0.21), lamp);
            lights.wash(edge(-1.28, top), edge(1.28, top), edge(1.28, bottom), edge(-1.28, bottom), amber, 0.4);
        }
        for (const edge of [gate0, gate1]) {
            const o = STAND.front + 0.05;
            const rail = (d: number, h: number) => at(edge, d, stepHeight(d) + h);
            lights.panel(rail(o, 1.02), rail(LOWER_BACK, 1.02), rail(LOWER_BACK, 1.18), rail(o, 1.18), amber);
        }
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
        const o = UPPER_FRONT - 0.24;
        const top = UPPER_Y0 + 0.22;
        const spots = Array.from({ length: AISLES }, (_, k) => aisleU(k) + AISLE_STEP * 0.5);
        spots.forEach((u0, i) => {
            const m = i % msgs.length;
            const cu = (m % 2) / 2;
            const cv = Math.floor(m / 2) / 6;
            const W = 8.8 + (i % 3) * 0.62;
            const H = 1.94;
            const n = 6;
            const start = g.vertexCount;
            for (let k = 0; k <= n; k++) {
                // banners hang along the row; texture runs against u so it reads from the field
                const u = uAtRow(sAtRow(u0, o) + W / 2 - (W * k) / n, o);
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
        const bm = toonMaterial(scene, "fanBannerMat", { backFaceCulling: false, rim: 0, halftone: 0.35, emissive: hex("#464353") });
        bm.diffuseTexture = tex;
        const mesh = g.build("fanBanners", scene, bm);
        mesh.metadata = { noInk: true };
        add(mesh, false);
    }

    // ---------------------------------------------------------------- seats (thin instances)
    const seats: Seat[] = [];
    {
        const seat = new GeoBuilder();
        // The moulded seat is a folded strip. Six triangles per bucket versus
        // 36 for solid boxes, a significant saving across all 29 rows.
        for (const [y, z, w, k] of [
            [0, 0.09, 0.11, 0.48],
            [SEAT_TOP, 0.23, 0.23, 1], [SEAT_TOP, -0.15, 0.23, 0.78],
            [SEAT_TOP + 0.42, -0.23, 0.2, 1],
        ]) {
            const i = seat.vertex(-w, y, z, [k, k, k]);
            seat.vertex(w, y, z, [k, k, k]);
            if (i) seat.quad(i - 2, i - 1, i + 1, i);
        }
        const seatMesh = seat.build("seats", scene, toonMaterial(scene, "seatMat", { rim: 0.04, halftone: 0.4, backFaceCulling: false }));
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
            const aisleOffsets = Array.from({ length: AISLES }, (_, k) => sAtRow(aisleU(k), o));
            for (let i = 0; i < count; i++) {
                const s = (i + 0.5) * (per / count);
                const u = uAtRow(s, o);
                if (lower && inGate(u)) continue;
                if (lower && rr >= VOM_ROWS[0] && rr < VOM_ROWS[1] && voms.some((v) => u > v.u0 - 0.15 && u < v.u1 + 0.15)) continue;
                // aisles (measured along the row, so they stay one stair wide on the bends)
                let nearAisle = false;
                for (let k = 0; k < AISLES && !nearAisle; k++) {
                    const ds = Math.abs(aisleOffsets[k] - s);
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
        update(dt: number) {
            t += dt;
            FlagWavePlugin.time = t;
        },
    };
}
