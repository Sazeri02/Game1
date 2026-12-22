import { Color3, Constants, Matrix, PostProcess, Texture, Vector3, type Camera, type FreeCamera, type Scene } from "./babylon";
import { GeometryBufferRenderer } from "core/Rendering/geometryBufferRenderer";
import { ShaderStore } from "core/Engines/shaderStore";

/**
 * The broadcast lens: everything that happens to light between the stadium and the printing
 * plate. It runs before the print pass (look.ts), on a half-float copy of the scene:
 *
 *  - contact shade (ambient occlusion) in creases and under feet
 *  - reflections on wet or polished floors, traced through the depth buffer, with puddles and
 *    raindrop rings worked out in world space
 *  - a long lens: a shallow focus on portraits, soft stands behind live play, and motion blur
 *    from the camera's own movement (athletes are tracked, so they stay sharp)
 *  - bloom from lamps, scoreboards and sunlit water, and shafts of light around the sun
 *
 * How soft each pixel ended up travels in alpha, so the print pass can lift its ink there.
 */

const NOISE = `
float lHash(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
}
float lNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(lHash(i), lHash(i + vec2(1.0, 0.0)), f.x), mix(lHash(i + vec2(0.0, 1.0)), lHash(i + vec2(1.0, 1.0)), f.x), f.y);
}`;

/** Where water stands on a wet floor (world xz -> 0..1). Shared with the ground surfaces. */
export const PUDDLE_GLSL = `
float puddleAt(vec2 w) {
    float n = lNoise(w * 0.32 + 3.7) * 0.62 + lNoise(w * 1.1) * 0.28 + lNoise(w * 3.4) * 0.1;
    return smoothstep(0.5, 0.63, n);
}`;
export const LENS_NOISE_GLSL = NOISE;

ShaderStore.ShadersStore["lensPassFragmentShader"] = `
precision highp float;
varying vec2 vUV;
uniform sampler2D textureSampler;
uniform sampler2D depthSampler;
uniform sampler2D idSampler;
// xy: tangent of the half field of view   zw: texel
uniform vec4 lensView;
uniform mat4 reproject;
uniform mat4 viewToWorld;
uniform vec3 upV;
// x: focal distance   y: portrait blur (px)   z: backdrop blur (px)   w: motion blur (shutter / frame)
uniform vec4 lensA;
// x: wetness   y: floor polish   z: time
uniform vec4 lensB;
// x: AO radius in px at 1 m   y: strength   z: range (m)   w: rain
uniform vec4 lensC;
uniform vec3 aoTint;
uniform vec3 skyTint;
uniform vec4 airTint;
${NOISE}
${PUDDLE_GLSL}

float rawDepth(vec2 uv) {
    float d = abs(texture2D(depthSampler, uv).r);
    return d < 0.14 ? 1e4 : d;
}
float bits(vec2 uv) {
    vec4 id = texture2D(idSampler, uv);
    return id.a > 0.5 ? floor(id.g * 255.0 + 0.5) : 0.0;
}
float bit(float b, float f) {
    return mod(floor(b / f), 2.0);
}
vec3 viewPos(vec2 uv, float d) {
    return vec3((uv * 2.0 - 1.0) * lensView.xy * d, -d);
}
// rings spreading from raindrops: one drop per cell and beat
vec2 dropRings(vec2 w, float t) {
    vec2 sum = vec2(0.0);
    for (int k = 0; k < 2; k++) {
        float fk = float(k);
        vec2 p = w * (2.6 + fk * 1.7) + fk * 7.3;
        vec2 cell = floor(p);
        float seed = lHash(cell + fk * 31.0);
        float beat = t * 1.6 + seed * 9.0;
        vec2 at = vec2(lHash(cell + floor(beat) * 1.7), lHash(cell + floor(beat) * 2.9 + 4.0)) * 0.5 + 0.25;
        vec2 v = fract(p) - at;
        float age = fract(beat);
        float r = length(v);
        float ring = sin((r - age * 0.42) * 60.0) * smoothstep(0.09, 0.0, abs(r - age * 0.42)) * (1.0 - age);
        sum += v / max(r, 0.02) * ring;
    }
    return sum;
}

void main(void) {
    vec4 src = texture2D(textureSampler, vUV);
    vec3 col = min(src.rgb, vec3(4.0));
    float d = rawDepth(vUV);
    vec4 idC = texture2D(idSampler, vUV);
    float known = step(0.5, idC.a);
    float flags = known > 0.5 ? floor(idC.g * 255.0 + 0.5) : 0.0;
    float hero = bit(flags, 1.0);
    vec3 P = viewPos(vUV, d);
    float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));

    // ---------------------------------------------------------------- long lens
    float focus = lensA.x;
    float far = smoothstep(focus * 2.1, focus * 4.5 + 4.0, d) * (1.0 - smoothstep(5.0, 10.0, focus));
    // the stands behind live play sit just outside the depth of field
    float back = smoothstep(26.0, 60.0, d) * (1.0 - known * 0.35);
    // (open sky has nothing in it to soften, so live play spends nothing there)
    float coc = max(far * lensA.y, back * lensA.z * step(d, 9e3)) * (1.0 - hero);
    vec2 vel = vec2(0.0);
    if (lensA.w > 0.0 && hero < 0.5) {
        vec4 prev = reproject * vec4(P, 1.0);
        if (prev.w > 0.05) vel = (vUV - (prev.xy / prev.w * 0.5 + 0.5)) * lensA.w;
        // the plane of the athlete stays readable; what is well in front or behind streaks
        float off = abs(d - focus) / max(focus, 1.0);
        vel *= 0.3 + 0.7 * smoothstep(0.15, 0.9, off);
        float len = length(vel);
        vel *= min(1.0, 0.032 / max(len, 1e-5));
    }
    float velPx = length(vel / lensView.zw);
    float soft = clamp(max(coc / 5.0, velPx / 14.0), 0.0, 1.0);
    if (coc > 0.4 || velPx > 1.2) {
        vec3 sum = col;
        float weight = 1.0;
        // as many samples as the blur is wide: a touch of softness needs few
        float taps = floor(mix(6.0, 14.99, smoothstep(2.0, 5.0, max(coc, velPx * 0.5) * 720.0 * lensView.w)));
        for (int k = 0; k < 14; k++) {
            if (float(k) >= taps) break;
            float fk = float(k) + ign;
            float a = fk * 2.39996;
            vec2 o = vel * (fk / taps - 0.5) + vec2(cos(a), sin(a)) * sqrt(fk / taps) * coc * lensView.zw;
            vec2 at = vUV + o;
            // never pull the athlete, or anything nearer than this surface, into the blur
            if (bit(bits(at), 1.0) < 0.5 && rawDepth(at) > d * 0.72) {
                sum += min(texture2D(textureSampler, at).rgb, vec3(4.0));
                weight += 1.0;
            }
        }
        col = sum / weight;
    }

    // ---------------------------------------------------------------- contact shade
    // Pairs of samples on opposite sides of the pixel. Inverse depth is affine across any
    // plane in screen space, so for a flat or convex surface the pair's mean equals the
    // centre; only creases and contacts push the mean nearer. Big steps are ignored so
    // nothing haloes against the far stands.
    if (lensC.y > 0.0 && known > 0.5 && bit(flags, 4.0) < 0.5) {
        float rpx = clamp(lensC.x / d, 2.5, 90.0);
        float occ = 0.0;
        // the reach shrinks with distance, and so does the number of pairs it takes to fill it
        float pairs = floor(clamp(rpx * 0.2 + 3.0, 4.0, 8.0));
        for (int k = 0; k < 8; k++) {
            if (float(k) >= pairs) break;
            float fk = float(k);
            float ang = (fk + ign) * 0.2618 + fk * 1.7;
            float rad = rpx * (0.22 + 0.78 * fract(fk * 0.618 + ign * 0.3));
            vec2 o = vec2(cos(ang), sin(ang)) * rad * lensView.zw;
            float w1 = 1.0 / rawDepth(vUV + o);
            float w2 = 1.0 / rawDepth(vUV - o);
            float dz = d - 2.0 / (w1 + w2);
            occ += smoothstep(0.0, lensC.z * 0.35, dz) * (1.0 - smoothstep(lensC.z * 0.6, lensC.z * 1.7, dz));
        }
        occ = clamp(occ / pairs, 0.0, 1.0) * lensC.y;
        col *= mix(vec3(1.0), aoTint, occ);
    }

    // ---------------------------------------------------------------- wet and polished floors
    float floorBit = bit(flags, 16.0);
    if (floorBit > 0.5 && lensB.x + lensB.y > 0.01) {
        vec3 V = normalize(P);
        vec3 W = (viewToWorld * vec4(P, 1.0)).xyz;
        float wet = lensB.x;
        float pool = puddleAt(W.xz) * wet;
        // the crumb breaks a reflection up close; further off only the slow swell of the lay is left
        float crumb = smoothstep(9.0, 2.5, d);
        vec2 rough = (vec2(lNoise(W.xz * 26.0), lNoise(W.xz * 26.0 + 11.0)) - 0.5) * crumb + (vec2(lNoise(W.xz * 3.1), lNoise(W.xz * 3.1 + 5.0)) - 0.5) * 0.7;
        vec2 tilt = rough * mix(mix(0.01, 0.03, wet), 0.007, pool);
        if (lensC.w > 0.0) tilt += dropRings(W.xz, lensB.z) * 0.05 * lensC.w * (0.35 + 0.65 * pool) * smoothstep(16.0, 4.0, d);
        vec3 N = normalize(upV + vec3(tilt.x, 0.0, tilt.y) * mat3(viewToWorld));
        vec3 R = reflect(V, N);
        float ndv = clamp(-dot(V, upV), 0.0, 1.0);
        float fres = 0.05 + 0.95 * pow(1.0 - ndv, 3.4);
        float amount = clamp(fres * (wet * mix(0.5, 1.15, pool) + lensB.y) + pool * 0.16, 0.0, 0.92);
        // standing water darkens the floor before it mirrors
        col *= 1.0 - 0.16 * wet - 0.2 * pool;
        // looking down on a dry floor there is no reflection worth tracing
        if (amount > 0.02) {
        float t = 0.16 * (1.0 + 0.3 * ign);
        vec3 bounce = skyTint;
        vec2 huv = vUV;
        float got = 0.0;
        for (int i = 0; i < 22; i++) {
            vec3 q = P + R * t;
            float qz = -q.z;
            if (qz < 0.15) break;
            vec2 quv = q.xy / (qz * lensView.xy) * 0.5 + 0.5;
            if (quv.x < 0.0 || quv.x > 1.0 || quv.y > 1.0 || quv.y < 0.0) break;
            float sd = rawDepth(quv);
            huv = quv;
            if (sd > 9e3) got = 0.5;
            else got = 0.0;
            if (qz > sd && qz - sd < 0.35 + t * 0.3) {
                got = 1.0;
                break;
            }
            t *= 1.34;
        }
        if (got > 0.0) {
            // a brushed floor smears what it reflects towards the viewer
            vec2 smear = vec2(0.0018 * (1.0 - pool), 0.003 + 0.016 * (1.0 - pool)) * clamp(t * 0.16, 0.12, 1.0);
            vec3 r0 = vec3(0.0);
            for (int k = 0; k < 6; k++) {
                float fk = float(k) - 2.5 + (ign - 0.5) * 0.9;
                r0 += min(texture2D(textureSampler, huv + smear * vec2(mod(fk * 1.7, 2.0) - 1.0, fk * 0.4)).rgb, vec3(2.5));
            }
            r0 /= 6.0;
            vec2 e = smoothstep(vec2(0.0), vec2(0.08), huv) * smoothstep(vec2(0.0), vec2(0.08), 1.0 - huv);
            bounce = mix(skyTint, min(r0, vec3(2.5)), e.x * e.y);
        }
        col = mix(col, bounce, amount * smoothstep(0.02, 0.05, amount));
        }
    }

    // the air between here and the far stands: contrast falls away, so the figure in front reads
    float air = smoothstep(34.0, 120.0, d) * step(d, 9e3) * airTint.a;
    col = mix(col, airTint.rgb * (0.55 + 0.6 * dot(col, vec3(0.3, 0.55, 0.15))), air);

    gl_FragColor = vec4(max(col, vec3(0.0)), soft);
}
`;

ShaderStore.ShadersStore["bloomBrightFragmentShader"] = `
precision highp float;
varying vec2 vUV;
uniform sampler2D textureSampler;
uniform sampler2D depthSampler;
uniform sampler2D idSampler;
// xy: texel   z: threshold   w: knee
uniform vec4 bright;
// xy: the sun on screen   z: shaft strength   w: aspect
uniform vec4 shafts;
uniform vec3 shaftTint;
vec3 pick(vec2 uv) {
    vec3 c = texture2D(textureSampler, uv).rgb;
    float l = max(c.r, max(c.g, c.b));
    // lamps and water glow; skin and white kit do not
    vec4 id = texture2D(idSampler, uv);
    float hero = id.a > 0.5 ? mod(floor(id.g * 255.0 + 0.5), 2.0) : 0.0;
    return c * smoothstep(bright.z, bright.z + bright.w, l) * (1.0 - 0.85 * hero);
}
void main(void) {
    vec2 o = bright.xy * 1.5;
    vec3 c = (pick(vUV + vec2(-o.x, -o.y)) + pick(vUV + vec2(o.x, -o.y)) + pick(vUV + vec2(-o.x, o.y)) + pick(vUV + o)) * 0.25;
    if (shafts.z > 0.0) {
        vec2 ray = (shafts.xy - vUV) / 26.0;
        float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        vec2 at = vUV + ray * j;
        float open = 0.0;
        float w = 1.0;
        float total = 0.0;
        for (int i = 0; i < 26; i++) {
            float sky = step(abs(texture2D(depthSampler, at).r), 0.14);
            vec2 s = (at - shafts.xy) * vec2(shafts.w, 1.0);
            open += sky * exp(-dot(s, s) * 9.0) * w;
            total += w;
            w *= 0.965;
            at += ray;
        }
        vec2 r = (vUV - shafts.xy) * vec2(shafts.w, 1.0);
        c += shaftTint * (open / total) * shafts.z * exp(-dot(r, r) * 1.1);
    }
    gl_FragColor = vec4(c, 1.0);
}
`;

ShaderStore.ShadersStore["bloomBlurFragmentShader"] = `
precision highp float;
varying vec2 vUV;
uniform sampler2D textureSampler;
uniform vec2 dir;
void main(void) {
    vec3 c = texture2D(textureSampler, vUV).rgb * 0.227;
    c += (texture2D(textureSampler, vUV + dir * 1.385).rgb + texture2D(textureSampler, vUV - dir * 1.385).rgb) * 0.316;
    c += (texture2D(textureSampler, vUV + dir * 3.231).rgb + texture2D(textureSampler, vUV - dir * 3.231).rgb) * 0.07;
    gl_FragColor = vec4(c, 1.0);
}
`;


/** What a camera remembers of the last picture, to smear the next one by. */
class Eye {
    public readonly prev = new Matrix();
    public readonly cur = new Matrix();
    public readonly pos = new Vector3();
    public readonly dir = new Vector3();
    public shutter = 0;
    public seen = false;
}

/** Seconds the shutter stays open: a broadcast camera at roughly 1/70. */
const SHUTTER = 0.0145;

export class LensStack {
    /** Size of the wide glow against the screen (the pass after the stack takes it as its input). */
    public static readonly WIDE_RATIO = 0.0833;
    public readonly textureType: number;
    /** Distance to whatever the shot is about (m). */
    public focusDistance = 20;
    /** Softness of the stands behind live play, in 720p pixels. */
    public backdrop = 0;
    /** Standing water on the floors, 0..1. */
    public wetness = 0;
    /** Rain falling now, 0..1 (drop rings). */
    public rain = 0;
    /** Polish on dry floors (floodlights catch the track), 0..1. */
    public polish = 0;
    public motionBlur = true;
    /** Ambient occlusion strength (0 disables it) and its reach in metres. */
    public ao = 0.58;
    public aoRadius = 0.46;
    public aoTint = Color3.FromHexString("#5f5494");
    public readonly skyTint = new Color3(0.6, 0.7, 0.8);
    /** Haze over the far stands: its colour and strength. */
    public readonly airTint = new Color3(0.95, 0.9, 0.8);
    public air = 0.34;
    /** Bright enough to glow. */
    public threshold = 0.93;
    /** Direction towards the sun, its shafts' strength and colour. */
    public readonly sunDir = new Vector3(0, 1, 0);
    public shafts = 0;
    public readonly shaftTint = new Color3(1, 0.86, 0.6);

    private readonly _passes: PostProcess[] = [];
    private readonly _bright: PostProcess;
    private readonly _tight: PostProcess;
    /** The usual camera's own memory of where it was, and one more for each part of a split screen. */
    private readonly _eyes: Eye[] = [new Eye()];
    private _eye = this._eyes[0];
    private readonly _reproject = new Matrix();
    private readonly _view = new Matrix();
    private readonly _world = new Matrix();
    private _time = 0;
    private _dt = 0;

    constructor(
        private readonly _scene: Scene,
        private readonly _camera: Camera,
        private readonly _gb: GeometryBufferRenderer,
        samples: number
    ) {
        const engine = _scene.getEngine();
        const caps = engine.getCaps();
        const type = (this.textureType = caps.textureHalfFloatRender && caps.textureHalfFloatLinearFiltering ? Constants.TEXTURETYPE_HALF_FLOAT : Constants.TEXTURETYPE_UNSIGNED_BYTE);
        const make = (name: string, shader: string, uniforms: string[], samplers: string[], ratio: number) => {
            const pp = new PostProcess(name, shader, uniforms, samplers, ratio, _camera, Texture.BILINEAR_SAMPLINGMODE, engine, false, null, type);
            this._passes.push(pp);
            return pp;
        };

        const lens = make(
            "lens",
            "lensPass",
            ["lensView", "reproject", "viewToWorld", "upV", "lensA", "lensB", "lensC", "aoTint", "skyTint", "airTint"],
            ["depthSampler", "idSampler"],
            1
        );
        lens.samples = samples;
        const up = new Vector3();
        lens.onApply = (effect) => {
            const w = engine.getRenderWidth();
            const h = engine.getRenderHeight();
            const px = Math.max(1, h / 720);
            const tex = _gb.getGBuffer().textures;
            effect.setTexture("depthSampler", tex[_gb.getTextureIndex(GeometryBufferRenderer.DEPTH_TEXTURE_TYPE)]);
            effect.setTexture("idSampler", tex[_gb.getTextureIndex(GeometryBufferRenderer.OBJECT_ID_TEXTURE_TYPE)]);
            const fov = (_camera as FreeCamera).fov ?? 0.8;
            const ty = Math.tan(fov / 2);
            effect.setFloat4("lensView", (ty * w) / h, ty, 1 / w, 1 / h);
            _camera.getViewMatrix().invertToRef(this._world);
            this._world.multiplyToRef(this._eye.prev, this._reproject);
            effect.setMatrix("reproject", this._reproject);
            effect.setMatrix("viewToWorld", this._world);
            Vector3.TransformNormalToRef(Vector3.UpReadOnly, _camera.getViewMatrix(), up);
            effect.setVector3("upV", up);
            effect.setFloat4("lensA", this.focusDistance, 6.2 * px, this.backdrop * px, this.motionBlur ? this._eye.shutter : 0);
            effect.setFloat4("lensB", this.wetness, this.polish, this._time, 0);
            const focal = h / (2 * ty);
            effect.setFloat4("lensC", focal * this.aoRadius, this.ao, this.aoRadius, this.rain);
            effect.setColor3("aoTint", this.aoTint);
            effect.setColor3("skyTint", this.skyTint);
            effect.setFloat4("airTint", this.airTint.r, this.airTint.g, this.airTint.b, this.air);
        };

        const bright = (this._bright = make("bloomBright", "bloomBright", ["bright", "shafts", "shaftTint"], ["depthSampler", "idSampler"], 1));
        const sun = new Vector3();
        bright.onApply = (effect) => {
            const w = engine.getRenderWidth();
            const h = engine.getRenderHeight();
            const tex = _gb.getGBuffer().textures;
            effect.setTexture("depthSampler", tex[_gb.getTextureIndex(GeometryBufferRenderer.DEPTH_TEXTURE_TYPE)]);
            effect.setTexture("idSampler", tex[_gb.getTextureIndex(GeometryBufferRenderer.OBJECT_ID_TEXTURE_TYPE)]);
            effect.setFloat4("bright", 1 / w, 1 / h, this.threshold, 0.22);
            // the sun as a point at infinity, in front of the camera or not at all
            Vector3.TransformNormalToRef(this.sunDir, _camera.getViewMatrix(), sun);
            const fov = (_camera as FreeCamera).fov ?? 0.8;
            const ty = Math.tan(fov / 2);
            let strength = 0;
            let sx = 0.5;
            let sy = 0.5;
            if (sun.z < -0.05) {
                sx = (sun.x / -sun.z / ((ty * w) / h)) * 0.5 + 0.5;
                sy = (sun.y / -sun.z / ty) * 0.5 + 0.5;
                const out = Math.max(0, Math.abs(sx - 0.5) - 0.5, Math.abs(sy - 0.5) - 0.5);
                strength = this.shafts * Math.max(0, 1 - out * 1.6);
            }
            effect.setFloat4("shafts", sx, sy, strength, w / h);
            effect.setColor3("shaftTint", this.shaftTint);
        };

        const blur = (name: string, ratio: number, horizontal: boolean) => {
            const pp = make(name, "bloomBlur", ["dir"], [], ratio);
            pp.onApply = (effect) => {
                const s = pp.inputTexture;
                effect.setFloat2("dir", horizontal ? 1 / s.width : 0, horizontal ? 0 : 1 / s.height);
            };
            return pp;
        };
        blur("bloomH", 0.25, true);
        blur("bloomV", 0.25, false);
        this._tight = blur("bloomWideH", 0.25, true);
        blur("bloomWideV", LensStack.WIDE_RATIO, false);
    }

    /** The lens output at full size: rgb, and how soft the pixel is in alpha. */
    public get scenePass(): PostProcess {
        return this._bright;
    }
    /** The tight bloom at a quarter size (the wide one is the next pass's own input). */
    public get tightPass(): PostProcess {
        return this._tight;
    }

    /** Once per simulated frame, after the camera has moved: remembers where it came from. */
    public frame(realDt: number): void {
        this._time += realDt;
        this._dt = realDt;
        this.look(0);
    }

    /** The camera stands where this picture is taken from: 0 is the usual one, the rest are parts of a split screen. */
    public look(picture: number): void {
        const cam = this._camera as FreeCamera;
        const e = (this._eye = this._eyes[picture] ??= new Eye());
        this._view.copyFrom(cam.getViewMatrix(true));
        e.prev.copyFrom(e.cur);
        this._view.multiplyToRef(cam.getProjectionMatrix(true), e.cur);
        const m = this._view.m;
        const dir = new Vector3(m[2], m[6], m[10]);
        // a cut is not a movement
        const jump = Vector3.Distance(e.pos, cam.position) > Math.max(0.6, 45 * this._dt) || Vector3.Dot(dir, e.dir) < 0.97;
        e.shutter = e.seen && !jump && this._dt > 1e-4 ? Math.min(1.2, SHUTTER / this._dt) : 0;
        if (jump) e.prev.copyFrom(e.cur);
        e.seen = true;
        e.pos.copyFrom(cam.position);
        e.dir.copyFrom(dir);
    }

    public dispose(): void {
        for (const p of this._passes) p.dispose(this._camera);
        this._passes.length = 0;
    }
}
