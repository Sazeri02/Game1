import { Color4, DynamicTexture, ParticleSystem, Vector3, type Scene, type Texture } from "../engine/babylon";

type Kind = "dust" | "sand" | "splash" | "confetti" | "sparkle" | "smoke" | "grass" | "spray" | "firework" | "flash";

interface Preset {
    capacity: number;
    color1: string;
    color2: string;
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
    texture: "soft" | "square" | "star";
    blend: number;
    spin?: boolean;
}

const PRESETS: Record<Kind, Preset> = {
    dust: { capacity: 400, color1: "#ffe7c9cc", color2: "#e8c9a6aa", colorDead: "#f0d9bd00", minSize: 0.15, maxSize: 0.45, minLife: 0.35, maxLife: 0.8, minPower: 0.6, maxPower: 2, gravity: -0.5, dir1: [-1, 0.6, -1], dir2: [1, 1.4, 1], texture: "soft", blend: ParticleSystem.BLENDMODE_STANDARD },
    sand: { capacity: 600, color1: "#f5d7a1ff", color2: "#e2b877ff", colorDead: "#e2b87700", minSize: 0.06, maxSize: 0.16, minLife: 0.5, maxLife: 1.1, minPower: 2, maxPower: 5.5, gravity: -9, dir1: [-0.8, 1.4, -0.8], dir2: [0.8, 2.4, 0.8], texture: "soft", blend: ParticleSystem.BLENDMODE_STANDARD },
    grass: { capacity: 300, color1: "#7ed957ff", color2: "#4caf50ff", colorDead: "#4caf5000", minSize: 0.05, maxSize: 0.12, minLife: 0.4, maxLife: 0.9, minPower: 1.5, maxPower: 4, gravity: -9, dir1: [-0.8, 1.4, -0.8], dir2: [0.8, 2.4, 0.8], texture: "square", blend: ParticleSystem.BLENDMODE_STANDARD, spin: true },
    splash: { capacity: 900, color1: "#ffffffff", color2: "#bfefffee", colorDead: "#9fe0ff00", minSize: 0.08, maxSize: 0.26, minLife: 0.4, maxLife: 0.9, minPower: 1.5, maxPower: 4.5, gravity: -9.8, dir1: [-0.7, 1.6, -0.7], dir2: [0.7, 2.8, 0.7], texture: "soft", blend: ParticleSystem.BLENDMODE_STANDARD },
    spray: { capacity: 600, color1: "#ffffffdd", color2: "#d8f6ffcc", colorDead: "#d8f6ff00", minSize: 0.05, maxSize: 0.14, minLife: 0.25, maxLife: 0.5, minPower: 0.8, maxPower: 2.2, gravity: -8, dir1: [-0.6, 0.8, -0.6], dir2: [0.6, 1.6, 0.6], texture: "soft", blend: ParticleSystem.BLENDMODE_STANDARD },
    confetti: { capacity: 1500, color1: "#ff4d6dff", color2: "#ffd166ff", colorDead: "#3a86ff00", minSize: 0.08, maxSize: 0.18, minLife: 2.5, maxLife: 4.5, minPower: 4, maxPower: 10, gravity: -2.2, dir1: [-1, 2.5, -1], dir2: [1, 4, 1], texture: "square", blend: ParticleSystem.BLENDMODE_STANDARD, spin: true },
    sparkle: { capacity: 300, color1: "#fff6b0ff", color2: "#ffffffff", colorDead: "#ffd16600", minSize: 0.1, maxSize: 0.3, minLife: 0.3, maxLife: 0.7, minPower: 1, maxPower: 3.5, gravity: 0, dir1: [-1, -0.2, -1], dir2: [1, 1.5, 1], texture: "star", blend: ParticleSystem.BLENDMODE_ADD },
    firework: { capacity: 2400, color1: "#ffffffff", color2: "#ffffffff", colorDead: "#ffffff00", minSize: 0.5, maxSize: 1.1, minLife: 1.0, maxLife: 1.8, minPower: 9, maxPower: 15, gravity: -4, dir1: [-1, -1, -1], dir2: [1, 1, 1], texture: "star", blend: ParticleSystem.BLENDMODE_ADD },
    flash: { capacity: 400, color1: "#ffffffff", color2: "#fff6d0ff", colorDead: "#ffffff00", minSize: 0.35, maxSize: 0.6, minLife: 0.08, maxLife: 0.16, minPower: 0, maxPower: 0.01, gravity: 0, dir1: [0, 1, 0], dir2: [0, 1, 0], texture: "star", blend: ParticleSystem.BLENDMODE_ADD },
    smoke: { capacity: 120, color1: "#ffffffcc", color2: "#e6e6e6aa", colorDead: "#ffffff00", minSize: 0.3, maxSize: 0.7, minLife: 0.8, maxLife: 1.6, minPower: 0.3, maxPower: 1, gravity: 0.6, dir1: [-0.5, 0.5, -0.5], dir2: [0.5, 1.2, 0.5], texture: "soft", blend: ParticleSystem.BLENDMODE_STANDARD },
};

function makeTexture(scene: Scene, kind: Preset["texture"]): Texture {
    const t = new DynamicTexture(`fx-${kind}`, { width: 64, height: 64 }, scene, true);
    const c = t.getContext() as unknown as CanvasRenderingContext2D;
    c.clearRect(0, 0, 64, 64);
    if (kind === "soft") {
        const g = c.createRadialGradient(32, 32, 2, 32, 32, 30);
        g.addColorStop(0, "rgba(255,255,255,1)");
        g.addColorStop(0.55, "rgba(255,255,255,0.95)");
        g.addColorStop(1, "rgba(255,255,255,0)");
        c.fillStyle = g;
        c.fillRect(0, 0, 64, 64);
    } else if (kind === "square") {
        c.fillStyle = "#fff";
        c.fillRect(14, 22, 36, 20);
    } else {
        c.fillStyle = "#fff";
        c.beginPath();
        for (let i = 0; i < 8; i++) {
            const r = i % 2 ? 7 : 30;
            const a = (i * Math.PI) / 4 - Math.PI / 2;
            c.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r);
        }
        c.fill();
    }
    t.hasAlpha = true;
    t.update(true);
    return t;
}

const CONFETTI_COLORS = ["#ff4d6d", "#ffd166", "#06d6a0", "#3a86ff", "#f15bb5", "#ffffff", "#ff9f1c"];
const FIREWORK_COLORS = ["#ff4d6d", "#ffd166", "#06d6a0", "#4cc9f0", "#f15bb5", "#ff9f1c", "#9b5de5"];

/** Pooled particle bursts. */
export class FX {
    private readonly _systems = new Map<Kind, ParticleSystem[]>();
    private readonly _textures = new Map<string, Texture>();

    constructor(private readonly _scene: Scene) {}

    private _get(kind: Kind): ParticleSystem {
        const list = this._systems.get(kind) ?? [];
        this._systems.set(kind, list);
        const free = list.find((p) => !p.isAlive() || p.getActiveCount() === 0);
        if (free && list.length > 3) return free;
        if (list.length >= 6) return list[(Math.random() * list.length) | 0];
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

    public burst(kind: Kind, pos: Vector3, count: number, spread = 0.2, power = 1): void {
        const ps = this._get(kind);
        const pr = PRESETS[kind];
        (ps.emitter as Vector3).copyFrom(pos);
        ps.minEmitBox.set(-spread, 0, -spread);
        ps.maxEmitBox.set(spread, spread * 0.5, spread);
        ps.minEmitPower = pr.minPower * power;
        ps.maxEmitPower = pr.maxPower * power;
        if (kind === "firework") {
            const c = Color4.FromHexString(FIREWORK_COLORS[(Math.random() * FIREWORK_COLORS.length) | 0] + "ff");
            ps.color1 = c;
            ps.color2 = new Color4(Math.min(1, c.r + 0.3), Math.min(1, c.g + 0.3), Math.min(1, c.b + 0.3), 1);
            ps.colorDead = new Color4(c.r, c.g, c.b, 0);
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

    /** A volley of fireworks bursting above a point over the next couple of seconds. */
    public fireworks(center: Vector3, count = 6, spread = 60): void {
        for (let i = 0; i < count; i++) {
            setTimeout(
                () => {
                    const p = center.add(new Vector3((Math.random() - 0.5) * spread, Math.random() * 15, (Math.random() - 0.5) * spread));
                    this.burst("firework", p, 260, 0.3, 1);
                },
                i * 380 + Math.random() * 200
            );
        }
    }

    /** Slows/speeds every particle system with the game's time scale. */
    public setTimeScale(s: number): void {
        for (const list of this._systems.values()) for (const p of list) p.updateSpeed = (1 / 60) * s;
    }
}
