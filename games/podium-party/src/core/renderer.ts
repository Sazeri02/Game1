import {
    Color3,
    Color4,
    DefaultRenderingPipeline,
    DirectionalLight,
    Engine,
    FreeCamera,
    ImageProcessingConfiguration,
    Scene,
    ShadowGenerator,
    Vector3,
    type AbstractMesh,
} from "../engine/babylon";

export interface QualitySettings {
    shadows: boolean;
    post: boolean;
    resolution: number;
}

/**
 * Owns the Babylon engine, the scene and its global rendering setup: right-handed scene
 * (Three.js convention, so bridged characters need no conversion), the sun with a shadow
 * map that follows the action, and the post-processing chain that gives the bright,
 * slightly glowy "console toon" look.
 */
export class Renderer {
    public readonly engine: Engine;
    public readonly scene: Scene;
    public readonly camera: FreeCamera;
    public readonly sun: DirectionalLight;
    public readonly shadows: ShadowGenerator;
    public pipeline: DefaultRenderingPipeline | null = null;
    public readonly sunDir = new Vector3(-0.45, -1, -0.62).normalize();
    /** Point the shadow map is centred on (usually the camera target). */
    public readonly focus = new Vector3();
    private readonly _casters: AbstractMesh[] = [];
    private _shadowRadius = 22;

    constructor(canvas: HTMLCanvasElement, quality: QualitySettings) {
        this.engine = new Engine(canvas, true, { stencil: true, preserveDrawingBuffer: false, powerPreference: "high-performance" }, false);
        const dpr = Math.min(window.devicePixelRatio || 1, 2) * quality.resolution;
        this.engine.setHardwareScalingLevel(1 / Math.max(0.5, dpr));
        const scene = new Scene(this.engine);
        scene.useRightHandedSystem = true;
        scene.clearColor = new Color4(0.75, 0.9, 1, 1);
        scene.ambientColor = new Color3(0, 0, 0);
        scene.fogMode = Scene.FOGMODE_EXP2;
        scene.fogDensity = 0.0016;
        scene.fogColor = Color3.FromHexString("#c4e6fb");
        scene.skipPointerMovePicking = true;
        this.scene = scene;

        this.camera = new FreeCamera("camera", new Vector3(0, 10, 60), scene);
        this.camera.minZ = 0.15;
        this.camera.maxZ = 2500;
        this.camera.fov = 0.8;
        this.camera.inputs.clear();

        this.sun = new DirectionalLight("sun", this.sunDir.clone(), scene);
        this.sun.intensity = 1;
        this.sun.diffuse = new Color3(1, 1, 1);
        this.sun.specular = new Color3(0, 0, 0);
        this.sun.autoUpdateExtends = false;
        this.sun.shadowMinZ = 1;
        this.sun.shadowMaxZ = 160;

        this.shadows = new ShadowGenerator(quality.shadows ? 2048 : 1024, this.sun);
        this.shadows.usePercentageCloserFiltering = true;
        this.shadows.filteringQuality = ShadowGenerator.QUALITY_MEDIUM;
        this.shadows.bias = 0.0015;
        this.shadows.normalBias = 0.01;
        this.shadows.darkness = 0.0;
        this.shadows.getShadowMap()!.refreshRate = 1;
        if (!quality.shadows) {
            this.shadows.getShadowMap()!.refreshRate = 0;
        }

        this.setPostProcessing(quality.post);
        window.addEventListener("resize", () => this.engine.resize());
    }

    public setPostProcessing(on: boolean): void {
        if (this.pipeline) {
            this.pipeline.dispose();
            this.pipeline = null;
        }
        const ip = this.scene.imageProcessingConfiguration;
        ip.contrast = 1.12;
        ip.exposure = 1.04;
        ip.toneMappingEnabled = false;
        if (!on) {
            ip.vignetteEnabled = false;
            return;
        }
        const p = new DefaultRenderingPipeline("pp", false, this.scene, [this.camera]);
        p.samples = this.engine.webGLVersion >= 2 ? 4 : 1;
        p.fxaaEnabled = this.engine.webGLVersion < 2;
        p.bloomEnabled = true;
        p.bloomThreshold = 0.82;
        p.bloomWeight = 0.28;
        p.bloomKernel = 48;
        p.bloomScale = 0.5;
        p.sharpenEnabled = true;
        p.sharpen.edgeAmount = 0.18;
        p.imageProcessingEnabled = true;
        p.imageProcessing.contrast = 1.12;
        p.imageProcessing.exposure = 1.04;
        p.imageProcessing.vignetteEnabled = true;
        p.imageProcessing.vignetteWeight = 1.4;
        p.imageProcessing.vignetteStretch = 0.4;
        p.imageProcessing.vignetteColor = new Color4(0.1, 0.12, 0.3, 0);
        p.imageProcessing.vignetteBlendMode = ImageProcessingConfiguration.VIGNETTEMODE_MULTIPLY;
        p.imageProcessing.colorCurvesEnabled = false;
        this.pipeline = p;
    }

    public addShadowCaster(m: AbstractMesh): void {
        this._casters.push(m);
    }

    public removeShadowCaster(m: AbstractMesh): void {
        const i = this._casters.indexOf(m);
        if (i >= 0) this._casters.splice(i, 1);
        const list = this.shadows.getShadowMap()!.renderList!;
        const j = list.indexOf(m);
        if (j >= 0) list.splice(j, 1);
    }

    public set shadowRadius(r: number) {
        this._shadowRadius = r;
    }

    /** Re-centres the shadow frustum on `focus` and keeps only nearby casters. */
    public updateShadows(): void {
        const r = this._shadowRadius;
        this.sun.position.copyFrom(this.focus).subtractInPlace(this.sunDir.scale(80));
        this.sun.orthoLeft = -r;
        this.sun.orthoRight = r;
        this.sun.orthoTop = r;
        this.sun.orthoBottom = -r;
        const list = this.shadows.getShadowMap()!.renderList!;
        list.length = 0;
        const r2 = (r + 4) * (r + 4);
        for (const m of this._casters) {
            if (!m.isEnabled()) continue;
            const p = m.getAbsolutePosition();
            const dx = p.x - this.focus.x;
            const dz = p.z - this.focus.z;
            if (dx * dx + dz * dz < r2) list.push(m);
        }
    }
}
