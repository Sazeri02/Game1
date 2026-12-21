import { Color3, CreateSphere, DynamicTexture, Mesh, ShaderMaterial, Vector3, type Scene } from "../engine/babylon";
import { ShaderStore } from "core/Engines/shaderStore";
import { rng } from "../characters/appearance";

ShaderStore.ShadersStore["ppSkyVertexShader"] = `
precision highp float;
attribute vec3 position;
uniform mat4 worldViewProjection;
varying vec3 vDir;
void main(void) {
    vDir = position;
    gl_Position = worldViewProjection * vec4(position, 1.0);
}`;

ShaderStore.ShadersStore["ppSkyFragmentShader"] = `
precision highp float;
varying vec3 vDir;
uniform vec3 topColor;
uniform vec3 horizonColor;
uniform vec3 bottomColor;
uniform vec3 sunDir;
uniform vec3 sunColor;
uniform sampler2D cloudBank;
uniform float drift;
uniform float curve;
uniform float twilight;
uniform float night;
uniform float storm;

// Put a tiny four-point glint in selected cells of the celestial sphere.
// World coordinates keep the stars stationary through dolly and pan shots.
float stars(vec2 sky, float density) {
    vec2 st = sky * density;
    vec2 id = floor(st);
    vec3 m = fract(id.xyx * vec3(.1031, .11369, .13787));
    m += dot(m, m.yzx + 19.19);
    vec3 rnd = fract((m.xxy + m.yzz) * m.zyx);
    vec2 v = abs(fract(st) - 0.2 - 0.6 * rnd.xy);
    vec2 a = max(v, vec2(0.001));
    float r = length(a) + min(a.x,a.y)*2.6;
    float size = 0.024 + 0.068*pow(rnd.z, 18.);
    float blink = 0.84 + 0.16 * cos(rnd.x * 60. + drift * 18400.);
    return (1. - smoothstep(.0, size, r)) * blink * smoothstep(.54,.94,rnd.z);
}
void main(void) {
    vec3 d = normalize(vDir);
    float h = clamp(d.y, 0.0, 1.0);
    // A blend of solid and split-fountain inks. At dusk a rose band separates
    // tangerine at the horizon from the blue-violet overhead.
    float g = pow(h, curve);
    float bands = 8.0;
    float b = floor(g * bands);
    float f = fract(g * bands);
    float q = mix(g, (b + smoothstep(0.76, 1.0, f)) / bands, 0.48);
    vec3 col = mix(horizonColor, topColor, q);
    col += vec3(0.21, -0.055, 0.09) * (4.0 * q * (1.0 - q)) * twilight;
    col = mix(col, bottomColor, clamp(-d.y * 4.0, 0.0, 1.0));

    float blueHour = smoothstep(0.2, 1., night);
    vec2 globe = vec2(atan(d.z, d.x) * 0.159155, h * .18);
    if (blueHour > 0.) {
        // Hot afterglow remains behind the roof. Indigo takes over at altitude.
        vec3 air = mix(vec3(1.,.54,.39), vec3(.52,.26,.59), smoothstep(.0,.21,h));
        air = mix(air, vec3(.105,.20,.53), smoothstep(.15,.36,h));
        air = mix(air, topColor, smoothstep(.26,.72,h));
        air += vec3(.12,.08,.01)*exp(-11.*abs(h-.145));
        air += vec3(.94,.96,1.) * (stars(globe, 156.) + .46 * stars(globe,308.)) * smoothstep(.12,.44,h);
        col = mix(col, air, blueHour * smoothstep(-.2,0.,d.y));
    }

    // The sun comes to rest just above the western rim for the flags.
    vec3 light = normalize(mix(sunDir, vec3(-0.43, 0.41, -1.), twilight));
    light = normalize(mix(light, vec3(-1.,.53,-.17), blueHour));
    float r = length(d - light);
    float radius = mix(mix(0.059, 0.102, twilight), 0.062, blueHour);
    float sd = r / radius;
    float halo = 0.38 * exp(-1.9 * r) + 0.16 * (1. - smoothstep(1.70,1.74,sd))
               + 0.18 * (1. - smoothstep(1.33,1.37,sd));
    halo = mix(halo, 0.38 * exp(-1.7 * sd) + .035 * (1.-smoothstep(1.55,1.59,sd)), blueHour);
    col = mix(col, sunColor, halo);
    col = mix(col, sunColor + vec3(0.06), 1. - smoothstep(0.99,1.01,sd));

    // Two layers of drifting, hand-cut cumulus. The atlas stores coverage and
    // paint values, so all three tones follow the sun through a change of mood.
    vec2 uv = vec2(globe.x + drift, clamp(d.y * 1.26, 0.0, 1.0));
    vec3 cloud = texture2D(cloudBank, uv).rgb;
    vec2 high = vec2(uv.x * 2.0 - drift * 3.0 + 0.4, uv.y * 0.82 + 0.06);
    vec3 cirrus = texture2D(cloudBank, high).rgb;
    float mask = smoothstep(0., 0.075, h) * (1. - smoothstep(0.62, 0.78, h));
    col = mix(col, sunColor, mask * cirrus.r * mix(.31,.092,blueHour));
    vec3 shade = mix(vec3(.75,.82,.96), vec3(.75,.36,.48), twilight);
    vec3 lit = mix(vec3(1.,.985,.92), vec3(1.,.68,.43), twilight);
    vec3 bank = mix(shade, lit, cloud.g);
    bank = mix(bank, sunColor, cloud.b);
    vec3 vapour = mix(vec3(.16,.16,.43), vec3(.38,.26,.54),cloud.g);
    vapour = mix(vapour, mix(vec3(1.,.52,.36), vec3(.52,.48,.82), smoothstep(.16,.5,h)), cloud.b);
    bank = mix(bank, vapour, blueHour);
    col = mix(col, bank, mask * cloud.r * (0.66 + 0.34 * smoothstep(0.05,0.32,h)));

    // Rain: one low ceiling of layered wash, darker in the folds, pale where it thins
    // over the rim. Dusk warms its underside; at night the floodlights stain it violet.
    if (storm > 0.) {
        vec3 a = texture2D(cloudBank, vec2(globe.x * 2. + drift * 5., d.y * .8 + .1)).rgb;
        vec3 b = texture2D(cloudBank, vec2(globe.x * 3. - drift * 3. + .3, d.y * 1.5)).rgb;
        float fold = .5 + .5 * sin(globe.x * 41. + 7. * h + 2.4 * sin(globe.x * 23. + h * 9.));
        float ceiling = clamp(.22 + .3 * fold + .34 * a.g * a.r + .24 * b.r, 0., 1.);
        ceiling = mix(ceiling, floor(ceiling * 6. + .5) / 6., .6);
        vec3 deep = mix(vec3(.33,.40,.52), vec3(.36,.24,.40), twilight);
        vec3 thin = mix(vec3(.70,.76,.81), vec3(.88,.60,.55), twilight);
        deep = mix(deep, vec3(.055,.06,.17), blueHour);
        thin = mix(thin, vec3(.27,.23,.43), blueHour);
        vec3 cover = mix(deep, thin, ceiling * (1. - .45 * h) + .3 * (1. - smoothstep(0., .2, h)));
        col = mix(col, cover, storm * .94);
    }
    gl_FragColor = vec4(col, 1.0);
}`;

export interface SkyPalette {
    top: Color3;
    horizon: Color3;
    bottom: Color3;
}

export const SKY_DAY: SkyPalette = {
    top: Color3.FromHexString("#1677c5"),
    horizon: Color3.FromHexString("#ffedc0"),
    bottom: Color3.FromHexString("#a7b77c"),
};

/** One seamless panorama, printed once. R is coverage, G is light and B is the rim. */
function paintClouds(scene: Scene): DynamicTexture {
    const w = 4096;
    const h = 512;
    const atlas = new DynamicTexture("ppClouds", { width: w, height: h }, scene, true);
    const c = atlas.getContext() as unknown as CanvasRenderingContext2D;
    const rand = rng(1976);
    c.fillStyle = "#000";
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 35; i++) {
        const x = (i + rand()) * w / 35;
        const y = 60 + rand() ** 2 * 320;
        const size = 12 + rand() * 41;
        const lobes = Array.from({ length: 8 }, (_, j) => {
            const dx = (j - 3.5) / 3.5;
            const r = size * (0.32 + rand() * 0.8) * (1 - 0.6 * dx * dx);
            return { dx: dx * size * 1.9, r };
        });
        for (const wrap of [-w, 0, w]) {
            if (x + wrap < -size * 4 || x + wrap > w + size * 4) continue;
            c.save();
            c.translate(x + wrap, y);
            c.beginPath();
            c.rect(-4 * size, 0, 8 * size, size * 2.4);
            c.clip();
            const bank = new Path2D();
            for (const lobe of lobes) {
                bank.moveTo(lobe.dx + lobe.r, lobe.r * 0.18);
                bank.arc(lobe.dx, lobe.r * 0.18, lobe.r, 0, 2 * Math.PI);
            }
            c.fillStyle = "#fff";
            c.fill(bank);
            c.clip(bank);
            c.translate(-size * 0.04, -size * 0.075);
            c.fillStyle = "#fffa00";
            c.fill(bank);
            c.translate(-size * 0.48, -size * 0.32);
            c.fillStyle = "#ff2000";
            c.fill(bank);
            c.restore();

            // Loose, horizontal brush strokes that extend beyond the flat bases.
            c.fillStyle = "#ff8000";
            c.fillRect(x + wrap - 2.7 * size, y, 5.3 * size, size * 0.07);
            c.fillStyle = "#fff";
            c.fillRect(x + wrap - 0.65 * size, y - size * 0.13, size * 2.7, size * 0.045);
        }
    }
    atlas.update(false);
    return atlas;
}

export class Sky {
    public readonly dome: Mesh;
    public readonly material: ShaderMaterial;
    private _drift = 0;

    constructor(scene: Scene, sunDir: Vector3) {
        this.dome = CreateSphere("sky", { diameter: 1800, segments: 24, sideOrientation: Mesh.BACKSIDE }, scene);
        this.dome.infiniteDistance = true;
        this.dome.isPickable = false;
        this.dome.metadata = { noInk: true };
        const mat = new ShaderMaterial("skyMat", scene, "ppSky", {
            attributes: ["position"],
            uniforms: ["worldViewProjection", "topColor", "horizonColor", "bottomColor", "sunDir", "sunColor", "curve", "twilight", "night", "storm", "drift"],
            samplers: ["cloudBank"],
        });
        mat.backFaceCulling = false;
        mat.disableDepthWrite = true;
        this.material = mat;
        this.dome.material = mat;
        this.setPalette(SKY_DAY);
        this.setCurve(0.36);
        mat.setVector3("sunDir", sunDir.scale(-1));
        mat.setColor3("sunColor", Color3.FromHexString("#fff6dc"));
        mat.setTexture("cloudBank", paintClouds(scene));
        mat.setFloat("drift", 0);
        mat.setFloat("storm", 0);
    }

    public setStorm(v: number): void {
        this.material.setFloat("storm", v);
    }

    public setCurve(c: number, twilight = 0, night = 0): void {
        this.material.setFloat("curve", c);
        this.material.setFloat("twilight", twilight);
        this.material.setFloat("night", night);
    }

    public setPalette(p: SkyPalette): void {
        this.material.setColor3("topColor", p.top);
        this.material.setColor3("horizonColor", p.horizon);
        this.material.setColor3("bottomColor", p.bottom);
    }

    public update(dt: number): void {
        this._drift = (this._drift + dt * 0.00072) % 1;
        this.material.setFloat("drift", this._drift);
    }
}
