import { Color3, CreateCylinder, CreatePlane, CreateSphere, CreateTorus, DynamicTexture, Mesh, StandardMaterial, TransformNode, Vector3, type Scene } from "../engine/babylon";
import { INK_WEIGHT, PALETTE, setInk } from "../engine/look";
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
    return { ball, wire, handle };
}

/** Recurve bow lying in the XY plane (string along Y), origin at the grip. */
export function buildBow(scene: Scene): { bow: Mesh; stringTop: Mesh; stringBottom: Mesh } {
    const g = new GeoBuilder();
    const seg = 14;
    const pts: [number, number][] = [];
    for (let i = 0; i <= seg; i++) {
        const t = i / seg - 0.5;
        const y = t * 1.35;
        const x = -0.18 * Math.cos(t * Math.PI) + 0.05 * Math.pow(Math.abs(t * 2), 6);
        pts.push([x, y]);
    }
    for (let i = 0; i < seg; i++) {
        const [x0, y0] = pts[i];
        const [x1, y1] = pts[i + 1];
        const c: [number, number, number] = Math.abs(i - seg / 2) < 1.5 ? DARK : [0.894, 0.278, 0.184];
        g.box((x0 + x1) / 2, (y0 + y1) / 2, 0, 0.04, Math.hypot(x1 - x0, y1 - y0) + 0.01, 0.035, c);
    }
    const bow = hero(g.build("bow", scene, toonMaterial(scene, "propVC", {})));
    const smat = toonMaterial(scene, "string", { color: hex(PALETTE.paper), unlit: true });
    const mk = (name: string) => {
        const s = CreateCylinder(name, { diameter: 0.006, height: 1, tessellation: 3 }, scene);
        s.material = smat;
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
        [1.6, 0.45, PALETTE.bronze],
    ];
    for (const [x, hgt, c] of steps) {
        g.box(x, hgt / 2, 0, 1.55, hgt, 1.4, hex(PALETTE.paper));
        g.box(x, hgt - 0.04, 0, 1.6, 0.08, 1.45, hex(PALETTE.ink));
        // trim: the stripe wrapped round the step under the cap
        PALETTE.stripe.forEach((sc, i) => g.box(x, hgt - 0.1 - i * 0.032, 0, 1.565, 0.032, 1.415, hex(sc)));
        // plate for the numeral, ink-edged
        g.box(x, hgt / 2 - 0.04, 0.705, 0.66, Math.min(0.5, hgt - 0.3), 0.02, hex(PALETTE.ink));
        g.box(x, hgt / 2 - 0.04, 0.712, 0.6, Math.min(0.44, hgt - 0.36), 0.02, hex(c));
    }
    // base skirt in the five stripe bands
    PALETTE.stripe.forEach((c, i) => g.box(0, 0.012 + i * 0.012, 0, 6.2 - i * 0.12, 0.012, 2.6 - i * 0.05, hex(c)));
    const m = g.build("podiumMesh", scene, toonMaterial(scene, "propVC", {}));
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
        const size = Math.min(0.46, hgt - 0.32);
        const p = CreatePlane(`podiumNum${i}`, { size }, scene);
        p.material = mat;
        p.rotation.y = Math.PI;
        p.position.set(x, hgt / 2 - 0.04, 0.726);
        p.parent = root;
        p.metadata = { noInk: true };
    });
    return { root, heights: [1.0, 0.7, 0.45] };
}

/** Medal on a ribbon. */
export function buildMedal(scene: Scene, kind: "gold" | "silver" | "bronze"): Mesh {
    const col = kind === "gold" ? PALETTE.gold : kind === "silver" ? PALETTE.silver : PALETTE.bronze;
    const disc = CreateCylinder(`medal-${kind}`, { diameter: 0.13, height: 0.02, tessellation: 20 }, scene);
    disc.rotation.x = Math.PI / 2;
    disc.material = toonMaterial(scene, `medal-${kind}`, { color: hex(col), specular: new Color3(1, 1, 0.9), specularPower: 32, rim: 0.5, emissive: hex(col).scale(0.15) });
    const ribbon = new GeoBuilder();
    ribbon.box(0.05, 0.12, -0.01, 0.035, 0.22, 0.01, hex(PALETTE.vermilion));
    ribbon.box(-0.05, 0.12, -0.01, 0.035, 0.22, 0.01, hex(PALETTE.cobalt));
    const rm = ribbon.build("ribbon", scene, toonMaterial(scene, "propVC", {}));
    rm.parent = disc;
    rm.rotation.x = -Math.PI / 2;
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
