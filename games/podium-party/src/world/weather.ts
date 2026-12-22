import { Color3, Matrix, Mesh, Quaternion, ShaderMaterial, Vector3, VertexData, type FreeCamera, type Scene, type TransformNode } from "../engine/babylon";
import { ShaderStore } from "core/Engines/shaderStore";
import { toonMaterial } from "../engine/toon";
import { GeoBuilder } from "./geo";
import { TRACK } from "./layout";

/**
 * Rain, printed: hard pale strokes falling through a box that travels with the camera, and little
 * crowns where they land. Everything is placed in the vertex shader from a fixed set of homes, so a
 * downpour costs two draw calls and no uploads. It only falls where there is open sky (the roof
 * keeps the stands dry), and the front rows put their umbrellas up.
 */

/** The box of falling rain (m), how many strokes fill it, and how they fall (m/s). */
const BOX = { x: 30, y: 13, z: 30, strokes: 3000 } as const;
const FALL = new Vector3(1.9, -12.5, 0.6);
/** The square of ground that splashes, and how many drops are landing on it at any time. */
const PATCH = { size: 26, drops: 2000 } as const;
/** How far beyond the inner curb the sky is open (m). */
const OPEN = 15.5;

const OPEN_GLSL = `
float underSky(vec2 w) {
    float ax = max(abs(w.x) - ${(TRACK.straight / 2).toFixed(3)}, 0.0);
    return step(length(vec2(ax, w.y)) - ${TRACK.radius.toFixed(2)}, ${OPEN.toFixed(1)});
}`;

ShaderStore.ShadersStore["ppRainVertexShader"] = `
precision highp float;
attribute vec3 position;
attribute vec4 home;
uniform mat4 viewProjection;
uniform vec3 eye;
uniform vec3 centre;
uniform vec3 fall;
uniform float time;
uniform float amount;
varying vec3 vStroke;
${OPEN_GLSL}
void main(void) {
    vec3 size = vec3(${BOX.x.toFixed(1)}, ${BOX.y.toFixed(1)}, ${BOX.z.toFixed(1)});
    float pace = 0.86 + 0.28 * home.w;
    vec3 p = mod(home.xyz * size + fall * time * pace - centre + size * 0.5, size) - size * 0.5 + centre;
    float dist = distance(p, eye);
    vec3 along = normalize(fall);
    vec3 across = normalize(cross(along, p - eye));
    float len = 0.4 + 0.5 * fract(home.w * 7.3);
    // a stroke never gets thinner than the press can hold
    float wide = max(0.0036, dist * 0.00062);
    p += along * (position.y - 0.5) * len + across * position.x * wide;
    float show = step(home.w, amount) * underSky(p.xz) * step(0.02, p.y);
    vStroke = vec3(position.x, position.y, smoothstep(0.7, 2.2, dist) * (1.0 - smoothstep(12.0, 19.0, dist)));
    gl_Position = viewProjection * vec4(mix(eye - vec3(0.0, 50.0, 0.0), p, show), 1.0);
}`;
ShaderStore.ShadersStore["ppRainFragmentShader"] = `
precision highp float;
varying vec3 vStroke;
uniform vec3 tint;
void main(void) {
    float edge = 1.0 - smoothstep(0.55, 1.0, abs(vStroke.x));
    float taper = smoothstep(0.0, 0.7, vStroke.y) * (1.0 - smoothstep(0.93, 1.0, vStroke.y));
    gl_FragColor = vec4(tint, 0.58 * edge * taper * vStroke.z);
}`;

ShaderStore.ShadersStore["ppSplashVertexShader"] = `
precision highp float;
attribute vec3 position;
attribute vec4 home;
uniform mat4 viewProjection;
uniform vec3 eye;
uniform vec3 centre;
uniform float time;
uniform float amount;
varying vec4 vCrown;
${OPEN_GLSL}
float h(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
}
void main(void) {
    float size = ${PATCH.size.toFixed(1)};
    float beat = time * (2.6 + home.w) + home.z * 17.0;
    float turn = mod(floor(beat), 512.0);
    // each beat lands somewhere new
    vec2 at = vec2(h(home.xy * 91.0 + turn), h(home.yx * 57.0 + turn * 1.7)) * size;
    vec2 w = mod(at - centre.xz + size * 0.5, size) - size * 0.5 + centre.xz;
    float age = fract(beat);
    // rubber takes a ring; grass only spits a bead
    float ax = max(abs(w.x) - 42.195, 0.0);
    float d = length(vec2(ax, w.y)) - 36.5;
    float hard = step(0.0, d) * step(d, 10.4);
    vec3 p = vec3(w.x, 0.02, w.y);
    float dist = distance(p, eye);
    float s = (0.05 + 0.06 * home.w) * (1.0 + dist * 0.03);
    vec3 toEye = normalize(vec3(eye.x - p.x, 0.0, eye.z - p.z));
    vec3 side = vec3(toEye.z, 0.0, -toEye.x);
    vec3 flat3 = vec3(position.x, 0.0, position.y * 2.0 - 1.0) * s;
    vec3 tall = (side * position.x * 0.17 + vec3(0.0, position.y * 0.62 + 0.3, 0.0)) * s;
    p += mix(tall, flat3, hard);
    float show = step(home.w, amount) * underSky(w) * step(dist, 24.0);
    vCrown = vec4(position.x, position.y * 2.0 - 1.0, age, hard);
    gl_Position = viewProjection * vec4(mix(eye - vec3(0.0, 50.0, 0.0), p, show), 1.0);
}`;
ShaderStore.ShadersStore["ppSplashFragmentShader"] = `
precision highp float;
varying vec4 vCrown;
uniform vec3 tint;
void main(void) {
    float t = vCrown.z;
    float r = length(vCrown.xy);
    // a ring runs out and thins, with a bead standing where the drop went in
    float at = 0.25 + 0.7 * (1.0 - (1.0 - t) * (1.0 - t));
    float ring = 1.0 - smoothstep(0.06, 0.2 - 0.08 * t, abs(r - at));
    float bead = (1.0 - smoothstep(0.1, 0.24, r)) * step(t, 0.35);
    float a = mix((1.0 - smoothstep(0.3, 0.75, r)) * step(t, 0.3) * 0.55, max(ring, bead), vCrown.w) * (1.0 - smoothstep(0.45, 0.95, t));
    if (a < 0.03) discard;
    gl_FragColor = vec4(tint, a * 0.62);
}`;

const BROLLIES = [
    ["#e2432f", "#fbf1dd"],
    ["#2f58b8", "#fbf1dd"],
    ["#f6b73c", "#d6452f"],
    ["#2a9d8f", "#fbf1dd"],
    ["#5b3f8c", "#f6b73c"],
] as const;

export class Rainfall {
    /** How hard it is raining, 0..1. */
    public amount = 0;
    private readonly _strokes: Mesh;
    private readonly _splashes: Mesh;
    private readonly _brollies: Mesh[] = [];
    private readonly _materials: ShaderMaterial[] = [];
    private readonly _centre = new Vector3();
    private readonly _ground = new Vector3();
    private readonly _tint = new Color3(0.86, 0.92, 1);
    private _time = 0;

    constructor(scene: Scene, parent: TransformNode, seats: readonly { x: number; y: number; z: number; row?: number }[]) {
        this._strokes = this._field(scene, "rain", "ppRain", BOX.strokes, -1, 1);
        this._splashes = this._field(scene, "rainSplash", "ppSplash", PATCH.drops, -1, 1);
        this._strokes.parent = this._splashes.parent = parent;
        this._umbrellas(scene, parent, seats);
        this.setEnabled(false);
    }

    /** One quad per home, all in one mesh. */
    private _field(scene: Scene, name: string, shader: string, count: number, x0: number, x1: number): Mesh {
        const pos = new Float32Array(count * 12);
        const home = new Float32Array(count * 16);
        const idx = new Uint32Array(count * 6);
        let seed = 91;
        const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
        for (let i = 0; i < count; i++) {
            const at = [rnd(), rnd(), rnd(), rnd()];
            pos.set([x0, 0, 0, x1, 0, 0, x1, 1, 0, x0, 1, 0], i * 12);
            for (let k = 0; k < 4; k++) home.set(at, i * 16 + k * 4);
            const v = i * 4;
            idx.set([v, v + 1, v + 2, v, v + 2, v + 3], i * 6);
        }
        const mesh = new Mesh(name, scene);
        const data = new VertexData();
        data.positions = pos;
        data.indices = idx;
        data.applyToMesh(mesh);
        mesh.setVerticesData("home", home, false, 4);
        const mat = new ShaderMaterial(`${name}Mat`, scene, shader, {
            attributes: ["position", "home"],
            uniforms: ["viewProjection", "eye", "centre", "fall", "time", "amount", "tint"],
            needAlphaBlending: true,
        });
        mat.backFaceCulling = false;
        mat.disableDepthWrite = true;
        mat.setVector3("fall", FALL);
        this._materials.push(mat);
        mesh.material = mat;
        mesh.alwaysSelectAsActiveMesh = true;
        mesh.isPickable = false;
        mesh.metadata = { noInk: true };
        mesh.alphaIndex = 40;
        return mesh;
    }

    /** Umbrellas over a scatter of the lower rows: eight gores in two colours on a cane. */
    private _umbrellas(scene: Scene, parent: TransformNode, seats: readonly { x: number; y: number; z: number; row?: number }[]): void {
        const spots: { x: number; y: number; z: number }[][] = BROLLIES.map(() => []);
        seats.forEach((s, i) => {
            const r = Math.abs(Math.sin(i * 78.233 + 3.1) * 43758.5453) % 1;
            if ((s.row ?? 99) > 13 || r > 0.15) return;
            spots[Math.floor((r / 0.15) * BROLLIES.length)].push(s);
        });
        const mat = toonMaterial(scene, "brolly", { rim: 0.25 });
        mat.backFaceCulling = false;
        BROLLIES.forEach(([a, b], n) => {
            const g = new GeoBuilder();
            const gores = 8;
            const rings = [
                [0, 0.3],
                [0.3, 0.255],
                [0.52, 0.13],
                [0.62, 0],
            ];
            for (let k = 0; k < gores; k++) {
                const tint = Color3.FromHexString(k % 2 ? a : b);
                const at = (r: number, y: number, e: number) => {
                    const t = ((k + e) / gores) * Math.PI * 2;
                    return g.vertex(Math.cos(t) * r, y - (e === 0.5 && r > 0.6 ? -0.035 : 0), Math.sin(t) * r, tint);
                };
                for (let j = 0; j < rings.length - 1; j++) {
                    for (const e of [0, 0.5]) g.quad(at(rings[j][0], rings[j][1], e), at(rings[j][0], rings[j][1], e + 0.5), at(rings[j + 1][0], rings[j + 1][1], e + 0.5), at(rings[j + 1][0], rings[j + 1][1], e));
                }
            }
            const cane = Color3.FromHexString("#3a2436");
            for (const [dx, dz] of [
                [0.012, 0],
                [0, 0.012],
            ]) g.quad(g.vertex(-dx, 0.36, -dz, cane), g.vertex(dx, 0.36, dz, cane), g.vertex(dx, -0.5, dz, cane), g.vertex(-dx, -0.5, -dz, cane));
            g.orient(() => [0, 1, 0]);
            const mesh = g.build(`brolly${n}`, scene, mat);
            const mats = new Float32Array(spots[n].length * 16);
            spots[n].forEach((s, i) => {
                const lean = Math.sin(i * 12.9) * 0.2;
                Matrix.Compose(new Vector3(1, 1, 1), Quaternion.RotationYawPitchRoll(i * 2.4, lean, Math.cos(i * 7.7) * 0.16), new Vector3(s.x, s.y + 1.32 + Math.sin(i * 5.1) * 0.08, s.z)).copyToArray(mats, i * 16);
            });
            mesh.thinInstanceSetBuffer("matrix", mats, 16, true);
            mesh.metadata = { inkWeight: 0.45 };
            mesh.parent = parent;
            this._brollies.push(mesh);
        });
    }

    public setEnabled(on: boolean): void {
        for (const m of [this._strokes, this._splashes, ...this._brollies]) m.setEnabled(on);
    }

    /** Follows the camera: `dt` is game time, so a slow-motion replay hangs the drops in the air. */
    public update(dt: number, camera: FreeCamera, target: Vector3, night: number): void {
        const on = this.amount > 0.02;
        if (on !== this._strokes.isEnabled(false)) this.setEnabled(on);
        if (!on) return;
        // wraps on a whole number of falls through the box would show; this is long enough to never matter
        this._time = (this._time + dt) % 3600;
        const eye = camera.position;
        const look = target.subtract(eye);
        const range = look.length();
        look.scaleInPlace(1 / Math.max(range, 1e-3));
        this._centre.set(eye.x + look.x * 10, Math.max(BOX.y / 2 - 0.4, eye.y + look.y * 10), eye.z + look.z * 10);
        const out = Math.min(range, 11);
        this._ground.set(eye.x + look.x * out, 0, eye.z + look.z * out);
        // floodlights catch the drops; daylight only greys them
        this._tint.set(0.84 - 0.06 * night, 0.9 - 0.04 * night, 0.98 + 0.06 * night);
        this._materials.forEach((m, i) => {
            m.setVector3("eye", eye);
            m.setVector3("centre", i ? this._ground : this._centre);
            m.setFloat("time", this._time);
            m.setFloat("amount", this.amount);
            m.setColor3("tint", this._tint);
        });
    }
}
