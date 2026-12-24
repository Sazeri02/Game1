import { Vector3 } from "./engine/babylon";
import type { Shot } from "./core/camera";
import type { Game } from "./game/game";
import { h } from "./ui/ui";

/** Where a camera stands, seen from the athlete it is about. x is the way they are going, z is the main stand's side. */
const VIEWS = {
    front: { from: [4.6, 1.15, 1.7], at: [0.4, 1.05, 0], fov: 0.62 },
    side: { from: [0.6, 0.75, 4.4], at: [0.2, 1.05, 0], fov: 0.7 },
    chase: { from: [-4.2, 1.9, 2.2], at: [3, 1, 0], fov: 0.78 },
    low: { from: [2.4, 0.28, 2.6], at: [0, 1.15, 0], fov: 0.8 },
    high: { from: [2.5, 7.5, 9], at: [0.5, 0.9, 0], fov: 0.62 },
} satisfies Record<string, { from: number[]; at: number[]; fov: number }>;
export type ViewName = keyof typeof VIEWS | "broadcast" | "orbit";
const ORDER: ViewName[] = ["broadcast", "front", "side", "chase", "low", "high", "orbit"];
const RATES = [0, 0.1, 0.25, 0.5, 1];

/**
 * Capture mode (`?capture=1`, test builds): stills and clips of the real game for a store page. Hide the
 * interface, choose a camera, slow the world down, keep the picture. `tools/capture.mjs` does the same
 * from a list, one frame at a time, on any machine; here it is by hand, on a machine that can keep up.
 */
export class Capture {
    private _view: ViewName = "broadcast";
    /** which athlete the cameras are about (an id; the player's own to start with) */
    public subject: string | null = null;
    /** for the orbiting camera: how far round, how high, how far away */
    public orbit = { turn: 0.7, tilt: 0.22, away: 5 };
    private _recorder: MediaRecorder | null = null;
    private readonly _help: HTMLElement;

    constructor(private readonly _game: Game) {
        this._help = h("div", { class: "capture-help" });
        Object.assign(this._help.style, { position: "fixed", left: "0", bottom: "0", zIndex: "999", padding: "6px 12px", background: "#1f1a2e", color: "#fff4d9", font: "600 13px/1.4 monospace", whiteSpace: "pre" });
    }

    /** By hand: function keys, the mouse, and a line at the bottom that says so (it is in no picture). */
    public byHand(): void {
        document.body.append(this._help);
        this._say();
        window.addEventListener(
            "keydown",
            (e) => {
                const key = KEYS[e.code as keyof typeof KEYS];
                if (!key || e.repeat) return;
                e.preventDefault();
                e.stopImmediatePropagation();
                key(this);
                this._say();
            },
            true
        );
        window.addEventListener("pointermove", (e) => {
            if (this._view !== "orbit" || !(e.buttons & 1)) return;
            this.orbit.turn -= e.movementX * 0.006;
            this.orbit.tilt = Math.max(-0.1, Math.min(1.4, this.orbit.tilt + e.movementY * 0.004));
        });
        window.addEventListener("wheel", (e) => (this.orbit.away = Math.max(1.4, Math.min(60, this.orbit.away * (e.deltaY > 0 ? 1.1 : 0.9)))));
    }

    private _say(): void {
        const { rate } = this._game;
        this._help.textContent = `F6 camera: ${this._view}   F7/F8 speed: ${rate}   F9 interface: ${this.clean ? "hidden" : "shown"}   F10 still   F2 ${this._recorder ? "STOP" : "record"}`;
    }

    public get clean(): boolean {
        return document.getElementById("ui")!.style.visibility === "hidden";
    }

    public set clean(on: boolean) {
        document.getElementById("ui")!.style.visibility = on ? "hidden" : "";
    }

    public get view(): ViewName {
        return this._view;
    }

    /** `broadcast` gives the picture back to the event's own director. */
    public set view(name: ViewName) {
        this._view = name;
        this._game.cam.override = name === "broadcast" ? null : () => this._shot(name);
    }

    public nextView(): void {
        this.view = ORDER[(ORDER.indexOf(this._view) + 1) % ORDER.length];
    }

    public slower(by: number): void {
        const at = RATES.reduce((best, r, i) => (Math.abs(r - this._game.rate) < Math.abs(RATES[best] - this._game.rate) ? i : best), 0);
        this._game.rate = RATES[Math.max(0, Math.min(RATES.length - 1, at + by))];
    }

    private _shot(name: Exclude<ViewName, "broadcast">): Shot {
        const g = this._game;
        const a = g.athlete(this.subject) ?? g.athlete(null);
        const p = a ? a.root.getAbsolutePosition() : g.cam.target;
        if (name === "orbit") {
            const { turn, tilt, away } = this.orbit;
            const out = Math.cos(tilt) * away;
            return { position: new Vector3(p.x + Math.cos(turn) * out, Math.max(0.12, p.y + 1 + Math.sin(tilt) * away), p.z + Math.sin(turn) * out), target: new Vector3(p.x, p.y + 1, p.z), fov: 0.7 };
        }
        const { from, at, fov } = VIEWS[name];
        return { position: new Vector3(p.x + from[0], p.y + from[1], p.z + from[2]), target: new Vector3(p.x + at[0], p.y + at[1], p.z + at[2]), fov };
    }

    /** The picture as it stands, without the interface, at whatever size it is being drawn. */
    public still(): void {
        const g = this._game;
        g.scene.render();
        g.renderer.engine.getRenderingCanvas()!.toBlob((b) => b && keep(b, "png"), "image/png");
    }

    /** Starts recording the picture and the sound, or stops and keeps what there is. */
    public record(): void {
        if (this._recorder) {
            this._recorder.stop();
            this._recorder = null;
            return;
        }
        const g = this._game;
        const stream = (g.renderer.engine.getRenderingCanvas() as HTMLCanvasElement).captureStream(60);
        const sound = g.audio.tap();
        if (sound) for (const t of sound.stream.getAudioTracks()) stream.addTrack(t);
        const type = ["video/mp4;codecs=avc1.640033,mp4a.40.2", "video/webm;codecs=vp9,opus", "video/webm"].find((t) => MediaRecorder.isTypeSupported(t))!;
        const parts: Blob[] = [];
        const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 40_000_000, audioBitsPerSecond: 256_000 });
        rec.ondataavailable = (e) => parts.push(e.data);
        rec.onstop = () => keep(new Blob(parts, { type }), type.includes("mp4") ? "mp4" : "webm");
        rec.start();
        this._recorder = rec;
    }
}

function keep(b: Blob, ext: string): void {
    const url = URL.createObjectURL(b);
    h("a", { href: url, download: `podium-party-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.${ext}` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

const KEYS = {
    F2: (c: Capture) => c.record(),
    F6: (c: Capture) => c.nextView(),
    F7: (c: Capture) => c.slower(-1),
    F8: (c: Capture) => c.slower(1),
    F9: (c: Capture) => (c.clean = !c.clean),
    F10: (c: Capture) => c.still(),
};
