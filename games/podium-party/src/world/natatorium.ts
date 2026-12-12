import { Color3, DynamicTexture, Mesh, StandardMaterial, TransformNode, type Scene } from "../engine/babylon";
import { PALETTE, INK_WEIGHT } from "../engine/look";
import { ClothWave } from "../engine/wave";
import type { VenueLights } from "./venueLights";
import { Palms } from "./palms";
import { toonMaterial } from "../engine/toon";
import { NATIONS, drawFlag } from "../game/nations";
import type { Seat } from "./crowd";
import { GeoBuilder, hex, mixColor, type Point3 } from "./geo";
import { FONT_DISPLAY, gamesSun, aquaticsMural, stripe as paintStripe } from "./paint";

/**
 * The aquatics hall: a 1970s natatorium. A vaulted timber roof spans the pool with glazed
 * skylight slots along every ridge; the long walls are clerestory glass between deep concrete
 * fins, so the afternoon sun pours in as long printed stripes across the deck, the bleachers and
 * the water (all baked into the sun shade). Strings of nation flags cross the hall, dish lamps
 * hang in the valleys, a sunrise supergraphic fills the wall behind the diving tower and swimming
 * pace clocks tick on the end walls.
 */
export const HALL = {
    x: 44,
    z: 33,
    baseTop: 9.5,
    ringBottom: 21.6,
    valleyY: 23.2,
    ridgeY: 26.4,
    period: 8.8,
    slot: 0.6,
};

/** Afternoon sun for the hall: low, through the +z glazing, so the light reaches the water. */
export const HALL_SUN = { azimuth: 24, elevation: 34 };

export interface NatatoriumBuild {
    meshes: Mesh[];
    nodes: TransformNode[];
    shadeCasters: Mesh[];
    seats: Seat[];
    update(dt: number): void;
}

const C = {
    concrete: hex("#efe4cb"),
    concreteDark: hex("#d9cbad"),
    soffit: hex("#f3eadb"),
    ink: hex(PALETTE.ink),
    steel: hex("#4b4560"),
    mullion: hex("#e4e2da"),
    tile: hex("#e8dcc2"),
    paper: hex(PALETTE.paper),
    teal: hex(PALETTE.teal),
};

export function buildNatatorium(scene: Scene, lights: VenueLights): NatatoriumBuild {
    const meshes: Mesh[] = [];
    const nodes: TransformNode[] = [];
    const casters: Mesh[] = [];
    const seats: Seat[] = [];
    const { x: HX, z: HZ, baseTop, ringBottom, valleyY, ridgeY, period, slot } = HALL;
    const stripe = PALETTE.stripe.map(hex);
    const mint = hex("#76fffe"), gold = hex("#ffb859"), pearl = hex("#fff6ce");
    const sea = hex("#146382"), navy = hex("#143665"), wood = hex("#c2724c");

    // ---------------------------------------------------------------- bleachers
    {
        const g = new GeoBuilder();
        const seatG = new GeoBuilder();
        const rows = 14;
        const aisles = [-24, -12, 0, 12, 24];
        let rs = 7;
        const rnd = () => {
            rs = (rs * 16807) % 2147483647;
            return rs / 2147483647;
        };
        for (const side of [1, -1]) {
            const z0 = side * 18;
            // front parapet and a glazed cap
            g.box(0, 0.65, side * 17.45, 66.4, 1.3, 0.3, C.concrete);
            g.box(0, 1.32, side * 17.45, 66.6, 0.07, 0.5, C.teal);
            for (let r = 0; r < rows; r++) {
                const z = z0 + side * r * 0.85;
                const y = 0.3 + r * 0.55;
                const band = Math.min(4, Math.floor(r / 3));
                // tread and riser: the riser a shade darker so every row reads as a line
                g.box(0, y - 0.04, z + side * 0.42, 66, 0.08, 0.85, mixColor(C.concrete, C.concreteDark, r % 2 ? 0.4 : 0));
                g.box(0, (y - 0.08) / 2, z + side * 0.02, 66, y - 0.08, 0.06, C.concreteDark);
                for (let x = -32.6; x <= 32.6; x += 0.68) {
                    if (aisles.some((a) => Math.abs(x - a) < 0.75)) continue;
                    const sz = z + side * 0.46;
                    // bucket seats in the band colour
                    const base = seatG.vertexCount;
                    for (const [h, distance, width] of [[0, 0, 0.14], [0.21, -0.22, 0.24], [0.21, 0.21, 0.24], [0.66, 0.25, 0.21]]) {
                        const k = seatG.vertex(x - width, y + h, sz + side * distance, stripe[band]);
                        seatG.vertex(x + width, y + h, sz + side * distance, stripe[band]);
                        if (k > base) seatG.quad(k - 2, k - 1, k + 1, k);
                    }
                    if (rnd() > 0.8) continue;
                    seats.push({ x, y: y + 0.02, z: sz, yaw: side > 0 ? Math.PI : 0, band });
                }
            }
            // aisle stairs
            for (const a of aisles) {
                for (let r = 0; r < rows; r++) {
                    const z = z0 + side * r * 0.85;
                    const y = 0.3 + r * 0.55;
                    g.box(a, y + 0.24, z + side * 0.2, 1.3, 0.04, 0.4, C.concreteDark);
                    g.box(a + 0.68, y + 0.55, z + side * 0.42, 0.05, 1.0, 0.05, C.steel);
                }
            }
            // concourse behind the top row, with a rail
            const topY = 0.3 + (rows - 1) * 0.55;
            const zc = z0 + side * (rows * 0.85 + 0.9);
            g.box(0, topY / 2, zc, 66, topY, 1.8, C.concrete);
            g.box(0, topY + 1.0, z0 + side * (rows * 0.85) - side * 0.02, 66, 0.06, 0.06, C.steel);
            for (let x = -33; x <= 33; x += 2.2) g.box(x, topY + 0.5, z0 + side * (rows * 0.85), 0.05, 1.0, 0.05, C.steel);
            // stand ends
            for (const ex of [-33.2, 33.2]) g.box(ex, topY / 2, z0 + side * (rows * 0.85) / 2, 0.4, topY, rows * 0.85 + 1, C.concrete);
        }
        const m = g.build("bleachers", scene, toonMaterial(scene, "hall", { rim: 0.04 }), { flat: true });
        m.metadata = { noAO: true, inkWeight: 0.01, clutter: true };
        meshes.push(m);
        casters.push(m);
        const sm = seatG.build("hallSeats", scene, toonMaterial(scene, "hallSeat", { rim: 0.02, backFaceCulling: false }));
        sm.metadata = { noInk: true };
        meshes.push(sm);
    }

    // ---------------------------------------------------------------- floor, walls, glazing
    {
        const g = new GeoBuilder();
        const mull = new GeoBuilder();
        const fl = C.tile;
        g.box(0, -0.1, 25.5, 2 * HX, 0.2, 15, fl);
        g.box(0, -0.1, -25.5, 2 * HX, 0.2, 15, fl);
        g.box(37, -0.1, 0, 14, 0.2, 36, fl);
        g.box(-37, -0.1, 0, 14, 0.2, 36, fl);
        // end walls up to the valley line
        g.box(-HX - 0.5, valleyY / 2, 0, 1, valleyY, 2 * HZ + 1, C.concrete);
        g.box(HX + 0.5, valleyY / 2, 0, 1, valleyY, 2 * HZ + 1, C.concrete);
        for (const side of [1, -1]) {
            const z = side * (HZ + 0.4);
            // solid base wall behind the bleachers, a stripe ledge on top
            g.box(0, baseTop / 2, z, 2 * HX, baseTop, 0.8, C.concrete);
            g.box(0, baseTop + 0.15, z - side * 0.3, 2 * HX, 0.3, 1.4, C.concreteDark);
            g.box(0, baseTop - 0.18, z - side * 0.55, 2 * HX, 0.35, 0.38, C.teal);
            g.box(0, baseTop - 0.46, z - side * 0.55, 2 * HX, 0.21, 0.38, stripe[4]);
            // ring beam carrying the roof
            g.box(0, (ringBottom + valleyY) / 2, z, 2 * HX + 1, valleyY - ringBottom, 1.1, C.concrete);
            g.box(0, ringBottom + 0.18, z - side * 0.56, 2 * HX, 0.36, 0.1, C.teal);
            g.box(0, ringBottom + 0.57, z - side * 0.56, 2 * HX, 0.22, 0.1, stripe[2]);
            // Horseshoe windows over the terrace. A recessed row of timber blinds
            // frames the garden without laying a grid across the flight of a diver.
            const innerZ = side * (HZ - 0.28);
            const face = side * (HZ - 0.86);
            const bays = Math.round(2 * HX / period);
            for (let k = 0; k <= bays; k++) {
                const x = -HX + k * period;
                g.box(x, valleyY * 0.5, innerZ, 0.89, valleyY, 1.42, C.concrete);
                g.box(x, 13.4, face - side * 0.22, 0.6, 7.6, 0.18, sea);
                g.box(x, 16.87, face - side * 0.34, 1.23, 0.42, 0.44, wood);
                g.box(x, 17.12, face - side * 0.35, 1.46, 0.14, 0.54, C.concrete);
                const line = (dx: number, y: number): Point3 => [x + dx, y, face - side * 0.34];
                lights.panel(line(-0.083, 9.61), line(0.083, 9.61), line(0.083, 16.8), line(-0.083, 16.8), mint);
                if (k === bays) continue;
                const center = x + period * 0.5;
                const arc = (i: number, r: number, d: number): Point3 => {
                    const a = Math.PI * i / 16;
                    return [center - Math.cos(a) * r, 17.2 + Math.sin(a) * r, face - side * d];
                };
                for (let i = 0; i < 16; i++) {
                    const a = arc(i, 4.4, 0);
                    const b = arc(i + 1, 4.4, 0);
                    const lintel = k % 2 ? navy : sea;
                    const start = g.indices.length;
                    g.quad(g.vertex(...a, lintel), g.vertex(...b, lintel), g.vertex(b[0], 21.9, b[2], sea), g.vertex(a[0], 21.9, a[2], sea));
                    g.orient(() => [0, 0, -side], start);
                    g.tube(arc(i, 4.07, 0), arc(i + 1, 4.07, 0), 0.42, C.concrete, 0.42, 5);
                    lights.panel(arc(i, 3.8, 0.44), arc(i + 1, 3.8, 0.44), arc(i + 1, 3.94, 0.44), arc(i, 3.94, 0.44), gold);
                    lights.wash(arc(i, 3.94, 0.45), arc(i + 1, 3.94, 0.45), arc(i + 1, 4.5, 0.45), arc(i, 4.5, 0.45), gold, 0.44);
                    if (i % 4 === 2) mull.tube([center, 17.2, innerZ], arc(i, 3.78, 0), 0.043, C.mullion, 0.043, 4);
                }
            }
            mull.box(0, 17.2, innerZ, 2 * HX, 0.12, 0.23, C.mullion);
            g.box(0, 9.58, face, HX * 2, 0.27, 1.72, sea);
            g.box(0, 9.27, face, HX * 2, 0.36, 1.5, navy);
            const rail = (x: number, y: number): Point3 => [x, y, face - side * 0.95];
            lights.panel(rail(-HX, 9.42), rail(HX, 9.42), rail(HX, 9.58), rail(-HX, 9.58), mint);
            lights.wash(rail(-HX, 9.42), rail(HX, 9.42), rail(HX, 8.61), rail(-HX, 8.61), mint, 0.41);
            for (const edge of [-1, 1]) {
                const x = edge * (HX - 5.2);
                g.box(x, 3.8, side * 31.84, 6.5, 7.6, 1.2, navy);
                g.box(x, 3.8, side * 31.1, 5.6, 6.9, 0.28, C.ink);
                g.box(x, 7.75, side * 31.58, 7.5, 0.36, 2.5, C.paper);
                g.box(x, 3.0, side * 30.9, 0.12, 6, 0.13, sea);
            }
        }
        const m = g.build("hallShell", scene, toonMaterial(scene, "hall", { rim: 0.04 }), { flat: true });
        meshes.push(m);
        casters.push(m);
        const mm = mull.build("hallMullions", scene, toonMaterial(scene, "hallMullion", { rim: 0.04 }), { flat: true });
        mm.metadata = { inkWeight: INK_WEIGHT.hairline, clutter: true };
        meshes.push(mm);
        casters.push(mm);
        // the glass itself: a faint tint, not a caster (the sun comes through it)
        const glass = new GeoBuilder();
        const grove = new Palms();
        for (const side of [1, -1]) {
            for (let i = 0; i < 18; i++) {
                const x = -HX + i * 5.4 + Math.sin(i * 8) * 2;
                const h = 13 + 3.7 * Math.cos(i * 2.34);
                grove.plant(x, 0, side * (HZ + 5 + (i % 3) * 4), h);
            }
            const z = side * (HZ + 0.36);
            const a = glass.vertex(-HX, baseTop, z);
            const b = glass.vertex(HX, baseTop, z);
            const c = glass.vertex(HX, ringBottom, z, hex("#63dce8"));
            const d = glass.vertex(-HX, ringBottom, z, hex("#63dce8"));
            glass.quad(a, b, c, d);
        }
        meshes.push(grove.build(scene));
        const gm = glass.build("hallGlass", scene, toonMaterial(scene, "hallGlass", { color: hex("#e0fff7"), alpha: 0.28, backFaceCulling: false, unlit: true }));
        gm.metadata = { noInk: true };
        gm.alphaIndex = 5;
        meshes.push(gm);
    }

    // ---------------------------------------------------------------- lamella roof
    {
        const roof = new GeoBuilder();
        const ribs = new GeoBuilder();
        const n = Math.round((2 * HX) / period);
        const spans = 18;
        // Paired glulam arches sweep from the sill over the full width of the tank.
        // Between each pair the ceiling turns up to admit a band of sky.
        const section = (x: number, i: number, drop = 0): Point3 => {
            const t = 2 * i / spans - 1;
            const rise = 5.8 * (1 - t * t);
            return [x, valleyY + rise - drop, t * HZ];
        };
        for (let k = 0; k <= n; k++) {
            const x = -HX + k * period;
            const rail = (i: number, dx: number, drop: number) => section(x + dx, i, drop);
            const depth = (i: number) => 1.25 + 1.8 * (2 * i / spans - 1) ** 4;
            for (let j = 0; j < spans; j++) {
                for (const edge of [-1, 1]) {
                    const post = (i: number, y: number, color: Color3) => ribs.vertex(...rail(i, edge * 0.46, y), color);
                    ribs.quad(post(j, -0.06, wood), post(j + 1, -0.06, wood), post(j + 1, depth(j + 1), gold), post(j, depth(j), gold));
                }
                const underside = (i: number, dx: number) => ribs.vertex(...rail(i, dx, depth(i)), navy);
                ribs.quad(underside(j, -0.47), underside(j + 1, -0.47), underside(j + 1, 0.47), underside(j, 0.47));
                const trim = (i: number, dx: number) => rail(i, dx, depth(i) + 0.028);
                lights.panel(trim(j, -0.18), trim(j + 1, -0.18), trim(j + 1, 0.18), trim(j, 0.18), mint);
                if (k === n) continue;
                for (const edge of [-1, 1]) {
                    const at = (i: number, f: number, h = 0) => {
                        const dx = period / 2 + (period * (1 - f) / 2 + f * slot) * edge;
                        return rail(i, dx, -f * (ridgeY - valleyY) + h);
                    };
                    const tint = edge > 0 ? hex("#91acb4") : C.soffit;
                    roof.quad(roof.vertex(...at(j, 0), tint), roof.vertex(...at(j + 1, 0), tint),
                        roof.vertex(...at(j + 1, 1), C.soffit), roof.vertex(...at(j, 1), C.soffit));
                    ribs.tube(at(j, 1), at(j + 1, 1), 0.13, sea, 0.13, 4);
                    if (j % 3 === 0) ribs.tube(at(j, 0), at(j, 1), 0.095, wood, 0.095, 4);
                }
                // The arched envelope over the two end murals.
                if (k === 0) {
                    for (const side of [-1, 1]) {
                        const end = (i: number, low: boolean) => {
                            const p = section(side * HX, i);
                            return roof.vertex(p[0], low ? valleyY - 0.1 : p[1], p[2], low ? sea : navy);
                        };
                        roof.quad(end(j, true), end(j + 1, true), end(j + 1, false), end(j, false));
                    }
                }
            }
        }
        roof.orient(() => [0, -1, 0]);
        const pm = roof.build("hallRoof", scene, toonMaterial(scene, "hallRoof", { rim: 0.02, backFaceCulling: false }));
        meshes.push(pm);
        casters.push(pm);
        const m = ribs.build("hallArches", scene, toonMaterial(scene, "glulam", { rim: 0.025, backFaceCulling: false }));
        m.metadata = { noAO: true, inkWeight: INK_WEIGHT.thin };
        meshes.push(m);
        casters.push(m);
    }

    // ---------------------------------------------------------------- opal pendant lamps
    {
        const shell = new GeoBuilder();
        const n = Math.round(2 * HX / period);
        for (let k = 1; k < n; k++) {
            const x = -HX + k * period;
            for (const z of [-15, -5, 5, 15]) {
                const y = 18.6;
                const high = valleyY + 5.8 * (1 - (z / HZ) ** 2) - 0.62;
                const top = (y + high) / 2;
                shell.box(x, top, z, 0.06, high - y, 0.06, navy);
                shell.cylinder(x, y - 0.2, z, 1.04, 0.17, y + 0.54, sea, 12);
                shell.cylinder(x, y - 0.35, z, 1.12, 1.05, y - 0.2, wood, 12);
                shell.cylinder(x, y + 0.31, z, 0.42, 0.22, y + 0.71, navy, 8);
                for (let j = 0; j < 12; j++) {
                    const p = (i: number, d: number, r: number): Point3 => [x + r * Math.cos(i * Math.PI / 6), y - d, z + r * Math.sin(i * Math.PI / 6)];
                    lights.panel(p(j, 0.34, 1), p(j + 1, 0.34, 1), p(j + 1, 0.69, 0.64), p(j, 0.69, 0.64), gold, pearl);
                }
                lights.disc([x, y - 0.69, z], [0.64, 0, 0], [0, 0, 0.64], pearl);
                lights.disc([x, y - 0.71, z], [3.1, 0, 0], [0, 0, 3.1], gold, 0.65);
                lights.disc([x, y - 0.72, z], [2.4, 0, 0], [0, 2.4, 0], gold, 0.42);
            }
        }
        const sm = shell.build("hallLampShells", scene, toonMaterial(scene, "hallLampShell", { rim: 0.12, backFaceCulling: false }));
        sm.metadata = { inkWeight: INK_WEIGHT.hairline, noAO: true };
        meshes.push(sm);
    }

    // ---------------------------------------------------------------- strings of flags across the hall
    {
        const cols = 8;
        const rowsT = 4;
        const fw = 96;
        const fh = 64;
        const tex = new DynamicTexture("hallFlags", { width: cols * fw, height: rowsT * fh }, scene, true);
        const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
        const picks = NATIONS.slice(0, cols * rowsT);
        picks.forEach((nn, i) => drawFlag(ctx, nn, (i % cols) * fw, Math.floor(i / cols) * fh, fw, fh));
        tex.update(true);
        const g = new GeoBuilder();
        const cable = new GeoBuilder();
        let idx = 0;
        for (const z of [-8.5, 8.5]) {
            const y = 19.4;
            cable.box(0, y + 0.02, z, 2 * HX - 2, 0.04, 0.04, C.ink);
            for (let x = -HX + 3; x <= HX - 3; x += 3.1) {
                const i = idx++ % picks.length;
                const cu = (i % cols) / cols;
                const cv = Math.floor(i / cols) / rowsT;
                const W = 2.1;
                const H = 1.4;
                const sag = 0.08 * Math.sin(x * 0.7);
                // four strips down the flag; colour alpha = distance from the lanyard (0..1)
                const N = 4;
                let prev: [number, number] | null = null;
                for (let r = 0; r <= N; r++) {
                    const k = r / N;
                    const yy = y - (H - sag) * k;
                    const vv = 1 - (cv + k / rowsT);
                    const l = g.vertex(x - W / 2, yy, z, [1, 1, 1], cu, vv);
                    const rr = g.vertex(x + W / 2, yy, z, [1, 1, 1], cu + 1 / cols, vv);
                    g.colors[l * 4 + 3] = k;
                    g.colors[rr * 4 + 3] = k;
                    if (prev) g.quad(l, rr, prev[1], prev[0]);
                    prev = [l, rr];
                }
            }
        }
        const fm = toonMaterial(scene, "hallFlagMat", { backFaceCulling: false, rim: 0, halftone: 0.3 });
        fm.diffuseTexture = tex;
        new ClothWave(fm, 0.22, 0, false, true);
        const flagsMesh = g.build("hallFlags", scene, fm);
        flagsMesh.hasVertexAlpha = false;
        flagsMesh.metadata = { inkWeight: INK_WEIGHT.light };
        meshes.push(flagsMesh);
        meshes.push(cable.build("hallFlagCables", scene, toonMaterial(scene, "steel", { color: new Color3(1, 1, 1) })));
    }

    // ---------------------------------------------------------------- ceramic sunrise murals
    {
        const W = 1536;
        const H = 576;
        const tex = new DynamicTexture("hallMural", { width: W, height: H }, scene, true);
        const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
        aquaticsMural(ctx, W, H);
        tex.update(true);
        const g = new GeoBuilder();
        for (const side of [-1, 1]) {
            const x = side * (HX - 0.04);
            const span = side * (HZ - 1);
            const edge = (y: number, z: number): Point3 => [x - side * 0.1, y, z];
            for (const y of [0.51, 22.2]) {
                const dy = y > 1 ? -1 : 1;
                lights.panel(edge(y, -span), edge(y, span), edge(y + dy * 0.12, span), edge(y + dy * 0.12, -span), mint);
                lights.wash(edge(y, -span), edge(y, span), edge(y + dy * 2.9, span), edge(y + dy * 2.9, -span), mint, 0.4);
            }
            g.quad(
                g.vertex(x, 0.5, -span, C.paper, 0, 0), g.vertex(x, 0.5, span, C.paper, 1, 0),
                g.vertex(x, 22.3, span, C.paper, 1, 1), g.vertex(x, 22.3, -span, C.paper, 0, 1)
            );
        }
        const mm = toonMaterial(scene, "hallMuralMat", { rim: 0, halftone: 0.19, emissive: hex("#3a3b3c") });
        mm.diffuseTexture = tex;
        const mural = g.build("hallMural", scene, mm);
        mural.metadata = { noInk: true };
        meshes.push(mural);

        // The same blue-and-cream tile band on the side of the racing deck.
        const apron = new GeoBuilder();
        const panel = new DynamicTexture("aquatics", { width: 1024, height: 96 }, scene, true);
        const c = panel.getContext() as unknown as CanvasRenderingContext2D;
        c.fillStyle = "#174067";
        c.fillRect(0, 0, 1024, 96);
        gamesSun(c, 18, 2, 90);
        c.fillStyle = PALETTE.paper;
        c.font = `italic 900 69px ${FONT_DISPLAY}`;
        c.textBaseline = "middle";
        c.fillText("AQUATICS", 125, 45);
        paintStripe(c, 430, 31, 520, 35, 32);
        panel.wrapU = 1;
        panel.update(true);
        for (const side of [-1, 1]) {
            const z = side * 17.26;
            const w = side * 33.2;
            apron.quad(
                apron.vertex(w, 0.32, z, C.paper, 0, 0), apron.vertex(-w, 0.32, z, C.paper, 6, 0),
                apron.vertex(-w, 1.25, z, C.paper, 6, 1), apron.vertex(w, 1.25, z, C.paper, 0, 1)
            );
        }
        const panelMat = toonMaterial(scene, "apronTiles", { rim: 0, halftone: 0.22, emissive: hex("#525152") });
        panelMat.diffuseTexture = panel;
        meshes.push(apron.build("apronTiles", scene, panelMat));
    }

    // ---------------------------------------------------------------- pace clocks on the end walls
    const hands: TransformNode[] = [];
    {
        const face = new DynamicTexture("paceClock", { width: 256, height: 256 }, scene, true);
        const ctx = face.getContext() as unknown as CanvasRenderingContext2D;
        ctx.fillStyle = PALETTE.paper;
        ctx.fillRect(0, 0, 256, 256);
        ctx.fillStyle = PALETTE.ink;
        ctx.beginPath();
        ctx.arc(128, 128, 124, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = PALETTE.paper;
        ctx.beginPath();
        ctx.arc(128, 128, 112, 0, Math.PI * 2);
        ctx.fill();
        for (let i = 0; i < 60; i++) {
            const a = (i / 60) * Math.PI * 2;
            const big = i % 5 === 0;
            ctx.fillStyle = big ? PALETTE.vermilion : PALETTE.ink;
            ctx.save();
            ctx.translate(128, 128);
            ctx.rotate(a);
            ctx.fillRect(-(big ? 4 : 1.5), -108, big ? 8 : 3, big ? 18 : 9);
            ctx.restore();
        }
        ctx.font = `italic 900 26px ${FONT_DISPLAY}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = PALETTE.ink;
        for (let i = 0; i < 12; i++) {
            const a = (i / 12) * Math.PI * 2;
            ctx.fillText(String(i === 0 ? 60 : i * 5), 128 + Math.sin(a) * 74, 128 - Math.cos(a) * 74);
        }
        face.update(true);
        const fm = new StandardMaterial("paceClockFace", scene);
        fm.diffuseTexture = face;
        fm.emissiveColor = new Color3(0.55, 0.55, 0.55);
        fm.specularColor = new Color3(0, 0, 0);
        for (const [x, z, dir] of [
            [-HX + 0.06, 20, 1],
            [HX - 0.06, -20, -1],
        ]) {
            const g = new GeoBuilder();
            const R = 1.6;
            const s = g.vertexCount;
            const seg = 28;
            g.vertex(0, 0, 0, [1, 1, 1], 0.5, 0.5);
            for (let i = 0; i <= seg; i++) {
                const a = (i / seg) * Math.PI * 2;
                // the face reads clockwise from inside the hall
                g.vertex(0, Math.cos(a) * R, -Math.sin(a) * R * dir, [1, 1, 1], 0.5 + Math.sin(a) * 0.5 * 0.98, 0.5 + Math.cos(a) * 0.5 * 0.98);
            }
            for (let i = 0; i < seg; i++) g.tri(s, s + 1 + i, s + 2 + i);
            g.orient(() => [dir, 0, 0]);
            const fmsh = g.build("paceClock", scene, fm);
            fmsh.position.set(x + dir * 0.13, 14.6, z);
            fmsh.metadata = { noInk: true };
            meshes.push(fmsh);
            const rim = new GeoBuilder();
            rim.cylinder(0, -0.1, 0, R + 0.12, R + 0.12, 0.1, C.ink, 28);
            const rm = rim.build("paceClockRim", scene, toonMaterial(scene, "paceRim", {}));
            rm.rotation.z = Math.PI / 2;
            rm.position.set(x - dir * 0.04, 14.6, z);
            meshes.push(rm);
            // the sweep hand (red, the swimmer's friend) and a black minute hand
            const hand = new TransformNode("paceHand", scene);
            hand.position.set(x + dir * 0.19, 14.6, z);
            const hg = new GeoBuilder();
            hg.box(0, 0.62, 0, 0.03, 1.5, 0.09, hex(PALETTE.vermilion));
            hg.box(0, -0.2, 0, 0.03, 0.4, 0.07, hex(PALETTE.vermilion));
            const hm = hg.build("paceSweep", scene, toonMaterial(scene, "paceHand", { rim: 0 }));
            hm.parent = hand;
            hm.metadata = { noInk: true };

            hand.metadata = { dir };
            hands.push(hand);
            nodes.push(hand);
        }
    }

    let t = Math.random() * 60;
    return {
        meshes,
        nodes,
        shadeCasters: casters,
        seats,
        update(dt: number) {
            t += dt;
            for (const h of hands) h.rotation.x = (-(t % 60) / 60) * Math.PI * 2 * (h.metadata as { dir: number }).dir;
        },
    };
}
