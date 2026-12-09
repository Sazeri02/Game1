import { Color3, Constants, DynamicTexture, MaterialPluginBase, Matrix, Mesh, Quaternion, StandardMaterial, Vector3, type Material, type Scene, type UniformBuffer } from "../engine/babylon";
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

type Kind = "body" | "face" | "head" | "card" | "flag";

class CrowdPlugin extends MaterialPluginBase {
    public static time = 0;
    public static excite = 0.15;
    public static wave = 0;
    public static cards = 0;

    constructor(
        material: Material,
        private readonly _kind: Kind,
        private readonly _tex: DynamicTexture | null
    ) {
        super(material, "Crowd", 150, { CROWD: false, CROWD_ARMS: false, CROWD_CARD: false, CROWD_FLAG: false, CROWD_TEX: false, CROWD_FACE: false }, true, true);
    }

    public override prepareDefines(defines: any): void {
        defines.CROWD = true;
        defines.CROWD_ARMS = this._kind === "body";
        defines.CROWD_CARD = this._kind === "card";
        defines.CROWD_FLAG = this._kind === "flag";
        defines.CROWD_TEX = this._kind === "card" || this._kind === "flag";
        defines.CROWD_FACE = this._kind === "face";
    }

    public override getClassName(): string {
        return "CrowdPlugin";
    }

    public override getAttributes(attributes: string[]): void {
        attributes.push("crowdSeat");
    }

    public override getSamplers(samplers: string[]): void {
        samplers.push("crowdTexSampler");
    }

    public override getUniforms() {
        return {
            ubo: [{ name: "crowdParams", size: 4, type: "vec4" }],
            vertex: `#ifdef CROWD
                uniform vec4 crowdParams;
            #endif`,
            fragment: `#ifdef CROWD
                uniform vec4 crowdParams;
            #endif`,
        };
    }

    public override bindForSubMesh(ubo: UniformBuffer): void {
        ubo.updateFloat4("crowdParams", CrowdPlugin.time, CrowdPlugin.excite, CrowdPlugin.wave, CrowdPlugin.cards);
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
                    #ifdef CROWD_FACE
                    varying vec3 vCrowdLocal;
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
                    #ifdef CROWD_FACE
                    {
                        // two printed dot eyes, like the athletes'
                        vec2 e = vec2(abs(vCrowdLocal.x) - 0.06, (vCrowdLocal.y - 0.95) * 0.75);
                        float eye = (1.0 - smoothstep(0.019, 0.026, length(e))) * step(0.08, vCrowdLocal.z);
                        baseColor.rgb = mix(baseColor.rgb, vec3(0.12, 0.1, 0.18), eye);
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
                #ifdef CROWD_FACE
                varying vec3 vCrowdLocal;
                #endif
                float crowdHash(float n) { return fract(sin(n * 91.345) * 43758.5453); }
                vec3 crowdRotX(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(p.x, p.y * c - p.z * s, p.y * s + p.z * c); }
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
                    float bob = 0.025 * sin(t * (1.3 + fract(seed * 3.7) * 0.8) + ph)
                              + ex * 0.16 * abs(sin(t * (5.5 + fract(seed * 3.1) * 2.5) + ph));
                    float lift = bob * (1.0 - card * 0.8) + wave * 0.35 + stand * 0.3 * (1.0 - card);
                    vec3 p = position;
                    #ifdef CROWD_FACE
                    vCrowdLocal = position;
                    #endif
                    #ifdef CROWD_ARMS
                    {
                        float armMask = step(0.18, abs(p.x));
                        float right = step(0.0, p.x);
                        float raise = clamp(ex * 1.3 + wave, 0.0, 1.0) * (0.8 + 0.2 * sin(t * 9.0 + ph));
                        raise = max(raise, card);
                        raise = max(raise, step(0.5, crowdSeat.w) * right * (1.0 - card));
                        // half the stand claps along when it is warm
                        float clap = smoothstep(0.12, 0.3, crowdParams.y) * (1.0 - smoothstep(0.55, 0.85, ex)) * (1.0 - card) * step(0.45, fract(seed * 13.7));
                        clap *= 1.0 - raise;
                        float beat = abs(sin(t * 6.5 + ph));
                        float side = sign(p.x);
                        float inward = (0.235 - (0.11 + 0.06 * beat)) * clap;
                        p.x -= side * inward * armMask;
                        p.z += 0.15 * clap * armMask;
                        p.y += 0.1 * clap * armMask;
                        p.y = mix(p.y, 2.0 * 0.74 - p.y, raise * armMask);
                        p.x *= 1.0 + 0.25 * raise * armMask * (1.0 - card * 0.6);
                    }
                    #endif
                    #ifdef CROWD_CARD
                    {
                        vec3 pivot = vec3(0.0, 1.02, 0.1);
                        float a = (1.0 - card) * 1.45;
                        float sc = smoothstep(0.0, 0.3, card);
                        p = pivot + crowdRotX(p - pivot, a) * sc;
                        normalUpdated = crowdRotX(normal, a);
                        vCrowdUV = crowdSeat.yz;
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
                        lift /= mix(1.0, 1.8, big);
                    }
                    #endif
                    positionUpdated = p;
                    positionUpdated.y += lift;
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
const HAIRS = ["#2b1d16", "#4a2c1c", "#7a4a26", "#b5703a", "#e0b25c", "#1d1d2a", "#8a8a96", "#c43a2a"];
const HATS = [PALETTE.paper, PALETTE.paper, "#f5c54a", "#e4472f", "#2f58b8", "#2a9d8f", "#f2913a"];

function crowdMaterial(scene: Scene, name: string, kind: Kind, tex: DynamicTexture | null = null): StandardMaterial {
    const m = new StandardMaterial(name, scene);
    m.diffuseColor = new Color3(1, 1, 1);
    m.specularColor = new Color3(0, 0, 0);
    if (kind === "flag" || kind === "card") m.backFaceCulling = false;
    new CrowdPlugin(m, kind, tex);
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

export class Crowd {
    public readonly meshes: Mesh[] = [];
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
    /** Seats that can print a mosaic. */
    public readonly cardSeats: number;

    constructor(scene: Scene, seats: Seat[]) {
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

        // --- body: torso + arms (arms are |x| > 0.18 so the shader can lift them) ---
        const body = new GeoBuilder();
        body.box(0, 0.48, 0.03, 0.34, 0.52, 0.26, [1, 1, 1]);
        body.box(0, 0.25, 0.2, 0.3, 0.12, 0.3, [1, 1, 1]);
        body.box(0.235, 0.56, 0.02, 0.1, 0.34, 0.11, [1, 1, 1]);
        body.box(-0.235, 0.56, 0.02, 0.1, 0.34, 0.11, [1, 1, 1]);
        const bodyMesh = body.build("crowdBody", scene, crowdMaterial(scene, "crowdBodyMat", "body"), { flat: true });
        // --- head ---
        const head = new GeoBuilder();
        const seg = 7;
        const rings = 5;
        const r = 0.17;
        const cy = 0.93;
        const sphere = (g: GeoBuilder, rx: number, ry: number, y0: number, th1: number, ringsN: number, zOff = 0) => {
            const start = g.vertexCount;
            for (let i = 0; i <= ringsN; i++) {
                const th = (i / ringsN) * th1;
                for (let j = 0; j <= seg; j++) {
                    const ph = (j / seg) * Math.PI * 2;
                    g.vertex(rx * Math.sin(th) * Math.sin(ph), y0 + ry * Math.cos(th), zOff + rx * Math.sin(th) * Math.cos(ph));
                }
            }
            for (let i = 0; i < ringsN; i++) {
                for (let j = 0; j < seg; j++) {
                    const a = start + i * (seg + 1) + j;
                    g.quad(a, a + seg + 1, a + seg + 2, a + 1);
                }
            }
        };
        sphere(head, r, r * 1.05, cy, Math.PI, rings);
        head.orient((x, y, z) => [x, y - cy, z]);
        const headMesh = head.build("crowdHead", scene, crowdMaterial(scene, "crowdHeadMat", "face"));
        // --- hair cap ---
        const hair = new GeoBuilder();
        {
            // a cap of hair that sits high on the forehead and low at the nape
            const rings2 = 3;
            for (let i = 0; i <= rings2; i++) {
                for (let j = 0; j <= seg; j++) {
                    const ph = (j / seg) * Math.PI * 2;
                    const th = (i / rings2) * Math.PI * (0.34 + 0.28 * (0.5 - 0.5 * Math.cos(ph)));
                    hair.vertex(0.184 * Math.sin(th) * Math.sin(ph), cy + 0.012 + 0.19 * Math.cos(th), -0.012 + 0.184 * Math.sin(th) * Math.cos(ph));
                }
            }
            for (let i = 0; i < rings2; i++) {
                for (let j = 0; j < seg; j++) {
                    const a = i * (seg + 1) + j;
                    hair.quad(a, a + seg + 1, a + seg + 2, a + 1);
                }
            }
        }
        hair.orient((x, y, z) => [x, y - cy, z + 0.02]);
        const hairMesh = hair.build("crowdHair", scene, crowdMaterial(scene, "crowdHairMat", "head"));
        // --- sun hats (a summer crowd) ---
        const hat = new GeoBuilder();
        const white = new Color3(1, 1, 1);
        hat.cylinder(0, 1.035, -0.01, 0.29, 0.27, 1.06, white, 9);
        hat.cylinder(0, 1.05, -0.01, 0.185, 0.16, 1.17, white, 9);
        const hatMesh = hat.build("crowdHat", scene, crowdMaterial(scene, "crowdHatMat", "head"), { flat: true });
        // --- the card every fan keeps under their seat ---
        const card = new GeoBuilder();
        card.box(0, 1.27, 0.1, 0.57, 0.5, 0.02, [1, 1, 1]);
        this._cardMesh = card.build("crowdCard", scene, crowdMaterial(scene, "crowdCardMat", "card", this._cardTex), { flat: true });
        // --- hand flags: stick from the hand (origin), cloth on top ---
        const flag = new GeoBuilder();
        flag.box(0, 0.48, 0, 0.025, 0.96, 0.025, hexC(PALETTE.ink));
        const nx = 6;
        const start = flag.vertexCount;
        for (let j = 0; j <= 1; j++) for (let i = 0; i <= nx; i++) flag.vertex(0.02 + (i / nx) * 0.72, 0.95 - 0.46 + j * 0.46, 0, [1, 1, 1]);
        for (let i = 0; i < nx; i++) flag.quad(start + i, start + i + 1, start + nx + 2 + i, start + nx + 1 + i);
        const flagMesh = flag.build("crowdFlag", scene, crowdMaterial(scene, "crowdFlagMat", "flag", flagTex), { flat: true });

        // --- instances ---
        const n = seats.length;
        const matrices = new Float32Array(n * 16);
        const seatData = new Float32Array(n * 4);
        const shirt = new Float32Array(n * 4);
        const skin = new Float32Array(n * 4);
        const hairC = new Float32Array(n * 4);
        const cardC = new Float32Array(n * 4);
        const hatM: number[] = [];
        const hatSeat: number[] = [];
        const hatC: number[] = [];
        const flagM: number[] = [];
        const flagSeat: number[] = [];
        const m = new Matrix();
        const q = new Quaternion();
        const scale = new Vector3();
        const hand = new Matrix();
        const flagWorld = new Matrix();
        let seed = 99;
        const rnd = () => {
            seed = (seed * 16807) % 2147483647;
            return seed / 2147483647;
        };
        let onCards = 0;
        for (let i = 0; i < n; i++) {
            const s = seats[i];
            const yaw = s.yaw + (rnd() - 0.5) * 0.4;
            Quaternion.RotationYawPitchRollToRef(yaw, 0, 0, q);
            const sc = 0.9 + rnd() * 0.25;
            scale.set(sc, sc, sc);
            Matrix.ComposeToRef(scale, q, new Vector3(s.x + (rnd() - 0.5) * 0.12, s.y, s.z), m);
            m.copyToArray(matrices, i * 16);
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
            seatData.set([seatSeed, cu, cv, flagger], i * 4);
            const opts = BAND_SHIRTS[s.band] ?? BAND_SHIRTS[0];
            const c1 = opts[Math.floor(rnd() * opts.length)];
            shirt.set([c1.r, c1.g, c1.b, 1], i * 4);
            const c2 = Color3.FromHexString(SKINS[Math.floor(rnd() * SKINS.length)]);
            skin.set([c2.r, c2.g, c2.b, 1], i * 4);
            const c3 = Color3.FromHexString(HAIRS[Math.floor(rnd() * HAIRS.length)]);
            hairC.set([c3.r, c3.g, c3.b, 1], i * 4);
            const bc = BAND_CARDS[s.band] ?? BAND_CARDS[0];
            cardC.set([bc.r, bc.g, bc.b, 1], i * 4);
            if (rnd() < 0.2) {
                for (let k = 0; k < 16; k++) hatM.push(matrices[i * 16 + k]);
                hatSeat.push(seatSeed, cu, cv, flagger);
                const hc = Color3.FromHexString(HATS[Math.floor(rnd() * HATS.length)]);
                hatC.push(hc.r, hc.g, hc.b, 1);
            }
            if (flagger) {
                const big = flagger === 2 ? 1.8 : 1;
                Matrix.ComposeToRef(new Vector3(big, big, big), Quaternion.Identity(), new Vector3(0.3, 1.02, 0.1), hand);
                hand.multiplyToRef(m, flagWorld);
                for (let k = 0; k < 16; k++) flagM.push(flagWorld.m[k]);
                const fi = Math.floor(rnd() * flagNations.length);
                // the atlas is uploaded flipped: a cell's top edge sits at v = 1 - row / rows
                flagSeat.push(seatSeed, (fi % FLAG_COLS) / FLAG_COLS, 1 - Math.floor(fi / FLAG_COLS) / FLAG_ROWS, flagger);
            }
        }
        this.cardSeats = onCards;
        const setup = (mesh: Mesh, mats: Float32Array, seatsBuf: Float32Array, colors: Float32Array | null) => {
            mesh.thinInstanceSetBuffer("matrix", mats, 16, true);
            mesh.thinInstanceSetBuffer("crowdSeat", seatsBuf, 4, true);
            if (colors) mesh.thinInstanceSetBuffer("color", colors, 4, true);
            mesh.alwaysSelectAsActiveMesh = true;
            mesh.metadata = { noInk: true };
            mesh.doNotSyncBoundingInfo = true;
            this.meshes.push(mesh);
        };
        setup(bodyMesh, matrices.slice(), seatData.slice(), shirt);
        setup(headMesh, matrices.slice(), seatData.slice(), skin);
        setup(hairMesh, matrices.slice(), seatData.slice(), hairC);
        if (hatC.length) setup(hatMesh, new Float32Array(hatM), new Float32Array(hatSeat), new Float32Array(hatC));
        else hatMesh.dispose();
        setup(this._cardMesh, matrices.slice(), seatData.slice(), cardC);
        if (flagSeat.length) setup(flagMesh, new Float32Array(flagM), new Float32Array(flagSeat), null);
        else flagMesh.dispose();
        this._cardMesh.setEnabled(false);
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
        this._cardMesh.setEnabled(this._cards > 0);
        CrowdPlugin.time = this._t;
        CrowdPlugin.excite = this._excite;
        CrowdPlugin.wave = this._wave;
        CrowdPlugin.cards = this._cards;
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
