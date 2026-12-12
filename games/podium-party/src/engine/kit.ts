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
                    varying float vKitDepth;
                    #endif
                `,
                CUSTOM_VERTEX_MAIN_BEGIN: `
                    #ifdef KIT
                    vKitA = kitA;
                    vKitB = kitB;
                    vKitC = kitC;
                    vKitDepth = position.z;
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
                varying float vKitDepth;
                const vec3 kitPaper = vec3(1.0, 0.965, 0.88);
                const vec3 kitInk = vec3(0.11, 0.086, 0.18);
                // 0 outside, 1 inside, anti-aliased over about a pixel
                float kitIn(float f) {
                    float aw = max(fwidth(f) * 0.75, 0.00025);
                    return smoothstep(-aw, aw, f);
                }
                // Ribbing and thread stay on the rest surface. Fade above the Nyquist limit
                // rather than sending sparkling lines down the pitch during the tracking shot.
                float kitRib(float cycles) {
                    float visible = 1.0 - smoothstep(0.14, 0.46, fwidth(cycles));
                    return visible * cos(6.2831853 * cycles);
                }
                vec3 kitPiping(vec3 cloth, float edge, vec3 seam, vec3 highlight) {
                    cloth *= 1.0 - 0.18 * kitIn(0.0035 - abs(edge - 0.015));
                    cloth = mix(cloth, seam, kitIn(0.013 - edge));
                    cloth = mix(cloth, highlight, kitIn(0.0021 - abs(edge - 0.008)));
                    return cloth * (0.84 + 0.16 * kitIn(edge - 0.002));
                }
                // Stitched badge: a setting sun and a pair of lanes on an enamel-blue roundel.
                vec3 kitCrest(vec3 cloth, vec2 p) {
                    float r = length(p);
                    vec3 badge = mix(kitInk, kitPaper, kitIn(r - 0.82));
                    float sun = min(0.63 - length(p - vec2(0., 0.07)), p.y - 0.055);
                    badge = mix(badge, mix(vec3(0.99, 0.28, 0.10), vec3(1., 0.83, 0.24), kitIn(p.y - 0.34)), kitIn(sun));
                    float lanes = min(0.66 - r, 0.085 - min(abs(p.y + 0.15), abs(p.y + 0.44)));
                    badge = mix(badge, mix(vec3(0.13, 0.8, 0.71), kitPaper, kitIn(p.y + 0.32)), kitIn(lanes));
                    return mix(cloth, badge, kitIn(1.0 - r) * step(0.0, vKitDepth));
                }
                #endif
            `,
            CUSTOM_FRAGMENT_UPDATE_DIFFUSE: `
                #ifdef KIT
                {
                    vec3 kc = kitSkin;
                    float aquatic = kitMode.x;
                    vec2 rest = vKitC.zw;
                    float side = abs(rest.x);
                    float waist = rest.y + 0.234;
                    float fold = sin(rest.x * 97.0 + rest.y * 14.0 + vKitDepth * 50.0);
                    float rib = kitRib((rest.x + vKitDepth * 0.67) * 170.0);
                    float knit = kitRib((rest.y + rest.x * 0.14) * 210.0);
                    float thread = 1.0 + rib * 0.037 + knit * 0.027;
                    vec3 pin = dot(kitTop, vec3(0.3, 0.56, 0.14)) > 0.75 ? kitInk : kitPaper;

                    // Double-cuffed tube socks. The smaller stripes repeat on the wrist tapes.
                    float sockD = vKitA.z;
                    vec3 sockCol = mix(kitSock, kitSockA, kitIn(0.012 - abs(sockD - 0.021)));
                    sockCol = mix(sockCol, kitSockB, kitIn(0.0065 - abs(sockD - 0.047)));
                    sockCol = mix(sockCol, kitSockA, kitIn(0.003 - abs(sockD - 0.062)));
                    sockCol *= (0.84 + 0.16 * kitIn(sockD - 0.005)) * (1.0 + 0.087 * rib);
                    float cSock = kitIn(sockD) * (1.0 - aquatic);
                    kc = mix(kc, sockCol, cSock);
                    float cBand = kitIn(vKitB.z) * (1.0 - aquatic);
                    vec3 tape = mix(kitBand, kitTop, kitIn(0.004 - abs(vKitB.z - 0.01)));
                    tape *= (0.82 + 0.18 * kitIn(vKitB.z - 0.003)) * thread;
                    kc = mix(kc, tape, cBand);
                    // archer's leather armguard on the bow forearm, stitched down the middle
                    float cGuard = kitIn(vKitC.y) * kitMode.y;
                    vec3 guardCol = mix(kitGuard, kitGuard * 0.62, kitIn(0.004 - abs(vKitC.y - 0.022)));
                    kc = mix(kc, guardCol, cGuard);
                    // A flared contrast panel follows the OUTSIDE of each thigh even as the
                    // leg swings across the body. Jammers continue the panel to just above the knee.
                    float hem = mix(vKitB.y, vKitC.x, aquatic);
                    float stripe = vKitB.w - mix(0.027, 0.047, smoothstep(-0.12, 0., waist));
                    stripe -= aquatic * 0.012 * sin(24.0 * waist);
                    vec3 shortsCol = mix(kitShorts, kitShortsTrim, kitIn(-stripe));
                    vec3 second = dot(kitShorts, vec3(0.3, 0.56, 0.14)) > 0.72 ? kitInk : kitPaper;
                    shortsCol = mix(shortsCol, second, kitIn(0.0035 - abs(stripe - 0.005)));
                    shortsCol = kitPiping(shortsCol, hem, kitShortsTrim, second);
                    vec3 elastic = mix(kitShortsTrim, kitShorts, kitIn(0.011 - abs(waist + 0.017)));
                    elastic *= (0.8 + 0.18 * kitIn(waist + 0.031)) * (1.0 + 0.055 * rib);
                    shortsCol = mix(shortsCol, elastic, kitIn(waist + 0.033) * (1.0 - aquatic));
                    shortsCol *= mix(thread * (0.965 + 0.045 * fold), 1., aquatic);
                    shortsCol = kitCrest(shortsCol, (rest - vec2(-0.11, -0.401)) / 0.0205);
                    float cShorts = mix(kitIn(vKitA.x), kitIn(vKitC.x), aquatic);
                    kc = mix(kc, shortsCol, cShorts);

                    // Bias-cut binding around the singlet. A thin echo of each country's stripe
                    // carries through the back of the vest and the curved side panels.
                    float holes = vKitB.x - 0.015 * aquatic;
                    float pat = vKitA.w;
                    vec3 topCol = mix(kitTop, kitAccent, kitIn(-pat));
                    topCol = mix(topCol, pin, 0.89 * kitIn(0.0032 - abs(pat - 0.008)));
                    float panel = abs(vKitDepth) - 0.024 - 0.02 * smoothstep(0.0, 0.19, waist);
                    topCol = mix(topCol, kitTrim, kitIn(-panel));
                    topCol = mix(topCol, pin, kitIn(0.003 - abs(panel - 0.006)));
                    topCol = kitPiping(topCol, holes, kitTrim, pin);
                    float pleat = sin(waist * 122.0 + rest.x * 11.0 + vKitDepth * 18.0);
                    float gathers = (1.0 - smoothstep(0.024, 0.15, waist)) * (1.0 - aquatic);
                    topCol *= (1.0 - gathers * (0.065 - 0.048 * pleat - 0.025 * fold)) * mix(thread, 1., aquatic);
                    topCol = kitCrest(topCol, (rest - vec2(0.095, 0.028)) / 0.022);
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
