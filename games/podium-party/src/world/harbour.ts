import type { Color3, Mesh, Scene } from "../engine/babylon";
import { PALETTE, INK_WEIGHT } from "../engine/look";
import { toonMaterial } from "../engine/toon";
import { GeoBuilder, hex, mixColor, type Point3 } from "./geo";
import type { VenueLights } from "./venueLights";

/** The west pier wheel and the arts district lighthouse bookend the oval. */
export function harbour(scene: Scene, lights: VenueLights, add: (m: Mesh) => void): (time: number, night: number) => void {
    const g = new GeoBuilder();
    const paper = hex(PALETTE.paper);
    const ink = hex("#17345e");
    const gold = hex("#ffb44c");
    const red = hex("#e64533");
    const mint = hex("#63e9fb");
    const sun = hex("#ffde73");
    const stripe = PALETTE.stripe.map(hex);

    // A rotating metal wheel with a fixed sun hub. Round bubble cabins stay
    // rotationally symmetric in side view, so the whole rim needs one matrix.
    const [x, y, z] = [-169, 49, 2];
    g.box(x + 9, -0.81, z, 38, 1.76, 59, hex("#bf8669"));
    g.box(x + 9, 0.12, z, 38.4, 0.24, 59.4, paper);
    const wheel = new GeoBuilder();
    const point = (a: number, r: number, d: number): Point3 => [d, r * Math.sin(a), r * Math.cos(a)];
    const band = (start: number, end: number, r0: number, r1: number, d: number, col: Color3) => {
        wheel.quad(
            wheel.vertex(...point(start, r0, d), col), wheel.vertex(...point(end, r0, d), col),
            wheel.vertex(...point(end, r1, d), col), wheel.vertex(...point(start, r1, d), col)
        );
    };
    const count = 24;
    const da = Math.PI * 2 / count;
    for (let i = 0; i < count; i++) {
        const a = i * da;
        const body = stripe[i % stripe.length];
        for (let j = 0; j < 3; j++) {
            const k = a + da * j / 3;
            band(k, k + da / 3, 23.7, 24.3, 1.2, mint);
            band(k, k + da / 3, 26, 27.7, 1.2, red);
            band(k, k + da / 3, 26.6, 27.3, 1.3, sun);
            band(k, k + da / 3, 26.1, 27.2, -1.2, ink);
        }
        wheel.tube(point(a, 5, 0), point(a, 27, 1.2), 0.31, i % 2 ? paper : gold, 0.14, 3);
        wheel.tube(point(a, 27, 1.2), point(a + da * 0.5, 24, 1.2), 0.14, paper, 0.14, 3);
        wheel.tube(point(a, 27, 1.2), point(a - da * 0.5, 24, 1.2), 0.14, paper, 0.14, 3);
        wheel.tube(point(a, 27, 0), point(a, 30, 0), 0.34, ink, 0.28);
        const [, cy, cz] = point(a, 30.5, 0);
        wheel.ellipsoid(0, cy, cz, 1.55, 1.95, 1.95, body, 10, 4);
        const porthole = (at: number, r: number, color: Color3) => {
            const centre = wheel.vertex(at, cy, cz, color);
            for (let j = 0; j < 10; j++) {
                const k = Math.PI * j / 5;
                const v = wheel.vertex(at, cy + r * Math.cos(k), cz + r * Math.sin(k), color);
                wheel.tri(centre, v, centre + 1 + (j + 1) % 10);
            }
        };
        porthole(1.58, 1.36, paper);
        porthole(1.6, 0.97, ink);
    }

    const mat = toonMaterial(scene, "pierWheel", { unlit: true, backFaceCulling: false });
    const rim = wheel.build("pierWheel", scene, mat);
    rim.position.set(x, y, z);
    rim.metadata = { inkWeight: INK_WEIGHT.hairline, noAO: true, clutter: true };
    add(rim);
    for (const side of [-1, 1]) {
        g.tube([x + 4, y, z], [x + 7, 0, z + side * 22], 0.92, red, 1.78);
        g.tube([x - 4, y, z], [x - 7, 0, z + side * 22], 0.92, ink, 1.78);
    }
    g.tube([x - 4, y, z], [x + 4, y, z], 5.6, ink, 5.6, 24);
    lights.disc([x + 5.5, y, z], [0, 0, 5.6], [0, 5.6, 0], red, 0, 24);
    lights.disc([x + 5.6, y, z], [0, 0, 4.6], [0, 4.6, 0], sun, 0, 24);
    lights.disc([x + 5.7, y, z], [0, 0, 14], [0, 14, 0], gold, 0.52);
    for (let i = 0; i < 12; i++) {
        const a = da * i * 2;
        const ray = (angle: number, r: number): Point3 => [x + 4.2, y + Math.sin(angle) * r, z + Math.cos(angle) * r];
        lights.panel(ray(a - 0.09, 6), ray(a + 0.09, 6), ray(a + 0.07, 8.9), ray(a - 0.07, 8.9), gold);
    }

    // Tapered bands, shaded keeper's balcony and Fresnel lantern.
    const tx = 178, tz = -36;
    g.cylinder(tx, -1.7, tz, 18, 16, 0.1, paper, 12);
    g.box(tx - 21, -0.78, tz, 34, 1.7, 7, paper);
    for (let k = 0; k < 6; k++) {
        g.cylinder(tx, k * 10, tz, 10 - k, 9 - k, k * 10 + 10, k % 2 ? red : paper, 16);
    }
    g.cylinder(tx, 59.8, tz, 5.2, 8, 62, ink, 16);
    g.cylinder(tx, 62, tz, 8, 8, 63, gold, 16);
    g.cylinder(tx, 63, tz, 4.8, 4.8, 69, ink, 16);
    g.cylinder(tx, 69, tz, 6.6, 0.15, 74.5, red, 16);
    g.cylinder(tx, 74, tz, 0.29, 0.18, 78, ink, 6);
    const lens = (a: number, h: number): Point3 => [tx + 5 * Math.cos(a), h, tz + 5 * Math.sin(a)];
    for (let i = 0; i < 12; i++) {
        const a = i * Math.PI / 6;
        lights.panel(lens(a, 63.6), lens(a + 0.47, 63.6), lens(a + 0.47, 68.6), lens(a, 68.6), sun, paper);
    }
    lights.disc([tx - 5.1, 66, tz], [0, 0, 20], [0, 17, 0], gold, 0.68);

    // Apartment blocks. Panel windows replace solid slabs on every storey.
    const walls = ["#efe2c5", "#dfaa91", "#d18368", "#90c5bc"].map(hex);
    // The buildings line a separate breakwater beyond the channel.
    for (let k = 0; k < 38; k++) {
        const a = Math.PI * (k / 19 + 0.02);
        if (Math.abs(Math.sin(a)) < 0.18) continue;
        const r = 231 + 43 * Math.sin(8.3 * k);
        const cx = Math.cos(a) * r, cz = Math.sin(a) * r;
        const h = 43 + 18 * Math.sin(k * 2.3);
        const w = 21 + 6 * Math.sin(k);
        const wall = walls[k % walls.length];
        g.box(cx, -1, cz, w + 5, 2, w + 5, paper);
        g.box(cx, h * 0.5, cz, w, h, w, wall);
        g.box(cx, h + 1, cz, w + 2.2, 2, w + 2.2, paper);
        g.box(cx, h + 2.7, cz, w * 0.75, 2, w * 0.72, mixColor(wall, ink, 0.45));
        for (let j = 0; j < 7; j++) {
            const floor = h - 2.5 - j * 3.84;
            if (floor < 9) break;
            for (const side of [0, 1]) {
                const corner = (dx: number, dy: number): Point3 => {
                    const x = cx - Math.sign(cx) * (w * 0.5 + 0.1);
                    const z = cz - Math.sign(cz) * (w * 0.5 + 0.1);
                    return side ? [x, floor + dy, cz + w * dx] : [cx + w * dx, floor + dy, z];
                };
                const glow = (k + j * 3 + side * 4) % 8;
                lights.panel(corner(-0.47, 0), corner(0.47, 0), corner(0.47, 1.9), corner(-0.47, 1.9), glow < 2 ? gold : ink, glow === 3 ? mint : ink);
            }
        }
    }
    const district = g.build("harbour", scene, toonMaterial(scene, "harbour", { halftone: 0.2, rim: 0.04, sunShade: false }));
    district.metadata = { inkWeight: INK_WEIGHT.hairline, noAO: true, clutter: true };
    add(district);

    return (time, night) => {
        rim.rotation.x = time * 0.068;
        mat.emissiveColor.set(0.9 + night * 0.22, 0.92 + night * 0.17, 1);
    };
}
