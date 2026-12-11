import { BoundingInfo, Color3, Constants, DynamicTexture, MaterialPluginBase, Matrix, Mesh, Quaternion, StandardMaterial, Vector3, type Material, type Scene, type UniformBuffer } from "../engine/babylon";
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
const FLAG_ROWS = 4;
/** Where a flag waver's raised left hand holds the stick (fan space). */
const FLAG_HAND = [0.34, 0.99, 0.12];

/**
 * What a crowd mesh is: "fan" (the merged body and head, skinned to a little skeleton in the
 * shader), "headwear" (hair styles and sun hats riding the head), "card" or "flag".
 */
type Kind = "fan" | "headwear" | "card" | "flag";

/** What one crowd's shaders read every frame (each venue keeps its own). */
interface CrowdState {
    time: number;
    excite: number;
    wave: number;
    cards: number;
    /** where the stand is looking (crowd space) and how keenly (0..1) */
    look: Vector3;
    lookWeight: number;
    /** the camera (crowd space): fans close to it look into the lens */
    eye: Vector3;
}

class CrowdPlugin extends MaterialPluginBase {
    constructor(
        material: Material,
        private readonly _kind: Kind,
        private readonly _tex: DynamicTexture | null,
        private readonly _state: CrowdState
    ) {
        super(material, "Crowd", 150, { CROWD: false, CROWD_FAN: false, CROWD_HEADWEAR: false, CROWD_CARD: false, CROWD_FLAG: false, CROWD_TEX: false }, true, true);
    }

    public override prepareDefines(defines: any): void {
        defines.CROWD = true;
        defines.CROWD_FAN = this._kind === "fan";
        defines.CROWD_HEADWEAR = this._kind === "headwear";
        defines.CROWD_CARD = this._kind === "card";
        defines.CROWD_FLAG = this._kind === "flag";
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
            ],
            vertex: `#ifdef CROWD
                uniform vec4 crowdParams;
                uniform vec4 crowdLook;
                uniform vec4 crowdEye;
            #endif`,
            fragment: `#ifdef CROWD
                uniform vec4 crowdParams;
                uniform vec4 crowdLook;
                uniform vec4 crowdEye;
            #endif`,
        };
    }

    public override bindForSubMesh(ubo: UniformBuffer): void {
        const st = this._state;
        ubo.updateFloat4("crowdParams", st.time, st.excite, st.wave, st.cards);
        ubo.updateFloat4("crowdLook", st.look.x, st.look.y, st.look.z, st.lookWeight);
        ubo.updateFloat4("crowdEye", st.eye.x, st.eye.y, st.eye.z, 0);
        if (this._tex) ubo.setTexture("crowdTexSampler", this._tex);
    }

    public override getCustomCode(shaderType: string): { [pointName: string]: string } | null {
        if (shaderType === "fragment") {
            return {
                CUSTOM_FRAGMENT_DEFINITIONS: `
                    float crowdLetter = 1.0;
                    #ifdef CROWD_TEX
                    uniform sampler2D crowdTexSampler;
                    varying vec2 vCrowdUV;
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
                    #ifdef CROWD_FAN
                    {
                        baseColor.rgb = vCrowdCol;
                        if (vCrowdLocal.w > 0.5) {
                            // a printed face: dot eyes with a glint, and a smile that opens into a shout
                            vec3 q = vCrowdLocal.xyz - vec3(0.0, 0.93, 0.0);
                            float front = step(0.06, q.z);
                            float aw = max(length(fwidth(q.xy)) * 0.7, 1e-4);
                            vec2 e = vec2(abs(q.x) - 0.058, q.y - 0.006);
                            float eh = 0.03 * (1.0 - vCrowdFace.y * 0.9);
                            float eye = 1.0 - smoothstep(-aw, aw, length(e / vec2(0.021, eh)) * 0.021 - 0.021);
                            float glint = 1.0 - smoothstep(-aw, aw, length(e - vec2(-0.007, 0.011)) - 0.0065);
                            vec2 m = vec2(q.x, q.y + 0.068);
                            float open = vCrowdFace.x;
                            float mw = 0.034 - open * 0.01;
                            // closed: a smile arc; open: a round shout
                            float arc = abs(m.y - (m.x * m.x / (mw * mw)) * 0.016 + 0.004) - 0.0045;
                            arc = max(arc, abs(m.x) - mw);
                            float shout = length(m / vec2(mw * 0.85, 0.012 + open * 0.016)) - 1.0;
                            float md = mix(arc, shout * 0.012, step(0.2, open));
                            float mouth = 1.0 - smoothstep(-aw, aw, md);
                            vec3 ink = vec3(0.13, 0.08, 0.14);
                            baseColor.rgb = mix(baseColor.rgb, ink, max(eye, mouth) * front);
                            baseColor.rgb = mix(baseColor.rgb, vec3(1.0, 0.98, 0.94), glint * eye * front * step(0.3, 1.0 - vCrowdFace.y) * (1.0 - vCrowdFace.z));
                            // sunglasses on a few: two dark lenses on a bar, with a sky glint
                            if (vCrowdFace.z > 0.5) {
                                vec2 l = vec2(abs(q.x) - 0.06, q.y - 0.004);
                                float lens = length(l / vec2(0.042, 0.03)) - 1.0;
                                float bar = max(abs(q.y - 0.012) - 0.005, abs(q.x) - 0.1);
                                float sh = 1.0 - smoothstep(-aw, aw, min(lens * 0.03, bar));
                                float sky = smoothstep(0.2, 0.9, (l.y - l.x * 0.6) / 0.03 + 0.4) * step(lens, 0.0);
                                baseColor.rgb = mix(baseColor.rgb, mix(vec3(0.08, 0.07, 0.12), vec3(0.35, 0.42, 0.6), sky * 0.5), sh * front);
                            }
                            // a rosy cheek
                            float ck = exp(-pow(length(vec2(abs(q.x) - 0.095, q.y + 0.04) / vec2(0.032, 0.02)), 2.0) * 1.6);
                            baseColor.rgb = mix(baseColor.rgb, baseColor.rgb * vec3(1.0, 0.7, 0.7), ck * 0.4 * front);
                        }
                    }
                    #endif`,
                CUSTOM_FRAGMENT_BEFORE_FOG: `
                    #ifdef CROWD
                    #ifdef CROWD_CARD
                    color.rgb *= mix(0.84, 1.04, crowdLetter);
                    #else
                    // the crowd isn't in the ink pass: it prints its own hairline silhouette
                    float cRim = 1.0 - smoothstep(0.1, 0.34, abs(dot(normalW, viewDirectionW)));
                    color.rgb = mix(color.rgb, vec3(0.122, 0.102, 0.18), cRim * 0.34);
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
                #ifdef CROWD_TEX
                varying vec2 vCrowdUV;
                #endif
                #ifdef CROWD_FAN
                attribute vec2 crowdBone;
                attribute vec4 crowdColA;
                attribute vec4 crowdColB;
                varying vec3 vCrowdCol;
                varying vec4 vCrowdLocal;
                varying vec3 vCrowdFace;
                #endif
                float crowdHash(float n) { return fract(sin(n * 91.345) * 43758.5453); }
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
                    float wave = crowdParams.z * smoothstep(0.82, 1.0, cos(ang - t * 1.4));
                    float ex = clamp(crowdParams.y * (0.45 + 0.55 * pers) + wave, 0.0, 1.5);
                    // on their feet for the big moments, keenest first
                    float stand = smoothstep(0.6, 0.85, crowdParams.y * (0.55 + 0.65 * pers));
                    // card stunt: straights ripple from one end; the bends follow at random
                    float cardDelay = crowdSeat.y >= 0. ? crowdSeat.y * 0.7 : 0.3 + crowdHash(seed) * 0.35;
                    float card = clamp(crowdParams.w * 1.7 - cardDelay, 0.0, 1.0);
                    card = card * card * (3.0 - 2.0 * card);
                    float bob = 0.02 * sin(t * (1.3 + fract(seed * 3.7) * 0.8) + ph)
                              + ex * 0.12 * abs(sin(t * (5.5 + fract(seed * 3.1) * 2.5) + ph));
                    float rise = clamp(stand * (1.0 - card) + wave, 0.0, 1.0);
                    float lift = bob * (1.0 - card * 0.8) + rise * 0.25;
                    // leaning in when it matters, swaying when it does not (and steady behind a card)
                    float lean = (ex * 0.14 + 0.05 * sin(t * 0.6 + ph * 2.0) * (1.0 - min(ex, 1.0))) * (1.0 - card * 0.75);
                    // the head follows the action (with a glance of its own now and then); fans near
                    // the camera look straight down the lens
                    vec3 fwd = normalize(world2.xyz);
                    vec3 rgt = normalize(world0.xyz);
                    float camNear = 1.0 - smoothstep(5.0, 13.0, distance(crowdEye.xyz, world3.xyz));
                    vec3 toT = mix(crowdLook.xyz, crowdEye.xyz, camNear) - world3.xyz;
                    float yawT = clamp(atan(dot(toT, rgt), dot(toT, fwd)), -1.1, 1.1);
                    float pitchT = clamp(-atan(toT.y - 1.0, length(toT.xz)), -0.5, 0.45);
                    float glance = 0.4 * sin(t * 0.31 + ph * 3.0) * smoothstep(0.55, 0.9, fract(seed * 4.7));
                    float keen = max(crowdLook.w, camNear);
                    float hYaw = mix(glance, yawT * (0.8 + 0.2 * pers) + glance * 0.25 * (1.0 - camNear), keen) * (1.0 - card);
                    float hPitch = mix(0.1, pitchT * 0.7, keen * 0.8) + 0.05 * sin(t * 0.45 + ph) - ex * 0.12 * abs(sin(t * 6.0 + ph));
                    float hRoll = 0.09 * sin(t * 0.7 + ph * 2.0) * (1.0 - min(ex, 1.0));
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
                        vCrowdLocal = vec4(position, step(8.5, bone));
                        #else
                        float bone = 9.0;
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
                            float raise = clamp(ex * 1.3 + wave, 0.0, 1.0);
                            float flagger = step(0.5, crowdSeat.w) * lefty * (1.0 - card);
                            clap *= 1.0 - raise;
                            float beat = pow(abs(sin(t * 6.5 + ph)), 6.0);
                            pitch = mix(pitch, 0.95, clap);
                            roll = mix(roll, -0.05, clap);
                            yaw = mix(yaw, 0.34 + 0.24 * beat, clap);
                            bend = mix(bend, 1.5, clap);
                            // a few pump a fist instead of throwing both arms up
                            float pump = step(0.72, fract(seed * 5.3)) * (1.0 - lefty);
                            float pumpA = sin(t * 8.5 + ph);
                            float cheerPitch = mix(2.62, 2.25 + 0.5 * pumpA, pump);
                            float cheerRoll = mix(0.38 + 0.2 * sin(t * 8.0 + ph + side), 0.22, pump);
                            float cheerBend = mix(0.3, 1.0 + 0.6 * pumpA, pump);
                            float up = max(raise * (0.85 + 0.15 * sin(t * 9.0 + ph)), flagger);
                            pitch = mix(pitch, mix(cheerPitch, 2.62, flagger), up);
                            roll = mix(roll, mix(cheerRoll, 0.38, flagger), up);
                            yaw = mix(yaw, 0.0, up);
                            bend = mix(bend, mix(cheerBend, 0.3, flagger), up);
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
                            p = Hp + crowdRotX(p - Hp, lean);
                            nrm = crowdRotX(nrm, lean);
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
                            float shout = smoothstep(0.35, 0.8, ex) * (0.55 + 0.45 * sin(t * 3.0 + ph * 5.0));
                            float blink = step(0.985, fract(t * 0.27 + seed * 13.0));
                            vCrowdFace = vec3(shout, blink, step(fract(seed * 17.3), 0.11));
                        }
                        #endif
                    }
                    #endif
                    #ifdef CROWD_CARD
                    {
                        vec3 pivot = vec3(0.0, 1.02, 0.21);
                        float a = (1.0 - card) * 1.45;
                        float sc = smoothstep(0.0, 0.3, card);
                        p = pivot + crowdRotX(p - pivot, a) * sc;
                        nrm = crowdRotX(nrm, a);
                        vCrowdUV = crowdSeat.yz;
                        // held up in front of the face, leaning with the fan
                        vec3 Hp = vec3(0.0, 0.26, 0.0);
                        p = Hp + crowdRotX(p - Hp, lean);
                        nrm = crowdRotX(nrm, lean);
                    }
                    #endif
                    #ifdef CROWD_FLAG
                    {
                        // geometry: stick up from the hand at the origin, cloth from x = 0.02
                        float big = step(1.5, crowdSeat.w);
                        float W = 0.72;
                        float H = 0.46;
                        float top = 0.95;
                        float isCloth = step(0.015, p.x);
                        float fu = clamp((p.x - 0.02) / W, 0.0, 1.0);
                        float fv = clamp((p.y - (top - H)) / H, 0.0, 1.0);
                        vCrowdUV = isCloth > 0.5 ? crowdSeat.yz + vec2(fu, fv - 1.0) * vec2(${(1 / FLAG_COLS).toFixed(5)}, ${(1 / FLAG_ROWS).toFixed(5)}) : vec2(-1.0);
                        // cloth ripples, the whole flag sweeps (big flags in great arcs overhead)
                        p.z += isCloth * sin(t * 7.5 - fu * 5.0 + ph) * 0.09 * fu;
                        p.y += isCloth * sin(t * 6.0 - fu * 4.0 + ph) * 0.03 * fu;
                        float sweep = mix(0.22 + 0.4 * ex, 0.85, big) * sin(t * mix(2.2 + pers, 1.7, big) + ph);
                        p = crowdRotZ(p, sweep - 0.12);
                        float hide = 1.0 - card;
                        p *= hide;
                        // the flag rides in the fan's raised hand: lean with the body about the hips
                        float bigS = mix(1.0, 1.8, big);
                        vec3 hand = vec3(${FLAG_HAND.join(", ")});
                        vec3 ps = hand + p * bigS;
                        vec3 Hp = vec3(0.0, 0.26, 0.0);
                        ps = Hp + crowdRotX(ps - Hp, lean);
                        p = (ps - hand) / bigS;
                        lift /= bigS;
                    }
                    #endif
                    positionUpdated = p;
                    positionUpdated.y += lift;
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
    if (kind === "flag" || kind === "card") m.backFaceCulling = false;
    new CrowdPlugin(m, kind, tex, state);
    const toon = new ToonPlugin(m);
    toon.rimStrength = 0.05;
    if (kind === "card") toon.halftone = 0.25;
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
            const flash = Math.floor(t * 3) % 2 === 0;
            lowerWord(ctx, "SHOWTIME", flash ? S[2] : PALETTE.paper, x0, W);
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
            // the flag across the upper tier, the code flashing on the lower
            drawFlag(ctx, d.nation, x0, UPPER.top, W, UPPER.rows);
            markLetter(x0, UPPER.top, W, UPPER.rows);
            ctx.fillStyle = PALETTE.ink;
            ctx.fillRect(x0, LOWER.top, W, LOWER.rows);
            const on = Math.floor(t * 2.5) % 2 === 0;
            lowerWord(ctx, d.nation.code, on ? S[2] : PALETTE.paper, x0, W);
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
            for (let j = 0; j <= seg; j++) {
                const a = (j / seg) * Math.PI * 2;
                g.vertex(x + Math.sin(a) * rx, y, z + Math.cos(a) * rz, mask);
            }
        }
        for (let i = 0; i < rings.length - 1; i++) {
            for (let j = 0; j < seg; j++) {
                const a = from + i * (seg + 1) + j;
                g.quad(a, a + 1, a + seg + 2, a + seg + 1);
            }
        }
        const cy = (rings[0][0] + rings[rings.length - 1][0]) / 2;
        g.orient((px, py, pz) => [px - x, (py - cy) * 0.2, pz - z], fromI);
        const cap = (ring: number, up: boolean) => {
            const c = g.vertex(x, rings[ring][0], z, mask);
            const f = g.indices.length;
            for (let j = 0; j < seg; j++) g.tri(c, from + ring * (seg + 1) + j, from + ring * (seg + 1) + j + 1);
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
 * 5-6 left thigh / shin, 7-8 right, 9 head. `fine` picks the near or the far level of detail.
 */
function buildFan(fine: boolean): FanBuilder {
    const f = new FanBuilder();
    const seg = fine ? 8 : 6;
    const lim = fine ? 5 : 4;
    // torso: hips in the seat, a waist, the chest and round shoulders, up into the neck
    f.lathe(
        0,
        0.0,
        fine
            ? [
                  [0.2, 0.12, 0.1],
                  [0.3, 0.15, 0.125],
                  [0.43, 0.135, 0.108],
                  [0.57, 0.152, 0.115],
                  [0.665, 0.163, 0.108],
                  [0.72, 0.1, 0.075],
              ]
            : [
                  [0.2, 0.13, 0.11],
                  [0.43, 0.14, 0.11],
                  [0.66, 0.16, 0.108],
                  [0.72, 0.09, 0.07],
              ],
        seg,
        M_SHIRT,
        0,
        true,
        true
    );
    f.tube([0, 0.69, 0.0], [0, 0.83, 0.0], 0.05, 0.046, fine ? 6 : 4, M_SKIN, 0, false, false);
    // head
    f.ellipsoid([0, 0.93, 0.0], [0.168, 0.164, 0.158], fine ? 10 : 7, fine ? 7 : 5, M_SKIN, 9);
    if (fine) {
        // ears
        for (const sx of [1, -1]) f.ellipsoid([sx * 0.163, 0.915, -0.005], [0.022, 0.034, 0.02], 4, 3, M_SKIN, 9);
    }
    for (const sx of [1, -1]) {
        const up = sx > 0 ? 1 : 3;
        const S: V3 = [sx * 0.19, 0.655, 0.0];
        const at = (dx: number, dy: number, dz = 0): V3 => [S[0] + sx * dx, S[1] + dy, S[2] + dz];
        // a T-shirt sleeve, the bare upper arm, the forearm and a mitten hand
        f.tube(at(0, 0.025), at(0.004, -0.1), 0.056, 0.05, lim, M_SHIRT, up, true, true);
        f.tube(at(0.004, -0.09), at(0.012, -0.2), 0.04, 0.037, lim, M_SKIN, up, false, true);
        f.tube(at(0.012, -0.2), at(0.012, -0.37), 0.037, 0.031, lim, M_SKIN, up + 1, true, false);
        f.ellipsoid(at(0.012, -0.405, 0.004), [0.033, 0.043, 0.026], fine ? 6 : 4, fine ? 4 : 3, M_SKIN, up + 1);
        // legs: thighs along the seat, shins down to the floor, shoes
        const thigh = sx > 0 ? 5 : 7;
        const H: V3 = [sx * 0.085, 0.25, 0.03];
        f.tube([H[0], H[1], H[2] - 0.02], [H[0], H[1] + 0.005, H[2] + 0.25], 0.07, 0.056, lim, M_PANTS, thigh, true, true);
        f.tube([H[0], H[1], H[2] + 0.25], [H[0], H[1] - 0.215, H[2] + 0.25], 0.052, 0.042, lim, M_PANTS, thigh + 1, false, false);
        f.ellipsoid([H[0], H[1] - 0.232, H[2] + 0.285], [0.05, 0.034, 0.082], fine ? 6 : 4, 3, M_SHOE, thigh + 1);
    }
    return f;
}

/** Hair styles (all ride the head bone): crop, bob, bun, curls. */
function buildHair(style: number, seg: number): GeoBuilder {
    const g = new GeoBuilder();
    const cy = 0.93;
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
    // the hairline: high over the forehead, low at the nape
    const line = (front: number, back: number) => (ph: number) => front + (back - front) * (0.5 - 0.5 * Math.cos(ph));
    switch (style) {
        case 0:
            shell(() => 0.18, line(1.0, 2.05), 4);
            break;
        case 1:
            // a bob to the jaw, the ends flicking out
            shell((th) => 0.182 + Math.max(0, th - 1.5) * 0.05, line(1.05, 2.55), 5);
            break;
        case 2:
            shell(() => 0.178, line(1.0, 2.0), 4);
            g.ellipsoid(0, cy + 0.11, -0.13, 0.068, 0.064, 0.064, new Color3(1, 1, 1), Math.max(5, seg - 3), Math.max(4, seg - 6));
            break;
        default:
            // curls: a bigger, bumpy cloud
            shell((th, ph) => 0.205 + 0.012 * Math.sin(ph * 7) * Math.sin(th * 5), line(1.12, 2.15), seg > 8 ? 6 : 4, -0.02);
            break;
    }
    return g;
}

/** Sun hats and caps. */
function buildHat(kind: number): GeoBuilder {
    const g = new GeoBuilder();
    const white = new Color3(1, 1, 1);
    if (kind === 0) {
        g.cylinder(0, 1.035, -0.01, 0.29, 0.27, 1.06, white, 12);
        g.cylinder(0, 1.05, -0.01, 0.185, 0.16, 1.17, white, 12);
    } else {
        // a cap with its peak to the front
        g.ellipsoid(0, 1.02, -0.01, 0.19, 0.12, 0.19, white, 10, 5);
        g.box(0, 1.03, 0.2, 0.2, 0.014, 0.16, [1, 1, 1]);
    }
    return g;
}

export interface CrowdOptions {
    /** Height of the seat pan above a seat's origin: the fans sit on it and their feet find the floor. */
    seatTop?: number;
}

/** Angular slices of the bowl: each is culled on its own and picks its own level of detail. */
const SECTORS = 12;
/** Slices nearer the camera than this (metres) draw the fine fans. */
const LOD_NEAR = 42;

interface Sector {
    min: Vector3;
    max: Vector3;
    fine: Mesh[];
    coarse: Mesh[];
    /** drawn at any distance (hats) */
    always: Mesh[];
    near: boolean | null;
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
}

export class Crowd {
    /** Every crowd mesh (parent them to the venue). */
    public readonly meshes: Mesh[] = [];
    /** Fewer polygons everywhere (low quality). */
    public static lowDetail = false;
    private _t = 0;
    private _excite = 0.15;
    private _exciteTarget = 0.15;
    private _wave = 0;
    private _waveTarget = 0;
    private readonly _cardMesh: Mesh;
    private readonly _cardTex: DynamicTexture;
    private readonly _cardCtx: CanvasRenderingContext2D;
    private _cards = 0;
    private _design: CardDesign | null = null;
    private _pending: CardDesign | null = null;
    private _hold = 0;
    private _designT = 0;
    private _animated = false;
    private _redraw = 0;
    private readonly _state: CrowdState = { time: 0, excite: 0.15, wave: 0, cards: 0, look: new Vector3(0, 1, 0), lookWeight: 0, eye: new Vector3(0, -1000, 0) };
    private readonly _sectors: Sector[] = [];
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
        const fw = 48;
        const fh = 32;
        const flagTex = new DynamicTexture("crowdFlags", { width: FLAG_COLS * fw, height: FLAG_ROWS * fh }, scene, false);
        const fctx = flagTex.getContext() as unknown as CanvasRenderingContext2D;
        const flagNations = NATIONS.slice(0, FLAG_COLS * FLAG_ROWS);
        flagNations.forEach((n, i) => drawFlag(fctx, n, (i % FLAG_COLS) * fw, Math.floor(i / FLAG_COLS) * fh, fw, fh));
        flagTex.update(true);

        // --- the meshes every slice of the bowl shares ---
        const fanMat = crowdMaterial(scene, "crowdFanMat", "fan", null, st);
        const wearMat = crowdMaterial(scene, "crowdWearMat", "headwear", null, st);
        const fanMesh = (fine: boolean) => {
            const f = buildFan(fine);
            const mesh = f.g.build(fine ? "crowdFan" : "crowdFanFar", scene, fanMat);
            const bones = new Float32Array(f.bones.length * 2);
            for (let i = 0; i < f.bones.length; i++) bones[i * 2] = f.bones[i];
            mesh.setVerticesData("crowdBone", bones, false, 2);
            return mesh;
        };
        const fanFine = fanMesh(true);
        const fanCoarse = fanMesh(false);
        const hairFine = [0, 1, 2, 3].map((k) => buildHair(k, 12).build(`crowdHair${k}`, scene, wearMat));
        const hairCoarse = [0, 1, 2, 3].map((k) => buildHair(k, 7).build(`crowdHairFar${k}`, scene, wearMat));
        const hats = [0, 1].map((k) => buildHat(k).build(`crowdHat${k}`, scene, wearMat));
        // --- the card every fan keeps under their seat ---
        const card = new GeoBuilder();
        card.box(0, 1.27, 0.21, 0.57, 0.5, 0.02, [1, 1, 1]);
        this._cardMesh = card.build("crowdCard", scene, crowdMaterial(scene, "crowdCardMat", "card", this._cardTex, st), { flat: true });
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
        const sectors = Array.from({ length: SECTORS }, () => ({
            fan: new Bucket(),
            hair: [new Bucket(), new Bucket(), new Bucket(), new Bucket()],
            hats: [new Bucket(), new Bucket()],
            min: new Vector3(Infinity, Infinity, Infinity),
            max: new Vector3(-Infinity, -Infinity, -Infinity),
        }));
        const cards = new Bucket();
        const flags = new Bucket();
        const mat = new Float32Array(16);
        const m = new Matrix();
        const q = new Quaternion();
        const scale = new Vector3();
        const pos = new Vector3();
        const hand = new Matrix();
        const flagWorld = new Matrix();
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
            const flagger = role < 0.03 ? (role < 0.007 ? 2 : 1) : 0;
            const seatSeed = rnd();
            seatV.set([seatSeed, cu, cv, flagger]);
            const opts = BAND_SHIRTS[s.band] ?? BAND_SHIRTS[0];
            // children's feet dangle short of the floor
            rgb(colA, pick(opts), Math.max(-0.15, Math.min(kid ? 0.03 : 0.6, sit / sc)));
            rgb(colB, Color3.FromHexString(pick(SKINS)), Math.floor(rnd() * 4));
            const sec = sectors[Math.min(SECTORS - 1, Math.floor(((Math.atan2(s.z, s.x) + Math.PI) / (Math.PI * 2)) * SECTORS))];
            sec.fan.add(mat, seatV, colA, colB);
            sec.min.minimizeInPlaceFromFloats(pos.x, pos.y, pos.z);
            sec.max.maximizeInPlaceFromFloats(pos.x, pos.y, pos.z);
            // hair (a few are bald), and a sun hat or a cap on some
            const hat = rnd() < 0.2 ? (rnd() < 0.6 ? 0 : 1) : -1;
            const hr = rnd();
            const style = hat >= 0 ? (hr < 0.6 ? 0 : 1) : hr < 0.36 ? 0 : hr < 0.62 ? 1 : hr < 0.76 ? 2 : 3;
            const grey = !kid && rnd() < 0.08;
            rgb(col, Color3.FromHexString(grey ? pick(GREYS) : pick(HAIRS)));
            if (kid || hat >= 0 || rnd() > 0.05) sec.hair[style].add(mat, seatV, col);
            if (hat >= 0) {
                rgb(col, Color3.FromHexString(pick(HATS)));
                sec.hats[hat].add(mat, seatV, col);
            }
            const bc = BAND_CARDS[s.band] ?? BAND_CARDS[0];
            rgb(col, bc);
            cards.add(mat, seatV, col);
            if (flagger) {
                const big = flagger === 2 ? 1.8 : 1;
                Matrix.ComposeToRef(new Vector3(big, big, big), Quaternion.Identity(), new Vector3(FLAG_HAND[0], FLAG_HAND[1], FLAG_HAND[2]), hand);
                hand.multiplyToRef(m, flagWorld);
                const fi = Math.floor(rnd() * flagNations.length);
                // the atlas is uploaded flipped: a cell's top edge sits at v = 1 - row / rows
                col.set([seatSeed, (fi % FLAG_COLS) / FLAG_COLS, 1 - Math.floor(fi / FLAG_COLS) / FLAG_ROWS, flagger]);
                flags.add(flagWorld.m, col, col);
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
            const sector: Sector = { min: sec.min.clone(), max: sec.max.clone(), fine: [], coarse: [], always: [], near: null };
            const box = { min: sec.min, max: sec.max };
            const add = (base: Mesh, b: Bucket, attrs: "fan" | "color", list: Mesh[]) => {
                if (!b.count) return;
                // thin-instance buffers live on the geometry: every slice needs its own copy
                const mesh = base.clone(`${base.name}_${si}`).makeGeometryUnique();
                setup(mesh, b, attrs, box);
                list.push(mesh);
            };
            add(fanFine, sec.fan, "fan", sector.fine);
            add(fanCoarse, sec.fan, "fan", sector.coarse);
            sec.hair.forEach((b, k) => {
                add(hairFine[k], b, "color", sector.fine);
                add(hairCoarse[k], b, "color", sector.coarse);
            });
            sec.hats.forEach((b, k) => add(hats[k], b, "color", sector.always));
            this._sectors.push(sector);
            si++;
        }
        for (const base of [fanFine, fanCoarse, ...hairFine, ...hairCoarse, ...hats]) base.dispose();
        setup(this._cardMesh, cards, "color", null);
        this._cardMesh.setEnabled(false);
        if (flags.count) setup(flagMesh, flags, "none", null);
        else flagMesh.dispose();
    }

    /** Hides or shows the whole crowd. */
    public set visible(v: boolean) {
        this._visible = v;
        for (const s of this._sectors) s.near = null;
        if (!v) for (const mesh of this.meshes) mesh.setEnabled(false);
        else this._lod();
    }

    /**
     * Where the stand should look (world space): usually the camera's subject. Fans close to the
     * camera look into the lens instead.
     */
    public lookAt(target: Vector3 | null, weight = 0.85): void {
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
        if (cam) this._toCrowd(cam.globalPosition, p);
        else p.set(0, 1e4, 0);
        this._state.eye.copyFrom(p);
        for (const s of this._sectors) {
            const dx = Math.max(s.min.x - p.x, 0, p.x - s.max.x);
            const dy = Math.max(s.min.y - p.y, 0, p.y - s.max.y);
            const dz = Math.max(s.min.z - p.z, 0, p.z - s.max.z);
            const near = !Crowd.lowDetail && dx * dx + dy * dy + dz * dz < LOD_NEAR * LOD_NEAR;
            if (near === s.near) continue;
            if (s.near === null) for (const mesh of s.always) mesh.setEnabled(true);
            s.near = near;
            for (const mesh of s.fine) mesh.setEnabled(near);
            for (const mesh of s.coarse) mesh.setEnabled(!near);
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
                this._redraw = 1 / 12;
                drawDesign(this._cardCtx, this._design, this._designT);
                this._cardTex.update(false);
            }
        }
        this._cardMesh.setEnabled(this._visible && this._cards > 0);
        const st = this._state;
        st.time = this._t;
        st.excite = this._excite;
        st.wave = this._wave;
        st.cards = this._cards;
        this._lod();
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
