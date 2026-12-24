import { Color3, DynamicTexture, Matrix, Mesh, Quaternion, Texture, TransformNode, Vector3, type Scene } from "../engine/babylon";
import { PALETTE } from "../engine/look";
import { toonMaterial } from "../engine/toon";
import { ClothWave } from "../engine/wave";
import { GeoBuilder, hex } from "./geo";
import { blazer, marshalHead, pressVest, standingLegs, C } from "./meetCrew";
import type { FacePlugin } from "../engine/face";
import { EVENTS_LAYOUT, TRACK } from "./layout";

interface PressPosition {
    x: number;
    z: number;
    yaw: number;
    scale: number;
    lens?: Vector3;
}

/** One set of legs, two long-lens operators and a standing reporter, each batched by pose. */
function stampPress(mesh: Mesh, at: PressPosition[], moving: boolean): void {
    const mats = new Float32Array(at.length * 16);
    const m = new Matrix();
    const q = new Quaternion();
    const pos = new Vector3();
    const scale = new Vector3();
    const tip = new Vector3(0, 0.983, 0.78);
    const scene = mesh.getScene();
    const place = () => {
        const camera = scene.activeCamera;
        // Small individual adjustments on the long shot, then pan with the finish camera.
        const race = camera && camera.position.z > TRACK.radius - 12 && camera.position.y < 7;
        const pan = race ? Math.max(-0.17, Math.min(0.42, (camera.position.x - TRACK.finishX + 6) * 0.034)) : 0;
        for (let i = 0; i < at.length; i++) {
            const p = at[i];
            const yaw = p.yaw + (moving ? pan + 0.079 * Math.sin(ClothWave.time * (1.3 + 0.24 * i) + p.x * 2.73) : 0);
            Quaternion.RotationYawPitchRollToRef(yaw, 0, 0, q);
            Matrix.ComposeToRef(scale.setAll(p.scale), q, pos.set(p.x, 0, p.z), m);
            m.copyToArray(mats, i * 16);
            if (moving && p.lens) Vector3.TransformCoordinatesToRef(tip, m, p.lens);
        }
    };
    place();
    mesh.thinInstanceSetBuffer("matrix", mats, 16, !moving);
    mesh.receiveShadows = true;
    if (moving) {
        const observer = scene.onBeforeRenderObservable.add(() => {
            if (!mesh.isEnabled()) return;
            place();
            mesh.thinInstanceBufferUpdated("matrix");
        });
        mesh.onDisposeObservable.addOnce(() => scene.onBeforeRenderObservable.remove(observer));
    }
}

/** Silver prism housing, leatherette grip, focus rings and a glint in the coated glass. */
function cameraBody(g: GeoBuilder, y: number, raised: boolean): void {
    const z = raised ? 0.306 : 0.245;
    const end = raised ? 0.762 : 0.438;
    const alloy = hex("#aeb2c1");
    g.box(0, y, z, 0.332, 0.191, 0.155, C.ink);
    g.box(0, y + 0.076, z, 0.337, 0.046, 0.159, alloy);
    g.box(0, y + 0.113, z, 0.132, 0.063, 0.118, C.navy);
    g.box(0.098, y + 0.095, z, 0.053, 0.037, 0.055, C.ink);
    g.box(-0.137, y + 0.036, z + 0.079, 0.035, 0.02, 0.009, C.red);
    const ring = (from: number, to: number, r: number, c: Color3, r2 = r) => g.tube([0, y, from], [0, y, to], r, c, r2, 14);
    ring(z + 0.07, end - 0.022, 0.075, raised ? C.bone : C.navy);
    ring(z + 0.074, z + 0.114, 0.081, C.ink);
    if (raised) {
        ring(0.509, 0.566, 0.08, C.navy);
        ring(0.58, 0.599, 0.079, C.red);
        ring(0.634, 0.676, 0.076, C.ink, 0.094);
        ring(0.676, end, 0.094, C.ink);
    }
    ring(end - 0.03, end, 0.082, alloy);
    g.ellipsoid(0, y, end - 0.003, 0.087, 0.087, 0.015, C.ink, 14, 6);
    g.ellipsoid(0, y, end + 0.009, 0.069, 0.069, 0.011, hex("#254a68"), 12, 6);
    g.ellipsoid(-0.018, y + 0.026, end + 0.017, 0.028, 0.019, 0.006, hex("#91d5cf"), 8, 4);
    g.ellipsoid(-0.033, y + 0.023, end + 0.022, 0.012, 0.013, 0.006, C.white, 8, 4);
}

function pressOperator(g: GeoBuilder, variant: number): void {
    const raised = variant !== 2;
    const h = raised ? 1.012 : 1.409;
    const shoulder = h - 0.29;
    const skin = hex(["#e2a279", "#975633", "#dea27c"][variant]);
    const hair = hex(["#3e241d", "#241c29", "#773e2d"][variant]);
    const shirt = [C.tangerine, C.teal, C.red][variant];
    const hat = [C.cobalt, C.butter, C.straw][variant];
    pressVest(g, shoulder, shirt, skin);
    g.ellipsoid(0, h, 0, 0.239, 0.222, 0.233, skin, 18, 12);
    g.ellipsoid(0, h + 0.039, -0.084, 0.245, 0.196, 0.194, hair, 16, 10);
    for (const side of [-1, 1]) {
        g.ellipsoid(side * 0.228, h - 0.028, 0, 0.044, 0.046, 0.038, skin, 8, 5);
        g.ellipsoid(side * 0.214, h + 0.04, 0.065, 0.034, 0.086, 0.05, hair, 8, 5);
    }
    if (variant === 0) {
        // A backwards cap clears the viewfinder.
        g.ellipsoid(0, h + 0.127, -0.014, 0.253, 0.143, 0.249, hat, 16, 8);
        g.ellipsoid(0, h + 0.109, -0.213, 0.196, 0.024, 0.176, C.navy, 12, 5);
        g.cylinder(0, h + 0.077, -0.014, 0.246, 0.254, h + 0.114, C.navy, 16);
        g.box(0, h + 0.095, 0.236, 0.083, 0.035, 0.013, C.butter);
        g.ellipsoid(0, h + 0.267, -0.014, 0.026, 0.017, 0.026, C.butter, 8, 4);
    } else {
        g.cylinder(0, h + 0.135, -0.01, 0.245, 0.214, h + 0.277, hat, 16);
        g.ellipsoid(0, h + 0.125, -0.01, 0.306, 0.027, 0.303, hat, 16, 5);
        g.cylinder(0, h + 0.156, -0.01, 0.245, 0.233, h + 0.208, C.navy, 16);
        g.cylinder(0, h + 0.174, -0.01, 0.244, 0.241, h + 0.186, C.red, 16);
    }
    if (!raised) {
        for (const side of [-1, 1]) {
            g.ellipsoid(side * 0.085, h, 0.214, 0.071, 0.052, 0.028, C.ink, 12, 7);
            g.ellipsoid(side * 0.085, h + 0.011, 0.232, 0.052, 0.029, 0.014, hex("#405374"), 10, 5);
            g.ellipsoid(side * 0.085 - 0.017, h + 0.021, 0.246, 0.014, 0.009, 0.004, C.bone, 8, 4);
        }
        g.box(0, h + 0.017, 0.237, 0.097, 0.019, 0.015, C.ink);
        g.ellipsoid(0, h - 0.049, 0.227, 0.029, 0.023, 0.029, skin, 9, 6);
        g.ellipsoid(0, h - 0.104, 0.201, 0.041, 0.009, 0.012, C.ink, 8, 4);
    }
    cameraBody(g, raised ? 0.983 : 0.962, raised);
    for (const side of [-1, 1]) {
        const cradle = raised && side < 0;
        const elbow: [number, number, number] = [side * 0.229, shoulder - (raised ? 0.037 : 0.184), raised ? 0.239 : 0.113];
        const hand: [number, number, number] = cradle ? [-0.043, 0.904, 0.479] : [side * 0.159, raised ? 0.964 : 0.928, raised ? 0.315 : 0.253];
        g.tube([side * 0.102, shoulder + 0.035, 0.105], [side * 0.12, raised ? shoulder - 0.192 : 0.944, raised ? 0.176 : 0.235], 0.018, C.ink);
        if (raised) g.tube([side * 0.12, shoulder - 0.192, 0.176], [side * 0.129, 0.943, 0.273], 0.016, C.ink);
        g.ellipsoid(side * 0.19, shoulder, 0, 0.082, 0.079, 0.083, shirt, 10, 6);
        g.tube([side * 0.19, shoulder, 0], elbow, 0.081, shirt, 0.064, 8);
        g.ellipsoid(...elbow, 0.063, 0.063, 0.063, skin, 9, 6);
        g.tube(elbow, hand, 0.062, skin, 0.044, 9);
        g.ellipsoid(...hand, 0.063, 0.06, 0.07, skin, 10, 6);
    }
}

/** A soft contact patch under the knees and feet, including when shadows are off. */
function contactShadow(scene: Scene): Mesh {
    const g = new GeoBuilder();
    const center = g.vertex(0, 0.012, 0);
    for (let i = 0; i <= 20; i++) {
        const a = (i / 20) * 2 * Math.PI;
        const x = 0.432 * Math.cos(a);
        const z = 0.575 * Math.sin(a);
        const k = g.vertex(x * 0.43, 0.012, z * 0.43);
        g.colors[k * 4 + 3] = 0.87;
        g.vertex(x, 0.012, z);
        g.colors[(k + 1) * 4 + 3] = 0;
        if (i) {
            g.tri(center, k, k - 2);
            g.quad(k - 2, k, k + 1, k - 1);
        }
    }
    const mat = toonMaterial(scene, "crewShadow", { color: C.ink, unlit: true, alpha: 0.43 });
    const shadow = g.build("crewContact", scene, mat);
    shadow.metadata = { noInk: true };
    shadow.hasVertexAlpha = true;
    return shadow;
}

/** The seven long lenses pivot independently, with a second rank watching for the winner. */
export function buildPress(scene: Scene): { meshes: Mesh[]; lenses: Vector3[] } {
    const material = toonMaterial(scene, "photographers", { character: true, rim: 0.09, gloss: 0.07, halftone: 0.25 });
    const meshes: Mesh[] = [];
    const lenses: Vector3[] = [];
    const rows: PressPosition[][] = [[], [], []];
    for (let i = 0; i < 7; i++) {
        const lens = new Vector3();
        lenses.push(lens);
        rows[i % 2].push({
            x: TRACK.finishX + 3 + i * 0.95 + (i % 2) * 0.15,
            z: TRACK.radius - 1.9 - (i % 3) * 0.55,
            yaw: -Math.PI / 2 + 0.46 + (i % 3) * 0.117,
            scale: 0.93 + (i % 3) * 0.068,
            lens,
        });
    }
    for (let i = 0; i < 3; i++) {
        rows[2].push({ x: TRACK.finishX + 3.55 + i * 2.36, z: TRACK.radius - 3.96 - (i % 2) * 0.35, yaw: -Math.PI / 2 + 0.6 + i * 0.12, scale: 1.04 - i * 0.053 });
    }
    const legs = new GeoBuilder();
    legs.ellipsoid(0, 0.37, -0.02, 0.195, 0.114, 0.151, C.navy, 12, 8);
    legs.tube([0.097, 0.33, 0], [0.126, 0.317, 0.31], 0.092, C.navy, 0.08, 10);
    legs.ellipsoid(0.126, 0.317, 0.31, 0.082, 0.079, 0.082, C.navy, 10, 6);
    legs.tube([0.126, 0.317, 0.31], [0.115, 0.07, 0.325], 0.082, C.navy, 0.067, 10);
    legs.ellipsoid(0.114, 0.052, 0.37, 0.081, 0.053, 0.136, C.ink, 10, 6);
    legs.tube([-0.1, 0.37, 0], [-0.137, 0.082, 0], 0.09, C.navy, 0.081, 10);
    legs.ellipsoid(-0.137, 0.082, 0, 0.079, 0.082, 0.083, C.navy, 10, 6);
    legs.tube([-0.137, 0.082, 0], [-0.145, 0.076, -0.305], 0.081, C.navy, 0.065, 10);
    legs.ellipsoid(-0.145, 0.104, -0.325, 0.075, 0.117, 0.063, C.ink, 10, 6);
    const rear = new GeoBuilder();
    standingLegs(rear, C.navy);
    const lower = legs.build("pressKneeling", scene, material);
    const back = rear.build("pressStanding", scene, material);
    stampPress(lower, rows[0].concat(rows[1]), false);
    stampPress(back, rows[2], false);
    const shadow = contactShadow(scene);
    stampPress(shadow, rows.flat(), false);
    shadow.receiveShadows = false;
    meshes.push(lower, back, shadow);
    rows.forEach((row, i) => {
        const g = new GeoBuilder();
        pressOperator(g, i);
        const mesh = g.build("pressOperator" + i, scene, material);
        stampPress(mesh, row, true);
        meshes.push(mesh);
    });
    return { meshes, lenses };
}

interface Marshal {
    root: TransformNode;
    head: TransformNode;
    face: FacePlugin;
    white: TransformNode;
    red: TransformNode;
    /** which flag is up, and for how long it stays up */
    up: "white" | "red" | null;
    hold: number;
}

/**
 * Flag marshals at the long jump board, the javelin arc, the hammer cage and the vault. After every mark the
 * marshal for the event raises the white flag (a fair attempt) or the red (a foul), holds it,
 * then lowers it again. Only the marshal for the event on air is shown.
 */
export class Marshals {
    private readonly _list = new Map<string, Marshal>();

    constructor(scene: Scene) {
        const L = EVENTS_LAYOUT;
        const mat = toonMaterial(scene, "marshal", { rim: 0.1, character: true, halftone: 0.25, sheen: 0.08 });
        const g = new GeoBuilder();
        blazer(g);
        const body = g.build("marshal", scene, null);
        body.material = mat;
        body.receiveShadows = true;
        body.setEnabled(false);

        const arm = (side: number, flag: Color3, name: string, skin: Color3): { pivot: TransformNode; meshes: Mesh[] } => {
            const a = new GeoBuilder();
            // The rounded sleeve cap stays inside the shoulder through the entire signal.
            a.ellipsoid(0, -0.018, 0, 0.081, 0.088, 0.084, C.paper, 12, 8);
            a.cylinder(0, -0.312, 0, 0.061, 0.079, -0.021, C.paper, 12);
            a.cylinder(0, -0.337, 0, 0.062, 0.062, -0.305, C.lapel, 12);
            a.cylinder(0, -0.31, 0, 0.064, 0.064, -0.296, C.navy, 12);
            a.ellipsoid(0, -0.32, 0.061, 0.011, 0.01, 0.008, C.butter, 8, 4);
            a.ellipsoid(0, -0.383, 0.008, 0.063, 0.069, 0.068, skin, 12, 7);
            a.ellipsoid(-side * 0.033, -0.36, 0.055, 0.031, 0.035, 0.036, skin, 9, 5);
            a.cylinder(0, -0.934, 0.029, 0.015, 0.015, -0.308, C.ink, 8);
            a.cylinder(0, -0.521, 0.029, 0.021, 0.021, -0.445, C.navy, 8);
            a.ellipsoid(0, -0.934, 0.029, 0.024, 0.024, 0.024, C.butter, 8, 5);
            const armMesh = a.build(`${name}Arm`, scene, mat);
            const f = new GeoBuilder();
            // the cloth: hoist on the stick (uv.x = 0), fly out to the side (uv.x = 1)
            // Give the two travelling cloth waves enough vertices for a curved fly.
            for (let i = 0; i <= 10; i++) {
                const u = i / 10;
                const a = f.vertex(u * 0.4 * side, -0.919, 0.03, [1, 1, 1], u, 0);
                f.vertex(u * 0.4 * side, -0.618, 0.03, [1, 1, 1], u, 1);
                if (i > 0) f.quad(a - 2, a, a + 1, a - 1);
            }
            f.orient(() => [0, 0, 1]);
            const clothMat = toonMaterial(scene, flag === C.paper ? "marshalWhite" : "marshalRed", { rim: 0.05, backFaceCulling: false, character: true, threshold: 0.1 });
            if (!clothMat.diffuseTexture) {
                // printed flag: the field colour with an ink hem down the hoist and a paper keyline
                const tex = new DynamicTexture(`${name}Print`, { width: 64, height: 32 }, scene, false);
                const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
                ctx.fillStyle = flag.toHexString();
                ctx.fillRect(0, 0, 64, 32);
                ctx.fillStyle = PALETTE.ink;
                ctx.fillRect(0, 0, 7, 32);
                ctx.strokeStyle = flag === C.paper ? PALETTE.ink : PALETTE.paper;
                ctx.globalAlpha = 0.55;
                ctx.lineWidth = 2;
                ctx.strokeRect(10, 3, 51, 26);
                tex.update();
                tex.wrapU = tex.wrapV = Texture.CLAMP_ADDRESSMODE;
                clothMat.diffuseTexture = tex;
                new ClothWave(clothMat, 0.062, side * 1.3);
            }
            const cloth = f.build(`${name}Cloth`, scene, clothMat);
            const pivot = new TransformNode(`${name}Shoulder`, scene);
            armMesh.parent = pivot;
            cloth.parent = pivot;
            pivot.position.set(side * 0.204, 1.062, 0);
            pivot.rotation.z = side * 0.12;
            return { pivot, meshes: [armMesh, cloth] };
        };

        const spots: Record<string, { x: number; z: number; yaw: number }> = {
            // 4.5 m off the runway: nearer, the take-off replay's close camera saw them right behind the jumper
            longJump: { x: L.longJump.boardX - 2.4, z: L.longJump.z - L.longJump.pitWidth / 2 - 4.5, yaw: 0.52 },
            javelin: { x: L.javelin.lineX + 6.5, z: L.javelin.z - 4.6, yaw: -0.55 },
            // Leave room for the verdict camera between the official and the front cage pole.
            hammer: { x: L.hammer.x + 7.3, z: L.hammer.z - 5.3, yaw: -0.69 },
            // between the runway and the bed, clear of the height board
            poleVault: { x: L.poleVault.boxX - 4.6, z: L.poleVault.z - 4.3, yaw: 0.34 },
            highJump: { x: L.highJump.barX - 3.4, z: L.highJump.z - 4.4, yaw: 0.3 },
        };
        for (const [id, p] of Object.entries(spots)) {
            const root = new TransformNode(`marshal-${id}`, scene);
            root.position.set(p.x, 0, p.z);
            root.rotation.y = p.yaw;
            const b = body.clone(`marshal-${id}-body`, root)!;
            b.setEnabled(true);
            const shadow = contactShadow(scene);
            shadow.scaling.z = 0.54;
            shadow.parent = root;
            const { head, face, skin } = marshalHead(scene, id, root);
            const neck = new GeoBuilder();
            neck.cylinder(0, 1.112, 0, 0.078, 0.079, 1.265, skin, 12);
            const collar = neck.build(id + "-neck", scene, mat);
            collar.parent = root;
            const white = arm(-1, C.paper, `marshal-${id}-white`, skin);
            const red = arm(1, C.red, `marshal-${id}-red`, skin);
            white.pivot.parent = root;
            red.pivot.parent = root;
            for (const m of [...white.meshes, ...red.meshes]) m.receiveShadows = true;
            root.setEnabled(false);
            this._list.set(id, { root, head, face, white: white.pivot, red: red.pivot, up: null, hold: 0 });
        }
        body.dispose();
    }

    /** Shows the marshal for `eventId` (none for null or an event without one). */
    public show(eventId: string | null): void {
        for (const [id, m] of this._list) {
            m.root.setEnabled(id === eventId);
            m.up = null;
            m.hold = 0;
            m.white.rotation.set(0, 0, -0.12);
            m.red.rotation.set(0, 0, 0.12);
        }
    }

    /** A camera on `eventId`'s marshal, from the front, flag arms in frame (null: no marshal). */
    public shot(eventId: string): { position: Vector3; target: Vector3; fov: number } | null {
        const m = this._list.get(eventId);
        if (!m) return null;
        const p = m.root.position;
        const yaw = m.root.rotation.y;
        const front = new Vector3(Math.sin(yaw), 0, Math.cos(yaw));
        return { position: p.add(front.scale(3.35)).addInPlaceFromFloats(0, 1.28, 0), target: p.add(new Vector3(0, 1.16, 0)), fov: 0.61 };
    }

    /** The call on the last attempt: white for a fair mark, red for a foul. */
    public flag(eventId: string, fair: boolean): void {
        const m = this._list.get(eventId);
        if (!m) return;
        m.up = fair ? "white" : "red";
        m.hold = 3.2;
    }

    public update(dt: number): void {
        const k = 1 - Math.exp(-dt * 9);
        for (const m of this._list.values()) {
            if (!m.root.isEnabled()) continue;
            if (m.up) {
                m.hold -= dt;
                if (m.hold <= 0) m.up = null;
            }
            // A fair mark gets a nod and a smile. A foul gets a measured head shake.
            const t = ClothWave.time;
            const age = 3.2 - m.hold;
            const call = m.up === "white" ? 1 : m.up === "red" ? -1 : 0;
            const gesture = Math.sin(age * 11.5) * Math.exp(-age * 2.4);
            const blink = Math.max(0, 1 - Math.abs((t + 0.6) % 3.83 - 1.9) / 0.083);
            const face = m.face;
            const lid = call < 0 ? 0.84 : 0.98;
            face.eye[0] = face.eye[1] = lid * (1 - blink);
            face.eye[2] = call > 0 ? 0.24 : 0.08;
            face.eye2[2] = call ? 0.05 * Math.sin(age * 5) : 0.21 * Math.sin(t * 1.6);
            face.brow[1] += (0.1 - call * 0.23 - face.brow[1]) * k;
            face.mouth[1] += (0.22 + call * 0.78 - face.mouth[1]) * k;
            face.mouth[3] += ((call > 0 ? 0.012 : 0) - face.mouth[3]) * k;
            face.mouth2[2] = call > 0 ? 0.85 : 0;
            m.head.rotation.x = 0.03 * Math.sin(2 * t) + (call > 0 ? 0.24 * gesture : 0);
            m.head.rotation.y = call < 0 ? -0.27 * gesture : !call ? 0.14 * Math.sin(t * 1.4) : 0;
            m.head.rotation.z = call * 0.048;
            m.head.position.y = 1.409 + Math.sin(t * 3.4) * 0.008;
            // raised: the arm swings out and up to the side, the flag held high and clear of the
            // face, a little forward so the cameras behind the line see the cloth
            for (const [arm, side, on] of [[m.white, -1, m.up === "white"], [m.red, 1, m.up === "red"]] as const) {
                const tz = on ? side * (2.48 + 0.24 * gesture + 0.025 * Math.sin(4.2 * t)) : side * (0.14 + 0.018 * Math.sin(1.4 * t));
                const tx = on ? 0.14 : -0.05;
                arm.rotation.z += (tz - arm.rotation.z) * k;
                arm.rotation.x += (tx - arm.rotation.x) * k;
            }
        }
    }
}
