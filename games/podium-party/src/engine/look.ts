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
    rose: "#d65a80",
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
// x: registration slip (px, impacts)  y: ink density mottle  z: paper fibre  w: flash (0..1)
uniform vec4 pressParams;
// x: AO radius in px at 1 m  y: strength  z: depth range (m)  w: enabled
uniform vec4 aoParams;
uniform vec3 aoTint;
// semantic ink channel (G-buffer object id): b = ink weight, g = flags (1 athlete, 2 clutter, 4 no AO, 8 fine)
uniform sampler2D idSampler;
// x: athlete line boost  y: paper haze strength  z: haze radius (px)  w: ids available
uniform vec4 inkParams2;
// x: finger width in px at 1 m   y: focal distance in metres   z: aperture relative to haze radius   w: floodlights
uniform vec4 inkParams3;

float depthAt(vec2 uv) {
    float d = abs(texture2D(depthSampler, uv).r);
    // No geometry can be closer than the 15 cm near plane. Bilinear samples on
    // the zero-cleared sky can otherwise invent foreground specks at silhouettes.
    return d < 0.14 ? 1e5 : d;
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
float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float idBits(vec4 id) {
    return id.a > 0.5 ? floor(id.g * 255.0 + 0.5) : 0.0;
}
float bit(float bits, float f) {
    return mod(floor(bits / f), 2.0);
}

void main(void) {
    // the sheet, in "720p pixels" so the texture is the same at any resolution
    vec2 pp = vUV * vec2(texel.y / texel.x, 1.0) * 720.0;
    vec3 col = texture2D(textureSampler, vUV).rgb;
    // registration slip: on big impacts the colour plates jolt out of register for a moment
    if (pressParams.x > 0.01) {
        vec2 slip = vec2(texel.x, texel.y * 0.6) * pressParams.x;
        col.r = texture2D(textureSampler, vUV + slip).r;
        col.b = texture2D(textureSampler, vUV - slip).b;
    }

    float dc = depthAt(vUV);

    // what is this pixel? (unknown pixels - sky, crowd, decals - print at the architecture weight)
    vec4 idC = inkParams2.w > 0.5 ? texture2D(idSampler, vUV) : vec4(0.0);
    float known = step(0.5, idC.a);
    if (inkParams2.w > 0.5 && known < 0.5) dc = 1e5;
    float inkW = mix(0.8, idC.b, known);
    float bits = idBits(idC);
    float hero = bit(bits, 1.0);
    float clutter = bit(bits, 2.0);
    float noAO = bit(bits, 4.0);

    // ---------------------------------------------------------------- ambient occlusion
    // Pairs of samples on opposite sides of the pixel. Inverse depth is affine across any
    // plane in screen space, so for a flat or convex surface the pair's mean equals the
    // centre; only creases and contacts (where something stands in front close by) push the
    // mean nearer. Big depth steps are ignored so nothing haloes against the far stands.
    if (aoParams.w > 0.5 && dc < 1e4 && noAO < 0.5) {
        float wc = 1.0 / dc;
        float rpx = clamp(aoParams.x / dc, 2.5, 70.0);
        float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        float occ = 0.0;
        for (int k = 0; k < 6; k++) {
            float fk = float(k);
            float ang = (fk + jitter) * 0.5236 + fk * 1.7;
            float rad = rpx * (0.3 + 0.7 * fract(fk * 0.618 + jitter * 0.5));
            vec2 o = vec2(cos(ang), sin(ang)) * rad * texel;
            float w1 = 1.0 / depthAt(vUV + o);
            float w2 = 1.0 / depthAt(vUV - o);
            float dz = dc - 2.0 / (w1 + w2);
            occ += smoothstep(0.0, aoParams.z * 0.35, dz) * (1.0 - smoothstep(aoParams.z, aoParams.z * 3.0, dz));
        }
        occ = clamp(occ / 6.0, 0.0, 1.0) * aoParams.y;
        col *= mix(vec3(1.0), aoTint, occ);
    }

    // ---------------------------------------------------------------- ink lines
    float ink = 0.0;
    if (extraParams.y > 0.5) {
        // hand-printed line: the stroke swells and thins a little along its length
        float swell = 0.78 + 0.5 * vnoise(pp / 7.0);
        // fine detail (fingers, toes) small on screen: how far it is from carrying its own lines
        float fine = inkParams2.w > 0.5 ? bit(bits, 8.0) : 0.0;
        float fineKeep = smoothstep(4.0, 9.0, inkParams3.x / (min(dc, 1e4) * inkParams.x));
        // semantic weight: hairline on cages, mullions and seating, full brush on athletes
        float lw = inkParams.x * swell * (0.5 + 0.5 * inkW) * (1.0 + inkParams2.x * hero) * mix(1.0, 0.65 + 0.35 * fineKeep, fine);
        vec2 ox = vec2(texel.x * lw, 0.0);
        vec2 oy = vec2(0.0, texel.y * lw);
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
        ink = max(silhouette, crease * 0.85) * pow(max(inkW, 0.05), 0.75);
        // fine detail: the lines between its own parts drop out while it is small on screen, so
        // a hand in the middle distance prints as a clean mitt rather than a smudge of strokes;
        // where a neighbour is something else the outline stays, thinner and lighter
        if (fine > 0.5) {
            float nb = bit(idBits(texture2D(idSampler, vUV + ox)), 8.0) + bit(idBits(texture2D(idSampler, vUV - ox)), 8.0)
                + bit(idBits(texture2D(idSampler, vUV + oy)), 8.0) + bit(idBits(texture2D(idSampler, vUV - oy)), 8.0);
            ink *= mix(0.7 + 0.3 * fineKeep, fineKeep, step(3.5, nb));
        }
        // distant geometry gets lighter, thinner-reading lines (athletes keep theirs)
        ink *= 1.0 - smoothstep(extraParams.z, extraParams.w, min(dc, 1e4)) * 0.7 * (1.0 - hero * 0.6);
    }

    // ---------------------------------------------------------------- paper haze
    // An athlete against a busy ground (the crowd, the cage, the hall's glazing, the far stands)
    // gets a rim of paper stock knocked out behind them, like a printer's trap: the figure reads
    // first, the clutter second.
    // A shallow lens on close shots. Reuse the paper trap's taps, rejecting foreground
    // colours so faces and uniforms never bleed onto the seats. Leave play and wide
    // shots deep in focus (on the range the sight and distant board must both read).
    float focus = inkParams3.y;
    float farField = smoothstep(focus * 2.1, focus * 4.5 + 4.0, dc);
    float blur = farField * (1.0 - smoothstep(5.0, 10.0, focus));
    float haze = 0.0;
    vec3 halation = vec3(0.);
    if (inkParams2.y > 0.0 && hero < 0.5 && inkParams2.w > 0.5) {
        vec3 back = col;
        float weight = 1.0;
        float hits = 0.0;
        for (int k = 0; k < 12; k++) {
            float fk = float(k);
            float a = fk * 1.0472 + (k < 6 ? 0.0 : 0.5236);
            float r = inkParams2.z * (k < 6 ? 1.0 : 2.1);
            vec2 o = vec2(cos(a), sin(a)) * r * texel;
            float hn = bit(idBits(texture2D(idSampler, vUV + o)), 1.0);
            if (hn > 0.5 && depthAt(vUV + o) < dc * 0.86) hits += k < 6 ? 1.0 : 0.6;
            if (inkParams3.w > .01 && k < 6) {
                // Catch the bright cores of illuminated signs and lamps only.
                // No extra framebuffer and no glow across the athlete's face.
                vec3 bulb = texture2D(textureSampler, vUV + o * 2.2).rgb;
                halation += bulb * smoothstep(.78, .97, dot(bulb,vec3(.36,.52,.12)));
            }
            // Two staggered rings form the aperture of the lens.
            if (blur > 0.01) {
                vec2 at = vUV + o * inkParams3.z;
                if (depthAt(at) > focus * 1.85) {
                    back += texture2D(textureSampler, at).rgb;
                    weight += 1.0;
                }
            }
        }
        col = mix(col, back / weight, blur);
        ink *= 1.0 - 0.89 * blur;
        float busy = max(clutter, step(55.0, dc));
        haze = smoothstep(0.0, 3.2, hits) * mix(0.12, 1.0, busy) * inkParams2.y;
    }

    // ---------------------------------------------------------------- print grade
    // saturation
    float luma = dot(col, vec3(0.299, 0.587, 0.114));
    col = mix(vec3(luma), col, gradeParams.y);
    // print onto paper: white -> paper stock, black -> ink
    vec3 printed = inkColor + (paperColor - inkColor) * clamp(col, 0.0, 1.0);
    col = mix(col, printed, gradeParams.x);
    // uneven press: flat colour fields take the ink a little unevenly (blotchy, low frequency),
    // strongest where there is most ink, so large areas read as printed rather than rendered
    float mottle = vnoise(pp / 46.0) * 0.55 + vnoise(pp / 13.0 + 7.3) * 0.3 + vnoise(pp / 3.1 + 2.1) * 0.15;
    float coverage = clamp(1.0 - dot(col, vec3(0.333)), 0.0, 1.0) * 0.6 + 0.4;
    col = mix(col, paperColor, (mottle - 0.45) * pressParams.y * coverage);
    col = mix(col, paperColor, haze);
    col += (1. - col) * halation * (inkParams3.w * .055);
    // ink on top
    col = mix(col, inkColor, clamp(ink, 0.0, 1.0) * (0.86 + 0.14 * mottle));
    // vignette (multiplies toward ink, like an uneven press)
    vec2 v = vUV - 0.5;
    float vig = smoothstep(0.32, 0.95, dot(v, v) * 2.2);
    col = mix(col, col * mix(vec3(1.0), inkColor * 2.2, 0.55), vig * extraParams.x);
    // paper stock: horizontal fibres and a fixed tooth. The sheet doesn't move, so neither does
    // its texture (no video noise).
    float fibre = vnoise(pp * vec2(0.22, 1.3)) * 0.6 + vnoise(pp * vec2(0.08, 0.6) + 3.7) * 0.4;
    float tooth = hash(floor(pp * 1.0)) - 0.5;
    col *= 1.0 + (fibre - 0.5) * pressParams.z;
    col += tooth * gradeParams.z;
    // flash: the sheet blown out to paper for an instant (gun, records)
    col = mix(col, paperColor * 1.04, pressParams.w);
    gl_FragColor = vec4(col, 1.0);
}
`;

/**
 * Semantic ink: meshes say how heavily the printer inks them.
 *
 *   metadata.inkWeight  0..1  (default 0.8 for the world, 1 for athletes). Use 0.25-0.45 for
 *                             cages, mullions, nets and seating; 1 for hero props.
 *   metadata.body       athlete (full-weight line, a touch wider, paper haze behind it)
 *   metadata.clutter    busy background (cage, glazing): athletes in front get the paper haze
 *   metadata.noAO       keep out of ambient occlusion (archery faces, scoreboards)
 *   metadata.fine       small jointed detail (fingers, toes): no lines between its own parts
 *                       until it is big enough on screen to carry them
 *
 * The weight and flags travel through the geometry buffer's object-id target, so the print pass
 * knows per pixel what it is inking.
 */
export const INK_WEIGHT = { hairline: 0.28, thin: 0.38, light: 0.55, world: 0.8, hero: 1 } as const;

export function inkId(m: AbstractMesh): number {
    const md = m.metadata as { inkWeight?: number; body?: boolean; clutter?: boolean; noAO?: boolean; fine?: boolean } | null;
    const w = Math.max(0, Math.min(1, md?.inkWeight ?? (md?.body ? 1 : INK_WEIGHT.world)));
    const flags = (md?.body ? 1 : 0) | (md?.clutter ? 2 : 0) | (md?.noAO ? 4 : 0) | (md?.fine ? 8 : 0);
    return (flags << 8) | Math.max(1, Math.round(w * 255));
}

/** Tags a mesh (and its descendants) with an ink weight and flags. */
export function setInk(m: AbstractMesh | { getChildMeshes(): AbstractMesh[]; metadata?: unknown }, weight: number, flags: { clutter?: boolean; noAO?: boolean } = {}, deep = true): void {
    const apply = (x: { metadata?: unknown }) => {
        x.metadata = { ...((x.metadata as object) ?? {}), inkWeight: weight, ...flags };
    };
    apply(m);
    if (deep) for (const c of m.getChildMeshes()) apply(c);
}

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
    private _ids = false;
    private _time = 0;
    public lineWidth = 1.18;
    public focusDistance = 20;
    public floodlights = 0;
    public paperStrength = 0.22;
    public saturation = 1.12;
    public grain = 0.01;
    public vignette = 0.38;
    /** Ink density variation across flat colour (uneven press). */
    public mottle = 0.045;
    /** Paper fibre strength. */
    public fibre = 0.02;
    /** Registration slip in px (set by impacts, decays on its own). */
    public slip = 0;
    /** Paper flash 0..1 (set by impacts, decays on its own). */
    public flash = 0;
    /** Ambient occlusion strength (0 disables it). */
    public ao = 0.62;
    /** World radius (m) the occlusion looks around. */
    public aoRadius = 0.42;
    public aoTint = paletteColor("#6c5c9a");
    /** Extra silhouette width on athletes (fraction). */
    public heroLine = 0.18;
    /** Paper haze behind athletes on busy grounds (0 disables it). */
    public haze = 0.39;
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
                // per-mesh ink weight and flags ride in the object-id target (see inkId)
                try {
                    gbr.enableObjectId = true;
                    gbr.objectIdProvider = inkId;
                    this._ids = true;
                } catch {
                    this._ids = false;
                }
                // Only solid, opaque geometry draws lines. The crowd (GPU-animated thin instances),
                // the sky dome, decals and blob shadows opt out with metadata.noInk.
                (gbr as any)._multiRenderTarget.renderListPredicate = (m: AbstractMesh) => !m.metadata?.noInk && m.isEnabled() && m.isVisible;
                this._gbuffer = gbr;
            }
        }
        const pp = new PostProcess(
            "print",
            "printPass",
            ["texel", "inkParams", "inkColor", "paperColor", "gradeParams", "extraParams", "pressParams", "aoParams", "aoTint", "inkParams2", "inkParams3"],
            ["depthSampler", "normalSampler", "idSampler"],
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
                effect.setTexture("idSampler", this._ids ? tex[gb.getTextureIndex(GeometryBufferRenderer.OBJECT_ID_TEXTURE_TYPE)] : null);
            } else {
                effect.setTexture("depthSampler", null);
                effect.setTexture("normalSampler", null);
                effect.setTexture("idSampler", null);
            }
            // lines scale with resolution: ~1px at 720p, ~1.5px at 1080p, 2px at 1440p+
            const width = Math.max(1, Math.min(2.2, h / 720)) * this.lineWidth;
            effect.setFloat2("texel", 1 / w, 1 / h);
            effect.setFloat4("inkParams", width, 1, 1, gb?.normalsAreUnsigned ? 1 : 0);
            effect.setColor3("inkColor", this.inkColor);
            effect.setColor3("paperColor", this.paperColor);
            effect.setFloat4("gradeParams", this.paperStrength, this.saturation, this.grain, this._time);
            effect.setFloat4("extraParams", this.vignette, hasInk ? 1 : 0, 45, 260);
            const px = Math.max(1, h / 720);
            effect.setFloat4("pressParams", this.slip * px, this.mottle, this.fibre, this.flash);
            const fov = (camera as any).fov ?? 0.8;
            const focal = h / (2 * Math.tan(fov / 2));
            effect.setFloat4("aoParams", focal * this.aoRadius, this.ao, this.aoRadius, hasInk && this.ao > 0 ? 1 : 0);
            effect.setColor3("aoTint", this.aoTint);
            effect.setFloat4("inkParams2", this.heroLine, this.haze, 3.2 * Math.max(1, h / 720), hasInk && this._ids ? 1 : 0);
            effect.setFloat4("inkParams3", focal * 0.017, this.focusDistance, 0.46, this.floodlights);

        };
        this.postProcess = pp;
    }

    /** Impacts fade by themselves, in real time (so they still fade during slow motion). */
    public tick(realDt: number): void {
        this.slip *= Math.exp(-realDt * 10);
        if (this.slip < 0.05) this.slip = 0;
        this.flash = Math.max(0, this.flash - realDt * 5);
    }

    public dispose(camera: Camera): void {
        this.postProcess.dispose(camera);
        if (this._gbuffer) {
            this._scene.disableGeometryBufferRenderer();
            this._gbuffer = null;
        }
    }
}
