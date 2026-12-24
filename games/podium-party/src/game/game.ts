import { hands } from "./hands";
import { query } from "../debug";
import { Matrix, Vector3 } from "../engine/babylon";
import { Athlete } from "../characters/athlete";
import { randomAppearance, rng } from "../characters/appearance";
import { AudioSystem } from "../core/audio";
import { CameraDirector } from "../core/camera";
import { FX } from "../core/fx";
import { Controls, Input, SEATS, type Channel, type Seat } from "../core/input";
import { Rumble, type Pulse } from "../core/rumble";
import { HALL_SUN, Renderer, SUN } from "../core/renderer";
import { Cap, Pace } from "../core/pace";
import { deal } from "../core/chance";
import { Glide, settle, TICK, Ticker } from "../core/ticks";
import { createEvent, halfTime, water } from "../events/registry";
import { EventAborted, type Stage } from "../events/stage";
import { Hud, UI } from "../ui/ui";
import { ShowtimePrimer } from "../ui/primer";
import { learnKeys, setPadFamily, useGlyphs } from "../ui/glyphs";
import { keepNames, setTapping, shown, t, tr, visitor } from "../text/t";
import { setTextSize } from "../ui/scale";
import { seatColumn, shoutColumn } from "../ui/tone";
import { platform } from "../platform";
import * as Screens from "../ui/screens";
import { partyHub } from "../ui/partyNight";
import { REQUESTS } from "../core/band";
import { BROADCASTS, PALETTE } from "../engine/look";
import { Sky } from "../world/sky";
import { Stadium } from "../world/stadium";
import { loadFonts } from "../world/paint";
import { MoodDirector, type MoodName } from "../world/mood";
import type { Pool } from "../world/pool";
import { Crowd, HANDOUTS } from "../world/crowd";
import { hangSamples } from "../world/samples";
import { Attract, type AttractMode } from "./attract";
import type { Bill, Ceremony } from "./ceremony";
import { medallists } from "./team";
import { Film } from "./film";
import { HighlightReel } from "./reel";
import { Championship } from "./championship";
import type { PartyNight } from "./partyNight";
import { lastName, NATIONS, nationByCode, randomName, shortName, UNNAMED, type Nation } from "./nations";
import { pickRivals, prepareFieldFor, rivalCompetitor, RIVALS } from "./rivals";
import { Save, type Settings } from "./save";
import { Machine, type MachineData } from "./machine";
import { ErrorLog } from "./log";
import { Honours } from "./honours";
import { present } from "./presence";
import { Hype } from "./hype";
import { Replay } from "./replay";
import { Evening } from "./evening";
import { Commentary, STORIES, type Story } from "./commentary";
import type { House } from "./season/house";
import type { Ghost } from "./ghosts";
import { EVENT_INFOS, HALF_TIME, stageInfo, type Competitor, type Difficulty, type EventId, type EventOutcome, type ShowOutcome, type StageId } from "./types";

export type Venue = "stadium" | "pool";

/** How an event is run, and where each way out of it leads. */
export interface EventOptions {
    /** the hour and the weather (default: the session's, or the Games' own programme) */
    time?: MoodName;
    rain?: boolean;
    /** after "Quit event" (default: the Summer Games schedule, or Quick Play) */
    onQuit?: () => void;
    /** starts this event again from the top: the pause menu offers it, and so does a breakdown */
    again?: () => void;
    /** after a breakdown, where quitting would have cost something (default: as onQuit) */
    onBroken?: () => void;
    /** the very first race anybody runs (events/debut.ts) */
    debut?: boolean;
    /** the luck of the draw: the same number is the same wind, the same rivals, the same slips */
    luck?: number;
    /** what is different about the rules tonight (the Season, the daily) */
    house?: House;
    /** one of a string of events: the crowd stays warm, and the reel is being cut */
    running?: boolean;
    /** another day's race in the next lane (events/ghost.ts); the field has to leave it room */
    ghost?: Ghost | null;
}

const SEAT_NAMES = ["", tr("Player One"), tr("Player Two"), tr("Player Three"), tr("Player Four")];

/** A stable three-digit bib number for a competitor. */
export function bibNumber(c: Competitor): string {
    let h = 7;
    for (const ch of c.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return String(100 + (h % 800));
}

/** A finger is the main way of pointing here. */
const TOUCH = matchMedia("(pointer: coarse)");

/** This long without a frame, in milliseconds, and the computer must have been asleep. */
const ASLEEP = 5000;

export class Game {
    public readonly renderer: Renderer;
    public readonly input = new Input();
    public readonly rumble = new Rumble(this.input);
    public readonly audio = new AudioSystem();
    /** This computer's own settings: the window, the picture, how late it all arrives. */
    public readonly machine: Machine;
    /** What has gone wrong on this machine. It stays here until the player copies it out. */
    public readonly log = new ErrorLog(platform.store);
    public readonly honours: Honours;
    public readonly ui: UI;
    public readonly cam: CameraDirector;
    public readonly fx: FX;
    public readonly hype: Hype;
    public readonly commentary: Commentary;
    public readonly replay: Replay;
    /** The best moments of the Summer Games so far, for the closing highlight reel. */
    public readonly reel = new HighlightReel();
    /** Makes a video of a replay, or of the whole reel. */
    public readonly film = new Film(this);
    public sky!: Sky;
    public mood!: MoodDirector;
    public stadium!: Stadium;
    public pool: Pool | null = null;
    public venue: Venue = "stadium";
    public championship: Championship | null = null;
    /** The party night in progress. */
    public partyNight: PartyNight | null = null;
    /** The one before: the next one draws something else. */
    public lastNight: PartyNight | null = null;
    private _lastNight = -1;

    public get sessionTime(): MoodName {
        return this.save.data.settings.time;
    }

    public setSessionTime(time: MoodName): void {
        this.save.data.settings.time = time;
        this.save.write();
        this.mood.set(time, 0.7);
    }

    public get sessionRain(): boolean {
        return this.save.data.settings.rain;
    }

    public setSessionRain(rain: boolean): void {
        this.save.data.settings.rain = rain;
        this.save.write();
        this.mood.set(this.mood.current, 0.9, rain);
    }

    /** It is raining on the event being played: the track is slick and the crowd is louder for it. */
    public wet = false;

    /** Is an event run in the rain? The Games have a forecast; Quick Play asks. The pool has a roof. */
    public rainOn(id: EventId): boolean {
        if (EVENT_INFOS[id].venue !== "stadium") return false;
        return this.championship ? this.championship.showers.includes(id) : this.partyNight ? this.partyNight.shower === id : this.sessionRain;
    }

    /** Events in the championship advance through a single tournament day. */
    public get eventTime(): MoodName {
        const on = this.championship ?? this.partyNight;
        return on?.timeOf(on.index) ?? this.sessionTime;
    }

    /** Playing through a running order (the Games, a party night): the crowd stays warm and the reel is being cut. */
    public get onProgramme(): boolean {
        return !!(this.championship ?? this.partyNight) || !!this._options.running;
    }

    private _syncLights(): void {
        const night = this.mood.night;
        if (night === this._lastNight) return;
        this._lastNight = night;
        this.stadium.setNight(night);
        this.stadium.crowd.setNight(night);
        this.pool?.setNight(night);
        this.pool?.crowd.setNight(night);
        this.audio.setNight(night);
    }

    /** The game is playing itself: whoever wants it to stop calls this, and nothing pauses it. */
    public unattended: (() => void) | null = null;
    /** Straight into the event: without the card that waits for a button, or without the introductions either. */
    public brisk: false | "card" | "all" = false;
    /** Told about every picture: how long since the last, and how much of that was the game's own work (ms). */
    public onFrame: ((took: number, work: number) => void) | null = null;
    /** How fast the world is shown (capture mode slows it down; the ticks in it are the same). */
    public rate = 1;
    /** When the title could first be seen (ms since the page began). */
    public readyAt = 0;

    /** Real (unscaled) duration of the current frame. */
    public realDt = 0;
    /** Current simulation time scale (slow motion < 1). */
    public timeScale = 1;
    /**
     * Whole simulation steps per frame (1 = normal). Field events raise it while the player
     * fast-forwards a rival's attempt; slow motion and physics stay exactly as they would be.
     */
    public fastForward = 1;
    private _timeTarget = 1;
    private _slowTimer = 0;
    private readonly _athletes = new Map<string, Athlete>();
    private _options: EventOptions = {};
    /** the crowd as it stood before this event: an abandoned attempt neither earns nor costs any of it */
    private _crowdBefore: number[] = [];
    private _event: Stage<unknown> | null = null;
    /** built, and not yet begun */
    private _staged: Stage<unknown> | null = null;
    private _ceremony: Ceremony | null = null;
    private _attract: Attract | null = null;
    private _paused = false;
    /** SHOWTIME being introduced for the first time: the world holds still behind the card. */
    private _primer: { card: ShowtimePrimer; done: (called: boolean) => void } | null = null;
    private _menuActive = true;
    private _last = performance.now();
    /** The same by the clock on the wall, which goes on while a computer is asleep; the other one may not. */
    private _seen = Date.now();
    /** The event that was being run at the last frame. */
    private _under: Game["_event"] = null;
    private _clock = 0;
    /** Callbacks run every frame inside the loop (before input flags are cleared). */
    public readonly frameHooks = new Set<(dt: number) => void>();

    public readonly pace = new Pace();

    /** The longest step one displayed frame may take (test builds can raise it: ?maxdt=0.25). */
    private readonly _maxDt = __PP_DEBUG__ ? parseFloat(query("maxdt") ?? "0.1") : 0.1;

    constructor(canvas: HTMLCanvasElement, public readonly save: Save) {
        this.machine = new Machine(platform.store, save.display);
        const s = this.machine.data;
        // (what people have called themselves stays as they wrote it)
        for (const { name } of RIVALS) visitor(name, shortName(name), lastName(name));
        keepNames(() => [save.data.profile, save.data.profile2, save.data.profile3, save.data.profile4].map((p) => p.name).filter((n) => !UNNAMED.includes(n)));
        if (__PP_DEBUG__ && query("quality") === "low") {
            Object.assign(s, { preset: "custom", post: false, lens: false, shadows: false, crowd: "simple", edges: 4, resolution: 0.5 } satisfies Partial<MachineData>);
        }
        Crowd.simple = s.crowd === "simple";
        Athlete.hulls = !s.post;
        this.renderer = new Renderer(canvas, s);
        this.ui = new UI(this.input, this.audio);
        this.cam = new CameraDirector(this.renderer.camera);
        this.fx = new FX(this.renderer.scene);
        this.hype = new Hype(this);
        this.honours = new Honours(this);
        this.commentary = new Commentary(this);
        this.replay = new Replay(this);
        useGlyphs(this.input);
        this.audio.onCue = (cue) => this.save.data.settings.soundCues && this._event && this.hud.soundCue(cue);
        this._applyPlayer(this.save.data.settings);
        this.input.onAnyPress = () => this.audio.unlock();
        if (__PP_DEBUG__) {
            const bot = Number(query("bot") ?? 0);
            this.input.bot = bot > 0;
            this.input.botSeats = Math.max(1, bot);
        }
        this.ui.hud.onPause = () => this.pause();
        window.addEventListener("pointerdown", () => this.audio.unlock());
        this._catchStrays();
        // the event waits when nobody can be playing it
        document.addEventListener("visibilitychange", () => {
            if (document.hidden) this.pause();
        });
        window.addEventListener("focus", () => learnKeys());
        window.addEventListener("blur", () => {
            if (this.save.data.settings.pauseOnBlur) this.pause();
        });
        // Steam has opened something over the game: whoever did it cannot see the track
        platform.onOverlay = (open) => {
            if (open) this.pause();
        };
        platform.onWindow = (mode) => {
            document.documentElement.dataset.window = mode;
            if (this.machine.data.window === mode) return;
            this.machine.data.window = mode;
            this.machine.write();
        };
        platform.store.onFailed = () => this.save.couldNotWrite();
        // not to be translated
        this.log.describe = () => ({ ...platform.about, Graphics: this.renderer.describe(), Window: `${innerWidth} by ${innerHeight}, ${platform.window}` });
        document.documentElement.dataset.window = platform.window;
        this.input.onPadLost = (seat) => this.pause(this.party ? t("Player {n}’s pad has gone. Plug it back in and press any button, or carry on without it.", { n: seat }) : t("The pad has gone. Plug it back in and press any button, or carry on without it."));
    }

    public get hud(): Hud {
        return this.ui.hud;
    }

    public get scene() {
        return this.renderer.scene;
    }

    // ------------------------------------------------------------------ boot
    public async boot(progress: (p: number, tip: string) => void): Promise<void> {
        const step = () => new Promise((r) => setTimeout(r, 16));
        progress(0.05, t("Setting the type"));
        await loadFonts();
        progress(0.1, t("Rolling out the track"));
        await step();
        this.sky = new Sky(this.scene, this.renderer.sunDir);
        this.mood = new MoodDirector(this.scene, this.sky, () => this.renderer.print);
        progress(0.25, t("Raising the stands"));
        await step();
        this.stadium = new Stadium(this.scene);
        if (__PP_DEBUG__ && query("crowd") === "0") this.stadium.crowd.visible = false;
        for (const m of this.stadium.shadowCasters) this.renderer.addShadowCaster(m);
        this._bakeShade();
        progress(0.55, t("Letting the crowd in"));
        await step();
        progress(0.7, t("Athletes warming up"));
        await step();
        this.applyStudio();
        this._attract = new Attract(this);
        this._attract.enter();
        progress(0.9, t("Mixing the inks"));
        this.fx.rehearse();
        this.stadium.marks.rehearse();
        hangSamples(this.scene);
        await this.scene.whenReadyAsync();
        await this.renderer.ready(20000);
        // the first time here, and nothing carried over from another version: find out what this machine can do
        if (this.machine.fresh && !this.save.display && !this.manualTime) {
            progress(0.95, t("Checking the light"));
            await step();
            await this._firstLook();
        }
        progress(1, t("Gates open"));
        const engine = this.renderer.engine;
        engine.onContextLostObservable.add(() => (this._dark = true));
        engine.onContextRestoredObservable.add(() => (this._dark = false));
        requestAnimationFrame(this._frame);
        Screens.title(this);
        this.readyAt = performance.now();
    }

    /** Draws the title a few times at one preset or two, and starts with the one that suits. */
    private async _firstLook(): Promise<void> {
        try {
            const { pickPreset, tryPreset } = await import("./measure");
            await this.step(1 / 60);
            const picked = await pickPreset((p) => tryPreset(this, p), platform.services?.deck);
            this.machine.use(picked);
            this.machine.data.picked = picked;
        } catch (e) {
            this.machine.use("high");
            this.log.report("The first measurement", e);
        }
        this.applyMachine();
        await this.renderer.ready(20000);
    }

    // ------------------------------------------------------------------ main loop
    private readonly _cap = new Cap();
    private readonly _ticker = new Ticker();
    private readonly _glide = new Glide();
    /** The graphics driver has taken its context away (it gives it back). */
    private _dark = false;

    /** Every refresh of the screen; `now` is the moment it is drawn for, on the clock presses are stamped with. */
    private readonly _frame = (now: number): void => {
        requestAnimationFrame(this._frame);
        const wall = Date.now();
        const away = wall - this._seen;
        this._seen = wall;
        // (building an event can take a slow computer as long: only one that was already under way counts)
        const under = this._event && this._event.age > 1 ? this._event : null;
        if (away > ASLEEP && under && under === this._under && !this.manualTime) this._wake();
        this._under = under;
        if (this.manualTime || this._dark) {
            this._last = now;
            return;
        }
        // a frame cap sits out the refreshes it does not need
        const cap = this.machine.data.cap;
        if (!this._cap.open(now, cap)) return;
        const took = Math.max(0, now - this._last);
        this._last = now;
        if (this.onFrame) {
            const began = performance.now();
            void this._draw(Math.min(this._maxDt, took / 1000), now).then(() => this.onFrame?.(took, performance.now() - began));
            return;
        }
        if (this.pace.frame(took, cap)) this._applyPace();
        void this._draw(Math.min(this._maxDt, took / 1000), now);
    };

    /** The computer has been asleep in the middle of something. Nobody opens a lid with their feet on the beat. */
    private _wake(): void {
        this.input.releaseAll();
        this.audio.unlock();
        if (!this._paused) this.pause(t("Welcome back. Everybody waited."));
    }

    /** One frame: the ticks it is worth, then the picture. (All of it before the browser gets a turn.) */
    private async _draw(realDt: number, now: number): Promise<void> {
        const engine = this.renderer.engine;
        engine.beginFrame();
        // an error that got out of here would be an error nobody hears of
        try {
            await this._run(realDt, now);
            this.scene.render();
            this.film.frame(realDt);
            this._badFrames = 0;
        } catch (e) {
            this._frameBroke(e);
        }
        this._glide.back();
        engine.endFrame();
    }

    /**
     * Debug/testing (?manual=1): the render loop stops advancing time and tests step the
     * simulation deterministically with `advance(seconds)` before taking a screenshot.
     */
    public manualTime = __PP_DEBUG__ && query("manual") === "1";

    /** One frame of the whole game, but for drawing it. The harnesses and the capture tools call it. */
    public async step(dt: number): Promise<void> {
        try {
            await this._run(dt);
            this._badFrames = 0;
        } catch (e) {
            this._frameBroke(e);
        }
        this._glide.back();
    }

    /**
     * Plays `realDt` seconds and arranges the picture. `now` is the moment the frame is for, so that
     * every press goes to its own tick; without it whatever has been pressed belongs to the first.
     */
    private async _run(took: number, now?: number): Promise<void> {
        const realDt = took * this.rate;
        const ticker = this._ticker;
        const n = ticker.due(realDt);
        this.input.pollPads();
        for (let i = 0; i < n; i++) {
            /** how long ago this tick happened, seen from the picture about to be drawn */
            const ago = ticker.owed + (n - 1 - i) * TICK;
            this.audio.ago = now === undefined ? 0 : ago;
            this.cam.mark();
            if (i === n - 1) this._markGlide();
            this._tick(TICK, now === undefined ? Infinity : now - ago * 1000);
            await settle();
        }
        this.audio.ago = 0;
        const share = this._still || this._hitStop > 0 ? 0 : ticker.owed / TICK;
        this._glide.lead(share);
        this.cam.share = share;
        this._show(realDt);
    }

    /** Everything that moves fast enough for a tick to show. */
    private _markGlide(): void {
        const g = this._glide;
        g.begin();
        for (const a of this._athletes.values()) if (a.visible) g.mark(a.root, 0.25);
        if (this._event) for (const p of this._event.flying) g.mark(p, 1.2);
        g.end();
    }

    /** One tick: everything that decides what happens. */
    private _tick(realDt: number, wall: number): void {
        const speed = this.speed;
        /** what this tick is worth to an event played at a gentler speed */
        const live = realDt * speed;
        this.realDt = live;
        this._clock += realDt;
        this.input.poll(this._clock, wall);

        // hit-stop: the world holds for a few frames (slow motion's easing and timer with it, so a
        // frozen frame never changes what happens next), the camera and UI keep living
        const held = this._hitStop > 0 && !this._still;
        if (!held) {
            // slow motion easing
            if (this._slowTimer > 0) {
                this._slowTimer -= realDt;
                if (this._slowTimer <= 0) this._timeTarget = 1;
            }
            this.timeScale += (this._timeTarget - this.timeScale) * (1 - Math.exp(-realDt * 8));
            if (Math.abs(this.timeScale - this._timeTarget) < 0.002) this.timeScale = this._timeTarget;
        }
        if (__PP_DEBUG__) hands.rate = this.timeScale * this.speed;
        let dt = this._still ? 0 : live * this.timeScale;
        if (held) {
            this._hitStop -= realDt;
            dt = 0;
        }
        this.fx.setTimeScale(this._still ? 0 : this.timeScale * speed);
        if (this._event?.canPause && !this._paused) this._noteAssists(this._event);
        this._sinceFlash += realDt;
        this.fx.update(this._hitStop > 0 || this._still ? 0 : realDt);
        this.ui.hud.tick(realDt);
        this.honours.update(realDt);

        if (this.unattended && (this.input.pressed("pause") || this.input.pressed("back"))) {
            this.unattended();
        } else if (this._event?.canPause && !this._paused && (this.input.pressed("pause") || (this.input.pressed("back") && this.input.lastDevice !== "gamepad"))) {
            this.pause();
        } else {
            this.ui.update();
        }
        for (const hook of Array.from(this.frameHooks)) hook(realDt);
        // a broadcast replay drives the recorded athletes itself: the event's script is parked
        const replaying = this.replay.playing;
        if (this._primer && !this._paused && this._primer.card.update(realDt)) this._closePrimer();
        this.audio.setPerspective(this.timeScale, this._still, replaying);
        if (replaying && !this._still) this.replay.update(realDt);
        const steps = this._event && !this._still && !replaying ? Math.max(1, Math.round(this.fastForward)) : 1;
        for (let k = 0; k < steps; k++) {
            if (!this._still && !replaying) {
                this._event?.update(dt, live);
                this._ceremony?.update(dt, realDt);
                this._attract?.update(dt, realDt);
            }
            for (const a of this._athletes.values()) if (!(replaying && this.replay.owns(a))) a.update(dt);
            if (!replaying && dt > 0) {
                this._event?.afterPose?.();
                this.replay.capture(dt);
            }
            this.stadium.update(dt);
            // (the Half-time Show has nothing to spend it on)
            if (this._event?.eventId && !replaying) {
                this.hype.update(dt);
                this.audio.setBandHype(this.hype.level / Hype.MAX, this.hype.anyActive);
            }
        }
        this.commentary.update(realDt);
        this._flow = (dt * steps) / realDt;
    }

    /** The badges over the players' heads, once the camera is where it will be drawn from. */
    private _tagPlayers(on: boolean): void {
        const list = on ? (this._event?.tagged() ?? []) : [];
        if (list.length) {
            this.renderer.camera.getViewMatrix(true);
            this.scene.updateTransformMatrix(true);
        }
        this.ui.hud.tag(list.map(({ seat, at }) => ({ seat, ...this.toScreen(at) })));
    }

    /** How fast the world was going at the last tick: 1 as it happens, 0 held. */
    private _flow = 1;

    /** Once a frame: whatever only arranges the picture. Nothing in here may decide anything. */
    private _show(realDt: number): void {
        const replaying = this.replay.playing;
        const dt = realDt * this._flow;
        this.pool?.update(dt);
        this.sky.update(dt);
        this.mood?.update(realDt);
        this._syncLights();
        this.cam.update(this._still ? 0 : realDt * Math.max(1, this.fastForward));
        this.replay.late();
        this._tagPlayers(!replaying && !this._still);
        const print = this.renderer.print;
        if (print) {
            const lens = print.lens;
            if (lens) {
                const live = !!this._event && !replaying;
                const range = Vector3.Distance(this.cam.position, this.cam.target);
                // During live play, the lines to beat, clocks and targets must stay sharp.
                // Reserve a truly shallow focus for portrait shots; the stands only soften.
                lens.focusDistance = live ? Math.max(range, 10.5) : range;
                lens.backdrop = live ? (this._event!.sharp ? 0 : 1.6) : 0.9;
            }
            print.floodlights = this.mood.night;
            print.tick(realDt);
        }
        if (this.venue === "stadium") {
            this.stadium.turf.follow(this.cam.position, this.cam.target, dt, 1 + this.mood.rain * 0.7);
            this.stadium.rainfall.amount = this.mood.rain;
            this.stadium.rainfall.update(replaying ? realDt * this.replay.rate : dt, this.renderer.camera, this.cam.target, this.mood.night);
        }
        this.audio.setRain(this.mood.rain);
        this.renderer.focus.copyFrom(this.cam.target);
        // the stands watch whatever the camera is watching
        (this.venue === "pool" && this.pool ? this.pool.crowd : this.stadium.crowd).lookAt(this.cam.target);
        this.renderer.updateShadows();
        const lens = this.renderer.engine.getRenderHeight() / (2 * Math.tan(this.renderer.camera.fov / 2));
        for (const a of this._athletes.values()) if (a.visible) a.seenAt((lens * a.dims.height) / Math.max(0.3, Vector3.Distance(this.cam.position, a.root.position)));
    }

    /** Camera flashes popping in the stands. */
    public cameraFlashes(count = 40, seconds = 1.5): void {
        const seats = this.venue === "stadium" ? this.stadium.flashSeats : [];
        if (!seats.length) return;
        this.audio.shutters(count, seconds);
        // turned down, a handful of small lights a long way apart
        if (!this.save.data.settings.flashes) {
            count = Math.min(6, Math.ceil(count / 8));
            seconds *= 2;
        }
        for (let i = 0; i < count; i++) {
            this.fx.later(Math.random() * seconds, () => this.fx.burst("flash", seats[(Math.random() * seats.length) | 0], 1, 0.01));
        }
        // the photographers' pit fires off a rattle of its own
        const lenses = this.stadium.photoLenses;
        for (let i = 0; i < Math.ceil(count / 6); i++) {
            this.fx.later(Math.random() * seconds * 0.6, () => this.fx.burst("flash", lenses[(Math.random() * lenses.length) | 0], 1, 0.01));
        }
    }

    private _hitStop = 0;
    /** Seconds since the picture last flashed white. */
    private _sinceFlash = 9;

    /**
     * Game feel for a decisive moment: a few frames of hit-stop, a punch-in of the lens, a jolt
     * of the print plates out of register and (optionally) the sheet flashing to paper.
     * "light" for good timing, "medium" for perfect timing, "heavy" for the big moments.
     */
    public impact(strength: "light" | "medium" | "heavy", opts: { flash?: boolean; stop?: boolean } = {}): void {
        const s = strength === "light" ? 0.35 : strength === "medium" ? 0.65 : 1;
        // (in a party race one runner's perfect landing must not cost the others their beat)
        if (opts.stop !== false && !(this.party && this._event?.together)) this._hitStop = Math.max(this._hitStop, 0.03 + 0.07 * s);
        this.audio.impact(strength);
        const { motion, cameraShake, flashes } = this.save.data.settings;
        if (motion) this.cam.kickFov(-0.06 * s);
        const print = this.renderer.print;
        if (motion && cameraShake) {
            this.cam.shake(0.025 + 0.04 * s, 0.12 + 0.12 * s);
            if (print) print.slip = Math.max(print.slip, 1 + 3.5 * s);
        }
        // the sheet goes to paper twice a second at the very most, however well anybody is playing
        if (print && opts.flash && flashes && this._sinceFlash >= 0.55) {
            print.flash = Math.max(print.flash, 0.35 + 0.3 * s);
            this._sinceFlash = 0;
        }
    }

    // ------------------------------------------------------------------ assists
    /** How fast time runs: the player's own choice when playing alone, never in a party. */
    public get speed(): number {
        return this._event ? (this.party ? 1 : this.save.data.settings.speed) * (this.house.pace ?? 1) : 1;
    }

    /** How far behind the game the picture is that a player is reacting to (game seconds). */
    public get lag(): number {
        return (this.machine.data.displayLag / 1000) * this.timeScale * this.speed;
    }

    /** What is helping, for the results. */
    private _noteAssists(event: Stage<unknown>): void {
        if (this.save.data.settings.timing > 0) event.assists.add(tr("Kinder timing"));
        if (this.save.data.settings.speed < 1 && !this.party) event.assists.add(tr("Slower time"));
        if ((this.house.window ?? 1) > 1 || (this.house.gain ?? 1) > 1 || (this.house.pace ?? 1) < 1) event.assists.add(tr("House rules"));
    }

    /** A pulse to this competitor's pad, if a person with a pad is behind them. */
    public buzz(pulse: Pulse, c: Competitor, scale = 1): void {
        if (c.isPlayer && !this.replay.playing) this.rumble.play(pulse, this.controls(c).channel, scale);
    }

    /**
     * A rhythm cue on the audio clock (zero latency): `ahead` is game time until the beat lands.
     * It is scheduled sample-accurately once it comes inside the audio lookahead, once per `key`.
     */
    public beat(key: string, ahead: number, play: (at: number) => void): void {
        if (this._still || this._hitStop > 0 || this.replay.playing || ahead < 0) return;
        this.audio.cue(key, ahead, this.timeScale * this.speed * Math.max(1, this.fastForward), play);
    }

    /** Holds the frame for `seconds` of real time: the game stops, the picture and the HUD stay live. */
    public freeze(seconds: number): void {
        this._hitStop = Math.max(this._hitStop, seconds);
    }

    /** Slows time for a moment (photo finishes, big landings). It eases in, unless it is there to be played in: then it is slow `now`. */
    public slowMo(scale: number, seconds: number, now = false): void {
        this._timeTarget = scale;
        if (now) this.timeScale = Math.min(this.timeScale, scale);
        this._slowTimer = seconds;
    }

    public setTimeScale(scale: number): void {
        this._timeTarget = scale;
        this._slowTimer = 0;
    }

    // ------------------------------------------------------------------ athletes
    public athleteFor(c: Competitor): Athlete {
        let a = this._athletes.get(c.id);
        if (!a) {
            a = new Athlete(this.scene, c.appearance, `ath-${c.id}`, c.nation.code);
            for (const m of a.meshes) if (m.metadata?.body) this.renderer.addShadowCaster(m);
            this._athletes.set(c.id, a);
        }
        return a;
    }

    /** An athlete who is out there, by id, or the first of them. */
    public athlete(id: string | null): Athlete | undefined {
        return id ? this._athletes.get(id) : Array.from(this._athletes.values()).find((a) => a.visible);
    }

    public disposeAthlete(id: string): void {
        const a = this._athletes.get(id);
        if (!a) return;
        for (const m of a.meshes) this.renderer.removeShadowCaster(m);
        a.dispose();
        this._athletes.delete(id);
    }

    public hideAllAthletes(): void {
        for (const a of this._athletes.values()) {
            a.setVisible(false);
            a.reset();
            a.setKit("track");
        }
    }

    /** Disposes athletes that aren't in `keep`. */
    public pruneAthletes(keep: Set<string>): void {
        for (const id of Array.from(this._athletes.keys())) if (!keep.has(id)) this.disposeAthlete(id);
    }

    /** The programme as it has been asked for: how it is printed, what is played, given out and talked about. */
    public applyStudio(): void {
        const { save } = this;
        const s = save.data.studio;
        const mine = <T extends string>(all: readonly T[], id: string) => ((all as readonly string[]).includes(id) && save.unlocked(id) ? (id as T) : null);
        // (an event that is broadcast some other way has the last word)
        const look = this.house.look ?? mine(BROADCASTS, s.look);
        this.renderer.engine.getRenderingCanvas()!.style.transform = this.house.mirror ? "scaleX(-1)" : "";
        this.renderer.broadcast = look ? BROADCASTS.indexOf(look) + 1 : 0;
        const crowd = mine(HANDOUTS, s.crowd);
        this.stadium.crowd.handOut(crowd);
        this.pool?.crowd.handOut(crowd);
        this.commentary.stories = (Object.keys(STORIES) as Story[]).filter((id) => s.booth.includes(id) && save.unlocked(id));
        const song = mine(REQUESTS, s.song);
        if (song === this.audio.request) return;
        const playing = this.audio.song;
        const front = playing === "menu" || (!!playing && playing === this.audio.request);
        this.audio.request = song;
        if (front) this.audio.playMusic("menu");
    }

    /** The human in a seat, dressed for their nation. */
    public human(seat: Seat): Competitor {
        const p = this.save.profile(seat);
        const nation = nationByCode(p.nation);
        const kit = nation.kit;
        return { id: seat === 1 ? "player" : `player${seat}`, name: shown(p.name || SEAT_NAMES[seat]), nation, appearance: { ...p.appearance, top: kit.top, topAccent: kit.accent, shorts: kit.shorts }, isPlayer: true, skill: 1, playerIndex: seat };
    }

    /** Player 1, whose save this is. */
    public playerCompetitor(): Competitor {
        return this.human(1);
    }

    /** Everyone who is playing, seat by seat. */
    public humans(): Competitor[] {
        return SEATS.slice(0, this.players).map((s) => this.human(s));
    }

    /** The humans and as many rivals as it takes to fill eight places. */
    public makeField(size = 8): Competitor[] {
        const humans = this.humans();
        return [...humans, ...this.makeOpponents(size - humans.length)];
    }

    /** Whose name goes on a seat. */
    public seatProfile(seat: Seat): { name: string; nation: Nation } {
        const p = this.save.profile(seat);
        return { name: shown(p.name) || t("Player {n}", { n: seat }), nation: nationByCode(p.nation) };
    }

    /** What is different about the rules of the event that is on. */
    /** Whoever is in the next lane without being there. */
    public get ghost(): Ghost | null {
        return this._options.ghost ?? null;
    }

    public get house(): House {
        return this._options.house ?? {};
    }

    /** How strong the field is: the player's own choice, unless the programme has decided it. */
    public get difficulty(): Difficulty {
        return this.house.level ?? this.save.data.settings.difficulty;
    }

    /** This is somebody's very first race. */
    public get debut(): boolean {
        return !!this._options.debut;
    }

    /** How many are playing on this screen (1 to 4). */
    public players = 1;
    private _tonight: Evening | null = null;
    /** The running score between the people on the sofa: a new one when their number changes. */
    public get tonight(): Evening {
        if (this._tonight?.players !== this.players) this._tonight = new Evening(this.players);
        return this._tonight;
    }
    /** Somebody new has sat down, or they want to start again. */
    public freshEvening(): void {
        this._tonight = null;
    }
    /** True while more than one is. */
    public get party(): boolean {
        return this.players > 1;
    }
    public set party(on: boolean) {
        this.players = on ? Math.max(2, this.players) : 1;
    }

    /** Where a player's shouts go across the screen (%): the middle when they play alone. */
    public shoutX(c: Competitor): number {
        return shoutColumn(this.players, c.playerIndex);
    }

    /** Where a player's own ribbon, prompt and ring go (%). */
    public columnX(c: Competitor): number {
        return seatColumn(this.players, c.playerIndex);
    }

    private readonly _controls = new Map<Channel, Controls>();

    /** Input for a human competitor: solo players use every key; party players their own set. */
    public controls(c: Competitor): Controls {
        return this.controlsOf(this.party && c.playerIndex ? c.playerIndex : 0);
    }

    public controlsOf(ch: Channel): Controls {
        let ctl = this._controls.get(ch);
        if (!ctl) {
            ctl = new Controls(this.input, ch);
            this._controls.set(ch, ctl);
        }
        return ctl;
    }

    /** Rebuilds the player's athlete (after customising). */
    public refreshPlayer(which: Seat = 1): void {
        this.disposeAthlete(this.human(which).id);
    }

    public makeOpponents(count: number, seed = Math.floor(Math.random() * 1e9)): Competitor[] {
        // the named cast first; anonymous athletes only fill gaps
        const avoid = this.humans().map((c) => c.nation.code);
        const cast = pickRivals(count, seed, avoid).map((rv) => rivalCompetitor(rv, this.difficulty));
        if (cast.length >= count) return cast;
        return [...cast, ...this._anonymous(count - cast.length, seed, cast.map((c) => c.nation.code))];
    }

    private _anonymous(count: number, seed: number, taken: string[]): Competitor[] {
        const r = rng(seed);
        const ours = this.humans().map((c) => c.nation.code);
        const pool = NATIONS.filter((n) => !ours.includes(n.code) && !taken.includes(n.code));
        const picks: Competitor[] = [];
        const used = new Set<number>();
        const diff = this.difficulty;
        const base = diff === "easy" ? 0.2 : diff === "hard" ? 0.62 : diff === "legend" ? 0.76 : 0.42;
        while (picks.length < count) {
            const i = Math.floor(r() * pool.length);
            if (used.has(i)) continue;
            used.add(i);
            const nation = pool[i];
            const app = randomAppearance(r, nation.kit);
            picks.push({
                id: `ai-${seed}-${picks.length}`,
                name: randomName(nation, r),
                nation,
                appearance: app,
                isPlayer: false,
                skill: Math.min(1, base + r() * 0.38),
            });
        }
        return picks;
    }

    // ------------------------------------------------------------------ venues
    /** Debug/tuning: moves the sun and re-bakes the shade. */
    public setSun(azDeg: number, elDeg: number): void {
        this.renderer.setSun(azDeg, elDeg);
        this.sky.material.setVector3("sunDir", this.renderer.sunDir.scale(-1));
        this._bakeShade();
    }

    /** Re-bakes the sun shade for the current venue's architecture. */
    private _bakeShade(): void {
        const shade = this.renderer.sunShade;
        if (this.venue === "pool" && this.pool) shade.setArea({ center: new Vector3(0, 12, 0), half: new Vector3(46, 16, 36) }, this.pool.shadeCasters);
        else shade.setArea({ center: new Vector3(0, 12, 0), half: new Vector3(140, 20, 100) }, this.stadium.shadeCasters);
    }

    public async setVenue(v: Venue): Promise<void> {
        if (!__PP_DEMO__ && v === "pool" && !this.pool) {
            const { Pool } = await water();
            this.pool = new Pool(this.scene);
            this._lastNight = -1;
            this._syncLights();
            this.applyStudio();
            await this.scene.whenReadyAsync();
        }
        this.venue = v;
        this.audio.setVenue(v);
        this.pool?.root.setEnabled(v === "pool");
        this.stadium.root.setEnabled(v === "stadium");
        // the hall is glazed: keep the sky (and its clouds) outside the windows
        this.sky.dome.setEnabled(true);
        // each venue has its own afternoon sun: in the hall it comes in low through the glass
        const sun = v === "pool" ? HALL_SUN : SUN;
        this.renderer.setSun(sun.azimuth, sun.elevation);
        this.sky.material.setVector3("sunDir", this.renderer.sunDir.scale(-1));
        this.scene.fogEnabled = v === "stadium";
        this.renderer.shadowRadius = v === "pool" ? 30 : 22;
        this._bakeShade();
    }

    // ------------------------------------------------------------------ flow
    public enterMenus(): void {
        this._menuActive = true;
        present(this);
        if (this._attract) this._attract.enter();
        this.audio.playMusic("menu");
        this.audio.setCrowd(0.15);
    }

    public setAttractMode(mode: AttractMode, which: Seat = 1): void {
        const time = mode === "orbit" || mode === "menu" ? "night" : mode === "editor" ? "day" : this.eventTime;
        this.mood.set(time, mode === "orbit" ? 0 : 0.65, mode === "events" && this.sessionRain && !this.onProgramme);
        if (this._attract) this._attract.editorWhich = which;
        this._attract?.setMode(mode);
    }

    public showRival(c: Competitor): void {
        this.mood.set("dusk", 0.55);
        this._attract?.setMode("editor", c);
    }

    /**
     * Runs one event from the wipe in to its result. Null means there is none: the player quit, or
     * it broke down - and then this has already logged it and put them back in a menu.
     */
    public async runEvent(id: EventId, field: Competitor[], opts: EventOptions = {}): Promise<EventOutcome | null> {
        this._options = opts;
        this._crowdBefore = this.hype.snapshot();
        deal(opts.luck);
        try {
            const out = await this._runEvent(id, field, opts.time ?? this.eventTime, opts.rain ?? this.rainOn(id));
            if (this.party) this.tonight.add(out, !!this.partyNight?.finale);
            return out;
        } catch (e) {
            if (!(e instanceof EventAborted)) await this._recover(EVENT_INFOS[id].name, e, opts);
            return null;
        }
    }

    private _runEvent(id: EventId, field: Competitor[], time: MoodName, rain: boolean): Promise<EventOutcome> {
        return this._stage(id, field, time, rain, () => {
            prepareFieldFor(field, id, this.difficulty, (this.championship ?? this.partyNight)?.index ?? 0, this.wet, this.house.form);
            return createEvent(id, this, field);
        });
    }

    /**
     * The Half-time Show: three rounds with no medals, records or bests in them, for a party. What it was
     * worth goes on tonight's score. Null means nobody saw the end of it.
     */
    public async runShow(opts: EventOptions = {}): Promise<ShowOutcome | null> {
        this._options = opts;
        this._crowdBefore = this.hype.snapshot();
        deal(opts.luck);
        try {
            const { HalfTimeShow, castOf } = await halfTime();
            const field = castOf(this);
            const out = await this._stage("halfTime", field, opts.time ?? this.eventTime, false, async () => new HalfTimeShow(this, field));
            this.tonight.addShow(out);
            return out;
        } catch (e) {
            if (!(e instanceof EventAborted)) await this._recover(HALF_TIME.name, e, opts);
            return null;
        }
    }

    /** Clears the stadium behind the wipe, dresses it and the cast for `id`, and runs whatever `create` makes to its end. */
    private async _stage<T>(id: StageId, field: Competitor[], time: MoodName, rain: boolean, create: () => Promise<Stage<T>>): Promise<T> {
        await this.ui.fadeOut();
        this._attract?.exit();
        this._menuActive = false;
        this.ui.show(null);
        present(this, id, field);
        const { venue } = stageInfo(id);
        this.wet = rain && venue === "stadium";
        this.fx.wet = this.wet;
        this.mood.set(time, 0, this.wet);
        this._syncLights();
        this.audio.playBand(id);
        this.hideAllAthletes();
        await this.setVenue(venue);
        this.stadium.showMarkers(id);
        this.audio.setCrowd(0.45);
        for (const c of field) {
            const a = this.athleteFor(c);
            // the event's kit: swimsuits and bare feet in the pool (caps for the swimmers),
            // armguard, tab and quiver at the range, spikes everywhere else; throwers chalk up and
            // the hammer thrower wears a glove on the left hand
            if (id === "swim" || id === "dive") a.setKit("aquatic", { cap: id === "swim" });
            else if (id === "archery") a.setKit("archery");
            else a.setKit("track", { glove: id === "hammer", chalk: id === "hammer" || id === "javelin" || id === "poleVault" || id === "highJump" || id === "weightlifting" });
            // party players wear their seat mark (ui/tone.ts) on the bib and the cap
            a.setSeat(this.party && c.playerIndex ? c.playerIndex : 0);
            a.setBib(bibNumber(c));
        }
        this.hud.circuitGoal = field.find((c) => c.isPlayer)?.circuitGoal ?? "";
        this.hud.players = this.audio.players = this.players;
        this.hud.el.dataset.light = time;
        this.hud.wet = this.wet;
        const ev = await create();
        if (id !== "halfTime") this.hype.beginEvent(this.onProgramme);
        this.commentary.beginEvent(id === "halfTime" ? null : id);
        // (from here on it is ours to clear away, whatever happens to it)
        this._staged = ev;
        ev.build();
        if (this.house.look || this.house.mirror) this.applyStudio();
        if (this.house.heads) {
            const { fancyDress } = await import("../world/fancyDress");
            this._heads = fancyDress(this.scene, field.filter((c) => !c.isPlayer || this.house.heads === "all").map((c) => this.athleteFor(c)));
        }
        await this.renderer.ready();
        this._staged = null;
        this._event = ev;
        ev.start();
        if (TOUCH.matches) this.hud.pauseButton(true);
        await this._drawn();
        this.ui.fadeIn();
        return ev.done;
    }

    /** The next picture has been drawn: what it took to draw it the first time stays behind the wipe. */
    private _drawn(): Promise<void> {
        if (this.manualTime) return Promise.resolve();
        return new Promise((done) => {
            this.scene.onAfterRenderObservable.addOnce(() => done());
            // (a page nobody can see draws nothing)
            setTimeout(done, 400);
        });
    }

    // ------------------------------------------------------------------ when something breaks
    private _badFrames = 0;
    /** Takes the foam heads off again. */
    private _heads: (() => void) | null = null;

    /** A frame threw. The event it belongs to ends there (runEvent recovers); anything else carries on. */
    private _frameBroke(error: unknown): void {
        this._badFrames++;
        if (this._ceremony) {
            this.log.report("The ceremony", error);
            this._ceremony.skip();
        } else if (this._event?.canPause) {
            this._event.fail(error);
        } else {
            this.log.report(this._event ? `${this._event.name}, after the finish` : "The menus", error);
            this._event?.abort();
        }
        // two seconds of nothing but errors: stop pretending, and offer a clean start
        if (this._badFrames === 120) Screens.cannotCarryOn(this);
    }

    /** Errors from outside the frame: a button's handler, a promise nobody was waiting for. */
    private _catchStrays(): void {
        window.addEventListener("error", (e) => {
            if (!e.error) return;
            this.log.report("A stray error", e.error);
            this._rescue(e.error);
        });
        window.addEventListener("pointermove", (e) => {
            if (e.pointerType === "mouse" && !TOUCH.matches && this._event?.canPause && !this._paused && (e.movementX || e.movementY)) this.hud.mouseMoved();
        });
        window.addEventListener("unhandledrejection", (e) => {
            this.log.report("A stray promise", e.reason);
            this._rescue(e.reason);
        });
    }

    /** If a stray error left the player looking at nothing they can use, take them to a menu. */
    private _rescue(error: unknown): void {
        setTimeout(() => {
            if (!this._attract || this._event || this._ceremony || this.reel.running || this.ui.hasScreen || this._recovering) return;
            // (for the log: not to be translated)
            void this._recover("the menus", error, { onQuit: () => Screens.mainMenu(this) });
        }, 1500);
    }

    private _recovering = false;

    /** Clears up after a breakdown, whatever state it left behind, and hands the player a menu. */
    private async _recover(where: string, error: unknown, opts: EventOptions): Promise<void> {
        this._recovering = true;
        this.log.report(where, error);
        const sure = async (what: string, fn: () => unknown) => {
            try {
                await fn();
            } catch (e) {
                this.log.report(`${where}, ${what}`, e);
            }
        };
        await this.ui.fadeOut();
        // (for the log: from here on, not to be translated)
        await sure("the reel", () => this._forget());
        await sure("clearing the event", () => this.endEvent());
        await sure("putting the crowd back", () => this.hype.restore(this._crowdBefore));
        await sure("clearing the field", () => this.hideAllAthletes());
        await sure("the stadium", () => this.setVenue("stadium"));
        await sure("the menus", () => this.enterMenus());
        await sure("the way back", () => this._leaveTo(opts.onBroken ?? opts.onQuit));
        // to here
        if (!this.ui.hasScreen) Screens.mainMenu(this);
        this.ui.fadeIn();
        Screens.brokeDown(this, opts.again);
        this._recovering = false;
    }

    /** The menu an event was started from. */
    private _leaveTo(way?: () => void): void {
        if (way) way();
        else if (this.championship) Screens.championshipHub(this);
        else if (this.partyNight) partyHub(this);
        else Screens.eventSelect(this);
    }

    /** Called after results to clean up the event scene. */
    public endEvent(): void {
        if (this._paused) this.resume();
        if (this._primer) this._primer = null;
        const { look, mirror } = this.house;
        this._options = {};
        if (look || mirror) this.applyStudio();
        this._heads?.();
        this._heads = null;
        this.hud.circuitGoal = "";
        this.replay.cancel();
        this.stadium.showMarkers(null);
        this.stadium.marks.clear();
        // a replay is kept as long as the result it belongs to is up, or the programme is running
        if (!this.onProgramme) this.reel.clear();
        const ev = this._event ?? this._staged;
        this._event = this._staged = null;
        try {
            ev?.abort();
            ev?.dispose();
        } catch (e) {
            // an event that broke while it was being built has holes in it
            this.log.report(`${ev!.name}, clearing up`, e);
        }
        this.audio.playBand(null);
        this.hud.clear();
        this.hud.touchChannel = 0;
        this.commentary.clear();
        this.setTimeScale(1);
        this.cam.stiffness = 5;
    }

    public async runCeremony(outcome: EventOutcome): Promise<void> {
        const top = medallists(outcome.rows);
        if (top.length === 3) await this._podium(top, EVENT_INFOS[outcome.eventId]);
    }

    /** The end of a party night: the sofa goes up on the rostrum, and the duck makes up the numbers. */
    public async runPartyCeremony(): Promise<void> {
        const table = this.tonight.table();
        const steps = [...new Set(table.map((r) => r.place))].map((place) => table.filter((r) => r.place === place).map((r) => this.partyNight!.field[r.seat - 1]));
        await this._podium(steps.slice(0, 3), { id: "party", name: t("Party night"), color: PALETTE.rose }, steps[3]?.[0]);
    }

    /** The end of a meeting of the Season. A pair shares a step. */
    public async runMeetingCeremony(top: Competitor[][], name: string): Promise<void> {
        await this._podium(top, { id: "season", name, color: PALETTE.teal });
    }

    private async _podium(top: Competitor[][], bill: Bill, spoon?: Competitor): Promise<void> {
        await this.ui.fadeOut();
        this.ui.show(null);
        this.hud.clear();
        this.hideAllAthletes();
        // the medals are already in the book: if the ceremony fails, the evening goes on without it
        try {
            await this.setVenue("stadium");
            const { Ceremony } = await import("./ceremony");
            this._ceremony = new Ceremony(this, top, bill, spoon);
            // A late final goes straight into a floodlit ceremony.
            this.mood.set(this.mood.current === "night" ? "night" : "dusk", 0);
            await this.renderer.ready();
            await this._drawn();
            this.ui.fadeIn();
            await this._ceremony.run();
        } catch (e) {
            this.log.report("The ceremony", e);
        }
        try {
            this._ceremony?.dispose();
        } catch (e) {
            this.log.report("The ceremony, clearing up", e);
        }
        this._ceremony = null;
    }

    /** What is going on in the stadium: an event, the medals, or nothing. */
    public get stage(): "event" | "ceremony" | null {
        return this._event ? "event" : this._ceremony ? "ceremony" : null;
    }

    public skipCeremony(): void {
        this._ceremony?.skip();
    }

    /** The event being played. */
    public get eventId(): EventId | undefined {
        return this._event?.eventId;
    }

    /** The main menu. */
    public home(): void {
        Screens.mainMenu(this);
    }

    /** Back to the very front of the programme. */
    public front(): void {
        Screens.title(this);
    }

    public get eventActive(): boolean {
        return !!this._event;
    }

    /** Somebody is competing, or on the podium: not the time to interrupt. */
    public get competing(): boolean {
        return !!this._event?.canPause || !!this._ceremony || this.reel.running || this.ui.wiping;
    }

    // ------------------------------------------------------------------ pause
    /** Stops the event and shows the pause menu, with a word about why if the player did not ask for it. */
    public pause(why?: string): void {
        if (this.unattended || !this._event?.canPause || (this._paused && !why)) return;
        this._paused = true;
        this.audio.back();
        Screens.pause(this, why);
    }

    public resume(): void {
        this._paused = false;
        this.ui.overlay(null);
    }

    /** Nothing in the world moves: paused, or SHOWTIME is being explained. */
    private get _still(): boolean {
        return this._paused || !!this._primer;
    }

    /**
     * The first time a stripe is full and its owner has a moment, everything stops while SHOWTIME is
     * explained and offered. Resolves at once on every other occasion.
     */
    public introduceShowtime(c: Competitor): Promise<void> {
        const hints = this.save.data.hints;
        if (this._primer || hints.includes("showtime") || this.brisk || this.input.bot || !this.hype.readyFor(c)) return Promise.resolve();
        hints.push("showtime");
        this.save.write();
        const seat = this.party ? (c.playerIndex ?? 1) : 0;
        const card = new ShowtimePrimer(this, seat);
        this.hud.custom("primer", card.el);
        this.audio.select();
        this.input.resetMash();
        return new Promise((done) => {
            this._primer = {
                card,
                done: (called) => {
                    if (called) this.hype.trigger(seat);
                    done();
                },
            };
        });
    }

    private _closePrimer(): void {
        const p = this._primer;
        if (!p) return;
        this._primer = null;
        this.hud.custom("primer", null);
        this.input.resetMash();
        this.audio.select();
        // back in gently: the beat has to be found again
        this.timeScale = 0.3;
        p.done(p.card.called);
    }

    /** The highlight reel keeps nothing from an attempt that did not count. */
    private _forget(): void {
        const id = this._event?.eventId;
        if (id && !this.championship?.results.has(id)) this.reel.drop(id);
        else if (this._event && !id) this.reel.drop("halfTime");
    }

    /** Ends the event being played, behind the wipe, with nothing counted from it. */
    private async _abandon(): Promise<EventOptions> {
        const opts = this._options;
        // Cancel before the wipe. The render loop keeps ticking during the fade,
        // so an unpaused event could otherwise finish and spend a circuit double.
        this._paused = true;
        this._event?.abort();
        this.ui.overlay(null);
        await this.ui.fadeOut();
        this._forget();
        this.endEvent();
        this.hype.restore(this._crowdBefore);
        this.hideAllAthletes();
        return opts;
    }

    /** Ends the event being played with nothing counted from it, and leaves the wipe down. */
    public async cutShort(): Promise<void> {
        await this._abandon();
    }

    public async quitEvent(): Promise<void> {
        const { onQuit } = await this._abandon();
        await this.setVenue("stadium");
        this.enterMenus();
        this._leaveTo(onQuit);
        this.ui.fadeIn();
    }

    /** Can the event being played be started again? (Not in a Rival Tour, where leaving is conceding.) */
    public get canRestart(): boolean {
        return !!this._options.again;
    }

    public async restartEvent(): Promise<void> {
        if (!this.canRestart) return;
        const { again } = await this._abandon();
        again!();
    }

    /** Everything the player chose, put into force (and kept). */
    public applySettings(): void {
        this._applyPlayer(this.save.data.settings);
        this.audio.applyVolumes();
        this.save.write();
    }

    /** The same for what belongs to this machine: the picture. */
    public applyMachine(): void {
        this.dressMachine();
        this.machine.write();
    }

    /** ... without keeping it: only trying it on. */
    public dressMachine(): void {
        const m = this.machine.data;
        this.renderer.setPicture(m);
        if (this.renderer.print) this.mood.dress(this.renderer.print);
        Crowd.simple = m.crowd === "simple";
        Athlete.hulls = !m.post;
        this.pace.reset();
        this._applyPace();
        this._applyPlayer(this.save.data.settings);
    }

    private _applyPlayer(s: Settings): void {
        const m = this.machine.data;
        this.audio.volumes = { master: s.master, music: s.music, sfx: s.sfx, crowd: s.crowd, booth: s.booth, mono: s.mono };
        // sound should land with the picture, however late each of them is
        this.audio.lead = Math.max(0, m.audioLag - m.displayLag) / 1000;
        this.input.tapHolds = s.taps;
        if (this.input.bindings !== s.bindings) this.input.bindings = s.bindings;
        this.rumble.strength = s.rumble;
        setTapping(s.taps);
        setPadFamily(m.pad);
        setTextSize(s.textSize);
        const root = document.documentElement.dataset;
        root.motion = s.motion ? "full" : "less";
        root.flashes = s.flashes ? "full" : "less";
        root.contrast = s.contrast ? "high" : "";
    }

    /** Draws at the player's resolution, or as much of it as the machine turned out to manage. */
    private _applyPace(): void {
        this.renderer.setResolution(this.machine.data.resolution * this.pace.scale);
        this.stadium.turf.thin(this.pace.level + (this.machine.data.crowd === "simple" ? 2 : 0));
    }

    /** Small helper for screen-space popups at a world position. */
    public toScreen(p: Vector3): { x: number; y: number } {
        const engine = this.renderer.engine;
        const w = engine.getRenderWidth();
        const hh = engine.getRenderHeight();
        const v = Vector3.Project(p, Matrix.Identity(), this.scene.getTransformMatrix(), this.renderer.camera.viewport.toGlobal(w, hh));
        const x = (v.x / engine.getRenderWidth()) * 100;
        return { x: this.house.mirror ? 100 - x : x, y: (v.y / engine.getRenderHeight()) * 100 };
    }
}
