import { AbstractMesh, Color3, MaterialPluginBase, StandardMaterial, Vector3, type Scene, type Material, type TransformNode, type UniformBuffer } from "./babylon";
import { SunShade } from "./sunShade";

/**
 * Global lighting palette shared by every toon material. Tweaking these values re-tints the
 * whole game (e.g. golden hour for ceremonies, the indoor pool).
 *
 * The look is screen-print: a lit side warmed by the sun and a shade side that turns cool violet
 * (never grey or black), split by a crisp terminator, with halftone dots printed into the shade.
 */
export const ToonLighting = {
    night: 0,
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
    /**
     * Skin's shadow side: a warm, red-shifted plum instead of the cool violet the kit and the
     * world get, so faces and arms in shade stay alive (blood under skin) rather than going grey.
     */
    skinShade: new Color3(0x7a / 255, 0x3b / 255, 0x4e / 255),
    /** How far skin's shade moves toward `skinShade` (0..1). */
    skinShadeMix: 0.5,
    /** Halftone ceiling on skin: faces print clean, dots stay on the clothes and the world. */
    skinHalftone: 0.12,
    /** Global multiplier on every material's halftone (the dots are a texture, not the whole shade). */
    halftoneScale: 0.42,
    /** Cool back light that catches silhouettes on the shade side (characters, sky-tinted). */
    backRim: new Color3(0.62, 0.72, 1.0),
    /** Specular highlight colour (the sun on gloss: hair, eyes, shoes, water). */
    spec: new Color3(1.0, 0.97, 0.9),
    /** Warm band at the light/shade terminator on skin (light scattered under the skin). */
    sss: new Color3(0.95, 0.32, 0.2),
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
    /** Halftone strength in the shade (0 disables it). Bold on architecture and ground. */
    public halftone = 0.66;
    /** Character lighting: key light biased toward the camera. */
    public character = false;

    /** Receives the baked venue shade (stands, roof, pylons). */
    public sunShade = true;
    /** The whole surface is skin (heads, hands): warm shadow ramp, near-clean halftone. */
    public skin = false;
    /** Crisp specular highlight strength (0 = matte). */
    public gloss = 0;
    /** Specular tightness (higher = smaller, sharper highlight). */
    public glossPower = 40;
    /** Fabric sheen at grazing angles (0 = none). */
    public sheen = 0;

    constructor(material: Material) {
        super(material, "Toon", 250, { TOON: false, TOON_CHAR: false, TOON_SHADE: false, TOON_SKIN: false, CUSTOMUSERLIGHTING: false, NDOTL: false }, true, true);
    }

    public override prepareDefines(defines: any): void {
        defines.TOON = true;
        defines.TOON_CHAR = this.character;
        defines.TOON_SHADE = this.sunShade && !!SunShade.current;
        defines.TOON_SKIN = this.skin;
        defines.CUSTOMUSERLIGHTING = true;
        defines.NDOTL = true;
    }

    public override getSamplers(samplers: string[]): void {
        samplers.push("toonShadeSampler", "toonShadeNearSampler");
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
                { name: "toonShadeMatrix2", size: 16, type: "mat4" },
                { name: "toonShadeParams", size: 4, type: "vec4" },
                { name: "toonShadeParams2", size: 4, type: "vec4" },
                { name: "toonSkinShade", size: 4, type: "vec4" },
                { name: "toonParams3", size: 4, type: "vec4" },
                { name: "toonBackRim", size: 3, type: "vec3" },
                { name: "toonSpec", size: 3, type: "vec3" },
                { name: "toonSss", size: 3, type: "vec3" },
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
                uniform mat4 toonShadeMatrix2;
                uniform vec4 toonShadeParams;
                uniform vec4 toonShadeParams2;
                uniform vec4 toonSkinShade;
                uniform vec4 toonParams3;
                uniform vec3 toonBackRim;
                uniform vec3 toonSpec;
                uniform vec3 toonSss;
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
        ubo.updateFloat4("toonParams", this.threshold, this.softness, this.rimStrength, this.halftone * ToonLighting.halftoneScale);
        ubo.updateFloat4("toonParams3", this.gloss, this.glossPower, this.sheen, this.character ? 1 : 0);
        ubo.updateColor3("toonBackRim", ToonLighting.backRim);
        ubo.updateColor3("toonSpec", ToonLighting.spec);
        ubo.updateColor3("toonSss", ToonLighting.sss);
        const shade = SunShade.current;
        ubo.updateFloat4("toonParams2", Math.max(3, ToonLighting.dotSize * (h / 1080)), ToonLighting.skinHalftone, ToonLighting.night, 0);
        const ss = ToonLighting.skinShade;
        ubo.updateFloat4("toonSkinShade", ss.r, ss.g, ss.b, ToonLighting.skinShadeMix);
        if (shade && this.sunShade) {
            const far = shade.far;
            const near = shade.near;
            ubo.updateMatrix("toonShadeMatrix", far.matrix);
            ubo.updateMatrix("toonShadeMatrix2", near.matrix);
            ubo.updateFloat4("toonShadeParams", shade.enabled, far.width, far.height, this.character ? shade.characterStrength : 1);
            ubo.updateFloat4("toonShadeParams2", near.enabled, near.width, far.bias, near.bias);
            ubo.setTexture("toonShadeSampler", far.texture);
            ubo.setTexture("toonShadeNearSampler", near.texture);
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
                float toonLitRaw = 0.;
                vec3 toonKeyL = vec3(0., 1., 0.);
                float toonShade = 1.;
                // per-pixel overrides a painter (the kit) may set: < 0 keeps the material's own
                float toonGlossMask = -1.;
                float toonSheenMask = -1.;
                // 1 where the surface is skin (set per material, or by the kit painter per pixel)
                float toonSkinMask = 0.;
                #ifdef TOON_SHADE
                uniform sampler2D toonShadeSampler;
                uniform sampler2D toonShadeNearSampler;
                // one row of the 4x4 texel footprint, weighted for a 3x3 tent of bilinear compares
                float toonRow(sampler2D s, vec2 p, float tx, float d, vec4 wx) {
                    return dot(vec4(
                        step(d, texture2D(s, p - vec2(tx, 0.)).r),
                        step(d, texture2D(s, p).r),
                        step(d, texture2D(s, p + vec2(tx, 0.)).r),
                        step(d, texture2D(s, p + vec2(2. * tx, 0.)).r)), wx);
                }
                // 3x3 percentage-closer filter (16 taps): 0 = shade .. 1 = sun, smooth across texels
                float toonPCF(sampler2D s, vec2 uv, float d, vec2 size) {
                    vec2 tp = uv * size - 0.5;
                    vec2 b = floor(tp);
                    vec2 f = tp - b;
                    vec2 tx = 1.0 / size;
                    vec2 c = (b + 0.5) * tx;
                    vec4 wx = vec4(1. - f.x, 1., 1., f.x);
                    float sum = toonRow(s, c - vec2(0., tx.y), tx.x, d, wx) * (1. - f.y)
                        + toonRow(s, c, tx.x, d, wx)
                        + toonRow(s, c + vec2(0., tx.y), tx.x, d, wx)
                        + toonRow(s, c + vec2(0., 2. * tx.y), tx.x, d, wx) * f.y;
                    return sum / 9.0;
                }
                // baked venue shade: near cascade around the action, the venue-wide one beyond it,
                // filtered first and only then cut into a crisp, anti-aliased printed edge
                float toonShadeAt(vec3 posW, vec3 nW) {
                    if (toonShadeParams.x < 0.5) return 1.;
                    vec4 spN = toonShadeMatrix2 * vec4(posW + nW * 0.05, 1.0);
                    vec3 scN = spN.xyz / spN.w;
                    vec4 spF = toonShadeMatrix * vec4(posW + nW * 0.12, 1.0);
                    vec3 scF = spF.xyz / spF.w;
                    vec2 sizeN = vec2(toonShadeParams2.y);
                    vec2 sizeF = toonShadeParams.yz;
                    vec2 uvN = scN.xy * 0.5 + 0.5;
                    vec2 uvF = scF.xy * 0.5 + 0.5;
                    // how many texels one pixel spans (taken outside any branch)
                    float kN = length(fwidth(uvN * sizeN));
                    float kF = length(fwidth(uvF * sizeF));
                    float eN = toonShadeParams2.x > 0.5 ? max(abs(scN.x), abs(scN.y)) : 2.0;
                    float eF = max(abs(scF.x), abs(scF.y));
                    float pcf = 1.;
                    float k = kF;
                    if (eN < 0.985) {
                        pcf = toonPCF(toonShadeNearSampler, uvN, scN.z * 0.5 + 0.5 - toonShadeParams2.w, sizeN);
                        k = kN;
                        if (eN > 0.88) {
                            float far = eF < 1.0 ? toonPCF(toonShadeSampler, uvF, scF.z * 0.5 + 0.5 - toonShadeParams2.z, sizeF) : 1.;
                            float bl = smoothstep(0.88, 0.985, eN);
                            pcf = mix(pcf, far, bl);
                            k = mix(kN, kF, bl);
                        }
                    } else if (eF < 1.0) {
                        pcf = toonPCF(toonShadeSampler, uvF, scF.z * 0.5 + 0.5 - toonShadeParams2.z, sizeF);
                    }
                    // the filter ramps over ~3 texels: cut it at one pixel's worth, never wider than the ramp
                    float aa = clamp(k * 0.17, 0.03, 0.5);
                    float lit = smoothstep(0.5 - aa, 0.5 + aa, pcf);
                    return mix(1., lit, toonShadeParams.w);
                }
                #endif
                vec3 computeCustomDiffuseLighting(lightingInfo info, vec3 diffuseBase, float shadow) {
                    #ifdef TOON_CHAR
                    // key light: the sun, swung toward the viewer and lifted a little, so faces read
                    // from any broadcast camera but the body still turns into its own shade
                    vec3 L = normalize(toonSunDir * 0.78 + toonV * 0.72 + vec3(0., 0.42, 0.));
                    // skin wraps the light a little further round (light travels under it)
                    float wrap = 0.16 * toonSkinMask;
                    float ndl = (dot(toonN, L) + wrap) / (1. + wrap);
                    float soft = toonParams.y * 1.8;
                    #else
                    vec3 L = toonSunDir;
                    float ndl = dot(toonN, L);
                    float soft = toonParams.y;
                    #endif
                    toonKeyL = L;
                    // Shade moderates the key rather than pushing the terminator through the face.
                    // Even under the canopy the runner has a skylight and warm track bounce.
                    #ifdef TOON_CHAR
                    float l = max(ndl, 0.) * mix(0.78, 1., shadow * toonShade);
                    #else
                    float l = max(ndl, 0.) * shadow * toonShade;
                    #endif
                    float t = smoothstep(toonParams.x - soft, toonParams.x + soft, l);
                    toonLit = max(toonLit, t);
                    toonLitRaw = max(toonLitRaw, l);
                    #ifdef TOON_CHAR
                    float exposure = mix(0.48, 1., shadow * toonShade);
                    vec3 key = mix(toonSun, vec3(.53,.42,.36), toonParams2.z);
                    return key * (0.70 * t + 0.37 * l) * mix(exposure, 1., toonParams2.z * 0.8);
                    #else
                    return toonSun * t;
                    #endif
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
                // The stadium lamps throw overlapping pools of light across the
                // playing surface. Keep a darker band above the seats for contrast.
                #ifdef TOON_CHAR
                toonAmbient += toonParams2.z * vec3(.24,.14,.035);
                #else
                vec2 lamp = cos(vPositionW.xz * vec2(0.15708, 0.15000));
                float overlap = .5 + .25 * (lamp.x + lamp.y);
                float field = 1.0 - smoothstep(2.5, 17., vPositionW.y);
                toonAmbient += toonParams2.z * field * (0.32 + 0.68 * overlap) * vec3(.19,.15,.095);
                #endif
                #ifdef TOON_SHADE
                toonShade = toonShadeAt(vPositionW, normalW);
                #endif
                #ifdef TOON_SKIN
                toonSkinMask = 1.;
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
                float toonNdV = clamp(dot(normalW, viewDirectionW), 0., 1.);
                float toonFres = smoothstep(0.62, 0.72, 1.0 - toonNdV);
                color.rgb += toonRim * toonFres * toonParams.z * toonLit;
                // characters: a cool back light catches the silhouette on the shade side
                if (toonParams3.w > 0.5) {
                    float back = smoothstep(0.55, 0.82, 1.0 - toonNdV) * (1.0 - toonLit);
                    color.rgb += toonBackRim * back * 0.2 * (0.35 + baseColor.rgb);
                }
                // crisp specular: a printed highlight shape, not a smear (hair, eyes, shoes, water)
                float toonG = toonGlossMask >= 0. ? toonGlossMask : toonParams3.x;
                if (toonG > 0.) {
                    vec3 H = normalize(toonKeyL + viewDirectionW);
                    float nh = max(dot(normalW, H), 0.);
                    float sp = pow(nh, toonParams3.y);
                    float crisp = smoothstep(0.42, 0.52, sp);
                    color.rgb += toonSpec * (crisp * 0.75 + sp * 0.25) * toonG * (0.25 + 0.75 * toonLit);
                }
                // fabric sheen: knit and nylon lighten toward the silhouette
                float toonSh = toonSheenMask >= 0. ? toonSheenMask : toonParams3.z;
                if (toonSh > 0.) {
                    float sh = pow(1.0 - toonNdV, 2.6);
                    color.rgb += mix(toonSky, toonSun + vec3(0.5), toonLit) * sh * toonSh * 0.32;
                }
                // skin: the shade side warms toward a red-shifted plum instead of cool violet
                if (toonSkinMask > 0.) {
                    // Keep the albedo of each complexion through the shadows.
                    vec3 plum = mix(toonSkinShade.rgb, vec3(0.97,0.86,0.96), 0.60);
                    vec3 skinShadow = baseColor.rgb * mix(vec3(0.78), plum, toonSkinShade.w)
                        + vec3(0.026, 0.019, 0.045);
                    float skinShadeAmt = 1.0 - toonLit;
                    color.rgb = mix(color.rgb, skinShadow, toonSkinMask * skinShadeAmt * 0.88);
                    // subsurface: a warm, saturated band just inside the terminator
                    float band = toonLit * (1.0 - toonLit) * 4.0;
                    float inner = smoothstep(0.0, 0.35, toonLitRaw) * (1.0 - smoothstep(0.35, 0.75, toonLitRaw));
                    color.rgb += toonSss * baseColor.rgb * (band * 0.105 + inner * 0.08) * toonSkinMask;
                    // a soft sheen on skin (cheekbones, shoulders, the bridge of the nose)
                    vec3 Hs = normalize(toonKeyL + viewDirectionW);
                    float ss = pow(max(dot(normalW, Hs), 0.), 22.0);
                    color.rgb += toonSpec * ss * 0.07 * toonSkinMask * toonLit;
                }
                #ifdef TOON_CHAR
                // A sliver of sunlight on the crown and shoulders, with a much softer
                // return from the ground. Keep the ink edge dark against the sky.
                float edge = smoothstep(0.37, 0.82, 1.0 - toonNdV);
                // Opposed floodlights produce a warm key edge and a cool return.
                float side = dot(normalW, normalize(cross(vec3(0.,1.,0.), toonV) + vec3(.001)));
                vec3 trim = mix(vec3(.15,.52,1.), vec3(1.,.43,.12), smoothstep(-.2,.2,side));
                color.rgb += toonParams2.z * trim * smoothstep(.5,.92, 1.-toonNdV) * (.24+.35*abs(side));
                float crown = smoothstep(-0.1, 0.75, dot(normalW, toonSunDir));
                color.rgb += toonRim * edge * crown * (0.09 + 0.27 * toonShade);
                color.rgb += vec3(0.085, 0.038, 0.027) * max(-normalW.y, 0.) * (1. - toonLit);
                #endif
                // halftone dots printed into the shade, on a 45 degree screen (barely on skin)
                float toonHt = mix(toonParams.w, min(toonParams.w, toonParams2.y), toonSkinMask);
                if (toonHt > 0.) {
                    float cell = toonParams2.x;
                    vec2 p = gl_FragCoord.xy / cell;
                    p = vec2(p.x + p.y, p.y - p.x) * 0.7071;
                    vec2 f = fract(p) - 0.5;
                    float shadeAmt = 1.0 - toonLit;
                    float radius = 0.36 * sqrt(shadeAmt);
                    float d = length(f);
                    float aa = 0.75 / cell;
                    float dotMask = 1.0 - smoothstep(radius - aa, radius + aa, d);
                    color.rgb *= mix(vec3(1.0), toonDot, dotMask * toonHt * shadeAmt);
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
    /** Skin surface: warm shadow ramp and near-clean halftone. */
    skin?: boolean;
    alpha?: number;
    backFaceCulling?: boolean;
    /** Disable lighting entirely (flat colour). */
    unlit?: boolean;
    specular?: Color3;
    specularPower?: number;
    /** Crisp printed highlight (0 = matte). */
    gloss?: number;
    /** Highlight tightness (default 40). */
    glossPower?: number;
    /** Fabric sheen toward the silhouette. */
    sheen?: number;
}

/**
 * Remove a cast or a set of props from one scene. Babylon can recursively dispose
 * every attached material, but another runner can still be wearing those shoes.
 * Release only materials which lost their last mesh, including the unique textures
 * on race bibs, flags and podium numbers. Disabled meshes also count as owners.
 */
export function disposeModels(roots: readonly TransformNode[]): void {
    if (!roots.length) return;
    const scene = roots[0].getScene();
    const materials = new Set<Material>();
    for (const root of roots) {
        if (root instanceof AbstractMesh && root.material) materials.add(root.material);
        for (const mesh of root.getChildMeshes()) if (mesh.material) materials.add(mesh.material);
        root.dispose();
    }
    for (const mesh of scene.meshes) if (mesh.material) materials.delete(mesh.material);
    for (const material of materials) material.dispose(false, true);
}

/** Creates (or reuses) a toon material. Materials with equal options are shared. */
export function toonMaterial(scene: Scene, name: string, opts: ToonOptions = {}): StandardMaterial {
    const key = `${name}|${opts.color?.toHexString() ?? "w"}|${opts.emissive?.toHexString() ?? ""}|${opts.rim ?? ""}|${opts.threshold ?? ""}|${opts.halftone ?? ""}|${opts.character ? 1 : 0}|${opts.alpha ?? 1}|${opts.unlit ? 1 : 0}|${opts.backFaceCulling ?? true}|${opts.sunShade ?? true}|${opts.skin ? 1 : 0}|${opts.gloss ?? 0}|${opts.glossPower ?? 40}|${opts.sheen ?? 0}`;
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
        plugin.skin = !!opts.skin;
        plugin.gloss = opts.gloss ?? 0;
        plugin.glossPower = opts.glossPower ?? 40;
        plugin.sheen = opts.sheen ?? 0;
        (mat as any).toon = plugin;
    }
    // Props such as the medal set are rebuilt after each final.
    mat.onDisposeObservable.addOnce(() => {
        if (materialCache.get(key) === mat) materialCache.delete(key);
    });
    materialCache.set(key, mat);
    return mat;
}

export function clearToonMaterialCache(): void {
    materialCache.clear();
}
