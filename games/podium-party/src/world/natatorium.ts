import { Color3, DynamicTexture, Mesh, StandardMaterial, TransformNode, type Scene } from "../engine/babylon";
import { PALETTE, INK_WEIGHT } from "../engine/look";
import { ClothWave } from "../engine/wave";
import { Palms } from "./palms";
import { toonMaterial } from "../engine/toon";
import { NATIONS, drawFlag } from "../game/nations";
import type { Seat } from "./crowd";
import { GeoBuilder, hex, mixColor } from "./geo";
import { FONT_DISPLAY, gamesSun, paperFill, stripe as paintStripe } from "./paint";

/**
 * The aquatics hall: a 1970s natatorium. A folded-plate concrete roof spans the pool with glazed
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

export function buildNatatorium(scene: Scene): NatatoriumBuild {
    const meshes: Mesh[] = [];
    const nodes: TransformNode[] = [];
    const casters: Mesh[] = [];
    const seats: Seat[] = [];
    const { x: HX, z: HZ, baseTop, ringBottom, valleyY, ridgeY, period, slot } = HALL;
    const stripe = PALETTE.stripe.map(hex);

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
                    seatG.box(x, y + 0.2, sz, 0.48, 0.06, 0.42, stripe[band]);
                    seatG.box(x, y + 0.42, sz + side * 0.22, 0.48, 0.42, 0.06, mixColor(stripe[band], C.ink, 0.12));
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
        const sm = seatG.build("hallSeats", scene, toonMaterial(scene, "hallSeat", { rim: 0.02 }), { flat: true });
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
            // mullions and transoms: their own mesh, inked as a hairline (busy behind a diver)
            // pale frames close to the sky's value, so a diver in the tuck is never read against a grid
            for (let x = -HX + 4.4; x < HX; x += period) mull.box(x, (baseTop + ringBottom) / 2, z, 0.16, ringBottom - baseTop, 0.24, C.mullion);
            mull.box(0, 18.9, z, 2 * HX, 0.14, 0.24, C.mullion);
            // deep concrete fins outside the glass, on the valley lines
            for (let k = 0; k <= Math.round((2 * HX) / period); k++) {
                const x = -HX + k * period;
                g.box(x, valleyY / 2, z + side * 0.9, 0.7, valleyY, 1.6, C.concrete);
            }
            // gable infills between the zigzag roof and the ring beam
            for (let k = 0; k < Math.round((2 * HX) / period); k++) {
                const xv0 = -HX + k * period;
                const xr = xv0 + period / 2;
                const xv1 = xv0 + period;
                const a = g.vertex(xv0, valleyY, z);
                const b = g.vertex(xr - slot, ridgeY - (slot / (period / 2)) * (ridgeY - valleyY), z);
                const c = g.vertex(xr - slot, valleyY, z);
                const d = g.vertex(xr + slot, ridgeY - (slot / (period / 2)) * (ridgeY - valleyY), z);
                const e = g.vertex(xv1, valleyY, z);
                const f = g.vertex(xr + slot, valleyY, z);
                g.tri(a, b, c);
                g.tri(a, c, b);
                g.tri(f, d, e);
                g.tri(f, e, d);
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

    // ---------------------------------------------------------------- folded-plate roof
    {
        const g = new GeoBuilder();
        const plates = new GeoBuilder();
        const n = Math.round((2 * HX) / period);
        const yAt = (dx: number) => valleyY + (dx / (period / 2)) * (ridgeY - valleyY);
        for (let k = 0; k < n; k++) {
            const xv0 = -HX + k * period;
            const xr = xv0 + period / 2;
            const xv1 = xv0 + period;
            const ys = yAt(period / 2 - slot);
            // two plates per fold; the slot between them along the ridge is the skylight
            for (const [x0, y0, x1, y1, shade] of [
                [xv0, valleyY, xr - slot, ys, 0],
                [xr + slot, ys, xv1, valleyY, 1],
            ]) {
                // the two faces of a fold take different tones, so the zigzag reads from below
                const col = shade ? mixColor(C.soffit, C.concreteDark, 0.85) : C.soffit;
                const s = plates.vertexCount;
                plates.vertex(x0, y0, -HZ - 1.2, col);
                plates.vertex(x1, y1, -HZ - 1.2, col);
                plates.vertex(x1, y1, HZ + 1.2, col);
                plates.vertex(x0, y0, HZ + 1.2, col);
                plates.quad(s, s + 1, s + 2, s + 3);
            }
            // skylight upstands along the slot
            for (const sx of [xr - slot, xr + slot]) g.box(sx, ys + 0.35, 0, 0.12, 0.7, 2 * HZ + 2.4, C.concrete);
            // the valley gutter beam, deeper, carrying the lamp cables
            g.box(xv0, valleyY - 0.35, 0, 0.5, 0.7, 2 * HZ, C.teal);
            g.box(xv0, valleyY - 0.72, 0, 0.54, 0.14, 2 * HZ, stripe[4]);
        }
        plates.orient(() => [0, -1, 0]);
        const pm = plates.build("hallRoof", scene, toonMaterial(scene, "hallRoof", { rim: 0.02, backFaceCulling: false }), { flat: true });
        meshes.push(pm);
        casters.push(pm);
        const m = g.build("hallRoofBeams", scene, toonMaterial(scene, "hall", { rim: 0.04 }), { flat: true });
        meshes.push(m);
        casters.push(m);
    }

    // ---------------------------------------------------------------- dish lamps in the valleys
    {
        const shell = new GeoBuilder();
        const glow = new GeoBuilder();
        const n = Math.round((2 * HX) / period);
        for (let k = 1; k < n; k++) {
            const x = -HX + k * period;
            for (const z of [-15, -5, 5, 15]) {
                const y = 18.6;
                shell.box(x, (y + valleyY - 0.7) / 2, z, 0.04, valleyY - 0.7 - y, 0.04, C.ink);
                shell.cylinder(x, y - 0.34, z, 1.03, 0.22, y + 0.31, stripe[0], 16);
                shell.cylinder(x, y - 0.35, z, 1.05, 1.02, y - 0.22, stripe[2], 16);
                const c0 = glow.vertex(x, y - 0.36, z, hex("#fff1cc"));
                const ring: number[] = [];
                for (let i = 0; i < 12; i++) {
                    const a = (i / 12) * Math.PI * 2;
                    ring.push(glow.vertex(x + Math.cos(a) * 0.92, y - 0.36, z + Math.sin(a) * 0.92, hex("#fff1cc")));
                }
                for (let i = 0; i < 12; i++) glow.tri(c0, ring[i], ring[(i + 1) % 12]);
            }
        }
        const sm = shell.build("hallLampShells", scene, toonMaterial(scene, "hallLampShell", { rim: 0.12, backFaceCulling: false }), { flat: true });
        meshes.push(sm);
        glow.orient(() => [0, -1, 0]);
        const gm = glow.build("hallLampGlow", scene, toonMaterial(scene, "lamp", { color: new Color3(1, 1, 0.92), unlit: true }));
        gm.metadata = { noInk: true };
        meshes.push(gm);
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
        paperFill(ctx, 0, 0, W, H, "#fff2d2", 0.4);
        ctx.fillStyle = PALETTE.butter;
        ctx.beginPath();
        ctx.arc(W / 2, 324, 188, 0, Math.PI * 2);
        ctx.fill();
        // Fans of glazed orange tile radiating from the disc.
        ctx.strokeStyle = "#ffac50";
        ctx.lineWidth = 28;
        for (let i = 0; i < 26; i++) {
            const a = Math.PI * i / 25;
            ctx.beginPath();
            ctx.moveTo(W / 2 + 212 * Math.cos(a), 324 - 212 * Math.sin(a));
            ctx.lineTo(W / 2 + 278 * Math.cos(a), 324 - 278 * Math.sin(a));
            ctx.stroke();
        }
        for (const [k, ink] of [...PALETTE.stripe, "#163e72", "#163e72"].entries()) {
            ctx.fillStyle = ink;
            const y = 310 + k * 39;
            ctx.beginPath();
            ctx.moveTo(0, y - 80);
            ctx.bezierCurveTo(240, y + 110, 560, y - 36, W / 2, y);
            ctx.bezierCurveTo(1050, y + 65, 1350, y - 115, W, y - 8);
            ctx.lineTo(W, H);
            ctx.lineTo(0, H);
            ctx.fill();
        }
        ctx.fillStyle = "rgba(252, 245, 221, 0.21)";
        for (let i = 0; i < W; i += 16) ctx.fillRect(i, 0, 1, H);
        for (let i = 0; i < H; i += 16) ctx.fillRect(0, i, W, 1);
        ctx.fillStyle = "#174067";
        ctx.font = `italic 900 72px ${FONT_DISPLAY}`;
        ctx.textAlign = "center";
        ctx.fillText("AQUATICS", 280, 111);
        ctx.fillText("SUMMER GAMES", W - 280, 111, 400);
        tex.update(true);
        const g = new GeoBuilder();
        for (const side of [-1, 1]) {
            const x = side * (HX - 0.04);
            const span = side * (HZ - 1);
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
