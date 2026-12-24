import mark from "../ui/wordmark.svg";
import { PALETTE } from "../engine/look";
import { platform } from "../platform";
import { loopPoints } from "../ui/replay";
import { FONT_BODY, FONT_DISPLAY } from "../world/paint";
import type { Game } from "./game";
import { withLength } from "./webm";
import { loud, shown, t } from "../text/t";

/** What is asked for, best first: the kind everything opens, then the kind every machine can make. */
const KINDS = ["video/mp4;codecs=avc1.640028,mp4a.40.2", "video/mp4;codecs=avc1.640028,opus", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];

const W = 1280;
const H = 720;
/** Seconds the front and the back of the film stay up, and how long the stripe takes to cross. */
const OPEN = 1.2;
const CLOSE = 1.9;
const SWEEP = 0.34;
const LEAN = 150;
const BAND = 24;

const ease = (k: number) => k * k * (3 - 2 * k);

/**
 * A replay, or the whole highlight reel, as a video to keep and send to the person who fell over.
 *
 * The picture is filmed as it plays, onto a sheet of its own: the game's picture cut to 16:9, with
 * the broadcast's graphics and the title printed on it again (the ones on screen are part of the
 * page, which nothing can film). The sheet is what the player watches while it is made, so what
 * they see is what they get. The game's own sound goes with it, whatever the volume is set to.
 */
export class Film {
    /** Can this machine make one at all? */
    public static readonly kind = typeof MediaRecorder === "undefined" || !("captureStream" in HTMLCanvasElement.prototype) ? undefined : KINDS.find((k) => MediaRecorder.isTypeSupported(k));

    /** The film is running. */
    public rolling = false;
    /** The player said stop: nothing is to be kept. */
    public stopped = false;

    private _ctx!: CanvasRenderingContext2D;
    private _logo: HTMLImageElement | null = null;
    private _rec: MediaRecorder | null = null;
    private _title = "";
    /** The stripe: 0 off to the left, 1 across everything, 2 gone to the right. */
    private _sweep = 1;
    private _card = 0;
    private _closing = -1;
    private _length = 0;
    private _onOpen: (() => void) | null = null;
    private _onClosed: (() => void) | null = null;

    constructor(private readonly _game: Game) {}

    /**
     * Films whatever `play` puts on the screen, with a name for the file and a title for the cards. Resolves with where it was put, or null if the
     * player stopped it. Throws if it could not be made.
     */
    public async shoot(name: string, title: string, play: () => Promise<void>): Promise<string | null> {
        const g = this._game;
        const kind = Film.kind;
        if (this.rolling || !kind) return null;
        const sheet = document.createElement("canvas");
        sheet.width = W;
        sheet.height = H;
        this._ctx = sheet.getContext("2d", { alpha: false })!;
        if (!this._logo) {
            const img = new Image();
            img.src = mark;
            await img.decode();
            this._logo = img;
        }
        this._title = title;
        this._sweep = 1;
        this._card = this._length = 0;
        this._closing = -1;
        this.stopped = false;
        const frame = g.ui.film(sheet);
        const stream = sheet.captureStream(60);
        const sound = g.audio.tap(true);
        if (sound) for (const t of sound.stream.getAudioTracks()) stream.addTrack(t);
        const parts: Blob[] = [];
        const rec = new MediaRecorder(stream, { mimeType: kind, videoBitsPerSecond: 8_000_000, audioBitsPerSecond: 160_000 });
        const ended = new Promise<void>((done, fail) => {
            rec.ondataavailable = (e) => e.data.size && parts.push(e.data);
            rec.onstop = () => done();
            rec.onerror = (e) => fail((e as ErrorEvent).error ?? new Error("the recorder stopped"));
        });
        // (whoever is waiting for the end of it may not be waiting yet)
        ended.catch(() => {});
        const stop = () => {
            const { input } = g;
            if (this._closing < 0 && (input.pressed("back") || input.pressed("pause"))) {
                this.stopped = true;
                g.replay.endNow();
            }
        };
        g.frameHooks.add(stop);
        // out of sight nothing is drawn, so nothing is filmed
        const hidden = () => (document.hidden ? rec.state === "recording" && rec.pause() : rec.state === "paused" && rec.resume());
        document.addEventListener("visibilitychange", hidden);
        this.rolling = true;
        this._paint();
        try {
            rec.start(1000);
            this._rec = rec;
            await new Promise<void>((done) => (this._onOpen = done));
            if (!this.stopped) await play();
            if (!this.stopped) {
                await new Promise<void>((done) => {
                    this._onClosed = done;
                    this._closing = 0;
                });
            }
            if (rec.state !== "inactive") rec.stop();
            await ended;
            if (this.stopped) return null;
            const ext = kind.includes("mp4") ? "mp4" : "webm";
            let film = new Blob(parts, { type: kind.split(";")[0] });
            if (ext === "webm") film = await withLength(film, this._length);
            // not to be translated
            return await platform.keepFilm(film, `Podium Party ${name.replace(/[^\p{L}\p{N} .-]/gu, "")} ${stamp()}.${ext}`);
        } finally {
            this.rolling = false;
            this._rec = this._onOpen = this._onClosed = null;
            if (rec.state !== "inactive") rec.stop();
            for (const t of stream.getTracks()) t.stop();
            sound?.off();
            g.frameHooks.delete(stop);
            document.removeEventListener("visibilitychange", hidden);
            frame.remove();
        }
    }

    /** After every picture the game draws, while the buffer still has it. */
    public frame(dt: number): void {
        const g = this._game;
        const rec = this._rec;
        if (!rec) return;
        this._length += dt;
        this._card += dt;
        const on = g.replay.graphics;
        const covered = this._closing >= 0 || !on || on.now.leaving || g.ui.wiping;
        if (covered && this._sweep >= 2) this._sweep = 0;
        // (all the way across once it has set off, whatever has changed since)
        if (this._sweep < 1) this._sweep = Math.min(1, this._sweep + dt / SWEEP);
        else if (!covered || this._sweep > 1) this._sweep = Math.min(2, this._sweep + dt / SWEEP);
        this._paint();
        if (this._card > OPEN || this.stopped) this._onOpen?.();
        if (this._closing >= 0 && (this._closing += dt) > CLOSE) this._onClosed?.();
    }

    private _paint(): void {
        const c = this._ctx;
        const g = this._game;
        if (this._sweep !== 1) {
            const from = g.renderer.engine.getRenderingCanvas()!;
            const cut = Math.max(W / from.width, H / from.height);
            c.drawImage(from, (W - from.width * cut) / 2, (H - from.height * cut) / 2, from.width * cut, from.height * cut);
            const now = g.replay.graphics?.now;
            if (now) this._graphics(now);
        }
        if (this._sweep < 2) this._stripe();
    }

    /** The replay's graphics, set again in the film's own size. */
    private _graphics(now: NonNullable<Game["replay"]["graphics"]>["now"]): void {
        const c = this._ctx;
        // chalk, and its bits of tape
        for (const k of now.chalks) {
            const cut = Math.max(W / k.w, H / k.h);
            const at = (x: number, y: number): [number, number] => [(x - k.w / 2) * cut + W / 2, (y - k.h / 2) * cut + H / 2];
            const pts = loopPoints(k);
            const n = Math.max(2, Math.round(pts.length * ease(k.draw)));
            c.globalAlpha = k.alpha;
            c.lineCap = c.lineJoin = "round";
            for (const [w, col] of [[11, PALETTE.ink], [5, PALETTE.paper]] as const) {
                c.lineWidth = w;
                c.strokeStyle = col;
                c.beginPath();
                for (let i = 0; i < n; i++) c.lineTo(...at(...pts[i]));
                c.stroke();
            }
            if (k.draw > 0.7) {
                const rx = k.rx ?? k.ry * 0.72;
                const left = k.cx > k.w * 0.62;
                const [x, y] = at(left ? k.cx - rx - 14 : k.cx + rx + 14, Math.max(k.h * 0.12, k.cy - k.ry * 0.95));
                c.font = `italic 800 27px ${FONT_DISPLAY}`;
                const w = c.measureText(k.label).width + 30;
                c.save();
                c.translate(x, y + 20);
                c.rotate((left ? 2.5 : -2.5) * (Math.PI / 180));
                c.fillStyle = PALETTE.ink;
                c.fillRect((left ? -w : 0) - 3, -23, w + 6, 46);
                c.fillStyle = PALETTE.butter;
                c.fillRect(left ? -w : 0, -20, w, 40);
                this._word(k.label, (left ? -w : 0) + 15, 9, 27, PALETTE.ink);
                c.restore();
            }
            c.globalAlpha = 1;
        }
        // the corner bug, with the speed
        const bug = loud(now.bug);
        c.font = `italic 800 34px ${FONT_DISPLAY}`;
        const bw = c.measureText(bug).width + 100;
        c.font = `700 22px ${FONT_DISPLAY}`;
        const rate = now.rate < 0.97 ? `${t("SLOW-MO")} ${shown(now.rate.toFixed(2))}×` : "";
        const rw = rate ? 156 : 0;
        this._plate(36, 32, bw + rw, 54, PALETTE.vermilion);
        for (const [i, x] of [66, 90].entries()) this._reel(x, 59, 11, this._length * (i ? -2 : 2));
        this._word(bug, 112, 71, 34, PALETTE.paper);
        if (rate) {
            this._box(36 + bw - 6, 41, 144, 36, PALETTE.butter);
            c.fillStyle = PALETTE.ink;
            c.textAlign = "center";
            c.font = `700 22px ${FONT_DISPLAY}`;
            c.fillText(rate, 36 + bw + 66, 67);
            c.textAlign = "left";
        }
        // the title, where a channel would put its own
        c.drawImage(this._logo!, W - 40 - 158, 26, 158, 158 * (this._logo!.height / this._logo!.width));
        // the caption
        c.font = `italic 900 40px ${FONT_DISPLAY}`;
        const title = loud(now.title);
        const tw = c.measureText(title).width;
        c.font = `600 23px ${FONT_BODY}`;
        const sub = this._fit(now.sub, 760);
        const cw = Math.max(tw, c.measureText(sub).width) + 64;
        const top = sub ? H - 142 : H - 112;
        this._box(36, top, cw, H - 36 - top, PALETTE.paper);
        this._bands(36, top, 14, H - 36 - top);
        this._word(title, 70, top + 46, 40, PALETTE.ink, 900);
        c.fillStyle = PALETTE.ink;
        c.font = `600 23px ${FONT_BODY}`;
        if (sub) c.fillText(sub, 70, top + 82);
        // how far along
        c.fillStyle = `${PALETTE.ink}aa`;
        c.fillRect(0, H - 9, W, 9);
        c.fillStyle = PALETTE.vermilion;
        c.fillRect(0, H - 9, W * now.progress, 9);
    }

    /** The title card, coming or going behind the five bands. */
    private _stripe(): void {
        const c = this._ctx;
        const k = this._sweep;
        const n = PALETTE.stripe.length;
        const wide = W + LEAN + n * BAND;
        const right = k < 1 ? -LEAN + wide * ease(k) : wide;
        const left = k > 1 ? -LEAN - n * BAND + (wide + LEAN) * ease(k - 1) : -LEAN - n * BAND;
        const slab = (x0: number, x1: number, col: string) => {
            c.fillStyle = col;
            c.beginPath();
            c.moveTo(x0 + LEAN, 0);
            c.lineTo(x1 + LEAN, 0);
            c.lineTo(x1, H);
            c.lineTo(x0, H);
            c.fill();
        };
        for (let i = 0; i < n; i++) {
            if (k < 1) slab(right - (i + 1) * BAND, right - i * BAND + 1, PALETTE.stripe[i]);
            if (k > 1) slab(left + i * BAND, left + (i + 1) * BAND + 1, PALETTE.stripe[i]);
        }
        c.save();
        c.beginPath();
        const [a, b] = [k > 1 ? left + n * BAND : left, k < 1 ? right - n * BAND : right];
        c.moveTo(a + LEAN, 0);
        c.lineTo(b + LEAN, 0);
        c.lineTo(b, H);
        c.lineTo(a, H);
        c.clip();
        c.fillStyle = PALETTE.ink;
        c.fillRect(0, 0, W, H);
        // the sun behind the name, as on the posters
        c.fillStyle = PALETTE.indigo;
        c.globalAlpha = 0.34;
        for (let i = 0; i < 24; i += 2) {
            const [a0, a1] = [i, i + 1].map((n) => ((n + this._length * 0.35) * Math.PI) / 12);
            c.beginPath();
            c.moveTo(W / 2, H / 2 - 40);
            c.lineTo(W / 2 + Math.cos(a0) * W, H / 2 - 40 + Math.sin(a0) * W);
            c.lineTo(W / 2 + Math.cos(a1) * W, H / 2 - 40 + Math.sin(a1) * W);
            c.fill();
        }
        c.globalAlpha = 1;
        const logo = this._logo!;
        const lw = 560;
        const lh = lw * (logo.height / logo.width);
        c.drawImage(logo, (W - lw) / 2, H / 2 - lh * 0.62, lw, lh);
        c.textAlign = "center";
        // (the game’s name: not to be translated)
        this._word("SUMMER GAMES", W / 2, H / 2 + lh * 0.38 + 48, 44, PALETTE.butter);
        this._word(this._title, W / 2, H / 2 + lh * 0.38 + 96, 34, PALETTE.paper);
        c.textAlign = "left";
        this._bands(0, H - 30, W, 30, true);
        c.restore();
    }

    private _word(text: string, x: number, y: number, size: number, col: string, weight = 800): void {
        const c = this._ctx;
        c.font = `italic ${weight} ${size}px ${FONT_DISPLAY}`;
        c.fillStyle = col;
        c.fillText(text, x, y);
    }

    /** As much of a line as there is room for. */
    private _fit(text: string, w: number): string {
        const c = this._ctx;
        if (c.measureText(text).width <= w) return text;
        let t = text;
        while (t.length > 8 && c.measureText(`${t}…`).width > w) t = t.slice(0, t.lastIndexOf(" ") > 8 ? t.lastIndexOf(" ") : -1);
        return `${t.replace(/[.,;:]$/, "")}…`;
    }

    private _box(x: number, y: number, w: number, h: number, col: string): void {
        const c = this._ctx;
        c.fillStyle = PALETTE.ink;
        c.fillRect(x - 3, y - 3, w + 6, h + 6);
        c.fillStyle = col;
        c.fillRect(x, y, w, h);
    }

    private _plate(x: number, y: number, w: number, h: number, col: string): void {
        const c = this._ctx;
        for (const [grow, fill] of [[4, PALETTE.ink], [0, col]] as const) {
            c.fillStyle = fill;
            c.beginPath();
            c.moveTo(x - grow, y - grow);
            c.lineTo(x + w + 14 + grow, y - grow);
            c.lineTo(x + w + grow, y + h + grow);
            c.lineTo(x - grow, y + h + grow);
            c.fill();
        }
    }

    private _reel(x: number, y: number, r: number, turn: number): void {
        const c = this._ctx;
        c.fillStyle = PALETTE.paper;
        c.beginPath();
        c.arc(x, y, r, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = PALETTE.vermilion;
        for (let i = 0; i < 3; i++) {
            const a = turn + (i * Math.PI * 2) / 3;
            c.beginPath();
            c.arc(x + Math.cos(a) * r * 0.52, y + Math.sin(a) * r * 0.52, r * 0.24, 0, Math.PI * 2);
            c.fill();
        }
    }

    private _bands(x: number, y: number, w: number, h: number, flat = false): void {
        const n = PALETTE.stripe.length;
        for (let i = 0; i < n; i++) {
            this._ctx.fillStyle = PALETTE.stripe[i];
            this._ctx.fillRect(x, y + (i * h) / n, w, h / n + (flat ? 0 : 0.5));
        }
    }
}

function stamp(): string {
    const d = new Date();
    const two = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}.${two(d.getMinutes())}.${two(d.getSeconds())}`;
}
