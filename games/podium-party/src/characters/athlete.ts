import { Bone, Color3, CreateBox, CreateCylinder, CreateDisc, CreateLathe, DynamicTexture, Matrix, Mesh, Quaternion, Skeleton, StandardMaterial, TransformNode, Vector3, VertexBuffer, VertexData, type Scene, type ShadowGenerator } from "../engine/babylon";
import { BoundingInfo } from "core/Culling/boundingInfo";
import { kitColors, kitMaterial, type KitMode, type KitPlugin } from "../engine/kit";
import { PALETTE } from "../engine/look";
import { disposeModels, toonMaterial } from "../engine/toon";
import { faceMaterial, type FacePlugin } from "../engine/face";
import { hairMaterial, type HairPlugin } from "../engine/hair";
import { oneShader } from "../engine/ready";
import { draw, prepare } from "../engine/thrift";
import { FONT_DISPLAY } from "../world/paint";
import { Animator } from "../anim/animator";
import type { BodyDims, ClipName } from "../anim/clips";
import { PoseSolver, type Pose } from "../anim/pose";
import { Spring, damp } from "../anim/spring";
import type { Appearance } from "./appearance";
import type { Seat } from "../core/input";
import { SEAT_LOOK } from "../ui/tone";
import { faceLook } from "./portrait";
import { teamFabric } from "./teamKit";
import { VEST_COLORS } from "./wardrobe";
import { partsToBabylon } from "./bridge";
import { J, JOINT_COUNT, JOINT_NAMES, JOINT_PARENT } from "./rig";
import { HAND_POSES, patternForNation, sculptBody, sculptFoot, sculptHand, sculptShoe, type HandPose, type RigidPart } from "./sculpt/body";
import { buildChibi } from "./chibiFactory";
import { Geo } from "./kit";
import { SPIKE_PANELS, type SpikePanel } from "./sculpt/spikes";

export type Expression = "neutral" | "happy" | "joy" | "effort" | "surprised" | "sad" | "determined" | "wince" | "grit" | "gasp" | "squint" | "shock" | "grin";

/**
 * Everything a face can do, as numbers the face painter draws (engine/face.ts). Each expression
 * is a set of targets; springs carry the face from one to the next, so a smile widens into a
 * grin and brows lift through every angle in between instead of swapping drawings.
 */
const FACE_KEYS = ["open", "lower", "happy", "eyeW", "eyeH", "pupil", "browY", "browA", "browArch", "mouthW", "smile", "openT", "openB", "shapeT", "shapeB", "teethT", "teethB", "tongue", "grit", "blush"] as const;
type FaceKey = (typeof FACE_KEYS)[number];
type FaceDef = Record<FaceKey, number>;

const NEUTRAL_FACE: FaceDef = {
    // lids: 0 shut, 1 at rest, above 1 wide; lower-lid squint; the "^ ^" arch
    open: 1,
    lower: 0.08,
    happy: 0,
    eyeW: 1,
    eyeH: 1,
    pupil: 1,
    // brow lift (m), angle (+ knits the inner ends down), arch (- worried)
    browY: 0,
    browA: 0,
    browArch: 0.6,
    // mouth width, smile (corners up), opening above/below the lip line (m) and its shape
    mouthW: 0.9,
    smile: 0.55,
    openT: 0,
    openB: 0,
    shapeT: 0.5,
    shapeB: 0.5,
    teethT: 0,
    teethB: 0,
    tongue: 0,
    grit: 0,
    blush: 0,
};
const face = (d: Partial<FaceDef>): FaceDef => ({ ...NEUTRAL_FACE, ...d });

const EXPRESSIONS: Record<Expression, FaceDef> = {
    neutral: face({}),
    happy: face({ lower: 0.22, eyeH: 1.05, browY: 0.003, browA: 0.06, browArch: 0.86, mouthW: 1.09, smile: 1.16, openT: 0.006, openB: 0.027, shapeT: 0.9, shapeB: 0.55, teethT: 1, tongue: 0.52, blush: 0.25 }),
    joy: face({ happy: 1, eyeW: 1.08, browY: 0.012, browA: -0.2, browArch: 1.0, mouthW: 1.25, smile: 1.3, openT: 0.004, openB: 0.038, shapeT: 1.0, shapeB: 0.5, teethT: 0.8, tongue: 0.6, blush: 0.75 }),
    effort: face({ open: 0.8, lower: 0.38, eyeW: 1.05, browY: -0.006, browA: 0.45, browArch: 0.2, mouthW: 1.0, smile: -0.15, openT: 0.009, openB: 0.02, shapeT: 0.4, shapeB: 0.45, teethT: 0.6, teethB: 0.4, blush: 0.35 }),
    surprised: face({ open: 1.18, lower: 0, eyeW: 1.1, eyeH: 1.1, pupil: 0.78, browY: 0.022, browA: -0.18, browArch: 1.2, mouthW: 0.55, smile: 0, openT: 0.012, openB: 0.016, tongue: 0.25 }),
    sad: face({ open: 0.74, lower: 0.12, browY: 0.003, browA: -0.45, browArch: -0.5, mouthW: 0.85, smile: -0.9 }),
    determined: face({ open: 0.84, lower: 0.32, browY: -0.006, browA: 0.38, browArch: 0.25, mouthW: 0.93, smile: 0.21 }),
    wince: face({ open: 0, lower: 0.35, browY: -0.004, browA: 0.35, browArch: 0, mouthW: 1.05, smile: -0.4, openT: 0.003, openB: 0.005, shapeT: 0.2, shapeB: 0.2, teethT: 1, teethB: 1, grit: 1 }),
    /** Exertion: narrowed eyes under hard brows, teeth clenched. */
    grit: face({ open: 0.58, lower: 0.46, eyeW: 1.05, browY: -0.014, browA: 0.6, browArch: 0.1, mouthW: 1.15, smile: -0.1, openT: 0.0085, openB: 0.0125, shapeT: 0.18, shapeB: 0.18, teethT: 1, teethB: 1, grit: 1, blush: 0.5 }),
    /** Out of breath / a gulp mid-air. */
    gasp: face({ open: 1.04, lower: 0, eyeH: 1.05, browY: 0.016, browA: -0.28, browArch: 0.8, mouthW: 0.62, smile: 0, openT: 0.012, openB: 0.028, tongue: 0.45, blush: 0.45 }),
    /** Sighting: eyes slitted, brows knitted, mouth set. */
    squint: face({ open: 0.42, lower: 0.62, eyeW: 1.08, browY: -0.014, browA: 0.34, browArch: 0.2, mouthW: 0.7, smile: 0.1 }),
    /** Disaster (a false start, a no-throw): saucer eyes, brows up, jaw dropped. */
    shock: face({ open: 1.25, lower: 0, eyeW: 1.16, eyeH: 1.18, pupil: 0.62, browY: 0.03, browA: -0.32, browArch: 1.3, mouthW: 0.75, smile: -0.2, openT: 0.016, openB: 0.04, shapeB: 0.6, teethT: 0.35, tongue: 0.4 }),
    /** Big toothy grin, eyes creased. */
    grin: face({ happy: 1, eyeW: 1.12, browY: 0.014, browA: -0.22, browArch: 1.0, mouthW: 1.45, smile: 1.4, openT: 0.002, openB: 0.024, shapeT: 1.2, shapeB: 0.45, teethT: 1, teethB: 0.6, tongue: 0.25, blush: 0.6 }),
};

/** How each face parameter moves: [angular frequency, damping]. Lids and mouth pop; blush creeps. */
const FACE_SPRING: Record<FaceKey, [number, number]> = {
    open: [26, 0.62],
    lower: [22, 0.7],
    happy: [24, 0.68],
    eyeW: [22, 0.5],
    eyeH: [22, 0.5],
    pupil: [10, 0.9],
    browY: [20, 0.55],
    browA: [18, 0.6],
    browArch: [18, 0.65],
    mouthW: [20, 0.5],
    smile: [18, 0.6],
    openT: [24, 0.55],
    openB: [22, 0.5],
    shapeT: [20, 0.85],
    shapeB: [20, 0.85],
    teethT: [24, 0.9],
    teethB: [24, 0.9],
    tongue: [16, 0.8],
    grit: [26, 0.9],
    blush: [3.5, 1],
};
const FACE_N = FACE_KEYS.length;
const FK = Object.fromEntries(FACE_KEYS.map((k, i) => [k, i])) as Record<FaceKey, number>;

export type { HandPose, KitMode };

/** Optional extras for a kit: a thrower's glove on the left hand, chalked hands, a swim cap. */
export interface KitOptions {
    glove?: boolean;
    chalk?: boolean;
    /** Aquatic only: swim cap and goggles (swimmers yes, divers no). Default true. */
    cap?: boolean;
}

/** What the hands do for each clip [left, right] (overlays win over the base clip). */
const HANDS_FOR: Partial<Record<ClipName, [HandPose, HandPose]>> = {
    run: ["stride", "stride"],
    blocks: ["open", "open"],
    hurdle: ["open", "open"],
    javelinCarry: ["open", "grip"],
    javelinThrow: ["open", "grip"],
    hammerSpin: ["grip", "grip"],
    hammerRelease: ["grip", "grip"],
    vaultCarry: ["grip", "grip"],
    vaultSwing: ["grip", "grip"],
    vaultOver: ["open", "open"],
    matLand: ["open", "open"],
    swim: ["open", "open"],
    flipTurn: ["open", "open"],
    wallPush: ["open", "open"],
    tread: ["open", "open"],
    dive: ["open", "open"],
    diveAir: ["open", "open"],
    diveFlop: ["open", "open"],
    platformStand: ["open", "open"],
    platformSpring: ["open", "open"],
    bowDraw: ["grip", "grip"],
    celebrateJump: ["fist", "fist"],
    celebrateFlex: ["fist", "fist"],
    roar: ["fist", "fist"],
    celebrateAirplane: ["open", "open"],
    celebrateDance: ["open", "open"],
    wave: ["relaxed", "open"],
    podium: ["open", "open"],
    clap: ["open", "open"],
    sadHands: ["open", "open"],
};
const OVERLAY_SLOTS = ["carry", "bow", "show", "cheer"];

let blobMaterial: StandardMaterial | null = null;
function getBlobMaterial(scene: Scene): StandardMaterial {
    if (blobMaterial && blobMaterial.getScene() === scene) return blobMaterial;
    const tex = new DynamicTexture("blobShadow", { width: 64, height: 64 }, scene, true);
    const c = tex.getContext() as unknown as CanvasRenderingContext2D;
    const g = c.createRadialGradient(32, 32, 4, 32, 32, 31);
    // dark right under the shoes, gone by the rim: where the stand's shade swallows the cast
    // shadow this is all that keeps an athlete on the ground
    g.addColorStop(0, "rgba(30,16,58,0.72)");
    g.addColorStop(0.35, "rgba(30,16,58,0.5)");
    g.addColorStop(0.7, "rgba(30,16,58,0.16)");
    g.addColorStop(1, "rgba(30,16,58,0)");
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 64);
    tex.hasAlpha = true;
    tex.update(true);
    const m = new StandardMaterial("blobMat", scene);
    m.diffuseTexture = tex;
    m.useAlphaFromDiffuseTexture = true;
    m.disableLighting = true;
    m.emissiveColor = new Color3(1, 1, 1);
    m.zOffset = -4;
    m.backFaceCulling = false;
    blobMaterial = m;
    return m;
}

/**
 * A runtime athlete: the authored character converted to Babylon nodes, driven by
 * the procedural animator. Gameplay code moves `position`/`heading` and picks clips; this
 * class takes care of pose solving, facial expressions, blinking, look-at, spring hair and
 * squash & stretch.
 */
export class Athlete {
    public readonly root: TransformNode;
    public readonly body: TransformNode;
    public readonly joints: TransformNode[] = [];
    public readonly meshes: Mesh[];
    public readonly anim: Animator;
    public readonly dims: BodyDims;
    public readonly appearance: Appearance;

    /** Yaw in radians (0 faces +Z, PI/2 faces +X). */
    public heading = 0;
    /** 0..1, drives how wide the mouth opens when straining. */
    public effort = 0;
    /** Extra whole-body lean (radians) e.g. into a curve. */
    public bank = 0;
    /** Somersault about the athlete's own side axis (radians, + = forward), for divers. */
    public tumble = 0;
    /** Twist about the athlete's long axis (radians), applied inside the somersault. */
    public twist = 0;
    /**
     * When set, the athlete turns about this world point (the centre of mass in flight), which
     * sits `pivotHeight` above the feet; the root is placed from it every frame.
     */
    public pivot: Vector3 | null = null;
    public pivotHeight = 0.6;
    /**
     * World points the hands are holding (a vaulting pole): solved after the clip, whatever the
     * body is doing, so the grip never slides. `weight` lets go.
     */
    public hold: { L: Vector3 | null; R: Vector3 | null; weight: number } | null = null;

    private readonly _solver: PoseSolver;
    private readonly _rest: readonly Vector3[];
    /** The arms were longer than they should be a moment ago. */
    private _long = false;
    private readonly _nodes: Map<string, TransformNode>;
    private _expression: Expression = "neutral";
    private _expressionTimer = 0;
    private _expressionReturn: Expression = "neutral";
    private _blinkTimer = 2 + Math.random() * 3;
    /** Time into the current blink (negative: none under way). */
    private _blinkT = -1;
    private _blinkTwice = false;
    private _winkL = 0;
    private _winkR = 0;
    /** The face's live parameters (see FACE_KEYS), their velocities and targets. */
    private readonly _faceX = new Float32Array(FACE_N);
    private readonly _faceV = new Float32Array(FACE_N);
    private readonly _faceT = new Float32Array(FACE_N);
    private _face: FacePlugin | null = null;
    private _hairBone: Bone | null = null;
    private readonly _hairVec = new Vector3();
    private _hairSkeleton: Skeleton | null = null;
    private readonly _hairBob = new Spring(0, 15, 0.22);
    private _faceTime = Math.random() * 10;
    // gaze: little darts (saccades) about a point, and the eyes leading the head onto a look target
    private _saccTimer = 0.4;
    private _saccX = 0;
    private _saccY = 0;
    private readonly _gazeX = new Spring(0, 38, 0.92);
    private readonly _gazeY = new Spring(0, 38, 0.92);
    private _lookYawRaw = 0;
    private _lookPitchRaw = 0;
    private readonly _squash = new Spring(0, 15, 0.38);
    private readonly _tailX = new Spring(0, 9, 0.22);
    private readonly _tailZ = new Spring(0, 9, 0.22);
    private readonly _headSmooth = new Float32Array(6);
    // inertia: the upper body lags behind changes of speed and overshoots as it settles
    private readonly _inertia = new Spring(0, 8.5, 0.3);
    // breathing: a phase, and how hard the athlete has been working (0..1, ebbs slowly)
    private _breath = Math.random() * Math.PI * 2;
    private _exertion = 0;
    private readonly _prevRoot = new Vector3();
    private _prevSpeed = 0;
    private _rootFrames = 0;
    private _accel = 0;
    private _lookTarget: Vector3 | null = null;
    private _lookWeight = 0;
    private _lookYaw = 0;
    private _lookPitch = 0;
    private readonly _prevHead = new Vector3();
    private _hasPrevHead = false;
    private readonly _tailRest: Quaternion;
    private _visible = true;
    private readonly _blob: Mesh;
    /** Height of the surface under the athlete for the blob shadow (null hides it). */
    public groundY: number | null = 0;

    constructor(
        scene: Scene,
        appearance: Appearance,
        public name = "athlete",
        nation?: string
    ) {
        this.appearance = appearance;
        // 1) author the character (a scene-free tree of parts)
        const built = buildChibi(appearance);
        // 2) bridge it into Babylon
        this.root = new TransformNode(`${name}-root`, scene);
        this.root.rotationQuaternion = Quaternion.Identity();
        this.body = new TransformNode(`${name}-body`, scene);
        this.body.parent = this.root;
        const converted = partsToBabylon(built.root, scene, { prefix: `${name}-` }, this.body);
        this._nodes = converted.nodes;
        this.meshes = converted.meshes;
        for (const n of JOINT_NAMES) {
            const node = this._nodes.get(n)!;
            node.rotationQuaternion ??= Quaternion.Identity();
            this.joints.push(node);
        }
        this._buildBody(scene, appearance, nation);
        const rest = JOINT_NAMES.map((n) => {
            const p = built.joints[n].position;
            return new Vector3(p.x, p.y, p.z);
        });
        this._solver = new PoseSolver(rest);
        this._rest = rest;
        const shoulderY = rest[J.hips].y + rest[J.spine].y + rest[J.chest].y + rest[J.shoulderL].y;
        this.dims = {
            legLength: built.dims.legLength,
            hipX: rest[J.thighL].x,
            shoulderX: rest[J.shoulderL].x,
            shoulderY,
            armLength: rest[J.elbowL].length() + rest[J.handL].length() + 0.06,
            height: built.dims.height,
        };
        this.anim = new Animator(this.dims);
        this.anim.play("idle", { fade: 0 });
        this._tailRest = this._nodes.get("hairTail")?.rotationQuaternion?.clone() ?? Quaternion.Identity();
        // the head wears this athlete's own face material: eyes, brows and mouth painted live
        const headMesh = this.meshes.find((m) => m.metadata?.face);
        if (headMesh) {
            const info = headMesh.metadata.face as { centre: [number, number, number]; radius: number };
            const mat = faceMaterial(scene, `${name}-face`, faceLook(appearance));
            const plugin = (mat as any).face as FacePlugin;
            plugin.geo.set([info.centre[0], info.centre[1], info.centre[2], info.radius]);
            headMesh.material = mat;
            this._face = plugin;
        }
        // hair: lit across the strands, and what hangs below the crown swings on a second bone
        const hairColor = Color3.FromHexString(appearance.hair);
        for (const m of [...this.meshes]) {
            const info = m.metadata?.hair as { flow: Float32Array; centre: [number, number, number]; swingFrom: number; swing: number; strands: number; shine: number; tail?: boolean } | undefined;
            if (!info || typeof info !== "object") continue;
            m.setVerticesData("hairFlow", info.flow, false, 4);
            const mat = hairMaterial(scene, `${name}-hair${info.tail ? "Tail" : ""}`, hairColor);
            const plugin = (mat as any).hair as HairPlugin;
            plugin.geo.set([info.centre[0], info.centre[1], info.centre[2], 0]);
            plugin.params[0] = info.shine;
            plugin.params[1] = info.strands;
            m.material = mat;
            if (!info.tail && info.swing > 0) this._skinHair(scene, m, info.swingFrom, info.swing);
        }
        const neutral = EXPRESSIONS.neutral;
        FACE_KEYS.forEach((k, i) => {
            this._faceX[i] = neutral[k];
            this._faceT[i] = neutral[k];
        });
        this.setExpression("neutral");
        this._blob = CreateDisc(`${name}-blob`, { radius: 0.56, tessellation: 24 }, scene);
        this._blob.rotation.x = Math.PI / 2;
        this._blob.material = getBlobMaterial(scene);
        this._blob.isPickable = false;
        this._blob.metadata = { noInk: true };
        for (const m of [...this.meshes, this._blob]) {
            prepare(m);
            oneShader(m);
        }
        for (const h of this._hands) draw(h.mesh, 1);
    }

    /** How large the athlete comes out on screen (pixels, head to foot): small figures are drawn simply. */
    public seenAt(px: number): void {
        if (this._hull !== Athlete.hulls) {
            this._hull = Athlete.hulls;
            for (const m of this.meshes) if (m.metadata?.hull) m.renderOutline = this._hull;
        }
        // (a little slack, so nobody stands on the line and flickers)
        const small = px < (this._small ? 290 : 260);
        const bare = px < (this._bare ? 660 : 600);
        if (small !== this._small) {
            this._small = small;
            for (const m of this.meshes) if (!this._hands.some((h) => h.mesh === m)) draw(m, small ? 1 : 0);
        }
        if (bare !== this._bare) {
            this._bare = bare;
            // a hand alone has as many triangles as a head
            for (const h of this._hands) draw(h.mesh, bare ? 1 : 0);
        }
    }

    private _small = false;
    private _bare = true;
    private _hull = false;
    /** Draw a dark shell around heads and hair: the outline of a picture that is printed without ink. */
    public static hulls = false;

    /**
     * Gives the hair mesh a two-bone skeleton: bone 0 stays with the head, bone 1 is pushed by
     * the hair springs, and each vertex follows bone 1 by how far below the crown it hangs.
     * Skinning (not a vertex-shader offset) so outlines, shadows and the ink pass all agree.
     */
    private _skinHair(scene: Scene, mesh: Mesh, from: number, swing: number): void {
        const pos = mesh.getVerticesData(VertexBuffer.PositionKind);
        if (!pos) return;
        const n = pos.length / 3;
        const idx = new Float32Array(n * 4);
        const wts = new Float32Array(n * 4);
        for (let i = 0; i < n; i++) {
            const hang = Math.max(0, Math.min(1, (from - pos[i * 3 + 1]) / 0.3));
            const w = Math.min(1, hang * hang * swing);
            idx[i * 4 + 1] = 1;
            wts[i * 4] = 1 - w;
            wts[i * 4 + 1] = w;
        }
        mesh.setVerticesData(VertexBuffer.MatricesIndicesKind, idx, false, 4);
        mesh.setVerticesData(VertexBuffer.MatricesWeightsKind, wts, false, 4);
        const sk = new Skeleton(`${this.name}-hairSkeleton`, `${this.name}-hairSkeleton`, scene);
        new Bone(`${this.name}-hairRoot`, sk, null, Matrix.Identity(), Matrix.Identity(), Matrix.Identity(), 0);
        this._hairBone = new Bone(`${this.name}-hairSway`, sk, null, Matrix.Identity(), Matrix.Identity(), Matrix.Identity(), 1);
        mesh.skeleton = sk;
        mesh.numBoneInfluencers = 2;
        this._hairSkeleton = sk;
    }

    /**
     * The sculpted body: one skinned surface for torso, neck and limbs (bones follow the joint
     * nodes the animation drives), plus rigid sculpted mitts and spike shoes.
     */
    private _buildBody(scene: Scene, look: Appearance, nation?: string): void {
        const vest = look.vest && VEST_COLORS[look.vest];
        const app = vest ? { ...look, top: vest.top, topAccent: vest.accent, shorts: vest.shorts } : look;
        const fabric = teamFabric(scene, app, nation);
        const data = sculptBody({
            height: app.height,
            build: app.build,
            pattern: fabric ? "plain" : app.kitPattern ?? patternForNation(nation ?? `${app.top}${app.topAccent}${app.shorts}`),
            wristbands: app.accessory === "wristbands" || app.accessory === "sweatbands",
        });
        const mesh = new Mesh(`${this.name}-skin`, scene);
        const vd = new VertexData();
        this._sculpt = data;
        this._skin = mesh;
        vd.positions = data.track.positions;
        vd.normals = data.track.normals;
        vd.indices = flipWinding(data.indices);
        vd.matricesIndices = data.matricesIndices;
        vd.matricesWeights = data.matricesWeights;
        vd.applyToMesh(mesh, false);
        mesh.setVerticesData("kitA", data.kitA, false, 4);
        mesh.setVerticesData("kitB", data.kitB, false, 4);
        mesh.setVerticesData("kitC", data.kitC, false, 4);
        mesh.material = kitMaterial(scene, `${this.name}-kit`, kitColors(app.skin, app.top, app.topAccent, app.shorts, app.accessoryColor), fabric);
        mesh.parent = this.body;
        mesh.isPickable = false;
        mesh.metadata = { body: true };
        this._kit = (mesh.material as any).kit as KitPlugin;
        const skeleton = new Skeleton(`${this.name}-skeleton`, `${this.name}-skeleton`, scene);
        const bones: Bone[] = [];
        for (let j = 0; j < JOINT_COUNT; j++) {
            const parentName = JOINT_PARENT[JOINT_NAMES[j]];
            const node = this.joints[j];
            const q = Quaternion.RotationYawPitchRoll(0, 0, data.bindRollZ[j]);
            const bind = Matrix.Compose(Vector3.One(), q, node.position);
            const bone = new Bone(`${this.name}-${JOINT_NAMES[j]}`, skeleton, parentName ? bones[J[parentName]] : null, bind, bind, bind, j);
            bone.linkTransformNode(node);
            bones.push(bone);
        }
        mesh.skeleton = skeleton;
        mesh.numBoneInfluencers = 4;
        // poses reach well beyond the bind pose: keep the box generous so culling never pops
        mesh.setBoundingInfo(new BoundingInfo(new Vector3(-1.4, -0.6, -1.4), new Vector3(1.4, 2.6, 1.4)));
        this.meshes.push(mesh);
        this._skeleton = skeleton;

        // bib and medal sit on the sculpted chest
        const chestY = data.jointPos[J.chest][1];
        this._nodes.get("bib")?.position.set(0, data.bibY - chestY, data.bibZ + 0.012);
        this._nodes.get("medal")?.position.set(0, data.medalY - chestY + 0.06, data.medalZ - 0.018);

        // mitts and spikes
        const limbW = 0.92 + app.build * 0.18;
        const partMat = toonMaterial(scene, "spikes", { character: true, halftone: 0.22, gloss: app.footwear === "slippers" ? 0 : app.footwear === "wellies" ? 0.5 : app.shoes === "#e8b23a" ? 0.56 : 0.16, glossPower: 58, rim: 0.19, threshold: 0.24 });
        const skinMat = toonMaterial(scene, "bridge-skin", { color: new Color3(1, 1, 1), character: true, halftone: 0.12, rim: 0.12, threshold: 0.2, skin: true });
        const skin = Color3.FromHexString(app.skin);
        const shoe = Color3.FromHexString(app.shoes);
        const shoeAccent = Color3.FromHexString(app.shoes === app.shoeAccent ? app.top : app.shoeAccent);
        const paper = Color3.FromHexString(PALETTE.paper);
        const tread = Color3.FromHexString("#271e32");
        const sole = Color3.FromHexString("#e9dcc0");
        const trim = Color3.FromHexString(app.topAccent);
        const team = Math.abs(trim.toLuminance() - shoe.toLuminance()) > 0.24 ? trim : Color3.FromHexString(app.top);
        const panels: Record<SpikePanel, Color3> = {
            upper: shoe, suede: Color3.Lerp(shoe, tread, 0.21), welt: paper,
            rubber: tread, stripe: shoeAccent, team, eyelet: Color3.FromHexString("#87674f"),
            laces: Color3.FromHexString("#fff9ea"), lining: Color3.Lerp(team, tread, 0.42),
        };
        const hex = Color3.FromHexString;
        if (app.footwear === "slippers") Object.assign(panels, { upper: hex("#a8322c"), suede: hex("#274a7a"), team: hex("#ffcf4a"), stripe: hex("#fff1d6"), laces: hex("#f0d9b0"), lining: hex("#fff1d6"), welt: hex("#c9a57a") });
        else if (app.footwear === "wellies") Object.assign(panels, { upper: hex("#2f7d4e"), suede: hex("#256440"), stripe: hex("#ffcf4a"), team: hex("#256440"), lining: hex("#1f1a2e"), welt: hex("#1f1a2e"), eyelet: hex("#ffe9ba") });
        else if (app.footwear === "quicks") Object.assign(panels, { upper: hex("#ef3d39"), suede: hex("#b3242a"), stripe: hex("#ffc83d"), team: hex("#fff1d6"), lining: hex("#22305c") });
        else if (app.footwear === "sunsets") Object.assign(panels, { stripe: hex("#1c1a36"), team: hex("#1c1a36"), lining: hex("#1c1a36") });
        const palette = SPIKE_PANELS.map((name) => panels[name]);
        const body = sculptShoe(limbW, app.footwear);
        const fade = ["#2f5fc4", "#2a9d8f", "#ffc83d", "#f28c38", "#e8432f"].map(hex);
        const shoePaint = (_x: number, _y: number, z: number, i: number): Color3 => {
            const panel = body.panels[i];
            if (app.footwear !== "sunsets" || panel > 1) return palette[panel];
            // heel to toe, the whole evening
            const t = Math.max(0, Math.min(3.999, ((z + 0.07) / 0.22) * 4));
            const c = Color3.Lerp(fade[Math.floor(t)], fade[Math.floor(t) + 1], t % 1);
            return panel ? c.scale(0.86) : c;
        };
        this._skinColor = skin;
        for (const side of ["L", "R"] as const) {
            const sgn = side === "L" ? 1 : -1;
            const joint = this._nodes.get(`hand${side}`)!;
            for (const pose of HAND_POSES) {
                const part = sculptHand(sgn, limbW, pose);
                const hand = this._rigidPart(scene, `hand${side}-${pose}`, part, () => skin, skinMat, true);
                // fingers are fine detail: the printer drops the lines between them when small
                hand.metadata = { ...hand.metadata, fine: true };
                if (pose === "stride" || pose === "fist") hand.scaling.set(1.1, 1, 1.09);
                hand.parent = joint;
                hand.setEnabled(pose === "relaxed");
                this._hands.push({ mesh: hand, side, pose, part });
            }
            const shoeMesh = this._rigidPart(scene, `shoe${side}`, body, shoePaint, partMat);
            shoeMesh.parent = this._nodes.get(`foot${side}`)!;
            this._shoes.push(shoeMesh);
            const footSkin = (_x: number, y: number) => (y < -0.0985 ? Color3.Lerp(skin, sole, 0.3) : skin);
            const foot = this._rigidPart(scene, `foot${side}`, sculptFoot(sgn, limbW), footSkin, skinMat);
            foot.metadata = { ...foot.metadata, fine: true };
            foot.parent = this._nodes.get(`foot${side}`)!;
            foot.setEnabled(false);
            this._feet.push(foot);
        }
        // fingernails (and whatever the kit later puts on the hands)
        this._paintHands();
    }

    private _sculpt: ReturnType<typeof sculptBody>;
    private _skin: Mesh;
    private _kit: KitPlugin | null = null;
    private _kitMode: KitMode = "track";
    private _kitOpts: KitOptions = {};
    private _kitBuilt = false;
    private _skinColor = new Color3(1, 1, 1);
    private readonly _hands: { mesh: Mesh; side: "L" | "R"; pose: HandPose; part: RigidPart }[] = [];
    private readonly _shoes: Mesh[] = [];
    private readonly _feet: Mesh[] = [];
    private _handPose: [HandPose, HandPose] = ["relaxed", "relaxed"];
    private _handOverride: [HandPose, HandPose] | null = null;
    private _quiver: TransformNode | null = null;

    /** The event's kit (see KitPlugin.mode): garments, shoes or bare feet, cap and goggles... */
    public setKit(mode: KitMode, opts: KitOptions = {}): void {
        const o = this._kitOpts;
        if (this._kitBuilt && mode === this._kitMode && !!o.glove === !!opts.glove && !!o.chalk === !!opts.chalk && o.cap !== false === (opts.cap !== false)) return;
        const aquatic = mode === "aquatic";
        const handsChanged = !!o.glove !== !!opts.glove || !!o.chalk !== !!opts.chalk || (this._kitMode === "archery") !== (mode === "archery");
        if (aquatic !== (this._kitMode === "aquatic")) {
            const surface = aquatic ? this._sculpt : this._sculpt.track;
            this._skin.setVerticesData(VertexBuffer.PositionKind, surface.positions, false, 3);
            this._skin.setVerticesData(VertexBuffer.NormalKind, surface.normals, false, 3);
            this._skin.setBoundingInfo(new BoundingInfo(new Vector3(-1.4, -0.6, -1.4), new Vector3(1.4, 2.6, 1.4)));
        }
        this._kitBuilt = true;
        this._kitMode = mode;
        this._kitOpts = opts;
        if (this._kit) this._kit.mode = mode;
        const capped = aquatic && opts.cap !== false;
        for (const m of this._shoes) m.setEnabled(!aquatic);
        for (const m of this._feet) m.setEnabled(aquatic);
        this._nodes.get("swimCap")?.setEnabled(capped);
        this._nodes.get("goggles")?.setEnabled(capped);
        this._goggled = false;
        for (const n of ["raceStrap", "raceGogglesL", "raceGogglesR"]) this._nodes.get(n)?.setEnabled(false);
        for (const m of this._capMarks) m.setEnabled(capped && this._seat > 0);
        this._nodes.get("hairMesh")?.setEnabled(!capped);
        this._nodes.get("hairTailMesh")?.setEnabled(!capped);
        this._nodes.get("headwearMesh")?.setEnabled(!aquatic);
        for (const n of this.body.getDescendants(false, (d) => d.name === `${this.name}-eyewear`)) n.setEnabled(!aquatic);
        if (aquatic) this._bib?.setEnabled(false);
        else if (this._bibText) this._bib?.setEnabled(true);
        if (mode === "archery") this._buildQuiver().setEnabled(true);
        else this._quiver?.setEnabled(false);
        if (handsChanged) this._paintHands();
    }

    public get kitMode(): KitMode {
        return this._kitMode;
    }

    /** Forces hand poses (null hands them back to the animation). */
    public setHands(left: HandPose | null, right: HandPose | null = left): void {
        this._handOverride = left && right ? [left, right] : null;
    }

    private _updateHands(): void {
        let want = this._handOverride;
        if (!want) {
            for (const slot of OVERLAY_SLOTS) {
                const c = this.anim.overlayClip(slot);
                if (c && HANDS_FOR[c]) {
                    want = HANDS_FOR[c]!;
                    break;
                }
            }
        }
        if (!want) {
            const c = this.anim.current;
            want = (c && HANDS_FOR[c]) || ["relaxed", "relaxed"];
        }
        if (want[0] === this._handPose[0] && want[1] === this._handPose[1]) return;
        this._handPose = [want[0], want[1]];
        for (const h of this._hands) h.mesh.setEnabled(h.pose === want[h.side === "L" ? 0 : 1]);
    }

    /** Skin, a thrower's glove (left hand), chalk dust, or an archer's finger tab (right hand). */
    private _paintHands(): void {
        const skin = this._skinColor;
        const paper = Color3.FromHexString(PALETTE.paper);
        const chalk = Color3.Lerp(skin, paper, 0.62);
        const leather = Color3.FromHexString("#4a3428");
        const cuff = Color3.FromHexString(this.appearance.topAccent);
        const tab = Color3.FromHexString("#6b4430");
        const nailCol = Color3.Lerp(skin, Color3.FromHexString("#f7d6cf"), 0.42);
        const o = this._kitOpts;
        const archery = this._kitMode === "archery";
        const c = new Color3();
        for (const h of this._hands) {
            const sgn = h.side === "L" ? 1 : -1;
            const glove = !!o.glove && h.side === "L";
            const dust = !!o.chalk && !glove;
            const fingerTab = archery && h.side === "R";
            const P = h.part.positions;
            const nails = h.part.nail;
            const n = P.length / 3;
            const colors = new Float32Array(n * 4);
            for (let i = 0; i < n; i++) {
                const x = P[i * 3];
                const y = P[i * 3 + 1];
                const z = P[i * 3 + 2];
                c.copyFrom(skin);
                const palm = x * sgn < -0.004 || z > 0.03;
                if (glove) {
                    c.copyFrom(y > -0.024 ? cuff : leather);
                } else if (fingerTab && palm && y < -0.05) {
                    c.copyFrom(tab);
                } else if (dust && (palm || y < -0.085)) {
                    // speckled, like chalk rubbed in by hand
                    const k = Math.sin(x * 913 + y * 717 + z * 431) * 0.5 + 0.5;
                    Color3.LerpToRef(skin, chalk, 0.55 + 0.45 * k, c);
                }
                if (nails && !glove && nails[i] > 0) Color3.LerpToRef(c, nailCol, nails[i], c);
                colors[i * 4] = c.r;
                colors[i * 4 + 1] = c.g;
                colors[i * 4 + 2] = c.b;
                colors[i * 4 + 3] = 1;
            }
            h.mesh.setVerticesData("color", colors, true, 4);
        }
    }

    /** A hip quiver on the right side (the draw hand's side): leather tube, fletched arrows. */
    private _buildQuiver(): TransformNode {
        if (this._quiver) return this._quiver;
        const scene = this.root.getScene();
        const q = new TransformNode(`${this.name}-quiver`, scene);
        q.parent = this._nodes.get("hips")!;
        q.position.set(-0.128, -0.03, -0.07);
        q.rotation.set(-0.3, 0, -0.1);
        const leather = toonMaterial(scene, "quiverLeather", { color: Color3.FromHexString("#7a4a2c"), character: true, halftone: 0.4, rim: 0.12, threshold: 0.2 });
        const trim = toonMaterial(scene, "quiverTrim", { color: Color3.FromHexString("#3b2a22"), character: true, halftone: 0, rim: 0.1, threshold: 0.2 });
        const fletch = toonMaterial(scene, `${this.name}-fletch`, { color: Color3.FromHexString(this.appearance.topAccent), character: true, halftone: 0, rim: 0.1, threshold: 0.2 });
        const add = (m: Mesh, mat: StandardMaterial) => {
            m.parent = q;
            m.material = mat;
            m.isPickable = false;
            m.metadata = { body: true };
            this.meshes.push(m);
        };
        const tube = CreateCylinder(`${this.name}-quiverTube`, { height: 0.34, diameterTop: 0.1, diameterBottom: 0.072, tessellation: 14 }, scene);
        tube.position.y = 0.04;
        add(tube, leather);
        const rim = CreateCylinder(`${this.name}-quiverRim`, { height: 0.03, diameter: 0.108, tessellation: 14 }, scene);
        rim.position.y = 0.2;
        add(rim, trim);
        for (let i = 0; i < 4; i++) {
            const a = (i / 4) * Math.PI * 2 + 0.4;
            const shaft = CreateCylinder(`${this.name}-arrowShaft${i}`, { height: 0.12, diameter: 0.008, tessellation: 5 }, scene);
            shaft.position.set(Math.cos(a) * 0.022, 0.26, Math.sin(a) * 0.022);
            add(shaft, trim);
            const f = CreateBox(`${this.name}-arrowFletch${i}`, { width: 0.006, height: 0.06, depth: 0.026 }, scene);
            f.position.set(Math.cos(a) * 0.024, 0.29, Math.sin(a) * 0.024);
            f.rotation.y = a;
            add(f, fletch);
        }
        this._quiver = q;
        return q;
    }

    private _skeleton: Skeleton | null = null;

    private _rigidPart(scene: Scene, name: string, part: RigidPart, paint: (x: number, y: number, z: number, index: number) => Color3, mat: StandardMaterial, updatable = false): Mesh {
        const mesh = new Mesh(`${this.name}-${name}`, scene);
        const vd = new VertexData();
        vd.positions = part.positions;
        vd.normals = part.normals;
        vd.indices = flipWinding(part.indices);
        const n = part.positions.length / 3;
        const colors = new Float32Array(n * 4);
        for (let i = 0; i < n; i++) {
            const c = paint(part.positions[i * 3], part.positions[i * 3 + 1], part.positions[i * 3 + 2], i);
            colors[i * 4] = c.r;
            colors[i * 4 + 1] = c.g;
            colors[i * 4 + 2] = c.b;
            colors[i * 4 + 3] = 1;
        }
        vd.colors = colors;
        vd.applyToMesh(mesh, updatable);
        mesh.material = mat;
        mesh.isPickable = false;
        mesh.metadata = { body: true };
        this.meshes.push(mesh);
        return mesh;
    }

    public get position(): Vector3 {
        return this.root.position;
    }

    public play(clip: ClipName, opts?: { fade?: number; speed?: number; restart?: boolean; time?: number }): void {
        this.anim.play(clip, opts);
        if (clip === "tea" && !this._cup.length) this._pour();
        for (const m of this._cup) m.setEnabled(clip === "tea");
    }

    /** A cup and a saucer, for the length of the tea break. */
    private readonly _cup: Mesh[] = [];
    private _pour(): void {
        const scene = this.root.getScene();
        const china = toonMaterial(scene, "china", { color: Color3.FromHexString("#fff4dc"), character: true, halftone: 0.12, rim: 0.12, threshold: 0.24 });
        const rim = toonMaterial(scene, "china-rim", { color: Color3.FromHexString("#e8432f"), character: true, halftone: 0, threshold: 0.24 });
        const tea = toonMaterial(scene, "tea", { color: Color3.FromHexString("#b5672c"), halftone: 0, threshold: 0.1 });
        const part = (name: string, profile: number[][], mat: StandardMaterial) => {
            const m = CreateLathe(`${this.name}-${name}`, { shape: profile.map(([r, h]) => new Vector3(r, h, 0)), tessellation: 20, sideOrientation: Mesh.DOUBLESIDE }, scene);
            m.material = mat;
            m.parent = this.root;
            m.rotationQuaternion = new Quaternion();
            m.isPickable = false;
            this._cup.push(m);
        };
        part("cup", [[0.001, 0], [0.032, 0.002], [0.052, 0.024], [0.06, 0.074], [0.055, 0.072], [0.044, 0.024], [0.001, 0.012]], china);
        part("cup-rim", [[0.059, 0.062], [0.062, 0.069], [0.061, 0.075]], rim);
        part("tea", [[0.001, 0.06], [0.056, 0.06]], tea);
        part("saucer", [[0.001, 0], [0.05, 0.001], [0.092, 0.016], [0.09, 0.02], [0.001, 0.007]], china);
        part("saucer-rim", [[0.084, 0.0135], [0.0935, 0.0175], [0.09, 0.0215]], rim);
    }

    /** China stays level whatever the wrist does, except on its way to the mouth. */
    private _serve(): void {
        const heading = Quaternion.Inverse(this.root.rotationQuaternion!);
        const at = (hand: string, up: number) => this.worldPos(hand).subtractInPlace(this.root.position).applyRotationQuaternionInPlace(heading).addInPlaceFromFloats(0, up, 0.02);
        const cup = at("gripR", -0.02);
        const saucer = at("gripL", -0.012);
        const tip = Math.max(0, Math.min(1, (cup.y - this.dims.shoulderY + 0.02) / 0.14));
        this._cup.forEach((m, i) => {
            m.position.copyFrom(i < 3 ? cup : saucer);
            if (i < 3) Quaternion.RotationYawPitchRollToRef(0, -0.75 * tip, 0, m.rotationQuaternion!);
        });
    }

    /** Joint node by name (e.g. "handR") or face/attachment node ("gripR", "medal", "head"...). */
    public node(name: string): TransformNode {
        return this._nodes.get(name)!;
    }

    /**
     * World extent of a shoe (the bare foot in the pool): what the eye judges a plant, a foul or a touch
     * by. Taken from the mesh's own vertices: a tilted foot's bounding box overshoots its sole and toe.
     */
    public footBounds(side: "L" | "R"): { min: Vector3; max: Vector3 } {
        const i = side === "L" ? 0 : 1;
        const m = this._shoes[i].isEnabled() ? this._shoes[i] : this._feet[i];
        Athlete._fresh(m);
        const w = m.getWorldMatrix();
        const pos = m.getVerticesData(VertexBuffer.PositionKind)!;
        const min = new Vector3(Infinity, Infinity, Infinity);
        const max = min.scale(-1);
        const v = new Vector3();
        for (let k = 0; k < pos.length; k += 3) {
            Vector3.TransformCoordinatesFromFloatsToRef(pos[k], pos[k + 1], pos[k + 2], w, v);
            min.minimizeInPlace(v);
            max.maximizeInPlace(v);
        }
        return { min, max };
    }

    /** World position of a joint/attachment node (uses last computed world matrices). */
    public worldPos(name: string, out = new Vector3()): Vector3 {
        const n = this._nodes.get(name)!;
        Athlete._fresh(n);
        return out.copyFrom(n.getAbsolutePosition());
    }

    /** Recomputes a node's world matrix through its whole parent chain (cached ones go stale between renders). */
    private static _fresh(n: TransformNode): void {
        const chain: TransformNode[] = [];
        for (let p: TransformNode | null = n; p; p = p.parent as TransformNode | null) chain.push(p);
        for (let i = chain.length - 1; i >= 0; i--) chain[i].computeWorldMatrix(true);
    }

    public attach(node: TransformNode, slot: string): void {
        node.parent = this._nodes.get(slot)!;
    }

    public setExpression(e: Expression, holdSeconds = 0, thenReturnTo: Expression = "neutral"): void {
        const changed = e !== this._expression;
        this._expression = e;
        this._expressionTimer = holdSeconds;
        this._expressionReturn = thenReturnTo;
        const def = EXPRESSIONS[e];
        FACE_KEYS.forEach((k, i) => (this._faceT[i] = def[k]));
        if (changed) {
            // a little pop when the face changes, and often a blink to sell it
            this._faceV[FK.eyeH] += 1.4;
            this._faceV[FK.mouthW] += 1.6;
            if (def.open > 0.3 && def.happy < 0.5 && this._blinkT < 0 && Math.random() < 0.45) this._blinkT = 0;
        }
    }

    /** Shuts one eye for a moment (a cheeky wink for the cameras). */
    public wink(side: "L" | "R" = "L", seconds = 0.45): void {
        if (side === "L") this._winkL = seconds;
        else this._winkR = seconds;
    }

    public get expression(): Expression {
        return this._expression;
    }

    /** Squash (negative) / stretch (positive) impulse, e.g. -0.25 on landing. */
    public squash(amount: number): void {
        this._squash.kick(amount * 14);
    }

    /** Arms that give a bit: up to so many times their length, when that is what it takes to reach (1: no). */
    public set elastic(times: number) {
        this._solver.elastic = times;
    }

    public lookAt(target: Vector3 | null): void {
        this._lookTarget = target ? target.clone() : null;
    }

    private _bib: Mesh | null = null;
    private _bibText = "";
    private _goggled = false;
    /** Party seat (1 or 2) printed on the bib and the cap; 0 for everyone else. */
    private _seat: 0 | Seat = 0;
    private readonly _capMarks: Mesh[] = [];

    /** Swim goggles down over the eyes for the race (true) or pushed up on the cap (false). */
    public setGoggles(down: boolean): void {
        if (this._kitMode !== "aquatic" || !this._nodes.get("swimCap")?.isEnabled(false)) return;
        this._goggled = down;
        this._nodes.get("goggles")?.setEnabled(!down);
        for (const n of ["raceStrap", "raceGogglesL", "raceGogglesR"]) this._nodes.get(n)?.setEnabled(down);
    }

    public get goggled(): boolean {
        return this._goggled;
    }

    /**
     * A party player's seat mark: a shape and a colour of their own with their number in it, printed
     * on the bib and both sides of the swim cap. Shape and number both read in shadow and in grey.
     */
    public setSeat(seat: 0 | Seat): void {
        if (seat === this._seat) return;
        this._seat = seat;
        const scene = this.root.getScene();
        if (seat && !this._capMarks.length) {
            for (const n of ["capMarkL", "capMarkR"]) {
                const tex = new DynamicTexture(`${this.name}-${n}Tex`, { width: 64, height: 64 }, scene, true);
                // a disc's uvs run the other way up from a plane's: flip both so the numeral reads
                tex.wrapU = 1;
                tex.uScale = -1;
                tex.wrapV = 1;
                tex.vScale = -1;
                const mat = toonMaterial(scene, `${this.name}-${n}`, { character: true, halftone: 0, rim: 0, threshold: 0.12 });
                mat.diffuseTexture = tex;
                // a round paper sticker on the cap with the mark printed on it
                const p = CreateDisc(`${this.name}-${n}`, { radius: 0.072, tessellation: 24 }, scene);
                p.material = mat;
                p.rotation.y = Math.PI;
                p.parent = this._nodes.get(n)!;
                p.isPickable = false;
                p.metadata = { noInk: true };
                this._capMarks.push(p);
            }
        }
        for (const m of this._capMarks) {
            if (seat) {
                const tex = (m.material as StandardMaterial).diffuseTexture as DynamicTexture;
                const c = tex.getContext() as unknown as CanvasRenderingContext2D;
                c.fillStyle = PALETTE.paper;
                c.fillRect(0, 0, 64, 64);
                drawSeatMark(c, seat, 32, 34, 25);
                tex.update(true);
            }
            m.setEnabled(!!seat && this._kitMode === "aquatic" && !!this._nodes.get("swimCap")?.isEnabled(false));
        }
        if (this._bibText) {
            const t = this._bibText;
            this._bibText = "";
            this.setBib(t);
        }
    }

    /** Race bib on the chest (null removes it). Printed like the rest of the game's graphics. */
    public setBib(text: string | null): void {
        if (text === null) {
            this._bib?.setEnabled(false);
            this._bibText = "";
            return;
        }
        const scene = this.root.getScene();
        if (!this._bib) {
            const tex = new DynamicTexture(`${this.name}-bibTex`, { width: 256, height: 172 }, scene, true);
            const mat = toonMaterial(scene, `${this.name}-bib`, { character: true, halftone: 0, rim: 0, threshold: 0.12 });
            mat.diffuseTexture = tex;
            const p = new Mesh(`${this.name}-bib`, scene);
            const { positions, indices, uvs } = this._sculpt.bib;
            const vd = new VertexData();
            vd.positions = positions;
            vd.normals = new Geo(positions, indices).computeVertexNormals().normals!;
            vd.indices = flipWinding(indices);
            vd.uvs = uvs;
            vd.applyToMesh(p);
            oneShader(p);
            p.material = mat;
            p.parent = this._nodes.get("bib")!;
            p.isPickable = false;
            p.metadata = { noInk: true };
            this._bib = p;
        }
        // no bibs in the pool
        this._bib.setEnabled(this._kitMode !== "aquatic");
        if (text === this._bibText) return;
        this._bibText = text;
        const tex = (this._bib.material as StandardMaterial).diffuseTexture as DynamicTexture;
        const c = tex.getContext() as unknown as CanvasRenderingContext2D;
        c.fillStyle = PALETTE.paper;
        c.fillRect(0, 0, 256, 172);
        const n = PALETTE.stripe.length;
        PALETTE.stripe.forEach((col, i) => {
            c.fillStyle = col;
            c.fillRect((i * 256) / n, 0, 256 / n + 1, 20);
        });
        c.fillStyle = PALETTE.ink;
        c.textAlign = "center";
        c.textBaseline = "middle";
        if (this._seat) {
            // a party player: the seat mark first, the number beside it
            drawSeatMark(c, this._seat, 64, 96, 54);
            c.fillStyle = PALETTE.ink;
            c.font = `italic 900 ${text.length > 2 ? 84 : 111}px ${FONT_DISPLAY}`;
            c.fillText(text, 179, 99, 114);
        } else {
            c.font = `italic 900 ${text.length > 2 ? 124 : 138}px ${FONT_DISPLAY}`;
            c.fillText(text, 124, 99, 201);
        }
        c.strokeStyle = PALETTE.ink;
        c.lineWidth = 9;
        c.strokeRect(0, 0, 256, 172);
        // Brass press studs at the four corners, with the same light on each rim.
        for (const x of [14, 242]) for (const y of [19, 156]) {
            c.fillStyle = PALETTE.ink;
            c.beginPath();
            c.arc(x, y, 6.8, 0, 2 * Math.PI);
            c.fill();
            c.fillStyle = "#ffcb73";
            c.beginPath();
            c.arc(x + 0.6, y - 1, 4.1, 0, 2 * Math.PI);
            c.fill();
        }
        tex.update(true);
    }

    public setShadows(gen: ShadowGenerator | null, receive = false): void {
        for (const m of this.meshes) {
            if (gen && m.metadata?.body) gen.addShadowCaster(m, false);
            m.receiveShadows = receive;
        }
    }

    public setVisible(v: boolean): void {
        if (this._visible === v) return;
        this._visible = v;
        this.root.setEnabled(v);
        this._blob.setEnabled(v);
    }

    public get visible(): boolean {
        return this._visible;
    }

    /** Hair, away for as long as something is on top of it. */
    public tuckHair(on: boolean): void {
        for (const n of ["hairMesh", "hairTailMesh"]) this._nodes.get(n)?.setEnabled(!on);
    }

    /** Clears per-event state (overlays, look-at, expression...) so the athlete starts fresh. */
    public reset(): void {
        this.anim.clearOverlays();
        this.anim.params.amount = 0;
        this.anim.params.aux = 0;
        this.anim.params.drive = 0;
        this.anim.params.wobble = 0;
        this.anim.params.touch = 0;
        this.anim.params.strideDistance = undefined;
        this.anim.params.side = 1;
        this.lookAt(null);
        this.groundY = 0;
        this.effort = 0;
        this.bank = 0;
        this.root.position.y = 0;
        this.setExpression("neutral");
    }

    /** Places the athlete and resets transient motion (springs, hair...). */
    public teleport(pos: Vector3, heading: number): void {
        this.root.position.copyFrom(pos);
        this.heading = heading;
        this._hasPrevHead = false;
        this.tumble = 0;
        this.twist = 0;
        this.pivot = null;
        this.hold = null;
        this._rootFrames = 0;
        this._accel = 0;
        this._inertia.snap(0);
        this._tailX.snap(0);
        this._tailZ.snap(0);
        this._hairBob.snap(0);
    }

    /** The highlight reel reuses this athlete after other events and ceremonies.
     * Keep the original lane bib, party markings and clothing alongside the poses. */
    public captureKit(): () => void {
        const mode = this._kitMode;
        const options = { ...this._kitOpts };
        const seat = this._seat;
        const bib = this._bibText;
        const goggles = this._goggled;
        return () => {
            this.setKit(mode, options);
            this.setSeat(seat);
            this.setBib(bib || null);
            if (mode === "aquatic") {
                this.groundY = null;
                this.setGoggles(goggles);
            }
        };
    }

    /**
     * Every node whose transform makes up the athlete's pose on screen (root, body, the joints and
     * the hair tail): what the broadcast replay records and plays back.
     */
    public replayNodes(): TransformNode[] {
        const tail = this._nodes.get("hairTail");
        const list: TransformNode[] = [this.root, this.body, ...this.joints];
        if (tail) list.push(tail);
        return list;
    }

    /** Blinks and expression easing only: lets a replayed athlete keep a living face. */
    public tickFace(dt: number): void {
        if (this._visible) this._updateFace(dt);
    }

    /** Re-seats the blob shadow under a pose that was set from outside (replay playback). */
    public syncBlob(): void {
        if (this._visible) this._updateBlob();
    }

    public update(dt: number): void {
        if (!this._visible) return;
        dt = Math.min(dt, 1 / 20);
        const q = this.root.rotationQuaternion!;
        Quaternion.RotationYawPitchRollToRef(this.heading, this.tumble, this.bank, q);
        if (this.twist !== 0) q.multiplyInPlace(Quaternion.RotationAxis(Vector3.UpReadOnly, this.twist));
        if (this.pivot) {
            const up = new Vector3(0, this.pivotHeight, 0);
            up.rotateByQuaternionToRef(q, up);
            this.root.position.copyFrom(this.pivot).subtractInPlace(up);
        }

        const pose = this.anim.update(dt);
        if (this.pivot) this._rootFrames = 0;
        else this._applyInertia(pose.rot, dt);
        this._breathe(pose.rot, dt);

        // smooth head/neck a touch for follow-through, plus look-at
        this._updateLook(dt);
        for (let k = 0; k < 2; k++) {
            const j = k === 0 ? J.neck : J.head;
            for (let a = 0; a < 3; a++) {
                const idx = k * 3 + a;
                let target = pose.rot[j * 3 + a];
                if (a === 1) target += this._lookYaw * (k === 0 ? 0.4 : 0.6) * this._lookWeight;
                if (a === 0) target += this._lookPitch * (k === 0 ? 0.3 : 0.7) * this._lookWeight;
                this._headSmooth[idx] = damp(this._headSmooth[idx], target, 16, dt);
                pose.rot[j * 3 + a] = this._headSmooth[idx];
            }
        }

        if (this.hold && this.hold.weight > 0.001) this._grip(pose, q, this.hold);
        this._solver.solve(pose);
        for (let j = 0; j < JOINT_COUNT; j++) {
            this.joints[j].rotationQuaternion!.copyFrom(this._solver.local[j]);
        }
        this.joints[J.hips].position.copyFrom(this._solver.hipsPos);
        if (this._long || this._solver.elastic > 1) {
            for (const j of [J.elbowL, J.handL, J.elbowR, J.handR]) this._rest[j].scaleToRef(this._solver.stretch[j], this.joints[j].position);
            this._long = this._solver.elastic > 1;
        }

        // squash & stretch around the feet
        const s = this._squash.update(dt);
        this.body.scaling.set(1 - s * 0.5, 1 + s, 1 - s * 0.5);

        this._updateFace(dt);
        this._updateHands();
        this._updateHair(dt, pose.rot);
        this._updateBlob();
        if (this._cup[0]?.isEnabled(false)) this._serve();
    }

    /** Turns the held world points into arm targets for the wrists (a palm short of the point). */
    private _grip(pose: Pose, q: Quaternion, hold: NonNullable<Athlete["hold"]>): void {
        const inv = Quaternion.Inverse(q);
        const d = this.dims;
        const p = new Vector3();
        const reach = new Vector3();
        for (const side of ["L", "R"] as const) {
            const at = hold[side];
            if (!at) continue;
            at.subtractToRef(this.root.position, p);
            p.rotateByQuaternionToRef(inv, p);
            reach.set(p.x - (side === "L" ? d.shoulderX : -d.shoulderX), p.y - d.shoulderY, p.z);
            const len = Math.max(1e-3, reach.length());
            p.subtractInPlace(reach.scaleInPlace(Math.min(0.055, len * 0.3) / len));
            pose.setIK(side === "L" ? "armL" : "armR", hold.weight, p.x, p.y, p.z);
        }
    }

    /**
     * Follow-through on speed changes: forward acceleration (along the heading) bends the
     * spine, chest and neck back, braking throws them and the arms forward, and a spring lets
     * it all overshoot and settle. Starting is damped so a sprinter's drive phase stays low.
     */
    private _applyInertia(rot: Float32Array, dt: number): void {
        if (dt <= 0) return;
        const p = this.root.position;
        if (this._rootFrames > 0) {
            const fx = Math.sin(this.heading);
            const fz = Math.cos(this.heading);
            const speed = ((p.x - this._prevRoot.x) * fx + (p.z - this._prevRoot.z) * fz) / dt;
            if (Math.abs(speed) > 25) {
                // a jump cut, not motion
                this._rootFrames = 0;
            } else {
                if (this._rootFrames > 1) {
                    const a = Math.max(-60, Math.min(60, (speed - this._prevSpeed) / dt));
                    this._accel = damp(this._accel, a, 14, dt);
                }
                this._prevSpeed = speed;
            }
        }
        this._prevRoot.copyFrom(p);
        this._rootFrames++;
        const a = this._accel;
        this._inertia.target = Math.max(-0.12, Math.min(0.3, a < 0 ? -a * 0.03 : -a * 0.008));
        const v = this._inertia.update(dt);
        rot[J.spine * 3] += v * 0.35;
        rot[J.chest * 3] += v * 0.45;
        rot[J.neck * 3] += v * 0.2;
        // the arms swing on: forward when braking
        rot[J.shoulderL * 3] -= v * 0.9;
        rot[J.shoulderR * 3] -= v * 0.9;
    }

    /**
     * Breathing on top of any clip: the chest opens on each breath (the neck keeps the head level),
     * slow and shallow at rest, quick and deep after effort, and masked while running.
     */
    private _breathe(rot: Float32Array, dt: number): void {
        if (dt <= 0) return;
        const speed = Math.abs(this._prevSpeed);
        const want = Math.min(1, speed / 7);
        this._exertion += (want - this._exertion) * (1 - Math.exp(-dt * (want > this._exertion ? 0.5 : 0.09)));
        this._breath += dt * (0.27 + this._exertion * 0.8) * Math.PI * 2;
        // a quick inhale, a longer exhale
        const sn = Math.sin(this._breath);
        const b = sn > 0 ? Math.pow(sn, 0.75) : sn * 0.65;
        const amp = (0.02 + this._exertion * 0.055) * (1 - Math.min(1, speed / 2.5));
        rot[J.chest * 3] -= b * amp;
        rot[J.spine * 3] -= b * amp * 0.35;
        rot[J.neck * 3] += b * amp * 0.7;
        // the arms drift with the ribcage
        rot[J.shoulderL * 3] -= b * amp * 0.25;
        rot[J.shoulderR * 3] -= b * amp * 0.25;
    }

    private _updateBlob(): void {
        const b = this._blob;
        const gy = this.groundY;
        const hips = this.joints[J.hips];
        if (gy === null || this.root.position.y < gy - 0.25) {
            b.setEnabled(false);
            return;
        }
        b.setEnabled(true);
        // follow the hips (in world space), shrink & fade as the athlete leaves the ground. The pose
        // was set a moment ago: a cached matrix would leave the shadow a stride behind.
        this.root.computeWorldMatrix(true);
        if (hips.parent && hips.parent !== this.root) (hips.parent as TransformNode).computeWorldMatrix(true);
        hips.computeWorldMatrix(true);
        const hp = hips.absolutePosition;
        const air = Math.max(0, this.root.position.y - gy);
        const k = Math.max(0.35, 1 - air * 0.45);
        b.position.set(hp.x, gy + 0.024, hp.z);
        b.scaling.set(k, k * 0.72, 1);
        b.visibility = k;
    }

    private _updateLook(dt: number): void {
        const want = this._lookTarget ? 1 : 0;
        this._lookWeight = damp(this._lookWeight, want, 5, dt);
        if (!this._lookTarget) return;
        // direction to the target in root space
        const head = this.root.position.add(new Vector3(0, this.dims.height * 0.82, 0));
        const d = this._lookTarget.subtract(head);
        const c = Math.cos(-this.heading);
        const sn = Math.sin(-this.heading);
        const lx = d.x * c + d.z * sn;
        const lz = -d.x * sn + d.z * c;
        let yaw = Math.atan2(lx, lz);
        yaw = Math.max(-1.2, Math.min(1.2, yaw));
        let pitch = -Math.atan2(d.y, Math.hypot(lx, lz));
        pitch = Math.max(-0.6, Math.min(0.5, pitch));
        this._lookYawRaw = yaw;
        this._lookPitchRaw = pitch;
        this._lookYaw = damp(this._lookYaw, yaw, 8, dt);
        this._lookPitch = damp(this._lookPitch, pitch, 8, dt);
    }

    private _updateFace(dt: number): void {
        if (this._expressionTimer > 0) {
            this._expressionTimer -= dt;
            if (this._expressionTimer <= 0) {
                this.setExpression(this._expressionReturn);
            }
        }
        this._faceTime += dt;
        const x = this._faceX;
        const v = this._faceV;
        const tgt = this._faceT;
        // every parameter on its own spring (sub-stepped: stable on long frames)
        const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
        const h = dt / steps;
        for (let i = 0; i < FACE_N; i++) {
            const [w, z] = FACE_SPRING[FACE_KEYS[i]];
            let xi = x[i];
            let vi = v[i];
            const ti = tgt[i];
            for (let k = 0; k < steps; k++) {
                vi += (-2 * z * w * vi - w * w * (xi - ti)) * h;
                xi += vi * h;
            }
            x[i] = xi;
            v[i] = vi;
        }

        // blinking: lids sweep shut in ~55 ms, rest a beat and lift again more slowly
        this._blinkTimer -= dt;
        if (this._blinkTimer <= 0 && this._blinkT < 0) {
            this._blinkT = 0;
            this._blinkTimer = 1.6 + Math.random() * 3.6;
            this._blinkTwice = Math.random() < 0.18;
        }
        let blink = 0;
        if (this._blinkT >= 0) {
            this._blinkT += dt;
            const t = this._blinkT;
            if (t < 0.055) {
                const u = t / 0.055;
                blink = u * u * (3 - 2 * u);
            } else if (t < 0.08) blink = 1;
            else if (t < 0.2) {
                const u = (t - 0.08) / 0.12;
                blink = (1 - u) * (1 - u);
            } else {
                this._blinkT = -1;
                if (this._blinkTwice) {
                    this._blinkTwice = false;
                    this._blinkTimer = 0.09;
                }
            }
        }
        this._winkL = Math.max(0, this._winkL - dt);
        this._winkR = Math.max(0, this._winkR - dt);

        // gaze: the eyes dart about between fixations, lead the head onto a look target, and settle
        const focused = this._expression === "effort" || this._expression === "grit" || this._expression === "squint" || this._expression === "determined";
        this._saccTimer -= dt;
        if (this._saccTimer <= 0) {
            this._saccTimer = focused ? 0.7 + Math.random() * 1.4 : 0.35 + Math.random() * 2.2;
            const amp = focused ? 0.1 : 0.32;
            if (Math.random() < 0.35) {
                this._saccX = 0;
                this._saccY = 0;
            } else {
                this._saccX = (Math.random() * 2 - 1) * amp;
                this._saccY = (Math.random() * 2 - 1) * amp * 0.7;
            }
        }
        const lead = this._lookWeight;
        this._gazeX.target = Math.max(-0.9, Math.min(0.9, this._saccX + (this._lookYawRaw - this._lookYaw) * 1.5 * lead));
        this._gazeY.target = Math.max(-0.8, Math.min(0.8, this._saccY - (this._lookPitchRaw - this._lookPitch) * 1.5 * lead));
        const gx = this._gazeX.update(dt);
        const gy = this._gazeY.update(dt);

        const f = this._face;
        if (!f) return;
        // lids follow the gaze a little (up: they lift; down: they drop) and close for blinks
        const open = Math.max(0, x[FK.open] + gy * 0.1 * Math.min(1, x[FK.open]));
        const focus = f.look.skew * 0.11 * Math.max(0, 1 - 1.7 * Math.abs(x[FK.smile] - 0.74));
        f.eye[0] = open * (1 + focus) * (1 - blink) * (this._winkL > 0 ? 0 : 1);
        f.eye[1] = open * (1 - focus) * (1 - blink) * (this._winkR > 0 ? 0 : 1);
        f.eye[2] = Math.max(0, Math.min(1, x[FK.lower] + (this._winkL > 0 || this._winkR > 0 ? 0.25 : 0)));
        f.eye[3] = Math.max(0, Math.min(1, x[FK.happy]));
        f.eye2[0] = x[FK.eyeW];
        f.eye2[1] = x[FK.eyeH];
        f.eye2[2] = gx;
        f.eye2[3] = gy;
        f.eye3[0] = Math.max(0.4, x[FK.pupil]);
        // brows dip a touch as the eyes close
        f.brow[0] = x[FK.browY] - blink * 0.0015;
        f.brow[1] = x[FK.browA] + f.look.browAngle * (1 - Math.min(1, Math.abs(x[FK.browA]) * 2));
        f.brow[2] = x[FK.browArch];
        let openB = Math.max(0, x[FK.openB]);
        let openT = Math.max(0, x[FK.openT]);
        const e = this._expression;
        if (e === "effort" || e === "grit" || e === "gasp") {
            // straining: the jaw works with the effort, panting when out of breath
            const pant = e === "gasp" ? 0.16 * Math.sin(this._faceTime * 11) : 0.05 * this.effort * Math.sin(this._faceTime * 30);
            openB *= 0.7 + this.effort * 0.6 + pant;
            openT *= 0.8 + this.effort * 0.4;
        } else if (e === "joy") {
            // laughing
            openB *= 1 + 0.14 * Math.sin(this._faceTime * 13);
        }
        f.mouth[0] = Math.max(0.3, x[FK.mouthW] * f.look.mouthWidth);
        f.mouth[1] = x[FK.smile] + (f.look.smile - NEUTRAL_FACE.smile) * Math.max(0, 1 - 2 * Math.abs(x[FK.smile] - NEUTRAL_FACE.smile));
        f.mouth[2] = openT;
        f.mouth[3] = openB;
        f.mouth2[0] = Math.max(0.08, x[FK.shapeT]);
        f.mouth2[1] = Math.max(0.08, x[FK.shapeB]);
        f.mouth2[2] = Math.max(0, Math.min(1, x[FK.teethT]));
        f.mouth2[3] = Math.max(0, Math.min(1, x[FK.teethB]));
        f.mouth3[0] = Math.max(0, x[FK.tongue]);
        f.mouth3[1] = Math.max(0, Math.min(1, x[FK.grit]));
        f.mouth3[2] = Math.max(0, Math.min(1, x[FK.blush] + this.effort * 0.25));
    }

    private _updateHair(dt: number, rot: Float32Array): void {
        const tail = this._nodes.get("hairTail");
        const hasTail = !!tail && tail.getChildren().length > 0;
        if (!hasTail && !this._hairBone) return;
        const head = this._nodes.get("head")!;
        const p = head.getAbsolutePosition();
        if (this._hasPrevHead && dt > 0) {
            const v = p.subtract(this._prevHead).scaleInPlace(1 / dt);
            const c = Math.cos(-this.heading);
            const sn = Math.sin(-this.heading);
            const lx = v.x * c + v.z * sn;
            const lz = -v.x * sn + v.z * c;
            // gravity: counter the accumulated pitch of the torso/head so the tail hangs down
            const pitch = rot[J.hips * 3] + rot[J.spine * 3] + rot[J.chest * 3] + rot[J.neck * 3] + rot[J.head * 3];
            this._tailX.target = Math.max(-0.5, Math.min(1.1, lz * 0.09 - v.y * 0.05 - pitch * 0.8));
            this._tailZ.target = Math.max(-0.7, Math.min(0.7, -lx * 0.09));
            // hair lags the head's rise and fall, then bounces after it (every stride, every landing)
            this._hairBob.target = Math.max(-0.035, Math.min(0.035, -v.y * 0.011));
        }
        this._prevHead.copyFrom(p);
        this._hasPrevHead = true;
        const x = this._tailX.update(dt);
        const z = this._tailZ.update(dt);
        const bob = this._hairBob.update(dt);
        if (hasTail) {
            const q = Quaternion.RotationYawPitchRoll(0, x, z);
            this._tailRest.multiplyToRef(q, tail!.rotationQuaternion!);
        }
        const bone = this._hairBone;
        if (bone) {
            // the same springs push the loose hair: back when running, out to the side in a turn
            // (through the setter: that is what marks the bone dirty)
            bone.position = this._hairVec.set(Math.max(-0.04, Math.min(0.04, z * 0.034)), bob, Math.max(-0.045, Math.min(0.03, -x * 0.032)));
        }
    }

    public dispose(): void {
        this._blob.dispose();
        disposeModels([this.root]);
        this._skeleton?.dispose();
        this._hairSkeleton?.dispose();
    }
}

/** Babylon keeps triangles clockwise; the sculptor emits them counter-clockwise. */
/** A seat's shape in its colour, rimmed in ink, with the number inside (see SEAT_LOOK). */
export function drawSeatMark(c: CanvasRenderingContext2D, seat: Seat, x: number, y: number, r: number): void {
    const { path, color, ink, fit } = SEAT_LOOK[seat];
    c.save();
    c.translate(x, y);
    c.scale(r, r);
    const shape = new Path2D(path);
    c.fillStyle = color;
    c.fill(shape);
    c.lineWidth = Math.max(3 / r, 0.16);
    c.lineJoin = "round";
    c.strokeStyle = PALETTE.ink;
    c.stroke(shape);
    c.scale(1 / r, 1 / r);
    c.fillStyle = ink;
    c.font = `italic 900 ${Math.round(r * fit[0])}px ${FONT_DISPLAY}`;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText(String(seat), 0, r * fit[1]);
    c.restore();
}

function flipWinding(src: Uint32Array): Uint32Array {
    const out = new Uint32Array(src.length);
    for (let i = 0; i < src.length; i += 3) {
        out[i] = src[i];
        out[i + 1] = src[i + 2];
        out[i + 2] = src[i + 1];
    }
    return out;
}
