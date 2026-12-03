import { Color3, Matrix, Mesh, Quaternion, Vector3, type Scene } from "../engine/babylon";
import { PALETTE } from "../engine/look";
import { toonMaterial } from "../engine/toon";
import { GeoBuilder, hex } from "./geo";
import { TRACK, ovalAt } from "./layout";

/**
 * Infield apparatus and people that make the stadium read as a working athletics venue: the
 * high-jump fan and landing bed in the east D, the shot put circle, a pole-vault runway with its
 * bed and standards along the back straight, the steeplechase water jump inside the east bend,
 * and a pit of photographers kneeling past the finish line (their flashes pop at the finish).
 */
export interface InfieldBuild {
    meshes: Mesh[];
    /** Lens tips of the finish-line photographers (for camera flashes). */
    lenses: Vector3[];
}

const C = {
    track: hex("#d2553b"),
    line: hex(PALETTE.paper),
    mat: hex(PALETTE.cobalt),
    matTop: hex("#3d6ad0"),
    paper: hex(PALETTE.paper),
    ink: hex(PALETTE.ink),
    steel: hex("#5d5874"),
    concrete: hex("#d9cfbd"),
    water: hex("#3fa9c4"),
    waterDeep: hex("#2a7fa0"),
    red: hex(PALETTE.vermilion),
    butter: hex(PALETTE.butter),
};

/** A box rotated about Y (yaw) around its own centre. */
function boxYaw(g: GeoBuilder, x: number, y: number, z: number, w: number, h: number, d: number, yaw: number, col: Color3): void {
    const from = g.indices.length;
    const s = g.vertexCount;
    g.box(0, 0, 0, w, h, d, col);
    const c = Math.cos(yaw);
    const sn = Math.sin(yaw);
    for (let i = s; i < g.vertexCount; i++) {
        const px = g.positions[i * 3];
        const pz = g.positions[i * 3 + 2];
        g.positions[i * 3] = x + px * c + pz * sn;
        g.positions[i * 3 + 1] += y;
        g.positions[i * 3 + 2] = z - px * sn + pz * c;
    }
    void from;
}

export function buildInfield(scene: Scene): InfieldBuild {
    const meshes: Mesh[] = [];
    const lenses: Vector3[] = [];
    const LS = TRACK.straight;
    const R = TRACK.radius;
    const flat = new GeoBuilder();
    const props = new GeoBuilder();
    const fan = (cx: number, cz: number, r: number, a0: number, a1: number, y: number, col: Color3) => {
        const n = 28;
        const c = flat.vertex(cx, y, cz, col);
        const ring: number[] = [];
        for (let i = 0; i <= n; i++) {
            const a = a0 + ((a1 - a0) * i) / n;
            ring.push(flat.vertex(cx + Math.cos(a) * r, y, cz + Math.sin(a) * r, col));
        }
        for (let i = 0; i < n; i++) flat.tri(c, ring[i], ring[i + 1]);
    };
    const disc = (cx: number, cz: number, r0: number, r1: number, y: number, col: Color3) => {
        const n = 32;
        for (let i = 0; i < n; i++) {
            const a = (i / n) * Math.PI * 2;
            const b = ((i + 1) / n) * Math.PI * 2;
            const v = [
                flat.vertex(cx + Math.cos(a) * r0, y, cz + Math.sin(a) * r0, col),
                flat.vertex(cx + Math.cos(b) * r0, y, cz + Math.sin(b) * r0, col),
                flat.vertex(cx + Math.cos(b) * r1, y, cz + Math.sin(b) * r1, col),
                flat.vertex(cx + Math.cos(a) * r1, y, cz + Math.sin(a) * r1, col),
            ];
            flat.quad(v[0], v[1], v[2], v[3]);
        }
    };

    // ---------------------------------------------------------------- high jump (east D)
    {
        const bx = LS / 2 + 23;
        const bz = 9;
        // the run-up fan in track red, opening back toward the infield
        fan(bx, bz, 14, Math.PI * 0.55, Math.PI * 1.45, 0.012, C.track);
        // the landing bed: cobalt with a paper band and a darker top
        props.box(bx + 2.2, 0.32, bz, 4, 0.64, 6, C.mat);
        props.box(bx + 2.2, 0.66, bz, 3.9, 0.06, 5.9, C.matTop);
        props.box(bx + 2.2, 0.38, bz, 4.02, 0.12, 6.02, C.paper);
        // uprights and the striped bar
        for (const sz of [-3.25, 3.25]) {
            props.box(bx - 0.1, 1.25, bz + sz, 0.1, 2.5, 0.1, C.steel);
            props.box(bx - 0.1, 0.03, bz + sz, 0.6, 0.06, 0.6, C.steel);
        }
        for (let i = 0; i < 8; i++) props.box(bx - 0.1, 2.0, bz - 2.0 + i * 0.5 + 0.25, 0.04, 0.04, 0.5, i % 2 ? C.paper : C.red);
    }

    // ---------------------------------------------------------------- shot put (east D)
    {
        const cx = LS / 2 + 8;
        const cz = -17;
        disc(cx, cz, 0, 1.07, 0.02, C.concrete);
        disc(cx, cz, 1.07, 1.15, 0.022, C.line);
        // stop board on the throwing side (+x)
        for (let i = 0; i < 6; i++) {
            const a = -0.5 + (i / 6) * 1.0;
            props.box(cx + Math.cos(a + 0.08) * 1.2, 0.05, cz + Math.sin(a + 0.08) * 1.2, 0.12, 0.1, 0.22, C.paper);
        }
        // sector lines toward +x
        const half = (34.92 / 2) * (Math.PI / 180);
        for (const sg of [1, -1]) {
            const a = sg * half;
            const dx = Math.cos(a);
            const dz = Math.sin(a);
            const nx = -dz * 0.04;
            const nz = dx * 0.04;
            const v = [
                flat.vertex(cx + dx * 1.2 - nx, 0.014, cz + dz * 1.2 - nz, C.line),
                flat.vertex(cx + dx * 22 - nx, 0.014, cz + dz * 22 - nz, C.line),
                flat.vertex(cx + dx * 22 + nx, 0.014, cz + dz * 22 + nz, C.line),
                flat.vertex(cx + dx * 1.2 + nx, 0.014, cz + dz * 1.2 + nz, C.line),
            ];
            flat.quad(v[0], v[1], v[2], v[3]);
        }
    }

    // ---------------------------------------------------------------- pole vault (back straight)
    {
        const z = -R + 6.5;
        const x0 = -26;
        const boxX = 14;
        flat.box((x0 + boxX) / 2, 0.006, z, boxX - x0, 0.012, 1.22, C.track);
        props.box(boxX + 0.3, 0.02, z, 0.6, 0.04, 0.6, C.ink);
        // the bed, with a front cut-out wedge either side of the box
        props.box(boxX + 3.6, 0.42, z, 6, 0.84, 6, C.mat);
        props.box(boxX + 3.6, 0.86, z, 5.9, 0.06, 5.9, C.matTop);
        props.box(boxX + 3.6, 0.5, z, 6.02, 0.12, 6.02, C.paper);
        props.box(boxX + 0.25, 0.2, z - 2.1, 0.9, 0.4, 1.8, C.mat);
        props.box(boxX + 0.25, 0.2, z + 2.1, 0.9, 0.4, 1.8, C.mat);
        for (const sz of [-2.7, 2.7]) {
            props.box(boxX + 1.1, 2.9, z + sz, 0.14, 5.8, 0.14, C.steel);
            props.box(boxX + 1.1, 0.05, z + sz, 0.9, 0.1, 0.9, C.steel);
        }
        for (let i = 0; i < 10; i++) props.box(boxX + 1.1, 5.3, z - 2.5 + i * 0.5 + 0.25, 0.05, 0.05, 0.5, i % 2 ? C.paper : C.butter);
    }

    // ---------------------------------------------------------------- steeplechase water jump (inside the east bend)
    {
        const arc = Math.PI * R;
        const u = LS + arc * 0.3;
        const p = ovalAt(u);
        const q = ovalAt(u + 0.5);
        let tx = q.x - p.x;
        let tz = q.z - p.z;
        const tl = Math.hypot(tx, tz);
        tx /= tl;
        tz /= tl;
        const inset = 3.2;
        const cx = p.x - p.nx * inset;
        const cz = p.z - p.nz * inset;
        const yaw = Math.atan2(tx, tz);
        // pit: rim, water sloping deeper toward the barrier
        boxYaw(props, cx, 0.02, cz, 3.9, 0.04, 3.9, yaw, C.concrete);
        boxYaw(props, cx, 0.045, cz, 3.66, 0.02, 3.66, yaw, C.water);
        boxYaw(props, cx - tx * 1.2, 0.05, cz - tz * 1.2, 3.66, 0.02, 1.2, yaw, C.waterDeep);
        // the barrier just before the water (runners come along +t)
        const bx = cx - tx * 2.3;
        const bz = cz - tz * 2.3;
        boxYaw(props, bx, 0.86, bz, 3.66, 0.13, 0.13, yaw, C.paper);
        for (let i = 0; i < 6; i++) {
            const off = -1.6 + i * 0.64;
            const sx = bx + (tz * off);
            const sz = bz - (tx * off);
            if (i % 2) boxYaw(props, sx, 0.865, sz, 0.32, 0.135, 0.135, yaw, C.ink);
        }
        for (const off of [-1.75, 1.75]) boxYaw(props, bx + tz * off, 0.42, bz - tx * off, 0.12, 0.84, 0.12, yaw, C.ink);
    }

    flat.orient(() => [0, 1, 0]);
    const fm = toonMaterial(scene, "infieldFlat", { color: new Color3(1, 1, 1), rim: 0 });
    fm.zOffset = -2;
    const flatMesh = flat.build("infieldMarks", scene, fm);
    flatMesh.receiveShadows = true;
    meshes.push(flatMesh);
    const pm = props.build("infieldProps", scene, toonMaterial(scene, "propVC", {}), { flat: true });
    pm.receiveShadows = true;
    meshes.push(pm);

    // ---------------------------------------------------------------- finish-line photographers
    {
        const g = new GeoBuilder();
        const vest = hex(PALETTE.tangerine);
        const skin = hex("#d69a72");
        const cap = hex(PALETTE.cobalt);
        const kit = C.ink;
        // a hi-vis bib: tangerine with a paper reflective band
        const bib = (t: number) => (t > 0.4 && t < 0.5 ? C.paper : vest);
        // kneeling figure facing +z in local space (rotated to face the runners), built round
        // like the athletes: one knee up, one on the ground, the camera held to the eye
        g.ellipsoid(0, 0.42, -0.02, 0.2, 0.14, 0.16, kit, 10, 6);
        g.ellipsoid(0, 0.67, 0.02, 0.22, 0.25, 0.17, bib, 14, 20);
        // leading leg: thigh forward, shin down, foot planted
        g.ellipsoid(0.1, 0.37, 0.17, 0.085, 0.08, 0.2, kit, 8, 5);
        g.ellipsoid(0.1, 0.2, 0.35, 0.075, 0.19, 0.075, kit, 8, 5);
        g.ellipsoid(0.1, 0.04, 0.42, 0.075, 0.045, 0.12, C.paper, 8, 4);
        // trailing leg: knee on the ground, shin back along the track
        g.ellipsoid(-0.1, 0.23, -0.03, 0.08, 0.19, 0.08, kit, 8, 5);
        g.ellipsoid(-0.1, 0.06, -0.2, 0.075, 0.06, 0.2, kit, 8, 5);
        g.ellipsoid(-0.1, 0.08, -0.41, 0.065, 0.075, 0.06, C.paper, 8, 4);
        // a big round head with a cap worn backwards
        g.ellipsoid(0, 1.07, 0, 0.2, 0.19, 0.19, (t) => (t > 0.62 ? cap : skin), 14, 20);
        g.ellipsoid(0, 1.15, -0.18, 0.12, 0.022, 0.1, cap, 8, 3);
        // the camera at the eye, with a long white lens and a black hood
        g.box(0, 1.04, 0.22, 0.2, 0.14, 0.12, C.ink);
        g.ellipsoid(0, 1.02, 0.46, 0.075, 0.075, 0.24, C.paper, 10, 5);
        g.ellipsoid(0, 1.02, 0.7, 0.088, 0.088, 0.04, C.ink, 10, 3);
        // arms: one cradles the lens, one holds the grip
        g.ellipsoid(-0.17, 0.86, 0.12, 0.06, 0.06, 0.15, vest, 8, 5);
        g.ellipsoid(-0.08, 0.93, 0.33, 0.055, 0.055, 0.14, vest, 8, 5);
        g.ellipsoid(-0.02, 0.96, 0.44, 0.05, 0.04, 0.055, skin, 6, 4);
        g.ellipsoid(0.19, 0.88, 0.1, 0.06, 0.06, 0.13, vest, 8, 5);
        g.ellipsoid(0.15, 0.97, 0.2, 0.055, 0.07, 0.055, skin, 6, 4);
        const mesh = g.build("photographers", scene, toonMaterial(scene, "photographers", { rim: 0.08 }));
        const mats: number[] = [];
        const m = new Matrix();
        const q = new Quaternion();
        const fx = TRACK.finishX;
        for (let i = 0; i < 9; i++) {
            const x = fx + 3 + i * 0.85 + (i % 2) * 0.15;
            const z = R - 1.9 - (i % 3) * 0.55;
            // aim back up the straight toward the oncoming runners, a little across the lanes
            const yaw = -Math.PI / 2 + 0.35 + (i % 3) * 0.08;
            Quaternion.RotationYawPitchRollToRef(yaw, 0, 0, q);
            Matrix.ComposeToRef(new Vector3(1, 1, 1), q, new Vector3(x, 0, z), m);
            m.copyToArray(mats, mats.length);
            lenses.push(new Vector3(x + Math.sin(yaw) * 0.72, 1.0, z + Math.cos(yaw) * 0.72));
        }
        mesh.thinInstanceSetBuffer("matrix", new Float32Array(mats), 16, true);
        mesh.receiveShadows = true;
        meshes.push(mesh);
    }

    return { meshes, lenses };
}
