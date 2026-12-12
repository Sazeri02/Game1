import { sculptHead } from "../characters/sculpt/head";
import { Color3, TransformNode, type Scene } from "../engine/babylon";
import { faceMaterial, irisTones, type FacePlugin } from "../engine/face";
import { PALETTE } from "../engine/look";
import { toonMaterial } from "../engine/toon";
import { GeoBuilder, hex } from "./geo";

/** Shared patterns for the officials' tailoring and the photographers' field gear. */
export const C = {
    paper: hex(PALETTE.paper),
    ink: hex(PALETTE.ink),
    red: hex(PALETTE.vermilion),
    butter: hex(PALETTE.butter),
    cobalt: hex(PALETTE.cobalt),
    tangerine: hex(PALETTE.tangerine),
    teal: hex(PALETTE.teal),
    navy: hex("#34365a"),
    bone: hex("#e9e1cf"),
    lapel: hex("#dfd0b7"),
    straw: hex("#efd08e"),
    gold: hex("#c48435"),
    white: hex("#fff8ee"),
};

/** Elliptical sections of fabric, from the bottom hem to the collar. */
function tailoring(g: GeoBuilder, rings: [y: number, halfWidth: number, depth: number][], color: Color3, caps = true): void {
    const start = g.vertexCount;
    const sides = 16;
    rings.forEach(([y, w, d], row) => {
        for (let i = 0; i < sides; i++) {
            const a = (i / sides) * 2 * Math.PI;
            const k = g.vertex(Math.sin(a) * w, y, Math.cos(a) * d, color);
            const next = start + row * sides + (i + 1) % sides;
            if (row) g.quad(k - sides, next - sides, next, k);
        }
    });
    if (!caps) return;
    for (let i = 1; i < sides - 1; i++) {
        const top = start + (rings.length - 1) * sides;
        g.tri(top, top + i, top + i + 1);
        g.tri(start, start + i + 1, start + i);
    }
}

export function standingLegs(g: GeoBuilder, trouser: Color3): void {
    for (const s of [-1, 1]) {
        const x = s * 0.121;
        g.ellipsoid(x, 0.028, 0.04, 0.096, 0.028, 0.15, C.ink, 12, 5);
        g.ellipsoid(x, 0.064, 0.034, 0.09, 0.058, 0.146, C.navy, 12, 6);
        g.tube([x, 0.082, 0], [s * 0.112, 0.39, 0.016], 0.089, trouser, 0.075, 10);
        g.ellipsoid(s * 0.112, 0.39, 0.016, 0.077, 0.084, 0.077, trouser, 10, 6);
        g.tube([s * 0.112, 0.39, 0.016], [s * 0.092, 0.669, 0], 0.076, trouser, 0.1, 10);
        g.cylinder(x, 0.084, 0, 0.094, 0.092, 0.119, trouser, 10);
    }
    g.ellipsoid(0, 0.629, 0, 0.198, 0.133, 0.14, trouser, 14, 8);
}

/** A cream blazer, turned lapels, little brass buttons and a striped pocket badge. */
export function blazer(g: GeoBuilder): void {
    standingLegs(g, C.navy);
    tailoring(g, [
        [0.602, 0.204, 0.15], [0.639, 0.209, 0.154], [0.79, 0.184, 0.14],
        [0.93, 0.198, 0.155], [1.062, 0.214, 0.135], [1.125, 0.166, 0.112], [1.162, 0.09, 0.085],
    ], C.paper);
    for (const s of [-1, 1]) {
        // Taper the lapels in front of the tie, leaving the point visible.
        const a = g.vertex(s * 0.084, 1.14, 0.108, C.lapel);
        const b = g.vertex(s * 0.143, 1.064, 0.109, C.lapel);
        const c = g.vertex(s * 0.104, 1.044, 0.135, C.lapel);
        const d = g.vertex(s * 0.132, 1.02, 0.13, C.lapel);
        const e = g.vertex(0, 0.832, 0.158, C.lapel);
        const j = g.indices.length;
        g.tri(a, b, c);
        g.tri(a, c, e);
        g.tri(c, d, e);
        g.orient(() => [0, 0, 1], j);
        g.tube([s * 0.081, 0.737, 0.138], [s * 0.166, 0.753, 0.074], 0.012, C.lapel);
    }
    g.tube([0, 0.892, 0.16], [0, 1.105, 0.145], 0.034, C.red, 0.016, 8);
    g.ellipsoid(0, 1.099, 0.135, 0.039, 0.034, 0.038, C.red, 10, 5);
    for (let i = 0; i < 3; i++) g.ellipsoid(0, 0.674 + i * 0.071, 0.15, 0.014, 0.014, 0.009, C.butter, 8, 4);
    g.ellipsoid(0.127, 0.94, 0.127, 0.039, 0.045, 0.014, C.gold, 10, 5);
    g.ellipsoid(0.127, 0.94, 0.133, 0.033, 0.036, 0.014, C.navy, 10, 5);
    for (let k = 0; k < 3; k++) g.box(0.11 + 0.017 * k, 0.944, 0.147, 0.013, k === 1 ? 0.035 : 0.02, 0.006, C.butter);
}

export function pressVest(g: GeoBuilder, at: number, color: Color3, skin: Color3): void {
    tailoring(g, [
        [at - 0.42, 0.2, 0.146], [at - 0.31, 0.211, 0.164], [at - 0.14, 0.2, 0.159],
        [at, 0.214, 0.15], [at + 0.072, 0.102, 0.098],
    ], color);
    for (const off of [0, 0.042]) {
        const h = at - 0.3 + off;
        tailoring(g, [[h, 0.218, 0.172], [h + 0.024, 0.218, 0.172]], C.paper, false);
    }
    g.cylinder(0, at, 0, 0.083, 0.075, at + 0.186, skin, 10);
    g.cylinder(0, at + 0.051, 0, 0.131, 0.125, at + 0.096, C.navy, 14);
    // Press pass at the belt.
    g.box(0.12, at - 0.319, 0.138, 0.081, 0.121, 0.018, C.navy);
    g.box(0.12, at - 0.334, 0.149, 0.067, 0.071, 0.006, C.paper);
    g.box(0.12, at - 0.293, 0.149, 0.063, 0.018, 0.006, C.red);
}

/** A second material on the face lets the camera see the marshal react to the call. */
export function marshalHead(scene: Scene, id: string, root: TransformNode): { head: TransformNode; face: FacePlugin; skin: Color3 } {
    const judge = id === "longJump";
    const chief = id === "hammer";
    const skin = hex(judge ? "#e7aa7d" : chief ? "#bd7951" : "#905438");
    const hair = hex(judge ? "#742e1b" : chief ? "#413033" : "#241826");
    const band = judge ? C.red : chief ? C.teal : C.cobalt;
    const head = new TransformNode(id + "-marshal-head", scene);
    head.position.set(0, 1.409, 0.017);
    head.parent = root;
    const mat = faceMaterial(scene, id + "-marshal-portrait", {
        ...irisTones(judge ? "#283746" : chief ? "#341711" : "#211623"),
        lash: C.ink, brow: hair, lashes: !chief, eyeX: 0.085, eyeY: -0.005, eyeA: 0.048,
        eyeB: chief ? 0.04 : 0.047, tilt: judge ? 0.13 : 0.05, irisSize: 0.765,
        browY: 0.064, mouthY: chief ? -0.116 : -0.1, browWeight: chief ? 1.38 : 1.12,
        browAngle: 0.08, mouthWidth: 1.0, smile: 0.27, skew: chief ? 0.04 : 0.28,
        feature: judge ? "freckles" : chief ? "moustache" : "mole",
    });
    const face = (mat as typeof mat & { face: FacePlugin }).face;
    face.mouth3[2] = 0.23;
    const geo = new GeoBuilder();
    const shape = sculptHead(0.238, judge ? "round" : chief ? "square" : "heart");
    for (let i = 0; i < shape.positions.length; i += 3) geo.vertex(shape.positions[i], shape.positions[i + 1], shape.positions[i + 2], skin);
    geo.indices = Array.from(shape.indices);
    const portrait = geo.build(id + "-marshal-face", scene, mat);
    portrait.setVerticesData("normal", shape.normals);
    portrait.parent = head;
    portrait.receiveShadows = true;

    const g = new GeoBuilder();
    g.ellipsoid(0, 0.023, -0.085, 0.254, 0.223, 0.185, hair, 18, 12);
    if (!chief) g.ellipsoid(0, -0.046, -0.21, 0.171, 0.154, 0.135, hair, 14, 9);
    for (const s of [-1, 1]) {
        g.ellipsoid(0.212 * s, 0.062, 0.054, 0.037, 0.114, 0.056, hair, 10, 7);
        if (!chief) g.ellipsoid(s * 0.245, -0.101, 0.044, 0.014, 0.016, 0.015, C.butter, 8, 5);
    }
    if (judge) g.ellipsoid(-0.103, 0.127, 0.143, 0.125, 0.054, 0.069, hair, 14, 9);
    // A broad, double-bound straw brim, grosgrain ribbon and brass rosette.
    g.ellipsoid(0, 0.132, -0.013, 0.35, 0.018, 0.335, C.gold, 28, 6);
    g.cylinder(0, 0.13, -0.013, 0.347, 0.344, 0.149, C.straw, 28);
    g.cylinder(0, 0.146, -0.013, 0.239, 0.218, 0.284, C.straw, 24);
    g.cylinder(0, 0.151, -0.013, 0.242, 0.234, 0.209, band, 24);
    g.cylinder(0, 0.167, -0.013, 0.243, 0.242, 0.176, C.paper, 24);
    g.ellipsoid(0.157, 0.182, 0.164, 0.04, 0.039, 0.025, C.gold, 10, 6);
    g.ellipsoid(0.16, 0.182, 0.18, 0.027, 0.026, 0.018, C.butter, 10, 6);
    const hat = g.build(id + "-boater", scene, toonMaterial(scene, "boater", { character: true, rim: 0.09, gloss: 0.05, sheen: 0.12 }));
    hat.parent = head;
    hat.receiveShadows = true;
    return { head, face, skin };
}
