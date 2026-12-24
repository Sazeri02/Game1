import { Vector3 } from "../engine/babylon";
import type { Shot } from "../core/camera";
import { platform } from "../platform";
import type { Game } from "./game";
import { Hype } from "./hype";
import { PRESETS } from "./machine";
import { GpuClock, summary, tryPreset, type Fixed, type Frame, type Summary } from "./measure";
import type { Competitor, EventId, EventOutcome } from "./types";
import { tr } from "../text/t";

/** The scenes, in the order they run. Always the same luck, so always the same pictures. */
export const SCENES = [
    { id: "night", name: tr("A full house at night, in the rain"), seconds: 22 },
    { id: "pool", name: tr("The pool"), seconds: 20 },
    { id: "showtime", name: tr("Hurdles, with SHOWTIME"), seconds: 24 },
    { id: "replay", name: tr("A replay"), seconds: 14 },
    { id: "ceremony", name: tr("A ceremony"), seconds: 20 },
    { id: "split", name: tr("Four players, four cameras"), seconds: 20 },
] as const;
export type SceneId = (typeof SCENES)[number]["id"];

const LUCK = 1976;

export interface SceneResult extends Summary {
    id: SceneId;
    name: string;
    /** how long the wipe was down before it (s) */
    loading: number;
    /** the game's own script, and the graphics chip where it says (ms) */
    script: { median: number; p95: number };
    gpu: { median: number; p95: number } | null;
}

export interface Report {
    podiumParty: "benchmark";
    game: string;
    when: string;
    machine: Record<string, string | number>;
    picture: Record<string, string | number | boolean>;
    overall: Summary;
    scenes: SceneResult[];
    /** the longest frames of all */
    hitches: { ms: number; script: number; scene: string; at: number }[];
    /** one picture of the title at each preset, waiting for the chip (ms): what the first launch goes by */
    trials: Partial<Record<Fixed, number>>;
    notes: string[];
}

/** The game was told to stop. */
export class Stopped extends Error {}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * About two minutes of the heaviest pictures the game has, played by nobody, with every frame timed.
 * Nothing in it counts: the career is put aside while it runs and handed back untouched.
 */
export class Benchmark {
    private readonly _frames = new Map<SceneId, Frame[]>();
    private readonly _gpu = new Map<SceneId, number[]>();
    private readonly _loading = new Map<SceneId, number>();
    private readonly _notes: string[] = [];
    private readonly _clock: GpuClock;
    private _scene: SceneId | null = null;
    private _t = 0;
    private _stopped = false;

    /** @param onScene the picture has moved on to another scene */
    constructor(
        private readonly _game: Game,
        private readonly _onScene: (index: number, name: string) => void
    ) {
        this._clock = new GpuClock(_game.renderer.engine._gl);
    }

    public stop(): void {
        this._stopped = true;
    }

    public async run(): Promise<Report> {
        const g = this._game;
        const giveBack = g.save.rehearse();
        const s = g.save.data.settings;
        // everybody's file is made with the same game: only the picture is theirs
        s.replays = true;
        s.speed = 1;
        s.difficulty = "normal";
        const { championship, party, brisk } = g;
        const { bot, botSeats } = g.input;
        const machine = { ...g.machine.data };
        g.championship = null;
        g.party = false;
        g.input.bot = true;
        g.input.botSeats = 1;
        g.unattended = () => this.stop();
        g.pace.reset();
        g.dressMachine();
        // (its notes go in the file, for us: not to be translated)
        const hidden = () => document.hidden && this._note("The window was out of sight for part of this.");
        // not to be translated
        const away = () => this._note("The window lost the focus for part of this.");
        document.addEventListener("visibilitychange", hidden);
        window.addEventListener("blur", away);
        const engine = g.renderer.engine;
        const begin = engine.onBeginFrameObservable.add(() => this._scene && this._clock.begin());
        const end = engine.onEndFrameObservable.add(() => this._clock.end());
        g.onFrame = (took, work) => this._frame(took, work);
        const trials: Report["trials"] = {};
        try {
            await this._scenes();
            // last, with the title's own picture up and no wipe over it: what the first launch would have measured
            await this._title();
            g.onFrame = null;
            for (const p of Object.keys(PRESETS) as Fixed[]) {
                this._check();
                trials[p] = Math.round((await tryPreset(g, p)) * 10) / 10;
                await wait(30);
            }
        } finally {
            g.onFrame = null;
            g.unattended = null;
            this._scene = null;
            engine.onBeginFrameObservable.remove(begin);
            engine.onEndFrameObservable.remove(end);
            this._clock.dispose();
            document.removeEventListener("visibilitychange", hidden);
            window.removeEventListener("blur", away);
            g.renderer.split.show(null);
            Object.assign(g.input, { bot, botSeats });
            Object.assign(g, { championship, party, brisk });
            g.machine.data = machine;
            giveBack();
            g.dressMachine();
        }
        return this._report(trials);
    }

    private _note(text: string): void {
        if (this._scene && !this._notes.includes(text)) this._notes.push(text);
    }

    private _check(): void {
        if (this._stopped) throw new Stopped();
    }

    private _frame(took: number, work: number): void {
        const id = this._scene;
        if (!id) return;
        // the frame that began a scene was partly the last one's
        if (this._t > 0) this._frames.get(id)!.push({ took, work, at: this._t });
        this._t += took / 1000;
        if (this._clock.times.length) this._gpu.get(id)!.push(...this._clock.times.splice(0));
    }

    /** From here on frames belong to this scene (null: to nobody). */
    private _tag(id: SceneId | null): void {
        this._scene = id;
        this._t = 0;
        this._clock.times.length = 0;
        if (id && !this._frames.has(id)) {
            this._frames.set(id, []);
            this._gpu.set(id, []);
        }
    }

    /** Runs until the scene has had its time, `over` says so, or somebody has had enough. */
    private async _until(id: SceneId, over: () => boolean): Promise<void> {
        const { seconds } = SCENES.find((s) => s.id === id)!;
        while (this._t < seconds && !over()) {
            await wait(20);
            this._check();
        }
    }

    /** The wipe comes down, something is put up behind it, the wipe goes up: only then does the clock start. */
    private async _behind(id: SceneId, begin: () => void, dress?: () => void): Promise<void> {
        this._tag(null);
        const index = SCENES.findIndex((s) => s.id === id);
        this._onScene(index, SCENES[index].name);
        const g = this._game;
        const from = performance.now();
        begin();
        for (let up = false; !up || g.ui.wiping; ) {
            await wait(10);
            this._check();
            if (!up && g.stage) {
                up = true;
                dress?.();
            }
            if (performance.now() - from > 90_000) throw new Error(`${id} never began`);
        }
        this._loading.set(id, (performance.now() - from) / 1000);
        this._tag(id);
    }

    private _field(seed: number): Competitor[] {
        const g = this._game;
        return [g.playerCompetitor(), ...g.makeOpponents(7, seed)];
    }

    private async _scenes(): Promise<void> {
        const g = this._game;
        const now: { event: Promise<EventOutcome | null> | null; outcome: EventOutcome | null } = { event: null, outcome: null };
        const play = (id: EventId, time: "day" | "dusk" | "night", rain: boolean, field = this._field(LUCK)) => () => {
            const event = (now.event = g.runEvent(id, field, { time, rain, luck: LUCK }));
            void event.then((o) => now.event === event && (now.outcome = o));
        };
        const over = () => !!now.outcome;
        /** An event that is over has left its result on the wall; one that is not is stopped where it is. */
        const clear = async () => {
            this._tag(null);
            if (over()) {
                await g.ui.fadeOut();
                g.endEvent();
                g.hideAllAthletes();
            } else await g.cutShort();
            now.event = now.outcome = null;
        };
        try {
            // (the introductions are the best look at the house there is)
            g.brisk = "card";
            await this._behind("night", play("sprint", "night", true));
            await this._until("night", over);
            await clear();

            g.brisk = "all";
            await this._behind("pool", play("swim", "day", false));
            await this._until("pool", over);
            await clear();

            await this._behind("showtime", play("hurdles", "dusk", false));
            const again = () => void (g.stage === "event" && !g.hype.anyActive && g.hype.add(Hype.MAX));
            g.frameHooks.add(again);
            try {
                await this._until("showtime", () => over() || g.replay.playing);
            } finally {
                g.frameHooks.delete(again);
            }
            if (g.replay.playing) {
                this._onScene(3, SCENES[3].name);
                this._tag("replay");
                await this._until("replay", () => !g.replay.playing);
            // not to be translated
            } else if (!over()) this._notes.push("Too slow here to reach the replay in time.");
            await clear();

            let done = false;
            const medals = { eventId: "hurdles", rows: this._field(LUCK).map((competitor, i) => ({ competitor, value: 13 + i / 10 })) } as unknown as EventOutcome;
            await this._behind("ceremony", () => void g.runCeremony(medals).then(() => (done = true)));
            await this._until("ceremony", () => done);
            this._tag(null);
            await g.ui.fadeOut();
            g.skipCeremony();
            while (!done) await wait(20);

            const cast = this._field(LUCK);
            await this._behind("split", play("sprint", "day", false, cast), () => g.renderer.split.show(cast.slice(0, 4).map((c, i) => () => this._chase(c, i))));
            await this._until("split", over);
            this._tag(null);
            await g.ui.fadeOut();
            g.renderer.split.show(null);
            await clear();
        } catch (e) {
            // leave the stadium as it would have been left
            this._tag(null);
            await g.ui.fadeOut();
            g.renderer.split.show(null);
            g.skipCeremony();
            if (g.stage === "event") await clear();
            throw e;
        }
    }

    /** Over a runner's shoulder, each from a little further round. */
    private _chase(c: Competitor, i: number): Shot {
        const p = this._game.athleteFor(c).root.position;
        const out = 2.1 + i * 0.35;
        return { position: new Vector3(p.x - 4.4, 2.0, p.z + (i % 2 ? out : -out)), target: new Vector3(p.x + 2.4, 1.05, p.z), fov: 0.78 };
    }

    private async _title(): Promise<void> {
        const g = this._game;
        await g.setVenue("stadium");
        g.enterMenus();
        g.setAttractMode("orbit");
        await g.renderer.ready();
    }

    private _report(trials: Report["trials"]): Report {
        const g = this._game;
        const m = g.machine.data;
        const engine = g.renderer.engine;
        const pair = (v: number[]) => (v.length ? { median: summary(v).median, p95: summary(v).p95 } : null);
        const all = SCENES.filter((s) => this._frames.get(s.id)?.length);
        const every = all.flatMap((s) => this._frames.get(s.id)!.map((f) => ({ ...f, scene: s.name })));
        const { renderer, vendor, version } = engine.getInfo();
        // not to be translated
        if (!this._clock.works) this._notes.push("The browser would not say how long the graphics chip took.");
        // not to be translated
        if (m.cap) this._notes.push(`Held to ${m.cap} frames a second by the frame cap.`);
        const tenth = (v: number) => Math.round(v * 10) / 10;
        return {
            podiumParty: "benchmark",
            game: __PP_VERSION__,
            when: new Date().toISOString(),
            machine: {
                graphics: renderer,
                vendor,
                driver: version,
                processors: navigator.hardwareConcurrency ?? 0,
                memoryAtLeastGB: (navigator as { deviceMemory?: number }).deviceMemory ?? 0,
                // not to be translated
                screen: `${Math.round(screen.width * devicePixelRatio)} by ${Math.round(screen.height * devicePixelRatio)}`,
                ...platform.about,
                titleAfterSeconds: tenth(g.readyAt / 1000),
            },
            picture: {
                preset: m.preset,
                pickedAtFirst: m.picked,
                // not to be translated
                window: `${innerWidth} by ${innerHeight}, ${platform.window}`,
                // not to be translated
                drawn: `${engine.getRenderWidth()} by ${engine.getRenderHeight()}`,
                resolution: m.resolution,
                shadows: m.shadows,
                ink: m.post,
                lens: m.lens,
                crowd: m.crowd,
                edges: m.edges,
                vsync: m.vsync,
                cap: m.cap,
            },
            overall: summary(every.map((f) => f.took)),
            scenes: all.map((s) => ({
                id: s.id,
                name: s.name,
                loading: tenth(this._loading.get(s.id) ?? 0),
                ...summary(this._frames.get(s.id)!.map((f) => f.took)),
                script: pair(this._frames.get(s.id)!.map((f) => f.work))!,
                gpu: pair(this._gpu.get(s.id)!),
            })),
            hitches: every
                .sort((a, b) => b.took - a.took)
                .slice(0, 12)
                .map((f) => ({ ms: tenth(f.took), script: tenth(f.work), scene: f.scene, at: tenth(f.at) })),
            trials,
            notes: this._notes,
        };
    }
}
