import { Color3, CreateCylinder, CreatePlane, DynamicTexture, Mesh, StandardMaterial, Texture, TransformNode, Vector3, Vector4, type Scene } from "../engine/babylon";
import { INK_WEIGHT, PALETTE } from "../engine/look";
import { ClothWave } from "../engine/wave";
import { SurfacePlugin } from "../engine/surface";
import { Turf } from "./turf";
import { Rainfall } from "./weather";
import { toonMaterial } from "../engine/toon";
import { Crowd } from "./crowd";
import { GeoBuilder, hex, mixColor } from "./geo";
import { SEAT_TOP, STAND, buildBowl, inGate, type BowlBuild } from "./bowl";
import { buildInfield } from "./infield";
import { BarStand, HIGH_STAND, VAULT_STAND } from "./barStand";
import { VenueLights, type NightControl } from "./venueLights";
import { harbour } from "./harbour";
import { GroundMarks } from "./marks";
import { Marshals } from "./officials";
import { EVENTS_LAYOUT, PERIMETER, TRACK, TRACK_WIDTH, ovalAt, ovalSamples } from "./layout";
import { FONT_BODY, FONT_DISPLAY, dotMatrix, gamesSun, paperFill, stripe } from "./paint";
import { loud, shown } from "../text/t";

/** World palette - derived from the print palette in engine/look.ts. */
const COLORS = {
    track: hex("#cf5a49"),
    lane: ["#a63d55", "#b84a53", "#c7544f", "#d25e4b", "#d96849", "#cd5b4b", "#bd4e52", "#a84158"].map(hex),
    line: hex(PALETTE.paper),
    apron: hex("#118d9e"),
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
    /** Architecture baked into the sun shade (stands, roof, pylons...). */
    public readonly shadeCasters: Mesh[] = [];
    /** Meshes that receive shadows (ground surfaces). */
    public readonly receivers: Mesh[] = [];
    public readonly bowl: BowlBuild;
    private _t = 0;
    private _night = 0;
    private readonly _promenade: (time: number, night: number) => void;
    private readonly _lights: NightControl;
    /** A sample of seat positions for camera-flash effects. */
    public readonly flashSeats: Vector3[] = [];
    /** Lens tips of the photographers past the finish line. */
    public readonly photoLenses: Vector3[] = [];
    /** Craters, footprints, divots and pocks left by the field events. */
    public readonly marks: GroundMarks;
    /** Blades of grass around the camera. */
    public readonly turf: Turf;
    /** Rain over the open bowl, and the front rows' umbrellas. */
    public readonly rainfall: Rainfall;
    /** White/red flag marshals at the field events. */
    public readonly marshals: Marshals;
    /** Uprights, bar and height board: the pole vault's, and the high jump's. */
    public readonly vault: BarStand;
    public readonly high: BarStand;

    constructor(private readonly _scene: Scene) {
        this.root = new TransformNode("stadium", _scene);
        this.marks = new GroundMarks(_scene);
        this.marshals = new Marshals(_scene);
        const lights = new VenueLights();
        this._buildGround();
        this._buildTrack(lights);
        this._buildInfield();
        this.turf = new Turf(_scene);
        this._add(this.turf.mesh, true);
        this._buildFieldEvents();
        const infield = buildInfield(_scene);
        for (const m of infield.meshes) this._add(m);
        this.shadeCasters.push(...infield.shadeCasters);
        this.photoLenses.push(...infield.lenses);
        this.vault = new BarStand(_scene, VAULT_STAND);
        this.high = new BarStand(_scene, HIGH_STAND);
        for (const stand of [this.vault, this.high]) {
            for (const m of stand.meshes) this._add(m);
            this.shadowCasters.push(...stand.casters);
        }
        this.bowl = buildBowl(_scene, lights);
        for (const m of this.bowl.meshes) this._add(m);
        this.shadeCasters.push(...this.bowl.shadeCasters);
        const seats = this.bowl.seats.filter((st, i) => {
            // occupancy: fuller near the front and along the home straight
            const h = Math.sin(i * 12.9898) * 43758.5453;
            const r = h - Math.floor(h);
            // near-full everywhere: every seat holds a card for the stunts
            const straight = Math.abs(st.x) <= TRACK.straight / 2 ? 0.14 : 0.1;
            const main = st.z > 30 ? 0.06 : 0;
            return r < (st.row !== undefined && st.row < 16 ? 0.76 : 0.64) + straight + main;
        });
        for (let i = 0; i < seats.length; i += 37) this.flashSeats.push(new Vector3(seats[i].x, seats[i].y + 1.1, seats[i].z));
        this.crowd = new Crowd(_scene, seats, { seatTop: SEAT_TOP });
        this.crowd.sitDown(this.root);
        this.rainfall = new Rainfall(_scene, this.root, seats);
        this._buildScreens();
        this.finishClock = this._buildFinishClock();
        this._buildSurroundings();
        this._promenade = harbour(_scene, lights, (m) => this._add(m));
        this._lights = lights.build(_scene, "stadium", (mesh) => this._add(mesh));
        for (const r of this.receivers) r.receiveShadows = true;
    }

    public setNight(value: number): void {
        this._night = value;
        this._lights(value);
    }

    private _add(m: Mesh, receive = false): Mesh {
        m.parent = this.root;
        if (receive) this.receivers.push(m);
        return m;
    }

    // ------------------------------------------------------------------ ground & track
    private _buildGround(): void {
        // The high replay camera can see over the rim. Continue the terraces out
        // to a waterfront promenade, then a ring of turquoise shallows.
        const g = new GeoBuilder();
        const samples = ovalSamples(48, 6);
        const centre = g.vertex(0, -0.05, 0, hex("#bdac88"));
        for (const u of samples) {
            const p = ovalAt(u);
            g.vertex(p.x + p.nx * 54, -0.05, p.z + p.nz * 54, hex("#dbc698"));
        }
        for (let i = 0; i < samples.length; i++) g.tri(centre, i + 1, ((i + 1) % samples.length) + 1);
        for (const [a, b, tint] of [
            [54, 59, "#be8766"], [59, 59.5, "#f6dbad"], [59.5, 66, "#427a78"],
            [66, 66.5, "#ffe3b9"], [66.5, 73, "#d5a47d"], [73, 74, "#ffecd2"],
        ] as const) {
            const color = hex(tint);
            this._ribbon(g, [a, b], -0.05, () => color, samples);
        }
        const sea = ["#dbad87", "#a76855", "#aff0dc", "#25b9bb", "#1477ae", "#184d87"].map(hex);
        this._ribbon(g, [74, 74.8, 75, 79, 124, 1100], [-0.05, -1.6, -1.6, -1.6, -1.6, -1.6], (_u, i) => sea[i], samples);
        g.orient(() => [0, 1, 0]);
        const m = this._add(g.build("outerGround", this._scene, toonMaterial(this._scene, "ground", { sunShade: false })));
        m.metadata = { noInk: true };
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

    private _buildTrack(lights: VenueLights): void {
        const s = this._scene;
        const LS = TRACK.straight;
        const R = TRACK.radius;
        // surface
        const surf = new GeoBuilder();
        const cx0 = TRACK.chuteStartX;
        const samples = ovalSamples(80, 12);
        // Rubber in a sunset gradient, from violet at the edges to coral at the centre. The chute is laid on top of the return bend.
        for (let lane = 0; lane <= TRACK.lanes; lane++) {
            const o = lane * TRACK.laneWidth;
            const w = lane < TRACK.lanes ? TRACK.laneWidth : 0.7;
            const tint = COLORS.lane[lane] ?? hex("#772947");
            this._ribbon(surf, [o, o + w], 0, () => tint, samples);
            const z = R + o;
            const end = -LS / 2;
            surf.quad(
                surf.vertex(cx0, 0.005, z, tint), surf.vertex(end, 0.005, z, tint),
                surf.vertex(end, 0.005, z + w, tint), surf.vertex(cx0, 0.005, z + w, tint)
            );
        }
        surf.orient(() => [0, 1, 0]);
        const trackMat = toonMaterial(s, "track", { rim: 0.05 });
        // rubber crumb, lane wear and sheen, worked out per pixel (see engine/surface.ts)
        new SurfacePlugin(trackMat, "track", TRACK);
        this._add(surf.build("track", s, trackMat), true).metadata = { floor: true };

        // inner curb
        const curb = new GeoBuilder();
        this._ribbon(curb, [-0.32, -0.3, -0.02, 0], [0, 0.06, 0.06, 0], () => COLORS.line, samples);
        curb.orient(() => [0, 1, 0]);
        this._add(curb.build("curb", s, toonMaterial(s, "white", { color: new Color3(1, 1, 1) })), true);

        // lane lines (oval + chute)
        const lines = new GeoBuilder();
        for (let k = 0; k <= TRACK.lanes; k++) {
            const o = k * TRACK.laneWidth;
            this._ribbon(lines, [o - 0.025, o + 0.025], 0.012, () => COLORS.line, samples);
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
        // Camera calibration patches where each lane divider meets the finish.
        across(TRACK.finishX, 0.115);
        for (let i = 0; i <= TRACK.lanes; i++) {
            const x = TRACK.finishX;
            const z = R + i * TRACK.laneWidth;
            lines.quad(
                lines.vertex(x - 0.055, 0.019, z - 0.085, COLORS.ink), lines.vertex(x + 0.055, 0.019, z - 0.085, COLORS.ink),
                lines.vertex(x + 0.055, 0.019, z + 0.085, COLORS.ink), lines.vertex(x - 0.055, 0.019, z + 0.085, COLORS.ink)
            );
        }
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
        new SurfacePlugin(lineMat, "paint");
        this._add(lines.build("laneLines", s, lineMat), true).metadata = { floor: true };

        // Print all three sets of lane numerals in a single draw. The leading
        // edge of each figure faces the direction of travel.
        const paint = new GeoBuilder();
        const digits = canvasTexture(s, "laneNumbers", 1024, 192, (ctx, w, h) => {
            ctx.fillStyle = PALETTE.paper;
            ctx.font = `italic 900 175px ${FONT_DISPLAY}`;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            for (let l = 0; l < TRACK.lanes; l++) ctx.fillText(String(l + 1), (l + 0.5) * w / TRACK.lanes, h / 2 + 1);
        }, true);
        for (const x of [EVENTS_LAYOUT.hurdles.startX - 1.8, EVENTS_LAYOUT.sprint.startX - 1.8, TRACK.finishX + 1.3]) {
            const a = paint.vertex(x - 1, 0.018, R, COLORS.line, 0, 0);
            const b = paint.vertex(x - 1, 0.018, R + TRACK_WIDTH, COLORS.line, 1, 0);
            const c = paint.vertex(x + 1, 0.018, R + TRACK_WIDTH, COLORS.line, 1, 1);
            const d = paint.vertex(x + 1, 0.018, R, COLORS.line, 0, 1);
            paint.quad(a, b, c, d);
        }
        const m = toonMaterial(s, "laneNumbers", { rim: 0 });
        m.diffuseTexture = digits;
        m.useAlphaFromDiffuseTexture = true;
        m.transparencyMode = 1;
        m.zOffset = -3;
        const labels = this._add(paint.build("laneNumbers", s, m), true);
        labels.metadata = { noInk: true };

        // Two strips of moulded navy rubber carry the split marks, so nothing
        // competes with an athlete's feet or with the calibrated finish line.
        const rail = new GeoBuilder();
        const navy = hex("#202958"), teal = hex("#087b89"), warm = hex("#ffd873"), ice = hex("#93fffe");
        for (const [start, end, tint] of [
            [-1.98, -0.63, navy], [-0.63, -0.51, teal], [-0.51, -0.32, warm],
            [TRACK_WIDTH + 0.13, TRACK_WIDTH + 0.56, navy], [TRACK_WIDTH + 0.56, TRACK_WIDTH + 0.68, warm],
        ] as const) {
            this._ribbon(rail, [start, end], 0.004, () => tint, samples);
        }
        rail.orient(() => [0, 1, 0]);
        const edge = this._add(rail.build("trackApronInlay", s, toonMaterial(s, "rubberTrim", { rim: 0 })), true);
        edge.metadata = { noInk: true };
        const strip = new GeoBuilder();
        const splits = canvasTexture(s, "homeSplits", 1536, 128, (ctx, w, h) => {
            ctx.fillStyle = PALETTE.paper;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.font = `italic 900 107px ${FONT_DISPLAY}`;
            for (let i = 0; i < 8; i++) {
                ctx.fillText(String((i + 1) * 10), (i + 0.5) * w / 10, h / 2 + 1);
            }
            gamesSun(ctx, w * 0.85 - 66, -3, 128);
            ctx.fillStyle = PALETTE.butter;
            ctx.beginPath();
            ctx.moveTo(w * 0.91, 27);
            ctx.lineTo(w * 0.95, 27);
            ctx.lineTo(w * 0.99, 65);
            ctx.lineTo(w * 0.95, 103);
            ctx.lineTo(w * 0.91, 103);
            ctx.lineTo(w * 0.95, 65);
            ctx.fill();
        }, true);
        const decal = (x: number, index: number) => {
            const chip = (a: number, b: number) => strip.vertex(x + (a - 0.5) * 1.63, 0.012, R - 0.7 - b * 1.2, COLORS.line, (index + a) * 0.1, b);
            strip.quad(chip(0, 0), chip(1, 0), chip(1, 1), chip(0, 1));
        };
        for (let i = 1; i <= 8; i++) {
            const x = TRACK.finishX - i * 10;
            decal(x, i - 1);
            decal(x + 5, 8);
            for (const d of [1.02, 1.83]) decal(x + d, 9);
        }
        const markings = toonMaterial(s, "splitPrint", { rim: 0, emissive: hex("#373740") });
        markings.diffuseTexture = splits;
        markings.useAlphaFromDiffuseTexture = true;
        markings.transparencyMode = 1;
        markings.zOffset = -2;
        const ticks = this._add(strip.build("splitMarkers", s, markings), true);
        ticks.metadata = { noInk: true };

        // Opaque light bars beneath a clear curb cover. Spill is limited to the
        // bordering strip, away from the markings on the racing surface.
        for (let i = 0; i < samples.length; i++) {
            const u = samples[i];
            const u1 = samples[i + 1] ?? PERIMETER;
            const p = ovalAt(u);
            const q = ovalAt(u1);
            const a = (o: number, y: number): [number, number, number] => [p.x + p.nx * o, y, p.z + p.nz * o];
            const b = (o: number, y: number): [number, number, number] => [q.x + q.nx * o, y, q.z + q.nz * o];
            if (p.x < -LS * 0.5 && p.z > R - 0.4) continue;
            const tint = i % 4 ? ice : warm;
            lights.panel(a(-0.3, 0.064), b(-0.3, 0.064), b(-0.21, 0.064), a(-0.21, 0.064), tint);
            lights.wash(a(-0.24, 0.067), b(-0.24, 0.067), b(-0.89, 0.035), a(-0.89, 0.035), tint, 0.34);
            if (inGate(u) || inGate(u1)) continue;
            const so = STAND.front - 0.27;
            lights.panel(a(so, 1.125), b(so, 1.125), b(so, 1.045), a(so, 1.045), warm);
            lights.wash(a(so, 1.12), b(so, 1.12), b(so, 0.44), a(so, 0.44), warm, 0.39);
        }
    }

    private _buildInfield(): void {
        const s = this._scene;
        const g = new GeoBuilder();
        const samples = ovalSamples(80, 12);
        const center = g.vertex(0, -0.005, 0);
        for (const u of samples) {
            const p = ovalAt(u);
            g.vertex(p.x - p.nx * 0.32, -0.005, p.z - p.nz * 0.32);
        }
        const n = samples.length;
        for (let i = 0; i < n; i++) g.tri(center, center + 1 + i, center + 1 + ((i + 1) % n));
        g.orient(() => [0, 1, 0]);
        const mat = toonMaterial(s, "grass", { rim: 0.04 });
        new SurfacePlugin(mat, "grass");
        this._add(g.build("infield", s, mat), true);

        // apron + advertising boards in front of the stands
        const apron = new GeoBuilder();
        const edge = TRACK_WIDTH + 0.7;
        const apronSteps = [edge, edge + 0.1, edge + 0.45, edge + 0.5, STAND.front + 0.3];
        [COLORS.line, hex("#155b70"), COLORS.line, COLORS.apron].forEach((color, i) => {
            this._ribbon(apron, apronSteps.slice(i, i + 2), -0.002, () => color, ovalSamples(80, 12));
        });
        apron.orient(() => [0, 1, 0]);
        const apronMat = toonMaterial(s, "apron", {});
        new SurfacePlugin(apronMat, "rubber");
        this._add(apron.build("apron", s, apronMat), true).metadata = { floor: true };

        // pitch-side boards: a run of fictional 1970s sponsors, printed flat
        const boards = new GeoBuilder();
        const bo = STAND.front - 0.2;
        const samples2 = ovalSamples(64, 24);
        const list = [...samples2, PERIMETER];
        let distance = 0;
        for (const u of list) {
            const p = ovalAt(u);
            const x = p.x + p.nx * bo;
            const z = p.z + p.nz * bo;
            // Keep each printed panel the same length around the bends.
            if (boards.vertexCount) {
                const prev = boards.positions.length - 3;
                distance += Math.hypot(x - boards.positions[prev], z - boards.positions[prev + 2]);
            }
            const su = distance / ((PERIMETER + Math.PI * 2 * bo) / 80);
            boards.vertex(x, 0, z, [1, 1, 1], -su, 0);
            boards.vertex(x, 1.1, z, [1, 1, 1], -su, 1);
        }
        for (let i = 0; i < list.length - 1; i++) {
            if (inGate(list[i]) || inGate(list[i + 1])) continue;
            boards.quad(i * 2, i * 2 + 2, i * 2 + 3, i * 2 + 1);
        }
        boards.orient((x, _y, z) => [-x, 0, -z]);
        const boardMat = toonMaterial(s, "boards", { rim: 0, halftone: 0.3, emissive: hex("#393644") });
        const adTex = canvasTexture(s, "adTex", 2048, 56, (ctx, w, h) => this._paintAds(ctx, w, h));
        adTex.wrapU = Texture.WRAP_ADDRESSMODE;
        adTex.uScale = 1 / 8;
        adTex.anisotropicFilteringLevel = 4;
        boardMat.diffuseTexture = adTex;
        this._add(boards.build("adBoards", s, boardMat));
    }

    /** Fictional sponsor marks printed as a strip and wrapped round the apron. */
    private _paintAds(ctx: CanvasRenderingContext2D, w: number, h: number): void {
        const P = PALETTE;
        const marks = [
            ["PODIUM PARTY", P.ink, P.paper], ["KOMET", P.vermilion, P.paper], ["Sunday Cola", P.paper, P.teal], ["PRESTO", P.butter, P.ink],
            ["ALTO", P.cobalt, P.paper], ["BRISA", P.paper, P.vermilion], ["ORBIT FM", P.teal, P.paper], ["MAPLE & SONS", P.ink, P.butter],
        ];
        const width = w / marks.length;
        marks.forEach(([label, bg, fg], i) => {
            ctx.save();
            ctx.translate(i * width, 0);
            paperFill(ctx, 0, 0, width, h, bg, 0.6);
            ctx.fillStyle = fg;
            ctx.font = `italic 900 ${i === 2 ? 37 : 46}px ${FONT_DISPLAY}`;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(label, width * 0.58, h / 2, width - 68);
            if (i === 0) gamesSun(ctx, 7, 3, 49);
            else if (i === 1 || i === 4) {
                ctx.transform(1, 0, -0.36, 1, 24, h - 10);
                for (let k = 0; k < 3; k++) ctx.fillRect(k * 10, 0, 7, -16 - k * 9);
            } else if (i === 3 || i === 5) {
                stripe(ctx, 11, 10, 34, h - 20, 10);
            } else {
                for (let k = 0; k < 3; k++) {
                    ctx.beginPath();
                    ctx.arc(32, h / 2, 5 + k * 7, -2.6, i === 6 ? 1.1 : Math.PI);
                    ctx.strokeStyle = fg;
                    ctx.lineWidth = 4;
                    ctx.stroke();
                }
            }
            ctx.restore();
        });
        ctx.fillStyle = P.ink;
        ctx.fillRect(0, 0, w, 2);
        ctx.fillRect(0, h - 2, w, 2);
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
        g.orient(() => [0, 1, 0]);
        const mat = toonMaterial(s, "fieldMarks", { color: new Color3(1, 1, 1), rim: 0 });
        mat.zOffset = -2;
        new SurfacePlugin(mat, "paint");
        this._add(g.build("fieldMarks", s, mat), true).metadata = { floor: true };

        // sector lines + distance arcs
        const sector = (ox: number, oz: number, degrees: number, from: number, to: number, origin = 0) => {
            const g = new GeoBuilder();
            const halfAngle = degrees * Math.PI / 360;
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
            for (let r = 10 + origin; r <= to; r += 10) {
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
            g.orient(() => [0, 1, 0]);
            const chalk = this._add(g.build("sector", s, mat), true);
            chalk.setEnabled(false);
            return chalk;
        };
        const hm = L.hammer;

        // sand pit (raised border + sand surface)
        const pit = new GeoBuilder();
        const px0 = lj.pitStartX,
            px1 = lj.pitStartX + lj.pitLength,
            pz0 = lj.z - lj.pitWidth / 2,
            pz1 = lj.z + lj.pitWidth / 2;
        pit.box((px0 + px1) / 2, 0.03, pz0 - 0.1, px1 - px0 + 0.4, 0.06, 0.2, COLORS.concrete);
        pit.box((px0 + px1) / 2, 0.03, pz1 + 0.1, px1 - px0 + 0.4, 0.06, 0.2, COLORS.concrete);
        pit.box(px1 + 0.1, 0.03, lj.z, 0.2, 0.06, lj.pitWidth, COLORS.concrete);
        for (let i = 1; i < 100; i++) {
            const x = px0 + i / 10;
            const wide = i % 10 === 0, half = i % 5 === 0;
            const depth = wide ? 0.19 : half ? 0.13 : 0.07;
            for (const [z, side] of [[pz0, -1], [pz1, 1]]) {
                pit.box(x, 0.061, z + side * depth / 2, wide ? 0.06 : 0.014, 0.007, depth, wide ? COLORS.bands[0] : COLORS.ink);
            }
        }
        const nx = 20,
            nz = 6;
        const base = pit.vertexCount;
        for (let i = 0; i <= nx; i++) {
            for (let k = 0; k <= nz; k++) {
                const x = px0 + ((px1 - px0) * i) / nx;
                const z = pz0 + ((pz1 - pz0) * k) / nz;
                const n = Math.sin(i * 1.7 + k * 2.3) * 0.5 + Math.sin(i * 0.6 - k * 1.1) * 0.5;
                pit.vertex(x, 0.035 + n * 0.008, z, mixColor(COLORS.sand, hex("#e8c182"), 0.5 + n * 0.5), (x - px0) / (px1 - px0), (z - pz0) / (pz1 - pz0));
            }
        }
        for (let i = 0; i < nx; i++) {
            for (let k = 0; k < nz; k++) {
                const a = base + i * (nz + 1) + k;
                pit.quad(a, a + 1, a + nz + 2, a + nz + 1);
            }
        }
        const sandMat = toonMaterial(s, "sand", { rim: 0.05 });
        // freshly raked: shallow furrows running the length of the pit, printed in two tones
        sandMat.diffuseTexture = canvasTexture(s, "sandRake", 512, 128, (ctx, w, h) => {
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(0, 0, w, h);
            for (let r = 0; r < 26; r++) {
                const y0 = (r + 0.5) * (h / 26);
                ctx.strokeStyle = r % 2 ? "rgba(150,104,52,0.34)" : "rgba(255,246,222,0.55)";
                ctx.lineWidth = 1.6;
                ctx.beginPath();
                for (let x = 0; x <= w; x += 8) {
                    const y = y0 + Math.sin(x * 0.021 + r * 1.3) * 0.9;
                    if (x === 0) ctx.moveTo(x, y);
                    else ctx.lineTo(x, y);
                }
                ctx.stroke();
            }
        });
        this._add(pit.build("sandPit", s, sandMat), true);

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
                // pale cord: a dark javelin shaft or hammer wire crossing the cage in the distance stays readable
                ctx.strokeStyle = "rgba(236,229,212,0.95)";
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
        // unlit: the cord keeps its pale print from inside the cage and from across the field
        netMat.disableLighting = true;
        netMat.diffuseColor = new Color3(1, 1, 1);
        netMat.emissiveColor = new Color3(0.78, 0.76, 0.74);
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
            pole.metadata = { inkWeight: INK_WEIGHT.thin, clutter: true };
            this._add(pole);
            this.shadowCasters.push(pole);
        }

        // distance marker boards beside the sectors (each set only stands for its own event)
        let group: Mesh[] = [];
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
            p.setEnabled(false);
            this._add(p);
            group.push(p);
        };
        for (const r of [50, 60, 70, 80, 90]) {
            const a = (28.96 / 2 + 3) * (Math.PI / 180);
            marker(acx + Math.cos(a) * (r + jv.arcRadius), jv.z + Math.sin(a) * (r + jv.arcRadius), `${r}m`, Math.PI / 2);
        }
        // Javelin distances are measured from the foul arc. Show only the
        // active discipline's sector, including in the high flight camera.
        group.push(sector(acx, jv.z, 28.96, jv.arcRadius, 108, jv.arcRadius));
        this._markers.javelin = group;
        group = [];
        for (const r of [50, 60, 70, 80]) {
            const a = -(34.92 / 2 + 3) * (Math.PI / 180);
            marker(hm.x + Math.cos(a) * r, hm.z + Math.sin(a) * r, `${r}m`, Math.PI / 2);
        }
        group.push(sector(hm.x, hm.z, 34.92, hm.cageRadius + 1, 92));
        this._markers.hammer = group;
        group = [];
        for (const d of [6, 7, 8, 9]) {
            // far side of the pit, so they never hide the sand (or the target lines) from the cameras
            marker(lj.boardX + d, lj.z - lj.pitWidth / 2 - 0.9, `${d}m`, 0, 0.84, 0.42);
        }
        this._markers.longJump = group;
    }

    private readonly _markers: Record<string, Mesh[]> = {};

    /**
     * Distance boards stand only for the event being contested (none on the title, menus or the
     * ceremony), so they never clutter another event's shots or the screens' layouts.
     */
    public showMarkers(eventId: string | null): void {
        for (const [id, list] of Object.entries(this._markers)) for (const m of list) m.setEnabled(id === eventId);
        this.marshals.show(eventId);
        this.turf.setEvent(eventId);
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
            frame.box(0, 7.55, 0.15, 29, 0.62, 2.2, COLORS.line);
            frame.box(0, -7.45, 0.15, 28, 0.46, 1.3, COLORS.bands[2]);
            for (const side of [-1, 1]) {
                frame.box(side * 9.4, -11, 0.6, 1.35, 9.6, 1.4, COLORS.steel);
                frame.tube([0, -6, 0.6], [side * 9.4, -12.2, 0.6], 0.45, COLORS.steel);
            }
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
        mat.emissiveColor = new Color3(1, 1, 1);
        mat.disableLighting = true;
        const p = CreatePlane("finishClock", { width: 3.6, height: 1.12, sideOrientation: Mesh.DOUBLESIDE }, s);
        p.material = mat;
        // Stay beyond the low finish-line lens looking back up the straight.
        p.position.set(TRACK.finishX + 13, 2.6, TRACK.radius + TRACK_WIDTH + 1.2);
        p.rotation.y = 0.45;
        this._add(p);
        const stand = new GeoBuilder();
        for (const x of [-1.2, 1.2]) {
            stand.box(x, -1.3, 0.1, 0.14, 2.6, 0.14, COLORS.steel);
            stand.box(x, -2.5, 0.1, 0.5, 0.2, 1.1, COLORS.ink);
            stand.box(x, -1.6, 0.1, 0.18, 0.7, 0.18, COLORS.bands[2]);
        }
        stand.box(0, 0, 0.15, 3.9, 1.35, 0.2, COLORS.ink);
        stand.box(0, 0.69, 0.04, 4.05, 0.08, 0.45, COLORS.bands[2]);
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
        // Large enough to read over the stands from the opposite straight.
        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.moveTo(323, 0);
        ctx.lineTo(345, 0);
        ctx.lineTo(265, h);
        ctx.lineTo(243, h);
        ctx.closePath();
        ctx.fill();
        gamesSun(ctx, 16, 96, 250);
        stripe(ctx, 0, h - 60, w, 60, 0);
        ctx.fillStyle = PALETTE.paper;
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.font = `italic 900 160px ${FONT_DISPLAY}`;
        ctx.fillText(loud(title), 350, h / 2 - 78, w - 390);
        ctx.font = `600 78px ${FONT_BODY}`;
        ctx.fillStyle = PALETTE.butter;
        ctx.fillText(loud(subtitle), 354, h / 2 + 65, w - 390);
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
            ctx.fillText(loud(title), 30, 60, 960);
            // (a short list is written large, so that it can be read from the grass)
            const big = rows.length > 4 ? 1 : 2;
            rows.slice(0, 8).forEach((r, i) => {
                const y = 130 + (big - 1) * 26 + i * 48 * big;
                ctx.fillStyle = i % 2 ? "#2a2440" : "#241f37";
                ctx.fillRect(0, y - 23 * big, 1024, 46 * big);
                ctx.fillStyle = i < 3 ? [PALETTE.gold, PALETTE.silver, PALETTE.bronze][i] : PALETTE.paper;
                ctx.font = `italic 800 ${40 * big}px ${FONT_DISPLAY}`;
                ctx.textAlign = "left";
                ctx.fillText(String(i + 1), 30, y);
                ctx.fillStyle = r.color ?? PALETTE.paper;
                ctx.font = `600 ${38 * big}px ${FONT_BODY}`;
                ctx.fillText(loud(r.name), 90 + 10 * (big - 1), y, 640);
                ctx.textAlign = "right";
                ctx.fillStyle = "#ffb534";
                ctx.font = `700 ${40 * big}px ${FONT_DISPLAY}`;
                ctx.fillText(shown(r.value), 994, y);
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

    }

    private _seatMat: StandardMaterial | null | undefined;

    public update(dt: number): void {
        if (!this.root.isEnabled()) return;
        this._t += dt;
        this._promenade(this._t, this._night);
        ClothWave.time += dt;
        this.marshals.update(dt);
        this.crowd.update(dt);
        this.bowl.update(dt);
        // empty seats (aisles, the gaps between fans) step back while the cards print a stunt
        const seatMat = this._seatMat ??= this._scene.getMaterialByName("seatMat") as StandardMaterial | null;
        if (seatMat) {
            const k = this.crowd.cardsLevel * 0.5;
            seatMat.diffuseColor.set(1 - 0.44 * k, 1 - 0.46 * k, 1 - 0.34 * k);
        }
    }
}
