import { Color3, CreateCylinder, CreatePlane, DynamicTexture, Mesh, StandardMaterial, Texture, TransformNode, Vector3, type Scene } from "../engine/babylon";
import { toonMaterial } from "../engine/toon";
import { Crowd, type Seat } from "./crowd";
import { GeoBuilder, hex, mixColor } from "./geo";
import { EVENTS_LAYOUT, TRACK, TRACK_WIDTH, ovalAt, ovalSamples } from "./layout";

const COLORS = {
    track: hex("#e0603f"),
    trackDark: hex("#c9533a"),
    line: hex("#fbfbf5"),
    grassA: "#69c35a",
    grassB: "#5db650",
    apron: hex("#4fae6e"),
    concrete: hex("#d9d6cf"),
    sand: hex("#f2d39b"),
    seatPalette: ["#ff6b8b", "#ffd166", "#4cc9f0", "#9b5de5", "#06d6a0", "#ff9f1c", "#f15bb5", "#00bbf9"].map(hex),
    stairs: hex("#c8c3bc"),
    roof: hex("#f4f1ea"),
    wall: hex("#e8e2d8"),
    steel: hex("#9aa3b5"),
};

/** Radius offsets (from the inner curb) of the stand structure. */
const STAND = {
    front: TRACK_WIDTH + 5.2,
    lowerRows: 16,
    lowerDepth: 0.85,
    lowerRise: 0.48,
    concourse: 2.4,
    upperRows: 13,
    upperDepth: 0.85,
    upperRise: 0.62,
};

export interface StadiumScreen {
    mesh: Mesh;
    texture: DynamicTexture;
}

function canvasTexture(scene: Scene, name: string, w: number, h: number, draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void, alpha = false): DynamicTexture {
    const t = new DynamicTexture(name, { width: w, height: h }, scene, true);
    const ctx = t.getContext() as unknown as CanvasRenderingContext2D;
    draw(ctx, w, h);
    t.hasAlpha = alpha;
    t.update(true);
    return t;
}

export class Stadium {
    public readonly root: TransformNode;
    public readonly crowd: Crowd;
    public readonly screens: StadiumScreen[] = [];
    public readonly finishClock: StadiumScreen;
    /** Meshes that should cast shadows (props near the action). */
    public readonly shadowCasters: Mesh[] = [];
    /** Meshes that receive shadows (ground surfaces). */
    public readonly receivers: Mesh[] = [];
    private readonly _flags: Mesh[] = [];
    private _t = 0;
    /** A sample of seat positions for camera-flash effects. */
    public readonly flashSeats: Vector3[] = [];

    constructor(private readonly _scene: Scene) {
        this.root = new TransformNode("stadium", _scene);
        this._buildGround();
        this._buildTrack();
        this._buildInfield();
        this._buildFieldEvents();
        const seats = this._buildStands();
        for (let i = 0; i < seats.length; i += 37) this.flashSeats.push(new Vector3(seats[i].x, seats[i].y + 1.1, seats[i].z));
        this.crowd = new Crowd(_scene, seats);
        for (const m of this.crowd.meshes) m.parent = this.root;
        this._buildRoof();
        this._buildLights();
        this._buildScreens();
        this.finishClock = this._buildFinishClock();
        this._buildSurroundings();
        for (const r of this.receivers) r.receiveShadows = true;
    }

    private _add(m: Mesh, receive = false): Mesh {
        m.parent = this.root;
        if (receive) this.receivers.push(m);
        return m;
    }

    // ------------------------------------------------------------------ ground & track
    private _buildGround(): void {
        const g = new GeoBuilder();
        const n = 64;
        const c = g.vertex(0, -0.05, 0, hex("#79c464"));
        for (let i = 0; i <= n; i++) {
            const a = (i / n) * Math.PI * 2;
            g.vertex(Math.cos(a) * 1200, -0.05, Math.sin(a) * 1200, hex("#86c96c"));
        }
        for (let i = 0; i < n; i++) g.tri(c, c + 2 + i, c + 1 + i);
        g.orient(() => [0, 1, 0]);
        this._add(g.build("outerGround", this._scene, toonMaterial(this._scene, "ground", {})), false);
    }

    private _ribbon(g: GeoBuilder, offsets: number[], y: number | number[], color: (u: number, oi: number) => Color3, samples = ovalSamples()): void {
        const start = g.vertexCount;
        const cols = offsets.length;
        const list = [...samples, samples[0]];
        for (const u of list) {
            const p = ovalAt(u);
            offsets.forEach((o, oi) => {
                const yy = Array.isArray(y) ? y[oi] : y;
                g.vertex(p.x + p.nx * o, yy, p.z + p.nz * o, color(u, oi));
            });
        }
        for (let i = 0; i < list.length - 1; i++) {
            for (let k = 0; k < cols - 1; k++) {
                const a = start + i * cols + k;
                g.quad(a, a + cols, a + cols + 1, a + 1);
            }
        }
    }

    private _buildTrack(): void {
        const s = this._scene;
        const LS = TRACK.straight;
        const R = TRACK.radius;
        // surface
        const surf = new GeoBuilder();
        this._ribbon(surf, [0, TRACK_WIDTH + 0.7], 0.0, () => COLORS.track, ovalSamples(64, 12));
        // chute extension for the straight sprints
        const cx0 = TRACK.chuteStartX;
        const a = surf.vertex(cx0, 0, R - 0.0, COLORS.track);
        const b = surf.vertex(-LS / 2 + 0.5, 0, R, COLORS.track);
        const c = surf.vertex(-LS / 2 + 0.5, 0, R + TRACK_WIDTH + 0.7, COLORS.track);
        const d = surf.vertex(cx0, 0, R + TRACK_WIDTH + 0.7, COLORS.track);
        surf.quad(a, b, c, d);
        surf.orient(() => [0, 1, 0]);
        const trackMat = toonMaterial(s, "track", { rim: 0.05 });
        trackMat.diffuseTexture = canvasTexture(s, "trackTex", 64, 64, (ctx, w, h) => {
            ctx.fillStyle = "#fff";
            ctx.fillRect(0, 0, w, h);
            for (let i = 0; i < 900; i++) {
                const v = 225 + Math.random() * 30;
                ctx.fillStyle = `rgb(${v},${v},${v})`;
                ctx.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5);
            }
        });
        (trackMat.diffuseTexture as Texture).uScale = 1;
        // UVs: world xz for the grain
        for (let i = 0; i < surf.vertexCount; i++) {
            surf.uvs[i * 2] = surf.positions[i * 3] * 0.5;
            surf.uvs[i * 2 + 1] = surf.positions[i * 3 + 2] * 0.5;
        }
        this._add(surf.build("track", s, trackMat), true);

        // inner curb
        const curb = new GeoBuilder();
        this._ribbon(curb, [-0.32, -0.3, -0.02, 0], [0, 0.06, 0.06, 0], () => COLORS.line, ovalSamples(64, 12));
        curb.orient(() => [0, 1, 0]);
        this._add(curb.build("curb", s, toonMaterial(s, "white", { color: new Color3(1, 1, 1) })), true);

        // lane lines (oval + chute)
        const lines = new GeoBuilder();
        for (let k = 0; k <= TRACK.lanes; k++) {
            const o = k * TRACK.laneWidth;
            this._ribbon(lines, [o - 0.025, o + 0.025], 0.012, () => COLORS.line, ovalSamples(64, 12));
            const z = R + o;
            const v0 = lines.vertex(cx0, 0.012, z - 0.025, COLORS.line);
            const v1 = lines.vertex(-LS / 2, 0.012, z - 0.025, COLORS.line);
            const v2 = lines.vertex(-LS / 2, 0.012, z + 0.025, COLORS.line);
            const v3 = lines.vertex(cx0, 0.012, z + 0.025, COLORS.line);
            lines.quad(v0, v1, v2, v3);
        }
        // start & finish lines
        const across = (x: number, w: number, y = 0.014, col = COLORS.line) => {
            const v0 = lines.vertex(x - w / 2, y, R, col);
            const v1 = lines.vertex(x + w / 2, y, R, col);
            const v2 = lines.vertex(x + w / 2, y, R + TRACK_WIDTH, col);
            const v3 = lines.vertex(x - w / 2, y, R + TRACK_WIDTH, col);
            lines.quad(v0, v1, v2, v3);
        };
        across(TRACK.finishX, 0.08);
        across(EVENTS_LAYOUT.sprint.startX, 0.05);
        across(EVENTS_LAYOUT.hurdles.startX, 0.05);
        // hurdle positions marks
        const H = EVENTS_LAYOUT.hurdles;
        for (let i = 0; i < H.count; i++) {
            const x = H.startX + H.first + i * H.spacing;
            for (let l = 0; l < TRACK.lanes; l++) {
                const z = R + TRACK.laneWidth * l;
                for (const zz of [z + 0.1, z + TRACK.laneWidth - 0.2]) {
                    const v0 = lines.vertex(x - 0.05, 0.013, zz, hex("#ffe14a"));
                    const v1 = lines.vertex(x + 0.05, 0.013, zz, hex("#ffe14a"));
                    const v2 = lines.vertex(x + 0.05, 0.013, zz + 0.1, hex("#ffe14a"));
                    const v3 = lines.vertex(x - 0.05, 0.013, zz + 0.1, hex("#ffe14a"));
                    lines.quad(v0, v1, v2, v3);
                }
            }
        }
        lines.orient(() => [0, 1, 0]);
        const lineMat = toonMaterial(s, "lines", { color: new Color3(1, 1, 1), rim: 0 });
        lineMat.zOffset = -2;
        this._add(lines.build("laneLines", s, lineMat), true);

        // lane numbers painted before the start lines
        for (const startX of [EVENTS_LAYOUT.sprint.startX - 1.2, TRACK.finishX + 3]) {
            for (let l = 1; l <= TRACK.lanes; l++) {
                const tex = canvasTexture(
                    s,
                    `lane${l}`,
                    64,
                    64,
                    (ctx, w, h) => {
                        ctx.clearRect(0, 0, w, h);
                        ctx.fillStyle = "#ffffff";
                        ctx.font = "bold 56px Arial, sans-serif";
                        ctx.textAlign = "center";
                        ctx.textBaseline = "middle";
                        ctx.fillText(String(l), w / 2, h / 2 + 3);
                    },
                    true
                );
                const p = CreatePlane(`laneNum${l}`, { size: 0.9 }, s);
                const m = new StandardMaterial(`laneNumMat${l}`, s);
                m.diffuseTexture = tex;
                m.emissiveColor = new Color3(0.9, 0.9, 0.9);
                m.disableLighting = true;
                m.useAlphaFromDiffuseTexture = true;
                m.zOffset = -3;
                p.material = m;
                p.rotation.x = Math.PI / 2;
                p.rotation.y = Math.PI / 2;
                p.position.set(startX, 0.016, R + TRACK.laneWidth * (l - 0.5));
                p.isPickable = false;
                this._add(p);
            }
        }
    }

    private _buildInfield(): void {
        const s = this._scene;
        const g = new GeoBuilder();
        const samples = ovalSamples(48, 10);
        const center = g.vertex(0, -0.005, 0);
        for (const u of samples) {
            const p = ovalAt(u);
            g.vertex(p.x - p.nx * 0.32, -0.005, p.z - p.nz * 0.32);
        }
        const n = samples.length;
        for (let i = 0; i < n; i++) g.tri(center, center + 1 + i, center + 1 + ((i + 1) % n));
        g.orient(() => [0, 1, 0]);
        for (let i = 0; i < g.vertexCount; i++) {
            g.uvs[i * 2] = g.positions[i * 3] / 14;
            g.uvs[i * 2 + 1] = g.positions[i * 3 + 2] / 14;
        }
        const mat = toonMaterial(s, "grass", { rim: 0.04 });
        const tex = canvasTexture(s, "grassTex", 128, 128, (ctx, w, h) => {
            ctx.fillStyle = COLORS.grassA;
            ctx.fillRect(0, 0, w / 2, h);
            ctx.fillStyle = COLORS.grassB;
            ctx.fillRect(w / 2, 0, w / 2, h);
            for (let i = 0; i < 1400; i++) {
                const x = Math.random() * w;
                ctx.fillStyle = Math.random() < 0.5 ? "rgba(255,255,255,0.06)" : "rgba(0,40,0,0.06)";
                ctx.fillRect(x, Math.random() * h, 1, 2);
            }
        });
        mat.diffuseTexture = tex;
        this._add(g.build("infield", s, mat), true);

        // apron + advertising boards in front of the stands
        const apron = new GeoBuilder();
        this._ribbon(apron, [TRACK_WIDTH + 0.7, STAND.front + 0.3], -0.002, () => COLORS.apron);
        apron.orient(() => [0, 1, 0]);
        this._add(apron.build("apron", s, toonMaterial(s, "apron", {})), true);

        const boards = new GeoBuilder();
        const adColors = ["#ff4d6d", "#ffffff", "#3a86ff", "#ffd166", "#06d6a0", "#ffffff"].map(hex);
        const samples2 = ovalSamples(48, 10);
        const bo = STAND.front - 0.2;
        this._ribbon(boards, [bo, bo], [0, 1.1], (u) => adColors[Math.floor(u / 9) % adColors.length], samples2);
        boards.orient((x, _y, z) => [-x, 0, -z]);
        this._add(boards.build("adBoards", s, toonMaterial(s, "boards", { rim: 0.05 })));
    }

    // ------------------------------------------------------------------ field events
    private _buildFieldEvents(): void {
        const s = this._scene;
        const L = EVENTS_LAYOUT;
        const g = new GeoBuilder();
        const rect = (x0: number, x1: number, z0: number, z1: number, y: number, col: Color3) => {
            const a = g.vertex(x0, y, z0, col);
            const b = g.vertex(x1, y, z0, col);
            const c = g.vertex(x1, y, z1, col);
            const d = g.vertex(x0, y, z1, col);
            g.quad(a, b, c, d);
        };
        // long jump runway, board, pit border
        const lj = L.longJump;
        rect(lj.runwayStartX, lj.pitStartX, lj.z - 0.62, lj.z + 0.62, 0.008, COLORS.track);
        rect(lj.boardX - 0.2, lj.boardX, lj.z - 0.61, lj.z + 0.61, 0.02, COLORS.line);
        rect(lj.boardX, lj.boardX + 0.1, lj.z - 0.61, lj.z + 0.61, 0.02, hex("#6b7a8c"));
        // runway edge lines
        rect(lj.runwayStartX, lj.boardX - 0.2, lj.z - 0.62, lj.z - 0.57, 0.012, COLORS.line);
        rect(lj.runwayStartX, lj.boardX - 0.2, lj.z + 0.57, lj.z + 0.62, 0.012, COLORS.line);
        // javelin runway & foul arc
        const jv = L.javelin;
        rect(jv.runwayStartX, jv.lineX, jv.z - 2, jv.z + 2, 0.008, COLORS.track);
        rect(jv.runwayStartX, jv.lineX, jv.z - 2, jv.z - 1.95, 0.012, COLORS.line);
        rect(jv.runwayStartX, jv.lineX, jv.z + 1.95, jv.z + 2, 0.012, COLORS.line);
        const arcN = 16;
        const acx = jv.lineX - jv.arcRadius;
        const halfAng = Math.asin(2 / jv.arcRadius);
        for (let i = 0; i < arcN; i++) {
            const a0 = -halfAng + (2 * halfAng * i) / arcN;
            const a1 = -halfAng + (2 * halfAng * (i + 1)) / arcN;
            const p = (a: number, r: number) => [acx + Math.cos(a) * r, jv.z + Math.sin(a) * r] as const;
            const [x0, z0] = p(a0, jv.arcRadius - 0.035);
            const [x1, z1] = p(a1, jv.arcRadius - 0.035);
            const [x2, z2] = p(a1, jv.arcRadius + 0.035);
            const [x3, z3] = p(a0, jv.arcRadius + 0.035);
            const v = [g.vertex(x0, 0.014, z0, COLORS.line), g.vertex(x1, 0.014, z1, COLORS.line), g.vertex(x2, 0.014, z2, COLORS.line), g.vertex(x3, 0.014, z3, COLORS.line)];
            g.quad(v[0], v[1], v[2], v[3]);
        }
        // sector lines + distance arcs
        const sector = (ox: number, oz: number, halfAngle: number, from: number, to: number, step: number) => {
            for (const sgn of [1, -1]) {
                const a = sgn * halfAngle;
                const dx = Math.cos(a),
                    dz = Math.sin(a);
                const nx = -dz * 0.05,
                    nz = dx * 0.05;
                const v = [
                    g.vertex(ox + dx * from - nx, 0.01, oz + dz * from - nz, COLORS.line),
                    g.vertex(ox + dx * to - nx, 0.01, oz + dz * to - nz, COLORS.line),
                    g.vertex(ox + dx * to + nx, 0.01, oz + dz * to + nz, COLORS.line),
                    g.vertex(ox + dx * from + nx, 0.01, oz + dz * from + nz, COLORS.line),
                ];
                g.quad(v[0], v[1], v[2], v[3]);
            }
            for (let r = step; r <= to; r += step) {
                if (r < from + 5) continue;
                const n = 24;
                for (let i = 0; i < n; i++) {
                    const a0 = -halfAngle + (2 * halfAngle * i) / n;
                    const a1 = -halfAngle + (2 * halfAngle * (i + 1)) / n;
                    const w = 0.04;
                    const v = [
                        g.vertex(ox + Math.cos(a0) * (r - w), 0.01, oz + Math.sin(a0) * (r - w), COLORS.line),
                        g.vertex(ox + Math.cos(a1) * (r - w), 0.01, oz + Math.sin(a1) * (r - w), COLORS.line),
                        g.vertex(ox + Math.cos(a1) * (r + w), 0.01, oz + Math.sin(a1) * (r + w), COLORS.line),
                        g.vertex(ox + Math.cos(a0) * (r + w), 0.01, oz + Math.sin(a0) * (r + w), COLORS.line),
                    ];
                    g.quad(v[0], v[1], v[2], v[3]);
                }
            }
        };
        sector(acx, jv.z, (28.96 / 2) * (Math.PI / 180), jv.arcRadius, 108, 10);
        const hm = L.hammer;
        sector(hm.x, hm.z, (34.92 / 2) * (Math.PI / 180), hm.cageRadius + 1, 92, 10);
        g.orient(() => [0, 1, 0]);
        const mat = toonMaterial(s, "fieldMarks", { color: new Color3(1, 1, 1), rim: 0 });
        mat.zOffset = -2;
        this._add(g.build("fieldMarks", s, mat), true);

        // sand pit (raised border + sand surface)
        const pit = new GeoBuilder();
        const px0 = lj.pitStartX,
            px1 = lj.pitStartX + lj.pitLength,
            pz0 = lj.z - lj.pitWidth / 2,
            pz1 = lj.z + lj.pitWidth / 2;
        pit.box((px0 + px1) / 2, 0.03, pz0 - 0.1, px1 - px0 + 0.4, 0.06, 0.2, COLORS.concrete);
        pit.box((px0 + px1) / 2, 0.03, pz1 + 0.1, px1 - px0 + 0.4, 0.06, 0.2, COLORS.concrete);
        pit.box(px1 + 0.1, 0.03, lj.z, 0.2, 0.06, lj.pitWidth, COLORS.concrete);
        const nx = 20,
            nz = 6;
        const base = pit.vertexCount;
        for (let i = 0; i <= nx; i++) {
            for (let k = 0; k <= nz; k++) {
                const x = px0 + ((px1 - px0) * i) / nx;
                const z = pz0 + ((pz1 - pz0) * k) / nz;
                const n = Math.sin(i * 1.7 + k * 2.3) * 0.5 + Math.sin(i * 0.6 - k * 1.1) * 0.5;
                pit.vertex(x, 0.035 + n * 0.008, z, mixColor(COLORS.sand, hex("#e8c182"), 0.5 + n * 0.5));
            }
        }
        for (let i = 0; i < nx; i++) {
            for (let k = 0; k < nz; k++) {
                const a = base + i * (nz + 1) + k;
                pit.quad(a, a + 1, a + nz + 2, a + nz + 1);
            }
        }
        this._add(pit.build("sandPit", s, toonMaterial(s, "sand", { rim: 0.05 })), true);

        // hammer circle & cage
        const disc = CreateCylinder("hammerCircle", { diameter: hm.circleRadius * 2 + 0.1, height: 0.04, tessellation: 32 }, s);
        disc.position.set(hm.x, 0.02, hm.z);
        disc.material = toonMaterial(s, "concrete", { color: COLORS.concrete });
        this._add(disc, true);
        const ring = CreateCylinder("hammerRing", { diameter: hm.circleRadius * 2 + 0.16, height: 0.03, tessellation: 32 }, s);
        ring.position.set(hm.x, 0.015, hm.z);
        ring.material = toonMaterial(s, "white", { color: new Color3(1, 1, 1) });
        this._add(ring);
        const netTex = canvasTexture(
            s,
            "netTex",
            128,
            128,
            (ctx, w, h) => {
                ctx.clearRect(0, 0, w, h);
                ctx.strokeStyle = "rgba(40,48,60,0.9)";
                ctx.lineWidth = 3;
                for (let i = 0; i <= 8; i++) {
                    ctx.beginPath();
                    ctx.moveTo((i * w) / 8, 0);
                    ctx.lineTo((i * w) / 8, h);
                    ctx.stroke();
                    ctx.beginPath();
                    ctx.moveTo(0, (i * h) / 8);
                    ctx.lineTo(w, (i * h) / 8);
                    ctx.stroke();
                }
            },
            true
        );
        netTex.wrapU = 1;
        netTex.wrapV = 1;
        const netMat = new StandardMaterial("netMat", s);
        netMat.diffuseTexture = netTex;
        netMat.useAlphaFromDiffuseTexture = true;
        netMat.transparencyMode = 1; // alpha test
        netMat.alphaCutOff = 0.35;
        netMat.backFaceCulling = false;
        netMat.specularColor = new Color3(0, 0, 0);
        netMat.emissiveColor = new Color3(0.3, 0.3, 0.35);
        const cage = new GeoBuilder();
        const open = (34.92 / 2 + 8) * (Math.PI / 180);
        const segs = 18;
        const H = 6;
        for (let i = 0; i <= segs; i++) {
            const a = open + ((Math.PI * 2 - 2 * open) * i) / segs;
            const x = hm.x + Math.cos(a) * hm.cageRadius;
            const z = hm.z + Math.sin(a) * hm.cageRadius;
            cage.vertex(x, 0, z, [1, 1, 1], i * 1.3, 0);
            cage.vertex(x, H, z, [1, 1, 1], i * 1.3, 4);
        }
        for (let i = 0; i < segs; i++) cage.quad(i * 2, i * 2 + 2, i * 2 + 3, i * 2 + 1);
        const cageMesh = cage.build("cageNet", s, netMat);
        cageMesh.hasVertexAlpha = false;
        this._add(cageMesh);
        const poleMat = toonMaterial(s, "steel", { color: COLORS.steel });
        for (let i = 0; i <= segs; i += 3) {
            const a = open + ((Math.PI * 2 - 2 * open) * i) / segs;
            const pole = CreateCylinder("cagePole", { diameter: 0.12, height: H, tessellation: 8 }, s);
            pole.position.set(hm.x + Math.cos(a) * hm.cageRadius, H / 2, hm.z + Math.sin(a) * hm.cageRadius);
            pole.material = poleMat;
            this._add(pole);
            this.shadowCasters.push(pole);
        }

        // distance marker boards beside the sectors
        const marker = (x: number, z: number, text: string, yaw: number) => {
            const tex = canvasTexture(s, `mk${text}${x}`, 128, 64, (ctx, w, h) => {
                ctx.fillStyle = "#1d3557";
                ctx.fillRect(0, 0, w, h);
                ctx.fillStyle = "#ffffff";
                ctx.font = "bold 44px Arial, sans-serif";
                ctx.textAlign = "center";
                ctx.textBaseline = "middle";
                ctx.fillText(text, w / 2, h / 2 + 2);
            });
            const p = CreatePlane(`marker${text}`, { width: 1.6, height: 0.8, sideOrientation: Mesh.DOUBLESIDE }, s);
            const m = new StandardMaterial(`markerMat${text}${x}`, s);
            m.diffuseTexture = tex;
            m.emissiveColor = new Color3(0.6, 0.6, 0.6);
            m.specularColor = new Color3(0, 0, 0);
            p.material = m;
            p.position.set(x, 0.6, z);
            p.rotation.y = yaw;
            this._add(p);
        };
        for (const r of [50, 60, 70, 80, 90]) {
            const a = (28.96 / 2 + 3) * (Math.PI / 180);
            marker(acx + Math.cos(a) * r, jv.z + Math.sin(a) * r, `${r}m`, Math.PI / 2);
        }
        for (const r of [50, 60, 70, 80]) {
            const a = -(34.92 / 2 + 3) * (Math.PI / 180);
            marker(hm.x + Math.cos(a) * r, hm.z + Math.sin(a) * r, `${r}m`, Math.PI / 2);
        }
        for (const d of [6, 7, 8, 9]) {
            marker(lj.boardX + d, lj.z + lj.pitWidth / 2 + 0.9, `${d}m`, 0);
        }
    }

    // ------------------------------------------------------------------ stands & crowd
    private _buildStands(): Seat[] {
        const s = this._scene;
        const seats: Seat[] = [];
        const g = new GeoBuilder();
        // profile (offset, height) of the stepped bowl
        const prof: { o: number; y: number; seat: boolean; tier: number }[] = [];
        let o = STAND.front;
        let y = 1.1;
        prof.push({ o, y: 0, seat: false, tier: 0 });
        prof.push({ o, y, seat: false, tier: 0 });
        for (let r = 0; r < STAND.lowerRows; r++) {
            o += STAND.lowerDepth;
            prof.push({ o, y, seat: true, tier: 0 });
            y += STAND.lowerRise;
            prof.push({ o, y, seat: false, tier: 0 });
        }
        o += STAND.concourse;
        prof.push({ o, y, seat: false, tier: 2 });
        y += 2.2;
        prof.push({ o, y, seat: false, tier: 2 });
        for (let r = 0; r < STAND.upperRows; r++) {
            o += STAND.upperDepth;
            prof.push({ o, y, seat: true, tier: 1 });
            y += STAND.upperRise;
            prof.push({ o, y, seat: false, tier: 1 });
        }
        o += 1.0;
        prof.push({ o, y, seat: false, tier: 2 });
        const backO = o;
        const topY = y;

        const samples = ovalSamples(56, 14);
        // skip the corner where the sprint chute runs into the bowl (marathon gate)
        const inGate = (u: number) => {
            const p = ovalAt(u);
            const x = p.x + p.nx * STAND.front;
            const z = p.z + p.nz * STAND.front;
            return x < -40 && z > 22;
        };
        const sectionColor = (u: number) => COLORS.seatPalette[Math.floor(u / 22) % COLORS.seatPalette.length];
        const cols = prof.length;
        const list = [...samples, samples[0]];
        const start = g.vertexCount;
        for (const u of list) {
            const p = ovalAt(u);
            const sc = sectionColor(u);
            prof.forEach((pp, i) => {
                const isTread = i > 0 && prof[i - 1].y === pp.y;
                let col = pp.tier === 2 ? COLORS.stairs : isTread ? sc : mixColor(sc, hex("#3b3355"), 0.35);
                if (i <= 1) col = hex("#2b2d42");
                g.vertex(p.x + p.nx * pp.o, pp.y, p.z + p.nz * pp.o, col);
            });
        }
        for (let i = 0; i < list.length - 1; i++) {
            if (inGate(list[i]) || inGate(list[i + 1])) continue;
            for (let k = 0; k < cols - 1; k++) {
                const a = start + i * cols + k;
                g.quad(a, a + cols, a + cols + 1, a + 1);
            }
        }
        g.orient((x, _y, z) => {
            const len = Math.hypot(x, z) || 1;
            return [(-x / len) * 0.8, 1, (-z / len) * 0.8];
        });
        // outer back wall
        const wallStart = g.vertexCount;
        for (const u of list) {
            const p = ovalAt(u);
            g.vertex(p.x + p.nx * backO, 0, p.z + p.nz * backO, COLORS.wall);
            g.vertex(p.x + p.nx * backO, topY + 3, p.z + p.nz * backO, COLORS.wall);
        }
        for (let i = 0; i < list.length - 1; i++) {
            const a = wallStart + i * 2;
            g.quad(a, a + 2, a + 3, a + 1);
        }
        g.orient((x, _y, z) => [x, 0, z], (g.indices.length / 1) - (list.length - 1) * 6);
        const mesh = g.build("stands", s, toonMaterial(s, "stands", { rim: 0.05 }), { flat: true });
        this._add(mesh);

        // seats for the crowd
        const seatSamples: number[] = [];
        const perimeterAt = (off: number) => 2 * TRACK.straight + 2 * Math.PI * (TRACK.radius + off);
        let seed = 3;
        const rnd = () => {
            seed = (seed * 16807) % 2147483647;
            return seed / 2147483647;
        };
        void seatSamples;
        for (let i = 1; i < prof.length; i++) {
            const pp = prof[i];
            if (!pp.seat) continue;
            const off = pp.o - (pp.tier === 0 ? STAND.lowerDepth : STAND.upperDepth) * 0.45;
            const per = perimeterAt(off);
            const spacing = 0.72;
            const count = Math.floor(per / spacing);
            for (let k = 0; k < count; k++) {
                if (rnd() > (pp.tier === 0 ? 0.8 : 0.62)) continue;
                // walk along the inner curb parameter proportionally
                const uu = (k / count) * (2 * TRACK.straight + 2 * Math.PI * TRACK.radius);
                if (inGate(uu)) continue;
                const p = ovalAt(uu);
                const x = p.x + p.nx * off;
                const z = p.z + p.nz * off;
                // aisles
                const aisle = Math.floor(uu / 11) !== Math.floor((uu + 0.9) / 11);
                if (aisle) continue;
                seats.push({ x, y: pp.y - 0.02, z, yaw: Math.atan2(-p.nx, -p.nz) });
            }
        }
        return seats;
    }

    private _buildRoof(): void {
        const s = this._scene;
        const g = new GeoBuilder();
        const inner = STAND.front + 15;
        const outer = STAND.front + 44;
        const samples = ovalSamples(56, 14);
        this._ribbon(g, [inner, inner + 0.4, outer], [27.5, 27.9, 29], (_u, oi) => (oi === 0 ? hex("#ffffff") : COLORS.roof), samples);
        g.orient(() => [0, -1, 0]);
        const roofUnder = g.build("roofUnder", s, toonMaterial(s, "roof", { rim: 0.05 }));
        this._add(roofUnder);
        const top = new GeoBuilder();
        this._ribbon(top, [inner, outer], [27.6, 29.1], () => hex("#e9eef5"), samples);
        top.orient(() => [0, 1, 0]);
        this._add(top.build("roofTop", s, toonMaterial(s, "roofTop", {})));
        // fascia band with colourful stripes
        const fascia = new GeoBuilder();
        this._ribbon(fascia, [inner, inner], [26.2, 27.6], (u) => COLORS.seatPalette[Math.floor(u / 30) % COLORS.seatPalette.length], samples);
        fascia.orient((x, _y, z) => [-x, 0, -z]);
        this._add(fascia.build("fascia", s, toonMaterial(s, "fascia", {})));

        // flags on the roof edge
        const flagColors = ["#e63946", "#ffd23f", "#3a86ff", "#06d6a0", "#ff70a6", "#ffffff", "#fb5607", "#8338ec"].map(hex);
        const pole = toonMaterial(s, "steel", { color: COLORS.steel });
        const per = 2 * TRACK.straight + 2 * Math.PI * TRACK.radius;
        for (let i = 0; i < 28; i++) {
            const u = (i / 28) * per;
            const p = ovalAt(u);
            const x = p.x + p.nx * (inner + 1);
            const z = p.z + p.nz * (inner + 1);
            const mast = CreateCylinder("flagMast", { diameter: 0.18, height: 6, tessellation: 6 }, s);
            mast.position.set(x, 30.5, z);
            mast.material = pole;
            this._add(mast);
            const flag = CreatePlane("flag", { width: 3.2, height: 2, sideOrientation: Mesh.DOUBLESIDE }, s);
            flag.position.set(x, 32.4, z);
            flag.rotation.y = Math.atan2(p.nx, p.nz) + Math.PI / 2;
            flag.setPivotPoint(new Vector3(-1.6, 0, 0));
            flag.material = toonMaterial(s, `flag${i % 8}`, { color: flagColors[i % 8], backFaceCulling: false, rim: 0.05 });
            this._add(flag);
            this._flags.push(flag);
        }
    }

    private _buildLights(): void {
        const s = this._scene;
        const steel = toonMaterial(s, "steel", { color: COLORS.steel });
        const glow = toonMaterial(s, "lamp", { color: new Color3(1, 1, 0.92), unlit: true });
        const LS = TRACK.straight / 2;
        for (const [x, z] of [
            [LS + 30, 62],
            [-LS - 30, 62],
            [LS + 30, -62],
            [-LS - 30, -62],
        ]) {
            const mast = CreateCylinder("lightMast", { diameterTop: 0.9, diameterBottom: 1.6, height: 52, tessellation: 8 }, s);
            mast.position.set(x, 26, z);
            mast.material = steel;
            this._add(mast);
            const head = new GeoBuilder();
            for (let r = 0; r < 3; r++) {
                for (let c = 0; c < 5; c++) {
                    head.box((c - 2) * 1.7, r * 1.5, 0, 1.4, 1.2, 0.3, [1, 1, 1]);
                }
            }
            const hm = head.build("lamps", s, glow);
            hm.position.set(x, 52, z);
            hm.lookAt(new Vector3(0, 0, 0));
            hm.rotation.x += 0.5;
            this._add(hm);
            const frame = CreateCylinder("frame", { diameter: 9, height: 5, tessellation: 4 }, s);
            frame.scaling.set(1, 1, 0.08);
            frame.position.set(x, 53.5, z);
            frame.material = steel;
            frame.lookAt(new Vector3(0, 53.5, 0));
            this._add(frame);
        }
    }

    private _buildScreens(): void {
        const s = this._scene;
        const LS = TRACK.straight / 2;
        const back = TRACK.radius + STAND.front + 36;
        for (const side of [1, -1]) {
            const tex = new DynamicTexture(`screenTex${side}`, { width: 1024, height: 512 }, s, true);
            // planes are mirrored in a right-handed scene: flip U so text reads correctly
            tex.wrapU = 1;
            tex.uScale = -1;
            const mat = new StandardMaterial(`screenMat${side}`, s);
            mat.diffuseTexture = tex;
            mat.emissiveTexture = tex;
            mat.disableLighting = true;
            mat.emissiveColor = new Color3(1, 1, 1);
            const scr = CreatePlane(`screen${side}`, { width: 26, height: 13 }, s);
            scr.material = mat;
            scr.position.set(side * (LS + back), 30, 0);
            // plane fronts face local -Z: turn them toward the field
            scr.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
            this._add(scr);
            const frame = new GeoBuilder();
            frame.box(0, 0, 0.4, 27.5, 14.5, 0.6, hex("#2b2d42"));
            frame.box(0, -10, 0.6, 2, 8, 1, COLORS.steel);
            const fm = frame.build("screenFrame", s, toonMaterial(s, "screenFrame", {}));
            fm.parent = scr;
            const screen: StadiumScreen = { mesh: scr, texture: tex };
            this.screens.push(screen);
            this.drawScreen(screen, "PODIUM PARTY", "Summer Games");
        }
    }

    private _buildFinishClock(): StadiumScreen {
        const s = this._scene;
        const tex = new DynamicTexture("clockTex", { width: 512, height: 160 }, s, true);
        tex.wrapU = 1;
        tex.uScale = -1;
        const mat = new StandardMaterial("clockMat", s);
        mat.diffuseTexture = tex;
        mat.emissiveTexture = tex;
        mat.disableLighting = true;
        const p = CreatePlane("finishClock", { width: 3.6, height: 1.12, sideOrientation: Mesh.DOUBLESIDE }, s);
        p.material = mat;
        p.position.set(TRACK.finishX + 4, 2.6, TRACK.radius + TRACK_WIDTH + 2.6);
        p.rotation.y = Math.PI;
        this._add(p);
        const stand = new GeoBuilder();
        stand.box(0, -1.3, 0.1, 0.2, 2.6, 0.2, COLORS.steel);
        stand.box(0, 0, 0.15, 3.9, 1.35, 0.2, hex("#22223b"));
        const sm = stand.build("clockStand", s, toonMaterial(s, "clockStand", {}));
        sm.parent = p;
        const clock = { mesh: p, texture: tex };
        this.drawClock(clock, "0.00");
        return clock;
    }

    public drawClock(clock: StadiumScreen, text: string): void {
        const ctx = clock.texture.getContext() as unknown as CanvasRenderingContext2D;
        ctx.fillStyle = "#14142b";
        ctx.fillRect(0, 0, 512, 160);
        ctx.fillStyle = "#ffcf3f";
        ctx.font = "bold 112px 'Courier New', monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(text, 256, 86);
        clock.texture.update(true);
    }

    /** Draws a title / subtitle card on a big screen. */
    public drawScreen(screen: StadiumScreen, title: string, subtitle = "", accent = "#ff4d6d"): void {
        const ctx = screen.texture.getContext() as unknown as CanvasRenderingContext2D;
        const w = 1024,
            h = 512;
        const grd = ctx.createLinearGradient(0, 0, 0, h);
        grd.addColorStop(0, "#1b1f4b");
        grd.addColorStop(1, "#3b1e5f");
        ctx.fillStyle = grd;
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = accent;
        ctx.fillRect(0, h - 70, w, 70);
        ctx.fillStyle = "#ffffff";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = "bold 104px 'Fredoka', 'Arial Rounded MT Bold', Arial, sans-serif";
        ctx.fillText(title, w / 2, h / 2 - 50, w - 60);
        ctx.font = "bold 56px 'Fredoka', Arial, sans-serif";
        ctx.fillStyle = "#ffd166";
        ctx.fillText(subtitle, w / 2, h / 2 + 60, w - 60);
        screen.texture.update(true);
    }

    /** Draws a ranked list (results) on the big screens. */
    public drawScreensList(title: string, rows: { name: string; value: string; color?: string }[]): void {
        for (const sc of this.screens) {
            const ctx = sc.texture.getContext() as unknown as CanvasRenderingContext2D;
            ctx.fillStyle = "#16163a";
            ctx.fillRect(0, 0, 1024, 512);
            ctx.fillStyle = "#ff4d6d";
            ctx.fillRect(0, 0, 1024, 90);
            ctx.fillStyle = "#fff";
            ctx.font = "bold 60px 'Fredoka', Arial, sans-serif";
            ctx.textAlign = "left";
            ctx.textBaseline = "middle";
            ctx.fillText(title, 30, 47, 960);
            ctx.font = "bold 40px 'Fredoka', Arial, sans-serif";
            rows.slice(0, 8).forEach((r, i) => {
                const y = 125 + i * 49;
                ctx.fillStyle = i % 2 ? "#20204a" : "#26265a";
                ctx.fillRect(0, y - 24, 1024, 48);
                ctx.fillStyle = r.color ?? "#ffffff";
                ctx.textAlign = "left";
                ctx.fillText(`${i + 1}. ${r.name}`, 30, y, 700);
                ctx.textAlign = "right";
                ctx.fillStyle = "#ffd166";
                ctx.fillText(r.value, 994, y);
            });
            sc.texture.update(true);
        }
    }

    // ------------------------------------------------------------------ surroundings
    private _buildSurroundings(): void {
        const s = this._scene;
        let seed = 11;
        const rnd = () => {
            seed = (seed * 16807) % 2147483647;
            return seed / 2147483647;
        };
        // rolling hills
        const hills = new GeoBuilder();
        for (let i = 0; i < 26; i++) {
            const a = (i / 26) * Math.PI * 2 + rnd() * 0.2;
            const d = 520 + rnd() * 220;
            const r = 110 + rnd() * 120;
            const h = 40 + rnd() * 70;
            const cx = Math.cos(a) * d,
                cz = Math.sin(a) * d;
            const seg = 14;
            const top = hills.vertex(cx, h, cz, hex(rnd() < 0.5 ? "#79c062" : "#6cb45c"));
            const ring: number[] = [];
            for (let k = 0; k < seg; k++) {
                const b = (k / seg) * Math.PI * 2;
                ring.push(hills.vertex(cx + Math.cos(b) * r, h * 0.55, cz + Math.sin(b) * r * 0.7, hex("#6fb85e")));
            }
            const ring2: number[] = [];
            for (let k = 0; k < seg; k++) {
                const b = (k / seg) * Math.PI * 2;
                ring2.push(hills.vertex(cx + Math.cos(b) * r * 1.5, -1, cz + Math.sin(b) * r * 1.05, hex("#7cc463")));
            }
            for (let k = 0; k < seg; k++) {
                const n = (k + 1) % seg;
                hills.tri(top, ring[k], ring[n]);
                hills.quad(ring[k], ring2[k], ring2[n], ring[n]);
            }
        }
        hills.orient(() => [0, 1, 0]);
        this._add(hills.build("hills", s, toonMaterial(s, "hills", { rim: 0.08 })));

        // toy-town buildings around the park
        const city = new GeoBuilder();
        const bcols = ["#ffadad", "#ffd6a5", "#fdffb6", "#caffbf", "#9bf6ff", "#a0c4ff", "#bdb2ff", "#ffc6ff", "#fffffc"].map(hex);
        for (let i = 0; i < 90; i++) {
            const a = rnd() * Math.PI * 2;
            const d = 190 + rnd() * 230;
            const w = 12 + rnd() * 18;
            const h = 14 + rnd() * (d > 300 ? 70 : 35);
            const x = Math.cos(a) * d,
                z = Math.sin(a) * d;
            const c = bcols[Math.floor(rnd() * bcols.length)];
            city.box(x, h / 2, z, w, h, w * (0.7 + rnd() * 0.6), c);
            city.box(x, h + 1.2, z, w * 0.8, 2.4, w * 0.6, mixColor(c, hex("#ffffff"), 0.4));
        }
        const cityMesh = city.build("city", s, toonMaterial(s, "city", { rim: 0.1 }), { flat: true });
        this._add(cityMesh);

        // trees ring outside the stadium
        const trees = new GeoBuilder();
        const leafCols = ["#3fa34d", "#5bbf5a", "#2e8b57", "#7ac74f"].map(hex);
        for (let i = 0; i < 140; i++) {
            const a = rnd() * Math.PI * 2;
            const d = 120 + rnd() * 70;
            const x = Math.cos(a) * d * 1.25,
                z = Math.sin(a) * d;
            const h = 6 + rnd() * 6;
            trees.box(x, h * 0.25, z, 0.8, h * 0.5, 0.8, hex("#8b5a2b"));
            const r = 2.5 + rnd() * 2.5;
            const c = leafCols[Math.floor(rnd() * leafCols.length)];
            // chunky low-poly crown (octahedron-ish)
            const top = trees.vertex(x, h + r * 1.2, z, c);
            const bot = trees.vertex(x, h * 0.45, z, mixColor(c, hex("#1b4d2e"), 0.3));
            const ring: number[] = [];
            for (let k = 0; k < 6; k++) {
                const b = (k / 6) * Math.PI * 2;
                ring.push(trees.vertex(x + Math.cos(b) * r, h * 0.85, z + Math.sin(b) * r, c));
            }
            for (let k = 0; k < 6; k++) {
                const n = (k + 1) % 6;
                trees.tri(top, ring[n], ring[k]);
                trees.tri(bot, ring[k], ring[n]);
            }
        }
        this._add(trees.build("trees", s, toonMaterial(s, "trees", { rim: 0.1 }), { flat: true }));
    }

    public update(dt: number): void {
        this._t += dt;
        this.crowd.update(dt);
        for (let i = 0; i < this._flags.length; i++) {
            const f = this._flags[i];
            f.rotation.x = Math.sin(this._t * 2.1 + i) * 0.08;
            f.scaling.y = 1 + Math.sin(this._t * 3.3 + i * 1.7) * 0.04;
        }
    }
}
