import { Color3, PostProcess, Texture, type AbstractMesh, type Camera, type Scene } from "./babylon";
import { GeometryBufferRenderer } from "core/Rendering/geometryBufferRenderer";
import { ShaderStore } from "core/Engines/shaderStore";

/**
 * The game's art direction lives here: a 1970s sports-broadcast / screen-print look.
 *
 *  - INK: every silhouette and crease gets a dark aubergine line (screen-space, from a geometry
 *    buffer), thicker up close and fading with distance so the stands don't turn to scribble.
 *  - PAPER: whites are never pure - the whole frame is printed onto warm cream stock, blacks lift
 *    to ink, and a faint paper grain sits on top.
 *  - Materials (toon.ts) add a cool violet shade side with halftone dots in the shadows.
 *
 * Everything colour-related is defined once in PALETTE so the UI (CSS) and the 3D world share it.
 */
export const PALETTE = {
    ink: "#1f1a2e",
    paper: "#f6eedc",
    paperDeep: "#e9dcc0",
    shade: "#6a6aa0",
    // the five-band "podium stripe" that runs through the whole identity
    stripe: ["#e4472f", "#f2913a", "#f5c54a", "#2a9d8f", "#2f58b8"],
    vermilion: "#e4472f",
    tangerine: "#f2913a",
    butter: "#f5c54a",
    teal: "#2a9d8f",
    cobalt: "#2f58b8",
    plum: "#7b4b8e",
    olive: "#7fa047",
    lagoon: "#3d9fc4",
    gold: "#e8b23a",
    silver: "#b9bcc6",
    bronze: "#c27a43",
} as const;

ShaderStore.ShadersStore["printPassFragmentShader"] = `
precision highp float;
varying vec2 vUV;
uniform sampler2D textureSampler;
uniform sampler2D depthSampler;
uniform sampler2D normalSampler;
uniform vec2 texel;
// x: line width (px)  y: depth sensitivity  z: crease sensitivity  w: normals unsigned (0/1)
uniform vec4 inkParams;
uniform vec3 inkColor;
uniform vec3 paperColor;
// x: paper strength  y: saturation  z: grain  w: time
uniform vec4 gradeParams;
// x: vignette strength  y: ink enabled  z: line fade start  w: line fade end
uniform vec4 extraParams;

float depthAt(vec2 uv) {
    float d = abs(texture2D(depthSampler, uv).r);
    return d < 1e-4 ? 1e5 : d;
}
vec3 normalAt(vec2 uv) {
    vec3 n = texture2D(normalSampler, uv).xyz;
    return inkParams.w > 0.5 ? n * 2.0 - 1.0 : n;
}
float hash(vec2 p) {
    p = fract(p * vec2(443.897, 441.423));
    p += dot(p, p.yx + 19.19);
    return fract((p.x + p.y) * p.x);
}

void main(void) {
    vec3 col = texture2D(textureSampler, vUV).rgb;

    // ---------------------------------------------------------------- ink lines
    float ink = 0.0;
    float dc = depthAt(vUV);
    if (extraParams.y > 0.5) {
        vec2 ox = vec2(texel.x * inkParams.x, 0.0);
        vec2 oy = vec2(0.0, texel.y * inkParams.x);
        float dl = depthAt(vUV - ox);
        float dr = depthAt(vUV + ox);
        float dd = depthAt(vUV - oy);
        float du = depthAt(vUV + oy);
        // Second derivative of depth: ~0 across flat or gently curved surfaces (even at grazing
        // angles), large where the surface ends. Positive only on the NEAR side of a silhouette,
        // so the line hugs the foreground object.
        float lap = max(dl + dr - 2.0 * dc, du + dd - 2.0 * dc) / dc;
        float silhouette = smoothstep(0.08 * inkParams.y, 0.22 * inkParams.y, lap);
        // creases: normals turning sharply between neighbours
        vec3 nc = normalAt(vUV);
        float crease = 0.0;
        if (dc < 1e4) {
            float c1 = 1.0 - dot(nc, normalAt(vUV + ox));
            float c2 = 1.0 - dot(nc, normalAt(vUV + oy));
            float c3 = 1.0 - dot(nc, normalAt(vUV - ox));
            float c4 = 1.0 - dot(nc, normalAt(vUV - oy));
            crease = smoothstep(0.32 * inkParams.z, 0.6 * inkParams.z, max(max(c1, c2), max(c3, c4)));
            // ignore creases on the far side of a depth step (the near object owns that line)
            float nearest = min(min(dl, dr), min(dd, du));
            crease *= step(dc, nearest * 1.04 + 0.02);
        }
        ink = max(silhouette, crease * 0.85);
        // distant geometry gets lighter, thinner-reading lines
        ink *= 1.0 - smoothstep(extraParams.z, extraParams.w, min(dc, 1e4)) * 0.7;
    }

    // ---------------------------------------------------------------- print grade
    // saturation
    float luma = dot(col, vec3(0.299, 0.587, 0.114));
    col = mix(vec3(luma), col, gradeParams.y);
    // print onto paper: white -> paper stock, black -> ink
    vec3 printed = inkColor + (paperColor - inkColor) * clamp(col, 0.0, 1.0);
    col = mix(col, printed, gradeParams.x);
    // ink on top
    col = mix(col, inkColor, clamp(ink, 0.0, 1.0));
    // vignette (multiplies toward ink, like an uneven press)
    vec2 v = vUV - 0.5;
    float vig = smoothstep(0.32, 0.95, dot(v, v) * 2.2);
    col = mix(col, col * mix(vec3(1.0), inkColor * 2.2, 0.55), vig * extraParams.x);
    // paper grain: changes at 12 fps so it reads as stock, not as noise
    float frame = floor(gradeParams.w * 12.0);
    float g = hash(gl_FragCoord.xy + frame * 17.0) - 0.5;
    col += g * gradeParams.z;
    gl_FragColor = vec4(col, 1.0);
}
`;

export interface PrintPassOptions {
    ink: boolean;
    samples: number;
}

/** Hex "#rrggbb" -> Color3 (sRGB values used as-is, like the rest of the game). */
export function paletteColor(hex: string): Color3 {
    return Color3.FromHexString(hex);
}

/**
 * The single full-screen pass that gives the game its printed look. It also owns MSAA for the
 * scene render (it is the camera's first post-process).
 */
export class PrintPass {
    public readonly postProcess: PostProcess;
    private _gbuffer: GeometryBufferRenderer | null = null;
    private _time = 0;
    public lineWidth = 1;
    public paperStrength = 0.62;
    public saturation = 1.12;
    public grain = 0.035;
    public vignette = 0.55;
    public inkColor = paletteColor(PALETTE.ink);
    public paperColor = paletteColor(PALETTE.paper);

    constructor(
        private readonly _scene: Scene,
        camera: Camera,
        opts: PrintPassOptions
    ) {
        const engine = _scene.getEngine();
        if (opts.ink) {
            const gbr = _scene.enableGeometryBufferRenderer(1);
            if (gbr) {
                gbr.renderTransparentMeshes = false;
                // Only solid, opaque geometry draws lines. The crowd (GPU-animated thin instances),
                // the sky dome, decals and blob shadows opt out with metadata.noInk.
                (gbr as any)._multiRenderTarget.renderListPredicate = (m: AbstractMesh) => !m.metadata?.noInk && m.isEnabled() && m.isVisible;
                this._gbuffer = gbr;
            }
        }
        const pp = new PostProcess(
            "print",
            "printPass",
            ["texel", "inkParams", "inkColor", "paperColor", "gradeParams", "extraParams"],
            ["depthSampler", "normalSampler"],
            1,
            camera,
            Texture.BILINEAR_SAMPLINGMODE,
            engine,
            false
        );
        pp.samples = opts.samples;
        pp.onApply = (effect) => {
            this._time += engine.getDeltaTime() / 1000;
            const w = engine.getRenderWidth();
            const h = engine.getRenderHeight();
            const gb = this._gbuffer;
            const hasInk = !!gb;
            if (gb) {
                const tex = gb.getGBuffer().textures;
                effect.setTexture("depthSampler", tex[gb.getTextureIndex(GeometryBufferRenderer.DEPTH_TEXTURE_TYPE)]);
                effect.setTexture("normalSampler", tex[gb.getTextureIndex(GeometryBufferRenderer.NORMAL_TEXTURE_TYPE)]);
            } else {
                effect.setTexture("depthSampler", null);
                effect.setTexture("normalSampler", null);
            }
            // lines scale with resolution: ~1px at 720p, ~1.5px at 1080p, 2px at 1440p+
            const width = Math.max(1, Math.min(2.2, h / 720)) * this.lineWidth;
            effect.setFloat2("texel", 1 / w, 1 / h);
            effect.setFloat4("inkParams", width, 1, 1, gb?.normalsAreUnsigned ? 1 : 0);
            effect.setColor3("inkColor", this.inkColor);
            effect.setColor3("paperColor", this.paperColor);
            effect.setFloat4("gradeParams", this.paperStrength, this.saturation, this.grain, this._time);
            effect.setFloat4("extraParams", this.vignette, hasInk ? 1 : 0, 45, 260);
        };
        this.postProcess = pp;
    }

    public dispose(camera: Camera): void {
        this.postProcess.dispose(camera);
        if (this._gbuffer) {
            this._scene.disableGeometryBufferRenderer();
            this._gbuffer = null;
        }
    }
}
