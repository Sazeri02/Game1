import { CreateCylinder, CreatePlane, Mesh, Vector3 } from "../engine/babylon";
import { toonMaterial } from "../engine/toon";
import type { Athlete } from "../characters/athlete";
import { flagDataUrl } from "../game/nations";
import type { Competitor } from "../game/types";
import { hex } from "../world/geo";
import { EVENTS_LAYOUT } from "../world/layout";
import { MashRunner, clamp, difficultyFactor, noise, runStrideLength } from "./base";
import { FieldEvent } from "./fieldBase";
import { TONE } from "../ui/tone";
import { trait } from "../game/rivals";

const LJ = EVENTS_LAYOUT.longJump;

interface Jump {
    c: Competitor;
    a: Athlete;
    phase: "wait" | "run" | "angle" | "air" | "land" | "done";
    x: number;
    speed: number;
    t: number;
    angle: number;
    targetAngle: number;
    takeoffX: number;
    landX: number;
    flightT: number;
    height: number;
    mark: number;
    foul: boolean;
    vmax: number;
    err: number;
    lastFoot: number;
}

export class LongJump extends FieldEvent {
    private _jump: Jump | null = null;
    private readonly _runner = new MashRunner(11.8);
    private readonly _props: Mesh[] = [];
    private _slowmoDone = false;

    protected setup(): void {
        this.placeBench();
        for (const s of this.game.stadium.screens) this.game.stadium.drawScreen(s, "LONG JUMP", "FINAL", this.info.color);
        this.game.stadium.crowd.excitement = 0.3;
    }

    protected benchPosition(i: number): { pos: Vector3; heading: number } {
        return { pos: new Vector3(LJ.runwayStartX - 6 + (i % 4) * 1.1, 0, LJ.z - 3.2 - Math.floor(i / 4) * 1.2), heading: 0.3 };
    }

    public dispose(): void {
        for (const p of this._props) p.dispose();
        this.game.hud.speedlines(0);
    }

    protected simulate(c: Competitor): number {
        const nerve = trait(c, "nerve");
        const foul = Math.random() < (0.08 + 0.1 * (1 - c.skill)) * (1 - 0.5 * nerve);
        if (foul) return NaN;
        const base = 7.05 + 1.3 * c.skill + difficultyFactor(this.game) * 0.3;
        return Math.max(5.5, base + noise() * 0.25 * (1 - 0.35 * nerve));
    }

    protected async script(): Promise<void> {
        const g = this.game;
        g.cam.shot({ position: new Vector3(LJ.boardX + 6, 3.5, LJ.z + 11), target: new Vector3(LJ.boardX - 4, 0.6, LJ.z), fov: 0.8 }, true);
        g.hud.badge(this.info, "Final, three attempts");
        await this.showIntro();
        await this.runRounds();
        g.hud.hidePrompt();
        await this.wait(0.8);
        const winner = this.standings()[0];
        const wa = this.ath(winner);
        wa.play("celebrateJump", { fade: 0.3 });
        wa.setExpression("joy");
        g.cam.shot({ position: wa.position.add(new Vector3(2.5, 1.4, 3)), target: wa.position.add(new Vector3(0, 1, 0)), fov: 0.7 });
        g.audio.cheer(1, 3);
        g.stadium.drawScreensList("LONG JUMP RESULTS", this.standings().map((c) => ({ name: this.short(c), value: this.formatMark(this.best(c)) })));
        await this.wait(2.5);
        this.finishField();
    }

    protected async attempt(c: Competitor, showcase: boolean): Promise<number> {
        const g = this.game;
        const a = this.ath(c);
        const startX = LJ.boardX - 38;
        a.teleport(new Vector3(startX, 0, LJ.z), Math.PI / 2);
        a.play("ready", { fade: 0.2 });
        a.setExpression("determined");
        this._runner.speed = 0;
        g.input.resetMash();
        g.input.consumeMash();
        this._slowmoDone = false;
        const j: Jump = {
            c,
            a,
            phase: "wait",
            x: startX,
            speed: 0,
            t: 0,
            angle: 0,
            targetAngle: 41 + noise() * (4 + 6 * (1 - c.skill)),
            takeoffX: 0,
            landX: 0,
            flightT: 1,
            height: 1,
            mark: NaN,
            foul: false,
            vmax: 9.7 + 1.55 * c.skill + difficultyFactor(g) * 0.25 + noise() * 0.15,
            err: Math.abs(noise()) * (0.12 + 0.35 * (1 - c.skill)) * (1 - 0.35 * trait(c, "nerve")),
            lastFoot: 0,
        };
        this._jump = j;
        g.hud.lowerThird("", flagDataUrl(c.nation, 66, 44), c.name, this.attemptNote(c, this.round));
        g.cam.follow(() => this._shot(j), true, 4, 6);
        if (c.isPlayer) {
            g.hud.prompt(["←", "→"], "Mash to sprint down the runway");
            g.hud.touch(["l", "r", "a"], "JUMP");
            await this.until(() => g.input.consumeMash().good > 0 || g.input.bot);
        } else {
            await this.wait(1.2);
        }
        g.hud.hideLowerThird();
        j.phase = "run";
        await this.until(() => j.phase === "done");
        g.hud.hideGauge();
        g.hud.hideMeter();
        g.hud.touch(null);
        return j.mark;
    }

    private _shot(j: Jump): { position: Vector3; target: Vector3; fov: number } {
        const x = j.a.position.x;
        if (j.phase === "air" || j.phase === "land" || j.phase === "done" || x > LJ.boardX - 6) {
            const cx = Math.max(LJ.boardX + 3, Math.min(x, LJ.boardX + 7));
            return { position: new Vector3(cx + 0.5, 1.8, LJ.z + 7.5), target: new Vector3(cx + 0.6, 0.7, LJ.z), fov: 0.75 };
        }
        const k = clamp(j.speed / 11, 0, 1);
        return { position: new Vector3(x + 2.5 + k * 1.5, 1.5 + k * 0.3, LJ.z + 5.2), target: new Vector3(x + 1.5 + k, 0.9, LJ.z), fov: 0.72 + k * 0.15 };
    }

    protected tick(dt: number): void {
        const j = this._jump;
        if (!j) return;
        const g = this.game;
        const a = j.a;
        const isP = j.c.isPlayer;
        j.t += dt;
        switch (j.phase) {
            case "run": {
                if (isP) {
                    this._runner.update(dt, g.input.consumeMash(), g.input.mashRate(0.55));
                    j.speed = this._runner.speed;
                    g.hud.meter(j.speed / this._runner.maxSpeed, `${(j.speed * 3.6).toFixed(0)} km/h`);
                    g.hud.speedlines((j.speed - 9) / 3);
                    a.effort = clamp(this._runner.rate / 12, 0, 1);
                    if (a.expression !== "effort") a.setExpression("effort");
                    const toBoard = LJ.boardX - (j.x + 0.15);
                    if (toBoard < 9) g.hud.prompt(["SPACE"], toBoard > 0 ? `Take off at the board, ${toBoard.toFixed(1)} m to go` : "JUMP!");
                    if (g.input.pressed("action")) this._takeoff(j);
                    else if (g.input.bot && j.x + 0.15 + j.speed * dt >= LJ.boardX - 0.05) {
                        j.x = LJ.boardX - 0.2;
                        this._takeoff(j);
                    }
                } else {
                    j.speed = j.vmax * (1 - Math.exp(-j.t / 1.0));
                    // take off exactly at the chosen spot even if this frame would step past it
                    if (j.x + 0.15 + j.speed * dt >= LJ.boardX - j.err) {
                        j.x = LJ.boardX - j.err - 0.15;
                        this._takeoff(j);
                    }
                }
                j.x += j.speed * dt;
                a.position.x = j.x;
                a.anim.params.phase += (j.speed * dt) / runStrideLength(j.speed);
                a.anim.params.speed = clamp(j.speed / 10.5, 0, 1);
                a.play("run", { fade: 0.2 });
                this._steps(j);
                if (j.phase === "run" && j.x > LJ.pitStartX - 0.6) {
                    // ran through without jumping
                    j.foul = true;
                    j.mark = NaN;
                    j.phase = "land";
                    j.t = 0;
                    a.play("stumble", { fade: 0.1, restart: true });
                    this._result(j);
                }
                break;
            }
            case "angle": {
                const holding = isP ? g.input.down("action") || g.input.bot : j.angle < j.targetAngle;
                if (holding) j.angle = Math.min(80, j.angle + g.realDt * 100);
                g.hud.gauge(j.angle, 45, 6 * g.hype.window);
                j.x += j.speed * 0.15 * dt;
                a.position.x = j.x;
                if (isP && g.input.bot && j.angle >= 44) this._launch(j);
                else if (!holding || j.angle >= 80) this._launch(j);
                break;
            }
            case "air": {
                const u = clamp(j.t / j.flightT, 0, 1);
                j.x = j.takeoffX + (j.landX - 0.35 - j.takeoffX) * u;
                a.position.x = j.x;
                a.position.y = 4 * j.height * u * (1 - u);
                a.anim.params.amount = u;
                if (u > 0.72 && !this._slowmoDone) {
                    this._slowmoDone = true;
                    g.slowMo(0.3, 0.45);
                }
                if (u >= 1) {
                    a.position.y = 0;
                    j.phase = "land";
                    j.t = 0;
                    a.play("sandLand", { fade: 0.08, restart: true });
                    a.squash(-0.3);
                    g.audio.sand();
                    g.fx.burst("sand", new Vector3(j.landX, 0.1, LJ.z), 90, 0.35, 1);
                    if (g.save.data.settings.cameraShake) g.cam.shake(0.06, 0.3);
                    this._pin(j);
                    this._result(j);
                }
                break;
            }
            case "land": {
                if (j.t > 2.6) {
                    j.phase = "done";
                    a.position.y = 0;
                }
                break;
            }
        }
    }

    private _steps(j: Jump): void {
        if (!j.c.isPlayer) return;
        const step = Math.floor(j.a.anim.params.phase * 2);
        if (step !== j.lastFoot) {
            j.lastFoot = step;
            this.game.audio.step(0.6 + (j.speed / 12) * 0.5);
        }
    }

    private _takeoff(j: Jump): void {
        const g = this.game;
        j.phase = "angle";
        j.t = 0;
        j.takeoffX = j.x;
        j.foul = j.x + 0.15 > LJ.boardX;
        j.angle = 8;
        g.setTimeScale(0.3);
        j.a.squash(-0.12);
        g.audio.thud(0.4);
        if (j.c.isPlayer) {
            g.hud.prompt(["HOLD SPACE"], "Release inside the marked angle");
            g.hud.speedlines(0);
            const off = LJ.boardX - (j.x + 0.15);
            const perfect = off < 0.08 * g.hype.window;
            if (!j.foul) g.hud.popup(perfect ? "PERFECT BOARD!" : `-${off.toFixed(2)} m`, 50, 60, perfect ? TONE.great : TONE.paper);
            if (this.isP1(j.c)) {
                if (j.foul) {
                    this.bump("fouls");
                    g.hype.add(-0.6);
                } else if (perfect) {
                    this.bump("perfectBoards");
                    g.hype.add(1.2);
                }
            }
        }
    }

    private _launch(j: Jump): void {
        const g = this.game;
        g.setTimeScale(1);
        const th = (j.angle * Math.PI) / 180;
        const v = j.speed;
        let d = (0.74 * v * v * Math.sin(2 * th)) / 9.81;
        d *= 1 - 0.25 * Math.pow((j.angle - 44) / 30, 2);
        d = Math.max(1.5, d);
        j.landX = j.takeoffX + 0.15 + d;
        j.mark = j.foul ? NaN : j.landX - LJ.boardX;
        j.flightT = 0.5 + d * 0.065;
        j.height = clamp(d * Math.tan(th) * 0.12, 0.3, 1.3);
        j.phase = "air";
        j.t = 0;
        j.a.play("jumpAir", { fade: 0.08 });
        j.a.anim.params.amount = 0;
        j.a.squash(0.25);
        j.a.setExpression(j.c.isPlayer ? "surprised" : "determined");
        g.audio.whoosh(0.9, 0.3);
        g.hud.hideGauge();
        g.hud.hidePrompt();
        g.hud.hideMeter();
        const inZone = Math.abs(j.angle - 45) <= 6 * g.hype.window;
        g.hud.popup(`${Math.round(j.angle)}°`, 50, 62, inZone ? TONE.good : TONE.warn);
        if (this.isP1(j.c) && !j.foul) {
            if (Math.abs(j.angle - 45) <= 2 * g.hype.window) {
                this.bump("perfectAngles");
                g.hype.add(0.6);
            } else if (inZone) g.hype.add(0.2);
        }
        g.fx.burst("dust", new Vector3(j.takeoffX + 0.2, 0.05, LJ.z), 10, 0.2);
    }

    private _result(j: Jump): void {
        const g = this.game;
        const isP = j.c.isPlayer;
        if (j.foul || !isFinite(j.mark)) {
            g.hud.banner("FOUL", { color: TONE.bad, sub: "red flag!", ms: 1800 });
            g.audio.aww();
            g.audio.bad();
            j.a.setExpression("sad", 2.5);
            return;
        }
        const pb = this.best(j.c);
        const great = j.mark >= 8.2;
        g.hud.banner(`${j.mark.toFixed(2)} m`, { sub: !isFinite(pb) || j.mark > pb ? (isP ? "new best!" : j.c.name) : isP ? "" : j.c.name, ms: 2200, color: great ? TONE.great : undefined });
        g.audio.cheer(great ? 1 : 0.6, 2.5);
        g.stadium.crowd.cheer(great ? 1 : 0.6, 0.3);
        if (great) g.audio.applause(3, 1);
        j.a.setExpression(great ? "joy" : "happy", 2.4);
    }

    private _pin(j: Jump): void {
        const s = this.game.scene;
        const pole = CreateCylinder("pin", { diameter: 0.03, height: 0.5, tessellation: 5 }, s);
        pole.position.set(j.landX - 0.05, 0.25, LJ.z + LJ.pitWidth / 2 + 0.15);
        pole.material = toonMaterial(s, "steel", { color: hex("#5d5874") });
        const flag = CreatePlane("pinFlag", { width: 0.22, height: 0.15, sideOrientation: Mesh.DOUBLESIDE }, s);
        flag.parent = pole;
        flag.position.set(0.11, 0.17, 0);
        flag.material = toonMaterial(s, j.c.isPlayer ? "pinPlayer" : "pinAI", { color: hex(j.c.isPlayer ? TONE.great : TONE.bad), backFaceCulling: false });
        this._props.push(pole);
    }
}
