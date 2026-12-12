import { Color3, MaterialPluginBase, StandardMaterial, type Material, type Scene, type UniformBuffer } from "./babylon";
import { ToonPlugin } from "./toon";

/**
 * Athlete faces. The vertex stage shapes the expression and the fragment stage inks it.
 *
 * Eyes, brows, mouth and blush are not separate meshes: this plugin draws them on the head's own
 * surface from a handful of live parameters (lid openness, squint, the "^ ^" arch, gaze, pupil,
 * brow lift and angle, mouth width, smile, opening, teeth, tongue). The athlete eases every
 * parameter with springs (characters/athlete.ts), so a face never swaps one drawing for another:
 * a smile widens into a grin, lids sweep down in a blink and the eyes dart about between looks.
 *
 * Face space: the head is star-shaped about its centre, so each surface point is addressed by its
 * longitude and latitude from the centre, times the head radius: metres along the surface, with
 * +u toward the athlete's left (the viewer's right) and +v up.
 */

/** One athlete's fixed facial proportions and colours. */
export interface FaceLook {
    /** Iris colour at the top of the eye (deep) and lit at the bottom. */
    iris: Color3;
    irisLight: Color3;
    lash: Color3;
    brow: Color3;
    lashes: boolean;
    /** Eye centre (|u|, v), half-width and half-height of the open eye, metres. */
    eyeX: number;
    eyeY: number;
    eyeA: number;
    eyeB: number;
    /** Outer corners up (+) or down (-). */
    tilt: number;
    /** Iris size relative to the eye. */
    irisSize: number;
    /** Brow and mouth heights (v), metres. */
    browY: number;
    mouthY: number;
    browWeight: number;
    browAngle: number;
    mouthWidth: number;
    smile: number;
    skew: number;
    feature?: "freckles" | "mole" | "moustache" | "stubble";
}

export class FacePlugin extends MaterialPluginBase {
    /** openL, openR (lids: 0 shut, 1 rest, above 1 wide), lower-lid raise, "^ ^" arch. */
    public readonly eye = new Float32Array([1, 1, 0, 0]);
    /** Eye scale x, y; gaze x, y (-1..1 of the eye). */
    public readonly eye2 = new Float32Array([1, 1, 0, 0]);
    /** Pupil size, lashes (0/1), lid crease strength, brow weight. */
    public readonly eye3 = new Float32Array([1, 0, 1, 0]);
    /** Brow lift (m), angle (rad, + knits the inner ends down), arch, asymmetry. */
    public readonly brow = new Float32Array([0, 0, 0.6, 0]);
    /** Mouth width, smile (corners up +), opening above and below the lip line (m). */
    public readonly mouth = new Float32Array([1, 0.5, 0, 0]);
    /** Opening shape above / below (0.15 boxy .. 1 pointed), upper and lower teeth shown. */
    public readonly mouth2 = new Float32Array([0.5, 0.5, 0, 0]);
    /** Tongue, gritted-teeth gaps, blush, distinguishing feature. */
    public readonly mouth3 = new Float32Array([0, 0, 0, 0]);
    /** Head centre (head-node space) and radius. */
    public readonly geo = new Float32Array([0, 0, 0, 0.238]);
    public look: FaceLook;

    constructor(material: Material, look: FaceLook) {
        super(material, "Face", 270, { FACE: false }, true, true);
        this.look = look;
        this.eye3[1] = look.lashes ? 1 : 0;
        this.eye3[3] = look.browWeight;
        this.brow[3] = look.skew;
        this.mouth3[3] = look.feature ? { freckles: 1, mole: 2, moustache: 3, stubble: 4 }[look.feature] : 0;
    }

    public override getClassName(): string {
        return "FacePlugin";
    }

    public override prepareDefines(defines: any): void {
        defines.FACE = true;
    }

    public override getUniforms() {
        const v4 = ["faceEye", "faceEye2", "faceEye3", "faceBrow", "faceMouth", "faceMouth2", "faceMouth3", "faceGeo", "faceLayout", "faceLayout2"];
        const v3 = ["faceIris", "faceIrisLight", "faceLash", "faceBrowCol"];
        return {
            ubo: [...v4.map((name) => ({ name, size: 4, type: "vec4" })), ...v3.map((name) => ({ name, size: 3, type: "vec3" }))],
            vertex: `#ifdef FACE
                uniform vec4 faceEye, faceMouth, faceBrow, faceGeo, faceLayout, faceLayout2;
            #endif`,
            fragment: `#ifdef FACE
                ${v4.map((n) => `uniform vec4 ${n};`).join("\n")}
                ${v3.map((n) => `uniform vec3 ${n};`).join("\n")}
            #endif`,
        };
    }

    public override bindForSubMesh(ubo: UniformBuffer): void {
        const l = this.look;
        const e = this.eye;
        const e2 = this.eye2;
        const e3 = this.eye3;
        const b = this.brow;
        const m = this.mouth;
        const m2 = this.mouth2;
        const m3 = this.mouth3;
        const g = this.geo;
        ubo.updateFloat4("faceEye", e[0], e[1], e[2], e[3]);
        ubo.updateFloat4("faceEye2", e2[0], e2[1], e2[2], e2[3]);
        ubo.updateFloat4("faceEye3", e3[0], e3[1], e3[2], e3[3]);
        ubo.updateFloat4("faceBrow", b[0], b[1], b[2], b[3]);
        ubo.updateFloat4("faceMouth", m[0], m[1], m[2], m[3]);
        ubo.updateFloat4("faceMouth2", m2[0], m2[1], m2[2], m2[3]);
        ubo.updateFloat4("faceMouth3", m3[0], m3[1], m3[2], m3[3]);
        ubo.updateFloat4("faceGeo", g[0], g[1], g[2], g[3]);
        ubo.updateFloat4("faceLayout", l.eyeX, l.eyeY, l.eyeA, l.eyeB);
        ubo.updateFloat4("faceLayout2", l.tilt, l.irisSize, l.browY, l.mouthY);
        ubo.updateColor3("faceIris", l.iris);
        ubo.updateColor3("faceIrisLight", l.irisLight);
        ubo.updateColor3("faceLash", l.lash);
        ubo.updateColor3("faceBrowCol", l.brow);
    }

    public override getCustomCode(shaderType: string): { [pointName: string]: string } | null {
        if (shaderType === "vertex") {
            return {
                CUSTOM_VERTEX_DEFINITIONS: `
                    #ifdef FACE
                    varying vec3 vFaceP;
                    #endif
                `,
                CUSTOM_VERTEX_UPDATE_POSITION: `
                    #ifdef FACE
                    {
                        // Sample the rest surface, so the paint follows the muscles without sliding.
                        vFaceP = position;
                        vec3 v = position - faceGeo.xyz;
                        if (v.z > 0.02) {
                            vec3 d = normalize(v);
                            vec2 uv = vec2(atan(abs(d.x), d.z), asin(d.y)) * faceGeo.w;
                            vec2 q = uv - faceLayout.xy;
                            float lid = mix(faceEye.y, faceEye.x, step(0., v.x)) * (1. - faceEye.w);
                            // Soft eye socket with a convex cornea and raised brow ridge. The
                            // analytic gradient turns the surface normals with the moving lids.
                            vec2 eye = q / faceLayout.zw;
                            float d2 = dot(eye, eye);
                            float cornea = exp(-d2 * 0.94) * (0.013 + 0.007 * lid);
                            float socket = exp(-d2 * 0.44) * 0.013;
                            vec2 slope = eye * (1.88 * cornea - 0.88 * socket) / faceLayout.zw;
                            float ridgeY = uv.y - faceLayout2.z - faceBrow.x - q.x * faceBrow.y;
                            vec2 ridgeP = vec2(q.x * 13.0, ridgeY * 37.0);
                            float ridge = exp(-dot(ridgeP,ridgeP)) * 0.009;
                            slope += 2. * ridge * ridgeP * vec2(13.0, 37.0);
                            // Lift the cheeks into a smile, retract the lip line and drop the
                            // chin as the mouth opens. The jaw pivots well below the goggles.
                            float smile = clamp(faceMouth.y, 0., 1.);
                            vec2 cheekP = (uv - vec2(0.100, -0.083 + smile * 0.015)) * vec2(16., 24.);
                            float cheek = exp(-dot(cheekP,cheekP)) * (0.003 + smile * 0.007);
                            slope += 2. * cheek * cheekP * vec2(15.,24.);
                            float gape = clamp(20. * (faceMouth.z + faceMouth.w), 0., 1.);
                            float lipY = uv.y - faceLayout2.w - 0.011 * smile * (uv.x * uv.x * 210.0 - 0.45);
                            vec2 lipP = vec2(uv.x * 16., (lipY + 0.009) * 47.);
                            float lip = exp(-dot(lipP,lipP)) * (0.003 + 0.010 * gape);
                            slope -= lip * lipP * vec2(23., 70.);
                            positionUpdated += d * (cornea - socket + ridge + cheek - lip);
                            float jaw = smoothstep(0.10, 0.23, -uv.y) * (1. - smoothstep(0.08, 0.29, uv.x));
                            positionUpdated.y += cheek * 0.42 - jaw * 0.008 * gape;
                            #ifdef NORMAL
                                normalUpdated = normalize(normalUpdated + vec3(sign(v.x) * slope.x, slope.y, 0.));
                            #endif
                        }
                    }
                    #endif
                `,
            };
        }
        return {
            CUSTOM_FRAGMENT_DEFINITIONS: `
                #ifdef FACE
                varying vec3 vFaceP;
                vec3 faceEyeCol = vec3(0.);
                float faceEyeMask = 0.;
                float faceGlint = 0.;
                float faceAw = 1e-4;
                // 1 inside (d < 0) .. 0 outside, anti-aliased over about a pixel
                float faceIn(float d) {
                    return 1.0 - smoothstep(-faceAw, faceAw, d);
                }
                // approximate signed distance to an axis-aligned ellipse
                float faceEllipse(vec2 p, vec2 r) {
                    float k1 = length(p / r);
                    float k2 = length(p / (r * r));
                    return k1 * (k1 - 1.0) / max(k2, 1e-6);
                }
                // a stroke from a to b whose radius tapers from ra to rb
                float faceStroke(vec2 p, vec2 a, vec2 b, float ra, float rb) {
                    vec2 pa = p - a;
                    vec2 ba = b - a;
                    float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
                    return length(pa - ba * h) - mix(ra, rb, h);
                }
                // the lids at X (-1 inner corner .. 1 outer corner), in eye half-heights: (upper, lower)
                vec2 faceLids(float X, float open) {
                    float ax = min(abs(X), 1.0);
                    float rim = max(1.0 - ax * ax, 0.0);
                    float happy = faceEye.w;
                    // the upper lid is a full arch; the lower lid a shallower curve under the iris
                    float U0 = pow(rim, 0.65) * (1.0 - 0.38 * happy) + 0.07 * X * (1.0 - happy);
                    float L0 = -pow(rim, 0.70) * (0.91 + 0.09 * ax);
                    // squint: the lower lid rises flat under the eye
                    float Ls = mix(L0, -0.08 - 0.3 * pow(rim, 0.7), faceEye.z);
                    // "^ ^": the cheeks push the lower lid up into the arch of the upper
                    float L = mix(Ls, U0 - 0.015, happy);
                    float o = clamp(open, 0.0, 1.0);
                    // shut, the lids meet in a soft downward curve low on the eye
                    float meet = mix(L, -0.4 * pow(rim, 0.85), 0.45 * (1.0 - happy));
                    float U = mix(meet, U0, o) + max(open - 1.0, 0.0) * 0.7 * rim;
                    float Lo = mix(meet, L, o);
                    return vec2(U, min(Lo, U));
                }
                #endif
            `,
            CUSTOM_FRAGMENT_UPDATE_DIFFUSE: `
                #ifdef FACE
                {
                    vec3 fp = vFaceP - faceGeo.xyz;
                    vec3 fd = fp / max(length(fp), 1e-5);
                    vec2 f = vec2(atan(fd.x, fd.z), asin(clamp(fd.y, -1.0, 1.0))) * faceGeo.w;
                    // features live on the front of the head only (the longitude seam is at the back)
                    float front = step(0.08, fd.z);
                    faceAw = clamp(length(fwidth(f)) * 0.53, 2e-5, 0.013);
                    vec3 skin = baseColor.rgb;
                    vec3 col = skin;
                    float paint = 0.0;
                    float s = f.x >= 0.0 ? 1.0 : -1.0;

                    // Broad cheek colour and a little reflected light along the lower jaw.
                    // The button nose gets a small sun spot and a curved stroke on its underside.
                    vec2 cheek = vec2(abs(f.x) - faceLayout.x * 1.35, f.y + 0.069);
                    float cheekD = length(cheek / vec2(0.048, 0.025));
                    float flush = (1.0 - smoothstep(0.12, 1.4, cheekD)) * front;
                    col = mix(col, skin * vec3(1.03, 0.62, 0.59) + vec3(0.08, 0.01, 0.02), flush * 0.46);
                    vec2 noseP = f - vec2(0., -0.042);
                    float arc = length(vec2(noseP.x, noseP.y * 1.32));
                    float curve = faceIn(max(abs(arc - 0.025) - 0.0017, noseP.y + 0.009));
                    vec2 wing = vec2(abs(noseP.x) - 0.013, noseP.y + 0.014);
                    float nostril = faceIn(faceEllipse(wing, vec2(0.004, 0.0025)));
                    vec2 bridge = noseP * vec2(32., 26.);
                    col *= 1. - front * 0.16 * exp(-dot(bridge, bridge)) * smoothstep(0.003,0.018,-noseP.y);
                    float glow = faceIn(faceEllipse(noseP - vec2(0.004, 0.005), vec2(0.009, 0.005)));
                    col = mix(col, skin * vec3(0.71, 0.38, 0.39), max(curve * 0.58, nostril) * front);
                    col += vec3(0.15, 0.124, 0.09) * glow * front;

                    // Personal details use the same curved coordinate system as the expression.
                    float feature = faceMouth3.w;
                    if (feature == 1.0) {
                        vec2 c = vec2(cheek.x, cheek.y - s * 0.002);
                        float d = min(length(c - vec2(-0.022, -0.003)) - 0.0035, length(c - vec2(0.019, 0.004)) - 0.0038);
                        d = min(d, length(c - vec2(0.002, -0.009)) - 0.0031);
                        d = min(d, length(c - vec2(-0.009, 0.005)) - 0.0027);
                        d = min(d, length(c - vec2(0.032, -0.007 * s)) - 0.0024);
                        d = min(d, length(c - vec2(-0.037, 0.004)) - 0.0026);
                        col = mix(col, skin * vec3(0.51, 0.31, 0.32), faceIn(d) * front * 0.61);
                    } else if (feature == 2.0) {
                        float mole = faceIn(length(f - vec2(-0.114, -0.091)) - 0.0045);
                        col = mix(col, faceLash, mole * front * 0.9);
                    } else if (feature == 3.0) {
                        // Twin sweeping wings with a part at the philtrum, lifting with the smile.
                        float u = clamp(abs(f.x) / 0.092, 0., 1.);
                        float y = -0.082 + 0.007 * faceMouth.y * u - 0.023 * u * u + 0.026 * pow(u, 6.) + faceMouth.z * 0.43;
                        float w = (0.011 + 0.014 * sin(pow(u, 0.65) * 3.14159)) * (1.0 - u * u);
                        float d = max(abs(f.y - y) - w, abs(f.x) - 0.092);
                        vec3 hair = faceBrowCol * (0.73 + 0.41 * smoothstep(y - 0.006, y + 0.007, f.y));
                        col = mix(col, hair, faceIn(d) * front);
                    } else if (feature == 4.0) {
                        float chin = smoothstep(0.14, 0.172, -f.y + abs(f.x) * 0.28);
                        col = mix(col, faceBrowCol, front * chin * 0.34);
                    }

                    // ---------------- blush: a soft flush high on the cheeks, hatched when it is strong
                    {
                        float bl = faceMouth3.z;
                        vec2 c = vec2(abs(f.x) - faceLayout.x * 1.24, f.y - faceLayout.y + faceLayout.w * 1.02);
                        float e = length(c / vec2(0.036, 0.019));
                        float soft = exp(-e * e * 1.5) * bl * front;
                        col = mix(col, skin * vec3(1.0, 0.6, 0.62) + vec3(0.07, 0.0, 0.01), soft * 0.6);
                        // three short diagonal strokes
                        float u = (c.x + c.y * 0.9) / 0.0105;
                        float stripe = abs(fract(u) - 0.5) * 0.0105 - 0.0016;
                        float hatch = faceIn(max(stripe, (e - 0.62) * 0.015)) * smoothstep(0.45, 0.85, bl) * front;
                        col = mix(col, skin * vec3(0.86, 0.42, 0.46), hatch * 0.75);
                    }

                    // ---------------- brows: tapered strokes, thick at the inner end
                    {
                        vec2 q = vec2((f.x - s * faceLayout.x * 1.04) * s, f.y - faceLayout2.z - faceBrow.x);
                        q.y -= faceBrow.w * s * 0.005;
                        float a = faceBrow.y + faceBrow.w * s * 0.06;
                        float ca = cos(a);
                        float sa = sin(a);
                        vec2 p = vec2(ca * q.x + sa * q.y, -sa * q.x + ca * q.y);
                        float len = 0.91 * faceLayout.z;
                        float xc = clamp(p.x, -len, len);
                        float t = xc / len;
                        float cy = faceBrow.z * (0.013 - 0.012 * (t - 0.18) * (t - 0.18)) - 0.002 - 0.013 * smoothstep(0.35, 1., t);
                        float w = mix(0.0105, 0.0021, smoothstep(-0.5, 1.0, t)) * faceEye3.w;
                        float d = length(vec2((p.x - xc) * 1.28, p.y - cy)) - w;
                        float cb = faceIn(d) * front;
                        // a lighter core so the brow reads as hair, not ink
                        float high = smoothstep(-0.3, 1.05, (p.y - cy) / w);
                        vec3 bc = faceBrowCol * (0.80 + high * 0.5) + high * 0.029;
                        float shadow = (1. - smoothstep(-w, w * 1.72, d + 0.004 * sign(p.y - cy))) * front;
                        col *= 1. - vec3(0.12, 0.19, 0.165) * shadow;
                        col = mix(col, bc, cb);
                        paint = max(paint, cb);
                    }

                    // ---------------- eyes
                    {
                        float open = s > 0.0 ? faceEye.x : faceEye.y;
                        vec2 q = vec2((f.x - s * faceLayout.x) * s, f.y - faceLayout.y) / faceEye2.xy;
                        float A = faceLayout.z;
                        float B = faceLayout.w;
                        float tilt = faceLayout2.x;
                        float X = q.x / A;
                        float Y = q.y / B - tilt * X;
                        vec2 lids = faceLids(X, open);
                        float U = lids.x;
                        float L = lids.y;
                        float dEye = max(max(Y - U, L - Y) * B, (abs(X) - 1.0) * A);
                        float cEye = faceIn(dEye) * front;

                        // eyeball: off-white, shaded under the upper lid, pink in the inner corner
                        float below = (U - Y) * B;
                        float lidShade = 1.0 - smoothstep(0.001, 0.024, below);
                        float basin = min(1., X * X + Y * Y);
                        float fold = exp(-abs(dEye) * 102.) * front;
                        col *= 1. - vec3(0.15, 0.24, 0.19) * fold;
                        vec3 sclera = mix(vec3(1., 0.991, 0.976), vec3(0.79, 0.735, 0.825), basin * basin * 0.72);
                        sclera = mix(sclera, vec3(0.86, 0.66, 0.68), (1. - smoothstep(-1.0, -0.62, X)) * 0.55);
                        sclera = mix(sclera, vec3(0.74, 0.7, 0.86), lidShade * 0.8);

                        // iris: deep at the top, lit from below, ringed, striated, with a pupil
                        vec2 ic = vec2((faceEye2.z * s * 0.41 - 0.064) * A, faceEye2.w * B * 0.26 + 0.06 * B);
                        vec2 ir = vec2(A * faceLayout2.y, A * faceLayout2.y * 1.085);
                        vec2 iq = q - ic;
                        float cI = faceIn(faceEllipse(iq, ir));
                        vec2 n = iq / ir;
                        float rr = length(n);
                        vec3 iris = mix(faceIrisLight, faceIris, smoothstep(-0.75, 0.55, n.y));
                        float ang = atan(n.y, n.x);
                        iris *= 1.0 + 0.16 * sin(ang * 17.0 + sin(ang * 5.0) * 2.0) * smoothstep(0.32, 0.6, rr) * (1.0 - smoothstep(0.72, 0.9, rr));
                        float crescent = smoothstep(0.42, 0.74, rr) * (1.0 - smoothstep(0.8, 0.94, rr)) * (1.0 - smoothstep(-0.75, 0.05, n.y));
                        iris = mix(iris, faceIrisLight * 1.8 + 0.08, crescent * 0.6);
                        iris = mix(iris, faceIris * 0.3, smoothstep(0.8, 1.0, rr));
                        float cP = faceIn(faceEllipse(iq - vec2(0.0, 0.08 * ir.y), ir * vec2(0.571, 0.61) * faceEye3.x));
                        iris = mix(iris, vec3(0.035, 0.022, 0.045), cP);
                        iris *= 1.0 - lidShade * 0.5;
                        // A broad sky reflection on the dome, cut off at the curved horizon.
                        float sky = smoothstep(0.13, 0.23, n.y - 0.18 * n.x * n.x) * (1. - smoothstep(0.71, 1.0, rr));
                        iris += sky * vec3(0.095, 0.142, 0.202) * (1. - lidShade);
                        vec3 eyeC = mix(sclera, iris, cI);

                        // glints on the cornea: both eyes catch the same light
                        float g1 = faceIn(faceEllipse(iq - vec2(-0.35 * s * ir.x, 0.415 * ir.y), ir * vec2(0.267, 0.24)));
                        float g2 = faceIn(length(iq - vec2(0.36 * s * ir.x, -0.42 * ir.y)) - ir.x * 0.13);
                        float g3 = faceIn(length(iq - vec2(0.089 * s * ir.x, 0.61 * ir.y)) - ir.x * 0.105);
                        float glint = max(g1, max(g2 * 0.92, g3 * 0.85)) * cEye;

                        // the lash line along the upper lid: hair-thin at the inner corner, bold at the outer
                        float hX = 0.02;
                        float dU = (faceLids(X + hX, open).x - faceLids(X - hX, open).x) / (2.0 * hX);
                        float slope = (dU + tilt) * B / A;
                        float happy = faceEye.w;
                        float th = mix(0.0022, 0.0058, smoothstep(-1.0, 0.75, X)) + 0.0009 * faceEye3.y + happy * 0.0025;
                        float dL = abs(Y - U) * B / sqrt(1.0 + slope * slope) - th;
                        dL = max(dL, (abs(X) - 1.0) * A);
                        // a wing flicking up past the outer corner (longer with lashes)
                        float X0 = 0.84;
                        float u0 = faceLids(X0, open).x;
                        vec2 wa = vec2(X0 * A, (u0 + tilt * X0) * B);
                        float wl = 0.18 + 0.23 * faceEye3.y;
                        vec2 wb = vec2((X0 + wl) * A, (u0 + tilt * (X0 + wl) + 0.18 + 0.1 * faceEye3.y) * B);
                        dL = min(dL, faceStroke(q, wa, wb, th * 0.92, 0.0004));
                        // lashes: two flicks off the outer half of the lid
                        if (faceEye3.y > 0.5) {
                            for (int k = 0; k < 2; k++) {
                                float xk = k == 0 ? 0.5 : 0.7;
                                float uk = faceLids(xk, open).x;
                                vec2 la = vec2(xk * A, (uk + tilt * xk) * B);
                                vec2 lb = la + vec2(0.20 * A, 0.27 * B);
                                dL = min(dL, faceStroke(q, la, lb, 0.003, 0.0006));
                            }
                        }
                        float cLash = faceIn(dL) * front;
                        // a fine lower lash line under the outer half, gone when the eye smiles shut
                        float dLow = max(abs(Y - L) * B - 0.00075, max(-0.1 - X, X - 0.96) * A);
                        float cLow = faceIn(dLow) * front * (1.0 - happy) * smoothstep(0.25, 0.6, open) * smoothstep(-0.1, 0.4, X);
                        // the lid crease above the eye
                        float creaseY = pow(max(1.0 - min(X * X, 1.0), 0.0), 0.42) * (1.0 - 0.38 * happy) + 0.24;
                        float dC = max(abs(Y - creaseY) * B - 0.0014, max(-0.55 - X, X - 0.92) * A);
                        float cCrease = faceIn(dC) * front * faceEye3.z * smoothstep(0.3, 0.9, open) * (1.0 - happy);

                        col = mix(col, eyeC, cEye);
                        float waterline = faceIn(max(abs(Y - L + 0.085) * B - 0.00175, (abs(X) - 0.66) * A));
                        col += vec3(0.18,0.15,0.136) * waterline * front * (1. - happy) * open;
                        col = mix(col, skin * vec3(0.73, 0.56, 0.57), cCrease * 0.73);
                        col = mix(col, mix(faceLash, skin, 0.42), cLow);
                        col = mix(col, faceLash, cLash);
                        faceEyeCol = eyeC;
                        faceEyeMask = cEye * (1.0 - cLash);
                        faceGlint = glint * (1.0 - cLash);
                        paint = max(paint, max(cEye, cLash));
                    }

                    // ---------------- mouth: one shape from a closed line to a wide-open shout
                    {
                        vec2 p = vec2(f.x, f.y - faceLayout2.w);
                        float W = 0.048 * faceMouth.x;
                        float X = p.x / W;
                        p.y -= faceBrow.w * clamp(X, -1., 1.) * 0.009 * smoothstep(0.05, 0.62, faceMouth.y);
                        float ax = min(abs(X), 1.0);
                        float rim = max(1.0 - ax * ax, 0.0);
                        float C = faceMouth.y * 0.0175 * (ax * ax - 0.4);
                        float top = C + faceMouth.z * pow(rim, faceMouth2.x);
                        float bot = C - faceMouth.w * pow(rim, faceMouth2.y);
                        vec2 dd = vec2((abs(X) - 1.0) * W, max(p.y - top, bot - p.y));
                        float dM = length(max(dd, 0.0)) + min(max(dd.x, dd.y), 0.0);
                        float gape = faceMouth.z + faceMouth.w;
                        float lw = mix(0.0039,0.00295,smoothstep(0.,0.02,gape)) + ax * 0.00058;
                        // Soft lip colour and a moist reflection on the lower roll.
                        float lip = front * (1. - smoothstep(0.001,0.012,dM));
                        col = mix(col, skin * vec3(0.885,0.49,0.50), lip * 0.74);
                        vec2 shineP = vec2(p.x - 0.003, p.y - bot + 0.006);
                        float shine = faceIn(faceEllipse(shineP, vec2(W * 0.31,0.0018)));
                        col += vec3(0.145,0.11,0.089) * shine * front;
                        float cLine = faceIn(abs(dM) - lw) * front;
                        float cIn = faceIn(dM) * front;
                        float C0 = -faceMouth.y * 0.0175 * 0.4;
                        float bot0 = C0 - faceMouth.w;
                        // inside: deep plum, darker toward the roof of the mouth
                        vec3 mc = mix(vec3(0.42, 0.11, 0.18), vec3(0.2, 0.04, 0.09), smoothstep(bot0, top + 0.004, p.y));
                        // tongue, rising from the floor of the mouth
                        float tH = gape * 0.42 * faceMouth3.x + 1e-4;
                        vec2 tq = p - vec2(0.0, bot0 + tH * 0.15);
                        float cT = faceIn(faceEllipse(tq, vec2(W * 0.66, tH)));
                        vec3 tc = mix(vec3(0.86, 0.36, 0.42), vec3(0.98, 0.56, 0.6), smoothstep(-tH * 0.2, tH * 0.8, tq.y) * (1.0 - smoothstep(0.0, W * 0.5, abs(tq.x))) * 0.6);
                        mc = mix(mc, tc, cT * step(0.002, faceMouth3.x));
                        // teeth: a band under the top lip (and over the bottom one)
                        float hT = faceMouth2.z * min(0.016, gape * 0.57 + 0.002) * (1.0 - 0.31 * ax);
                        float hB = faceMouth2.w * min(0.012, gape * 0.48 + 0.002);
                        float cTT = faceIn((top - hT) - p.y) * step(0.01, faceMouth2.z);
                        float cTB = faceIn(p.y - (bot + hB)) * step(0.01, faceMouth2.w);
                        float teeth = max(cTT, cTB);
                        vec3 teethC = vec3(0.99, 0.975, 0.95) * (1.0 - 0.2 * ax * ax);
                        // gritted: the bite line and the gaps between teeth
                        float gr = faceMouth3.y;
                        float gap = abs(fract(X * 1.9 + 0.5) - 0.5) * W / 1.9;
                        float bite = abs(p.y - (top + bot) * 0.5);
                        teethC = mix(teethC, vec3(0.32, 0.12, 0.18), faceIn(min(gap - 0.0008, bite - 0.0007)) * gr * teeth);
                        mc = mix(mc, teethC, teeth);
                        col = mix(col, mc, cIn);
                        // the lip line itself
                        vec3 lineC = vec3(0.16, 0.048, 0.098);
                        col = mix(col, lineC, cLine);
                        // soft shade under the lower lip and a dimple at each corner of a smile
                        float under = (1. - smoothstep(0.011, 0.022, bot0 - p.y)) * smoothstep(0.009,0.013,bot0 - p.y) * (1.0 - smoothstep(W * 0.4, W * 0.95, abs(p.x))) * smoothstep(0.004, 0.016, gape) * front;
                        col *= 1.0 - under * 0.12;
                        float sm = faceMouth.y;
                        vec2 dq = vec2(abs(p.x) - W, p.y - sm * 0.0175 * 0.6);
                        float dimple = faceStroke(dq, vec2(-0.005, 0.004), vec2(0.004, -0.004), 0.0018, 0.0007);
                        col = mix(col, lineC, faceIn(dimple) * smoothstep(0.7, 1.1, sm) * front * 0.8);
                        paint = max(paint, max(cIn, cLine));
                    }

                    baseColor.rgb = col;
                    // what the face paint leaves bare is skin
                    toonSkinMask = 1.0 - paint;
                }
                #endif
            `,
            CUSTOM_FRAGMENT_BEFORE_FOG: `
                #ifdef FACE
                {
                    // eyes are wet and bright: they barely take the shade ramp; the glints are light
                    vec3 eyeLit = faceEyeCol * mix(0.8, 1.03, toonLit) * (0.62 + 0.38 * toonShade);
                    color.rgb = mix(color.rgb, eyeLit, faceEyeMask * 0.82);
                    color.rgb = mix(color.rgb, vec3(1.0, 0.99, 0.95), faceGlint * (0.7 + 0.3 * toonShade));
                }
                #endif
            `,
        };
    }
}

function hsv(c: Color3): [number, number, number] {
    const max = Math.max(c.r, c.g, c.b);
    const min = Math.min(c.r, c.g, c.b);
    const d = max - min;
    let h = 0;
    if (d > 1e-6) {
        if (max === c.r) h = ((c.g - c.b) / d) % 6;
        else if (max === c.g) h = (c.b - c.r) / d + 2;
        else h = (c.r - c.g) / d + 4;
        h /= 6;
        if (h < 0) h += 1;
    }
    return [h, max > 0 ? d / max : 0, max];
}

function fromHsv(h: number, s: number, v: number): Color3 {
    const i = Math.floor(h * 6);
    const f = h * 6 - i;
    const p = v * (1 - s);
    const q = v * (1 - f * s);
    const t = v * (1 - (1 - f) * s);
    switch (((i % 6) + 6) % 6) {
        case 0:
            return new Color3(v, t, p);
        case 1:
            return new Color3(q, v, p);
        case 2:
            return new Color3(p, v, t);
        case 3:
            return new Color3(p, q, v);
        case 4:
            return new Color3(t, p, v);
        default:
            return new Color3(v, p, q);
    }
}

/** A deep and a lit tone of an iris from one (usually very dark) eye colour. */
export function irisTones(hex: string): { iris: Color3; irisLight: Color3 } {
    const [h, s, v] = hsv(Color3.FromHexString(hex));
    return {
        iris: fromHsv(h, Math.min(1, s * 1.05 + 0.05), Math.max(0.07, v * 0.9)),
        irisLight: fromHsv(h, Math.min(0.85, s * 0.9 + 0.22), 0.5 + s * 0.08),
    };
}

/** The head's material for one athlete: character toon lighting plus the face painter. */
export function faceMaterial(scene: Scene, name: string, look: FaceLook): StandardMaterial {
    const mat = new StandardMaterial(name, scene);
    mat.diffuseColor = new Color3(1, 1, 1);
    mat.specularColor = new Color3(0, 0, 0);
    const toon = new ToonPlugin(mat);
    toon.character = true;
    // the painter marks what is skin per pixel (toonSkinMask), so the plugin itself is not "skin"
    toon.halftone = 0.056;
    toon.softness = 0.087;
    toon.rimStrength = 0.12;
    toon.threshold = 0.2;
    (mat as any).toon = toon;
    (mat as any).face = new FacePlugin(mat, look);
    return mat;
}
