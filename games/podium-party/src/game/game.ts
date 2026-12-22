import { Matrix, Vector3 } from "../engine/babylon";
import { Athlete } from "../characters/athlete";
import { randomAppearance, rng } from "../characters/appearance";
import { AudioSystem } from "../core/audio";
import { CameraDirector } from "../core/camera";
import { FX } from "../core/fx";
import { Controls, Input } from "../core/input";
import { Renderer, SUN } from "../core/renderer";
import { Pace } from "../core/pace";
import { HALL_SUN } from "../world/natatorium";
import { createEvent } from "../events/registry";
import type { SportEvent } from "../events/base";
import { Hud, UI } from "../ui/ui";
import * as Screens from "../ui/screens";
import { Sky } from "../world/sky";
import { Stadium } from "../world/stadium";
import { loadFonts } from "../world/paint";
import { MoodDirector, type MoodName } from "../world/mood";
import { Pool } from "../world/pool";
import { Crowd } from "../world/crowd";
import { Attract, type AttractMode } from "./attract";
import { Ceremony } from "./ceremony";
import { HighlightReel } from "./reel";
import { Championship } from "./championship";
import { NATIONS, nationByCode, randomName } from "./nations";
import { pickRivals, prepareFieldFor, rivalCompetitor } from "./rivals";
import { Save } from "./save";
import { Hype } from "./hype";
import { Replay } from "./replay";
import { Commentary } from "./commentary";
import { EVENT_INFOS, type Competitor, type EventId, type EventOutcome } from "./types";

export type Venue = "stadium" | "pool";

/** A stable three-digit bib number for a competitor. */
export function bibNumber(c: Competitor): string {
    let h = 7;
    for (const ch of c.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return String(100 + (h % 800));
}

export class Game {
    public readonly renderer: Renderer;
    public readonly input = new Input();
    public readonly audio = new AudioSystem();
    public readonly save = new Save();
    public readonly ui: UI;
    public readonly cam: CameraDirector;
    public readonly fx: FX;
    public readonly hype: Hype;
    public readonly commentary: Commentary;
    public readonly replay: Replay;
    /** The best moments of the Summer Games so far, for the closing highlight reel. */
    public readonly reel = new HighlightReel();
    public sky!: Sky;
    public mood!: MoodDirector;
    public stadium!: Stadium;
    public pool: Pool | null = null;
    public venue: Venue = "stadium";
    public championship: Championship | null = null;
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
        return this.championship ? this.championship.showers.includes(id) : this.sessionRain;
    }

    /** Events in the championship advance through a single tournament day. */
    public get eventTime(): MoodName {
        const ch = this.championship;
        if (!ch) return this.sessionTime;
        const fraction = ch.index / Math.max(1, ch.events.length - 1);
        return fraction < 0.4 ? "day" : fraction < 0.75 ? "dusk" : "night";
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
    private _onQuit?: () => void;
    private _event: SportEvent | null = null;
    private _ceremony: Ceremony | null = null;
    private _attract: Attract | null = null;
    private _paused = false;
    private _menuActive = true;
    private _last = performance.now();
    private _clock = 0;
    /** Callbacks run every frame inside the loop (before input flags are cleared). */
    public readonly frameHooks = new Set<(dt: number) => void>();

    public readonly pace = new Pace();

    /** Debug/testing overrides from the URL (?quality=low&maxdt=0.25&crowd=0). */
    public readonly debug = new URLSearchParams(location.search);
    private readonly _maxDt = parseFloat(this.debug.get("maxdt") ?? "0.1");

    constructor(canvas: HTMLCanvasElement) {
        const s = this.save.data.settings;
        if (this.debug.get("quality") === "low") {
            Crowd.lowDetail = true;
            s.post = false;
            s.shadows = false;
            s.resolution = 0.5;
        }
        this.renderer = new Renderer(canvas, { shadows: s.shadows, post: s.post, resolution: s.resolution });
        this.ui = new UI(this.input, this.audio);
        this.cam = new CameraDirector(this.renderer.camera);
        this.fx = new FX(this.renderer.scene);
        this.hype = new Hype(this);
        this.commentary = new Commentary(this);
        this.replay = new Replay(this);
        this.audio.volumes = { master: s.master, music: s.music, sfx: s.sfx };
        this.input.onAnyPress = () => this.audio.unlock();
        this.input.bot = this.debug.get("bot") === "1" || this.debug.get("bot") === "2";
        this.input.botSeats = this.debug.get("bot") === "2" ? 2 : 1;
        this.ui.hud.onPause = () => this.pause();
        window.addEventListener("pointerdown", () => this.audio.unlock());
        // auto-pause when the tab/app goes to the background mid-event
        document.addEventListener("visibilitychange", () => {
            if (document.hidden && this._event && !this._paused) this.pause();
        });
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
        progress(0.05, "Setting the type");
        await loadFonts();
        progress(0.1, "Rolling out the track");
        await step();
        this.sky = new Sky(this.scene, this.renderer.sunDir);
        this.mood = new MoodDirector(this.scene, this.sky, () => this.renderer.print);
        progress(0.25, "Raising the stands");
        await step();
        this.stadium = new Stadium(this.scene);
        if (this.debug.get("crowd") === "0") this.stadium.crowd.visible = false;
        for (const m of this.stadium.shadowCasters) this.renderer.addShadowCaster(m);
        this._bakeShade();
        progress(0.55, "Letting the crowd in");
        await step();
        progress(0.7, "Athletes warming up");
        await step();
        this._attract = new Attract(this);
        this._attract.enter();
        progress(0.9, "Mixing the inks");
        await this.scene.whenReadyAsync();
        progress(1, "Gates open");
        this.renderer.engine.runRenderLoop(() => this._frame());
        Screens.title(this);
    }

    // ------------------------------------------------------------------ main loop
    private _frame(): void {
        const now = performance.now();
        const took = now - this._last;
        const realDt = Math.min(this._maxDt, took / 1000);
        this._last = now;
        if (this.manualTime) return;
        if (this.pace.frame(took)) this._applyPace();
        this._simulate(realDt);
        this.scene.render();
        this.input.endFrame();
    }

    /**
     * Debug/testing (?manual=1): the render loop stops advancing time and tests step the
     * simulation deterministically with `advance(seconds)` before taking a screenshot.
     */
    public manualTime = this.debug.get("manual") === "1";

    /**
     * Steps the simulation by `seconds` in fixed `step`s, yielding between steps so async event
     * scripts keep running, then renders one frame.
     */
    public async advance(seconds: number, step = 1 / 30, render = true): Promise<void> {
        let t = 0;
        while (t < seconds - 1e-6) {
            const dt = Math.min(step, seconds - t);
            this._simulate(dt);
            this.input.endFrame();
            t += dt;
            await new Promise((r) => setTimeout(r, 0));
        }
        if (render) this.scene.render();
    }

    private _simulate(realDt: number): void {
        this.realDt = realDt;
        this._clock += realDt;
        this.input.poll(this._clock);

        // hit-stop: the world holds for a few frames (slow motion's easing and timer with it, so a
        // frozen frame never changes what happens next), the camera and UI keep living
        const held = this._hitStop > 0 && !this._paused;
        if (!held) {
            // slow motion easing
            if (this._slowTimer > 0) {
                this._slowTimer -= realDt;
                if (this._slowTimer <= 0) this._timeTarget = 1;
            }
            this.timeScale += (this._timeTarget - this.timeScale) * (1 - Math.exp(-realDt * 8));
            if (Math.abs(this.timeScale - this._timeTarget) < 0.002) this.timeScale = this._timeTarget;
        }
        let dt = this._paused ? 0 : realDt * this.timeScale;
        if (held) {
            this._hitStop -= realDt;
            dt = 0;
        }
        this.fx.setTimeScale(this._paused ? 0 : this.timeScale);
        this.fx.update(this._hitStop > 0 ? 0 : realDt);
        this.ui.hud.tick(realDt);

        if (this._event?.canPause && !this._paused && (this.input.pressed("pause") || (this.input.pressed("back") && this.input.lastDevice !== "gamepad"))) {
            this.pause();
        } else {
            this.ui.update();
        }
        for (const hook of Array.from(this.frameHooks)) hook(realDt);
        // a broadcast replay drives the recorded athletes itself: the event's script is parked
        const replaying = this.replay.playing;
        this.audio.setPerspective(this.timeScale, this._paused, replaying);
        if (replaying && !this._paused) this.replay.update(realDt);
        const steps = this._event && !this._paused && !replaying ? Math.max(1, Math.round(this.fastForward)) : 1;
        for (let k = 0; k < steps; k++) {
            if (!this._paused && !replaying) {
                try {
                    this._event?.update(dt, realDt);
                } catch (e) {
                    // never leave the player stuck in a broken event: report and go back to the menus
                    console.error("Event crashed", e);
                    this._event?.abort();
                    this.ui.toast("Oops! Something went wrong in that event.");
                    void this.quitEvent();
                }
                this._ceremony?.update(dt, realDt);
                this._attract?.update(dt, realDt);
            }
            for (const a of this._athletes.values()) if (!(replaying && this.replay.owns(a))) a.update(dt);
            if (!replaying && dt > 0) {
                this._event?.afterPose?.();
                this.replay.capture(dt);
            }
            this.stadium.update(dt);
            if (this._event && !replaying) {
                this.hype.update(dt);
                this.audio.setBandHype(this.hype.level / Hype.MAX, this.hype.anyActive);
            }
            this.pool?.update(dt);
            this.sky.update(dt);
        }
        this.commentary.update(realDt);
        this.mood?.update(realDt);
        this._syncLights();
        this.cam.update(this._paused ? 0 : realDt * steps);
        this.replay.late();
        const print = this.renderer.print;
        if (print) {
            const lens = print.lens;
            if (lens) {
                const live = !!this._event && !replaying;
                const range = Vector3.Distance(this.cam.position, this.cam.target);
                // During live play, the lines to beat, clocks and targets must stay sharp.
                // Reserve a truly shallow focus for portrait shots; the stands only soften.
                lens.focusDistance = live ? Math.max(range, 10.5) : range;
                lens.backdrop = live ? (this._event!.info.id === "archery" ? 0 : 1.6) : 0.9;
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
    }

    /** Camera flashes popping in the stands. */
    public cameraFlashes(count = 40, seconds = 1.5): void {
        const seats = this.venue === "stadium" ? this.stadium.flashSeats : [];
        if (!seats.length) return;
        this.audio.shutters(count, seconds);
        for (let i = 0; i < count; i++) {
            setTimeout(() => this.fx.burst("flash", seats[(Math.random() * seats.length) | 0], 1, 0.01), Math.random() * seconds * 1000);
        }
        // the photographers' pit fires off a rattle of its own
        const lenses = this.stadium.photoLenses;
        for (let i = 0; i < Math.ceil(count / 6); i++) {
            setTimeout(() => this.fx.burst("flash", lenses[(Math.random() * lenses.length) | 0], 1, 0.01), Math.random() * seconds * 600);
        }
    }

    private _hitStop = 0;

    /**
     * Game feel for a decisive moment: a few frames of hit-stop, a punch-in of the lens, a jolt
     * of the print plates out of register and (optionally) the sheet flashing to paper.
     * "light" for good timing, "medium" for perfect timing, "heavy" for the big moments.
     */
    public impact(strength: "light" | "medium" | "heavy", opts: { flash?: boolean; stop?: boolean } = {}): void {
        const s = strength === "light" ? 0.35 : strength === "medium" ? 0.65 : 1;
        if (opts.stop !== false) this._hitStop = Math.max(this._hitStop, 0.03 + 0.07 * s);
        this.cam.kickFov(-0.06 * s);
        this.audio.impact(strength);
        if (!this.save.data.settings.cameraShake) return;
        this.cam.shake(0.025 + 0.04 * s, 0.12 + 0.12 * s);
        const print = this.renderer.print;
        if (print) {
            print.slip = Math.max(print.slip, 1 + 3.5 * s);
            if (opts.flash) print.flash = Math.max(print.flash, 0.35 + 0.3 * s);
        }
    }

    /**
     * A rhythm cue on the audio clock (zero latency): `ahead` is game time until the beat lands.
     * It is scheduled sample-accurately once it comes inside the audio lookahead, once per `key`.
     */
    public beat(key: string, ahead: number, play: (at: number) => void): void {
        if (this._paused || this._hitStop > 0 || this.replay.playing || ahead < 0) return;
        this.audio.cue(key, ahead, this.timeScale * Math.max(1, this.fastForward), play);
    }

    /** Holds the frame for `seconds` of real time: the game stops, the picture and the HUD stay live. */
    public freeze(seconds: number): void {
        this._hitStop = Math.max(this._hitStop, seconds);
    }

    /** Briefly slow time (e.g. photo finishes, big landings). */
    public slowMo(scale: number, seconds: number): void {
        this._timeTarget = scale;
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

    public playerCompetitor(): Competitor {
        const p = this.save.data.profile;
        const nation = this.save.nation;
        return { id: "player", name: p.name || "Player", nation, appearance: { ...p.appearance, top: nation.kit.top, topAccent: nation.kit.accent, shorts: nation.kit.shorts, accessoryColor: p.appearance.accessoryColor }, isPlayer: true, skill: 1, playerIndex: 1 };
    }

    /** Second human in party mode. */
    public player2Competitor(): Competitor {
        const p = this.save.data.profile2;
        const nation = nationByCode(p.nation);
        return { id: "player2", name: p.name || "Player Two", nation, appearance: { ...p.appearance, top: nation.kit.top, topAccent: nation.kit.accent, shorts: nation.kit.shorts }, isPlayer: true, skill: 1, playerIndex: 2 };
    }

    /** True while a 2-player party game is running. */
    public party = false;
    private readonly _controls = new Map<number, Controls>();

    /** Input for a human competitor: solo players use every key; party players their own set. */
    public controls(c: Competitor): Controls {
        const ch = this.party && c.playerIndex ? c.playerIndex : 0;
        let ctl = this._controls.get(ch);
        if (!ctl) {
            ctl = new Controls(this.input, ch as 0 | 1 | 2);
            this._controls.set(ch, ctl);
        }
        return ctl;
    }

    /** Rebuilds the player's athlete (after customising). */
    public refreshPlayer(which: 1 | 2 = 1): void {
        this.disposeAthlete(which === 2 ? "player2" : "player");
    }

    public makeOpponents(count: number, seed = Math.floor(Math.random() * 1e9)): Competitor[] {
        // the named cast first; anonymous athletes only fill gaps
        const avoid = [this.save.data.profile.nation, ...(this.party ? [this.save.data.profile2.nation] : [])];
        const cast = pickRivals(count, seed, avoid).map((rv) => rivalCompetitor(rv, this.save.data.settings.difficulty));
        if (cast.length >= count) return cast;
        return [...cast, ...this._anonymous(count - cast.length, seed, cast.map((c) => c.nation.code))];
    }

    private _anonymous(count: number, seed: number, taken: string[]): Competitor[] {
        const r = rng(seed);
        const playerNation = this.save.data.profile.nation;
        const p2Nation = this.party ? this.save.data.profile2.nation : "";
        const pool = NATIONS.filter((n) => n.code !== playerNation && n.code !== p2Nation && !taken.includes(n.code));
        const picks: Competitor[] = [];
        const used = new Set<number>();
        const diff = this.save.data.settings.difficulty;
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
        if (v === "pool" && !this.pool) {
            this.pool = new Pool(this.scene);
            this._lastNight = -1;
            this._syncLights();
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
        if (this._attract) this._attract.enter();
        this.audio.playMusic("menu");
        this.audio.setCrowd(0.15);
    }

    public setAttractMode(mode: AttractMode, which: 1 | 2 = 1): void {
        const time = mode === "orbit" || mode === "menu" ? "night" : mode === "editor" ? "day" : this.eventTime;
        this.mood.set(time, mode === "orbit" ? 0 : 0.65, mode === "events" && this.sessionRain && !this.championship);
        if (this._attract) this._attract.editorWhich = which;
        this._attract?.setMode(mode);
    }

    public showRival(c: Competitor): void {
        this.mood.set("dusk", 0.55);
        this._attract?.setMode("editor", c);
    }

    public async runEvent(id: EventId, field: Competitor[], onQuit?: () => void, time = this.eventTime, rain = this.rainOn(id)): Promise<EventOutcome | null> {
        await this.ui.fadeOut();
        this._attract?.exit();
        this._menuActive = false;
        this.ui.show(null);
        this.wet = rain && EVENT_INFOS[id].venue === "stadium";
        this.fx.wet = this.wet;
        this.mood.set(time, 0, this.wet);
        this._syncLights();
        this.audio.playBand(id);
        this.hideAllAthletes();
        await this.setVenue(EVENT_INFOS[id].venue);
        this.stadium.showMarkers(id);
        this.audio.setCrowd(0.45);
        prepareFieldFor(field, id, this.save.data.settings.difficulty, this.championship?.index ?? 0, this.wet);
        for (const c of field) {
            const a = this.athleteFor(c);
            // the event's kit: swimsuits and bare feet in the pool (caps for the swimmers),
            // armguard, tab and quiver at the range, spikes everywhere else; throwers chalk up and
            // the hammer thrower wears a glove on the left hand
            if (id === "swim" || id === "dive") a.setKit("aquatic", { cap: id === "swim" });
            else if (id === "archery") a.setKit("archery");
            else a.setKit("track", { glove: id === "hammer", chalk: id === "hammer" || id === "javelin" || id === "poleVault" });
            // party players wear their seat mark (P1 disc, P2 triangle) on the bib and the cap
            a.setSeat(this.party && c.playerIndex ? c.playerIndex : 0);
            a.setBib(bibNumber(c));
        }
        this.hud.circuitGoal = field.find((c) => c.isPlayer)?.circuitGoal ?? "";
        this.hud.el.dataset.light = time;
        this.hud.wet = this.wet;
        const ev = createEvent(id, this, field);
        this.hype.beginEvent(!!this.championship);
        this.commentary.beginEvent(id);
        this._onQuit = onQuit;
        this._event = ev;
        ev.start();
        if (matchMedia("(pointer: coarse)").matches) this.hud.pauseButton(true);
        this.ui.fadeIn();
        let outcome: EventOutcome | null = null;
        try {
            outcome = await ev.done;
        } catch {
            outcome = null;
        }
        return outcome;
    }

    /** Called after results to clean up the event scene. */
    public endEvent(): void {
        if (this._paused) this.resume();
        this._onQuit = undefined;
        this.hud.circuitGoal = "";
        this.replay.cancel();
        this.stadium.showMarkers(null);
        this.stadium.marks.clear();
        if (this._event) {
            this._event.abort();
            this._event.dispose();
            this._event = null;
        }
        this.audio.playBand(null);
        this.hud.clear();
        this.hud.touchChannel = 0;
        this.commentary.clear();
        this.setTimeScale(1);
        this.cam.stiffness = 5;
    }

    public async runCeremony(outcome: EventOutcome): Promise<void> {
        const top = outcome.rows.filter((r) => isFinite(r.value)).slice(0, 3);
        if (top.length < 3) return;
        await this.ui.fadeOut();
        this.ui.show(null);
        this.hud.clear();
        this.hideAllAthletes();
        await this.setVenue("stadium");
        this._ceremony = new Ceremony(this, top.map((r) => r.competitor), EVENT_INFOS[outcome.eventId]);
        // A late final goes straight into a floodlit ceremony.
        this.mood.set(this.mood.current === "night" ? "night" : "dusk", 0);
        this.ui.fadeIn();
        await this._ceremony.run();
        this._ceremony.dispose();
        this._ceremony = null;
    }

    public get eventActive(): boolean {
        return !!this._event;
    }

    // ------------------------------------------------------------------ pause
    public pause(): void {
        if (this._paused || !this._event?.canPause) return;
        this._paused = true;
        this.audio.back();
        Screens.pause(this);
    }

    public resume(): void {
        this._paused = false;
        this.ui.overlay(null);
    }

    public async quitEvent(): Promise<void> {
        // Cancel before the wipe. The render loop keeps ticking during the fade,
        // so an unpaused event could otherwise finish and spend a circuit double.
        this._paused = true;
        this._event?.abort();
        this.ui.overlay(null);
        const onQuit = this._onQuit;
        await this.ui.fadeOut();
        this.endEvent();
        this.hideAllAthletes();
        await this.setVenue("stadium");
        this.enterMenus();
        if (onQuit) onQuit();
        else if (this.championship) Screens.championshipHub(this);
        else Screens.eventSelect(this);
        this.ui.fadeIn();
    }

    public applySettings(): void {
        const s = this.save.data.settings;
        this.audio.volumes = { master: s.master, music: s.music, sfx: s.sfx };
        this.audio.applyVolumes();
        this.renderer.setPostProcessing(s.post);
        if (this.renderer.print) this.mood.dress(this.renderer.print);
        this.renderer.shadows.getShadowMap()!.refreshRate = s.shadows ? 1 : 0;
        this.pace.reset();
        this._applyPace();
        this.save.write();
    }

    /** Draws at the player's resolution, or as much of it as the machine turned out to manage. */
    private _applyPace(): void {
        this.renderer.setResolution(this.save.data.settings.resolution * this.pace.scale);
        this.stadium.turf.thin(this.pace.level);
    }

    /** Small helper for screen-space popups at a world position. */
    public toScreen(p: Vector3): { x: number; y: number } {
        const engine = this.renderer.engine;
        const w = engine.getRenderWidth();
        const hh = engine.getRenderHeight();
        const v = Vector3.Project(p, Matrix.Identity(), this.scene.getTransformMatrix(), this.renderer.camera.viewport.toGlobal(w, hh));
        return { x: (v.x / engine.getRenderWidth()) * 100, y: (v.y / engine.getRenderHeight()) * 100 };
    }
}
