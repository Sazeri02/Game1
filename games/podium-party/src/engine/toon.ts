import { Color3, MaterialPluginBase, StandardMaterial, type Scene, type Material, type UniformBuffer } from "./babylon";

/**
 * Global lighting palette shared by every toon material. Tweaking these values re-tints the
 * whole game (e.g. golden hour for ceremonies).
 */
export const ToonLighting = {
    /** Sun colour applied on the lit side of the terminator. */
    sun: new Color3(0.42, 0.36, 0.2),
    /** Ambient tint for surfaces facing the sky. */
    sky: new Color3(0.63, 0.66, 0.82),
    /** Ambient tint for surfaces facing the ground. */
    ground: new Color3(0.5, 0.45, 0.54),
    /** Colour of the fresnel rim highlight. */
    rim: new Color3(1.0, 0.97, 0.92),
};

/**
 * Cel-shading plugin for Babylon's StandardMaterial.
 *
 * It switches the standard lighting loop to the CUSTOMUSERLIGHTING path and replaces the
 * per-light diffuse term with a soft two-tone ramp (Nintendo-style: warm lit side, cool
 * shaded side). Shadows from the sun's ShadowGenerator feed straight into the ramp so cast
 * shadows get the same crisp-but-soft edge. A fresnel rim light makes characters pop off the
 * background. Because it plugs into StandardMaterial, fog, vertex colours, textures and
 * shadows keep working.
 */
export class ToonPlugin extends MaterialPluginBase {
    /** Where the light/shade terminator sits (0..1 of N.L * shadow). */
    public threshold = 0.32;
    /** Width of the terminator blend. Small = crisp cel look. */
    public softness = 0.06;
    /** Strength of the rim highlight (0 disables it). */
    public rimStrength = 0.16;
    /** Exponent of the rim fresnel. */
    public rimPower = 3.0;
    /** How much of the shaded side keeps the base colour vs the ambient tint. */
    public shadeLift = 1.0;

    constructor(material: Material) {
        super(material, "Toon", 250, { TOON: false, CUSTOMUSERLIGHTING: false, NDOTL: false }, true, true);
    }

    public override prepareDefines(defines: any): void {
        defines.TOON = true;
        defines.CUSTOMUSERLIGHTING = true;
        defines.NDOTL = true;
    }

    public override getClassName(): string {
        return "ToonPlugin";
    }

    public override getUniforms() {
        return {
            ubo: [
                { name: "toonSun", size: 3, type: "vec3" },
                { name: "toonSky", size: 3, type: "vec3" },
                { name: "toonGround", size: 3, type: "vec3" },
                { name: "toonRim", size: 3, type: "vec3" },
                { name: "toonParams", size: 4, type: "vec4" },
            ],
            fragment: `#ifdef TOON
                uniform vec3 toonSun;
                uniform vec3 toonSky;
                uniform vec3 toonGround;
                uniform vec3 toonRim;
                uniform vec4 toonParams;
            #endif`,
        };
    }

    public override bindForSubMesh(ubo: UniformBuffer): void {
        ubo.updateColor3("toonSun", ToonLighting.sun);
        ubo.updateColor3("toonSky", ToonLighting.sky);
        ubo.updateColor3("toonGround", ToonLighting.ground);
        ubo.updateColor3("toonRim", ToonLighting.rim);
        ubo.updateFloat4("toonParams", this.threshold, this.softness, this.rimStrength, this.rimPower);
    }

    public override getCustomCode(shaderType: string): { [pointName: string]: string } | null {
        if (shaderType !== "fragment") {
            return null;
        }
        return {
            CUSTOM_FRAGMENT_DEFINITIONS: `
                #ifdef TOON
                vec3 toonAmbient = vec3(0.);
                float toonLit = 0.;
                vec3 computeCustomDiffuseLighting(lightingInfo info, vec3 diffuseBase, float shadow) {
                    float l = info.ndl * shadow;
                    float t = smoothstep(toonParams.x - toonParams.y, toonParams.x + toonParams.y, l);
                    // a faint second band keeps big round shapes readable
                    float t2 = smoothstep(0.86, 0.9, l) * 0.06;
                    toonLit = max(toonLit, t);
                    return toonSun * (t + t2);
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
                toonAmbient = mix(toonGround, toonSky, clamp(normalW.y * 0.5 + 0.5, 0., 1.));
                #endif
            `,
            // Inject the ambient term right where the diffuse light sum is consumed.
            "!vec3 finalDiffuse=clamp\\(diffuseBase\\*diffuseColor": `
                #ifdef TOON
                diffuseBase += toonAmbient;
                #endif
                vec3 finalDiffuse=clamp(diffuseBase*diffuseColor`,
            CUSTOM_FRAGMENT_BEFORE_FOG: `
                #ifdef TOON
                float toonFres = smoothstep(0.62, 0.72, 1.0 - clamp(dot(normalW, viewDirectionW), 0., 1.));
                color.rgb += toonRim * toonFres * toonParams.z * toonLit;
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
    alpha?: number;
    backFaceCulling?: boolean;
    /** Disable lighting entirely (flat colour). */
    unlit?: boolean;
    specular?: Color3;
    specularPower?: number;
}

/** Creates (or reuses) a toon material. Materials with equal options are shared. */
export function toonMaterial(scene: Scene, name: string, opts: ToonOptions = {}): StandardMaterial {
    const key = `${name}|${opts.color?.toHexString() ?? "w"}|${opts.emissive?.toHexString() ?? ""}|${opts.rim ?? ""}|${opts.threshold ?? ""}|${opts.alpha ?? 1}|${opts.unlit ? 1 : 0}|${opts.backFaceCulling ?? true}`;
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
        (mat as any).toon = plugin;
    }
    materialCache.set(key, mat);
    return mat;
}

export function clearToonMaterialCache(): void {
    materialCache.clear();
}
