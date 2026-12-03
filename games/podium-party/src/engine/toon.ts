import { Color3, MaterialPluginBase, StandardMaterial, Vector3, type Scene, type Material, type UniformBuffer } from "./babylon";
import { SunShade } from "./sunShade";

/**
 * Global lighting palette shared by every toon material. Tweaking these values re-tints the
 * whole game (e.g. golden hour for ceremonies, the indoor pool).
 *
 * The look is screen-print: a lit side warmed by the sun and a shade side that turns cool violet
 * (never grey or black), split by a crisp terminator, with halftone dots printed into the shade.
 */
export const ToonLighting = {
    /** Direction TOWARD the sun (world space, normalised). */
    sunDir: new Vector3(0.45, 1, 0.62).normalize(),
    /** Extra light added on the lit side of the terminator. */
    sun: new Color3(0.4, 0.33, 0.2),
    /** Shade-side tint for surfaces facing the sky. */
    sky: new Color3(0.62, 0.6, 0.8),
    /** Shade-side tint for surfaces facing the ground. */
    ground: new Color3(0.56, 0.48, 0.6),
    /** Colour of the fresnel rim highlight (paper cream). */
    rim: new Color3(1.0, 0.95, 0.84),
    /** Halftone dot colour multiplier (printed into shade). */
    dot: new Color3(0.7, 0.66, 0.86),
    /** Halftone cell size in pixels at 1080p (scaled with resolution by the renderer). */
    dotSize: 5.5,
};

/**
 * Cel-shading plugin for Babylon's StandardMaterial.
 *
 * Takes over the per-light diffuse term (CUSTOMUSERLIGHTING) with a two-tone ramp driven by our
 * own sun direction. Shadows from the ShadowGenerator still feed the ramp. Characters use a key
 * light that leans toward the viewer, so faces read clearly from any broadcast camera angle
 * (the sun still decides which side is brighter). Because it plugs into StandardMaterial, fog,
 * vertex colours, textures and shadows keep working.
 */
export class ToonPlugin extends MaterialPluginBase {
    /** Where the light/shade terminator sits. */
    public threshold = 0.28;
    /** Width of the terminator blend. Small = crisp print edge. */
    public softness = 0.035;
    /** Strength of the rim highlight (0 disables it). */
    public rimStrength = 0.1;
    /** Halftone strength in the shade (0 disables it). */
    public halftone = 0.55;
    /** Character lighting: key light biased toward the camera. */
    public character = false;

    /** Receives the baked venue shade (stands, roof, pylons). */
    public sunShade = true;

    constructor(material: Material) {
        super(material, "Toon", 250, { TOON: false, TOON_CHAR: false, TOON_SHADE: false, CUSTOMUSERLIGHTING: false, NDOTL: false }, true, true);
    }

    public override prepareDefines(defines: any): void {
        defines.TOON = true;
        defines.TOON_CHAR = this.character;
        defines.TOON_SHADE = this.sunShade && !!SunShade.current;
        defines.CUSTOMUSERLIGHTING = true;
        defines.NDOTL = true;
    }

    public override getSamplers(samplers: string[]): void {
        samplers.push("toonShadeSampler");
    }

    public override getClassName(): string {
        return "ToonPlugin";
    }

    public override getUniforms() {
        return {
            ubo: [
                { name: "toonSunDir", size: 3, type: "vec3" },
                { name: "toonSun", size: 3, type: "vec3" },
                { name: "toonSky", size: 3, type: "vec3" },
                { name: "toonGround", size: 3, type: "vec3" },
                { name: "toonRim", size: 3, type: "vec3" },
                { name: "toonDot", size: 3, type: "vec3" },
                { name: "toonParams", size: 4, type: "vec4" },
                { name: "toonParams2", size: 4, type: "vec4" },
                { name: "toonShadeMatrix", size: 16, type: "mat4" },
                { name: "toonShadeParams", size: 4, type: "vec4" },
            ],
            fragment: `#ifdef TOON
                uniform vec3 toonSunDir;
                uniform vec3 toonSun;
                uniform vec3 toonSky;
                uniform vec3 toonGround;
                uniform vec3 toonRim;
                uniform vec3 toonDot;
                uniform vec4 toonParams;
                uniform vec4 toonParams2;
                uniform mat4 toonShadeMatrix;
                uniform vec4 toonShadeParams;
            #endif`,
        };
    }

    public override bindForSubMesh(ubo: UniformBuffer): void {
        const scene = this._material.getScene();
        const h = scene.getEngine().getRenderHeight();
        ubo.updateVector3("toonSunDir", ToonLighting.sunDir);
        ubo.updateColor3("toonSun", ToonLighting.sun);
        ubo.updateColor3("toonSky", ToonLighting.sky);
        ubo.updateColor3("toonGround", ToonLighting.ground);
        ubo.updateColor3("toonRim", ToonLighting.rim);
        ubo.updateColor3("toonDot", ToonLighting.dot);
        ubo.updateFloat4("toonParams", this.threshold, this.softness, this.rimStrength, this.halftone);
        const shade = SunShade.current;
        ubo.updateFloat4("toonParams2", Math.max(3, ToonLighting.dotSize * (h / 1080)), shade?.bias ?? 0.001, 0, 0);
        if (shade && this.sunShade) {
            ubo.updateMatrix("toonShadeMatrix", shade.matrix);
            ubo.updateFloat4("toonShadeParams", shade.enabled, shade.width, shade.height, this.character ? shade.characterStrength : 1);
            ubo.setTexture("toonShadeSampler", shade.texture);
        }
    }

    public override getCustomCode(shaderType: string): { [pointName: string]: string } | null {
        if (shaderType !== "fragment") {
            return null;
        }
        return {
            CUSTOM_FRAGMENT_DEFINITIONS: `
                #ifdef TOON
                vec3 toonAmbient = vec3(0.);
                vec3 toonN = vec3(0., 1., 0.);
                vec3 toonV = vec3(0., 0., 1.);
                float toonLit = 0.;
                float toonShade = 1.;
                #ifdef TOON_SHADE
                uniform sampler2D toonShadeSampler;
                // baked venue shade: 2x2 bilinear depth comparison, 1 = in the sun
                float toonShadeAt(vec3 posW, vec3 nW) {
                    if (toonShadeParams.x < 0.5) return 1.;
                    vec4 sp = toonShadeMatrix * vec4(posW + nW * 0.1, 1.0);
                    vec3 sc = sp.xyz / sp.w;
                    vec2 uv = sc.xy * 0.5 + 0.5;
                    if (uv.x <= 0. || uv.y <= 0. || uv.x >= 1. || uv.y >= 1.) return 1.;
                    float d = sc.z * 0.5 + 0.5 - toonParams2.y;
                    vec2 size = toonShadeParams.yz;
                    vec2 tp = uv * size - 0.5;
                    vec2 f = fract(tp);
                    vec2 b = (floor(tp) + 0.5) / size;
                    vec2 tx = 1.0 / size;
                    float s00 = step(d, texture2D(toonShadeSampler, b).r);
                    float s10 = step(d, texture2D(toonShadeSampler, b + vec2(tx.x, 0.)).r);
                    float s01 = step(d, texture2D(toonShadeSampler, b + vec2(0., tx.y)).r);
                    float s11 = step(d, texture2D(toonShadeSampler, b + tx).r);
                    float lit = mix(mix(s00, s10, f.x), mix(s01, s11, f.x), f.y);
                    return mix(1., lit, toonShadeParams.w);
                }
                #endif
                vec3 computeCustomDiffuseLighting(lightingInfo info, vec3 diffuseBase, float shadow) {
                    #ifdef TOON_CHAR
                    // key light: the sun, swung toward the viewer and lifted a little
                    vec3 L = normalize(toonSunDir * 0.4 + toonV * 1.0 + vec3(0., 0.45, 0.));
                    #else
                    vec3 L = toonSunDir;
                    #endif
                    float l = max(dot(toonN, L), 0.) * shadow * toonShade;
                    float t = smoothstep(toonParams.x - toonParams.y, toonParams.x + toonParams.y, l);
                    toonLit = max(toonLit, t);
                    return toonSun * t;
                }
                #ifdef SPECULARTERM
                vec3 computeCustomSpecularLighting(lightingInfo info, vec3 specularBase, float shadow) {
                    return smoothstep(0.55, 0.6, length(info.specular)) * info.specular * shadow;
                }
                #endif
                #endif
            `,
            CUSTOM_FRAGMENT_BEFORE_LIGHTS: `
                #ifdef TOON
                toonN = normalW;
                toonV = viewDirectionW;
                toonAmbient = mix(toonGround, toonSky, clamp(normalW.y * 0.5 + 0.5, 0., 1.));
                #ifdef TOON_SHADE
                toonShade = toonShadeAt(vPositionW, normalW);
                #endif
                #endif
            `,
            // Inject the ambient (shade tint) right where the diffuse light sum is consumed.
            "!vec3 finalDiffuse=clamp\\(diffuseBase\\*diffuseColor": `
                #ifdef TOON
                diffuseBase += toonAmbient;
                #endif
                vec3 finalDiffuse=clamp(diffuseBase*diffuseColor`,
            CUSTOM_FRAGMENT_BEFORE_FOG: `
                #ifdef TOON
                float toonFres = smoothstep(0.62, 0.72, 1.0 - clamp(dot(normalW, viewDirectionW), 0., 1.));
                color.rgb += toonRim * toonFres * toonParams.z * toonLit;
                // halftone dots printed into the shade, on a 45 degree screen
                if (toonParams.w > 0.) {
                    float cell = toonParams2.x;
                    vec2 p = gl_FragCoord.xy / cell;
                    p = vec2(p.x + p.y, p.y - p.x) * 0.7071;
                    vec2 f = fract(p) - 0.5;
                    float shadeAmt = 1.0 - toonLit;
                    float radius = 0.36 * sqrt(shadeAmt);
                    float d = length(f);
                    float aa = 0.75 / cell;
                    float dotMask = 1.0 - smoothstep(radius - aa, radius + aa, d);
                    color.rgb *= mix(vec3(1.0), toonDot, dotMask * toonParams.w * shadeAmt);
                }
                #endif
            `,
        };
    }
}

const materialCache = new Map<string, StandardMaterial>();

export interface ToonOptions {
    /** Diffuse colour (multiplied with vertex colours when present). */
    color?: Color3;
    /** Self illumination, e.g. for screens or glowing props. */
    emissive?: Color3;
    rim?: number;
    threshold?: number;
    softness?: number;
    /** Halftone strength in the shade (default 0.55, 0 = none). */
    halftone?: number;
    /** Character lighting (camera-biased key light). */
    character?: boolean;
    /** Receive the baked venue shade (default true). */
    sunShade?: boolean;
    alpha?: number;
    backFaceCulling?: boolean;
    /** Disable lighting entirely (flat colour). */
    unlit?: boolean;
    specular?: Color3;
    specularPower?: number;
}

/** Creates (or reuses) a toon material. Materials with equal options are shared. */
export function toonMaterial(scene: Scene, name: string, opts: ToonOptions = {}): StandardMaterial {
    const key = `${name}|${opts.color?.toHexString() ?? "w"}|${opts.emissive?.toHexString() ?? ""}|${opts.rim ?? ""}|${opts.threshold ?? ""}|${opts.halftone ?? ""}|${opts.character ? 1 : 0}|${opts.alpha ?? 1}|${opts.unlit ? 1 : 0}|${opts.backFaceCulling ?? true}|${opts.sunShade ?? true}`;
    const cached = materialCache.get(key);
    if (cached && cached.getScene() === scene) {
        return cached;
    }
    const mat = new StandardMaterial(name, scene);
    mat.diffuseColor = opts.color ? opts.color.clone() : new Color3(1, 1, 1);
    mat.specularColor = opts.specular ? opts.specular.clone() : new Color3(0, 0, 0);
    if (opts.specularPower) {
        mat.specularPower = opts.specularPower;
    }
    if (opts.emissive) {
        mat.emissiveColor = opts.emissive.clone();
    }
    if (opts.alpha !== undefined && opts.alpha < 1) {
        mat.alpha = opts.alpha;
    }
    mat.backFaceCulling = opts.backFaceCulling ?? true;
    if (opts.unlit) {
        mat.disableLighting = true;
        mat.emissiveColor = (opts.color ?? new Color3(1, 1, 1)).clone();
    } else {
        const plugin = new ToonPlugin(mat);
        if (opts.rim !== undefined) plugin.rimStrength = opts.rim;
        if (opts.threshold !== undefined) plugin.threshold = opts.threshold;
        if (opts.softness !== undefined) plugin.softness = opts.softness;
        if (opts.halftone !== undefined) plugin.halftone = opts.halftone;
        plugin.character = !!opts.character;
        plugin.sunShade = opts.sunShade ?? true;
        (mat as any).toon = plugin;
    }
    materialCache.set(key, mat);
    return mat;
}

export function clearToonMaterialCache(): void {
    materialCache.clear();
}
