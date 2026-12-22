import type { Game } from "../game/game";
import { middle, settle } from "../game/machine";
import { ICONS } from "./icons";
import { phrase } from "./glyphs";
import { backBar, bar, pageTitle, slider } from "./parts";
import { h } from "./ui";
import "./calibrate.css";
import { shown, t, tr } from "../text/t";

const BEAT = 0.62;
/** The first few are for finding the rhythm; the rest count. */
const LEAD_IN = 3;
const COUNT = 11;

/**
 * How late the picture and the sound arrive, found by tapping along to each. Televisions sit on
 * pictures and wireless headphones on sound; every timing window in the game allows for the answer.
 */
export function calibrate(game: Game, back: () => void, over: boolean): void {
    const m = game.machine.data;
    let run: { kind: "eye" | "ear"; t: number; taps: number[]; hit: Set<number> } | null = null;
    const lead = game.audio.lead;
    let clicked = false;

    const marks = Array.from({ length: COUNT + LEAD_IN }, () => h("i", { class: "cal-mark" }));
    const track = h("div", { class: "cal-track" }, h("b", { class: "cal-line" }), ...marks);
    const say = h("p", { class: "cal-say", role: "status" });
    const sliders = h("div", {});
    const eye = bar(t("Test the picture"), () => start("eye"), { icon: ICONS.play, primary: true, slim: true });
    const ear = bar(t("Test the sound"), () => start("ear"), { icon: ICONS.sound, slim: true });
    const zero = bar(t("Allow nothing"), () => {
        m.displayLag = m.audioLag = 0;
        keep();
    }, { slim: true });

    const ms = (v: number) => t("{n} ms", { n: `${v > 0 ? "+" : ""}${Math.round(v)}` });
    const keep = () => {
        game.applyMachine();
        sliders.replaceChildren(
            slider(t("The picture is late by"), () => m.displayLag, (v) => ((m.displayLag = v), game.applyMachine()), { show: ms, range: [-40, 250, 5] }),
            slider(t("The sound is late by"), () => m.audioLag, (v) => ((m.audioLag = v), game.applyMachine()), { show: ms, range: [-40, 400, 5] })
        );
    };
    const idle = (text: string) => {
        run = null;
        game.audio.lead = Math.max(0, m.audioLag - m.displayLag) / 1000;
        el.classList.remove("running", "blind");
        say.replaceChildren(shown(text));
    };
    const start = (kind: "eye" | "ear") => {
        run = { kind, t: -0.5, taps: [], hit: new Set() };
        // the clicks must come out exactly when they are asked for, or the test would measure its own correction
        game.audio.lead = 0;
        el.classList.add("running");
        el.classList.toggle("blind", kind === "ear");
        say.replaceChildren(phrase(kind === "eye" ? tr("Press {action} as each light crosses the line.") : tr("Close your eyes if you like. Press {action} on every click.")));
        game.ui.setFocus(null, false);
    };
    const finish = () => {
        const { kind, taps } = run!;
        if (taps.length < 5) {
            idle(t("Not enough taps to go on. Have another go when you are ready."));
            return game.ui.setFocus(kind === "eye" ? eye : ear, false);
        }
        const late = middle(taps) * 1000;
        if (kind === "eye") m.displayLag = settle(late, 250);
        else m.audioLag = settle(late, 400);
        keep();
        const got = kind === "eye" ? m.displayLag : m.audioLag;
        idle(`${got === 0 ? t("Bang on time.") : t(got > 0 ? "About {n} ms late." : "About {n} ms early.", { n: Math.abs(got) })} ${kind === "eye" ? t("Now the sound, if you like.") : t("The game will allow for that.")}`);
        game.ui.setFocus(kind === "eye" ? ear : done, false);
    };
    const frame = (dt: number) => {
        if (!el.isConnected) return stop();
        if (!run) return;
        run.t += dt;
        const { t, kind } = run;
        marks.forEach((mark, i) => {
            const at = (i + 1) * BEAT;
            const x = 50 + (at - t) * 34;
            mark.style.left = `${x}%`;
            mark.style.opacity = x > 100 || x < 0 ? "0" : "1";
            if (kind === "ear") game.audio.cue(`cal:${i}`, at - t, 1, (when) => game.audio.blip(i < LEAD_IN ? 0.8 : 1.4, when));
        });
        if (clicked || (["action", "ok", "left", "right"] as const).some((a) => game.input.pressed(a))) {
            clicked = false;
            const n = Math.round(t / BEAT);
            // a press half-way between two belongs to neither
            if (n > LEAD_IN && n <= COUNT + LEAD_IN && !run.hit.has(n) && Math.abs(t - n * BEAT) < BEAT * 0.48) {
                run.hit.add(n);
                run.taps.push(t - n * BEAT);
                marks[n - 1].classList.add("hit");
            }
        }
        if (t > (COUNT + LEAD_IN + 0.8) * BEAT) {
            for (const mark of marks) mark.classList.remove("hit");
            finish();
        }
    };
    const stop = () => {
        game.frameHooks.delete(frame);
        game.audio.lead = lead;
        game.applySettings();
    };
    const leave = () => {
        if (run) {
            const was = run.kind;
            idle(t("Stopped. Nothing was changed."));
            return game.ui.setFocus(was === "eye" ? eye : ear, false);
        }
        stop();
        back();
    };
    const done = backBar(leave);
    // a mouse taps too: anywhere on the track
    track.addEventListener("pointerdown", () => (clicked = !!run));
    const el = h(
        "div",
        { class: "programme settings calibrate" },
        pageTitle(t("Timing")),
        h("div", { class: "panel" }, h("p", { class: "cal-why" }, t("If your taps feel right and score wrong, the picture or the sound is reaching you late. Tap along, and the game will meet you there.")), track, say, h("div", { class: "row cal-tests" }, eye, ear, zero), sliders, h("div", { class: "set-foot" }, done))
    );
    keep();
    idle(t("Start with the picture. Fourteen lights; the first three are for practice."));
    game.frameHooks.add(frame);
    if (over) game.ui.overlay(el, { onBack: leave, focus: eye });
    else game.ui.show(el, { onBack: leave, focus: eye });
}
