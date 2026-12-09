import { Color3, MaterialPluginBase, StandardMaterial, type Material, type Scene, type UniformBuffer } from "./babylon";
import { ToonPlugin } from "./toon";

/** Colours of one athlete's kit. */
export interface KitColors {
    skin: Color3;
    top: Color3;
    accent: Color3;
    /** Neckline and armhole binding. */
    trim: Color3;
    shorts: Color3;
    shortsTrim: Color3;
    sock: Color3;
    sockStripeA: Color3;
    sockStripeB: Color3;
    band: Color3;
}

/**
 * Paints the kit onto the sculpted body per pixel.
 *
 * The body mesh carries signed distances to every garment edge (see characters/sculpt/body.ts);
 * this plugin thresholds them with screen-space anti-aliasing, so hems, bindings, sock stripes
 * and chest patterns print as crisp lines on a smooth, organic surface.
 */
export class KitPlugin extends MaterialPluginBase {
    public colors: KitColors;

    constructor(material: Material, colors: KitColors) {
        super(material, "Kit", 260, { KIT: false }, true, true);
        this.colors = colors;
    }

    public override getClassName(): string {
        return "KitPlugin";
    }

    public override prepareDefines(defines: any): void {
        defines.KIT = true;
    }

    public override getAttributes(attributes: string[]): void {
        attributes.push("kitA", "kitB");
    }

    public override getUniforms() {
        const names = ["kitSkin", "kitTop", "kitAccent", "kitTrim", "kitShorts", "kitShortsTrim", "kitSock", "kitSockA", "kitSockB", "kitBand"];
        return {
            ubo: names.map((name) => ({ name, size: 3, type: "vec3" })),
            fragment: `#ifdef KIT
                ${names.map((n) => `uniform vec3 ${n};`).join("\n")}
            #endif`,
        };
    }

    public override bindForSubMesh(ubo: UniformBuffer): void {
        const c = this.colors;
        ubo.updateColor3("kitSkin", c.skin);
        ubo.updateColor3("kitTop", c.top);
        ubo.updateColor3("kitAccent", c.accent);
        ubo.updateColor3("kitTrim", c.trim);
        ubo.updateColor3("kitShorts", c.shorts);
        ubo.updateColor3("kitShortsTrim", c.shortsTrim);
        ubo.updateColor3("kitSock", c.sock);
        ubo.updateColor3("kitSockA", c.sockStripeA);
        ubo.updateColor3("kitSockB", c.sockStripeB);
        ubo.updateColor3("kitBand", c.band);
    }

    public override getCustomCode(shaderType: string): { [pointName: string]: string } | null {
        if (shaderType === "vertex") {
            return {
                CUSTOM_VERTEX_DEFINITIONS: `
                    #ifdef KIT
                    attribute vec4 kitA;
                    attribute vec4 kitB;
                    varying vec4 vKitA;
                    varying vec4 vKitB;
                    #endif
                `,
                CUSTOM_VERTEX_MAIN_BEGIN: `
                    #ifdef KIT
                    vKitA = kitA;
                    vKitB = kitB;
                    #endif
                `,
            };
        }
        return {
            CUSTOM_FRAGMENT_DEFINITIONS: `
                #ifdef KIT
                varying vec4 vKitA;
                varying vec4 vKitB;
                // 0 outside, 1 inside, anti-aliased over about a pixel
                float kitIn(float f) {
                    float aw = max(fwidth(f) * 0.75, 0.00025);
                    return smoothstep(-aw, aw, f);
                }
                #endif
            `,
            CUSTOM_FRAGMENT_UPDATE_DIFFUSE: `
                #ifdef KIT
                {
                    vec3 kc = kitSkin;
                    // tube socks with two stripes at the top
                    float sockD = vKitA.z;
                    vec3 sockCol = kitSock;
                    sockCol = mix(sockCol, kitSockA, kitIn(0.0065 - abs(sockD - 0.022)));
                    sockCol = mix(sockCol, kitSockB, kitIn(0.0065 - abs(sockD - 0.044)));
                    float cSock = kitIn(sockD);
                    kc = mix(kc, sockCol, cSock);
                    // wristbands / armguard
                    float cBand = kitIn(vKitB.z);
                    kc = mix(kc, kitBand, cBand);
                    // shorts with contrast binding round the split hem
                    vec3 shortsCol = mix(kitShorts, kitShortsTrim, kitIn(0.0105 - vKitB.y));
                    float cShorts = kitIn(vKitA.x);
                    kc = mix(kc, shortsCol, cShorts);
                    // singlet: chest pattern, then binding at the neck and armholes
                    vec3 topCol = mix(kitTop, kitAccent, kitIn(-vKitA.w));
                    topCol = mix(topCol, kitTrim, kitIn(0.0095 - vKitB.x));
                    float cTop = kitIn(vKitA.y);
                    kc = mix(kc, topCol, cTop);
                    baseColor.rgb = kc;
                    // whatever the kit leaves bare is skin: it takes the warm shadow ramp
                    toonSkinMask = 1.0 - max(max(cSock, cBand), max(cShorts, cTop));
                }
                #endif
            `,
        };
    }
}

function lum(c: Color3): number {
    return 0.299 * c.r + 0.587 * c.g + 0.114 * c.b;
}

function differs(a: Color3, b: Color3): boolean {
    return Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b) > 0.25;
}

/** Derives a full, readable kit from the three kit colours of a nation. */
export function kitColors(skin: string, top: string, accent: string, shorts: string, band: string): KitColors {
    const t = Color3.FromHexString(top);
    const a = Color3.FromHexString(accent);
    const s = Color3.FromHexString(shorts);
    const paper = Color3.FromHexString("#f6eedc");
    const ink = Color3.FromHexString("#2a2440");
    const trim = differs(a, t) ? a : lum(t) > 0.6 ? ink : paper;
    const shortsTrim = differs(a, s) ? a : differs(t, s) ? t : lum(s) > 0.6 ? ink : paper;
    return {
        skin: Color3.FromHexString(skin),
        top: t,
        accent: a,
        trim,
        shorts: s,
        shortsTrim,
        sock: paper,
        sockStripeA: differs(t, paper) ? t : a,
        sockStripeB: differs(a, paper) ? a : ink,
        band: Color3.FromHexString(band),
    };
}

/** One athlete's body material: the character toon lighting plus the kit painter. */
export function kitMaterial(scene: Scene, name: string, colors: KitColors): StandardMaterial {
    const mat = new StandardMaterial(name, scene);
    mat.diffuseColor = new Color3(1, 1, 1);
    mat.specularColor = new Color3(0, 0, 0);
    const toon = new ToonPlugin(mat);
    toon.character = true;
    toon.halftone = 0.38;
    toon.rimStrength = 0.14;
    toon.threshold = 0.2;
    (mat as any).toon = toon;
    (mat as any).kit = new KitPlugin(mat, colors);
    return mat;
}
