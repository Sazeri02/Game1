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
export type KitMode = "track" | "aquatic" | "archery";

export class KitPlugin extends MaterialPluginBase {
    public colors: KitColors;
    /**
     * Which garments the body wears: "track" (singlet, split shorts, tube socks, wristbands),
     * "aquatic" (racerback suit and jammers, nothing else: bare arms, legs and feet) or "archery"
     * (the track kit plus a leather armguard on the bow arm).
     */
    public mode: KitMode = "track";
    public guard = new Color3(0.36, 0.22, 0.15);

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
        attributes.push("kitA", "kitB", "kitC");
    }

    public override getUniforms() {
        const names = ["kitSkin", "kitTop", "kitAccent", "kitTrim", "kitShorts", "kitShortsTrim", "kitSock", "kitSockA", "kitSockB", "kitBand"];
        return {
            ubo: [...names.map((name) => ({ name, size: 3, type: "vec3" })), { name: "kitMode", size: 4, type: "vec4" }, { name: "kitGuard", size: 3, type: "vec3" }],
            fragment: `#ifdef KIT
                ${names.map((n) => `uniform vec3 ${n};`).join("\n")}
                uniform vec4 kitMode;
                uniform vec3 kitGuard;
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
        ubo.updateFloat4("kitMode", this.mode === "aquatic" ? 1 : 0, this.mode === "archery" ? 1 : 0, 0, 0);
        ubo.updateColor3("kitGuard", this.guard);
    }

    public override getCustomCode(shaderType: string): { [pointName: string]: string } | null {
        if (shaderType === "vertex") {
            return {
                CUSTOM_VERTEX_DEFINITIONS: `
                    #ifdef KIT
                    attribute vec4 kitA;
                    attribute vec4 kitB;
                    attribute vec4 kitC;
                    varying vec4 vKitA;
                    varying vec4 vKitB;
                    varying vec4 vKitC;
                    #endif
                `,
                CUSTOM_VERTEX_MAIN_BEGIN: `
                    #ifdef KIT
                    vKitA = kitA;
                    vKitB = kitB;
                    vKitC = kitC;
                    #endif
                `,
            };
        }
        return {
            CUSTOM_FRAGMENT_DEFINITIONS: `
                #ifdef KIT
                varying vec4 vKitA;
                varying vec4 vKitB;
                varying vec4 vKitC;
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
                    float aquatic = kitMode.x;
                    // tube socks with two stripes at the top (never in the water)
                    float sockD = vKitA.z;
                    vec3 sockCol = kitSock;
                    sockCol = mix(sockCol, kitSockA, kitIn(0.0065 - abs(sockD - 0.022)));
                    sockCol = mix(sockCol, kitSockB, kitIn(0.0065 - abs(sockD - 0.044)));
                    float cSock = kitIn(sockD) * (1.0 - aquatic);
                    kc = mix(kc, sockCol, cSock);
                    // wristbands
                    float cBand = kitIn(vKitB.z) * (1.0 - aquatic);
                    kc = mix(kc, kitBand, cBand);
                    // archer's leather armguard on the bow forearm, stitched down the middle
                    float cGuard = kitIn(vKitC.y) * kitMode.y;
                    vec3 guardCol = mix(kitGuard, kitGuard * 0.62, kitIn(0.004 - abs(vKitC.y - 0.022)));
                    kc = mix(kc, guardCol, cGuard);
                    // shorts with contrast binding round the split hem; in the pool, jammers to
                    // above the knee with a bound hem
                    float trackShorts = kitIn(vKitA.x);
                    float jam = kitIn(vKitC.x);
                    vec3 shortsCol = mix(kitShorts, kitShortsTrim, kitIn(0.0105 - mix(vKitB.y, vKitC.x, aquatic)));
                    float cShorts = mix(trackShorts, jam, aquatic);
                    kc = mix(kc, shortsCol, cShorts);
                    // singlet (or racerback suit, cut deeper at the arms): chest pattern, then
                    // binding at the neck and armholes
                    float holes = vKitB.x - 0.016 * aquatic;
                    vec3 topCol = mix(kitTop, kitAccent, kitIn(-vKitA.w));
                    topCol = mix(topCol, kitTrim, kitIn(0.0095 - holes));
                    float cTop = kitIn(min(vKitA.y, holes));
                    kc = mix(kc, topCol, cTop);
                    baseColor.rgb = kc;
                    // whatever the kit leaves bare is skin: it takes the warm shadow ramp
                    toonSkinMask = 1.0 - max(max(max(cSock, cBand), cGuard), max(cShorts, cTop));
                    // knit and nylon catch a sheen toward the silhouette; the swimsuit is glossy
                    toonSheenMask = max(max(cTop, cShorts) * mix(0.75, 0.35, aquatic), max(cSock, cBand) * 0.55);
                    toonGlossMask = max(cTop, cShorts) * aquatic * 0.35 + cGuard * 0.25;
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
