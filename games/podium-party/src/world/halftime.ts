import { drawSeatMark } from "../characters/athlete";
import type { Seat } from "../core/input";
import { Color3, CreateDisc, CreateTorus, DynamicTexture, Mesh, Quaternion, TransformNode, type Scene } from "../engine/babylon";
import { INK_WEIGHT, PALETTE, setInk } from "../engine/look";
import { toonMaterial } from "../engine/toon";
import { GeoBuilder, hex, mixColor, type Point3 } from "./geo";

/** The props for the Half-time Show, out of the big hamper: four foam heads, some sacks, a rope and a paddling pool. */

const C = {
    paper: hex(PALETTE.paper),
    ink: hex(PALETTE.ink),
    red: hex(PALETTE.vermilion),
    orange: hex(PALETTE.tangerine),
    butter: hex(PALETTE.butter),
    teal: hex(PALETTE.teal),
    cobalt: hex(PALETTE.cobalt),
    lagoon: hex(PALETTE.lagoon),
    olive: hex(PALETTE.olive),
    rose: hex(PALETTE.rose),
    foam: hex("#fbf5e6"),
    grey: hex("#a9acbd"),
    shell: hex("#d8432c"),
    belly: hex("#f3a07c"),
    rind: hex("#e6a436"),
    rindDark: hex("#c07b27"),
    leaf: hex("#4e8c4a"),
    wafer: hex("#d99a51"),
    waferDark: hex("#b97735"),
    scoop: hex("#f3b1bf"),
    hessian: hex("#c7a066"),
    hessianDark: hex("#a47f4a"),
    rope: hex("#e3cf9c"),
    ropeDark: hex("#b9995c"),
};
const STRIPE = PALETTE.stripe.map(hex);

function hero(m: Mesh): Mesh {
    setInk(m, INK_WEIGHT.hero);
    m.isPickable = false;
    return m;
}
const vc = (scene: Scene) => toonMaterial(scene, "propVC", {});

// ------------------------------------------------------------------ the heads
export const MASCOTS = ["gull", "crab", "pineapple", "cornet"] as const;
export type Mascot = (typeof MASCOTS)[number];

/** Eyes that point more or less the same way. */
function eyes(g: GeoBuilder, x: number, y: number, z: number, r: number, look: [number, number] = [0, 0]): void {
    for (const s of [1, -1]) {
        g.ellipsoid(s * x, y, z, r, r * 1.16, r * 0.62, C.foam, 12, 8);
        g.ellipsoid(s * x + look[0] * r, y + look[1] * r, z + r * 0.5, r * 0.46, r * 0.56, r * 0.24, C.ink, 9, 6);
        g.ellipsoid(s * x + look[0] * r + r * 0.16, y + look[1] * r + r * 0.24, z + r * 0.7, r * 0.13, r * 0.15, r * 0.08, C.foam, 6, 4);
    }
}

/** A cone from one point to another, for beaks and leaves. */
function spike(g: GeoBuilder, a: Point3, b: Point3, r: number, c: Color3, sides = 7): void {
    g.tube(a, b, r, c, 0.004, sides);
}

const HEADS: Record<Mascot, (g: GeoBuilder) => void> = {
    gull: (g) => {
        g.ellipsoid(0, 0.36, 0, 0.42, 0.41, 0.41, (t) => (t < 0.3 ? mixColor(C.foam, C.grey, 0.18) : C.foam), 18, 12);
        eyes(g, 0.17, 0.46, 0.33, 0.105, [-0.12, 0.05]);
        // open, naturally
        g.tube([0, 0.33, 0.34], [0, 0.26, 0.78], 0.13, C.orange, 0.03, 9);
        g.tube([0, 0.24, 0.32], [0, 0.12, 0.6], 0.09, C.red, 0.02, 8);
        // a sailor's hat somebody lost on the front, and the feathers that will not lie down
        g.cylinder(0, 0.72, -0.02, 0.2, 0.23, 0.82, C.cobalt, 16);
        g.cylinder(0, 0.8, -0.02, 0.27, 0.24, 0.92, C.foam, 16);
        for (const [x, l] of [[-0.12, 0.2], [0, 0.28], [0.12, 0.2]] as const) spike(g, [x, 0.2, -0.36], [x * 1.9, 0.08, -0.4 - l], 0.075, C.grey);
    },
    crab: (g) => {
        g.ellipsoid(0, 0.34, 0, 0.54, 0.34, 0.4, (t) => (t < 0.34 ? C.belly : C.shell), 20, 12);
        for (const s of [1, -1]) {
            // eyes on stalks
            g.tube([s * 0.16, 0.58, 0.14], [s * 0.2, 0.83, 0.18], 0.045, C.shell, 0.04, 7);
            g.ellipsoid(s * 0.2, 0.9, 0.18, 0.115, 0.125, 0.115, C.foam, 12, 8);
            g.ellipsoid(s * 0.2 - 0.02, 0.9, 0.28, 0.05, 0.06, 0.03, C.ink, 8, 5);
            // the claws, up in the air about something
            g.tube([s * 0.44, 0.4, 0.04], [s * 0.7, 0.62, 0.06], 0.075, C.shell, 0.06, 7);
            g.ellipsoid(s * 0.76, 0.76, 0.06, 0.15, 0.19, 0.12, C.shell, 11, 8);
            spike(g, [s * 0.68, 0.84, 0.06], [s * 0.72, 1.1, 0.06], 0.075, C.shell);
            spike(g, [s * 0.86, 0.82, 0.06], [s * 0.93, 1.06, 0.06], 0.065, C.shell);
        }
        // pleased with itself
        for (let i = -3; i < 3; i++) g.tube([i * 0.06, 0.27 + i * i * 0.006, 0.385], [(i + 1) * 0.06, 0.27 + (i + 1) ** 2 * 0.006, 0.385], 0.018, C.ink, 0.018, 5);
    },
    pineapple: (g) => {
        g.ellipsoid(0, 0.36, 0, 0.36, 0.46, 0.36, C.rind, 18, 12);
        // the knobbly bits, in rows
        for (let row = 0; row < 5; row++) {
            const y = 0.1 + row * 0.13;
            const r = 0.36 * Math.sqrt(Math.max(0, 1 - ((y - 0.36) / 0.46) ** 2));
            for (let i = 0; i < 9; i++) {
                const a = ((i + (row % 2) / 2) / 9) * Math.PI * 2;
                if (Math.cos(a) > 0.55 && row > 0 && row < 4) continue;
                g.ellipsoid(Math.sin(a) * r, y, Math.cos(a) * r, 0.05, 0.05, 0.05, C.rindDark, 6, 4);
            }
        }
        // dark glasses: it is at the seaside
        for (const s of [1, -1]) g.ellipsoid(s * 0.135, 0.44, 0.31, 0.12, 0.095, 0.06, C.ink, 12, 7);
        g.box(0, 0.47, 0.36, 0.1, 0.025, 0.03, C.ink);
        for (let i = -2; i < 2; i++) g.tube([i * 0.06, 0.25 + i * i * 0.009, 0.345], [(i + 1) * 0.06, 0.25 + (i + 1) ** 2 * 0.009, 0.345], 0.017, C.ink, 0.017, 5);
        for (let i = 0; i < 9; i++) {
            const a = (i / 9) * Math.PI * 2;
            const out = i % 2 ? 0.3 : 0.17;
            spike(g, [Math.sin(a) * 0.09, 0.76, Math.cos(a) * 0.09], [Math.sin(a) * out, i % 2 ? 1.06 : 1.24, Math.cos(a) * out], 0.07, i % 2 ? C.olive : C.leaf, 5);
        }
        spike(g, [0, 0.76, 0], [0.02, 1.34, 0], 0.08, C.leaf, 5);
    },
    cornet: (g) => {
        // somebody dropped it, and this is how it landed
        g.ellipsoid(0, 0.3, 0, 0.42, 0.34, 0.42, C.scoop, 18, 11);
        for (let i = 0; i < 9; i++) {
            const a = (i / 9) * Math.PI * 2;
            g.ellipsoid(Math.sin(a) * 0.36, 0.5 - (i % 3) * 0.03, Math.cos(a) * 0.36, 0.1, 0.09, 0.1, C.scoop, 8, 6);
        }
        eyes(g, 0.15, 0.32, 0.38, 0.095, [0.1, -0.12]);
        g.ellipsoid(0, 0.17, 0.4, 0.06, 0.07, 0.03, C.ink, 9, 6);
        g.cylinder(0, 0.5, 0, 0.4, 0.36, 0.6, C.waferDark, 14);
        g.cylinder(0, 0.6, 0, 0.35, 0.02, 1.42, C.wafer, 14);
        for (let k = 0; k < 4; k++) {
            const y = 0.68 + k * 0.17;
            const r = 0.35 * (1 - (y - 0.6) / 0.84) + 0.006;
            for (let i = 0; i < 12; i++) {
                const a = (i / 12) * Math.PI * 2, b = ((i + 1) / 12) * Math.PI * 2;
                g.tube([Math.sin(a) * r, y, Math.cos(a) * r], [Math.sin(b) * r, y, Math.cos(b) * r], 0.012, C.waferDark, 0.012, 4);
            }
        }
        // and the drip
        g.ellipsoid(0.2, 0.03, 0.3, 0.05, 0.1, 0.05, C.scoop, 7, 6);
        g.ellipsoid(-0.28, 0.05, 0.16, 0.045, 0.08, 0.045, C.scoop, 7, 6);
    },
};

/** Where the seat's sticker goes on the back of each: [height, distance back, how far it tips up]. */
const PATCH: Record<Mascot, [number, number, number]> = { gull: [0.44, 0.425, 0.14], crab: [0.42, 0.405, 0.2], pineapple: [0.42, 0.42, 0.06], cornet: [0.3, 0.45, 0] };

/**
 * A foam head, to hang on an athlete's own. It pivots at the neck. A party player's has their mark on the
 * back of it, because the back is what everybody at home is going to be looking at.
 */
export function buildMascot(scene: Scene, kind: Mascot, seat: Seat | 0): { root: TransformNode; dispose: () => void } {
    const root = new TransformNode(`mascot-${kind}`, scene);
    const g = new GeoBuilder();
    // the bit that is supposed to go under the shirt
    g.cylinder(0, -0.05, 0, 0.21, 0.24, 0.06, C.ink, 14);
    HEADS[kind](g);
    const m = hero(g.build(`mascot-${kind}`, scene, vc(scene)));
    m.parent = root;
    let tex: DynamicTexture | null = null;
    if (seat) {
        tex = new DynamicTexture(`mascotSeat${seat}`, { width: 128, height: 128 }, scene, true);
        // (a disc's uvs run the other way up from a plane's)
        tex.wrapU = tex.wrapV = 1;
        tex.uScale = tex.vScale = -1;
        const c = tex.getContext() as unknown as CanvasRenderingContext2D;
        c.fillStyle = PALETTE.paper;
        c.fillRect(0, 0, 128, 128);
        drawSeatMark(c, seat, 64, 68, 50);
        tex.update(true);
        const mat = toonMaterial(scene, `mascotSeat${seat}`, { halftone: 0, rim: 0, threshold: 0.12 });
        mat.diffuseTexture = tex;
        const [y, z, tip] = PATCH[kind];
        const p = CreateDisc(`mascotSeat${seat}`, { radius: 0.19, tessellation: 28 }, scene);
        p.material = mat;
        p.position.set(0, y, -z);
        // (its face is towards its own -z, which is the way out of the back of the head)
        p.rotation.x = tip;
        p.parent = root;
        p.isPickable = false;
        setInk(p, INK_WEIGHT.light);
    }
    return {
        root,
        dispose: () => {
            root.dispose(false, false);
            tex?.dispose();
        },
    };
}

// ------------------------------------------------------------------ the sacks
/** How long a sack is, hem to top. */
export const SACK = 0.74;

/** A hessian sack standing on its own bottom, open at the top, with a seat's colour stencilled on both sides. */
export function buildSack(scene: Scene, tint: string): Mesh {
    const g = new GeoBuilder();
    const rows = 7;
    const sides = 14;
    const dye = hex(tint);
    for (let r = 0; r <= rows; r++) {
        const k = r / rows;
        // baggy at the bottom, gathered where the hands are
        const w = 0.245 + 0.05 * Math.sin(k * 2.6) - 0.035 * k;
        for (let i = 0; i < sides; i++) {
            const a = (i / sides) * Math.PI * 2;
            const fold = 1 + 0.045 * Math.sin(a * 5 + r * 1.7);
            const band = k > 0.36 && k < 0.7;
            const col = band ? mixColor(dye, C.hessian, 0.12) : r === rows ? C.hessianDark : mixColor(C.hessian, C.hessianDark, (Math.sin(a * 3 + r) + 1) * 0.18);
            g.vertex(Math.sin(a) * w * fold * 1.06, k * SACK, Math.cos(a) * w * fold, col);
        }
    }
    for (let r = 0; r < rows; r++)
        for (let i = 0; i < sides; i++) {
            const a = r * sides + i, b = r * sides + ((i + 1) % sides);
            g.quad(a, b, b + sides, a + sides);
        }
    // the two corners at the bottom that everybody trips over
    for (const s of [1, -1]) g.ellipsoid(s * 0.21, 0.05, 0, 0.09, 0.055, 0.1, C.hessianDark, 7, 5);
    const m = hero(g.build("sack", scene, toonMaterial(scene, "propVC", { backFaceCulling: false })));
    // (from the start, or the replay does not know that it leans)
    m.rotationQuaternion = Quaternion.Identity();
    return m;
}

// ------------------------------------------------------------------ the tug
/** A rope lying along x, with the ribbon in the middle and a mark where each side starts. */
export function buildRope(scene: Scene, half: number): Mesh {
    const g = new GeoBuilder();
    const n = Math.round(half * 8);
    for (let i = -n; i < n; i++) g.tube([(i / n) * half, 0, 0], [((i + 1) / n) * half, 0, 0], 0.036, i % 2 ? C.rope : C.ropeDark, 0.036, 7);
    for (const s of [1, -1]) g.ellipsoid(s * half, 0, 0, 0.09, 0.08, 0.08, C.ropeDark, 8, 6);
    // the ribbon
    g.cylinder(0, -0.06, 0, 0.055, 0.055, 0.06, C.red, 10);
    const from = g.indices.length;
    for (const s of [1, -1]) g.quad(g.vertex(-0.055, 0, s * 0.045, C.red), g.vertex(0.055, 0, s * 0.045, C.red), g.vertex(0.1, -0.42, s * 0.06, C.red), g.vertex(-0.08, -0.36, s * 0.06, C.red));
    g.orient((_x, _y, z) => [0, 0, z], from);
    return hero(g.build("tugRope", scene, vc(scene)));
}

/** The paddling pool: two inflated rings, four inches of water and a duck who was here first. */
export function buildPaddlingPool(scene: Scene, radius: number): { root: TransformNode; water: Mesh; duck: TransformNode; dispose: () => void } {
    const root = new TransformNode("paddlingPool", scene);
    for (const [i, y] of [0.13, 0.33].entries()) {
        const t = CreateTorus(`poolRing${i}`, { diameter: radius * 2, thickness: 0.27, tessellation: 40 }, scene);
        t.position.y = y;
        // striped like everything else round here
        const p = t.getVerticesData("position")!;
        const col = new Float32Array((p.length / 3) * 4);
        for (let k = 0; k < p.length / 3; k++) {
            const a = Math.atan2(p[k * 3 + 2], p[k * 3]) / (Math.PI * 2) + 0.5;
            const c = i ? (Math.floor(a * 20) % 2 ? C.paper : C.red) : STRIPE[4];
            col.set([c.r, c.g, c.b, 1], k * 4);
        }
        t.setVerticesData("color", col);
        t.material = vc(scene);
        t.parent = root;
        hero(t);
    }
    const g = new GeoBuilder();
    const sides = 32;
    const ripple = [1, 0.78, 0.7, 0.42, 0.35, 0];
    for (let r = 0; r < ripple.length - 1; r++) {
        const c = r % 2 ? C.foam : mixColor(C.lagoon, C.teal, r * 0.12);
        for (let i = 0; i < sides; i++) {
            const a = (i / sides) * Math.PI * 2, b = ((i + 1) / sides) * Math.PI * 2;
            const v = (ang: number, k: number) => g.vertex(Math.sin(ang) * k * radius, 0, Math.cos(ang) * k * radius, c);
            g.quad(v(a, ripple[r]), v(b, ripple[r]), v(b, ripple[r + 1]), v(a, ripple[r + 1]));
        }
    }
    g.orient(() => [0, 1, 0]);
    const water = g.build("paddlingWater", scene, vc(scene));
    water.position.y = 0.3;
    water.parent = root;
    water.isPickable = false;
    setInk(water, INK_WEIGHT.hairline);
    // (the duck is nobody's child: it has a replay to think of)
    const duck = buildDuck(scene);
    return { root, water, duck, dispose: () => (root.dispose(false, false), duck.dispose(false, false)) };
}

/** The duck. */
export function buildDuck(scene: Scene): TransformNode {
    const duck = new TransformNode("duck", scene);
    const d = new GeoBuilder();
    d.ellipsoid(0, 0.08, 0, 0.12, 0.09, 0.16, C.butter, 12, 8);
    d.ellipsoid(0, 0.23, 0.08, 0.085, 0.085, 0.085, C.butter, 11, 8);
    spike(d, [0, 0.13, -0.12], [0, 0.22, -0.22], 0.06, C.butter);
    d.tube([0, 0.22, 0.14], [0, 0.21, 0.22], 0.036, C.orange, 0.022, 7);
    for (const s of [1, -1]) d.ellipsoid(s * 0.045, 0.255, 0.145, 0.014, 0.018, 0.01, C.ink, 6, 4);
    hero(d.build("duck", scene, vc(scene))).parent = duck;
    return duck;
}

/** The wooden spoon: the oldest prize there is for coming last, and this one is the size of a person. */
export function buildSpoon(scene: Scene): Mesh {
    const g = new GeoBuilder();
    const wood = mixColor(C.orange, C.paper, 0.32), dark = mixColor(C.orange, C.ink, 0.28);
    g.tube([0, -0.55, 0], [0, 0.78, 0], 0.045, wood, 0.036, 10);
    g.ellipsoid(0, 1.02, 0, 0.2, 0.29, 0.075, wood, 16, 12);
    g.ellipsoid(0, 1.03, 0.05, 0.145, 0.225, 0.04, dark, 14, 10);
    g.box(0, 0.5, 0, 0.1, 0.07, 0.1, C.red);
    return hero(g.build("woodenSpoon", scene, vc(scene)));
}

// ------------------------------------------------------------------ round the edges
/** A finishing gantry across the lanes: two striped poles, and chequers between them. */
export function buildGantry(scene: Scene, half: number): Mesh {
    const g = new GeoBuilder();
    for (const s of [1, -1]) {
        for (let i = 0; i < 8; i++) g.cylinder(0, i * 0.42, s * half, 0.07, 0.07, (i + 1) * 0.42, i % 2 ? C.paper : C.red, 10);
        g.ellipsoid(0, 3.44, s * half, 0.13, 0.13, 0.13, C.butter, 10, 7);
        g.cylinder(0, 0, s * half, 0.26, 0.2, 0.1, C.ink, 12);
    }
    const n = Math.round((half * 2) / 0.36);
    const w = (half * 2 - 0.16) / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) g.box(0, 2.72 + j * 0.3, -half + 0.08 + w * (i + 0.5), 0.05, 0.3, w, (i + j) % 2 ? C.ink : C.paper);
    STRIPE.forEach((c, i) => g.box(0, 2.53 - i * 0.055, 0, 0.05, 0.055, half * 2 - 0.16, c));
    return hero(g.build("gantry", scene, vc(scene)));
}

/** A winning post for the far side of the lanes, with its board turned to the grandstand. */
export function buildPost(scene: Scene): Mesh {
    const g = new GeoBuilder();
    for (let i = 0; i < 8; i++) g.cylinder(0, i * 0.4, 0, 0.07, 0.07, (i + 1) * 0.4, i % 2 ? C.paper : C.red, 10);
    g.ellipsoid(0, 3.3, 0, 0.13, 0.13, 0.13, C.butter, 10, 7);
    g.cylinder(0, 0, 0, 0.26, 0.2, 0.1, C.ink, 12);
    for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) g.box(0.27 + i * 0.27, 2.2 + j * 0.27, 0, 0.27, 0.27, 0.05, (i + j) % 2 ? C.ink : C.paper);
    STRIPE.forEach((c, i) => g.box(0.945, 2.03 - i * 0.05, 0, 1.62, 0.05, 0.05, c));
    return hero(g.build("winningPost", scene, vc(scene)));
}

/** Strings of bunting on poles, along x. */
export function buildBunting(scene: Scene, x0: number, x1: number, z: number, high = 2.1): Mesh {
    const g = new GeoBuilder();
    const spans = Math.max(1, Math.round((x1 - x0) / 5.5));
    const w = (x1 - x0) / spans;
    const y = (k: number) => high - 0.95 * k * (1 - k);
    for (let s = 0; s <= spans; s++) g.cylinder(x0 + s * w, 0, z, 0.045, 0.035, high + 0.1, C.paper, 7);
    for (let s = 0; s < spans; s++) {
        const n = 11;
        for (let i = 0; i < n; i++) {
            const a = i / n, b = (i + 1) / n;
            const xa = x0 + (s + a) * w, xb = x0 + (s + b) * w;
            g.tube([xa, y(a), z], [xb, y(b), z], 0.012, C.ink, 0.012, 4);
            const c = STRIPE[(s * n + i) % 5];
            const from = g.indices.length;
            g.tri(g.vertex(xa + 0.04, y(a), z, c), g.vertex(xb - 0.04, y(b), z, c), g.vertex((xa + xb) / 2, (y(a) + y(b)) / 2 - 0.44, z + 0.05 * Math.sin(i), c));
            g.orient(() => [0, 0, 1], from);
        }
    }
    const m = g.build("bunting", scene, toonMaterial(scene, "propVC", { backFaceCulling: false }));
    m.isPickable = false;
    setInk(m, INK_WEIGHT.thin);
    return m;
}
