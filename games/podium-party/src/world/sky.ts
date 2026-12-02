import { Color3, CreateSphere, Mesh, ShaderMaterial, Vector3, type Scene } from "../engine/babylon";
import { ShaderStore } from "core/Engines/shaderStore";
import { toonMaterial } from "../engine/toon";
import { GeoBuilder } from "./geo";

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
uniform float curve;
void main(void) {
    vec3 d = normalize(vDir);
    float h = clamp(d.y, 0.0, 1.0);
    // poster sky: the gradient is printed in flat bands with a hair of softness between them
    float g = pow(h, curve);
    float bands = 7.0;
    float b = floor(g * bands);
    float f = fract(g * bands);
    float q = (b + smoothstep(0.9, 1.0, f)) / bands;
    vec3 col = mix(horizonColor, topColor, q);
    col = mix(col, bottomColor, clamp(-d.y * 4.0, 0.0, 1.0));
    // flat sun disc with two halo rings
    float s = dot(d, normalize(sunDir));
    float disc = smoothstep(0.99905, 0.99925, s);
    float ring1 = smoothstep(0.9955, 0.9958, s) * 0.35;
    float ring2 = smoothstep(0.986, 0.9864, s) * 0.18;
    col = mix(col, sunColor, max(disc, max(ring1, ring2)));
    gl_FragColor = vec4(col, 1.0);
}`;

export interface SkyPalette {
    top: Color3;
    horizon: Color3;
    bottom: Color3;
}

export const SKY_DAY: SkyPalette = {
    top: Color3.FromHexString("#4f93c9"),
    horizon: Color3.FromHexString("#f4dfb8"),
    bottom: Color3.FromHexString("#a7b77c"),
};

export class Sky {
    public readonly dome: Mesh;
    public readonly material: ShaderMaterial;
    public readonly clouds: Mesh[] = [];
    private _t = 0;

    constructor(
        private readonly _scene: Scene,
        sunDir: Vector3
    ) {
        this.dome = CreateSphere("sky", { diameter: 1800, segments: 24, sideOrientation: Mesh.BACKSIDE }, _scene);
        this.dome.infiniteDistance = true;
        this.dome.isPickable = false;
        this.dome.metadata = { noInk: true };
        const mat = new ShaderMaterial("skyMat", _scene, "ppSky", {
            attributes: ["position"],
            uniforms: ["worldViewProjection", "topColor", "horizonColor", "bottomColor", "sunDir", "sunColor", "curve"],
        });
        mat.backFaceCulling = false;
        mat.disableDepthWrite = true;
        this.material = mat;
        this.dome.material = mat;
        this.dome.renderingGroupId = 0;
        this.setPalette(SKY_DAY);
        this.setCurve(0.36);
        mat.setVector3("sunDir", sunDir.scale(-1));
        mat.setColor3("sunColor", Color3.FromHexString("#fff6dc"));
        this._buildClouds();
    }

    /** How far up the horizon colour climbs (lower = more sky colour, higher = more glow). */
    public setCurve(c: number): void {
        this.material.setFloat("curve", c);
    }

    public setPalette(p: SkyPalette): void {
        this.material.setColor3("topColor", p.top);
        this.material.setColor3("horizonColor", p.horizon);
        this.material.setColor3("bottomColor", p.bottom);
    }

    private _buildClouds(): void {
        const mat = toonMaterial(this._scene, "cloud", { color: Color3.FromHexString("#fbf3e2"), emissive: new Color3(0.3, 0.28, 0.3), rim: 0, threshold: 0.1, halftone: 0.3 });
        mat.fogEnabled = false;
        let seed = 7;
        const rnd = () => {
            seed = (seed * 16807) % 2147483647;
            return seed / 2147483647;
        };
        for (let i = 0; i < 26; i++) {
            const g = new GeoBuilder();
            const puffs = 5 + Math.floor(rnd() * 5);
            const base = CreateSphere("tmp", { diameter: 2, segments: 8 }, this._scene);
            const pos = base.getVerticesData("position")!;
            const idx = base.getIndices()!;
            for (let p = 0; p < puffs; p++) {
                const r = 9 + rnd() * 10;
                const cx = (p - puffs / 2) * 10 + (rnd() - 0.5) * 6;
                const cy = Math.max(0, r * 0.3 - Math.abs(p - puffs / 2) * 2) + rnd() * 3;
                const cz = (rnd() - 0.5) * 10;
                const start = g.vertexCount;
                for (let v = 0; v < pos.length; v += 3) {
                    g.vertex(cx + pos[v] * r, cy + Math.max(pos[v + 1] * r, -r * 0.35), cz + pos[v + 2] * r);
                }
                // babylon builder winding is clockwise -> reverse into our CCW authoring
                for (let k = 0; k < idx.length; k += 3) g.tri(start + idx[k], start + idx[k + 2], start + idx[k + 1]);
            }
            base.dispose();
            const m = g.build(`cloud${i}`, this._scene, mat);
            const ang = (i / 26) * Math.PI * 2 + rnd() * 0.2;
            const dist = 420 + rnd() * 260;
            m.position.set(Math.cos(ang) * dist, 70 + rnd() * 110, Math.sin(ang) * dist);
            m.rotation.y = -ang + Math.PI / 2;
            m.scaling.setAll(0.8 + rnd() * 0.9);
            this.clouds.push(m);
        }
    }

    public update(dt: number): void {
        this._t += dt;
        for (let i = 0; i < this.clouds.length; i++) {
            const c = this.clouds[i];
            const a = Math.atan2(c.position.z, c.position.x) + dt * 0.002;
            const r = Math.hypot(c.position.x, c.position.z);
            c.position.x = Math.cos(a) * r;
            c.position.z = Math.sin(a) * r;
        }
    }
}
