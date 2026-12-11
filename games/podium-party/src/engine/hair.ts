import { Color3, MaterialPluginBase, StandardMaterial, type Material, type Scene, type UniformBuffer } from "./babylon";
import { ToonPlugin } from "./toon";

/**
 * Hair: the athletes' toon lighting plus what makes hair read as hair.
 *
 * - Strands run down the scalp (along the meridians from a centre above the roots), which is
 *   how every style here is combed. Light catches them in an anisotropic band across the strands,
 *   the anime "angel ring": a crisp bright core in a broader tinted sheen, broken into zigzags
 *   lock by lock.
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
                    varying vec3 vHairP;
                    varying vec3 vHairT;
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
                        vHairT = normalize(mat3(finalWorld) * tl);
                    }
                    #endif
                `,
            };
        }
        return {
            CUSTOM_FRAGMENT_DEFINITIONS: `
                #ifdef HAIR
                varying vec3 vHairP;
                varying vec3 vHairT;
                #endif
            `,
            CUSTOM_FRAGMENT_BEFORE_FOG: `
                #ifdef HAIR
                {
                    vec3 hd = normalize(vHairP - hairGeo.xyz + vec3(0.0, 1e-4, 0.0));
                    float phi = atan(hd.x, hd.z);
                    vec3 T = vHairT - toonN * dot(vHairT, toonN);
                    T = length(T) > 1e-4 ? normalize(T) : vHairT;
                    vec3 H = normalize(toonKeyL + toonV);
                    // the band breaks into zigzags lock by lock
                    float lockN = phi * 4.2;
                    float jag = (abs(fract(lockN) - 0.5) - 0.25) * 0.22 + sin(phi * 19.0) * 0.03;
                    float th = dot(T, H) + hairParams.z + jag;
                    float core = 1.0 - smoothstep(0.045, 0.075, abs(th));
                    float sheen = exp(-th * th * 22.0);
                    // highlights sit on the top and upper sides of the head, facing the light
                    float upper = smoothstep(-0.25, 0.35, hd.y) * smoothstep(-0.1, 0.4, dot(toonN, toonKeyL));
                    float lit = 0.35 + 0.65 * toonLit;
                    vec3 tint = hairColor * 1.25 + vec3(0.1, 0.09, 0.08);
                    color.rgb += tint * sheen * 0.16 * hairParams.x * upper * lit;
                    color.rgb = mix(color.rgb, mix(tint, vec3(1.0, 0.98, 0.93), 0.4), core * 0.7 * hairParams.x * upper * lit);
                    // fine strand lines across the locks, gone before they would shimmer
                    float sf = phi * 64.0 + sin(phi * 11.0) * 2.2 + hd.y * 3.0;
                    float fade = 1.0 - smoothstep(0.35, 0.9, fwidth(sf));
                    float strand = smoothstep(0.35, 1.0, sin(sf));
                    color.rgb *= 1.0 - strand * 0.12 * fade * hairParams.y;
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
    toon.halftone = 0.3;
    toon.rimStrength = 0.16;
    toon.threshold = 0.2;
    (mat as any).toon = toon;
    (mat as any).hair = new HairPlugin(mat, color);
    return mat;
}
