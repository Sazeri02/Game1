import { Camera, Color4, Constants, FreeCamera, Matrix, RenderTargetTexture, ShaderMaterial, Vector3, type AbstractMesh, type Scene } from "./babylon";
import { ShaderStore } from "core/Engines/shaderStore";

/**
 * Sun shade: the venue's architecture (stands, roof, crown fins, floodlight pylons, the pool
 * hall's glazing) baked once into a high resolution depth map seen from the sun. Every toon
 * material samples it, so the big shapes of the building throw long, crisp afternoon shadows
 * across the track, the infield and the seats - printed in the same violet shade and halftone as
 * everything else. It is static (re-baked only when the venue changes), so it costs one texture
 * lookup per pixel and no extra draw calls per frame.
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

export class SunShade {
    /** The live instance (the toon plugin reads it). */
    public static current: SunShade | null = null;

    public readonly texture: RenderTargetTexture;
    public readonly matrix = Matrix.Identity();
    /** 1 = shade on, 0 = off (e.g. a venue with no baked casters). */
    public enabled = 0;
    /** How dark the baked shade gets on characters (they keep a little key light so faces read). */
    public characterStrength = 0.78;
    /** Depth comparison bias (map units). */
    public bias = 0.001;
    public readonly width: number;
    public readonly height: number;
    private readonly _camera: FreeCamera;
    private readonly _material: ShaderMaterial;
    private readonly _sunDir: Vector3;

    public setSunDirection(dir: Vector3): void {
        this._sunDir.copyFrom(dir).normalize();
    }

    constructor(
        private readonly _scene: Scene,
        /** Direction toward the sun (normalised). */
        sunDir: Vector3,
        maxSize = 3072
    ) {
        this._sunDir = sunDir.clone().normalize();
        const engine = _scene.getEngine();
        const caps = engine.getCaps();
        const type = caps.textureFloatRender && caps.textureFloatLinearFiltering ? Constants.TEXTURETYPE_FLOAT : Constants.TEXTURETYPE_HALF_FLOAT;
        // the venue is wider than it is deep: size the map to the footprint seen from the sun
        this.width = maxSize;
        this.height = Math.round(maxSize * 0.8);
        this.texture = new RenderTargetTexture("sunShade", { width: this.width, height: this.height }, _scene, false, true, type, false, Constants.TEXTURE_NEAREST_SAMPLINGMODE, true, false, false, Constants.TEXTUREFORMAT_R);
        this.texture.wrapU = Constants.TEXTURE_CLAMP_ADDRESSMODE;
        this.texture.wrapV = Constants.TEXTURE_CLAMP_ADDRESSMODE;
        this.texture.refreshRate = RenderTargetTexture.REFRESHRATE_RENDER_ONCE;
        this.texture.clearColor = new Color4(1, 1, 1, 1);
        this.texture.renderList = [];
        this._camera = new FreeCamera("sunShadeCam", new Vector3(0, 100, 0), _scene, false);
        this._camera.mode = Camera.ORTHOGRAPHIC_CAMERA;
        this._camera.minZ = 1;
        this._camera.maxZ = 900;
        this._camera.inputs.clear();
        this.texture.activeCamera = this._camera;
        this._material = new ShaderMaterial("sunShadeDepth", _scene, "sunShadeDepth", { attributes: ["position"], uniforms: ["world", "viewProjection"] });
        this._material.backFaceCulling = false;
        _scene.customRenderTargets.push(this.texture);
        SunShade.current = this;
    }

    /** Points the sun camera so the box is covered, and re-bakes. */
    public setArea(area: ShadeArea, casters: AbstractMesh[]): void {
        const L = this._sunDir;
        const cam = this._camera;
        cam.position.copyFrom(area.center).addInPlace(L.scale(400));
        cam.setTarget(area.center);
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
        cam.minZ = Math.max(1, minD - 40);
        cam.maxZ = maxD + 20;
        // depth bias in map units: ~0.25 m, whatever the depth range
        this.bias = 0.25 / (cam.maxZ - cam.minZ);
        // keep texels square: grow the short side to the map's aspect
        const w = maxX - minX;
        const h = maxY - minY;
        const aspect = this.width / this.height;
        let hw = w / 2,
            hh = h / 2;
        if (w / h > aspect) hh = hw / aspect;
        else hw = hh * aspect;
        const cx = (minX + maxX) / 2;
        const cy = (minY + maxY) / 2;
        cam.orthoLeft = cx - hw;
        cam.orthoRight = cx + hw;
        cam.orthoBottom = cy - hh;
        cam.orthoTop = cy + hh;
        const list = this.texture.renderList!;
        list.length = 0;
        for (const m of casters) {
            list.push(m);
            this.texture.setMaterialForRendering(m, this._material);
        }
        this.enabled = casters.length ? 1 : 0;
        this.refresh();
    }

    /** Re-bake on the next frame (and keep the matrix in step with the camera). */
    public refresh(): void {
        this._camera.getProjectionMatrix(true);
        this._camera.getViewMatrix().multiplyToRef(this._camera.getProjectionMatrix(true), this.matrix);
        this.texture.resetRefreshCounter();
    }
}
