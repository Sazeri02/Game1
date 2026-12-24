import { BoundingInfo, Color3, Constants, DynamicTexture, MaterialPluginBase, Matrix, Mesh, Quaternion, StandardMaterial, Vector3, type Material, type Scene, type TransformNode, type UniformBuffer } from "../engine/babylon";
import { ToonPlugin } from "../engine/toon";
import { PALETTE } from "../engine/look";
import { NATIONS, drawFlag, type Nation } from "../game/nations";
import { TRACK } from "./layout";
import { GeoBuilder } from "./geo";

/**
 * The crowd: thin-instanced spectators animated on the GPU.
 *
 * Every fan has a seed (personality, rhythm), a card position and a role. From those the vertex
 * shader drives the whole stand: idle fidgets, clapping when the stadium is warm, jumping to their
 * feet and throwing their arms up when it boils over, a Mexican wave travelling round the bowl,
 * flag wavers, and the signature move - card stunts: everyone on a straight lifts a coloured card
 * and together they print a mosaic (a word, a flag, a spinning sunburst) right across the stand.
 * The mosaic is a tiny canvas, one texel per seat, so it can animate.
 */

/**
 * Mosaic: one texel per seat column all the way round the bowl (measured along the inner curb, so
 * columns line up radially), one per row. Columns run against the curb direction so every panel
 * reads left to right from the infield.
 */
const SEAT_PITCH = 0.58;
const CARD_PERIM = 2 * TRACK.straight + 2 * Math.PI * TRACK.radius;
const CARD_W = Math.round(CARD_PERIM / SEAT_PITCH);
const CARD_H = 29;
/** Card column of a curb parameter. */
const cardCol = (u: number) => Math.min(CARD_W - 1, Math.max(0, Math.floor(((CARD_PERIM - u) / CARD_PERIM) * CARD_W)));
/** The four panels (straights and bends) as canvas column ranges, left to right. */
const PANELS = (() => {
    const LS = TRACK.straight;
    const arc = Math.PI * TRACK.radius;
    const bounds = [0, LS, LS + arc, 2 * LS + arc, CARD_PERIM];
    const out: { x0: number; w: number; straight: boolean }[] = [];
    for (let i = 0; i < 4; i++) {
        const a = CARD_W - Math.round((bounds[i + 1] / CARD_PERIM) * CARD_W);
        const b = CARD_W - Math.round((bounds[i] / CARD_PERIM) * CARD_W);
        out.push({ x0: a, w: b - a, straight: i % 2 === 0 });
    }
    return out.sort((p, q) => p.x0 - q.x0);
})();
const FLAG_COLS = 8;
const FLAG_ROWS = Math.ceil(NATIONS.length / FLAG_COLS);

/** Accessories use the same seat transforms and pose as the thin-instanced fans. */
type Kind = "fan" | "headwear" | "card" | "flag" | "scarf" | "lamp" | "float" | "hand";
/** What can be given out at the gate (game/unlocks.ts, by the same names). */
export type Handout = "ducks" | "umbrellas" | "balloons" | "foamHands";
export const HANDOUTS: readonly Handout[] = ["ducks", "umbrellas", "balloons", "foamHands"];

/** What one crowd's shaders read every frame (each venue keeps its own). */
interface CrowdState {
    time: number;
    excite: number;
    wave: number;
    cards: number;
    night: number;
    /** where the stand is looking (crowd space) and how keenly (0..1) */
    look: Vector3;
    lookWeight: number;
    /** the camera (crowd space): fans close to it look into the lens */
    eye: Vector3;
    /** clapping together: which clap they are on (a whole number: hands meeting), and how many have joined in */
    claps: number;
    together: number;
}

class CrowdPlugin extends MaterialPluginBase {
    constructor(
        material: Material,
        private readonly _kind: Kind,
        private readonly _tex: DynamicTexture | null,
        private readonly _state: CrowdState
    ) {
        super(material, "Crowd", 150, { CROWD: false, CROWD_FAN: false, CROWD_HEADWEAR: false, CROWD_CARD: false, CROWD_FLAG: false, CROWD_SCARF: false, CROWD_LAMP: false, CROWD_FLOAT: false, CROWD_HAND: false, CROWD_TEX: false }, true, true);
    }

    public override prepareDefines(defines: any): void {
        defines.CROWD = true;
        defines.CROWD_FAN = this._kind === "fan";
        defines.CROWD_HEADWEAR = this._kind === "headwear";
        defines.CROWD_CARD = this._kind === "card";
        defines.CROWD_FLAG = this._kind === "flag" || this._kind === "hand";
        defines.CROWD_HAND = this._kind === "hand";
        defines.CROWD_FLOAT = this._kind === "float";
        defines.CROWD_SCARF = this._kind === "scarf";
        defines.CROWD_LAMP = this._kind === "lamp";
        defines.CROWD_TEX = this._kind === "card" || this._kind === "flag";
    }

    public override getClassName(): string {
        return "CrowdPlugin";
    }

    public override getAttributes(attributes: string[]): void {
        attributes.push("crowdSeat");
        if (this._kind === "fan") attributes.push("crowdBone", "crowdColA", "crowdColB");
    }

    public override getSamplers(samplers: string[]): void {
        samplers.push("crowdTexSampler");
    }

    public override getUniforms() {
        return {
            ubo: [
                { name: "crowdParams", size: 4, type: "vec4" },
                { name: "crowdLook", size: 4, type: "vec4" },
                { name: "crowdEye", size: 4, type: "vec4" },
                { name: "crowdClap", size: 4, type: "vec4" },
            ],
            vertex: `#ifdef CROWD
                uniform vec4 crowdParams;
                uniform vec4 crowdLook;
                uniform vec4 crowdEye;
                uniform vec4 crowdClap;
            #endif`,
            fragment: `#ifdef CROWD
                uniform vec4 crowdParams;
                uniform vec4 crowdLook;
                uniform vec4 crowdEye;
                uniform vec4 crowdClap;
            #endif`,
        };
    }

    public override bindForSubMesh(ubo: UniformBuffer): void {
        const st = this._state;
        ubo.updateFloat4("crowdParams", st.time, st.excite, st.wave, st.cards);
        ubo.updateFloat4("crowdLook", st.look.x, st.look.y, st.look.z, st.lookWeight);
        ubo.updateFloat4("crowdEye", st.eye.x, st.eye.y, st.eye.z, st.night);
        ubo.updateFloat4("crowdClap", st.claps, st.together, 0, 0);
        if (this._tex) ubo.setTexture("crowdTexSampler", this._tex);
    }

    public override getCustomCode(shaderType: string): { [pointName: string]: string } | null {
        if (shaderType === "fragment") {
            return {
                CUSTOM_FRAGMENT_DEFINITIONS: `
                    float crowdLetter = 1.0;
                    varying float vNightShade;
                    #ifdef CROWD_TEX
                    uniform sampler2D crowdTexSampler;
                    varying vec2 vCrowdUV;
                    #endif
                    #ifdef CROWD_SCARF
                    varying vec2 vKnit;
                    #endif
                    #ifdef CROWD_LAMP
                    varying vec4 vLamp;
                    #endif
                    #ifdef CROWD_FAN
                    varying vec3 vCrowdCol;
                    varying vec4 vCrowdLocal;
                    varying vec3 vCrowdFace;
                    #endif`,
                CUSTOM_FRAGMENT_UPDATE_DIFFUSE: `
                    #ifdef CROWD_TEX
                    if (vCrowdUV.x >= 0.) {
                        vec4 ct = texture2D(crowdTexSampler, vCrowdUV);
                        baseColor.rgb = ct.rgb;
                        #ifdef CROWD_CARD
                        // the mosaic's alpha marks the letters (and flags): the rest steps back a little
                        crowdLetter = step(0.8, ct.a);
                        #endif
                    }
                    #endif
                    #ifdef CROWD_SCARF
                    {
                        float hem = abs(vKnit.y - 0.055);
                        float stripe = abs(abs(vKnit.x) - 0.232);
                        float bars = min(abs(stripe - 0.032) - 0.016, 0.048 - hem);
                        float star = abs(vKnit.x) + abs(vKnit.y - 0.055) * 1.36 - 0.055;
                        baseColor.rgb = mix(baseColor.rgb, vec3(1., 0.95, 0.8), 1.0 - smoothstep(-0.004, 0.004, min(bars, star)));
                    }
                    #endif
                    #ifdef CROWD_FAN
                    {
                        baseColor.rgb = vCrowdCol;
                        float style = vCrowdFace.z;
                        float aw = max(length(fwidth(vCrowdLocal.xy)) * 0.48, 0.0008);
                        vec3 ink = vec3(0.12, 0.075, 0.14);
                        vec3 cream = vec3(1.0, 0.96, 0.86);
                        if (vCrowdLocal.w > 0.5 && vCrowdLocal.z > 0.02 && aw < 0.046) {
                            vec3 q = vCrowdLocal.xyz - vec3(0., 0.93, 0.);
                            float detail = smoothstep(0.02, 0.081, q.z) * (1. - smoothstep(0.012, 0.046, aw));
                            float open = vCrowdFace.x;
                            float blink = vCrowdFace.y;
                            float feature = fract(style * 39.23);
                            float tilt = fract(style * 27.6);
                            float halfW = 0.025 + 0.007 * feature;
                            float halfH = 0.026 + 0.008 * tilt;
                            vec2 e = vec2(abs(q.x) - (0.057 + 0.013 * tilt), q.y - 0.004);
                            e.y += (0.29 - feature * 0.51) * e.x;
                            float arch = 0.01 - 21.0 * e.x * e.x;
                            float height = mix(halfH, 0.005, blink);
                            float outline = length(vec2(e.x, (e.y - blink * arch) * halfW / height)) - halfW;
                            // A warm sclera, a saturated lower iris and two reflections.
                            // Closing the lid sweeps the highlight away with it.
                            float pupil = length((e - vec2(-0.004, 0.001)) * vec2(1.14, 0.94));
                            float iris = 1. - smoothstep(0.022 - aw, 0.022 + aw, pupil);
                            vec3 tint = feature < 0.32 ? vec3(0.23, 0.52, 0.58) : (feature < 0.85 ? vec3(0.56, 0.26, 0.14) : vec3(0.29, 0.46, 0.28));
                            vec3 pupilColor = mix(ink, tint, smoothstep(0.008, 0.024, -e.y));
                            float glint = min(length(e - vec2(-0.011, 0.009)) - 0.007, length(e - vec2(0.006, -0.011)) - 0.003);
                            pupilColor = mix(pupilColor, vec3(1.), 1. - smoothstep(-aw, aw, glint));
                            vec3 eye = mix(cream, pupilColor, iris);
                            float rim = 0.003 + 0.004 * smoothstep(-0.006, 0.012, e.y);
                            eye = mix(eye, ink, max(blink, smoothstep(-rim - aw, -rim + aw, outline)));
                            float brow = max(abs(e.x) - 0.028, abs(e.y + 12. * e.x * e.x - 0.05 - open * 0.01) - (0.004 + 0.005 * tilt));
                            float cheek = 1. - smoothstep(0.21, 1.23, length((e + vec2(-0.038, 0.051)) / vec2(0.044, 0.026)));
                            baseColor.rgb = mix(baseColor.rgb, vec3(1., 0.38, 0.27), cheek * 0.41 * detail);
                            baseColor.rgb = mix(baseColor.rgb, eye, detail * (1. - smoothstep(-aw, aw, outline)));
                            baseColor.rgb = mix(baseColor.rgb, ink, detail * (1. - smoothstep(-aw, aw, brow)));
                            // The ends of the smile lift as the jaw drops. Some whistle
                            // while other fans sustain a big toothy yell or crooked grin.
                            float whistle = step(0.76, feature) * smoothstep(0.19, 0.68, open);
                            vec2 m = vec2(q.x, q.y + 0.066 + (0.12 - tilt * 0.25) * q.x);
                            float width = mix(0.038 + 0.014 * fract(style * 9.7), 0.021, whistle);
                            float arc = m.x / width;
                            float y = m.y - 0.015 * arc * arc * (1. - whistle);
                            float upper = 0.004 + open * (0.013 + whistle * 0.013);
                            float lower = 0.004 + open * 0.036;
                            float mouth = length(vec2(arc, y / (y > 0. ? upper : lower))) - 1.;
                            vec3 inside = mix(ink, vec3(0.97, 0.36, 0.32), smoothstep(0.011, 0.023, -m.y - m.x * m.x * 16.));
                            float teeth = smoothstep(0.17, 0.43, open) * (1. - whistle) * smoothstep(-0.004, 0.001, y);
                            inside = mix(inside, cream, teeth);
                            if (style > 0.31 && style < 0.42) {
                                vec2 whisker = vec2(abs(q.x) - 0.026, q.y + 0.05);
                                float moustache = length(vec2(whisker.x, (whisker.y + whisker.x * 0.32) * 1.95)) - 0.036;
                                baseColor.rgb = mix(baseColor.rgb, vec3(0.19, 0.105, 0.078), detail * (1. - smoothstep(-aw, aw, moustache)));
                            }
                            baseColor.rgb = mix(baseColor.rgb, inside, detail * (1. - smoothstep(-aw, aw, mouth * min(width, lower))));
                            if (style < 0.265) {
                                // At the top of the range, leave the round spectacles clear.
                                vec2 l = vec2(abs(q.x) - 0.063, q.y - 0.004);
                                float lens = length(l * vec2(0.91, 1.)) - 0.042;
                                float bridge = max(abs(q.y - 0.014) - 0.004, abs(abs(q.x) - 0.059) - 0.063);
                                float frame = min(abs(lens) - 0.004, max(bridge, -lens));
                                float streak = 1. - smoothstep(0.004, 0.009, abs(l.x - 0.52 * l.y + 0.014));
                                vec3 glass = mix(ink, vec3(0.37, 0.52, 0.73), smoothstep(0., 0.034, l.y) + streak * 0.52);
                                vec3 ring = style < 0.12 ? vec3(0.95, 0.63, 0.26) : ink;
                                if (style < 0.12) baseColor.rgb = mix(baseColor.rgb, glass, detail * (1. - smoothstep(-aw, aw, lens)));
                                baseColor.rgb = mix(baseColor.rgb, ring, detail * (1. - smoothstep(-aw, aw, frame)));
                            } else if (style > 0.77) {
                                vec2 stripe = vec2(abs(q.x) - 0.108, q.y + 0.045);
                                stripe.x -= stripe.y * 0.32;
                                float dash = max(abs(stripe.x) - 0.018, abs(stripe.y) - 0.016);
                                vec3 paint = stripe.x < 0.0 ? cream : (style < 0.9 ? vec3(0.94, 0.24, 0.12) : vec3(0.1, 0.36, 0.72));
                                baseColor.rgb = mix(baseColor.rgb, paint, detail * (1.0 - smoothstep(-aw, aw, dash)));
                            } else if (style > 0.51) {
                                vec2 f = vec2(abs(q.x) - 0.084, q.y + 0.043);
                                float dots = min(length(f), min(length(f - vec2(0.02, 0.006)), length(f - vec2(0.012, -0.011))));
                                baseColor.rgb *= 1. - 0.39 * detail * (1. - smoothstep(-aw, aw, dots - 0.004));
                            }
                        } else if (vCrowdLocal.w < -0.5) {
                            // Ringer tees, two-tone polos and retro chest chevrons.
                            vec3 q = vCrowdLocal.xyz;
                            float cut = fract(style * 8.1);
                            float chest = q.y - 0.57 + (cut < 0.42 ? 0.0 : 0.54 * (0.12 - abs(q.x)));
                            float band = min(abs(chest) - 0.024, abs(chest + 0.052) - 0.01);
                            float hem = abs(q.x) > 0.156 ? abs(q.y - 0.576) - 0.011 : 0.689 + abs(q.x) * 0.19 - q.y;
                            vec3 trim = vCrowdCol.b > 0.78 ? vec3(0.14, 0.26, 0.49) : cream;
                            float pattern = cut < 0.52 ? min(band, hem) : hem;
                            // Emblems, pinstripes and a sun sinking into the sea.
                            if (cut > 0.52 && q.z > 0.065) {
                                vec2 badge = q.xy - vec2(cut < 0.71 ? -0.074 : 0., cut < 0.71 ? 0.606 : 0.532);
                                float insig = length(badge) - (cut < 0.71 ? 0.035 : 0.08);
                                float horizon = max(-0.01 - badge.y, insig);
                                float sea = max(abs(badge.x) - 0.082, min(abs(badge.y + 0.032), abs(badge.y + 0.06)) - 0.008);
                                float flash = abs(badge.x) * 0.76 + abs(badge.y) - 0.026;
                                float emblem = cut < 0.71 ? max(insig, -flash) : min(horizon, sea);
                                pattern = min(pattern, emblem);
                            }
                            if (cut < 0.22) pattern = min(hem, abs(mod(q.x + 0.018, 0.047) - 0.0235) - 0.0045);
                            baseColor.rgb = mix(vCrowdCol, trim, (1.0 - smoothstep(-aw, aw, pattern)) * (1.0 - smoothstep(0.025, 0.07, aw)));
                        }
                    }
                    #endif`,
                CUSTOM_FRAGMENT_BEFORE_FOG: `
                    #ifdef CROWD
                    #ifdef CROWD_LAMP
                    // A soft pool of light around the tube, plus a brief four-point sparkle
                    // at its tip. The profile stays continuous as it falls below pixel size.
                    vec2 q = vLamp.xy;
                    float d = length(vec2(q.x, q.y - clamp(q.y, 0.016, 0.276)));
                    vec2 tip = abs(q - vec2(0., 0.276));
                    float aa = max(0.001, 0.6 * fwidth(d));
                    float tube = 1. - smoothstep(0.022 - aa, 0.022 + aa, d);
                    float glow = exp(-d * 21.0);
                    float star = max(0., 1. - (min(tip.x, tip.y) * 65. + max(tip.x, tip.y) * 5.));
                    float rays = star * smoothstep(0.78, 1.1, vLamp.w);
                    vec3 tint = vLamp.z < 0.34 ? vec3(0.24, 0.94, 1.0) : (vLamp.z < 0.61 ? vec3(1., 0.32, 0.22) : vec3(1., 0.74, 0.19));
                    color = vec4(mix(tint, vec3(1.), tube * 0.65 + rays * 0.25), clamp((tube + glow * 0.59 + rays) * vLamp.w, 0., 1.));
                    #elif defined(CROWD_CARD)
                    // The paper catches reflected light even beneath the grandstand roof.
                    color.rgb = mix(color.rgb, baseColor.rgb, 0.75) * mix(0.91, 1.08, crowdLetter);
                    #else
                    color.rgb = mix(color.rgb, baseColor.rgb, 0.21);
                    // the crowd isn't in the ink pass: it prints its own hairline silhouette
                    float cRim = 1.0 - smoothstep(0.1, 0.34, abs(dot(normalW, viewDirectionW)));
                    color.rgb = mix(color.rgb, vec3(0.122, 0.102, 0.18), cRim * 0.34);
                    #if defined(CROWD_FAN) || defined(CROWD_HEADWEAR)
                    color.rgb *= mix(vec3(1.), vec3(0.34, 0.41, 0.65), vNightShade);
                    #endif
                    // while the cards are up, everyone not holding a letter steps back into the shade
                    color.rgb = mix(color.rgb, color.rgb * vec3(0.56, 0.54, 0.66), crowdParams.w * 0.6);
                    #endif
                    #endif`,
            };
        }
        if (shaderType !== "vertex") return null;
        return {
            CUSTOM_VERTEX_DEFINITIONS: `
                #ifdef CROWD
                attribute vec4 crowdSeat;
                varying float vNightShade;
                #ifdef CROWD_TEX
                varying vec2 vCrowdUV;
                #endif
                #ifdef CROWD_SCARF
                varying vec2 vKnit;
                #endif
                #ifdef CROWD_LAMP
                varying vec4 vLamp;
                #endif
                #ifdef CROWD_FAN
                attribute vec2 crowdBone;
                attribute vec4 crowdColA;
                attribute vec4 crowdColB;
                varying vec3 vCrowdCol;
                varying vec4 vCrowdLocal;
                varying vec3 vCrowdFace;
                #endif
                vec3 crowdRotX(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(p.x, p.y * c - p.z * s, p.y * s + p.z * c); }
                vec3 crowdRotY(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c); }
                vec3 crowdRotZ(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(p.x * c - p.y * s, p.x * s + p.y * c, p.z); }
                #endif`,
            CUSTOM_VERTEX_UPDATE_POSITION: `
                #if defined(CROWD) && defined(INSTANCES)
                {
                    float t = crowdParams.x;
                    float seed = crowdSeat.x;
                    float ph = seed * 6.2831;
                    float pers = fract(seed * 7.31);
                    float ang = atan(world3.z, world3.x);
                    // Sections answer one another on the beat. A rising wave rolls from the
                    // apron to the high seats, a few keen fans anticipating the next crest.
                    float level = crowdParams.y;
                    float row = world3.y;
                    float seatDistance = distance(crowdEye.xyz, world3.xyz);
                    // Away from the television lights in the front block, dim the
                    // terraces and let the moving lights and silk stand out.
                    vNightShade = crowdEye.w * smoothstep(4.5, 21., seatDistance);
                    float wave = crowdParams.z * smoothstep(0.8, 1.0, cos(ang - t * 1.46 + row * 0.018));
                    float section = cos(ang * 6.0 - t * 1.7 + row * 0.23 + pers * 0.45);
                    float chant = smoothstep(0.46, 0.96, section) * smoothstep(0.08, 0.4, level);
                    float ex = clamp(level * (0.45 + 0.59 * pers) + wave + chant * 0.23, 0.0, 1.35);
                    float stand = smoothstep(0.58, 0.87, level * (0.55 + 0.66 * pers) + chant * 0.24);
                    float tempo = t * 6.45 + ang * 3.0 + row * 0.072;
                    float rhythm = mix(tempo + ph * 0.19, t * (5.4 + pers * 2.2) + ph, step(0.72, pers));
                    // clapping somebody in: every pair of hands on the same beat
                    rhythm = mix(rhythm, (crowdClap.x + 0.5) * 3.14159 + (pers - 0.5) * 0.3, step(0.5, crowdClap.y));
                    // One cue per seat, shared by face, clothes, signage, scarves and flags.
                    float cardDelay = 0.28 * (1.0 + cos(ang * 2.0)) + 0.004 * row + 0.05 * pers;
                    float card = smoothstep(0.0, 1.0, crowdParams.w * 1.72 - cardDelay);
                    float rise = clamp(stand + wave, 0.0, 1.0) * (1.0 - card);
                    float jump = max(0.0, sin(rhythm * 2.0) - 0.06);
                    float bob = 0.012 * sin(t * (1.3 + pers) + ph) + 0.023 * ex * sin(rhythm);
                    float lift = (bob + 0.12 * rise * ex * jump) * (1.0 - card) + rise * 0.25;
                    float sway = (0.028 * sin(t * 1.5 + ph) + 0.063 * ex * sin(tempo * 0.5 + pers)) * (1.0 - card);
                    float lean = (ex * 0.095 + 0.075 * sin(t * 0.87 + ph * 2.0) + 0.04 * chant) * (1.0 - card);
                    float scarf = step(2.5, crowdSeat.w) - step(3.5, crowdSeat.w);
                    float lamp = step(3.5, crowdSeat.w) * smoothstep(0.16, 0.44, crowdEye.w);
                    float lampPitch = 2.61 + 0.16 * sin(rhythm * 0.5);
                    float lampRoll = 0.14 + 0.29 * sin(tempo * 0.52 + ph * 0.24);
                    float scarfPitch = mix(1.08, 2.65, smoothstep(0.19, 0.55, ex + 0.17 * pers)) + 0.075 * sin(rhythm);
                    // the head follows the action (with a glance of its own now and then); fans near
                    // the camera look straight down the lens
                    vec3 fwd = normalize(world2.xyz);
                    vec3 rgt = normalize(world0.xyz);
                    float camNear = 1.0 - smoothstep(5.0, 13.0, seatDistance);
                    vec3 toT = mix(crowdLook.xyz, crowdEye.xyz, camNear) - world3.xyz;
                    float yawT = clamp(atan(dot(toT, rgt), dot(toT, fwd)), -1.1, 1.1);
                    float pitchT = clamp(-atan(toT.y - 1.0, length(toT.xz)), -0.5, 0.45);
                    float glance = 0.4 * sin(t * 0.31 + ph * 3.0) * smoothstep(0.55, 0.9, fract(seed * 4.7));
                    float keen = max(crowdLook.w, camNear);
                    float hYaw = mix(glance, yawT * (0.8 + 0.2 * pers) + glance * 0.25 * (1.0 - camNear), keen) * (1.0 - card);
                    float hPitch = mix(0.1, pitchT * 0.7, keen * 0.8) + 0.05 * sin(t * 0.45 + ph) - ex * 0.12 * abs(sin(t * 6.0 + ph));
                    // A few spectators turn to a neighbour, then tip into the lens.
                    float chat = smoothstep(0.58, 0.93, sin(t * 1.8 + ph * 4.)) * step(0.64, fract(seed * 8.71)) * (1. - card);
                    hYaw += chat * (step(0.5, pers) - 0.5) * 0.99;
                    float hRoll = 0.09 * sin(t * 0.7 + ph * 2.0) + 0.13 * chat;
                    vec3 p = position;
                    #ifdef NORMAL
                    vec3 nrm = normalUpdated;
                    #else
                    vec3 nrm = vec3(0.0, 1.0, 0.0);
                    #endif
                    #if defined(CROWD_FAN) || defined(CROWD_HEADWEAR)
                    {
                        #ifdef CROWD_FAN
                        float bone = crowdBone.x;
                        vCrowdLocal = vec4(position, step(8.5, bone) - color.r);
                        #else
                        float bone = 9.0;
                        // Keep upswept fringes tucked beneath a cap or boater.
                        if (crowdSeat.y < -1.5) {
                            p.xz *= 1.0 - smoothstep(0.99, 1.055, p.y) * 0.23;
                            p.y = min(p.y, 1.036);
                        }
                        #endif
                        if (bone > 0.5 && bone < 4.5) {
                            // ---- arms: 1/2 left upper arm and forearm, 3/4 right
                            float side = bone < 2.5 ? 1.0 : -1.0;
                            float fore = (bone > 1.5 && bone < 2.5) || bone > 3.5 ? 1.0 : 0.0;
                            float lefty = step(0.0, side);
                            // resting on the lap
                            float pitch = 0.42 + 0.06 * sin(t * 0.9 + ph + side);
                            float roll = 0.07;
                            float yaw = 0.0;
                            float bend = 1.05;
                            // clapping along when it is warm: hands meet on the beat
                            float clap = smoothstep(0.12, 0.3, crowdParams.y) * (1.0 - smoothstep(0.55, 0.85, ex)) * (1.0 - card) * step(0.45, fract(seed * 13.7));
                            clap = max(clap, crowdClap.y * step(0.12, fract(seed * 13.7)) * (1.0 - card));
                            float raise = smoothstep(0.32, 0.8, ex + 0.08 * sin(rhythm)) * (1.0 - card) * (1.0 - crowdClap.y);
                            float flagger = (step(0.5, crowdSeat.w) - step(2.5, crowdSeat.w)) * lefty * (1.0 - card);
                            clap *= 1.0 - raise;
                            float beat = pow(abs(sin(rhythm)), 4.0);
                            pitch = mix(pitch, 0.95, clap);
                            roll = mix(roll, -0.05, clap);
                            yaw = mix(yaw, 0.27 + 0.34 * beat, clap);
                            bend = mix(bend, 1.5, clap);
                            // a few pump a fist instead of throwing both arms up
                            float pump = step(0.72, fract(seed * 5.3)) * (1.0 - lefty);
                            float pumpA = sin(rhythm * 1.9);
                            float cheerPitch = mix(2.62, 2.25 + 0.5 * pumpA, pump);
                            float cheerRoll = mix(0.38 + 0.2 * sin(t * 8.0 + ph + side), 0.22, pump);
                            float cheerBend = mix(0.3, 1.0 + 0.6 * pumpA, pump);
                            // Single-arm salutes, a little wrist-to-shoulder wave in
                            // the TV block and a high-V from the section leaders.
                            float habit = fract(seed * 23.17);
                            float salute = step(0.63, habit);
                            float greeting = smoothstep(0.26, 0.57, ex + 0.24 * camNear) * salute * (1. - lefty);
                            cheerBend = mix(cheerBend, 0.65 + 0.28 * sin(rhythm), greeting);
                            cheerRoll = mix(cheerRoll, 0.34 + 0.215 * sin(tempo + ph), greeting);
                            cheerPitch = mix(cheerPitch, 2.38, greeting);
                            float up = max(raise * (0.85 + 0.15 * sin(t * 9.0 + ph)), greeting);
                            up = max(up * (1. - salute * lefty * 0.89), flagger);
                            pitch = mix(pitch, mix(cheerPitch, 2.62, flagger), up);
                            roll = mix(roll, mix(cheerRoll, 0.38, flagger), up);
                            yaw = mix(yaw, 0.0, up);
                            bend = mix(bend, mix(cheerBend, 0.3, flagger), up);
                            // Some hold a hand up beside the mouth while chanting.
                            float call = (1. - step(0.22, habit)) * lefty * (1. - flagger) * smoothstep(0.31, 0.66, ex);
                            pitch = mix(pitch, 1.63, call);
                            roll = mix(roll, 0.06, call);
                            yaw = mix(yaw, 0.44, call);
                            bend = mix(bend, 1.41, call);
                            pitch = mix(pitch, scarfPitch, scarf);
                            roll = mix(roll, 0.34, scarf);
                            yaw = mix(yaw, 0.0, scarf);
                            bend = mix(bend, 0.33, scarf);
                            pitch = mix(pitch, lampPitch, lamp * lefty);
                            roll = mix(roll, lampRoll, lamp * lefty);
                            yaw = mix(yaw, 0.0, lamp * lefty);
                            bend = mix(bend, 0.34, lamp * lefty);
                            // the card goes up in both hands
                            pitch = mix(pitch, 2.55, card);
                            roll = mix(roll, 0.12, card);
                            yaw = mix(yaw, 0.08, card);
                            bend = mix(bend, 0.45, card);
                            vec3 S = vec3(side * 0.19, 0.655, 0.0);
                            vec3 v = p - S;
                            if (fore > 0.5) {
                                vec3 e = vec3(side * 0.012, -0.2, 0.0);
                                v = e + crowdRotX(v - e, -bend);
                                nrm = crowdRotX(nrm, -bend);
                            }
                            v = crowdRotZ(v, side * roll);
                            nrm = crowdRotZ(nrm, side * roll);
                            v = crowdRotX(v, -pitch);
                            nrm = crowdRotX(nrm, -pitch);
                            v = crowdRotY(v, -side * yaw);
                            nrm = crowdRotY(nrm, -side * yaw);
                            p = S + v;
                        } else if (bone > 4.5 && bone < 8.5) {
                            // ---- legs: 5/6 left thigh and shin, 7/8 right; standing straightens them
                            float side = bone < 6.5 ? 1.0 : -1.0;
                            float shin = (bone > 5.5 && bone < 6.5) || bone > 7.5 ? 1.0 : 0.0;
                            float a = rise * 1.5;
                            vec3 H = vec3(side * 0.085, 0.25, 0.03);
                            #ifdef CROWD_FAN
                            // the shins reach the floor whatever the seat height (crowdColA.a)
                            p.y -= shin * crowdColA.a * clamp((0.25 - p.y) / 0.215, 0.0, 1.0);
                            #endif
                            vec3 v = p - H;
                            if (shin > 0.5) {
                                vec3 k = vec3(0.0, 0.0, 0.25);
                                v = k + crowdRotX(v - k, -a);
                                nrm = crowdRotX(nrm, -a);
                            }
                            v = crowdRotX(v, a);
                            nrm = crowdRotX(nrm, a);
                            p = H + v;
                        } else if (bone > 8.5) {
                            // ---- head
                            vec3 N = vec3(0.0, 0.79, 0.0);
                            vec3 v = p - N;
                            // The same proportions carry through to caps, hair and glasses.
                            v.x *= 0.947 + 0.139 * fract(seed * 19.7);
                            v.y *= 0.973 + 0.105 * fract(seed * 4.3);
                            v = crowdRotZ(v, hRoll);
                            nrm = crowdRotZ(nrm, hRoll);
                            v = crowdRotX(v, hPitch);
                            nrm = crowdRotX(nrm, hPitch);
                            v = crowdRotY(v, hYaw);
                            nrm = crowdRotY(nrm, hYaw);
                            p = N + v;
                        }
                        // the upper body leans from the hips (the legs stay put)
                        if (bone < 4.5 || bone > 8.5) {
                            vec3 Hp = vec3(0.0, 0.26, 0.0);
                            p = Hp + crowdRotX(crowdRotZ(p - Hp, sway), lean);
                            nrm = crowdRotX(crowdRotZ(nrm, sway), lean);
                        }
                        #ifdef CROWD_FAN
                        {
                            // part masks in the vertex colour: shirt, skin, trousers (none = shoes)
                            vec3 mk = color.rgb;
                            float pi = crowdColB.a;
                            vec3 pants = pi < 0.5 ? vec3(0.24, 0.33, 0.55) : pi < 1.5 ? vec3(0.76, 0.68, 0.5) : pi < 2.5 ? vec3(0.17, 0.16, 0.22) : vec3(0.9, 0.87, 0.8);
                            float shoe = 1.0 - clamp(mk.r + mk.g + mk.b, 0.0, 1.0);
                            vCrowdCol = crowdColA.rgb * mk.r + crowdColB.rgb * mk.g + pants * mk.b + mix(vec3(0.95, 0.93, 0.9), vec3(0.2, 0.18, 0.24), step(0.5, fract(seed * 9.1))) * shoe;
                            // shouting when it boils over; blinking now and then
                            float shout = smoothstep(0.16, 0.61, ex + 0.16 * pers + camNear * 0.14) * (0.63 + 0.37 * sin(t * (2.3 + pers * 2.1) + ph * 5.0));
                            float blink = smoothstep(0.456, 0.478, abs(fract(t * 0.29 + seed * 13.0) - 0.5));
                            blink = max(blink, smoothstep(0.72, 0.88, shout) * step(0.62, pers));
                            float style = fract(seed * 17.3);
                            if (length(world0.xyz) < 0.86 && style < 0.42) style += 0.52;
                            vCrowdFace = vec3(shout, blink, style);
                        }
                        #endif
                    }
                    #endif
                    #ifdef CROWD_CARD
                    {
                        // Cards are the same size at every seat, regardless of the holder's
                        // height. They emerge from laps and settle in straight, readable rows.
                        vec3 pivot = vec3(0.0, 1.02, 0.21);
                        float a = (1.0 - card) * 1.4 + 0.04 * sin(ph + t);
                        p = pivot + crowdRotX(p - pivot, a) * smoothstep(0.0, 0.28, card);
                        p.y -= (1.0 - card) * 0.56;
                        nrm = crowdRotX(nrm, a);
                        vCrowdUV = crowdSeat.yz;
                    }
                    #endif
                    #ifdef CROWD_LAMP
                    {
                        // Each light follows the wrist. Two bright ribbons travel around
                        // the venue and the outliers twinkle independently in between.
                        vec3 arm = vec3(0.012, -0.2, 0.0) + crowdRotX(vec3(0., -0.205, 0.004), -0.34);
                        vec3 hand = vec3(0.19, 0.655, 0.0) + crowdRotX(crowdRotZ(arm, lampRoll), -lampPitch);
                        float ribbon = smoothstep(0.4, 1.0, cos(2.0 * ang - t * 1.8 + row * 0.22 + ph * 0.06));
                        float pulse = sin(t * (2.1 + pers * 1.5) + ph * 6.0);
                        float power = 0.52 + 0.74 * ribbon + 0.31 * pulse + ex * 0.15;
                        vLamp = vec4(p.xy, seed, power * smoothstep(0.37, 1.0, crowdEye.w) * (1.0 - card));
                        float size = 1.0 + 0.89 * smoothstep(12.0, 75.0, seatDistance);
                        p.x *= 1.0 + 1.02 * smoothstep(14.0, 85.0, seatDistance);
                        p = hand + crowdRotZ(p, -1.36 * lampRoll) * size * (1.0 - card);
                        vec3 hip = vec3(0.0, 0.26, 0.0);
                        p = hip + crowdRotX(crowdRotZ(p - hip, sway), lean);
                    }
                    #endif
                    #ifdef CROWD_SCARF
                    {
                        // The two hand positions follow the same shoulder and elbow arcs as
                        // the fan. The centre sags and the knitted ends swing independently.
                        vec3 arm = vec3(0.012, -0.2, 0.0) + crowdRotX(vec3(0., -0.205, 0.004), -0.33);
                        vec3 hand = vec3(0.19, 0.655, 0.0) + crowdRotX(crowdRotZ(arm, 0.34), -scarfPitch);
                        vKnit = p.xy;
                        float u = p.x / 0.34;
                        p.x = hand.x * u;
                        p.y -= 0.038 * max(0., 1.0 - u * u);
                        p.z += 0.045 + 0.018 * sin(6.0 * u - 4.0 * t + ph);
                        p *= 1.0 - card;
                        p.yz += hand.yz;
                        vec3 hip = vec3(0.0, 0.26, 0.0);
                        p = hip + crowdRotX(crowdRotZ(p - hip, sway), lean);
                    }
                    #endif
                    #ifdef CROWD_FLOAT
                    {
                        // a balloon on a string: the higher up it, the more the breeze has it
                        float k = clamp((p.y - 0.6) / 1.5, 0., 1.);
                        k *= k;
                        p.x += k * (0.17 * sin(t * 0.9 + ph) + 0.09 * sin(t * 1.9 + ph * 1.7));
                        p.z += k * 0.12 * cos(t * 1.15 + ph);
                        p.y += k * (0.05 * sin(t * 1.4 + ph) - 0.12 * pers);
                        p = (p + vec3(0.21, 0.0, 0.16)) * (1.0 - card);
                    }
                    #endif
                    #ifdef CROWD_FLAG
                    {
                        // geometry: stick up from the hand at the origin, cloth from x = 0.02
                        float big = step(1.5, crowdSeat.w);
                        float W = 0.72;
                        float H = 0.46;
                        float top = 0.95;
                        #ifdef CROWD_HAND
                        float isCloth = 0.;
                        #else
                        float isCloth = step(0.015, p.x);
                        #endif
                        float fu = clamp((p.x - 0.02) / W, 0.0, 1.0);
                        float fv = clamp((p.y - (top - H)) / H, 0.0, 1.0);
                        #ifndef CROWD_HAND
                        vCrowdUV = isCloth > 0.5 ? crowdSeat.yz + vec2(fu, fv - 1.0) * vec2(${(1 / FLAG_COLS).toFixed(5)}, ${(1 / FLAG_ROWS).toFixed(5)}) : vec2(-1.0);
                        #endif
                        // cloth ripples, the whole flag sweeps (big flags in great arcs overhead)
                        p.z += isCloth * sin(t * 7.5 - fu * 5.0 + ph) * 0.09 * fu;
                        p.y += isCloth * sin(t * 6.0 - fu * 4.0 + ph) * 0.03 * fu;
                        float sweep = mix(0.22 + 0.4 * ex, 0.85, big) * sin(t * mix(2.2 + pers, 1.7, big) + ph);
                        p = crowdRotZ(p, sweep - 0.12);
                        float hide = 1.0 - card;
                        p *= hide;
                        // the flag rides in the fan's raised hand: lean with the body about the hips
                        float bigS = mix(1.0, 1.8, big);
                        vec3 hand = vec3(0.347, 1.001, 0.125);
                        vec3 hip = vec3(0.0, 0.26, 0.0);
                        p = hip + crowdRotX(crowdRotZ(hand + p * bigS - hip, sway), lean);
                        nrm = crowdRotZ(nrm, sweep - 0.12);
                    }
                    #endif
                    positionUpdated = p;
                    positionUpdated.y += lift;
                    // Step clear of the seat pan as the knees straighten.
                    positionUpdated.z += rise * 0.24;
                    #ifdef NORMAL
                    normalUpdated = nrm;
                    #endif
                }
                #endif`,
        };
    }
}

export interface Seat {
    x: number;
    y: number;
    z: number;
    /** yaw facing the field */
    yaw: number;
    /** stripe band of the seat row (0..4) - fans dress in their section's colour */
    band: number;
    /** seat row (0 = front) */
    row?: number;
    /** position along the row, 0..1 round the bowl */
    s?: number;
    /** curb parameter of the seat */
    u?: number;
}

/** Per band: the section colour plus tints - the stands read as one big printed stripe. */
const BAND_SHIRTS = PALETTE.stripe.map((c) => {
    const base = Color3.FromHexString(c);
    const paper = Color3.FromHexString(PALETTE.paper);
    const ink = Color3.FromHexString(PALETTE.ink);
    return [base, base, base, Color3.Lerp(base, paper, 0.35), Color3.Lerp(base, ink, 0.2), paper];
});
const BAND_CARDS = PALETTE.stripe.map((c) => Color3.FromHexString(c));
const SKINS = ["#ffe0c8", "#f7cfae", "#eab38f", "#d69a72", "#b97a55", "#97603f", "#744530"];
const HAIRS = ["#2b1d16", "#4a2c1c", "#3a2418", "#7a4a26", "#b5703a", "#e0b25c", "#1d1d2a", "#c43a2a", "#5a3a2a"];
const GREYS = ["#8a8a96", "#b9b6bd", "#d9d6d2"];
const HATS = [PALETTE.paper, PALETTE.paper, "#f5c54a", "#e4472f", "#2f58b8", "#2a9d8f", "#f2913a"];

function crowdMaterial(scene: Scene, name: string, kind: Kind, tex: DynamicTexture | null, state: CrowdState): StandardMaterial {
    const m = new StandardMaterial(name, scene);
    m.diffuseColor = new Color3(1, 1, 1);
    m.specularColor = new Color3(0, 0, 0);
    if (kind === "flag" || kind === "card" || kind === "scarf" || kind === "float" || kind === "hand") m.backFaceCulling = false;
    new CrowdPlugin(m, kind, tex, state);
    if (kind === "lamp") {
        m.disableLighting = true;
        m.backFaceCulling = false;
        m.disableDepthWrite = true;
        m.alpha = 0.999;
        m.alphaMode = Constants.ALPHA_ADD;
        return m;
    }
    const toon = new ToonPlugin(m);
    toon.rimStrength = 0.05;
    toon.character = kind === "fan" || kind === "headwear";
    toon.halftone = kind === "card" ? 0.12 : 0.28;
    toon.softness = 0.1;
    return m;
}

// ------------------------------------------------------------------ card stunt designs

/** A 5x7 pixel font: card stunts are printed one seat per pixel. */
const GLYPHS: Record<string, string> = {
    A: "01110100011000111111100011000110001",
    B: "11110100011000111110100011000111110",
    C: "01110100011000010000100001000101110",
    D: "11110100011000110001100011000111110",
    E: "11111100001000011110100001000011111",
    F: "11111100001000011110100001000010000",
    G: "01110100011000010111100011000101111",
    H: "10001100011000111111100011000110001",
    I: "01110001000010000100001000010001110",
    J: "00111000100001000010000101001001100",
    K: "10001100101010011000101001001010001",
    L: "10000100001000010000100001000011111",
    M: "10001110111010110101100011000110001",
    N: "10001100011100110101100111000110001",
    O: "01110100011000110001100011000101110",
    P: "11110100011000111110100001000010000",
    Q: "01110100011000110001101011001001101",
    R: "11110100011000111110101001001010001",
    S: "01111100001000001110000010000111110",
    T: "11111001000010000100001000010000100",
    U: "10001100011000110001100011000101110",
    V: "10001100011000110001100010101000100",
    W: "10001100011000110101101011010101010",
    X: "10001100010101000100010101000110001",
    Y: "10001100010101000100001000010000100",
    Z: "11111000010001000100010001000011111",
    "0": "01110100011001110101110011000101110",
    "1": "00100011000010000100001000010001110",
    "2": "01110100010000100010001000100011111",
    "3": "11111000100010000010000011000101110",
    "4": "00010001100101010010111110001000010",
    "5": "11111100001111000001000011000101110",
    "6": "00110010001000011110100011000101110",
    "7": "11111000010001000100010000100001000",
    "8": "01110100011000101110100011000101110",
    "9": "01110100011000101111000010001001100",
    "!": "00100001000010000100001000000000100",
    "*": "00100001001111101110010101000100000",
    "<": "01010111111111111111011100010000000",
    " ": "00000000000000000000000000000000000",
};

/** Seats that print a letter (or a flag) in the current design: 1 = letter, 0 = background. */
let letterMask: Uint8Array | null = null;
function markLetter(x: number, y: number, w: number, h: number): void {
    if (!letterMask) return;
    for (let yy = Math.max(0, y); yy < Math.min(CARD_H, y + h); yy++) for (let xx = Math.max(0, x); xx < Math.min(CARD_W, x + w); xx++) letterMask[yy * CARD_W + xx] = 1;
}

function pixelText(ctx: CanvasRenderingContext2D, text: string, cx: number, top: number, sx: number, color: string, sy = sx): number {
    const chars = text.toUpperCase().split("");
    const w = chars.length * 6 * sx - sx;
    let x = Math.round(cx - w / 2);
    ctx.fillStyle = color;
    for (const ch of chars) {
        const g = GLYPHS[ch] ?? GLYPHS[" "];
        // bold: strokes one seat wider than the grid, so letters survive empty seats and aisles
        const bw = sx >= 2 ? sx + 1 : sx;
        for (let i = 0; i < 35; i++)
            if (g[i] === "1") {
                ctx.fillRect(x + (i % 5) * sx, top + Math.floor(i / 5) * sy, bw, sy);
                markLetter(x + (i % 5) * sx, top + Math.floor(i / 5) * sy, bw, sy);
            }
        x += 6 * sx;
    }
    return w;
}

const S = PALETTE.stripe;
/** Mosaic rows: the upper tier prints rows 0-12, the lower tier rows 13-28 (no gap in between). */
const UPPER = { top: 0, rows: 13 };
const LOWER = { top: 13, rows: 16 };
const FLAG_CHASE_HZ = 2.25;

export type CardDesign = { kind: "showtime" } | { kind: "sunburst" } | { kind: "record" } | { kind: "rainbow" } | { kind: "nation"; nation: Nation } | { kind: "word"; text: string; sub?: string };

type RGB = [number, number, number];
const rgb = (h: string): RGB => {
    const c = Color3.FromHexString(h);
    return [c.r * 255, c.g * 255, c.b * 255];
};
const SRGB = S.map(rgb);
const INK = rgb(PALETTE.ink);
const PAPER = rgb(PALETTE.paper);

/** Fills a region pixel by pixel (fast: one ImageData write). */
function fillPixels(ctx: CanvasRenderingContext2D, x0: number, y0: number, w: number, h: number, f: (x: number, y: number) => RGB): void {
    const img = ctx.createImageData(w, h);
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const c = f(x, y);
            const i = (y * w + x) * 4;
            img.data[i] = c[0];
            img.data[i + 1] = c[1];
            img.data[i + 2] = c[2];
            img.data[i + 3] = 255;
        }
    }
    ctx.putImageData(img, x0, y0);
}

/** A word on the lower tier: glyphs up to 3 seats wide and 2 rows tall (the stand is seen foreshortened). */
function lowerWord(ctx: CanvasRenderingContext2D, text: string, color: string, x0: number, w: number): void {
    const sx = text.length * 18 - 3 <= w - 6 ? 3 : text.length * 12 - 2 <= w - 4 ? 2 : 1;
    pixelText(ctx, text, x0 + w / 2, LOWER.top + 1, sx, color, 2);
}

/** Upper tier band: marching chevrons in the five stripe colours. */
function chevrons(ctx: CanvasRenderingContext2D, t: number, speed: number, x0: number, w: number): void {
    const shift = Math.floor(t * speed);
    fillPixels(ctx, x0, UPPER.top, w, UPPER.rows, (x, y) => {
        const k = Math.floor((x + Math.abs(y - (UPPER.rows - 1) / 2) * 1.6 + shift) / 7);
        return SRGB[((k % 5) + 5) % 5];
    });
}

/** Draws one panel of a design at time t (seconds since it went up). Returns whether it animates. */
function drawPanel(ctx: CanvasRenderingContext2D, d: CardDesign, t: number, x0: number, W: number, straight: boolean): boolean {
    const H = CARD_H;
    switch (d.kind) {
        case "showtime": {
            chevrons(ctx, t, 14, x0, W);
            ctx.fillStyle = PALETTE.ink;
            ctx.fillRect(x0, LOWER.top, W, LOWER.rows);
            // Two characters between adjacent stair aisles. A gold highlight travels
            // through the word from left to right as the five bars fan out at either end.
            const text = "SHOWTIME";
            const pitch = straight ? 13 : 18;
            const lead = Math.floor(t * 7) % 15;
            for (let i = 0; i < text.length; i++) {
                const cx = x0 + W * 0.5 + (i - 3.5) * pitch - 0.5;
                pixelText(ctx, text[i], cx, LOWER.top + 1, straight ? 2 : 3, Math.abs(i - lead) < 2 ? S[2] : PALETTE.paper, 2);
            }
            for (let i = 0; i < S.length; i++) {
                const w = Math.floor(W * 0.112) - Math.abs(i - 2) * 3;
                ctx.fillStyle = S[i];
                for (const x of [x0 + 2, x0 + W - w - 2]) ctx.fillRect(x, LOWER.top + 1 + i * 3, w, 2);
            }
            return true;
        }
        case "record": {
            ctx.fillStyle = S[2];
            ctx.fillRect(x0, 0, W, UPPER.rows);
            const on = Math.floor(t * 4) % 2 === 0;
            const n = Math.floor(W / 16);
            for (let i = 0; i < n; i++) pixelText(ctx, "*", x0 + 8 + i * 16, 3, 1, (i % 2 === 0) === on ? S[0] : PALETTE.ink);
            ctx.fillStyle = S[0];
            ctx.fillRect(x0, LOWER.top, W, LOWER.rows);
            lowerWord(ctx, "RECORD!", PALETTE.paper, x0, W);
            return true;
        }
        case "sunburst": {
            markLetter(x0, 0, W, H);
            // rays spin round a paper sun rising behind the front rows
            const cx = W / 2;
            const cy = H - 2;
            const a0 = t * (straight ? 0.35 : -0.35);
            const cols = [SRGB[2], SRGB[1]];
            fillPixels(ctx, x0, 0, W, H, (x, y) => {
                const dx = (x + 0.5 - cx) / 2.4;
                const dy = y + 0.5 - cy;
                const r = Math.hypot(dx, dy);
                if (y >= H - 3) return SRGB[3];
                if (r < 9) return PAPER;
                if (r < 10.2) return INK;
                const a = Math.atan2(dy, dx) + a0;
                return cols[((Math.floor(a / (Math.PI / 10)) % 2) + 2) % 2];
            });
            return true;
        }
        case "rainbow": {
            markLetter(x0, 0, W, H);
            const shift = t * 18;
            fillPixels(ctx, x0, 0, W, H, (x, y) => SRGB[Math.floor((x0 + x + y * 1.4 + shift) / 9) % 5]);
            return true;
        }
        case "nation": {
            // A rank of flags keeps roundels, stars and crosses recognisable.
            // A single flag stretched across the bowl would be almost 12:1.
            ctx.fillStyle = PALETTE.ink;
            ctx.fillRect(x0, 0, W, H);
            const count = straight ? 5 : 7;
            for (let i = 0; i < count; i++) {
                const start = Math.round(W * i / count);
                const width = Math.round(W * (i + 1) / count) - start - 3;
                drawFlag(ctx, d.nation, x0 + start + 2, UPPER.top, width, UPPER.rows);
                markLetter(x0 + start + 2, UPPER.top, width, UPPER.rows);
            }
            // Light chases travel inward along both wings of the winner's code.
            // The type stays still while the bands move in counterpoint.
            const phase = Math.floor(t * FLAG_CHASE_HZ) % 3;
            const colors = [d.nation.kit.accent, PALETTE.gold, PALETTE.paper];
            for (const side of [-1, 1]) {
                const origin = side < 0 ? x0 : x0 + W - 1;
                const span = Math.floor(W / 2) - 41;
                for (let y = 0; y < LOWER.rows; y++) {
                    const shift = Math.round(Math.abs(y - 7.5) * 1.4);
                    for (let k = 0; k < span; k += 12) {
                        const x = origin + side * (k + 11 - shift);
                        ctx.fillStyle = colors[(k / 12 - phase + 3) % 3];
                        ctx.fillRect(side < 0 ? x : x - 4, LOWER.top + y, 5, 1);
                    }
                }
            }
            lowerWord(ctx, d.nation.code, PALETTE.paper, x0, W);
            return true;
        }
        case "word": {
            if (d.sub) {
                ctx.fillStyle = PALETTE.paper;
                ctx.fillRect(x0, UPPER.top, W, UPPER.rows);
                const sx = d.sub.length * 18 - 3 <= W - 6 ? 3 : d.sub.length * 12 - 2 <= W - 4 ? 2 : 1;
                pixelText(ctx, d.sub, x0 + W / 2, UPPER.top + 3, sx, PALETTE.ink, 1);
            } else chevrons(ctx, t, 0, x0, W);
            ctx.fillStyle = PALETTE.ink;
            ctx.fillRect(x0, LOWER.top, W, LOWER.rows);
            lowerWord(ctx, d.text, S[2], x0, W);
            return false;
        }
    }
}

/** Draws the whole panorama. Returns whether the design animates. */
function drawDesign(ctx: CanvasRenderingContext2D, d: CardDesign, t: number): boolean {
    ctx.clearRect(0, 0, CARD_W, CARD_H);
    letterMask = new Uint8Array(CARD_W * CARD_H);
    let animated = false;
    for (const p of PANELS) animated = drawPanel(ctx, d, t, p.x0, p.w, p.straight) || animated;
    // pack the letter mask into alpha (the card shader dims the background cards a touch)
    const img = ctx.getImageData(0, 0, CARD_W, CARD_H);
    for (let i = 0; i < CARD_W * CARD_H; i++) img.data[i * 4 + 3] = letterMask[i] ? 255 : 160;
    ctx.putImageData(img, 0, 0);
    letterMask = null;
    return animated;
}

// ------------------------------------------------------------------ the fans themselves

type V3 = [number, number, number];
/** Part masks carried in the vertex colour: shirt, skin, trousers; black is shoes. */
const M_SHIRT: V3 = [1, 0, 0];
const M_SKIN: V3 = [0, 1, 0];
const M_PANTS: V3 = [0, 0, 1];
const M_SHOE: V3 = [0, 0, 0];

/** A fan mesh under construction: geometry plus the bone of every vertex. */
class FanBuilder {
    public readonly g = new GeoBuilder();
    public readonly bones: number[] = [];
    private _mark(from: number, bone: number): void {
        for (let i = from; i < this.g.vertexCount; i++) this.bones[i] = bone;
    }
    /** A surface of revolution about a vertical axis through (x, z): rings of [y, rx, rz]. */
    public lathe(x: number, z: number, rings: [number, number, number][], seg: number, mask: V3, bone: number, capTop = false, capBottom = false): void {
        const g = this.g;
        const from = g.vertexCount;
        const fromI = g.indices.length;
        for (const [y, rx, rz] of rings) {
            for (let j = 0; j < seg; j++) {
                const a = (j / seg) * Math.PI * 2;
                g.vertex(x + Math.sin(a) * rx, y, z + Math.cos(a) * rz, mask);
            }
        }
        for (let i = 0; i < rings.length - 1; i++) {
            for (let j = 0; j < seg; j++) {
                const a = from + i * seg;
                const k = (j + 1) % seg;
                g.quad(a + j, a + k, a + seg + k, a + seg + j);
            }
        }
        const cy = (rings[0][0] + rings[rings.length - 1][0]) / 2;
        g.orient((px, py, pz) => [px - x, (py - cy) * 0.2, pz - z], fromI);
        const cap = (ring: number, up: boolean) => {
            const c = g.vertex(x, rings[ring][0], z, mask);
            const f = g.indices.length;
            for (let j = 0; j < seg; j++) g.tri(c, from + ring * seg + j, from + ring * seg + (j + 1) % seg);
            g.orient(() => [0, up ? 1 : -1, 0], f);
        };
        if (capTop) cap(rings.length - 1, true);
        if (capBottom) cap(0, false);
        this._mark(from, bone);
    }
    /** A tapered tube from a to b (rounded off at the ends by caps). */
    public tube(a: V3, b: V3, ra: number, rb: number, seg: number, mask: V3, bone: number, capA = true, capB = true): void {
        const g = this.g;
        const from = g.vertexCount;
        const fromI = g.indices.length;
        const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
        const len = Math.hypot(d[0], d[1], d[2]);
        const t = [d[0] / len, d[1] / len, d[2] / len];
        // any perpendicular frame
        const ref = Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
        const u = [t[1] * ref[2] - t[2] * ref[1], t[2] * ref[0] - t[0] * ref[2], t[0] * ref[1] - t[1] * ref[0]];
        const ul = Math.hypot(u[0], u[1], u[2]);
        u[0] /= ul;
        u[1] /= ul;
        u[2] /= ul;
        const w = [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]];
        const ring = (c: V3, r: number) => {
            for (let j = 0; j <= seg; j++) {
                const ang = (j / seg) * Math.PI * 2;
                const ca = Math.cos(ang) * r;
                const sa = Math.sin(ang) * r;
                g.vertex(c[0] + u[0] * ca + w[0] * sa, c[1] + u[1] * ca + w[1] * sa, c[2] + u[2] * ca + w[2] * sa, mask);
            }
        };
        ring(a, ra);
        ring(b, rb);
        for (let j = 0; j < seg; j++) g.quad(from + j, from + j + 1, from + seg + 2 + j, from + seg + 1 + j);
        const mid: V3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
        g.orient((px, py, pz) => {
            const rx = px - mid[0];
            const ry = py - mid[1];
            const rz = pz - mid[2];
            const k = rx * t[0] + ry * t[1] + rz * t[2];
            return [rx - t[0] * k, ry - t[1] * k, rz - t[2] * k];
        }, fromI);
        const cap = (c: V3, r: number, ringStart: number, sign: number) => {
            const tip = g.vertex(c[0] + t[0] * r * 0.6 * sign, c[1] + t[1] * r * 0.6 * sign, c[2] + t[2] * r * 0.6 * sign, mask);
            const f = g.indices.length;
            for (let j = 0; j < seg; j++) g.tri(tip, ringStart + j, ringStart + j + 1);
            g.orient(() => [t[0] * sign, t[1] * sign, t[2] * sign], f);
        };
        if (capA) cap(a, ra, from, -1);
        if (capB) cap(b, rb, from + seg + 1, 1);
        this._mark(from, bone);
    }
    public ellipsoid(c: V3, r: V3, seg: number, rings: number, mask: V3, bone: number): void {
        const from = this.g.vertexCount;
        this.g.ellipsoid(c[0], c[1], c[2], r[0], r[1], r[2], new Color3(mask[0], mask[1], mask[2]), seg, rings);
        this._mark(from, bone);
    }
}

/**
 * One seated fan facing +Z (seat at the origin), in the athletes' proportions: a big round head
 * on a short body. Bones (for the shader): 0 body, 1-2 left upper arm / forearm, 3-4 right,
 * 5-6 left thigh / shin, 7-8 right, 9 head.
 */
function buildFan(level: Level): FanBuilder {
    const f = new FanBuilder();
    if (level === DISTANT) {
        // Fifty pixels tall at most and always seen from in front: the shape of a person, and arms
        // that still go up. Each side of the lap and the shins hangs on its own leg.
        f.lathe(0, 0, [[0.2, 0.165, 0.12], [0.62, 0.195, 0.135], [0.79, 0.05, 0.05]], 4, M_SHIRT, 0);
        f.lathe(0, 0, [[0.765, 0.085, 0.075], [0.905, 0.187, 0.174], [1.06, 0.115, 0.11]], 6, M_SKIN, 9);
        const g = f.g;
        const row = (y: number, z: number, joint: number) => [-1, 1].map((sx) => {
            f.bones[g.vertexCount] = (sx > 0 ? 5 : 7) + joint;
            return g.vertex(sx * 0.15, y, z, M_PANTS);
        });
        const strip = (a: number[], b: number[], hint: V3) => {
            const from = g.indices.length;
            g.quad(a[0], a[1], b[1], b[0]);
            g.orient(() => hint, from);
        };
        strip(row(0.32, 0.02, 0), row(0.32, 0.35, 0), [0, 1, 0]);
        strip(row(0.32, 0.35, 1), row(0.0, 0.36, 1), [0, 0, 1]);
        for (const sx of [1, -1]) {
            const arm = sx > 0 ? 1 : 3;
            const x = 0.19 * sx;
            f.tube([x, 0.7, 0], [x, 0.451, 0], 0.075, 0.05, 3, M_SHIRT, arm, false, false);
            f.tube([x, 0.46, 0], [x, 0.215, 0], 0.048, 0.052, 3, M_SKIN, arm + 1, false, false);
        }
        return f;
    }
    if (level === PLAIN) {
        // At broadcast distances heads are only a few pixels wide. Keep all nine joints,
        // but let the boots, mitten hands and neck share rings with the adjoining limbs.
        f.lathe(0, 0, [[0.22, 0.16, 0.115], [0.66, 0.18, 0.129], [0.78, 0.052, 0.05]], 5, M_SHIRT, 0);
        f.lathe(0, 0, [[0.765, 0.088, 0.075], [0.878, 0.181, 0.17], [1.012, 0.161, 0.154], [1.089, 0.047, 0.046]], 7, M_SKIN, 9, true);
        for (const sx of [1, -1]) {
            const arm = sx > 0 ? 1 : 3;
            const thigh = sx > 0 ? 5 : 7;
            const x = 0.19 * sx;
            const h = 0.085 * sx;
            f.tube([x, 0.675, 0], [x, 0.451, 0], 0.073, 0.046, 3, M_SHIRT, arm);
            f.tube([x, 0.46, 0], [x, 0.245, 0], 0.046, 0.049, 3, M_SKIN, arm + 1);
            f.tube([h, 0.25, 0], [h, 0.25, 0.28], 0.081, 0.074, 3, M_PANTS, thigh, false, true);
            f.tube([h, 0.26, 0.28], [h, 0.012, 0.3], 0.058, 0.065, 3, M_PANTS, thigh + 1, false, true);
        }
        return f;
    }
    const seg = 13;
    const lim = 8;
    // torso: hips in the seat, a waist, the chest and round shoulders, up into the neck
    f.lathe(
        0,
        0.0,
        [
            [0.281, 0.15, 0.123],
            [0.316, 0.165, 0.135],
            [0.34, 0.166, 0.135],
            [0.455, 0.155, 0.121],
            [0.577, 0.17, 0.137],
            [0.644, 0.193, 0.133],
            [0.681, 0.18, 0.119],
            [0.707, 0.146, 0.094],
            [0.722, 0.085, 0.077],
        ],
        seg,
        M_SHIRT,
        0,
        true,
        true
    );
    f.lathe(0, 0, [[0.175, 0.112, 0.09], [0.229, 0.155, 0.116], [0.291, 0.153, 0.124]], 10, M_PANTS, 0, false, true);
    f.tube([0, 0.69, 0.0], [0, 0.835, 0.0], 0.06, 0.056, 6, M_SKIN, 0, false, false);
    // Soft cheeks, a little chin and a button nose. A flatter front keeps the face paint legible.
    f.lathe(0, 0, [
        [0.765, 0.047, 0.052], [0.776, 0.092, 0.096], [0.804, 0.137, 0.131],
        [0.842, 0.163, 0.152], [0.877, 0.175, 0.161], [0.922, 0.176, 0.164],
        [0.972, 0.167, 0.155], [1.018, 0.149, 0.138], [1.054, 0.116, 0.105],
        [1.081, 0.068, 0.068], [1.092, 0.022, 0.023],
    ], 18, M_SKIN, 9, true, true);
    f.ellipsoid([0, 0.899, 0.161], [0.016, 0.012, 0.011], 7, 4, M_SKIN, 9);
    for (const sx of [1, -1]) f.ellipsoid([sx * 0.172, 0.907, 0.005], [0.028, 0.039, 0.02], 7, 4, M_SKIN, 9);
    for (const sx of [1, -1]) {
        const up = sx > 0 ? 1 : 3;
        const S: V3 = [sx * 0.19, 0.655, 0.0];
        const at = (dx: number, dy: number, dz = 0): V3 => [S[0] + sx * dx, S[1] + dy, S[2] + dz];
        // A rolled sleeve pivots around the shoulder. Overlapping flared wrists,
        // palms, three curled fingers and thumbs keep fists legible in silhouette.
        f.ellipsoid(at(-0.014, 0.0), [0.076, 0.063, 0.083], lim, 4, M_SHIRT, up);
        f.tube(at(-0.012, -0.006), at(0.004, -0.101), 0.074, 0.064, lim, M_SHIRT, up, false, true);
        f.tube(at(0.004, -0.093), at(0.012, -0.2), 0.051, 0.04, lim, M_SKIN, up, false, true);
        f.lathe(S[0] + sx * 0.012, 0, [
            [0.273, 0.032, 0.032], [0.304, 0.032, 0.032], [0.406, 0.046, 0.046], [0.457, 0.04, 0.04], [0.478, 0.024, 0.024],
        ], lim, M_SKIN, up + 1, true);
        f.ellipsoid(at(0.012, -0.407, 0.004), [0.052, 0.059, 0.04], 8, 5, M_SKIN, up + 1);
        for (let j = -1; j <= 1; j++) {
            f.ellipsoid(at(0.012 + j * 0.029, -0.439 + Math.abs(j) * 0.005, 0.02), [0.023, 0.036, 0.033], 6, 3, M_SKIN, up + 1);
        }
        f.ellipsoid(at(-0.031, -0.401, 0.031), [0.027, 0.038, 0.023], 6, 4, M_SKIN, up + 1);
        // legs: thighs along the seat, shins down to the floor, shoes
        const thigh = sx > 0 ? 5 : 7;
        const H: V3 = [sx * 0.085, 0.25, 0.03];
        f.tube([H[0], H[1], H[2] - 0.02], [H[0], H[1] + 0.005, H[2] + 0.25], 0.07, 0.056, lim, M_PANTS, thigh, true, true);
        f.tube([H[0], H[1], H[2] + 0.25], [H[0], H[1] - 0.215, H[2] + 0.25], 0.052, 0.042, lim, M_PANTS, thigh + 1, false, false);
        f.ellipsoid([H[0], H[1] - 0.232, H[2] + 0.285], [0.05, 0.034, 0.082], 6, 3, M_SHOE, thigh + 1);
    }
    return f;
}

/** Hair styles (all ride the head bone): crop, bob, bun, curls. */
function buildHair(style: number, seg: number): GeoBuilder {
    const g = new GeoBuilder();
    const cy = 0.93;
    const fine = seg > 8;
    const white = new Color3(1, 1, 1);
    const shell = (r: (th: number, ph: number) => number, thMax: (ph: number) => number, rings: number, zOff = -0.01) => {
        const from = g.vertexCount;
        const fromI = g.indices.length;
        for (let i = 0; i <= rings; i++) {
            for (let j = 0; j <= seg; j++) {
                const ph = (j / seg) * Math.PI * 2;
                const th = (i / rings) * thMax(ph);
                const rr = r(th, ph);
                g.vertex(rr * Math.sin(th) * Math.sin(ph), cy + rr * Math.cos(th), zOff + rr * Math.sin(th) * Math.cos(ph));
            }
        }
        for (let i = 0; i < rings; i++) {
            for (let j = 0; j < seg; j++) {
                const a = from + i * (seg + 1) + j;
                g.quad(a, a + seg + 1, a + seg + 2, a + 1);
            }
        }
        g.orient((x, y, z) => [x, y - cy, z - zOff], fromI);
    };
    // Sculpt a swept lock. Tiny changes in value make the layers read on
    // charcoal, chestnut and grey heads alike.
    const lock = (x: number, y: number, z: number, rx: number, ry: number, rz: number, tilt: number, value = 1) => {
        const start = g.positions.length;
        g.ellipsoid(x, y, z, rx, ry, rz, white.scale(value), 8, 5);
        const c = Math.cos(tilt), sn = Math.sin(tilt);
        for (let k = start; k < g.positions.length; k += 3) {
            const u = g.positions[k] - x, v = g.positions[k + 1] - y;
            g.positions[k] = x + u * c - v * sn;
            g.positions[k + 1] = y + u * sn + v * c;
        }
    };
    // the hairline: high over the forehead, low at the nape
    const line = (front: number, back: number) => (ph: number) => front + (back - front) * (0.5 - 0.5 * Math.cos(ph));
    switch (style) {
        case 0: {
            const crop = line(1.02, 2.05);
            shell(() => 0.187, (ph) => crop(ph) + 0.14 * Math.sin(2 * ph), fine ? 4 : 2);
            if (fine) {
                lock(-0.056, 1.054, 0.109, 0.118, 0.056, 0.079, 0.33, 1.13);
                lock(-0.092, 1.025, 0.122, 0.074, 0.031, 0.063, 0.37, 0.94);
                lock(0.103, 1.039, 0.079, 0.082, 0.049, 0.077, -0.59);
                lock(-0.125, 0.974, 0.096, 0.026, 0.043, 0.037, -0.32);
            }
            break;
        }
        case 1:
            // Flipped bob with side locks covering the tops of the ears.
            shell((th) => 0.193 + Math.max(0, th - 1.5) * 0.045, line(1.09, 2.69), fine ? 5 : 3);
            if (fine) {
                for (const sx of [-1, 1]) {
                    lock(0.167 * sx, 0.92, 0.025, 0.052, 0.142, 0.091, sx * 0.15, 0.87);
                    lock(0.144 * sx, 0.952, 0.092, 0.037, 0.088, 0.052, sx * 0.17, 1.1);
                    lock(0.084 * sx, 1.04, 0.121, 0.087, 0.056, 0.056, -0.48 * sx);
                }
            }
            break;
        case 2:
            shell(() => 0.19, line(1.0, 2.15), fine ? 4 : 2);
            for (const side of [-1, 1]) {
                g.ellipsoid(0.142 * side, cy + 0.141, -0.08, 0.087, 0.086, 0.081, white, fine ? 9 : seg > 5 ? 5 : 4, fine ? 6 : seg > 5 ? 3 : 2);
                if (fine) {
                    lock(side * 0.069, 1.045, 0.109, 0.098, 0.037, 0.072, side * -0.19, 1.14);
                    lock(side * 0.157, 0.946, 0.068, 0.019, 0.091, 0.034, side * 0.13);
                }
            }
            break;
        default:
            shell((th, ph) => 0.217 + 0.014 * Math.sin(ph * 7) * Math.sin(th * 5), line(1.16, 2.2), fine ? 5 : 3, -0.02);
            if (fine) {
                for (let j = -3; j <= 3; j++) {
                    const a = j * 0.49;
                    const ht = 1.022 - 0.006 * j * j + 0.009 * Math.sin(12 * j);
                    g.ellipsoid(0.17 * Math.sin(a), ht, 0.17 * Math.cos(a) - 0.01, 0.064, 0.065, 0.058, white.scale(j % 2 ? 1.1 : 0.97), 7, 4);
                }
                for (let j = -2; j <= 2; j++) {
                    lock(j * 0.072, 1.112 - 0.016 * j * j, 0.032, 0.078, 0.056, 0.088, -j * 0.32);
                }
            }
            break;
    }
    return g;
}

/** Broad straw boaters with ribbon bands, or two-tone baseball caps. */
function buildHat(kind: number, fine: boolean): GeoBuilder {
    const g = new GeoBuilder();
    const white = new Color3(1, 1, 1);
    const dark = new Color3(0.32, 0.24, 0.4);
    if (!fine) {
        if (kind === 0) {
            g.cylinder(0, 1.022, -0.01, 0.256, 0.2, 1.056, white, 7);
            g.cylinder(0, 1.04, -0.01, 0.185, 0.155, 1.159, white, 6);
        } else {
            g.cylinder(0, 0.985, -0.01, 0.197, 0.13, 1.135, white, 6);
            const from = g.indices.length;
            g.quad(g.vertex(-0.14, 1.03, 0.13, dark), g.vertex(0.14, 1.03, 0.13, dark), g.vertex(0.11, 1.005, 0.285, dark), g.vertex(-0.11, 1.005, 0.285, dark));
            g.orient(() => [0, 1, 0], from);
        }
        return g;
    }
    if (kind === 0) {
        g.cylinder(0, 1.025, -0.01, 0.256, 0.25, 1.049, white, 12);
        g.cylinder(0, 1.048, -0.01, 0.185, 0.16, 1.159, white, 12);
        g.cylinder(0, 1.05, -0.01, 0.19, 0.181, 1.085, dark, 12);
        g.cylinder(0, 1.02, -0.01, 0.251, 0.256, 1.029, dark, 12);
    } else {
        g.ellipsoid(0, 1.039, -0.01, 0.194, 0.119, 0.192, white, 10, 5);
        g.ellipsoid(0, 1.014, 0.147, 0.156, 0.016, 0.135, dark, 8, 3);
        g.ellipsoid(0, 1.073, 0.172, 0.031, 0.03, 0.012, dark, 7, 3);
        g.cylinder(0, 1.151, -0.01, 0.027, 0.018, 1.17, dark, 6);
    }
    return g;
}

/** What is given out at the gate: on the head, on a string, or on the end of an arm. */
function buildHandout(what: Handout): GeoBuilder {
    const g = new GeoBuilder();
    const white = new Color3(1, 1, 1);
    const hex = (c: string) => Color3.FromHexString(c);
    if (what === "ducks") {
        const yellow = hex("#ffce33"), beak = hex("#f07a28"), ink = hex(PALETTE.ink);
        g.ellipsoid(0, 1.235, -0.02, 0.15, 0.105, 0.195, yellow, 9, 5);
        g.ellipsoid(0, 1.29, -0.19, 0.06, 0.05, 0.075, yellow, 6, 3);
        g.ellipsoid(0, 1.4, 0.075, 0.1, 0.098, 0.1, yellow, 9, 5);
        g.ellipsoid(0, 1.385, 0.185, 0.055, 0.021, 0.055, beak, 7, 3);
        for (const s of [-1, 1]) g.ellipsoid(s * 0.05, 1.43, 0.15, 0.018, 0.022, 0.014, ink, 5, 3);
    } else if (what === "umbrellas") {
        // the kind that goes on the head and leaves both hands free for shouting
        const colours = [PALETTE.stripe[0], PALETTE.paper, PALETTE.stripe[2], PALETTE.paper, PALETTE.stripe[3], PALETTE.paper, PALETTE.stripe[4], PALETTE.paper].map(hex);
        g.cylinder(0, 1.04, -0.01, 0.2, 0.19, 1.085, hex(PALETTE.ink), 8);
        g.cylinder(0, 1.08, -0.01, 0.012, 0.012, 1.5, hex(PALETTE.ink), 4);
        for (let i = 0; i < 8; i++) {
            const at = (k: number, r: number, y: number) => g.vertex(Math.sin((k / 8) * Math.PI * 2) * r, y, -0.01 + Math.cos((k / 8) * Math.PI * 2) * r, colours[i]);
            g.tri(g.vertex(0, 1.47, -0.01, colours[i]), at(i, 0.3, 1.41), at(i + 1, 0.3, 1.41));
            g.quad(at(i, 0.3, 1.41), at(i, 0.5, 1.26), at(i + 1, 0.5, 1.26), at(i + 1, 0.3, 1.41));
        }
        g.orient((x, y) => [x, Math.max(0.4, y - 1), 0]);
    } else if (what === "balloons") {
        g.box(0, 1.28, 0, 0.012, 1.3, 0.012, white);
        g.cylinder(0, 1.9, 0, 0.045, 0.01, 1.96, white, 5);
        g.ellipsoid(0, 2.2, 0, 0.22, 0.27, 0.22, white, 9, 6);
    } else {
        // one finger, and no doubt at all about who is number one
        g.ellipsoid(0, 0.24, 0, 0.15, 0.19, 0.06, white, 9, 5);
        g.ellipsoid(-0.035, 0.56, 0, 0.055, 0.24, 0.05, white, 7, 5);
        for (let i = 0; i < 3; i++) g.ellipsoid(0.02 + i * 0.05, 0.39 - i * 0.022, 0.018, 0.034, 0.06, 0.06, white, 6, 3);
        g.ellipsoid(-0.155, 0.3, 0.01, 0.05, 0.11, 0.045, white, 6, 4);
    }
    return g;
}

/** A knitted supporter scarf stretched between the hands with fringed ends. */
function buildScarf(): GeoBuilder {
    const g = new GeoBuilder();
    for (let j = 0; j <= 10; j++) {
        const x = (j - 5) * 0.08;
        const a = g.vertex(x, -0.01, 0);
        g.vertex(x, 0.12, 0);
        if (j) g.quad(a - 2, a, a + 1, a - 1);
    }
    for (const s of [-1, 1]) {
        for (let i = 0; i < 4; i++) {
            const y = -0.01 + 0.033 * i;
            g.quad(g.vertex(s * 0.4, y, 0), g.vertex(s * 0.453, y - 0.02, 0), g.vertex(s * 0.453, y, 0), g.vertex(s * 0.4, y + 0.02, 0));
        }
    }
    g.orient(() => [0, 0, 1]);
    return g;
}

export interface CrowdOptions {
    /** Height of the seat pan above a seat's origin: the fans sit on it and their feet find the floor. */
    seatTop?: number;
}

/** Angular slices of the bowl: each is culled on its own and picks its own level of detail. */
const SECTORS = 12;
/** How much of a person is drawn: a portrait, a figure, or a shape with its arms up. */
const PORTRAIT = 0;
const PLAIN = 1;
const DISTANT = 2;
type Level = typeof PORTRAIT | typeof PLAIN | typeof DISTANT;
/**
 * Where a slice changes level (metres). Portraits go by the distance itself; the far stands by how
 * large people come out, so a long lens gets its figures back.
 */
const LEVELS = { full: { portrait: 10, distant: 22 }, plain: { portrait: 4.75, distant: 9 } };
/** Half the view of the lens those distances were chosen with. */
const LENS = Math.tan(0.4);
/** The apron and the upper seating have separate bounds. A cut to the first
 * row should never promote an entire terrace of thousands to portrait detail. */
const PORTRAIT_ROWS = 6;

interface Sector {
    min: Vector3;
    max: Vector3;
    /** the meshes of each level (the upper seating has no portraits) */
    levels: [Mesh[], Mesh[], Mesh[]];
    level: Level | null;
}

/** Instance data gathered for one mesh. */
class Bucket {
    public m: number[] = [];
    public s: number[] = [];
    public a: number[] = [];
    public b: number[] = [];
    public add(mat: ArrayLike<number>, seat: ArrayLike<number>, a: ArrayLike<number>, b?: ArrayLike<number>): void {
        for (let k = 0; k < 16; k++) this.m.push(mat[k]);
        for (let k = 0; k < 4; k++) this.s.push(seat[k]);
        for (let k = 0; k < 4; k++) this.a.push(a[k]);
        if (b) for (let k = 0; k < 4; k++) this.b.push(b[k]);
    }
    public get count(): number {
        return this.s.length / 4;
    }
    public static both(p: Bucket, q: Bucket): Bucket {
        const out = new Bucket();
        out.m = p.m.concat(q.m);
        out.s = p.s.concat(q.s);
        out.a = p.a.concat(q.a);
        return out;
    }
}

export class Crowd {
    /** Every crowd mesh. */
    public readonly meshes: Mesh[] = [];
    /** Fewer portraits and more distant figures, for machines that need it. */
    public static simple = false;
    private _t = 0;
    private _excite = 0.15;
    private _exciteTarget = 0.15;
    private _wave = 0;
    private _waveTarget = 0;
    private readonly _cardMesh: Mesh;
    private readonly _lights?: Mesh;
    private readonly _cardTex: DynamicTexture;
    private readonly _cardCtx: CanvasRenderingContext2D;
    private _cards = 0;
    private _design: CardDesign | null = null;
    private _pending: CardDesign | null = null;
    private _hold = 0;
    private _designT = 0;
    private _animated = false;
    private _redraw = 0;
    private readonly _state: CrowdState = { time: 0, excite: 0.15, wave: 0, cards: 0, night: 0, look: new Vector3(0, 1, 0), lookWeight: 0, eye: new Vector3(0, -1000, 0), claps: 0, together: 0 };
    private readonly _sectors: Sector[] = [];
    private readonly _accessories: Mesh[] = [];
    private _visible = true;
    private readonly _tmpM = new Matrix();
    private readonly _tmpV = new Vector3();
    /** Seats that can print a mosaic. */
    public readonly cardSeats: number;

    constructor(
        private readonly _scene: Scene,
        seats: Seat[],
        opts: CrowdOptions = {}
    ) {
        const scene = _scene;
        const st = this._state;
        const seatTop = opts.seatTop ?? 0.3;
        // --- textures ---
        this._cardTex = new DynamicTexture("crowdCards", { width: CARD_W, height: CARD_H }, scene, false, Constants.TEXTURE_NEAREST_SAMPLINGMODE);
        this._cardTex.wrapU = this._cardTex.wrapV = Constants.TEXTURE_CLAMP_ADDRESSMODE;
        this._cardCtx = this._cardTex.getContext() as unknown as CanvasRenderingContext2D;
        const fw = 96;
        const fh = 64;
        const flagTex = new DynamicTexture("crowdFlags", { width: FLAG_COLS * fw, height: FLAG_ROWS * fh }, scene, false);
        const fctx = flagTex.getContext() as unknown as CanvasRenderingContext2D;
        const flagNations = NATIONS.slice(0, FLAG_COLS * FLAG_ROWS);
        flagNations.forEach((n, i) => drawFlag(fctx, n, (i % FLAG_COLS) * fw, Math.floor(i / FLAG_COLS) * fh, fw, fh));
        flagTex.update(true);

        // --- the meshes every slice of the bowl shares ---
        const fanMat = crowdMaterial(scene, "crowdFanMat", "fan", null, st);
        const wearMat = crowdMaterial(scene, "crowdWearMat", "headwear", null, st);
        const fanMesh = (level: Level) => {
            const f = buildFan(level);
            const mesh = f.g.build(["crowdFan", "crowdFanFar", "crowdFanDistant"][level], scene, fanMat);
            const bones = new Float32Array(f.bones.length * 2);
            for (let i = 0; i < f.bones.length; i++) bones[i * 2] = f.bones[i];
            mesh.setVerticesData("crowdBone", bones, false, 2);
            return mesh;
        };
        const fans = [fanMesh(PORTRAIT), fanMesh(PLAIN), fanMesh(DISTANT)];
        const hair = [17, 7, 5].map((seg, l) => [0, 1, 2, 3].map((k) => buildHair(k, seg).build(`crowdHair${["", "Far", "Distant"][l]}${k}`, scene, wearMat)));
        const hats = [true, false].map((fine) => [0, 1].map((k) => buildHat(k, fine).build(`crowdHat${fine ? "" : "Far"}${k}`, scene, wearMat)));
        // --- the card every fan keeps under their seat ---
        const card = new GeoBuilder();
        card.quad(card.vertex(-0.29, 0.985, 0.21), card.vertex(0.29, 0.985, 0.21), card.vertex(0.29, 1.565, 0.21), card.vertex(-0.29, 1.565, 0.21));
        this._cardMesh = card.build("crowdCard", scene, crowdMaterial(scene, "crowdCardMat", "card", this._cardTex, st));
        // --- hand flags: stick from the hand (origin), cloth on top ---
        const flag = new GeoBuilder();
        flag.box(0, 0.48, 0, 0.025, 0.96, 0.025, hexC(PALETTE.ink));
        const nx = 8;
        const start = flag.vertexCount;
        for (let j = 0; j <= 1; j++) for (let i = 0; i <= nx; i++) flag.vertex(0.02 + (i / nx) * 0.72, 0.95 - 0.46 + j * 0.46, 0, [1, 1, 1]);
        for (let i = 0; i < nx; i++) flag.quad(start + i, start + i + 1, start + nx + 2 + i, start + nx + 1 + i);
        const flagMesh = flag.build("crowdFlag", scene, crowdMaterial(scene, "crowdFlagMat", "flag", flagTex, st));

        // --- the fans ---
        const n = seats.length;
        const sectors = Array.from({ length: SECTORS * 2 }, (_, index) => ({
            portrait: index < SECTORS,
            fan: new Bucket(),
            hair: [new Bucket(), new Bucket(), new Bucket(), new Bucket()],
            hats: [new Bucket(), new Bucket()],
            min: new Vector3(Infinity, Infinity, Infinity),
            max: new Vector3(-Infinity, -Infinity, -Infinity),
        }));
        const cards = new Bucket();
        const flags = new Bucket();
        const scarves = new Bucket();
        const lights = new Bucket();
        const heads = new Bucket();
        const strings = new Bucket();
        const hands = new Bucket();
        const mat = new Float32Array(16);
        const m = new Matrix();
        const q = new Quaternion();
        const scale = new Vector3();
        const pos = new Vector3();
        const cardMatrix = new Matrix();
        const seatV = new Float32Array(4);
        const colA = new Float32Array(4);
        const colB = new Float32Array(4);
        const col = new Float32Array(4);
        let seed = 99;
        const rnd = () => {
            seed = (seed * 16807) % 2147483647;
            return seed / 2147483647;
        };
        const pick = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)];
        const rgb = (out: Float32Array, c: Color3, w = 1) => out.set([c.r, c.g, c.b, w]);
        let onCards = 0;
        for (let i = 0; i < n; i++) {
            const s = seats[i];
            const yaw = s.yaw + (rnd() - 0.5) * 0.4;
            Quaternion.RotationYawPitchRollToRef(yaw, 0, 0, q);
            // mostly adults, some children (who swing their legs over the edge of the seat)
            const kid = rnd() < 0.09;
            const sc = kid ? 0.74 + rnd() * 0.08 : 0.9 + rnd() * 0.25;
            scale.set(sc, sc, sc);
            // sit on the seat pan: the hips land on it, the shins stretch down to the floor
            const sit = seatTop + 0.04 - 0.25 * sc;
            pos.set(s.x + (rnd() - 0.5) * 0.12, s.y + sit, s.z);
            Matrix.ComposeToRef(scale, q, pos, m);
            m.copyToArray(mat, 0);
            // card position: the whole bowl prints the mosaic, by curb position and row
            let cu = -1;
            let cv = -1;
            if (s.u !== undefined && s.row !== undefined) {
                cu = (cardCol(s.u) + 0.5) / CARD_W;
                cv = (CARD_H - 1 - Math.min(CARD_H - 1, s.row) + 0.5) / CARD_H;
                onCards++;
            }
            const role = rnd();
            const flagger = role < 0.037 ? (role < 0.007 ? 2 : 1) : 0;
            const scarf = role >= 0.037 && role < 0.094;
            const seatSeed = rnd();
            const lamp = role >= 0.094 && role < 0.274;
            seatV.set([seatSeed, cu, cv, lamp ? 4 : scarf ? 3 : flagger]);
            const opts = BAND_SHIRTS[s.band] ?? BAND_SHIRTS[0];
            // children's feet dangle short of the floor
            rgb(colA, pick(opts), Math.max(-0.15, Math.min(kid ? 0.03 : 0.6, sit / sc)));
            if (s.row !== undefined && s.row < 3 && (seatSeed * 7.73) % 1 < 0.24) {
                const highlight = BAND_CARDS[1 + Math.floor((seatSeed * 17.8) % (BAND_CARDS.length - 1))];
                rgb(colA, highlight, colA[3]);
            }
            rgb(colB, Color3.FromHexString(pick(SKINS)), Math.floor(rnd() * 4));
            const slice = Math.min(SECTORS - 1, Math.floor(((Math.atan2(s.z, s.x) + Math.PI) / (Math.PI * 2)) * SECTORS));
            const sec = sectors[(s.row ?? 0) < PORTRAIT_ROWS ? slice : slice + SECTORS];
            sec.fan.add(mat, seatV, colA, colB);
            sec.min.minimizeInPlaceFromFloats(pos.x, pos.y, pos.z);
            sec.max.maximizeInPlaceFromFloats(pos.x, pos.y, pos.z);
            // hair (a few are bald), and a sun hat or a cap on some
            const hat = rnd() < 0.26 ? (rnd() < 0.6 ? 0 : 1) : -1;
            const hr = rnd();
            const style = hat >= 0 ? (hr < 0.6 ? 0 : 1) : hr < 0.36 ? 0 : hr < 0.62 ? 1 : hr < 0.76 ? 2 : 3;
            const grey = !kid && rnd() < 0.08;
            rgb(col, Color3.FromHexString(grey ? pick(GREYS) : pick(HAIRS)));
            if (hat >= 0) seatV[1] = -2; // the hair mesh has no mosaic UV
            if (kid || hat >= 0 || rnd() > 0.05) sec.hair[style].add(mat, seatV, col);
            if (hat >= 0) {
                seatV[1] = cu;
                rgb(col, Color3.FromHexString(pick(HATS)));
                sec.hats[hat].add(mat, seatV, col);
            }
            const bc = BAND_CARDS[s.band] ?? BAND_CARDS[0];
            rgb(col, bc);
            if (scarf) scarves.add(mat, seatV, col);
            // who would take one at the gate: worked out for everybody now, given out later
            const taker = (seatSeed * 91.7) % 1;
            const bright = BAND_CARDS[Math.floor((seatSeed * 53.3) % BAND_CARDS.length)];
            if (hat < 0 && taker < 0.15) heads.add(mat, seatV, col);
            if (taker > 0.4 && taker < 0.52) strings.add(mat, seatV, [bright.r, bright.g, bright.b, 1]);
            if (flagger) hands.add(mat, [seatSeed, -1, -1, 2], [bright.r, bright.g, bright.b, 1]);
            if (lamp) lights.add(mat, seatV, col);
            // Card placements are regular even when the fans turn to face the event.
            if (cu >= 0) {
                Quaternion.RotationYawPitchRollToRef(s.yaw, 0, 0, q);
                Matrix.ComposeToRef(scale.set(1, 1, 1), q, pos.set(s.x, s.y, s.z), cardMatrix);
                cards.add(cardMatrix.m, seatV, col);
            }
            if (flagger) {
                const fi = Math.floor(rnd() * flagNations.length);
                // the atlas is uploaded flipped: a cell's top edge sits at v = 1 - row / rows
                col.set([seatSeed, (fi % FLAG_COLS) / FLAG_COLS, 1 - Math.floor(fi / FLAG_COLS) / FLAG_ROWS, flagger]);
                flags.add(mat, col, col);
            }
        }
        this.cardSeats = onCards;

        const setup = (mesh: Mesh, b: Bucket, attrs: "fan" | "color" | "none", box: { min: Vector3; max: Vector3 } | null) => {
            mesh.thinInstanceSetBuffer("matrix", new Float32Array(b.m), 16, true);
            mesh.thinInstanceSetBuffer("crowdSeat", new Float32Array(b.s), 4, true);
            if (attrs === "fan") {
                mesh.thinInstanceSetBuffer("crowdColA", new Float32Array(b.a), 4, true);
                mesh.thinInstanceSetBuffer("crowdColB", new Float32Array(b.b), 4, true);
            } else if (attrs === "color") mesh.thinInstanceSetBuffer("color", new Float32Array(b.a), 4, true);
            mesh.metadata = { noInk: true };
            mesh.isPickable = false;
            if (box) {
                // generous enough for arms in the air, people on their feet and the mosaic held high
                const lo = box.min.subtractFromFloats(1.5, 0.4, 1.5);
                const hi = box.max.add(new Vector3(1.5, 2.8, 1.5));
                mesh.setBoundingInfo(new BoundingInfo(lo, hi));
            } else {
                mesh.alwaysSelectAsActiveMesh = true;
                mesh.doNotSyncBoundingInfo = true;
            }
            this.meshes.push(mesh);
        };
        let si = 0;
        for (const sec of sectors) {
            if (!sec.fan.count) continue;
            const sector: Sector = { min: sec.min.clone(), max: sec.max.clone(), levels: [[], [], []], level: null };
            const box = { min: sec.min, max: sec.max };
            const add = (base: Mesh, b: Bucket, attrs: "fan" | "color", list: Mesh[]) => {
                if (!b.count) return;
                // thin-instance buffers live on the geometry: every slice needs its own copy
                const mesh = base.clone(`${base.name}_${si}`).makeGeometryUnique();
                setup(mesh, b, attrs, box);
                list.push(mesh);
            };
            for (const level of sec.portrait ? [PORTRAIT, PLAIN, DISTANT] : [PLAIN, DISTANT]) {
                const list = sector.levels[level];
                add(fans[level], sec.fan, "fan", list);
                if (level === DISTANT) {
                    // from across the stadium hair is short or long, and a hat is a hat
                    add(hair[level][0], Bucket.both(sec.hair[0], sec.hair[3]), "color", list);
                    add(hair[level][1], Bucket.both(sec.hair[1], sec.hair[2]), "color", list);
                    add(hats[1][0], Bucket.both(sec.hats[0], sec.hats[1]), "color", list);
                    continue;
                }
                sec.hair.forEach((b, k) => add(hair[level][k], b, "color", list));
                sec.hats.forEach((b, k) => add(hats[level === PORTRAIT ? 0 : 1][k], b, "color", list));
            }
            this._sectors.push(sector);
            si++;
        }
        for (const base of [...fans, ...hair.flat(), ...hats.flat()]) base.dispose();
        if (cards.count) setup(this._cardMesh, cards, "none", null);
        if (scarves.count) {
            const scarf = buildScarf().build("crowdScarf", scene, crowdMaterial(scene, "crowdScarfMat", "scarf", null, st));
            setup(scarf, scarves, "color", null);
            this._accessories.push(scarf);
        }
        if (lights.count) {
            // One instanced quad per baton, one draw per venue, none in daylight.
            const lamp = new GeoBuilder();
            lamp.quad(lamp.vertex(-0.21, -0.14, 0), lamp.vertex(0.21, -0.14, 0), lamp.vertex(0.21, 0.49, 0), lamp.vertex(-0.21, 0.49, 0));
            this._lights = lamp.build("crowdLight", scene, crowdMaterial(scene, "crowdLightMat", "lamp", null, st));
            setup(this._lights, lights, "none", null);
            this._lights.setEnabled(false);
        }
        this._cardMesh.setEnabled(false);
        if (flags.count) {
            setup(flagMesh, flags, "none", null);
            this._accessories.push(flagMesh);
        } else flagMesh.dispose();
        this._takers = { heads, strings, hands };
        this._setup = setup;
        this._flagMesh = flags.count ? flagMesh : null;
        this._lod();
    }

    private _takers!: { heads: Bucket; strings: Bucket; hands: Bucket };
    private _setup!: (mesh: Mesh, b: Bucket, attrs: "color" | "none", box: null) => void;
    private _flagMesh!: Mesh | null;
    private _handout: { what: Handout; mesh: Mesh } | null = null;

    /** Gives something out at the gate, or takes it back. */
    public handOut(what: Handout | null): void {
        if ((this._handout?.what ?? null) === what) return;
        if (this._handout) {
            const { mesh } = this._handout;
            this.meshes.splice(this.meshes.indexOf(mesh), 1);
            this._accessories.splice(this._accessories.indexOf(mesh), 1);
            mesh.material?.dispose();
            mesh.dispose();
            this._handout = null;
        }
        // nobody can wave a flag and a hand that size
        if (this._flagMesh) {
            const i = this._accessories.indexOf(this._flagMesh);
            if (what === "foamHands" && i >= 0) this._accessories.splice(i, 1);
            else if (what !== "foamHands" && i < 0) this._accessories.push(this._flagMesh);
            this._flagMesh.setEnabled(this._visible && what !== "foamHands");
        }
        if (!what) return;
        const { heads, strings, hands } = this._takers;
        const bucket = what === "balloons" ? strings : what === "foamHands" ? hands : heads;
        if (!bucket.count) return;
        const scene = this._cardMesh.getScene();
        const kind = what === "balloons" ? "float" : what === "foamHands" ? "hand" : "headwear";
        const mesh = buildHandout(what).build(`crowdHandout-${what}`, scene, crowdMaterial(scene, `crowdHandout-${what}`, kind, null, this._state));
        mesh.material!.backFaceCulling = false;
        this._setup(mesh, bucket, kind === "headwear" ? "none" : "color", null);
        mesh.parent = this._cardMesh.parent;
        mesh.freezeWorldMatrix();
        mesh.setEnabled(this._visible);
        this._accessories.push(mesh);
        this._handout = { what, mesh };
    }

    /** The venue light transition, from afternoon (0) to a full night show (1). */
    public setNight(value: number): void {
        const previous = this._state.night;
        this._state.night = Math.max(0, Math.min(1, value));
        if ((previous > 0.37) !== (this._state.night > 0.37)) this._lights?.setEnabled(this._visible && this._state.night > 0.37);
    }

    /** Gives the crowd its place in a venue, for good: two hundred meshes nobody has to look up again. */
    public sitDown(venue: TransformNode): void {
        for (const m of this.meshes) {
            m.parent = venue;
            m.freezeWorldMatrix();
        }
    }

    /** Hides or shows the whole crowd. */
    public set visible(v: boolean) {
        this._visible = v;
        for (const s of this._sectors) s.level = null;
        if (!v) {
            for (const mesh of this.meshes) mesh.setEnabled(false);
        } else {
            for (const mesh of this._accessories) mesh.setEnabled(true);
            this._lights?.setEnabled(this._state.night > 0.37);
            this._cardMesh.setEnabled(this._cards > 0);
            this._lod();
        }
    }

    /**
     * Where the stand should look (world space): usually the camera's subject. Fans close to the
     * camera look into the lens instead.
     */
    public lookAt(target: Vector3 | null, weight = 0.85): void {
        this._lod();
        const st = this._state;
        if (!target) {
            st.lookWeight = 0;
            return;
        }
        this._toCrowd(target, st.look);
        st.lookWeight = weight;
    }

    /** World to crowd space (the venue root's frame). */
    private _toCrowd(p: Vector3, out: Vector3): void {
        const parent = this.meshes[0]?.parent;
        if (parent) {
            parent.getWorldMatrix().invertToRef(this._tmpM);
            Vector3.TransformCoordinatesToRef(p, this._tmpM, out);
        } else out.copyFrom(p);
    }

    /** Fine fans in the slices near the camera, simple ones beyond. */
    private _lod(): void {
        if (!this._visible) return;
        const cam = this._scene.activeCamera;
        const p = this._tmpV;
        const at = Crowd.simple ? LEVELS.plain : LEVELS.full;
        const zoom = LENS / Math.tan((cam?.fov ?? 0.8) / 2);
        const far = at.distant * zoom;
        // An unparented broadcast camera can cut several times between renders.
        // Its globalPosition is cached until the next view-matrix evaluation.
        if (cam) this._toCrowd(cam.parent ? cam.globalPosition : cam.position, p);
        else p.set(0, 1e4, 0);
        this._state.eye.copyFrom(p);
        for (const s of this._sectors) {
            const dx = Math.max(s.min.x - p.x, 0, p.x - s.max.x);
            const dy = Math.max(s.min.y - p.y, 0, p.y - s.max.y);
            const dz = Math.max(s.min.z - p.z, 0, p.z - s.max.z);
            const d2 = dx * dx + dy * dy + dz * dz;
            const level: Level = s.levels[PORTRAIT].length && d2 < at.portrait * at.portrait ? PORTRAIT : d2 < far * far ? PLAIN : DISTANT;
            if (level === s.level) continue;
            s.level = level;
            s.levels.forEach((list, k) => {
                for (const mesh of list) mesh.setEnabled(k === level);
            });
        }
    }

    /** 0 = calm, 1 = going wild. */
    public set excitement(v: number) {
        this._exciteTarget = v;
    }

    public get excitement(): number {
        return this._exciteTarget;
    }

    public set waving(on: boolean) {
        this._waveTarget = on ? 1 : 0;
    }

    /** Everybody claps the same beat (whole numbers are hands meeting). Asked for on every tick it lasts. */
    public clapAlong(beat: number, together: number): void {
        this._state.claps = beat;
        this._state.together = Math.max(this._state.together, together);
    }

    /** Short burst of cheering that decays back to `base`. */
    public cheer(level = 1, base = 0.2): void {
        this._excite = Math.max(this._excite, level);
        this._exciteTarget = base;
    }

    /**
     * Card stunt: the bowl lifts its cards and prints `design` for `seconds` (Infinity holds
     * it until the next call). Passing null puts the cards away.
     */
    public cardStunt(design: CardDesign | null, seconds = 6): void {
        if (!this.cardSeats && design) return;
        this._pending = design;
        this._hold = seconds;
        if (design && this._cards <= 0.001) this._apply(design);
    }

    public get cardsUp(): boolean {
        return this._design !== null && this._cards > 0.5;
    }

    private _apply(design: CardDesign | null): void {
        this._design = design;
        this._pending = design;
        this._designT = 0;
        this._redraw = 0;
        if (design) {
            this._animated = drawDesign(this._cardCtx, design, 0);
            this._cardTex.update(false);
        }
    }

    public update(dt: number): void {
        this._t += dt;
        this._excite += (this._exciteTarget - this._excite) * (1 - Math.exp(-dt * 0.9));
        this._wave += (this._waveTarget - this._wave) * (1 - Math.exp(-dt * 0.6));
        // cards: lower to swap designs, raise, hold, lower
        if (this._pending !== this._design) {
            this._cards = Math.max(0, this._cards - dt * 1.4);
            if (this._cards <= 0) this._apply(this._pending);
        } else if (this._design) {
            this._hold -= dt;
            if (this._hold <= 0) this._pending = null;
            else this._cards = Math.min(1, this._cards + dt * 0.75);
        } else {
            this._cards = Math.max(0, this._cards - dt * 1.4);
        }
        if (this._design && this._animated) {
            this._designT += dt;
            this._redraw -= dt;
            if (this._redraw <= 0) {
                // The flag display only changes on the next step of the chase.
                this._redraw = this._design.kind === "nation" ? (Math.floor(this._designT * FLAG_CHASE_HZ) + 1) / FLAG_CHASE_HZ - this._designT : 1 / 12;
                drawDesign(this._cardCtx, this._design, this._designT);
                this._cardTex.update(false);
            }
        }
        this._cardMesh.setEnabled(this._visible && this._cards > 0);
        const st = this._state;
        // nobody keeps it up unless they are kept at it
        st.together = Math.max(0, st.together - dt * 1.6);
        st.time = this._t;
        st.excite = this._excite;
        st.wave = this._wave;
        st.cards = this._cards;
    }

    /** How far the cards are up, 0..1. */
    public get cardsLevel(): number {
        return this._cards;
    }
}

function hexC(h: string): [number, number, number] {
    const c = Color3.FromHexString(h);
    return [c.r, c.g, c.b];
}
