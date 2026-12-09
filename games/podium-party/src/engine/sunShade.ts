import { Camera, Color4, Constants, FreeCamera, Matrix, RenderTargetTexture, ShaderMaterial, Vector3, type AbstractMesh, type Scene } from "./babylon";
import { ShaderStore } from "core/Engines/shaderStore";

/**
 * Sun shade: the venue's architecture (stands, roof, crown fins, floodlight pylons, the pool
 * hall's glazing) baked into depth maps seen from the sun. Every toon material samples them, so
 * the big shapes of the building throw long, crisp afternoon shadows across the track, the
 * infield and the seats, printed in the same violet shade and halftone as everything else.
 *
 * Two cascades:
 *  - FAR covers the whole venue at a modest density and is baked once per venue.
 *  - NEAR is a square frustum around the action (the event's own area, or the camera target
 *    snapped to a coarse grid) at ~3 cm a texel. It is re-baked only when the snapped centre
 *    moves, and the snap is a whole number of texels so the shadow edges never swim.
 *
 * The toon shader reads both with a 3x3 tent PCF (16 taps, bilinear weights) and only then
 * thresholds the result into a cel edge, anti-aliased by its own screen-space footprint: the
 * stair-steps a single nearest-sampled map leaves on the lane lines and the runway are gone.
 */
ShaderStore.ShadersStore["sunShadeDepthVertexShader"] = `
precision highp float;
attribute vec3 position;
uniform mat4 world;
uniform mat4 viewProjection;
varying float vDepth;
void main(void) {
    vec4 p = viewProjection * world * vec4(position, 1.0);
    gl_Position = p;
    vDepth = p.z / p.w * 0.5 + 0.5;
}`;

ShaderStore.ShadersStore["sunShadeDepthFragmentShader"] = `
precision highp float;
varying float vDepth;
void main(void) {
    gl_FragColor = vec4(vDepth, 0.0, 0.0, 1.0);
}`;

export interface ShadeArea {
    /** Centre of the volume to cover (world). */
    center: Vector3;
    /** Half extents of an axis-aligned box around the centre that must be covered. */
    half: Vector3;
}

/** One sun-space depth map with its camera. */
export class ShadeCascade {
    public readonly texture: RenderTargetTexture;
    public readonly matrix = Matrix.Identity();
    public readonly camera: FreeCamera;
    /** Depth comparison bias (map units). */
    public bias = 0.001;
    public enabled = 0;

    constructor(
        scene: Scene,
        name: string,
        public readonly width: number,
        public readonly height: number,
        material: ShaderMaterial
    ) {
        const caps = scene.getEngine().getCaps();
        const type = caps.textureFloatRender ? Constants.TEXTURETYPE_FLOAT : Constants.TEXTURETYPE_HALF_FLOAT;
        this.texture = new RenderTargetTexture(name, { width, height }, scene, false, true, type, false, Constants.TEXTURE_NEAREST_SAMPLINGMODE, true, false, false, Constants.TEXTUREFORMAT_R);
        this.texture.wrapU = Constants.TEXTURE_CLAMP_ADDRESSMODE;
        this.texture.wrapV = Constants.TEXTURE_CLAMP_ADDRESSMODE;
        this.texture.refreshRate = RenderTargetTexture.REFRESHRATE_RENDER_ONCE;
        this.texture.clearColor = new Color4(1, 1, 1, 1);
        this.texture.renderList = [];
        this.camera = new FreeCamera(`${name}Cam`, new Vector3(0, 100, 0), scene, false);
        this.camera.mode = Camera.ORTHOGRAPHIC_CAMERA;
        this.camera.minZ = 1;
        this.camera.maxZ = 900;
        this.camera.inputs.clear();
        this.texture.activeCamera = this.camera;
        this._material = material;
        scene.customRenderTargets.push(this.texture);
    }

    private readonly _material: ShaderMaterial;

    public setCasters(casters: AbstractMesh[]): void {
        const list = this.texture.renderList!;
        list.length = 0;
        for (const m of casters) {
            list.push(m);
            this.texture.setMaterialForRendering(m, this._material);
        }
        this.enabled = casters.length ? 1 : 0;
    }

    /**
     * Aims the sun camera so the box is covered. `square` keeps the frustum square (the near
     * cascade); otherwise the short side grows to the map's aspect so texels stay square.
     */
    public frame(sunDir: Vector3, area: ShadeArea, snap = 0): void {
        const cam = this.camera;
        // the sun camera's orientation only depends on the sun, so snapping in its view space
        // keeps texel rows locked to the same world lines from one bake to the next
        const eye = sunDir.scale(400);
        cam.position.copyFrom(eye);
        cam.setTarget(Vector3.Zero());
        cam.computeWorldMatrix();
        const view = cam.getViewMatrix();
        let minX = Infinity,
            maxX = -Infinity,
            minY = Infinity,
            maxY = -Infinity,
            minD = Infinity,
            maxD = -Infinity;
        const p = new Vector3();
        for (let i = 0; i < 8; i++) {
            p.set(area.center.x + (i & 1 ? 1 : -1) * area.half.x, area.center.y + (i & 2 ? 1 : -1) * area.half.y, area.center.z + (i & 4 ? 1 : -1) * area.half.z);
            Vector3.TransformCoordinatesToRef(p, view, p);
            minX = Math.min(minX, p.x);
            maxX = Math.max(maxX, p.x);
            minY = Math.min(minY, p.y);
            maxY = Math.max(maxY, p.y);
            minD = Math.min(minD, Math.abs(p.z));
            maxD = Math.max(maxD, Math.abs(p.z));
        }
        // casters well above the box (the roof, pylons) must still land in the map
        cam.minZ = Math.max(1, minD - 160);
        cam.maxZ = maxD + 30;
        // depth bias in map units: a fixed slice of the range, a little more for coarse maps
        this.bias = (snap ? 0.12 : 0.25) / (cam.maxZ - cam.minZ);
        const w = maxX - minX;
        const h = maxY - minY;
        const aspect = this.width / this.height;
        let hw = w / 2,
            hh = h / 2;
        if (w / h > aspect) hh = hw / aspect;
        else hw = hh * aspect;
        let cx = (minX + maxX) / 2;
        let cy = (minY + maxY) / 2;
        if (snap > 0) {
            cx = Math.round(cx / snap) * snap;
            cy = Math.round(cy / snap) * snap;
        }
        cam.orthoLeft = cx - hw;
        cam.orthoRight = cx + hw;
        cam.orthoBottom = cy - hh;
        cam.orthoTop = cy + hh;
    }

    public refresh(): void {
        this.camera.getProjectionMatrix(true);
        this.camera.getViewMatrix(true).multiplyToRef(this.camera.getProjectionMatrix(true), this.matrix);
        this.texture.resetRefreshCounter();
    }

    /** Key that changes whenever the framing does (to skip redundant re-bakes). */
    public get key(): string {
        const c = this.camera;
        return `${c.orthoLeft?.toFixed(2)}|${c.orthoBottom?.toFixed(2)}|${c.orthoRight?.toFixed(2)}`;
    }
}

export class SunShade {
    /** The live instance (the toon plugin reads it). */
    public static current: SunShade | null = null;

    /** Venue-wide cascade, baked once per venue. */
    public readonly far: ShadeCascade;
    /** High-density cascade around the action. */
    public readonly near: ShadeCascade;
    /** 1 = shade on, 0 = off (e.g. a venue with no baked casters). */
    public enabled = 0;
    /** How dark the baked shade gets on characters (they keep a little key light so faces read). */
    public characterStrength = 0.78;
    /** Half size (m) of the near cascade's square footprint. */
    public readonly nearHalf: number;
    private readonly _material: ShaderMaterial;
    private readonly _sunDir: Vector3;
    private _area: ShadeArea | null = null;
    private _pinned: ShadeArea | null = null;
    private readonly _focus = new Vector3(0, 0, 0);
    private _nearKey = "";

    /** Compatibility: the far map's size. */
    public get width(): number {
        return this.far.width;
    }
    public get height(): number {
        return this.far.height;
    }
    public get texture(): RenderTargetTexture {
        return this.far.texture;
    }
    public get matrix(): Matrix {
        return this.far.matrix;
    }
    public get bias(): number {
        return this.far.bias;
    }

    public setSunDirection(dir: Vector3): void {
        this._sunDir.copyFrom(dir).normalize();
    }

    constructor(
        private readonly _scene: Scene,
        /** Direction toward the sun (normalised). */
        sunDir: Vector3,
        /** Texel budget per side: high quality 2048, low 1024. */
        size = 2048
    ) {
        this._sunDir = sunDir.clone().normalize();
        this._material = new ShaderMaterial("sunShadeDepth", _scene, "sunShadeDepth", { attributes: ["position"], uniforms: ["world", "viewProjection"] });
        this._material.backFaceCulling = false;
        this.far = new ShadeCascade(_scene, "sunShadeFar", size, Math.round(size * 0.8), this._material);
        this.near = new ShadeCascade(_scene, "sunShadeNear", size, size, this._material);
        // 64 m across: 2048 texels -> 3.1 cm, 1024 -> 6.3 cm
        this.nearHalf = 32;
        SunShade.current = this;
    }

    /** Points the far cascade at the venue and re-bakes both. */
    public setArea(area: ShadeArea, casters: AbstractMesh[]): void {
        this._area = { center: area.center.clone(), half: area.half.clone() };
        this.far.setCasters(casters);
        this.near.setCasters(casters);
        this.far.frame(this._sunDir, area);
        this.far.refresh();
        this.enabled = casters.length ? 1 : 0;
        this._nearKey = "";
        this._frameNear(true);
    }

    /**
     * Pins the near cascade to an event's own area (the straight, a runway, the hammer cage).
     * Pass null to let it follow the camera again.
     */
    public pin(area: ShadeArea | null): void {
        this._pinned = area ? { center: area.center.clone(), half: area.half.clone() } : null;
        this._frameNear(true);
    }

    /** Follows the action: re-bakes the near cascade when the snapped centre moves. */
    public follow(focus: Vector3): void {
        this._focus.copyFrom(focus);
        if (!this._pinned) this._frameNear(false);
    }

    private _frameNear(force: boolean): void {
        if (!this.near.enabled) return;
        const half = this.nearHalf;
        const texel = (half * 2) / this.near.width;
        // re-centre in 8 m steps, rounded to whole texels so the bake never shifts by a fraction
        const snap = Math.round(8 / texel) * texel;
        let area: ShadeArea;
        if (this._pinned) {
            const h = this._pinned.half;
            const r = Math.min(half, Math.max(h.x, h.z));
            area = { center: this._pinned.center, half: new Vector3(r, Math.max(h.y, 6), r) };
        } else {
            area = { center: new Vector3(this._focus.x, 1, this._focus.z), half: new Vector3(half * 0.7, 6, half * 0.7) };
        }
        this.near.frame(this._sunDir, area, snap);
        // a fixed footprint regardless of the box: square, nearHalf * 2 across
        const cam = this.near.camera;
        const cx = (cam.orthoLeft! + cam.orthoRight!) / 2;
        const cy = (cam.orthoBottom! + cam.orthoTop!) / 2;
        cam.orthoLeft = cx - half;
        cam.orthoRight = cx + half;
        cam.orthoBottom = cy - half;
        cam.orthoTop = cy + half;
        const key = this.near.key;
        if (!force && key === this._nearKey) return;
        this._nearKey = key;
        this.near.refresh();
    }

    /** Re-bake on the next frame (and keep the matrices in step with the cameras). */
    public refresh(): void {
        if (this._area) this.far.frame(this._sunDir, this._area);
        this.far.refresh();
        this._nearKey = "";
        this._frameNear(true);
    }
}
