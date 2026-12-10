import { Color3, DynamicTexture, Matrix, Mesh, Quaternion, Texture, TransformNode, Vector3, type Scene } from "../engine/babylon";
import { PALETTE } from "../engine/look";
import { toonMaterial } from "../engine/toon";
import { ClothWave } from "../engine/wave";
import { GeoBuilder, hex } from "./geo";
import { EVENTS_LAYOUT, TRACK } from "./layout";

/**
 * The people who work the meet: a press pit past the finish line and the white-blazered flag
 * marshals at the field events. They are built in the athletes' proportions (a big round head
 * on a short body, dot eyes) so the infield reads as one cast rather than mannequins.
 */

const C = {
    paper: hex(PALETTE.paper),
    ink: hex(PALETTE.ink),
    red: hex(PALETTE.vermilion),
    butter: hex(PALETTE.butter),
    cobalt: hex(PALETTE.cobalt),
    tangerine: hex(PALETTE.tangerine),
    navy: hex("#34365a"),
    skin: hex("#d69a72"),
    skinB: hex("#a8694a"),
    hair: hex("#3b2a2a"),
    hairB: hex("#7a4a2c"),
    lens: hex("#e9e1cf"),
};

interface Look {
    top: Color3 | ((t: number) => Color3);
    legs: Color3;
    skin: Color3;
    hair: Color3;
}

/** A chibi head facing +z: skull, hair worn back off the face, dot eyes and a small mouth. */
function head(g: GeoBuilder, x: number, y: number, z: number, r: number, look: Look, eyes = true): void {
    g.ellipsoid(x, y, z, r, r * 0.96, r * 0.94, look.skin, 16, 12);
    g.ellipsoid(x, y + r * 0.22, z - r * 0.16, r * 1.04, r * 0.84, r * 0.92, look.hair, 16, 10);
    // ears
    g.ellipsoid(x - r * 0.97, y - r * 0.05, z, r * 0.13, r * 0.18, r * 0.1, look.skin, 6, 4);
    g.ellipsoid(x + r * 0.97, y - r * 0.05, z, r * 0.13, r * 0.18, r * 0.1, look.skin, 6, 4);
    if (!eyes) return;
    const fz = z + r * 0.86;
    g.ellipsoid(x - r * 0.34, y - r * 0.04, fz, r * 0.11, r * 0.17, r * 0.09, C.ink, 6, 5);
    g.ellipsoid(x + r * 0.34, y - r * 0.04, fz, r * 0.11, r * 0.17, r * 0.09, C.ink, 6, 5);
    g.ellipsoid(x, y - r * 0.42, z + r * 0.86, r * 0.13, r * 0.045, r * 0.06, C.ink, 6, 3);
}

/** A standing chibi body (feet at y = 0, facing +z); returns the shoulder height. */
function standing(g: GeoBuilder, look: Look, s = 1): number {
    // shoes, legs, hips
    for (const sx of [-1, 1]) {
        g.ellipsoid(sx * 0.09 * s, 0.05 * s, 0.04 * s, 0.075 * s, 0.05 * s, 0.12 * s, C.ink, 8, 4);
        g.ellipsoid(sx * 0.09 * s, 0.33 * s, 0, 0.085 * s, 0.29 * s, 0.085 * s, look.legs, 8, 6);
    }
    g.ellipsoid(0, 0.66 * s, 0, 0.19 * s, 0.13 * s, 0.15 * s, look.legs, 10, 6);
    // torso and neck
    g.ellipsoid(0, 0.92 * s, 0, 0.21 * s, 0.27 * s, 0.16 * s, look.top, 14, 12);
    g.ellipsoid(0, 1.17 * s, 0, 0.07 * s, 0.06 * s, 0.07 * s, look.skin, 6, 4);
    return 1.1 * s;
}

/** Builds a mesh and stamps it as thin instances at (x, z, yaw) placements. */
function stamp(mesh: Mesh, at: { x: number; z: number; yaw: number }[]): void {
    const mats: number[] = [];
    const m = new Matrix();
    const q = new Quaternion();
    for (const p of at) {
        Quaternion.RotationYawPitchRollToRef(p.yaw, 0, 0, q);
        Matrix.ComposeToRef(new Vector3(1, 1, 1), q, new Vector3(p.x, 0, p.z), m);
        m.copyToArray(mats, mats.length);
    }
    mesh.thinInstanceSetBuffer("matrix", new Float32Array(mats), 16, true);
    mesh.receiveShadows = true;
}

/**
 * The finish-line press pit: a front row of kneeling shooters with long white lenses aimed up the
 * straight, and a back row standing with their cameras lowered, watching. Returns the meshes and
 * the lens tips (the finish-line flashes pop there).
 */
export function buildPress(scene: Scene): { meshes: Mesh[]; lenses: Vector3[] } {
    const meshes: Mesh[] = [];
    const lenses: Vector3[] = [];
    const R = TRACK.radius;
    const fx = TRACK.finishX;
    const mat = toonMaterial(scene, "photographers", { rim: 0.08 });
    // a tangerine press tabard with a paper reflective band
    const tabard = (t: number) => (t > 0.42 && t < 0.52 ? C.paper : C.tangerine);

    // ---- front row: kneeling, camera to the eye
    {
        const g = new GeoBuilder();
        const look: Look = { top: tabard, legs: C.navy, skin: C.skin, hair: C.hair };
        g.ellipsoid(0, 0.4, -0.02, 0.19, 0.13, 0.15, look.legs, 10, 6);
        g.ellipsoid(0, 0.63, 0.03, 0.2, 0.22, 0.16, tabard, 14, 12);
        // leading leg: thigh forward, shin down, foot planted
        g.ellipsoid(0.1, 0.36, 0.17, 0.085, 0.08, 0.2, look.legs, 8, 5);
        g.ellipsoid(0.1, 0.2, 0.35, 0.075, 0.18, 0.075, look.legs, 8, 5);
        g.ellipsoid(0.1, 0.04, 0.42, 0.075, 0.045, 0.12, C.ink, 8, 4);
        // trailing leg: knee down, shin back along the track
        g.ellipsoid(-0.1, 0.23, -0.03, 0.08, 0.19, 0.08, look.legs, 8, 5);
        g.ellipsoid(-0.1, 0.06, -0.2, 0.075, 0.06, 0.2, look.legs, 8, 5);
        g.ellipsoid(-0.1, 0.07, -0.41, 0.065, 0.065, 0.06, C.ink, 8, 4);
        // the big head with a cap worn backwards; the camera hides the eyes
        head(g, 0, 1.0, 0, 0.25, look, false);
        g.ellipsoid(0, 1.1, -0.03, 0.262, 0.17, 0.25, C.cobalt, 14, 8);
        g.ellipsoid(0, 1.1, -0.28, 0.13, 0.022, 0.1, C.cobalt, 8, 3);
        // a rounded camera body pressed to the face, a long white lens and a black hood
        g.ellipsoid(0, 0.98, 0.29, 0.15, 0.1, 0.075, C.ink, 12, 6);
        g.ellipsoid(0.07, 1.07, 0.28, 0.045, 0.035, 0.045, C.ink, 6, 4);
        g.ellipsoid(0, 0.97, 0.52, 0.075, 0.075, 0.22, C.lens, 10, 5);
        g.ellipsoid(0, 0.97, 0.73, 0.088, 0.088, 0.035, C.ink, 10, 3);
        // arms: one cradles the lens, one holds the grip
        g.ellipsoid(-0.18, 0.82, 0.12, 0.06, 0.06, 0.15, C.tangerine, 8, 5);
        g.ellipsoid(-0.09, 0.9, 0.36, 0.055, 0.055, 0.14, C.tangerine, 8, 5);
        g.ellipsoid(-0.03, 0.93, 0.49, 0.05, 0.045, 0.055, look.skin, 6, 4);
        g.ellipsoid(0.19, 0.85, 0.12, 0.06, 0.06, 0.13, C.tangerine, 8, 5);
        g.ellipsoid(0.16, 0.95, 0.24, 0.055, 0.065, 0.055, look.skin, 6, 4);
        const mesh = g.build("photographers", scene, mat);
        const at: { x: number; z: number; yaw: number }[] = [];
        for (let i = 0; i < 7; i++) {
            const x = fx + 3 + i * 0.95 + (i % 2) * 0.15;
            const z = R - 1.9 - (i % 3) * 0.55;
            // aim back up the straight toward the oncoming runners, a little across the lanes
            const yaw = -Math.PI / 2 + 0.35 + (i % 3) * 0.08;
            at.push({ x, z, yaw });
            lenses.push(new Vector3(x + Math.sin(yaw) * 0.76, 0.97, z + Math.cos(yaw) * 0.76));
        }
        stamp(mesh, at);
        meshes.push(mesh);
    }

    // ---- back row: standing, camera at the chest, eyes on the finish
    {
        const g = new GeoBuilder();
        const look: Look = { top: tabard, legs: hex("#5b4a3c"), skin: C.skinB, hair: C.hairB };
        const sh = standing(g, look);
        head(g, 0, sh + 0.32, 0.01, 0.25, look);
        // a bucket hat
        g.ellipsoid(0, sh + 0.47, -0.02, 0.24, 0.13, 0.23, C.butter, 14, 8);
        g.cylinder(0, sh + 0.43, -0.02, 0.33, 0.3, sh + 0.45, C.butter, 16);
        // camera on its strap, held at the chest in both hands
        g.ellipsoid(0, 0.98, 0.2, 0.13, 0.085, 0.07, C.ink, 10, 6);
        g.ellipsoid(0, 0.97, 0.3, 0.06, 0.06, 0.07, C.lens, 8, 4);
        for (const sx of [-1, 1]) {
            g.ellipsoid(sx * 0.23, 0.96, 0.05, 0.06, 0.16, 0.06, C.tangerine, 8, 5);
            g.ellipsoid(sx * 0.15, 0.93, 0.2, 0.05, 0.045, 0.05, look.skin, 6, 4);
        }
        const mesh = g.build("pressStanding", scene, mat);
        const at: { x: number; z: number; yaw: number }[] = [];
        for (let i = 0; i < 3; i++) at.push({ x: fx + 3.6 + i * 2.3, z: R - 3.75 - (i % 2) * 0.35, yaw: -Math.PI / 2 + 0.55 + i * 0.12 });
        stamp(mesh, at);
        meshes.push(mesh);
    }
    return { meshes, lenses };
}

interface Marshal {
    root: TransformNode;
    white: TransformNode;
    red: TransformNode;
    /** which flag is up, and for how long it stays up */
    up: "white" | "red" | null;
    hold: number;
}

/**
 * Flag marshals at the long jump board, the javelin arc and the hammer cage. After every mark the
 * marshal for the event raises the white flag (a fair attempt) or the red (a foul), holds it,
 * then lowers it again. Only the marshal for the event on air is shown.
 */
export class Marshals {
    private readonly _list = new Map<string, Marshal>();

    constructor(scene: Scene) {
        const L = EVENTS_LAYOUT;
        const mat = toonMaterial(scene, "marshal", { rim: 0.08 });
        const look: Look = { top: C.paper, legs: C.navy, skin: C.skin, hair: C.hair };
        const g = new GeoBuilder();
        const sh = standing(g, look);
        // red tie on the white blazer, and the brass buttons
        g.ellipsoid(0, 0.97, 0.15, 0.03, 0.11, 0.025, C.red, 6, 5);
        g.ellipsoid(0, 0.82, 0.155, 0.018, 0.018, 0.012, C.butter, 4, 3);
        head(g, 0, sh + 0.3, 0.01, 0.235, look);
        // a straw boater with a red band
        g.cylinder(0, sh + 0.46, -0.01, 0.31, 0.31, sh + 0.48, C.butter, 18);
        g.cylinder(0, sh + 0.48, -0.01, 0.2, 0.19, sh + 0.6, C.butter, 18);
        g.cylinder(0, sh + 0.49, -0.01, 0.205, 0.2, sh + 0.53, C.red, 18);
        const body = g.build("marshal", scene, null);
        body.material = mat;
        body.receiveShadows = true;
        body.setEnabled(false);

        const arm = (side: number, flag: Color3, name: string): { pivot: TransformNode; meshes: Mesh[] } => {
            const a = new GeoBuilder();
            a.ellipsoid(0, -0.17, 0, 0.065, 0.19, 0.065, C.paper, 8, 6);
            a.ellipsoid(0, -0.37, 0.01, 0.055, 0.055, 0.055, look.skin, 6, 4);
            // the stick runs through the fist and on past it
            a.cylinder(0, -0.9, 0.03, 0.012, 0.012, -0.3, C.ink, 6);
            const armMesh = a.build(`${name}Arm`, scene, mat);
            const f = new GeoBuilder();
            // the cloth: hoist on the stick (uv.x = 0), fly out to the side (uv.x = 1)
            const w = 0.36 * side;
            const v0 = f.vertex(0, -0.88, 0.03, [1, 1, 1], 0, 0);
            const v1 = f.vertex(w, -0.88, 0.03, [1, 1, 1], 1, 0);
            const v2 = f.vertex(w, -0.62, 0.03, [1, 1, 1], 1, 1);
            const v3 = f.vertex(0, -0.62, 0.03, [1, 1, 1], 0, 1);
            f.quad(v0, v1, v2, v3);
            // both sides print to the front: mirrored for the left hand, the winding would face away
            f.orient(() => [0, 0, 1]);
            const clothMat = toonMaterial(scene, `${name}Cloth`, { rim: 0.05, backFaceCulling: false });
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
                new ClothWave(clothMat, 0.05, side * 1.3);
            }
            const cloth = f.build(`${name}Cloth`, scene, clothMat);
            const pivot = new TransformNode(`${name}Shoulder`, scene);
            armMesh.parent = pivot;
            cloth.parent = pivot;
            pivot.position.set(side * 0.24, sh, 0);
            pivot.rotation.z = side * 0.12;
            return { pivot, meshes: [armMesh, cloth] };
        };

        const spots: Record<string, { x: number; z: number; yaw: number }> = {
            // 4.5 m off the runway: nearer, the take-off replay's close camera saw them right behind the jumper
            longJump: { x: L.longJump.boardX - 2.4, z: L.longJump.z - L.longJump.pitWidth / 2 - 4.5, yaw: 0.52 },
            javelin: { x: L.javelin.lineX + 6.5, z: L.javelin.z - 4.6, yaw: -0.55 },
            hammer: { x: L.hammer.x + 5.5, z: L.hammer.z - 4.5, yaw: -0.6 },
        };
        for (const [id, p] of Object.entries(spots)) {
            const root = new TransformNode(`marshal-${id}`, scene);
            root.position.set(p.x, 0, p.z);
            root.rotation.y = p.yaw;
            const b = body.clone(`marshal-${id}-body`, root)!;
            b.setEnabled(true);
            const white = arm(-1, C.paper, `marshal-${id}-white`);
            const red = arm(1, C.red, `marshal-${id}-red`);
            white.pivot.parent = root;
            red.pivot.parent = root;
            for (const m of [...white.meshes, ...red.meshes]) m.receiveShadows = true;
            root.setEnabled(false);
            this._list.set(id, { root, white: white.pivot, red: red.pivot, up: null, hold: 0 });
        }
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
        return { position: p.add(front.scale(3.6)).addInPlaceFromFloats(0, 1.35, 0), target: p.add(new Vector3(0, 1.25, 0)), fov: 0.62 };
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
            // raised: the arm swings out and up to the side, the flag held high and clear of the
            // face, a little forward so the cameras behind the line see the cloth
            for (const [arm, side, on] of [[m.white, -1, m.up === "white"], [m.red, 1, m.up === "red"]] as const) {
                const tz = on ? side * 2.55 : side * 0.12;
                const tx = on ? -0.35 : 0;
                arm.rotation.z += (tz - arm.rotation.z) * k;
                arm.rotation.x += (tx - arm.rotation.x) * k;
            }
        }
    }
}
