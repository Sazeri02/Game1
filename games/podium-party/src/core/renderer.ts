import { Color3, Color4, DirectionalLight, Engine, FreeCamera, Scene, ShadowGenerator, Vector3, type AbstractMesh } from "../engine/babylon";
import { PALETTE, PrintPass } from "../engine/look";
import type { Picture } from "../game/machine";
import { ToonLighting } from "../engine/toon";
import { readyEverything } from "../engine/ready";
import { SunShade } from "../engine/sunShade";
import { thriftyShadows } from "../engine/thrift";
import { SplitView } from "./split";

/**
 * The afternoon sun: high enough to light the faces of the far stand and the infield, low
 * enough to rake across the straight, so runners chase it with their shadows trailing behind them.
 * Azimuth is measured from +Z (the main stand) toward +X, in degrees.
 */
export const SUN = { azimuth: 78, elevation: 39 };
/** Afternoon sun for the pool hall: low, through the +z glazing, so the light reaches the water. */
export const HALL_SUN = { azimuth: 24, elevation: 34 };

export function sunDirection(azDeg: number, elDeg: number): Vector3 {
    const az = (azDeg * Math.PI) / 180;
    const el = (elDeg * Math.PI) / 180;
    return new Vector3(-Math.sin(az) * Math.cos(el), -Math.sin(el), -Math.cos(az) * Math.cos(el));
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
    public print: PrintPass | null = null;
    /** For several pictures at once. */
    public readonly split: SplitView;
    /** Baked shade of the venue architecture (see engine/sunShade.ts). */
    public readonly sunShade: SunShade;
    /** Direction the sunlight travels (from the sun toward the ground). */
    public readonly sunDir = sunDirection(SUN.azimuth, SUN.elevation);
    /** Point the shadow map is centred on (usually the camera target). */
    public readonly focus = new Vector3();
    private readonly _casters: AbstractMesh[] = [];
    /** those close enough to the action to be worth a shadow this frame */
    private readonly _near: AbstractMesh[] = [];
    private _shadowRadius = 22;

    constructor(canvas: HTMLCanvasElement, quality: Picture) {
        this.engine = new Engine(canvas, true, { stencil: true, preserveDrawingBuffer: false, powerPreference: "high-performance" }, false);
        this.setResolution(quality.resolution);
        const scene = new Scene(this.engine);
        scene.useRightHandedSystem = true;
        scene.clearColor = Color4.FromHexString(PALETTE.paper + "ff");
        scene.ambientColor = new Color3(0, 0, 0);
        scene.fogMode = Scene.FOGMODE_EXP2;
        scene.fogDensity = 0.0016;
        // haze is the sky's horizon cream: distant things fade into the paper like a print
        scene.fogColor = Color3.FromHexString("#f2e2c0");
        scene.skipPointerMovePicking = true;
        this.scene = scene;

        this.camera = new FreeCamera("camera", new Vector3(0, 10, 60), scene);
        this.camera.minZ = 0.15;
        this.camera.maxZ = 2500;
        this.camera.fov = 0.8;
        this.camera.inputs.clear();

        ToonLighting.sunDir.copyFrom(this.sunDir).scaleInPlace(-1);
        this.sunShade = new SunShade(scene, ToonLighting.sunDir, quality.shadows ? 2048 : 1024);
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
        const map = this.shadows.getShadowMap()!;
        // The engine watches this list, and works every material's lighting out again when it stops being
        // empty: it gets all the casters once, and what is worth drawing is picked beside it.
        map.renderList = this._casters;
        map.getCustomRenderList = () => this._near;
        thriftyShadows(this.shadows);

        this.split = new SplitView(
            this.engine,
            scene,
            this.camera,
            (shot, i) => {
                const lens = this.print?.lens;
                if (!lens) return;
                lens.focusDistance = Math.max(Vector3.Distance(shot.position, shot.target), 10.5);
                lens.look(i + 1);
            },
            () => this.print?.gbuffer?.getGBuffer() ?? null
        );
        this.setPicture(quality);
        window.addEventListener("resize", () => {
            this.engine.resize();
            if (this.split.count) this.split.fit();
        });
    }

    /** Compiles whatever is in the scene and has not been drawn yet. Call it while nobody can see. */
    public ready(patience?: number): Promise<boolean> {
        return readyEverything({ scene: this.scene, camera: this.camera, shadows: this.shadows, casters: this._casters, ink: this.print?.gbuffer ?? null }, patience);
    }

    /** The graphics chip and driver as they describe themselves, for an error report. */
    public describe(): string {
        const { renderer, version } = this.engine.getInfo();
        return `${renderer} (${version})`;
    }

    /** Share of the screen's own pixels to draw (never less than half a pixel a side). */
    public setResolution(share: number): void {
        const dpr = Math.min(window.devicePixelRatio || 1, 2) * share;
        this.engine.setHardwareScalingLevel(1 / Math.max(0.5, dpr));
        if (this.split?.count) this.split.fit();
    }

    /** Moves the sun (lighting, dynamic shadows and the baked shade). The caller re-bakes. */
    public setSun(azDeg: number, elDeg: number): void {
        this.sunDir.copyFrom(sunDirection(azDeg, elDeg));
        this.sun.direction.copyFrom(this.sunDir);
        ToonLighting.sunDir.copyFrom(this.sunDir).scaleInPlace(-1);
        this.sunShade.setSunDirection(ToonLighting.sunDir);
    }

    /** Sets up the picture as the settings ask for it (all but its resolution). */
    public setPicture(q: Picture): void {
        this.shadows.getShadowMap()!.refreshRate = q.shadows ? 1 : 0;
        if (this.print) {
            this.print.dispose(this.camera);
            this.print = null;
        }
        const ip = this.scene.imageProcessingConfiguration;
        ip.contrast = 1.0;
        ip.exposure = 1.0;
        ip.toneMappingEnabled = false;
        ip.vignetteEnabled = false;
        // The print pass is the whole look (ink lines + paper grade). Without ink there is no geometry
        // buffer, and so no lens either: only the paper grade and smooth edges.
        this.print = new PrintPass(this.scene, this.camera, { ink: q.post, lens: q.lens, samples: q.edges });
        this.print.broadcast = this._broadcast;
    }

    private _broadcast = 0;
    /** Which broadcast look the picture has (engine/look.ts). It outlives a change of settings. */
    public set broadcast(look: number) {
        this._broadcast = look;
        if (this.print) this.print.broadcast = look;
    }

    public addShadowCaster(m: AbstractMesh): void {
        this._casters.push(m);
    }

    public removeShadowCaster(m: AbstractMesh): void {
        const i = this._casters.indexOf(m);
        if (i >= 0) this._casters.splice(i, 1);
        const j = this._near.indexOf(m);
        if (j >= 0) this._near.splice(j, 1);
    }

    public set shadowRadius(r: number) {
        this._shadowRadius = r;
    }

    /** Re-centres the shadow frustum on `focus` and keeps only nearby casters. */
    public updateShadows(): void {
        // the sun shade's near cascade follows the action (re-bakes only on an 8 m snap)
        this.sunShade.follow(this.focus);
        const r = this._shadowRadius;
        this.sun.position.copyFrom(this.focus).subtractInPlace(this.sunDir.scale(80));
        this.sun.orthoLeft = -r;
        this.sun.orthoRight = r;
        this.sun.orthoTop = r;
        this.sun.orthoBottom = -r;
        const list = this._near;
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
