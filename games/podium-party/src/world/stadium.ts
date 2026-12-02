import { Color3, CreateCylinder, CreatePlane, DynamicTexture, Mesh, StandardMaterial, Texture, TransformNode, Vector3, Vector4, type Scene } from "../engine/babylon";
import { PALETTE } from "../engine/look";
import { toonMaterial } from "../engine/toon";
import { Crowd, type Seat } from "./crowd";
import { GeoBuilder, hex, mixColor } from "./geo";
import { EVENTS_LAYOUT, PERIMETER, TRACK, TRACK_WIDTH, ovalAt, ovalSamples } from "./layout";
import { FONT_BODY, FONT_DISPLAY, dotMatrix, paperFill, stripe } from "./paint";

/** World palette - derived from the print palette in engine/look.ts. */
const COLORS = {
    track: hex("#d2553b"),
    trackDark: hex("#b9472f"),
    line: hex(PALETTE.paper),
    grassA: "#5f9a50",
    grassB: "#6ea85b",
    apron: hex("#3e7a5c"),
    concrete: hex("#d9cfbd"),
    sand: hex("#ecd197"),
    /** stand bands from the front row up: the podium stripe wrapped round the bowl */
    bands: PALETTE.stripe.map(hex),
    stairs: hex("#e3d8c3"),
    roof: hex(PALETTE.paper),
    wall: hex("#e2d5bc"),
    steel: hex("#5d5874"),
    ink: hex(PALETTE.ink),
};

/** Which stripe band a seat row belongs to (lower tier rows 0-15, upper tier 16-28). */
function bandOfRow(row: number): number {
    if (row < 6) return 0;
    if (row < 11) return 1;
    if (row < 16) return 2;
    if (row < 22) return 3;
    return 4;
}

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
        const c = g.vertex(0, -0.05, 0, hex("#7fa65c"));
        for (let i = 0; i <= n; i++) {
            const a = (i / n) * Math.PI * 2;
            g.vertex(Math.cos(a) * 1200, -0.05, Math.sin(a) * 1200, hex("#a7b77c"));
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
                        ctx.fillStyle = PALETTE.paper;
                        ctx.font = `italic 800 60px ${FONT_DISPLAY}`;
                        ctx.textAlign = "center";
                        ctx.textBaseline = "middle";
                        ctx.fillText(String(l), w / 2, h / 2 + 3);
                    },
                    true
                );
                const p = CreatePlane(`laneNum${l}`, { size: 0.9 }, s);
                const m = new StandardMaterial(`laneNumMat${l}`, s);
                m.diffuseTexture = tex;
                m.emissiveColor = new Color3(0.95, 0.95, 0.95);
                m.disableLighting = true;
                m.useAlphaFromDiffuseTexture = true;
                m.zOffset = -3;
                p.metadata = { noInk: true };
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
        const tex = canvasTexture(s, "grassTex", 256, 256, (ctx, w, h) => {
            // mown stripes, printed flat, with a little stipple
            ctx.fillStyle = COLORS.grassA;
            ctx.fillRect(0, 0, w / 2, h);
            ctx.fillStyle = COLORS.grassB;
            ctx.fillRect(w / 2, 0, w / 2, h);
            for (let i = 0; i < 2600; i++) {
                const x = Math.random() * w;
                ctx.fillStyle = Math.random() < 0.5 ? "rgba(246,238,220,0.07)" : "rgba(31,26,46,0.06)";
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

        // pitch-side boards: a run of fictional 1970s sponsors, printed flat
        const boards = new GeoBuilder();
        const bo = STAND.front - 0.2;
        const samples2 = ovalSamples(64, 24);
        const list = [...samples2, PERIMETER];
        const PANEL = 9.5;
        for (const u of list) {
            const p = ovalAt(u);
            const x = p.x + p.nx * bo;
            const z = p.z + p.nz * bo;
            // arc length along the boards (bigger radius on the bends)
            const su = u / PANEL;
            boards.vertex(x, 0, z, [1, 1, 1], -su, 0);
            boards.vertex(x, 1.1, z, [1, 1, 1], -su, 1);
        }
        for (let i = 0; i < list.length - 1; i++) boards.quad(i * 2, i * 2 + 2, i * 2 + 3, i * 2 + 1);
        boards.orient((x, _y, z) => [-x, 0, -z]);
        const boardMat = toonMaterial(s, "boards", { rim: 0, halftone: 0.3 });
        const adTex = canvasTexture(s, "adTex", 2048, 128, (ctx, w, h) => this._paintAds(ctx, w, h));
        adTex.wrapU = Texture.WRAP_ADDRESSMODE;
        adTex.uScale = 1 / 8;
        boardMat.diffuseTexture = adTex;
        this._add(boards.build("adBoards", s, boardMat));
    }

    /** Eight board panels (256px each) for invented period sponsors. */
    private _paintAds(ctx: CanvasRenderingContext2D, _w: number, h: number): void {
        const P = PALETTE;
        const panel = (i: number, bg: string, draw: (x: number) => void) => {
            const x = i * 256;
            paperFill(ctx, x, 0, 256, h, bg, 0.6);
            draw(x);
        };
        const text = (str: string, x: number, y: number, size: number, color: string, font = FONT_DISPLAY, weight = "italic 900", align: CanvasTextAlign = "center") => {
            ctx.fillStyle = color;
            ctx.font = `${weight} ${size}px ${font}`;
            ctx.textAlign = align;
            ctx.textBaseline = "middle";
            ctx.fillText(str, x, y);
        };
        panel(0, P.ink, (x) => {
            stripe(ctx, x + 14, 26, 60, 76, 18);
            text("PODIUM PARTY", x + 160, 56, 46, P.paper);
            text("SUMMER GAMES", x + 160, 92, 22, P.butter, FONT_BODY, "600");
        });
        panel(1, P.vermilion, (x) => {
            text("KOMET", x + 128, 54, 72, P.paper);
            text("RUNNING SHOES", x + 128, 100, 20, P.ink, FONT_BODY, "600");
        });
        panel(2, P.paper, (x) => {
            ctx.fillStyle = P.teal;
            ctx.beginPath();
            ctx.arc(x + 56, 64, 38, 0, Math.PI * 2);
            ctx.fill();
            text("S", x + 56, 66, 54, P.paper);
            text("Sunday", x + 160, 56, 50, P.teal, FONT_DISPLAY, "italic 700");
            text("COLA", x + 160, 96, 22, P.ink, FONT_BODY, "600");
        });
        panel(3, P.butter, (x) => {
            text("PRESTO", x + 128, 52, 64, P.ink);
            text("COLOUR FILM · 36 EXP", x + 128, 98, 18, P.ink, FONT_BODY, "600");
        });
        panel(4, P.cobalt, (x) => {
            text("ALTO", x + 92, 64, 70, P.paper);
            text("OFFICIAL", x + 196, 50, 18, P.butter, FONT_BODY, "600");
            text("TIMING", x + 196, 76, 18, P.butter, FONT_BODY, "600");
        });
        panel(5, P.paper, (x) => {
            ctx.fillStyle = P.tangerine;
            ctx.fillRect(x, 0, 256, 18);
            ctx.fillRect(x, h - 18, 256, 18);
            text("BRISA", x + 128, 62, 70, P.tangerine);
        });
        panel(6, P.teal, (x) => {
            text("ORBIT", x + 110, 58, 66, P.paper);
            text("FM 101", x + 110, 100, 20, P.ink, FONT_BODY, "600");
            ctx.strokeStyle = P.paper;
            ctx.lineWidth = 5;
            for (let k = 0; k < 3; k++) {
                ctx.beginPath();
                ctx.arc(x + 214, 64, 12 + k * 11, -0.7, 0.7);
                ctx.stroke();
            }
        });
        panel(7, P.ink, (x) => {
            text("MAPLE & SONS", x + 128, 54, 44, P.butter);
            text("BISCUITS SINCE 1921", x + 128, 94, 18, P.paper, FONT_BODY, "600");
        });
        // ink rule top & bottom
        ctx.fillStyle = P.ink;
        ctx.fillRect(0, 0, 2048, 5);
        ctx.fillRect(0, h - 5, 2048, 5);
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
                ctx.strokeStyle = "rgba(93,88,116,0.95)";
                ctx.lineWidth = 2;
                for (let i = 0; i <= 4; i++) {
                    ctx.beginPath();
                    ctx.moveTo((i * w) / 4, 0);
                    ctx.lineTo((i * w) / 4, h);
                    ctx.stroke();
                    ctx.beginPath();
                    ctx.moveTo(0, (i * h) / 4);
                    ctx.lineTo(w, (i * h) / 4);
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
        netMat.emissiveColor = new Color3(0.45, 0.42, 0.5);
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
        cageMesh.metadata = { noInk: true };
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
        const marker = (x: number, z: number, text: string, yaw: number, bw = 1.6, bh = 0.8) => {
            const tex = canvasTexture(s, `mk${text}${x}`, 128, 64, (ctx, w, h) => {
                ctx.fillStyle = PALETTE.ink;
                ctx.fillRect(0, 0, w, h);
                ctx.fillStyle = PALETTE.butter;
                ctx.fillRect(0, h - 8, w, 8);
                ctx.fillStyle = PALETTE.paper;
                ctx.font = `italic 800 46px ${FONT_DISPLAY}`;
                ctx.textAlign = "center";
                ctx.textBaseline = "middle";
                ctx.fillText(text, w / 2, h / 2 - 2);
            });
            // double-sided, with the back face's uvs flipped so the number reads from either side
            const p = CreatePlane(`marker${text}`, { width: bw, height: bh, sideOrientation: Mesh.DOUBLESIDE, frontUVs: new Vector4(1, 0, 0, 1), backUVs: new Vector4(0, 0, 1, 1) }, s);
            const m = new StandardMaterial(`markerMat${text}${x}`, s);
            m.diffuseTexture = tex;
            m.emissiveColor = new Color3(0.75, 0.75, 0.75);
            m.specularColor = new Color3(0, 0, 0);
            p.material = m;
            p.position.set(x, bh * 0.75, z);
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
            // far side of the pit, so they never hide the sand (or the target lines) from the cameras
            marker(lj.boardX + d, lj.z - lj.pitWidth / 2 - 0.9, `${d}m`, 0, 0.84, 0.42);
        }
    }

    // ------------------------------------------------------------------ stands & crowd
    private _buildStands(): Seat[] {
        const s = this._scene;
        const seats: Seat[] = [];
        const g = new GeoBuilder();
        // profile (offset, height) of the stepped bowl
        const prof: { o: number; y: number; seat: boolean; tier: number; row: number }[] = [];
        let o = STAND.front;
        let y = 1.1;
        prof.push({ o, y: 0, seat: false, tier: 0, row: -1 });
        prof.push({ o, y, seat: false, tier: 0, row: -1 });
        for (let r = 0; r < STAND.lowerRows; r++) {
            o += STAND.lowerDepth;
            prof.push({ o, y, seat: true, tier: 0, row: r });
            y += STAND.lowerRise;
            prof.push({ o, y, seat: false, tier: 0, row: r });
        }
        o += STAND.concourse;
        prof.push({ o, y, seat: false, tier: 2, row: -1 });
        y += 2.2;
        prof.push({ o, y, seat: false, tier: 2, row: -1 });
        for (let r = 0; r < STAND.upperRows; r++) {
            o += STAND.upperDepth;
            prof.push({ o, y, seat: true, tier: 1, row: STAND.lowerRows + r });
            y += STAND.upperRise;
            prof.push({ o, y, seat: false, tier: 1, row: STAND.lowerRows + r });
        }
        o += 1.0;
        prof.push({ o, y, seat: false, tier: 2, row: -1 });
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
        const list = [...samples, samples[0]];
        // Every step face gets its own vertices so colours stay crisp (no tread/riser gradients).
        // Seat rows are painted in the five stripe bands: the podium stripe wraps the whole bowl.
        const faceColor = (k: number): Color3 => {
            const a = prof[k];
            const b = prof[k + 1];
            if (k === 0) return COLORS.ink;
            const tread = a.y === b.y;
            const row = b.row >= 0 ? b.row : a.row;
            if (row < 0 || a.tier === 2 || b.tier === 2) return tread ? COLORS.stairs : mixColor(COLORS.stairs, COLORS.ink, 0.12);
            const band = COLORS.bands[bandOfRow(row)];
            return tread ? band : mixColor(band, COLORS.ink, 0.28);
        };
        for (let i = 0; i < list.length - 1; i++) {
            if (inGate(list[i]) || inGate(list[i + 1])) continue;
            const p0 = ovalAt(list[i]);
            const p1 = ovalAt(list[i + 1]);
            for (let k = 0; k < prof.length - 1; k++) {
                const c = faceColor(k);
                const a = prof[k];
                const b = prof[k + 1];
                const v0 = g.vertex(p0.x + p0.nx * a.o, a.y, p0.z + p0.nz * a.o, c);
                const v1 = g.vertex(p1.x + p1.nx * a.o, a.y, p1.z + p1.nz * a.o, c);
                const v2 = g.vertex(p1.x + p1.nx * b.o, b.y, p1.z + p1.nz * b.o, c);
                const v3 = g.vertex(p0.x + p0.nx * b.o, b.y, p0.z + p0.nz * b.o, c);
                g.quad(v0, v1, v2, v3);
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
                seats.push({ x, y: pp.y - 0.02, z, yaw: Math.atan2(-p.nx, -p.nz), band: bandOfRow(pp.row) });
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
        this._ribbon(g, [inner, inner + 0.4, outer], [27.5, 27.9, 29], (_u, oi) => (oi === 0 ? COLORS.roof : mixColor(COLORS.roof, hex(PALETTE.paperDeep), 0.6)), samples);
        g.orient(() => [0, -1, 0]);
        const roofUnder = g.build("roofUnder", s, toonMaterial(s, "roof", { rim: 0.05 }));
        this._add(roofUnder);
        const top = new GeoBuilder();
        this._ribbon(top, [inner, outer], [27.6, 29.1], () => hex(PALETTE.paperDeep), samples);
        top.orient(() => [0, 1, 0]);
        this._add(top.build("roofTop", s, toonMaterial(s, "roofTop", {})));
        // fascia band with colourful stripes
        // fascia: the podium stripe runs all the way round the roof edge
        const fascia = new GeoBuilder();
        const bands = COLORS.bands;
        const y0 = 25.6;
        const bh = 0.4;
        for (let b = 0; b < bands.length; b++) {
            const yTop = 27.6 - b * bh;
            this._ribbon(fascia, [inner, inner], [yTop, yTop - bh], () => bands[b], samples);
        }
        this._ribbon(fascia, [inner, inner], [y0 + 0.0, y0 - 0.5], () => COLORS.ink, samples);
        fascia.orient((x, _y, z) => [-x, 0, -z]);
        this._add(fascia.build("fascia", s, toonMaterial(s, "fascia", { halftone: 0 })));

        // flags on the roof edge
        const flagColors = [...PALETTE.stripe, PALETTE.paper, PALETTE.plum, PALETTE.olive].map(hex);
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
            frame.box(0, 0, 0.4, 27.5, 14.5, 0.6, COLORS.ink);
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
        stand.box(0, 0, 0.15, 3.9, 1.35, 0.2, COLORS.ink);
        const sm = stand.build("clockStand", s, toonMaterial(s, "clockStand", {}));
        sm.parent = p;
        const clock = { mesh: p, texture: tex };
        this.drawClock(clock, "0.00");
        return clock;
    }

    public drawClock(clock: StadiumScreen, text: string): void {
        const ctx = clock.texture.getContext() as unknown as CanvasRenderingContext2D;
        // amber lamp matrix on a black board, like a period finish-line clock
        dotMatrix(ctx, 0, 0, 512, 160, text, { pitch: 8, on: "#ffb534", off: "#2a2230", bg: "#141019", font: `700 17px ${FONT_DISPLAY}` });
        clock.texture.update(true);
    }

    /** Draws a title / subtitle card on a big screen. */
    public drawScreen(screen: StadiumScreen, title: string, subtitle = "", accent: string = PALETTE.vermilion): void {
        const ctx = screen.texture.getContext() as unknown as CanvasRenderingContext2D;
        const w = 1024,
            h = 512;
        ctx.fillStyle = PALETTE.ink;
        ctx.fillRect(0, 0, w, h);
        // slanted accent block + stripe
        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(300, 0);
        ctx.lineTo(220, h);
        ctx.lineTo(0, h);
        ctx.closePath();
        ctx.fill();
        stripe(ctx, 0, h - 60, w, 60, 0);
        ctx.fillStyle = PALETTE.paper;
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.font = `italic 900 112px ${FONT_DISPLAY}`;
        ctx.fillText(title, 270, h / 2 - 70, w - 300);
        ctx.font = `600 54px ${FONT_BODY}`;
        ctx.fillStyle = PALETTE.butter;
        ctx.fillText(subtitle.toUpperCase(), 274, h / 2 + 40, w - 300);
        screen.texture.update(true);
    }

    /** Draws a ranked list (results) on the big screens. */
    public drawScreensList(title: string, rows: { name: string; value: string; color?: string }[]): void {
        for (const sc of this.screens) {
            const ctx = sc.texture.getContext() as unknown as CanvasRenderingContext2D;
            ctx.fillStyle = PALETTE.ink;
            ctx.fillRect(0, 0, 1024, 512);
            stripe(ctx, 0, 0, 1024, 14, 0);
            ctx.fillStyle = PALETTE.paper;
            ctx.font = `italic 900 58px ${FONT_DISPLAY}`;
            ctx.textAlign = "left";
            ctx.textBaseline = "middle";
            ctx.fillText(title.toUpperCase(), 30, 60, 960);
            rows.slice(0, 8).forEach((r, i) => {
                const y = 130 + i * 48;
                ctx.fillStyle = i % 2 ? "#2a2440" : "#241f37";
                ctx.fillRect(0, y - 23, 1024, 46);
                ctx.fillStyle = i < 3 ? [PALETTE.gold, PALETTE.silver, PALETTE.bronze][i] : PALETTE.paper;
                ctx.font = `italic 800 40px ${FONT_DISPLAY}`;
                ctx.textAlign = "left";
                ctx.fillText(String(i + 1), 30, y);
                ctx.fillStyle = r.color ?? PALETTE.paper;
                ctx.font = `600 38px ${FONT_BODY}`;
                ctx.fillText(r.name.toUpperCase(), 90, y, 640);
                ctx.textAlign = "right";
                ctx.fillStyle = "#ffb534";
                ctx.font = `700 40px ${FONT_DISPLAY}`;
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
        // ---- hills: two printed layers, the far one hazier (atmospheric perspective, poster style)
        const hills = new GeoBuilder();
        const hillLayer = (count: number, dist: number, spread: number, near: Color3, far: Color3, hMin: number, hMax: number) => {
            for (let i = 0; i < count; i++) {
                const a = (i / count) * Math.PI * 2 + rnd() * 0.25;
                const d = dist + rnd() * spread;
                const r = 120 + rnd() * 140;
                const h = hMin + rnd() * (hMax - hMin);
                hills.ellipsoid(Math.cos(a) * d, -h * 0.15, Math.sin(a) * d, r, h, r * 0.6, (t) => mixColor(far, near, t), 14, 6);
            }
        };
        hillLayer(18, 760, 160, hex("#a9bf8a"), hex("#c9cfaa"), 70, 130);
        hillLayer(22, 560, 120, hex("#7f9f61"), hex("#9db57a"), 40, 85);
        this._add(hills.build("hills", s, toonMaterial(s, "hills", { rim: 0, halftone: 0.25 })));

        // ---- skyline: modernist blocks with horizontal window bands
        const city = new GeoBuilder();
        const walls = ["#efe4cd", "#e2d3b5", "#d9c3a0", "#c98d6a", "#a9bdb2", "#e8d9bd"].map(hex);
        const glass = ["#3b4766", "#35606b", "#4b3f63"].map(hex);
        const building = (x: number, z: number, w: number, d: number, h: number, wall: Color3, win: Color3, style: number) => {
            const floor = 3.6;
            const floors = Math.max(2, Math.floor(h / floor));
            const yaw = rnd() * 0.4;
            void yaw;
            for (let f = 0; f < floors; f++) {
                const y0 = f * floor;
                if (style === 0) {
                    // ribbon windows: wall band + glass band
                    city.box(x, y0 + 0.9, z, w, 1.8, d, wall);
                    city.box(x, y0 + 2.7, z, w * 0.985, 1.8, d * 0.985, win);
                } else {
                    city.box(x, y0 + floor / 2, z, w, floor, d, f % 4 === 3 ? win : wall);
                }
            }
            const top = floors * floor;
            city.box(x, top + 0.6, z, w * 1.04, 1.2, d * 1.04, mixColor(wall, COLORS.ink, 0.15));
            if (rnd() < 0.5) city.box(x + w * 0.15, top + 2.4, z, w * 0.35, 2.4, d * 0.35, wall);
        };
        for (let i = 0; i < 70; i++) {
            const a = rnd() * Math.PI * 2;
            const d = 210 + rnd() * 230;
            const w = 14 + rnd() * 20;
            const h = 12 + rnd() * (d > 320 ? 80 : 40);
            building(Math.cos(a) * d, Math.sin(a) * d, w, w * (0.6 + rnd() * 0.6), h, walls[Math.floor(rnd() * walls.length)], glass[Math.floor(rnd() * glass.length)], rnd() < 0.7 ? 0 : 1);
        }
        this._add(city.build("city", s, toonMaterial(s, "city", { rim: 0, halftone: 0.4 })));

        // ---- the broadcast tower: the city's landmark, peeking over the far stand
        const tower = new GeoBuilder();
        const tx = 70,
            tz = -400;
        tower.cylinder(tx, 0, tz, 7, 4.2, 120, hex("#e9dcc2"), 12);
        tower.cylinder(tx, 112, tz, 15, 15, 118, COLORS.ink, 16);
        tower.ellipsoid(tx, 126, tz, 14, 10, 14, (t) => (t > 0.5 ? hex(PALETTE.paper) : hex(PALETTE.vermilion)), 16, 8);
        tower.cylinder(tx, 134, tz, 3, 2.4, 150, hex("#e9dcc2"), 10);
        tower.cylinder(tx, 150, tz, 0.9, 0.3, 182, hex(PALETTE.vermilion), 6);
        this._add(tower.build("tvTower", s, toonMaterial(s, "tower", { rim: 0.05, halftone: 0.4 })));

        // ---- trees: lollipops and poplars, the two classic graphic shapes
        const trees = new GeoBuilder();
        const leaves = ["#4f8a4b", "#62994f", "#7fa047", "#3f7a52"].map(hex);
        const trunk = hex("#7a5236");
        for (let i = 0; i < 150; i++) {
            const a = rnd() * Math.PI * 2;
            const d = 120 + rnd() * 70;
            const x = Math.cos(a) * d * 1.25,
                z = Math.sin(a) * d;
            const c = leaves[Math.floor(rnd() * leaves.length)];
            const shade = mixColor(c, COLORS.ink, 0.25);
            if (rnd() < 0.45) {
                // poplar
                const h = 10 + rnd() * 6;
                trees.cylinder(x, 0, z, 0.35, 0.3, h * 0.3, trunk, 6);
                trees.ellipsoid(x, h * 0.62, z, 1.7 + rnd() * 0.6, h * 0.45, 1.7 + rnd() * 0.6, (t) => mixColor(shade, c, Math.min(1, t * 1.4)), 10, 7);
            } else {
                // lollipop
                const h = 5 + rnd() * 4;
                const r = 2.6 + rnd() * 1.8;
                trees.cylinder(x, 0, z, 0.4, 0.32, h, trunk, 6);
                trees.ellipsoid(x, h + r * 0.6, z, r, r * 0.92, r, (t) => mixColor(shade, c, Math.min(1, t * 1.5)), 12, 8);
            }
        }
        this._add(trees.build("trees", s, toonMaterial(s, "trees", { rim: 0.06 })));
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
