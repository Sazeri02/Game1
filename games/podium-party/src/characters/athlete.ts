import { Bone, Color3, CreateBox, CreateCylinder, CreateDisc, CreatePlane, DynamicTexture, Matrix, Mesh, Quaternion, Skeleton, StandardMaterial, TransformNode, Vector3, VertexBuffer, VertexData, type Scene, type ShadowGenerator } from "../engine/babylon";
import { BoundingInfo } from "core/Culling/boundingInfo";
import { kitColors, kitMaterial, type KitMode, type KitPlugin } from "../engine/kit";
import { PALETTE } from "../engine/look";
import { toonMaterial } from "../engine/toon";
import { FONT_DISPLAY } from "../world/paint";
import { Animator } from "../anim/animator";
import type { BodyDims, ClipName } from "../anim/clips";
import { PoseSolver } from "../anim/pose";
import { Spring, damp } from "../anim/spring";
import type { Appearance } from "./appearance";
import { partsToBabylon } from "./bridge";
import { J, JOINT_COUNT, JOINT_NAMES, JOINT_PARENT, MOUTH_VARIANTS, type MouthVariant } from "./rig";
import { HAND_POSES, patternForNation, sculptBody, sculptFoot, sculptHand, sculptShoe, type HandPose, type RigidPart } from "./sculpt/body";
import { buildChibi } from "./chibiFactory";

export type Expression = "neutral" | "happy" | "joy" | "effort" | "surprised" | "sad" | "determined" | "wince" | "grit" | "gasp" | "squint" | "shock" | "grin";

interface ExpressionDef {
    eyes: "open" | "happy" | "closed";
    eyeScale: [number, number];
    brow: number;
    browY: number;
    mouth: MouthVariant;
    mouthScale: [number, number];
}

const EXPRESSIONS: Record<Expression, ExpressionDef> = {
    neutral: { eyes: "open", eyeScale: [1, 1], brow: 0, browY: 0, mouth: "smile", mouthScale: [0.85, 0.85] },
    happy: { eyes: "open", eyeScale: [1, 1.06], brow: -0.12, browY: 0.008, mouth: "grin", mouthScale: [0.8, 0.75] },
    joy: { eyes: "happy", eyeScale: [1.1, 1.1], brow: -0.2, browY: 0.016, mouth: "grin", mouthScale: [1.1, 1.15] },
    effort: { eyes: "open", eyeScale: [1.12, 0.5], brow: 0.5, browY: -0.012, mouth: "open", mouthScale: [1.1, 0.9] },
    surprised: { eyes: "open", eyeScale: [1.25, 1.32], brow: -0.18, browY: 0.026, mouth: "o", mouthScale: [1.2, 1.3] },
    sad: { eyes: "open", eyeScale: [1, 0.78], brow: -0.45, browY: 0.004, mouth: "frown", mouthScale: [1, 1] },
    determined: { eyes: "open", eyeScale: [1.05, 0.72], brow: 0.38, browY: -0.008, mouth: "flat", mouthScale: [0.9, 1] },
    wince: { eyes: "closed", eyeScale: [1.1, 1], brow: 0.35, browY: -0.006, mouth: "flat", mouthScale: [1.1, 1] },
    /** Exertion: narrowed eyes under hard brows, teeth clenched. */
    grit: { eyes: "open", eyeScale: [1.12, 0.42], brow: 0.62, browY: -0.016, mouth: "grit", mouthScale: [1.05, 1] },
    /** Out of breath / a gulp mid-air. */
    gasp: { eyes: "open", eyeScale: [1.08, 1.12], brow: -0.28, browY: 0.02, mouth: "gasp", mouthScale: [0.95, 1.1] },
    /** Sighting: eyes slitted, brows knitted, mouth set. */
    squint: { eyes: "open", eyeScale: [1.15, 0.28], brow: 0.34, browY: -0.02, mouth: "flat", mouthScale: [0.7, 1] },
    /** Disaster (a false start, a no-throw): saucer eyes, brows up, jaw dropped. */
    shock: { eyes: "open", eyeScale: [1.34, 1.48], brow: -0.32, browY: 0.034, mouth: "gasp", mouthScale: [1.15, 1.35] },
    /** Big toothy grin, eyes creased. */
    grin: { eyes: "happy", eyeScale: [1.15, 1.05], brow: -0.22, browY: 0.018, mouth: "grin", mouthScale: [1.28, 1.05] },
};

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
    blocks: ["open", "open"],
    hurdle: ["open", "open"],
    javelinCarry: ["open", "grip"],
    javelinThrow: ["open", "grip"],
    hammerSpin: ["grip", "grip"],
    hammerRelease: ["grip", "grip"],
    swim: ["open", "open"],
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
    g.addColorStop(0, "rgba(20,20,50,0.55)");
    g.addColorStop(0.6, "rgba(20,20,50,0.3)");
    g.addColorStop(1, "rgba(20,20,50,0)");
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

    private readonly _solver: PoseSolver;
    private readonly _nodes: Map<string, TransformNode>;
    private _expression: Expression = "neutral";
    private _expressionTimer = 0;
    private _expressionReturn: Expression = "neutral";
    private _blinkTimer = 2 + Math.random() * 3;
    private _blink = 0;
    private readonly _eyeX = new Spring(1, 22, 0.55);
    private readonly _eyeY = new Spring(1, 22, 0.55);
    private readonly _browA = new Spring(0, 18, 0.7);
    private readonly _browY = new Spring(0, 18, 0.7);
    private readonly _mouthX = new Spring(1, 20, 0.5);
    private readonly _mouthY = new Spring(1, 20, 0.5);
    private readonly _squash = new Spring(0, 15, 0.38);
    private readonly _tailX = new Spring(0, 9, 0.22);
    private readonly _tailZ = new Spring(0, 9, 0.22);
    private readonly _headSmooth = new Float32Array(6);
    // inertia: the upper body lags behind changes of speed and overshoots as it settles
    private readonly _inertia = new Spring(0, 8.5, 0.3);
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
    private readonly _browRest: Quaternion[] = [];
    private _visible = true;
    private readonly _blob: Mesh;
    /** Height of the surface under the athlete for the blob shadow (null hides it). */
    public groundY: number | null = 0;

    constructor(
        scene: Scene,
        appearance: Appearance,
        public name = "athlete"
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
        this._buildBody(scene, appearance);
        const rest = JOINT_NAMES.map((n) => {
            const p = built.joints[n].position;
            return new Vector3(p.x, p.y, p.z);
        });
        this._solver = new PoseSolver(rest);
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
        for (const b of ["browL", "browR"]) {
            const mesh = this._nodes.get(b)?.getChildren()[0] as TransformNode | undefined;
            this._browRest.push(mesh?.rotationQuaternion?.clone() ?? Quaternion.Identity());
        }
        this.setExpression("neutral");
        this._blob = CreateDisc(`${name}-blob`, { radius: 0.42, tessellation: 16 }, scene);
        this._blob.rotation.x = Math.PI / 2;
        this._blob.material = getBlobMaterial(scene);
        this._blob.isPickable = false;
        this._blob.metadata = { noInk: true };
    }

    /**
     * The sculpted body: one skinned surface for torso, neck and limbs (bones follow the joint
     * nodes the animation drives), plus rigid sculpted mitts and spike shoes.
     */
    private _buildBody(scene: Scene, app: Appearance): void {
        const data = sculptBody({
            height: app.height,
            build: app.build,
            pattern: app.kitPattern ?? patternForNation(`${app.top}${app.topAccent}${app.shorts}`),
            wristbands: app.accessory === "wristbands" || app.accessory === "sweatbands",
        });
        const mesh = new Mesh(`${this.name}-skin`, scene);
        const vd = new VertexData();
        vd.positions = data.positions;
        vd.normals = data.normals;
        vd.indices = flipWinding(data.indices);
        vd.matricesIndices = data.matricesIndices;
        vd.matricesWeights = data.matricesWeights;
        vd.applyToMesh(mesh, false);
        mesh.setVerticesData("kitA", data.kitA, false, 4);
        mesh.setVerticesData("kitB", data.kitB, false, 4);
        mesh.setVerticesData("kitC", data.kitC, false, 4);
        mesh.material = kitMaterial(scene, `${this.name}-kit`, kitColors(app.skin, app.top, app.topAccent, app.shorts, app.accessoryColor));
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
        this._nodes.get("bib")?.position.set(0, data.bibY - chestY, data.bibZ + 0.004);
        this._nodes.get("medal")?.position.set(0, data.medalY - chestY + 0.06, data.medalZ - 0.018);

        // mitts and spikes
        const limbW = 0.92 + app.build * 0.18;
        const partMat = toonMaterial(scene, "bridge-vc", { color: new Color3(1, 1, 1), character: true, halftone: 0.4, rim: 0.14, threshold: 0.2 });
        const skinMat = toonMaterial(scene, "bridge-skin", { color: new Color3(1, 1, 1), character: true, halftone: 0.12, rim: 0.12, threshold: 0.2, skin: true });
        const skin = Color3.FromHexString(app.skin);
        const shoe = Color3.FromHexString(app.shoes);
        const shoeAccent = Color3.FromHexString(app.shoeAccent);
        const paper = Color3.FromHexString(PALETTE.paper);
        const sole = Color3.FromHexString("#e9dcc0");
        const shoePaint = (x: number, y: number, z: number): Color3 => {
            if (y < -0.078) return sole;
            const ax = Math.abs(x);
            // two retro side stripes sweeping back from the laces
            const d = (z - 0.03) * 0.5 + (y + 0.04) * 0.86;
            if (ax > 0.028 && y < -0.022 && y > -0.074 && (Math.abs(d) < 0.0075 || Math.abs(d + 0.024) < 0.0075)) return shoeAccent;
            // heel tab
            if (z < -0.07 && y > -0.07) return shoeAccent;
            // lace panel
            if (ax < 0.021 && y > -0.032 && z > 0.0 && z < 0.1) return paper;
            return shoe;
        };
        this._skinColor = skin;
        for (const side of ["L", "R"] as const) {
            const sgn = side === "L" ? 1 : -1;
            const joint = this._nodes.get(`hand${side}`)!;
            for (const pose of HAND_POSES) {
                const part = sculptHand(sgn, limbW, pose);
                const hand = this._rigidPart(scene, `hand${side}-${pose}`, part, () => skin, skinMat, true);
                hand.parent = joint;
                hand.setEnabled(pose === "relaxed");
                this._hands.push({ mesh: hand, side, pose, part });
            }
            const shoeMesh = this._rigidPart(scene, `shoe${side}`, sculptShoe(limbW), shoePaint, partMat);
            shoeMesh.parent = this._nodes.get(`foot${side}`)!;
            this._shoes.push(shoeMesh);
            const footSkin = (_x: number, y: number) => (y < -0.0985 ? Color3.Lerp(skin, sole, 0.3) : skin);
            const foot = this._rigidPart(scene, `foot${side}`, sculptFoot(sgn, limbW), footSkin, skinMat);
            foot.parent = this._nodes.get(`foot${side}`)!;
            foot.setEnabled(false);
            this._feet.push(foot);
        }
    }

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
        this._kitBuilt = true;
        this._kitMode = mode;
        this._kitOpts = opts;
        if (this._kit) this._kit.mode = mode;
        const aquatic = mode === "aquatic";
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
        this._paintHands();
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
        const o = this._kitOpts;
        const archery = this._kitMode === "archery";
        const c = new Color3();
        for (const h of this._hands) {
            const sgn = h.side === "L" ? 1 : -1;
            const glove = !!o.glove && h.side === "L";
            const dust = !!o.chalk && !glove;
            const fingerTab = archery && h.side === "R";
            const P = h.part.positions;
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

    private _rigidPart(scene: Scene, name: string, part: RigidPart, paint: (x: number, y: number, z: number) => Color3, mat: StandardMaterial, updatable = false): Mesh {
        const mesh = new Mesh(`${this.name}-${name}`, scene);
        const vd = new VertexData();
        vd.positions = part.positions;
        vd.normals = part.normals;
        vd.indices = flipWinding(part.indices);
        const n = part.positions.length / 3;
        const colors = new Float32Array(n * 4);
        for (let i = 0; i < n; i++) {
            const c = paint(part.positions[i * 3], part.positions[i * 3 + 1], part.positions[i * 3 + 2]);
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
        this._expression = e;
        this._expressionTimer = holdSeconds;
        this._expressionReturn = thenReturnTo;
        const def = EXPRESSIONS[e];
        for (const eye of ["eyeL", "eyeR"]) {
            const n = this._nodes.get(eye);
            if (!n) continue;
            for (const c of n.getChildren() as TransformNode[]) {
                const name = c.name.replace(`${this.name}-`, "");
                if (name === "open" || name === "happy" || name === "closed") {
                    c.setEnabled(name === def.eyes);
                }
            }
        }
        const mouth = this._nodes.get("mouth");
        if (mouth) {
            for (const c of mouth.getChildren() as TransformNode[]) {
                const name = c.name.replace(`${this.name}-`, "");
                if ((MOUTH_VARIANTS as readonly string[]).includes(name)) {
                    c.setEnabled(name === def.mouth);
                }
            }
        }
        this._eyeX.target = def.eyeScale[0];
        this._eyeY.target = def.eyeScale[1];
        this._browA.target = def.brow;
        this._browY.target = def.browY;
        this._mouthX.target = def.mouthScale[0];
        this._mouthY.target = def.mouthScale[1];
        // little pop when the face changes
        this._eyeY.kick(1.5);
        this._mouthY.kick(2);
    }

    public get expression(): Expression {
        return this._expression;
    }

    /** Squash (negative) / stretch (positive) impulse, e.g. -0.25 on landing. */
    public squash(amount: number): void {
        this._squash.kick(amount * 14);
    }

    public lookAt(target: Vector3 | null): void {
        this._lookTarget = target ? target.clone() : null;
    }

    private _bib: Mesh | null = null;
    private _bibText = "";
    private _goggled = false;
    /** Party seat (1 or 2) printed on the bib and the cap; 0 for everyone else. */
    private _seat: 0 | 1 | 2 = 0;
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
     * A party player's seat mark: P1 a disc, P2 a triangle, each with its numeral, printed on the
     * bib and both sides of the swim cap. Shape and numeral both read in shadow and in monochrome.
     */
    public setSeat(seat: 0 | 1 | 2): void {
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
            const tex = new DynamicTexture(`${this.name}-bibTex`, { width: 128, height: 96 }, scene, true);
            // planes are mirrored in the right-handed scene: flip U so the number reads correctly
            tex.wrapU = 1;
            tex.uScale = -1;
            const mat = toonMaterial(scene, `${this.name}-bib`, { character: true, halftone: 0, rim: 0, threshold: 0.12 });
            mat.diffuseTexture = tex;
            const p = CreatePlane(`${this.name}-bib`, { width: 0.15, height: 0.112 }, scene);
            p.material = mat;
            p.rotation.y = Math.PI;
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
        c.fillRect(0, 0, 128, 96);
        const n = PALETTE.stripe.length;
        PALETTE.stripe.forEach((col, i) => {
            c.fillStyle = col;
            c.fillRect((i * 128) / n, 0, 128 / n + 1, 12);
        });
        c.fillStyle = PALETTE.ink;
        c.textAlign = "center";
        c.textBaseline = "middle";
        if (this._seat) {
            // a party player: the seat mark first, the number beside it
            drawSeatMark(c, this._seat, 34, 56, 27);
            c.fillStyle = PALETTE.ink;
            c.font = `italic 800 ${text.length > 2 ? 40 : 54}px ${FONT_DISPLAY}`;
            c.fillText(text, 94, 58);
        } else {
            c.font = `italic 800 ${text.length > 2 ? 62 : 72}px ${FONT_DISPLAY}`;
            c.fillText(text, 64, 58);
        }
        c.strokeStyle = PALETTE.ink;
        c.lineWidth = 6;
        c.strokeRect(0, 0, 128, 96);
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

    /** Clears per-event state (overlays, look-at, expression...) so the athlete starts fresh. */
    public reset(): void {
        this.anim.clearOverlays();
        this.anim.params.amount = 0;
        this.anim.params.aux = 0;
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
        this._rootFrames = 0;
        this._accel = 0;
        this._inertia.snap(0);
        this._tailX.snap(0);
        this._tailZ.snap(0);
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

        this._solver.solve(pose);
        for (let j = 0; j < JOINT_COUNT; j++) {
            this.joints[j].rotationQuaternion!.copyFrom(this._solver.local[j]);
        }
        this.joints[J.hips].position.copyFrom(this._solver.hipsPos);

        // squash & stretch around the feet
        const s = this._squash.update(dt);
        this.body.scaling.set(1 - s * 0.5, 1 + s, 1 - s * 0.5);

        this._updateFace(dt);
        this._updateHands();
        this._updateHair(dt, pose.rot);
        this._updateBlob();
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

    private _updateBlob(): void {
        const b = this._blob;
        const gy = this.groundY;
        const hips = this.joints[J.hips];
        if (gy === null || this.root.position.y < gy - 0.25) {
            b.setEnabled(false);
            return;
        }
        b.setEnabled(true);
        // follow the hips (in world space), shrink & fade as the athlete leaves the ground
        const hp = hips.getAbsolutePosition();
        const air = Math.max(0, this.root.position.y - gy);
        const k = Math.max(0.35, 1 - air * 0.45);
        b.position.set(hp.x, gy + 0.015, hp.z);
        b.scaling.set(k, k, 1);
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
        // blinking
        this._blinkTimer -= dt;
        if (this._blinkTimer <= 0) {
            this._blink = 0.13;
            this._blinkTimer = 1.8 + Math.random() * 3.5;
        }
        let blinkScale = 1;
        if (this._blink > 0) {
            this._blink -= dt;
            const u = 1 - Math.max(0, this._blink) / 0.13;
            blinkScale = Math.abs(u * 2 - 1) * 0.9 + 0.1;
        }
        const ex = this._eyeX.update(dt);
        const ey = this._eyeY.update(dt) * (EXPRESSIONS[this._expression].eyes === "open" ? blinkScale : 1);
        for (const e of ["eyeL", "eyeR"]) {
            this._nodes.get(e)?.scaling.set(ex, ey, 1);
        }
        const ba = this._browA.update(dt);
        const by = this._browY.update(dt);
        const browL = this._nodes.get("browL")?.getChildren()[0] as TransformNode | undefined;
        const browR = this._nodes.get("browR")?.getChildren()[0] as TransformNode | undefined;
        if (browL && browR) {
            browL.position.y = by;
            browR.position.y = by;
            Quaternion.RotationYawPitchRollToRef(0, 0, ba, browL.rotationQuaternion!);
            Quaternion.RotationYawPitchRollToRef(0, 0, -ba, browR.rotationQuaternion!);
        }
        const mx = this._mouthX.update(dt);
        let my = this._mouthY.update(dt);
        if (this._expression === "effort" || this._expression === "grit" || this._expression === "gasp") {
            my *= 0.7 + this.effort * 0.6 + Math.sin(performance.now() * 0.03) * 0.05 * this.effort;
        }
        // mouths print a size up from the sculpt so they read at broadcast distance
        this._nodes.get("mouth")?.scaling.set(mx * 1.45, my * 1.45, 1);
    }

    private _updateHair(dt: number, rot: Float32Array): void {
        const tail = this._nodes.get("hairTail");
        if (!tail || !tail.getChildren().length) return;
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
        }
        this._prevHead.copyFrom(p);
        this._hasPrevHead = true;
        const x = this._tailX.update(dt);
        const z = this._tailZ.update(dt);
        const q = Quaternion.RotationYawPitchRoll(0, x, z);
        this._tailRest.multiplyToRef(q, tail.rotationQuaternion!);
    }

    public dispose(): void {
        this._blob.dispose();
        for (const m of this.meshes) if (m.material && (m.material as any).kit) m.material.dispose();
        this.root.dispose(false, true);
        this._skeleton?.dispose();
    }
}

/** Babylon keeps triangles clockwise; the sculptor emits them counter-clockwise. */
/** P1: an ink-rimmed vermilion disc; P2: an ink-rimmed cobalt triangle. The numeral sits inside. */
export function drawSeatMark(c: CanvasRenderingContext2D, seat: 1 | 2, x: number, y: number, r: number): void {
    c.save();
    c.beginPath();
    if (seat === 1) c.arc(x, y, r * 0.86, 0, Math.PI * 2);
    else {
        c.moveTo(x, y - r);
        c.lineTo(x + r * 0.98, y + r * 0.72);
        c.lineTo(x - r * 0.98, y + r * 0.72);
        c.closePath();
    }
    c.fillStyle = seat === 1 ? PALETTE.vermilion : PALETTE.cobalt;
    c.fill();
    c.lineWidth = Math.max(3, r * 0.16);
    c.strokeStyle = PALETTE.ink;
    c.stroke();
    c.fillStyle = PALETTE.paper;
    c.font = `italic 900 ${Math.round(r * (seat === 1 ? 1.15 : 0.95))}px ${FONT_DISPLAY}`;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText(String(seat), x, y + (seat === 1 ? 1 : r * 0.24));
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
