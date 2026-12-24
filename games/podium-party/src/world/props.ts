import { Color3, CreateCylinder, CreatePlane, CreateSphere, CreateTorus, DynamicTexture, Mesh, StandardMaterial, TransformNode, Vector3, type Scene } from "../engine/babylon";
import { INK_WEIGHT, PALETTE, setInk } from "../engine/look";
import { oneShader } from "../engine/ready";
import { toonMaterial } from "../engine/toon";
import { ClothWave } from "../engine/wave";
import { FONT_DISPLAY } from "./paint";
import { drawFlag, type Nation } from "../game/nations";
import { GeoBuilder, hex } from "./geo";

const WHITE: [number, number, number] = [0.965, 0.933, 0.863];
const DARK: [number, number, number] = [0.12, 0.1, 0.18];
const STEEL: [number, number, number] = [0.46, 0.44, 0.56];
const STEEL_LIGHT: [number, number, number] = [0.7, 0.68, 0.76];

/** Starting block: rail with two angled foot pads. Origin at the start line, facing +X. */
export function buildStartingBlock(scene: Scene): Mesh {
    const g = new GeoBuilder();
    g.box(-0.45, 0.03, 0, 0.8, 0.05, 0.12, STEEL);
    for (const [x, z] of [
        [-0.25, 0.1],
        [-0.6, -0.1],
    ]) {
        g.box(x, 0.11, z, 0.06, 0.18, 0.16, hex(PALETTE.vermilion));
        g.box(x - 0.06, 0.07, z, 0.12, 0.08, 0.16, STEEL_LIGHT);
    }
    return hero(g.build("block", scene, toonMaterial(scene, "propVC", {})));
}

/** Hero props (the thing the athlete holds, jumps or stands on) print at full ink weight. */
function hero<T extends Mesh>(m: T): T {
    setInk(m, INK_WEIGHT.hero);
    return m;
}

/** Hurdle: two legs with feet and a striped bar. Origin at the bar centre on the ground. */
export function buildHurdle(scene: Scene, height: number, width = 1.1): Mesh {
    const g = new GeoBuilder();
    const bar = 0.07;
    // bar: alternating white/black blocks
    const n = 6;
    for (let i = 0; i < n; i++) {
        const z = -width / 2 + (width / n) * (i + 0.5);
        g.box(0, height - bar / 2, z, 0.03, bar, width / n, i % 2 ? DARK : WHITE);
    }
    for (const s of [-1, 1]) {
        const z = (s * width) / 2;
        g.box(0, height / 2, z, 0.035, height, 0.035, STEEL_LIGHT);
        g.box(-0.3, 0.02, z, 0.7, 0.04, 0.05, STEEL);
    }
    return hero(g.build("hurdle", scene, toonMaterial(scene, "propVC", {})));
}

/** Relay baton standing along +Y, origin in the middle: a team's colour between two pale ends. */
export function buildBaton(scene: Scene, tint: string): Mesh {
    const g = new GeoBuilder();
    const n = 8;
    const r = 0.03;
    const at = [-0.19, -0.1, 0.1, 0.19];
    const col = [WHITE, hex(tint), WHITE] as const;
    for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const b = ((i + 1) / n) * Math.PI * 2;
        for (let k = 0; k < 3; k++) {
            const c = col[k];
            const v = (ang: number, y: number) => g.vertex(Math.cos(ang) * r, y, Math.sin(ang) * r, c);
            g.quad(v(a, at[k]), v(b, at[k]), v(b, at[k + 1]), v(a, at[k + 1]));
        }
        for (const y of [at[0], at[3]]) g.tri(g.vertex(0, y, 0, DARK), g.vertex(Math.cos(a) * r, y, Math.sin(a) * r, DARK), g.vertex(Math.cos(b) * r, y, Math.sin(b) * r, DARK));
    }
    g.orient((x, y, z) => (Math.abs(y) > 0.189 && Math.hypot(x, z) < r * 0.9 ? [0, Math.sign(y), 0] : [x, 0, z]));
    return hero(g.build("baton", scene, toonMaterial(scene, "propVC", {})));
}

/** Javelin pointing along +X, origin at the grip. */
export function buildJavelin(scene: Scene): Mesh {
    const g = new GeoBuilder();
    const len = 2.6;
    const seg = 6;
    const r = 0.022;
    const shaft = (x0: number, x1: number, r0: number, r1: number, c: [number, number, number]) => {
        const base = g.vertexCount;
        for (const [x, rr] of [
            [x0, r0],
            [x1, r1],
        ]) {
            for (let i = 0; i < seg; i++) {
                const a = (i / seg) * Math.PI * 2;
                g.vertex(x, Math.cos(a) * rr, Math.sin(a) * rr, c);
            }
        }
        for (let i = 0; i < seg; i++) {
            const n = (i + 1) % seg;
            g.quad(base + i, base + seg + i, base + seg + n, base + n);
        }
    };
    shaft(-len * 0.45, len * 0.45, r * 0.7, r, WHITE);
    shaft(-0.12, 0.14, r * 1.5, r * 1.5, [0.894, 0.278, 0.184]);
    shaft(len * 0.45, len * 0.55, r, 0.001, STEEL);
    shaft(-len * 0.55, -len * 0.45, 0.001, r * 0.7, STEEL);
    g.orient((_x, y, z) => [0, y, z]);
    return hero(g.build("javelin", scene, toonMaterial(scene, "propVC", {})));
}

/** Hammer: steel ball on a wire with a handle. Returns parts so the wire can stretch. */
export function buildHammer(scene: Scene): { ball: Mesh; wire: Mesh; handle: Mesh } {
    const ball = CreateSphere("hammerBall", { diameter: 0.24, segments: 12 }, scene);
    ball.material = toonMaterial(scene, "hammerBall", { color: hex("#4a4560"), specular: new Color3(0.9, 0.9, 0.9), specularPower: 40, rim: 0.25 });
    const wire = CreateCylinder("hammerWire", { diameter: 0.015, height: 1, tessellation: 4 }, scene);
    wire.material = toonMaterial(scene, "wire", { color: hex("#cfc8d8"), rim: 0 });
    const handle = CreateTorus("hammerHandle", { diameter: 0.12, thickness: 0.025, tessellation: 12 }, scene);
    handle.material = toonMaterial(scene, "hammerHandle", { color: hex(PALETTE.butter) });
    hero(ball);
    hero(handle);
    setInk(wire, INK_WEIGHT.light);
    oneShader(wire);
    return { ball, wire, handle };
}

/** Recurve bow lying in the XY plane (string along Y), origin at the grip. */
export function buildBow(scene: Scene): { bow: Mesh; stringTop: Mesh; stringBottom: Mesh } {
    const g = new GeoBuilder();
    // One section carried along the bow's own curve: a stout dark riser, limbs that thin and flatten
    // as they go, and tips that turn back toward the target. (The string meets them at y = ±0.675.)
    const SEG = 44;
    const at = (t: number): [number, number] => [-0.18 * Math.cos(t * Math.PI) + 0.05 * Math.pow(Math.abs(t * 2), 6), t * 1.35];
    const RED: [number, number, number] = [0.894, 0.278, 0.184];
    const PAPER: [number, number, number] = [0.968, 0.93, 0.835];
    const BUTTER: [number, number, number] = [0.98, 0.76, 0.23];
    const paint = (k: number) => (k < 0.075 ? BUTTER : k < 0.24 ? DARK : k < 0.27 ? PAPER : k > 0.955 ? DARK : RED);
    const rings: number[][] = [];
    const from = g.indices.length;
    for (let i = 0; i <= SEG; i++) {
        const t = i / SEG - 0.5;
        const [x, y] = at(t);
        const [xa, ya] = at(t - 0.004);
        const [xb, yb] = at(t + 0.004);
        const len = Math.hypot(xb - xa, yb - ya);
        // across the curve, in the plane of the bow
        const nx = (yb - ya) / len;
        const ny = -(xb - xa) / len;
        const k = Math.abs(t * 2);
        const riser = k < 0.24 ? 1 : 0;
        const thick = riser ? 0.024 - 0.007 * Math.cos((k / 0.24) * Math.PI * 2) * (k < 0.12 ? 1 : 0.4) : 0.0135 - 0.0062 * ((k - 0.24) / 0.76);
        const deep = riser ? 0.021 : 0.027 - 0.013 * ((k - 0.24) / 0.76);
        // each colour starts on an edge of its own, so the paint has a line and not a blend
        for (const c of i === 0 || i === SEG ? [paint(k)] : [paint(Math.abs((t - 0.5 / SEG) * 2)), paint(Math.abs((t + 0.5 / SEG) * 2))]) {
            rings.push([[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([a, b]) => g.vertex(x + nx * thick * a, y + ny * thick * a, deep * b, c)));
        }
    }
    for (let i = 0; i < rings.length - 1; i += 2) for (let q = 0; q < 4; q++) g.quad(rings[i][q], rings[i][(q + 1) % 4], rings[i + 1][(q + 1) % 4], rings[i + 1][q]);
    for (const r of [rings[0], rings[rings.length - 1]]) g.quad(r[0], r[1], r[2], r[3]);
    // outward from the nearest point of the curve
    g.orient((x, y, z) => {
        const [cx] = at(Math.max(-0.5, Math.min(0.5, y / 1.35)));
        return [x - cx, Math.abs(y) > 0.674 ? y * 0.2 : 0, z];
    }, from);
    // the stabiliser out in front, and the sight above the hand
    const [rx] = at(0);
    g.tube([rx - 0.02, -0.075, 0], [rx - 0.46, -0.095, 0], 0.0075, new Color3(...DARK), 0.006, 6);
    g.tube([rx - 0.44, -0.094, 0], [rx - 0.5, -0.097, 0], 0.019, new Color3(...BUTTER), 0.019, 8);
    g.box(rx - 0.05, 0.13, 0.02, 0.075, 0.012, 0.012, DARK);
    g.box(rx - 0.085, 0.13, 0.03, 0.01, 0.05, 0.028, RED);
    const bow = hero(g.build("bow", scene, toonMaterial(scene, "propVC", {})));
    const smat = toonMaterial(scene, "string", { color: hex(PALETTE.paper), unlit: true });
    const mk = (name: string) => {
        const s = CreateCylinder(name, { diameter: 0.006, height: 1, tessellation: 3 }, scene);
        s.material = smat;
        oneShader(s);
        return s;
    };
    return { bow, stringTop: mk("stringTop"), stringBottom: mk("stringBottom") };
}

/** Arrow pointing along +X, origin at the nock. */
export function buildArrow(scene: Scene): Mesh {
    const g = new GeoBuilder();
    g.box(0.36, 0, 0, 0.72, 0.012, 0.012, [0.85, 0.7, 0.45]);
    g.box(0.74, 0, 0, 0.05, 0.02, 0.02, STEEL);
    g.box(0.06, 0.02, 0, 0.1, 0.035, 0.004, hex(PALETTE.vermilion));
    g.box(0.06, -0.012, 0.016, 0.1, 0.004, 0.03, hex(PALETTE.butter));
    g.box(0.06, -0.012, -0.016, 0.1, 0.004, 0.03, hex(PALETTE.butter));
    return hero(g.build("arrow", scene, toonMaterial(scene, "propVC", {})));
}

/**
 * Archery target: a 122 cm FITA face on a straw boss. The face is printed flat (unlit, out of the
 * sun shade and the ambient occlusion) so its rings keep their true colours from 70 m away, in
 * sun or shade, with bold ink rings between the scoring zones.
 */
export function buildTarget(scene: Scene): TransformNode {
    const root = new TransformNode("target", scene);
    const tex = new DynamicTexture("targetFace", { width: 512, height: 512 }, scene, true);
    const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
    ctx.clearRect(0, 0, 512, 512);
    const P = PALETTE;
    const colors = [P.paper, P.paper, P.ink, P.ink, P.cobalt, P.cobalt, P.vermilion, P.vermilion, P.butter, P.butter];
    // paper square behind the round face (the face is pinned to the boss)
    ctx.fillStyle = "#efe3c4";
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 10; i++) {
        const r = 252 * (1 - i / 10);
        ctx.beginPath();
        ctx.arc(256, 256, r, 0, Math.PI * 2);
        ctx.fillStyle = colors[i];
        ctx.fill();
        // colour changes get a heavy line, the inner line of each colour a fine one
        ctx.lineWidth = i % 2 === 0 ? 5 : 2.5;
        ctx.strokeStyle = i === 2 || i === 3 ? P.paper : P.ink;
        ctx.stroke();
    }
    // the X ring and the centre cross
    ctx.beginPath();
    ctx.arc(256, 256, 12.6, 0, Math.PI * 2);
    ctx.lineWidth = 2;
    ctx.strokeStyle = P.ink;
    ctx.stroke();
    ctx.fillStyle = P.ink;
    ctx.fillRect(254, 250, 4, 12);
    ctx.fillRect(250, 254, 12, 4);
    tex.update(true);
    tex.anisotropicFilteringLevel = 8;
    const face = CreatePlane("targetFace", { size: 1.22 }, scene);
    const mat = new StandardMaterial("targetMat", scene);
    mat.diffuseTexture = tex;
    mat.disableLighting = true;
    mat.emissiveColor = new Color3(1, 1, 1);
    mat.specularColor = new Color3(0, 0, 0);
    face.material = mat;
    face.parent = root;
    face.position.z = 0.12;
    face.rotation.y = Math.PI; // plane front faces local +Z (out of the boss)
    face.metadata = { inkWeight: INK_WEIGHT.hero, noAO: true };
    face.receiveShadows = false;
    // straw boss + stand: kept out of the shade crush too, so the face never sits in a black box
    const g = new GeoBuilder();
    g.box(0, 0, 0, 1.3, 1.3, 0.22, hex("#d8bb78"));
    g.box(0, -0.95, -0.35, 0.08, 1.4, 0.08, hex("#8b5a2b"));
    g.box(0.5, -0.9, 0.2, 0.08, 1.2, 0.08, hex("#8b5a2b"));
    g.box(-0.5, -0.9, 0.2, 0.08, 1.2, 0.08, hex("#8b5a2b"));
    const boss = g.build("boss", scene, toonMaterial(scene, "targetBoss", { sunShade: false, halftone: 0.2, threshold: 0.12 }));
    boss.parent = root;
    boss.metadata = { inkWeight: INK_WEIGHT.hero, noAO: true };
    return root;
}

/**
 * Three-step podium: paper blocks with a 1970s trim (the five stripe bands round the top of each
 * step, an ink cap) and big numerals on metal plates, readable from the stands and the cameras.
 */
export function buildPodium(scene: Scene): { root: TransformNode; heights: [number, number, number] } {
    const root = new TransformNode("podium", scene);
    const g = new GeoBuilder();
    // the game's own mark: a 2-1-3 podium in paper and ink with metal plates
    const steps: [number, number, string][] = [
        [0, 1.0, PALETTE.gold],
        [-1.6, 0.7, PALETTE.silver],
        // tall enough that the 3 plate reads from the wide shot
        [1.6, 0.55, PALETTE.bronze],
    ];
    for (const [x, hgt, c] of steps) {
        g.box(x, hgt / 2, 0, 1.55, hgt, 1.4, hex(PALETTE.ink));
        // Fluted enamel side panels, brass edge and a recessed foot.
        for (const side of [-1, 1]) {
            for (let j = 0; j < 7; j++) {
                const sideX = side * (0.36 + 0.062 * j);
                g.box(x + sideX, hgt / 2 - 0.07, 0.707, 0.056, hgt - 0.275, 0.03, hex(j === 6 ? c : PALETTE.paper));
            }
        }
        g.box(x, hgt + 0.005, 0, 1.51, 0.01, 1.36, hex(c));
        g.box(x, hgt + 0.012, 0, 1.43, 0.008, 1.28, hex(PALETTE.paper));
        g.box(x, hgt - 0.04, 0, 1.6, 0.08, 1.45, hex(PALETTE.ink));
        // trim: the stripe wrapped round the step under the cap
        PALETTE.stripe.forEach((sc, i) => g.box(x, hgt - 0.1 - i * 0.032, 0, 1.565, 0.032, 1.415, hex(sc)));
        // plate for the numeral, ink-edged
        g.box(x, hgt / 2 - 0.072, 0.705, 0.66, Math.min(0.6, hgt - 0.27), 0.02, hex(PALETTE.ink));
        g.box(x, hgt / 2 - 0.072, 0.712, 0.6, Math.min(0.55, hgt - 0.3), 0.02, hex(c));
    }
    // base skirt in the five stripe bands
    PALETTE.stripe.forEach((c, i) => g.box(0, 0.012 + i * 0.012, 0, 6.2 - i * 0.12, 0.012, 2.6 - i * 0.05, hex(c)));
    const m = g.build("podiumMesh", scene, toonMaterial(scene, "podiumEnamel", { rim: 0.15 }));
    m.parent = root;
    hero(m);
    // numerals, printed flat on the plates (planes face -Z in a right-handed scene: flip them)
    steps.forEach(([x, hgt], i) => {
        const tex = new DynamicTexture(`podiumNum${i}`, { width: 128, height: 128 }, scene, true);
        const c = tex.getContext() as unknown as CanvasRenderingContext2D;
        c.clearRect(0, 0, 128, 128);
        c.font = `italic 900 118px ${FONT_DISPLAY}`;
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.lineWidth = 10;
        c.strokeStyle = PALETTE.paper;
        c.strokeText(String(i + 1), 66, 70);
        c.fillStyle = PALETTE.ink;
        c.fillText(String(i + 1), 66, 70);
        tex.hasAlpha = true;
        tex.wrapU = 1;
        tex.uScale = -1;
        tex.update(true);
        const mat = new StandardMaterial(`podiumNumMat${i}`, scene);
        mat.diffuseTexture = tex;
        mat.useAlphaFromDiffuseTexture = true;
        mat.transparencyMode = 1;
        mat.alphaCutOff = 0.4;
        mat.disableLighting = true;
        mat.emissiveColor = new Color3(1, 1, 1);
        const size = Math.min(0.55, hgt - 0.28);
        const p = CreatePlane(`podiumNum${i}`, { size }, scene);
        p.material = mat;
        p.rotation.y = Math.PI;
        p.position.set(x, hgt / 2 - 0.072, 0.726);
        p.parent = root;
        p.metadata = { noInk: true };
    });
    return { root, heights: [1.0, 0.7, 0.55] };
}

/** Medal on a ribbon. */
export function buildMedal(scene: Scene, kind: "gold" | "silver" | "bronze"): Mesh {
    const metal = hex(PALETTE[kind]);
    const glint = Color3.Lerp(metal, hex("#ffffec"), 0.62);
    const g = new GeoBuilder();
    // A stepped milled edge and embossed sunburst. The medal's front faces local +Y.
    g.cylinder(0, -0.007, 0, 0.078, 0.078, 0.009, metal, 40);
    g.cylinder(0, 0.009, 0, 0.078, 0.075, 0.012, glint, 40);
    g.cylinder(0, 0.012, 0, 0.068, 0.068, 0.013, metal.scale(0.66), 40);
    g.cylinder(0, 0.013, 0, 0.034, 0.031, 0.017, glint, 24);
    for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const x = Math.cos(a), z = Math.sin(a);
        g.tube([x * 0.042, 0.014, z * 0.042], [x * 0.058, 0.014, z * 0.058], 0.005, glint, 0.004);
    }
    for (const side of [-1, 1]) {
        // The lanyard angles back over the collar as it rises.
        g.tube([0, 0, -0.043], [0.107 * side, -0.075, -0.22], 0.022, hex(side > 0 ? PALETTE.cobalt : PALETTE.vermilion));
        g.tube([0, 0.019, -0.043], [0.107 * side, -0.056, -0.22], 0.005, glint);
    }
    const disc = g.build(`medal-${kind}`, scene, toonMaterial(scene, "medalMetal", { character: true, gloss: 0.32, glossPower: 14, rim: 0.15 }));
    disc.metadata = { inkWeight: INK_WEIGHT.hairline, noAO: true };
    return disc;
}

/** Flag with a pole; the flag plane uses a canvas texture of the nation. */
export function buildFlagPole(scene: Scene, nation: Nation, poleHeight = 6): { root: TransformNode; flag: Mesh } {
    const root = new TransformNode("flagpole", scene);
    const pole = CreateCylinder("pole", { diameter: 0.08, height: poleHeight, tessellation: 8 }, scene);
    pole.position.y = poleHeight / 2;
    pole.material = toonMaterial(scene, "steel", { color: hex("#5d5874") });
    pole.parent = root;
    const tex = new DynamicTexture(`flag-${nation.code}`, { width: 192, height: 128 }, scene, true);
    const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
    drawFlag(ctx, nation, 0, 0, 192, 128);
    tex.update(true);
    // a subdivided cloth (uv.x runs hoist -> fly) so the wave can travel along it
    const cloth = new GeoBuilder();
    const nx = 14;
    const ny = 4;
    const W = 1.5;
    const H = 1.0;
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) cloth.vertex((i / nx) * W, (j / ny - 0.5) * H, 0, [1, 1, 1], i / nx, j / ny);
    for (let j = 0; j < ny; j++)
        for (let i = 0; i < nx; i++) {
            const a = j * (nx + 1) + i;
            cloth.quad(a, a + 1, a + nx + 2, a + nx + 1);
        }
    const mat = new StandardMaterial(`flagMat-${nation.code}`, scene);
    mat.diffuseTexture = tex;
    mat.emissiveColor = new Color3(0.45, 0.45, 0.45);
    mat.specularColor = new Color3(0, 0, 0);
    mat.backFaceCulling = false;
    new ClothWave(mat, 0.14, poleHeight * 1.7);
    const flag = cloth.build(`flag-${nation.code}`, scene, mat);
    flag.hasVertexAlpha = false;
    flag.parent = root;
    flag.position.set(0.04, 1, 0);
    flag.metadata = { inkWeight: INK_WEIGHT.light };
    return { root, flag };
}

/** A wind cloth: a grid (uv.x runs hoist -> fly) tapering toward the fly, origin at the hoist. */
function windCloth(scene: Scene, name: string, w: number, ht: number, taper: number, print: (ctx: CanvasRenderingContext2D) => void, amp: number, phase: number): { mesh: Mesh; wave: ClothWave } {
    const g = new GeoBuilder();
    const nx = 10;
    const ny = 2;
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) g.vertex((i / nx) * w, (j / ny - 0.5) * ht * (1 - taper * (i / nx)), 0, [1, 1, 1], i / nx, j / ny);
    for (let j = 0; j < ny; j++)
        for (let i = 0; i < nx; i++) {
            const a = j * (nx + 1) + i;
            g.quad(a, a + 1, a + nx + 2, a + nx + 1);
        }
    const tex = new DynamicTexture(`${name}Print`, { width: 64, height: 32 }, scene, false);
    print(tex.getContext() as unknown as CanvasRenderingContext2D);
    tex.update();
    const mat = new StandardMaterial(`${name}Mat`, scene);
    mat.diffuseTexture = tex;
    mat.emissiveColor = new Color3(0.5, 0.5, 0.5);
    mat.specularColor = new Color3(0, 0, 0);
    mat.backFaceCulling = false;
    const wave = new ClothWave(mat, amp, phase);
    const mesh = g.build(name, scene, mat);
    mesh.hasVertexAlpha = false;
    return { mesh, wave };
}

/**
 * Archery range wind flags: butter pennants with a vermilion fly on thin ink poles
 * (on the target stands and down both sides of the range), and a ribbon tied to the bow's upper
 * limb. `set` streams them downwind: they swing round with the wind, stand out and snap harder
 * in a strong one and droop on the pole in light air, so the wind reads through the scope.
 */
export class WindFlags {
    /** Place this at the bow's upper limb every frame. */
    public readonly ribbonRoot: TransformNode;
    private readonly _roots: TransformNode[] = [];
    private readonly _poles: Mesh[] = [];
    private readonly _cloths: { mesh: Mesh; wave: ClothWave; droop: number; amp: number }[] = [];

    constructor(scene: Scene, spots: { x: number; z: number; h: number; scale?: number }[]) {
        const pennant = (ctx: CanvasRenderingContext2D) => {
            // range yellow with a vermilion fly, so the tip's swing reads at 70 m
            ctx.fillStyle = PALETTE.butter;
            ctx.fillRect(0, 0, 64, 32);
            ctx.fillStyle = PALETTE.vermilion;
            ctx.fillRect(44, 0, 20, 32);
        };
        const poleMat = toonMaterial(scene, "windPole", { color: hex(PALETTE.ink) });
        spots.forEach((s, i) => {
            const root = new TransformNode(`windFlag${i}`, scene);
            root.position.set(s.x, 0, s.z);
            const k = s.scale ?? 1;
            const pole = CreateCylinder(`windPole${i}`, { diameter: 0.04 * k, height: s.h, tessellation: 6 }, scene);
            pole.material = poleMat;
            pole.position.set(s.x, s.h / 2, s.z);
            pole.metadata = { inkWeight: INK_WEIGHT.light };
            const c = windCloth(scene, `windFlag${i}`, 0.75 * k, 0.4 * k, 0.75, pennant, 0.06, i * 1.9);
            c.mesh.parent = root;
            c.mesh.position.y = s.h - 0.22 * k;
            c.mesh.metadata = { inkWeight: INK_WEIGHT.light };
            this._roots.push(root);
            this._poles.push(pole);
            this._cloths.push({ mesh: c.mesh, wave: c.wave, droop: 1.15, amp: 0.07 * k });
        });
        // the bow's tell-tale: a long thin vermilion ribbon, light enough to lift in any air
        this.ribbonRoot = new TransformNode("bowRibbon", scene);
        const r = windCloth(scene, "bowRibbon", 0.42, 0.05, 0.3, (ctx) => {
            ctx.fillStyle = PALETTE.vermilion;
            ctx.fillRect(0, 0, 64, 32);
        }, 0.03, 0.7);
        r.mesh.parent = this.ribbonRoot;
        r.mesh.metadata = { inkWeight: INK_WEIGHT.thin };
        this._roots.push(this.ribbonRoot);
        this._cloths.push({ mesh: r.mesh, wave: r.wave, droop: 1.05, amp: 0.03 });
    }

    /** Stream downwind: (dx, dz) is the wind in world metres/second along the ground. */
    public set(dx: number, dz: number): void {
        const yaw = Math.atan2(-dz, dx);
        const speed = Math.hypot(dx, dz);
        const stand = Math.min(1, speed / 4);
        for (const n of this._roots) n.rotation.y = yaw;
        for (const c of this._cloths) {
            c.mesh.rotation.z = -c.droop * (1 - stand) - 0.08;
            c.wave.amplitude = c.amp * (0.35 + 1.1 * stand);
        }
    }

    public dispose(): void {
        for (const c of this._cloths) c.mesh.dispose(false, true);
        for (const m of this._poles) m.dispose();
        for (const n of this._roots) n.dispose();
    }
}
