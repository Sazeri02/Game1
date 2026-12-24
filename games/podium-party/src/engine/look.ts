import { Color3, PostProcess, Texture, type AbstractMesh, type Camera, type Scene } from "./babylon";
import { GeometryBufferRenderer } from "core/Rendering/geometryBufferRenderer";
import { ShaderStore } from "core/Engines/shaderStore";
import { FxaaPostProcess } from "core/PostProcesses/fxaaPostProcess";
import { LensStack } from "./lens";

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
    indigo: "#4c4a9e",
    meadow: "#3f9a63",
    coral: "#ee7a5c",
    cocoa: "#95583a",
    claret: "#9c2f4a",
    gold: "#e8b23a",
    silver: "#b9bcc6",
    bronze: "#c27a43",
} as const;

ShaderStore.ShadersStore["printPassFragmentShader"] = `
precision highp float;
varying vec2 vUV;
// with the lens in front of the plate this is its wide glow and the picture is in sceneSampler;
// without it (post-processing off) this is the picture itself
uniform sampler2D textureSampler;
#ifdef LENS
uniform sampler2D sceneSampler;
uniform sampler2D tightSampler;
#define PICTURE sceneSampler
#else
#define PICTURE textureSampler
#endif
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
// semantic ink channel (G-buffer object id): b = ink weight, g = flags
// (1 athlete, 2 clutter, 4 no AO, 8 fine, 16 floor)
uniform sampler2D idSampler;
// x: athlete line boost  y: paper haze strength  z: haze radius (px)  w: ids available
uniform vec4 inkParams2;
// x: finger width in px at 1 m   y: contrast   z: how far lines take the colour under them   w: floodlights
uniform vec4 inkParams3;
// x: tight bloom  y: wide bloom  z: shadow tint amount  w: highlight tint amount
uniform vec4 glowParams;
uniform vec3 shadowTint;
uniform vec3 lightTint;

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

// Broadcast looks: the finished picture, printed or transmitted some other way. They are earned
// (game/unlocks.ts) and chosen in the studio; 0 is the house style.
uniform float broadcast;
vec3 inkOver(vec3 sheet, vec3 ink, float cover) {
    return sheet * mix(vec3(1.0), ink, clamp(cover, 0.0, 1.0));
}
float screenDot(vec2 p, float angle, float size, float cover) {
    float c = cos(angle);
    float s = sin(angle);
    vec2 q = mat2(c, s, -s, c) * p / size;
    float d = length(fract(q) - 0.5);
    float r = sqrt(clamp(cover, 0.0, 1.0)) * 0.72;
    return smoothstep(r + 0.09, r - 0.09, d);
}
vec3 broadcastLook(vec3 col, vec2 pp) {
    float L = dot(col, vec3(0.299, 0.587, 0.114));
    vec3 paper = vec3(0.985, 0.945, 0.86);
    if (broadcast < 1.5) {
        // two inks: a warm plate for what is lit and red, a dark one for the drawing, overprinted
        float warm = clamp((col.r - col.b) * 1.35 + 0.1, 0.0, 1.0);
        float cool = clamp((1.0 - L) * 1.35 - warm * 0.42 - 0.12, 0.0, 1.0);
        vec3 sheet = inkOver(paper, vec3(1.0, 0.38, 0.24), mix(warm, screenDot(pp, 0.79, 4.2, warm), 0.5));
        return inkOver(sheet, vec3(0.1, 0.17, 0.5), mix(cool, screenDot(pp, 0.26, 4.2, cool), 0.45) + smoothstep(0.24, 0.08, L));
    }
    if (broadcast < 2.5) {
        // worn tape: the colour smears off the drawing, and a tired head leaves its mark now and then
        float line = floor(pp.y / 1.5);
        float t = gradeParams.w;
        float band = smoothstep(0.045, 0.0, abs(fract(vUV.y + t * 0.031) - 0.5) - 0.02);
        float jump = (hash(vec2(line, floor(t * 12.0))) - 0.5) * 0.006 * band;
        vec3 a = texture2D(PICTURE, vUV + vec2(texel.x * 5.0 + jump, 0.0)).rgb;
        vec3 b = texture2D(PICTURE, vUV - vec2(texel.x * 3.0 - jump, 0.0)).rgb;
        vec3 smear = vec3(a.r, mix(a.g, b.g, 0.5), b.b);
        vec3 chroma = smear - dot(smear, vec3(0.299, 0.587, 0.114));
        vec3 tape = vec3(L * 0.93 + 0.045) + chroma * 1.02;
        tape += (hash(vec2(floor(pp.x / 2.0), line) + floor(t * 12.0)) - 0.5) * (0.05 + 0.1 * band);
        return tape * (0.965 + 0.035 * sin(pp.y * 4.2)) + band * 0.035;
    }
    if (broadcast < 3.5) {
        // the old set: one gun, a curved tube and four hundred and five lines
        vec2 q = vUV * 2.0 - 1.0;
        float tube = 1.0 - 0.5 * smoothstep(0.75, 1.7, length(q * vec2(1.0, 0.92)));
        float g = pow(clamp(L * 1.12, 0.0, 1.0), 0.92);
        g = mix(g, g * g * (3.0 - 2.0 * g), 0.55) * tube;
        g *= 0.93 + 0.07 * sin(pp.y * 3.14159);
        return mix(vec3(0.035, 0.045, 0.07), vec3(0.93, 0.98, 1.0), g);
    }
    if (broadcast < 4.5) {
        // a postcard that has been in a window since the summer it was bought
        vec3 faded = mix(vec3(L), col, 0.66);
        faded = mix(vec3(0.3, 0.2, 0.26), vec3(1.0, 0.955, 0.83), pow(clamp(faded, 0.0, 1.0), vec3(0.86, 0.94, 1.1)));
        float grain = screenDot(pp, 0.5, 2.7, 1.0 - L);
        float sun = smoothstep(0.75, 0.0, length((vUV - vec2(0.94, 0.96)) * vec2(1.3, 1.0)));
        return mix(faded, faded * 0.9, grain * 0.45) + vec3(0.2, 0.09, 0.01) * sun;
    }
    // sunset print: ink, plum, red, orange, sun, paper
    float k = clamp((L - 0.04) * 1.12, 0.0, 1.0) * 5.0;
    vec3 c = mix(vec3(0.085, 0.06, 0.2), vec3(0.36, 0.13, 0.4), smoothstep(0.0, 1.0, k));
    c = mix(c, vec3(0.83, 0.2, 0.24), smoothstep(1.0, 2.0, k));
    c = mix(c, vec3(0.96, 0.49, 0.2), smoothstep(2.0, 3.0, k));
    c = mix(c, vec3(1.0, 0.78, 0.33), smoothstep(3.0, 4.0, k));
    c = mix(c, paper, smoothstep(4.0, 5.0, k));
    return mix(c, col, 0.2);
}

void main(void) {
    // the sheet, in "720p pixels" so the texture is the same at any resolution
    vec2 pp = vUV * vec2(texel.y / texel.x, 1.0) * 720.0;
    vec4 plate = texture2D(PICTURE, vUV);
    vec3 col = plate.rgb;
    // registration slip: on big impacts the colour plates jolt out of register for a moment
    if (pressParams.x > 0.01) {
        vec2 slip = vec2(texel.x, texel.y * 0.6) * pressParams.x;
        col.r = texture2D(PICTURE, vUV + slip).r;
        col.b = texture2D(PICTURE, vUV - slip).b;
    }
    float soft = 0.0;
    #ifdef LENS
    soft = plate.a;
    #endif

    float dc = depthAt(vUV);

    // what is this pixel? (unknown pixels - sky, crowd, decals - print at the architecture weight)
    vec4 idC = inkParams2.w > 0.5 ? texture2D(idSampler, vUV) : vec4(0.0);
    float known = step(0.5, idC.a);
    if (inkParams2.w > 0.5 && known < 0.5) dc = 1e5;
    float inkW = mix(0.8, idC.b, known);
    float bits = idBits(idC);
    float hero = bit(bits, 1.0);
    float clutter = bit(bits, 2.0);

    // ---------------------------------------------------------------- ink lines
    float ink = 0.0;
    if (extraParams.y > 0.5 && dc < 9e4 && soft < 0.98) {
        // hand-printed line: the stroke swells and thins a little along its length
        float swell = 0.84 + 0.36 * vnoise(pp / 9.0);
        // fine detail (fingers, toes) small on screen: how far it is from carrying its own lines
        float fine = inkParams2.w > 0.5 ? bit(bits, 8.0) : 0.0;
        float fineKeep = smoothstep(4.0, 9.0, inkParams3.x / (dc * inkParams.x));
        // semantic weight: hairline on cages, mullions and seating, full brush on athletes
        float lw = inkParams.x * swell * (0.5 + 0.5 * inkW) * (1.0 + inkParams2.x * hero) * mix(1.0, 0.65 + 0.35 * fineKeep, fine);
        vec3 nc = normalAt(vUV);
        // The second derivative of depth is ~0 across flat or gently curved surfaces (even at
        // grazing angles) and large where the surface ends; it is positive only on the NEAR side
        // of a silhouette, so the line hugs the foreground object. Two rings of opposite pairs
        // say how much of the brush tip hangs over the edge: a smooth stroke, not a stairstep.
        float sil = 0.0;
        float fold = 0.0;
        float nb = 0.0;
        for (int k = 0; k < 10; k++) {
            float fk = float(k);
            float a = fk * 0.62832 * 0.5 + (k < 5 ? 0.0 : 0.314);
            float r = lw * (mod(fk, 2.0) < 0.5 ? 1.45 : 0.8);
            vec2 o = vec2(cos(a), sin(a)) * r * texel;
            float d1 = depthAt(vUV + o);
            float d2 = depthAt(vUV - o);
            sil += smoothstep(0.08 * inkParams.y, 0.22 * inkParams.y, (d1 + d2 - 2.0 * dc) / dc);
            if (mod(fk, 2.0) < 0.5) {
                // creases: normals turning sharply (the near object owns the line at a step)
                float c = max(1.0 - dot(nc, normalAt(vUV + o)), 1.0 - dot(nc, normalAt(vUV - o)));
                fold += smoothstep(0.3 * inkParams.z, 0.62 * inkParams.z, c) * step(dc, min(d1, d2) * 1.04 + 0.02);
                if (fine > 0.5) nb += bit(idBits(texture2D(idSampler, vUV + o)), 8.0) + bit(idBits(texture2D(idSampler, vUV - o)), 8.0);
            }
        }
        float silhouette = smoothstep(0.08, 0.5, sil * 0.1);
        float crease = smoothstep(0.1, 0.7, fold * 0.2);
        ink = max(silhouette, crease * 0.8) * pow(max(inkW, 0.05), 0.75);
        // fine detail: the lines between its own parts drop out while it is small on screen, so
        // a hand in the middle distance prints as a clean mitt rather than a smudge of strokes;
        // where a neighbour is something else the outline stays, thinner and lighter
        if (fine > 0.5) ink *= mix(0.7 + 0.3 * fineKeep, fineKeep, step(9.0, nb));
        // distant geometry gets lighter, thinner-reading lines (athletes keep theirs)
        ink *= 1.0 - smoothstep(extraParams.z, extraParams.w, dc) * 0.7 * (1.0 - hero * 0.6);
        ink *= 1.0 - 0.92 * smoothstep(0.12, 0.8, soft) * (1.0 - hero);
    }

    // ---------------------------------------------------------------- paper haze
    // An athlete against a busy ground (the crowd, the cage, the hall's glazing, the far stands)
    // gets a rim of light knocked out behind them, like a printer's trap: the figure reads
    // first, the clutter second.
    float haze = 0.0;
    if (inkParams2.y > 0.0 && hero < 0.5 && inkParams2.w > 0.5) {
        float hits = 0.0;
        for (int k = 0; k < 12; k++) {
            float fk = float(k);
            float a = fk * 1.0472 + (k < 6 ? 0.0 : 0.5236);
            float r = inkParams2.z * (k < 6 ? 1.0 : 2.1);
            vec2 o = vec2(cos(a), sin(a)) * r * texel;
            float hn = bit(idBits(texture2D(idSampler, vUV + o)), 1.0);
            if (hn > 0.5 && depthAt(vUV + o) < dc * 0.86) hits += k < 6 ? 1.0 : 0.6;
        }
        float busy = max(clutter, step(55.0, dc));
        haze = smoothstep(0.0, 6.0, hits) * mix(0.1, 1.0, busy) * inkParams2.y;
    }

    // ---------------------------------------------------------------- light
    #ifdef LENS
    vec3 glow = texture2D(tightSampler, vUV).rgb * glowParams.x + texture2D(textureSampler, vUV).rgb * glowParams.y;
    // screen, so a glow lifts what is dark and never clips what is already lit
    col = col + glow * (1.0 - clamp(col, 0.0, 1.0) * 0.75);
    #endif
    // roll the highlights off instead of clipping them
    vec3 over = max(col - 0.82, 0.0);
    col = min(col, 0.82) + 0.18 * (1.0 - exp(-over / 0.18));

    // ---------------------------------------------------------------- print grade
    float luma = dot(col, vec3(0.299, 0.587, 0.114));
    // split toning: cool ink in the shadows, sunlight in the highlights
    col = mix(col, col * shadowTint * 1.9, glowParams.z * (1.0 - smoothstep(0.0, 0.55, luma)));
    col = mix(col, col * lightTint, glowParams.w * smoothstep(0.45, 1.0, luma));
    // vibrance: quiet colours gain more than the ones already at full strength
    float mx = max(col.r, max(col.g, col.b));
    float mn = min(col.r, min(col.g, col.b));
    float sat = mx > 0.001 ? (mx - mn) / mx : 0.0;
    col = mix(vec3(luma), col, 1.0 + (gradeParams.y - 1.0) * (1.25 - sat * 0.9));
    // a gentle s-curve around the middle of the sheet
    col = clamp(col, 0.0, 1.0);
    col = mix(col, col * col * (3.0 - 2.0 * col), inkParams3.y);
    // print onto paper: white -> paper stock, black -> ink
    vec3 printed = inkColor + (paperColor - inkColor) * col;
    col = mix(col, printed, gradeParams.x);
    // uneven press: flat colour fields take the ink a little unevenly, strongest where there is
    // most ink, so large areas read as printed rather than rendered
    float mottle = vnoise(pp / 46.0) * 0.55 + vnoise(pp / 13.0 + 7.3) * 0.3 + vnoise(pp / 3.1 + 2.1) * 0.15;
    float coverage = clamp(1.0 - dot(col, vec3(0.333)), 0.0, 1.0) * 0.6 + 0.4;
    col = mix(col, paperColor, (mottle - 0.45) * pressParams.y * coverage);
    col = mix(col, paperColor, haze);
    // ink on top: a coloured line, darker than what it bounds rather than one flat black
    vec3 line = mix(inkColor, col * col * 0.34, inkParams3.z);
    col = mix(col, line, clamp(ink, 0.0, 1.0) * 0.95);
    // vignette (multiplies toward ink, like an uneven press)
    vec2 v = vUV - 0.5;
    float vig = smoothstep(0.38, 1.05, dot(v, v) * 2.2);
    col = mix(col, col * mix(vec3(1.0), inkColor * 2.2, 0.55), vig * extraParams.x);
    // paper stock: horizontal fibres and a fixed tooth. The sheet doesn't move, so neither does
    // its texture (no video noise).
    float fibre = vnoise(pp * vec2(0.22, 1.3)) * 0.6 + vnoise(pp * vec2(0.08, 0.6) + 3.7) * 0.4;
    float tooth = hash(floor(pp * 1.0)) - 0.5;
    col *= 1.0 + (fibre - 0.5) * pressParams.z;
    col += tooth * gradeParams.z;
    // flash: the sheet blown out to paper for an instant (gun, records)
    col = mix(col, paperColor * 1.04, pressParams.w);
    if (broadcast > 0.5) col = clamp(broadcastLook(col, pp), 0.0, 1.0);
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
 *   metadata.floor      ground that can be wet or polished: reflects in the lens pass
 *   metadata.fine       small jointed detail (fingers, toes): no lines between its own parts
 *                       until it is big enough on screen to carry them
 *
 * The weight and flags travel through the geometry buffer's object-id target, so the print pass
 * knows per pixel what it is inking.
 */
export const INK_WEIGHT = { hairline: 0.28, thin: 0.38, light: 0.55, world: 0.8, hero: 1 } as const;

export function inkId(m: AbstractMesh): number {
    const md = m.metadata as { inkWeight?: number; body?: boolean; clutter?: boolean; noAO?: boolean; fine?: boolean; floor?: boolean } | null;
    const w = Math.max(0, Math.min(1, md?.inkWeight ?? (md?.body ? 1 : INK_WEIGHT.world)));
    const flags = (md?.body ? 1 : 0) | (md?.clutter ? 2 : 0) | (md?.noAO ? 4 : 0) | (md?.fine ? 8 : 0) | (md?.floor ? 16 : 0);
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
    lens: boolean;
    samples: number;
}

/** Hex "#rrggbb" -> Color3 (sRGB values used as-is, like the rest of the game). */
export function paletteColor(hex: string): Color3 {
    return Color3.FromHexString(hex);
}

/**
 * The pass that gives the game its printed look: ink lines, paper haze behind the athletes and the
 * colour grade. With ink on, the lens (lens.ts) sits in front of it and hands it a finished picture
 * plus two bloom plates, and a last pass smooths the edges. The first pass in the chain owns MSAA.
 */
/** The other ways to print it, by the names they are earned under. */
export type Broadcast = "twoInks" | "wornTape" | "oldSet" | "postcard" | "sunsetPrint";
export const BROADCASTS: readonly Broadcast[] = ["twoInks", "wornTape", "oldSet", "postcard", "sunsetPrint"];

export class PrintPass {
    public readonly postProcess: PostProcess;
    /** The lens in front of the plate (null with post-processing off). */
    public readonly lens: LensStack | null = null;
    private readonly _smooth: PostProcess | null = null;
    private _gbuffer: GeometryBufferRenderer | null = null;
    private _ids = false;
    private _time = 0;
    public lineWidth = 1.2;
    public floodlights = 0;
    public paperStrength = 0.1;
    public saturation = 1.17;
    public contrast = 0.3;
    public grain = 0.007;
    public vignette = 0.3;
    /** Ink density variation across flat colour (uneven press). */
    public mottle = 0.02;
    /** Paper fibre strength. */
    public fibre = 0.012;
    /** Registration slip in px (set by impacts, decays on its own). */
    public slip = 0;
    /** Paper flash 0..1 (set by impacts, decays on its own). */
    public flash = 0;
    /** Extra silhouette width on athletes (fraction). */
    public heroLine = 0.3;
    /** How far a line takes on the colour it bounds (0: one flat ink). */
    public lineColour = 0.42;
    /** Paper haze behind athletes on busy grounds (0 disables it). */
    public haze = 0.3;
    /** Which broadcast look the finished picture gets (0 is the house style). */
    public broadcast = 0;
    /** Bloom, close to the source and spilling wide. */
    public glow = { tight: 0.5, wide: 0.62 };
    /** Split toning: shadows and highlights each lean towards a colour. */
    public readonly shadowTint = paletteColor("#7f86b4");
    public readonly lightTint = new Color3(1.04, 1.0, 0.94);
    public toneShadows = 0.28;
    public toneLights = 0.6;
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
                // (Picked from what the camera sees, into a list of our own: the engine would look at every
                // mesh there is, and work all the lighting out again each time its list was refilled.)
                const inked: AbstractMesh[] = [];
                gbr.getGBuffer().getCustomRenderList = (_layer, seen, count) => {
                    inked.length = 0;
                    for (let i = 0; i < count; i++) if (!seen![i].metadata?.noInk) inked.push(seen![i]);
                    return inked;
                };
                this._gbuffer = gbr;
                if (this._ids && opts.lens) this.lens = new LensStack(_scene, camera, gbr, opts.samples);
            }
        }
        const lens = this.lens;
        const pp = new PostProcess(
            "print",
            "printPass",
            ["texel", "inkParams", "inkColor", "paperColor", "gradeParams", "extraParams", "pressParams", "inkParams2", "inkParams3", "glowParams", "shadowTint", "lightTint", "broadcast"],
            ["depthSampler", "normalSampler", "idSampler", "sceneSampler", "tightSampler"],
            lens ? LensStack.WIDE_RATIO : 1,
            camera,
            Texture.BILINEAR_SAMPLINGMODE,
            engine,
            false,
            lens ? "#define LENS" : null,
            lens ? lens.textureType : undefined
        );
        if (!lens) pp.samples = opts.samples;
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
            if (lens) {
                effect.setTextureFromPostProcess("sceneSampler", lens.scenePass);
                effect.setTextureFromPostProcess("tightSampler", lens.tightPass);
            }
            // lines scale with resolution: ~1px at 720p, ~1.5px at 1080p, 2px at 1440p+
            const width = Math.max(1, Math.min(2.2, h / 720)) * this.lineWidth;
            effect.setFloat2("texel", 1 / w, 1 / h);
            effect.setFloat4("inkParams", width, 1, 1, gb?.normalsAreUnsigned ? 1 : 0);
            effect.setColor3("inkColor", this.inkColor);
            effect.setColor3("paperColor", this.paperColor);
            effect.setFloat("broadcast", this.broadcast);
            effect.setFloat4("gradeParams", this.paperStrength, this.saturation, this.grain, this._time);
            effect.setFloat4("extraParams", this.vignette, hasInk ? 1 : 0, 45, 260);
            const px = Math.max(1, h / 720);
            effect.setFloat4("pressParams", this.slip * px, this.mottle, this.fibre, this.flash);
            const fov = (camera as any).fov ?? 0.8;
            const focal = h / (2 * Math.tan(fov / 2));
            effect.setFloat4("inkParams2", this.heroLine, this.haze, 3 * px, hasInk && this._ids ? 1 : 0);
            effect.setFloat4("inkParams3", focal * 0.017, this.contrast, this.lineColour, this.floodlights);
            effect.setFloat4("glowParams", this.glow.tight, this.glow.wide, this.toneShadows, this.toneLights);
            effect.setColor3("shadowTint", this.shadowTint);
            effect.setColor3("lightTint", this.lightTint);
        };
        this.postProcess = pp;
        // (ink is drawn from a picture without samples of its own, so its lines are smoothed afterwards)
        if (this._gbuffer) this._smooth = new FxaaPostProcess("smooth", 1, camera, Texture.BILINEAR_SAMPLINGMODE, engine, false);
    }

    /** Depth, normals and who is who, for the ink lines (null without them). */
    public get gbuffer(): GeometryBufferRenderer | null {
        return this._gbuffer;
    }

    /** Impacts fade by themselves, in real time (so they still fade during slow motion). */
    public tick(realDt: number): void {
        this.slip *= Math.exp(-realDt * 10);
        if (this.slip < 0.05) this.slip = 0;
        this.flash = Math.max(0, this.flash - realDt * 5);
        this.lens?.frame(realDt);
    }

    public dispose(camera: Camera): void {
        this.lens?.dispose();
        this.postProcess.dispose(camera);
        this._smooth?.dispose(camera);
        if (this._gbuffer) {
            this._scene.disableGeometryBufferRenderer();
            this._gbuffer = null;
        }
    }
}
