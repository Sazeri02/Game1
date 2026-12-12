import { Color3, MaterialPluginBase, StandardMaterial, type Material, type Scene, type UniformBuffer } from "./babylon";
import { ToonPlugin } from "./toon";

/**
 * Hair: the athletes' toon lighting plus what makes hair read as hair.
 *
 * - Individual locks carry a tangent and cross-section coordinate. On the fitted underlayer
 *   we derive a comb direction from the scalp. Both catch two lobes of anisotropic light,
 *   a warm key on the cuticle and a copper reflection from inside the strand.
 * - Fine strand lines across the locks, fading out before they could alias.
 *
 * (The sway itself is skinning: see Athlete, which gives the hair a two-bone skeleton so every
 * pass, outlines and shadows included, sees the hair where it is.)
 */
export class HairPlugin extends MaterialPluginBase {
    /** Strand centre (mesh space). */
    public readonly geo = new Float32Array([0, 0, 0, 0]);
    /** Highlight strength, strand-line strength, highlight shift, spare. */
    public readonly params = new Float32Array([1, 1, 0.12, 0]);
    public color: Color3;

    constructor(material: Material, color: Color3) {
        super(material, "Hair", 270, { HAIR: false }, true, true);
        this.color = color;
    }

    public override getClassName(): string {
        return "HairPlugin";
    }

    public override prepareDefines(defines: any): void {
        defines.HAIR = true;
    }

    public override getAttributes(attributes: string[]): void {
        attributes.push("hairFlow");
    }

    public override getUniforms() {
        return {
            ubo: [
                { name: "hairGeo", size: 4, type: "vec4" },
                { name: "hairParams", size: 4, type: "vec4" },
                { name: "hairColor", size: 3, type: "vec3" },
            ],
            vertex: `#ifdef HAIR
                uniform vec4 hairGeo;
            #endif`,
            fragment: `#ifdef HAIR
                uniform vec4 hairGeo;
                uniform vec4 hairParams;
                uniform vec3 hairColor;
            #endif`,
        };
    }

    public override bindForSubMesh(ubo: UniformBuffer): void {
        const g = this.geo;
        const p = this.params;
        ubo.updateFloat4("hairGeo", g[0], g[1], g[2], g[3]);
        ubo.updateFloat4("hairParams", p[0], p[1], p[2], p[3]);
        ubo.updateColor3("hairColor", this.color);
    }

    public override getCustomCode(shaderType: string): { [pointName: string]: string } | null {
        if (shaderType === "vertex") {
            return {
                CUSTOM_VERTEX_DEFINITIONS: `
                    #ifdef HAIR
                    attribute vec4 hairFlow;
                    varying vec3 vHairP;
                    varying vec4 vHairT;
                    #endif
                `,
                CUSTOM_VERTEX_MAIN_END: `
                    #ifdef HAIR
                    {
                        vHairP = position;
                        vec3 hd = normalize(position - hairGeo.xyz + vec3(0.0, 1e-4, 0.0));
                        // down the scalp: -Y projected onto the sphere about the strand centre
                        vec3 tl = hd * hd.y - vec3(0.0, 1.0, 0.0);
                        tl = length(tl) > 1e-4 ? normalize(tl) : vec3(0.0, 0.0, -1.0);
                        bool lock = dot(hairFlow.xyz,hairFlow.xyz) > 0.05;
                        vec3 tangent = lock ? hairFlow.xyz : tl;
                        float crossLock = lock ? hairFlow.w : atan(hd.x, hd.z) + 0.22 * hd.y;
                        vHairT = vec4(normalize(mat3(finalWorld) * tangent), crossLock);
                    }
                    #endif
                `,
            };
        }
        return {
            CUSTOM_FRAGMENT_DEFINITIONS: `
                #ifdef HAIR
                varying vec3 vHairP;
                varying vec4 vHairT;
                #endif
            `,
            CUSTOM_FRAGMENT_BEFORE_FOG: `
                #ifdef HAIR
                {
                    vec3 hd = normalize(vHairP - hairGeo.xyz + vec3(0.0, 1e-4, 0.0));
                    float phi = vHairT.w;
                    vec3 T = vHairT.xyz - toonN * dot(vHairT.xyz, toonN);
                    T = length(T) > 1e-4 ? normalize(T) : vHairT.xyz;
                    vec3 H = normalize(toonKeyL + toonV);
                    float flow = phi + 0.016 * sin(11.0 * phi);
                    float comb = 0.04 * sin(flow * 19.0) + 0.022 * sin(flow * 37.0);
                    float th = dot(T, H) + hairParams.z + comb;
                    float edge = clamp(fwidth(th), 0.012, 0.19);
                    float core = 1.0 - smoothstep(0.018, 0.055 + edge, abs(th));
                    float broken = smoothstep(-0.4, 0.91, sin(flow * 24.0 + 0.35 * cos(flow * 29.)));
                    float sheen = exp(-th * th * 18.0);
                    float secondary = exp(-28. * (th - 0.31) * (th - 0.31));
                    // highlights sit on the top and upper sides of the head, facing the light
                    float upper = smoothstep(-0.25, 0.35, hd.y) * smoothstep(-0.1, 0.4, dot(toonN, toonKeyL));
                    float lit = 0.35 + 0.65 * toonLit;
                    vec3 tint = mix(hairColor, vec3(1.0, 0.76, 0.52), 0.29);
                    float lobe = pow(max(0., dot(toonN, H)), 19.);
                    float glint = (0.07 + 0.40 * broken) * core * (1.0 - smoothstep(0.070, 0.19, edge));
                    float side = 1. - clamp(dot(toonN, toonV), 0., 1.);
                    float silhouette = smoothstep(0.10, 0.96, side);
                    color.rgb += (tint * (sheen * 0.36 + lobe * 0.22) + vec3(0.12, 0.055, 0.035) * secondary) * hairParams.x * upper * lit;
                    color.rgb += silhouette * mix(vec3(0.06, 0.058, 0.103), vec3(0.21, 0.105, 0.047), upper);
                    color.rgb = mix(color.rgb, mix(tint, vec3(1.0, 0.98, 0.9), 0.43), glint * hairParams.x * upper * lit);
                    // fine strand lines across the locks, gone before they would shimmer
                    float sf = flow * 42.0;
                    float fade = 1.0 - smoothstep(0.86, 2.2, fwidth(sf));
                    float strand = sin(sf) + 0.6 * sin(1.62 * sf) + 0.39 * cos(0.64 * sf);
                    color.rgb *= 1.0 + strand * 0.085 * fade * hairParams.y;
                    float broad = 0.075 * sin(12. * flow + 1.4) + 0.052 * cos(6.1 * flow);
                    color.rgb *= 1. + broad * hairParams.y;
                }
                #endif
            `,
        };
    }
}

/** One athlete's hair material (per athlete: the sway is live). */
export function hairMaterial(scene: Scene, name: string, color: Color3): StandardMaterial {
    const mat = new StandardMaterial(name, scene);
    mat.diffuseColor = new Color3(1, 1, 1);
    mat.specularColor = new Color3(0, 0, 0);
    const toon = new ToonPlugin(mat);
    toon.character = true;
    toon.halftone = 0.12;
    toon.softness = 0.11;
    toon.rimStrength = 0.16;
    toon.threshold = 0.2;
    (mat as any).toon = toon;
    (mat as any).hair = new HairPlugin(mat, color);
    return mat;
}
