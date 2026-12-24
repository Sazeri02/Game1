import { PALETTE } from "../engine/look";
import { Color3, Color4, CreateGround, DynamicTexture, Mesh, ParticleSystem, StandardMaterial, TrailMesh, Vector3, type AbstractMesh, type Scene, type Texture } from "../engine/babylon";
import { toonMaterial } from "../engine/toon";

/**
 * The paper streamer a thrown thing draws behind it. Disposing a TrailMesh leaves its per-frame
 * update subscribed to the scene for good, so it has to be stopped first.
 */
export class Streamer {
    private readonly _mesh: TrailMesh;

    constructor(scene: Scene, behind: AbstractMesh, opts: { width: number; length: number; alpha: number }) {
        this._mesh = new TrailMesh("streamer", behind, scene, opts.width, opts.length, true);
        this._mesh.material = toonMaterial(scene, "streamer", { color: Color3.FromHexString("#f6eedc"), alpha: opts.alpha, unlit: true, backFaceCulling: false });
        this._mesh.metadata = { noInk: true };
    }

    public dispose(): void {
        this._mesh.stop();
        this._mesh.dispose();
    }
}

type Kind = "dust" | "chalk" | "sand" | "splash" | "confetti" | "sparkle" | "smoke" | "grass" | "turf" | "spray" | "firework" | "flash";

type Tex = "puff" | "chip" | "drop" | "bead" | "star" | "square" | "flash";

interface Preset {
    capacity: number;
    color1: string;
    color2: string;
    /** dead colour; the alpha is ignored: particles pop out by shrinking, they never go see-through */
    colorDead: string;
    minSize: number;
    maxSize: number;
    minLife: number;
    maxLife: number;
    minPower: number;
    maxPower: number;
    gravity: number;
    dir1: [number, number, number];
    dir2: [number, number, number];
    texture: Tex;
    blend: number;
    spin?: boolean;
    /** oriented along the velocity and drawn long (water ribbons, sand streaks) */
    stretch?: [number, number];
    /** size over life: [age 0..1, scale] keys; default pops in and shrinks away */
    sizes?: [number, number][];
    /** keep the alpha fade (light: camera flashes) */
    fade?: boolean;
}

const POP: [number, number][] = [
    [0, 0.55],
    [0.12, 1.1],
    [0.55, 1],
    [1, 0],
];
const BILLOW: [number, number][] = [
    [0, 0.4],
    [0.25, 1],
    [0.8, 1.05],
    [1, 0],
];

/*
 * Every effect is printed, not rendered: flat fills from the palette with an ink keyline and a
 * flat shadow, hard edges, no soft gradients or additive glow (except the photographers' flash
 * bulbs, which are light). Particles grow in and shrink out rather than fading through alpha.
 */
const PRESETS: Record<Kind, Preset> = {
    dust: { capacity: 400, color1: "#f3e2c8ff", color2: "#e6cfaeff", colorDead: "#e8cfb0ff", minSize: 0.16, maxSize: 0.34, minLife: 0.35, maxLife: 0.7, minPower: 0.6, maxPower: 2, gravity: -0.5, dir1: [-1, 0.6, -1], dir2: [1, 1.4, 1], texture: "puff", blend: ParticleSystem.BLENDMODE_STANDARD, sizes: BILLOW },
    chalk: { capacity: 300, color1: "#fbf6eaff", color2: "#efe6d2ff", colorDead: "#efe6d2ff", minSize: 0.12, maxSize: 0.28, minLife: 0.4, maxLife: 0.8, minPower: 0.8, maxPower: 2.4, gravity: -0.8, dir1: [-1, 0.4, -1], dir2: [1, 1.6, 1], texture: "puff", blend: ParticleSystem.BLENDMODE_STANDARD, sizes: BILLOW },
    sand: { capacity: 600, color1: "#f5d7a1ff", color2: "#d9a865ff", colorDead: "#e2b877ff", minSize: 0.06, maxSize: 0.15, minLife: 0.5, maxLife: 1.0, minPower: 2, maxPower: 5.5, gravity: -9, dir1: [-0.8, 1.4, -0.8], dir2: [0.8, 2.4, 0.8], texture: "chip", blend: ParticleSystem.BLENDMODE_STANDARD, spin: true, sizes: POP },
    grass: { capacity: 300, color1: "#86b057ff", color2: "#5f9a50ff", colorDead: "#5f9a50ff", minSize: 0.05, maxSize: 0.12, minLife: 0.4, maxLife: 0.9, minPower: 1.5, maxPower: 4, gravity: -9, dir1: [-0.8, 1.4, -0.8], dir2: [0.8, 2.4, 0.8], texture: "chip", blend: ParticleSystem.BLENDMODE_STANDARD, spin: true, sizes: POP },
    turf: { capacity: 200, color1: "#7a5a3cff", color2: "#4f7a3eff", colorDead: "#5a4630ff", minSize: 0.08, maxSize: 0.18, minLife: 0.5, maxLife: 0.9, minPower: 2, maxPower: 4.5, gravity: -11, dir1: [-0.7, 1.6, -0.7], dir2: [0.7, 2.6, 0.7], texture: "chip", blend: ParticleSystem.BLENDMODE_STANDARD, spin: true, sizes: POP },
    splash: { capacity: 900, color1: "#fbf6eaff", color2: "#bfe6e8ff", colorDead: "#a8dcdcff", minSize: 0.07, maxSize: 0.2, minLife: 0.4, maxLife: 0.85, minPower: 1.5, maxPower: 4.5, gravity: -9.8, dir1: [-0.7, 1.6, -0.7], dir2: [0.7, 2.8, 0.7], texture: "drop", blend: ParticleSystem.BLENDMODE_STANDARD, stretch: [1, 1.7], sizes: POP },
    spray: { capacity: 600, color1: "#fbf6eaff", color2: "#d0eef0ff", colorDead: "#d6efeeff", minSize: 0.05, maxSize: 0.12, minLife: 0.25, maxLife: 0.5, minPower: 0.8, maxPower: 2.2, gravity: -8, dir1: [-0.6, 0.8, -0.6], dir2: [0.6, 1.6, 0.6], texture: "bead", blend: ParticleSystem.BLENDMODE_STANDARD, sizes: POP },
    confetti: { capacity: 1500, color1: "#ff4d6dff", color2: "#ffd166ff", colorDead: "#3a86ffff", minSize: 0.08, maxSize: 0.16, minLife: 2.5, maxLife: 4.5, minPower: 4, maxPower: 10, gravity: -2.2, dir1: [-1, 2.5, -1], dir2: [1, 4, 1], texture: "square", blend: ParticleSystem.BLENDMODE_STANDARD, spin: true, sizes: [[0, 1], [0.85, 1], [1, 0]] },
    sparkle: { capacity: 300, color1: "#fbd36bff", color2: "#fbf6eaff", colorDead: "#f5c54aff", minSize: 0.1, maxSize: 0.24, minLife: 0.3, maxLife: 0.6, minPower: 1, maxPower: 3.5, gravity: 0, dir1: [-1, -0.2, -1], dir2: [1, 1.5, 1], texture: "star", blend: ParticleSystem.BLENDMODE_STANDARD, spin: true, sizes: POP },
    firework: { capacity: 2400, color1: "#ffffffff", color2: "#ffffffff", colorDead: "#ffffffff", minSize: 0.5, maxSize: 1.0, minLife: 1.0, maxLife: 1.8, minPower: 9, maxPower: 15, gravity: -4, dir1: [-1, -1, -1], dir2: [1, 1, 1], texture: "star", blend: ParticleSystem.BLENDMODE_STANDARD, sizes: POP },
    flash: { capacity: 400, color1: "#ffffffff", color2: "#fff6d0ff", colorDead: "#ffffff00", minSize: 0.35, maxSize: 0.6, minLife: 0.08, maxLife: 0.16, minPower: 0, maxPower: 0.01, gravity: 0, dir1: [0, 1, 0], dir2: [0, 1, 0], texture: "flash", blend: ParticleSystem.BLENDMODE_ADD, fade: true },
    smoke: { capacity: 120, color1: "#f6eedcff", color2: "#e6dccaff", colorDead: "#f6eedcff", minSize: 0.3, maxSize: 0.6, minLife: 0.8, maxLife: 1.5, minPower: 0.3, maxPower: 1, gravity: 0.6, dir1: [-0.5, 0.5, -0.5], dir2: [0.5, 1.2, 0.5], texture: "puff", blend: ParticleSystem.BLENDMODE_STANDARD, sizes: BILLOW },
};

const INK = PALETTE.ink;

function makeTexture(scene: Scene, kind: Tex): Texture {
    const S = 64;
    const t = new DynamicTexture(`fx-${kind}`, { width: S, height: S }, scene, true);
    const c = t.getContext() as unknown as CanvasRenderingContext2D;
    c.clearRect(0, 0, S, S);
    c.lineJoin = "round";
    const inked = (path: () => void, fill = "#ffffff", line = 4) => {
        c.beginPath();
        path();
        c.fillStyle = fill;
        c.fill();
        c.strokeStyle = INK;
        c.lineWidth = line;
        c.stroke();
    };
    if (kind === "puff") {
        // a cel cloud: three lobes inked as one silhouette, a flat shadow under the right side
        const lobes: [number, number, number][] = [
            [24, 36, 15],
            [38, 34, 16],
            [31, 22, 14],
        ];
        c.fillStyle = INK;
        for (const [x, y, r] of lobes) {
            c.beginPath();
            c.arc(x, y, r + 2.5, 0, Math.PI * 2);
            c.fill();
        }
        c.fillStyle = "#ffffff";
        for (const [x, y, r] of lobes) {
            c.beginPath();
            c.arc(x, y, r - 0.5, 0, Math.PI * 2);
            c.fill();
        }
        c.save();
        c.beginPath();
        for (const [x, y, r] of lobes) c.arc(x, y, r - 0.5, 0, Math.PI * 2);
        c.clip();
        c.fillStyle = "#cbbfae";
        for (const [x, y, r] of lobes) {
            c.beginPath();
            c.arc(x + r * 0.55, y + r * 0.55, r * 0.95, 0, Math.PI * 2);
            c.fill();
        }
        c.fillStyle = "#ffffff";
        for (const [x, y, r] of lobes) {
            c.beginPath();
            c.arc(x - r * 0.12, y - r * 0.12, r * 0.78, 0, Math.PI * 2);
            c.fill();
        }
        c.restore();
    } else if (kind === "chip") {
        // a hard-edged grain/clod: an irregular pentagon with a flat shadow facet
        const pts: [number, number][] = [
            [32, 10],
            [53, 24],
            [47, 50],
            [18, 54],
            [11, 28],
        ];
        inked(() => {
            pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
            c.closePath();
        }, "#ffffff", 5);
        c.beginPath();
        c.moveTo(32, 33);
        c.lineTo(47, 50);
        c.lineTo(18, 54);
        c.closePath();
        c.fillStyle = "#b9b0a2";
        c.fill();
    } else if (kind === "drop") {
        // a water drop drawn long: the round head leads (canvas top = along the velocity once
        // stretched), the tail tapers away behind it
        inked(() => {
            c.moveTo(32, 60);
            c.bezierCurveTo(40, 42, 47, 31, 47, 21);
            c.arc(32, 21, 15, 0, Math.PI, true);
            c.bezierCurveTo(17, 31, 24, 42, 32, 60);
            c.closePath();
        }, "#ffffff", 4);
        c.fillStyle = "rgba(150,165,175,0.55)";
        c.beginPath();
        c.arc(36, 24, 9, -0.2, Math.PI * 0.9);
        c.fill();
    } else if (kind === "bead") {
        // a round bead of water with an ink keyline and a flat shadow
        inked(() => c.arc(32, 32, 22, 0, Math.PI * 2), "#ffffff", 5);
        c.fillStyle = "rgba(150,165,175,0.55)";
        c.beginPath();
        c.arc(38, 38, 15, -0.4, Math.PI * 1.1);
        c.fill();
    } else if (kind === "star") {
        // a fat four-point twinkle with an ink keyline (no thin "+" crosses)
        inked(() => {
            for (let i = 0; i < 8; i++) {
                const r = i % 2 ? 9 : 27;
                const a = (i * Math.PI) / 4 - Math.PI / 2;
                const x = 32 + Math.cos(a) * r;
                const y = 32 + Math.sin(a) * r;
                if (i) c.lineTo(x, y);
                else c.moveTo(x, y);
            }
            c.closePath();
        }, "#ffffff", 4);
    } else if (kind === "square") {
        inked(() => c.rect(12, 20, 40, 24), "#ffffff", 3);
        c.fillStyle = "rgba(0,0,0,0.18)";
        c.fillRect(12, 34, 40, 10);
    } else {
        // flash bulb: a hard eight-ray burst
        c.fillStyle = "#fff";
        c.beginPath();
        for (let i = 0; i < 16; i++) {
            const r = i % 2 ? 8 : 31;
            const a = (i * Math.PI) / 8;
            c.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r);
        }
        c.fill();
    }
    t.hasAlpha = true;
    t.update(true);
    return t;
}

const CONFETTI_COLORS = [...PALETTE.stripe, PALETTE.paper];
const FIREWORK_COLORS = [...PALETTE.stripe, PALETTE.paper, PALETTE.gold];

interface Ring {
    mesh: Mesh;
    age: number;
    life: number;
    radius: number;
}

export interface BurstAim {
    /** emission direction range, overriding the preset's */
    dir1: [number, number, number];
    dir2: [number, number, number];
}

/** Pooled particle bursts. */
export class FX {
    private readonly _systems = new Map<Kind, ParticleSystem[]>();
    private readonly _textures = new Map<string, Texture>();
    private readonly _rings: Ring[] = [];
    private _ringMat: StandardMaterial | null = null;
    private _timeScale = 1;
    /** The most systems kept of any one kind of burst. */
    public static readonly POOL = 6;
    /** How many systems there can ever be. */
    public readonly limit = FX.POOL * Object.keys(PRESETS).length;
    /** Rain: feet and landings throw water where they would have raised dust. */
    public wet = false;

    constructor(private readonly _scene: Scene) {}

    private _get(kind: Kind): ParticleSystem {
        const list = this._systems.get(kind) ?? [];
        this._systems.set(kind, list);
        // one still waiting to emit this frame's burst is spoken for: moving it would move that burst
        const free = list.find((p) => p.manualEmitCount <= 0 && (!p.isAlive() || p.getActiveCount() === 0));
        if (free && list.length > 3) return free;
        if (list.length >= FX.POOL) return list[(Math.random() * list.length) | 0];
        const pr = PRESETS[kind];
        const ps = new ParticleSystem(`fx-${kind}-${list.length}`, pr.capacity, this._scene);
        let tex = this._textures.get(pr.texture);
        if (!tex) {
            tex = makeTexture(this._scene, pr.texture);
            this._textures.set(pr.texture, tex);
        }
        ps.particleTexture = tex;
        ps.color1 = Color4.FromHexString(pr.color1);
        ps.color2 = Color4.FromHexString(pr.color2);
        ps.colorDead = Color4.FromHexString(pr.colorDead);
        ps.minSize = pr.minSize;
        ps.maxSize = pr.maxSize;
        ps.minLifeTime = pr.minLife;
        ps.maxLifeTime = pr.maxLife;
        ps.minEmitPower = pr.minPower;
        ps.maxEmitPower = pr.maxPower;
        ps.gravity = new Vector3(0, pr.gravity, 0);
        ps.direction1 = new Vector3(...pr.dir1);
        ps.direction2 = new Vector3(...pr.dir2);
        ps.blendMode = pr.blend;
        if (!pr.fade) ps.colorDead.a = ps.color1.a;
        // size gradients are absolute sizes, so scale the keys by the preset range
        for (const [age, k] of pr.sizes ?? []) ps.addSizeGradient(age, k * pr.minSize, k * pr.maxSize);
        if (pr.stretch) {
            ps.billboardMode = ParticleSystem.BILLBOARDMODE_STRETCHED;
            ps.minScaleX = 1;
            ps.maxScaleX = 1;
            ps.minScaleY = pr.stretch[0];
            ps.maxScaleY = pr.stretch[1];
        }
        ps.emitRate = 0;
        ps.minEmitBox = new Vector3(-0.1, 0, -0.1);
        ps.maxEmitBox = new Vector3(0.1, 0.05, 0.1);
        if (pr.spin) {
            ps.minAngularSpeed = -6;
            ps.maxAngularSpeed = 6;
        }
        ps.updateSpeed = 1 / 60;
        ps.emitter = new Vector3();
        ps.start();
        list.push(ps);
        return ps;
    }

    /** One of every effect, so that nothing is made for the first time in the middle of an event. */
    public rehearse(): void {
        for (const kind of Object.keys(PRESETS) as Kind[]) if (!this._systems.has(kind)) this._get(kind);
    }

    public burst(kind: Kind, pos: Vector3, count: number, spread = 0.2, power = 1, aim?: BurstAim): void {
        if (this.wet && kind === "dust") {
            kind = "spray";
            count = Math.round(count * 1.6);
            power *= 1.35;
        }
        const ps = this._get(kind);
        const pr = PRESETS[kind];
        (ps.emitter as Vector3).copyFrom(pos);
        ps.direction1.set(...(aim?.dir1 ?? pr.dir1));
        ps.direction2.set(...(aim?.dir2 ?? pr.dir2));
        ps.minEmitBox.set(-spread, 0, -spread);
        ps.maxEmitBox.set(spread, spread * 0.5, spread);
        ps.minEmitPower = pr.minPower * power;
        ps.maxEmitPower = pr.maxPower * power;
        if (kind === "firework") {
            const c = Color4.FromHexString(FIREWORK_COLORS[(Math.random() * FIREWORK_COLORS.length) | 0] + "ff");
            ps.color1 = c;
            ps.color2 = new Color4(Math.min(1, c.r + 0.3), Math.min(1, c.g + 0.3), Math.min(1, c.b + 0.3), 1);
            ps.colorDead = new Color4(c.r, c.g, c.b, 1);
        }
        if (kind === "confetti") {
            const a = CONFETTI_COLORS[(Math.random() * CONFETTI_COLORS.length) | 0];
            const b = CONFETTI_COLORS[(Math.random() * CONFETTI_COLORS.length) | 0];
            ps.color1 = Color4.FromHexString(a + "ff");
            ps.color2 = Color4.FromHexString(b + "ff");
        }
        ps.manualEmitCount = (ps.manualEmitCount > 0 ? ps.manualEmitCount : 0) + count;
    }

    /** Big multi-colour confetti shower over an area. */
    public confettiRain(center: Vector3, size = 8, bursts = 6): void {
        for (let i = 0; i < bursts; i++) {
            const p = center.add(new Vector3((Math.random() - 0.5) * size, 0, (Math.random() - 0.5) * size));
            this.burst("confetti", p, 120, 1.5, 1);
        }
    }

    /**
     * Confetti cannons fired from behind a line of people, up and away from the camera, so the
     * shower frames them without crossing a face: `back` is the horizontal direction away from
     * the camera, `half` the half-width of the line.
     */
    public confettiCannons(center: Vector3, back: Vector3, half = 3, count = 4): void {
        const b = back.normalizeToNew();
        const side = new Vector3(-b.z, 0, b.x);
        for (let i = 0; i < count; i++) {
            const t = count === 1 ? 0 : i / (count - 1) - 0.5;
            const p = center.add(side.scale(t * 2 * (half + 1.5))).add(b.scale(1.4));
            const out = side.scale(Math.sign(t) * 0.6);
            this.burst("confetti", p, 140, 0.4, 0.9, {
                dir1: [b.x * 0.1 + out.x - 0.2, 3, b.z * 0.1 + out.z - 0.2],
                dir2: [b.x * 0.5 + out.x + 0.2, 4.2, b.z * 0.5 + out.z + 0.2],
            });
        }
    }

    /**
     * Ink rings spreading on water (or chalk rings on the ground): flat, printed keylines that grow
     * from `pos` to `radius` over `life` seconds. Several staggered rings make a splash ring-out.
     */
    public rings(pos: Vector3, radius = 1.2, count = 2, life = 0.9): void {
        for (let i = 0; i < count; i++) {
            const ring = this._ring();
            ring.mesh.position.set(pos.x, pos.y + 0.012 + i * 0.002, pos.z);
            ring.mesh.rotation.y = Math.random() * Math.PI;
            ring.mesh.scaling.setAll(0.01);
            ring.mesh.setEnabled(true);
            ring.age = -i * 0.16;
            ring.life = life;
            ring.radius = radius * (1 - i * 0.18);
        }
    }

    private _ring(): Ring {
        const free = this._rings.find((r) => !r.mesh.isEnabled());
        if (free) return free;
        if (!this._ringMat) {
            const S = 128;
            const t = new DynamicTexture("fx-ring", { width: S, height: S }, this._scene, true);
            const c = t.getContext() as unknown as CanvasRenderingContext2D;
            c.clearRect(0, 0, S, S);
            // a paper ring with an ink keyline inside and out
            c.lineWidth = 12;
            c.strokeStyle = INK;
            c.beginPath();
            c.arc(64, 64, 54, 0, Math.PI * 2);
            c.stroke();
            c.lineWidth = 7;
            c.strokeStyle = PALETTE.paper;
            c.beginPath();
            c.arc(64, 64, 54, 0, Math.PI * 2);
            c.stroke();
            t.hasAlpha = true;
            t.update(true);
            const m = new StandardMaterial("fx-ringMat", this._scene);
            m.diffuseTexture = t;
            m.useAlphaFromDiffuseTexture = true;
            m.disableLighting = true;
            m.emissiveColor = new Color3(1, 1, 1);
            m.specularColor = new Color3(0, 0, 0);
            m.backFaceCulling = false;
            m.zOffset = -4;
            this._ringMat = m;
        }
        const mesh = CreateGround(`fx-ring-${this._rings.length}`, { width: 2, height: 2 }, this._scene);
        mesh.material = this._ringMat;
        mesh.isPickable = false;
        mesh.metadata = { noInk: true };
        mesh.setEnabled(false);
        const ring: Ring = { mesh, age: 0, life: 1, radius: 1 };
        this._rings.push(ring);
        return ring;
    }

    /** Advances the ring-outs (game time). */
    public update(dt: number): void {
        if (this._due.length) {
            for (const d of this._due) d.in -= dt;
            const now = this._due.filter((d) => d.in <= 0);
            this._due = this._due.filter((d) => d.in > 0);
            for (const d of now) d.fn();
        }
        for (const r of this._rings) {
            if (!r.mesh.isEnabled()) continue;
            r.age += dt * this._timeScale;
            const k = Math.max(0, r.age / r.life);
            if (k >= 1) {
                r.mesh.setEnabled(false);
                continue;
            }
            // fast out, easing to rest; the ring thins as it widens by fading in visibility late
            const e = 1 - Math.pow(1 - k, 3);
            r.mesh.scaling.setAll(Math.max(0.01, r.radius * (0.15 + 0.85 * e)));
            r.mesh.visibility = r.age < 0 ? 0 : k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
        }
    }

    /** A volley of fireworks bursting above a point over the next couple of seconds. */
    public fireworks(center: Vector3, count = 6, spread = 60): void {
        for (let i = 0; i < count; i++) {
            this.later(i * 0.38 + Math.random() * 0.2, () => {
                const p = center.add(new Vector3((Math.random() - 0.5) * spread, Math.random() * 15, (Math.random() - 0.5) * spread));
                this.burst("firework", p, 260, 0.3, 1);
            });
        }
    }

    private _due: { in: number; fn: () => void }[] = [];

    /** Something to happen in a moment, on the game's own clock: it waits while the game is paused. */
    public later(seconds: number, fn: () => void): void {
        this._due.push({ in: seconds, fn });
    }

    /** Slows/speeds every particle system with the game's time scale. */
    public setTimeScale(s: number): void {
        this._timeScale = s;
        for (const list of this._systems.values()) for (const p of list) p.updateSpeed = (1 / 60) * s;
    }
}
