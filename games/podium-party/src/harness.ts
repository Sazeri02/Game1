import { hands } from "./game/hands";
import { LIST, NOTES } from "./game/notes";
import * as Circuit from "./game/circuitRules";
import * as Season from "./game/season/season";
import { seasonGo } from "./ui/season";
import { Capture } from "./capture";
import { query } from "./debug";
import { EVENT_ORDER } from "./game/types";
import type { Game } from "./game/game";
import { rivalById, rivalCompetitor } from "./game/rivals";
import { platform } from "./platform";
import { inUse, t } from "./text/t";
import { EVENTS_LAYOUT } from "./world/layout";
import * as Screens from "./ui/screens";
import { feedback } from "./ui/feedback";
import { fullGame } from "./ui/fullGame";
import { partyHub } from "./ui/partyNight";

declare module "./game/game" {
    interface Game {
        advance(seconds: number, step?: number, render?: boolean, fast?: boolean): Promise<void>;
        eventIds(): string[];
    }
}

/**
 * What the browser harnesses in tools/ hold on to. Loaded only when `__PP_DEBUG__` is on, so it is
 * not in a release build at all.
 */
export function installHarness(game: Game): void {
    const w = window as unknown as Record<string, unknown>;
    w.__game = game;
    w.__screens = { ...Screens, partyHub, seasonGo, ...(__PP_DEMO__ ? { fullGame, feedback } : {}) };
    w.__platform = platform;
    w.__layout = EVENTS_LAYOUT;
    w.__hands = hands;
    w.__notes = NOTES;
    w.__list = LIST;
    const capture = new Capture(game);
    w.__capture = capture;
    if (query("capture")) capture.byHand();
    w.__cast = (id: string) => rivalCompetitor(rivalById(id)!, "normal");
    // a season with luck of the harness's own choosing
    w.__season = (game: Game, slot: number, seed: number) => {
        game.save.data.season = Season.newSeason(slot, seed, { nation: game.save.data.profile.nation });
        seasonGo(game);
    };
    // (and its engine, so that a picture of week five does not need four weeks of running)
    w.__seasonal = Season;
    w.__daily = Circuit;
    // what a button says, in English: the harnesses press "Start event" whatever is printed on it. Two
    // sentences can have one translation ("Party" and "Company" are both Компания), so it is a list
    const patterns: { re: RegExp; key: string; words: number; order: string[] }[] = [];
    w.__say = t;
    w.__english = (said: string): string[] => {
        const words = inUse();
        if (!patterns.length)
            // (not "{name}: {what}", which is anything at all)
            for (const [key, all] of Object.entries(words).filter(([key]) => /\p{L}/u.test(key.replace(/\{\w+\}/g, ""))))
                for (const text of all.split("¦")) {
                    const bits = text.split(/\{\w+\}/);
                    patterns.push({ key, re: new RegExp(`^${bits.map((s) => s.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&")).join("(.*)")}$`, "i"), words: bits.join("").length, order: text.match(/\{\w+\}/g) ?? [] });
                }
        // the ones with most of their own words in what is printed
        const fits = patterns.filter(({ re }) => re.test(said.trim()));
        const most = Math.max(0, ...fits.map((p) => p.words));
        if (!most) return [said.trim()];
        return fits.filter((p) => p.words === most).map(({ key, re, order }) => {
            const got = re.exec(said.trim())!.slice(1);
            return key.replace(/\{\w+\}/g, (blank) => got[order.indexOf(blank)] ?? "");
        });
    };
    game.eventIds = () => EVENT_ORDER.slice();

    // a macrotask without a timer's 4 ms floor, for harnesses that play for hours
    const channel = new MessageChannel();
    const waiting: (() => void)[] = [];
    channel.port1.onmessage = () => waiting.shift()?.();
    const yieldFast = () => new Promise<void>((r) => (waiting.push(r), channel.port2.postMessage(0)));
    const yieldTimer = () => new Promise<void>((r) => setTimeout(r, 0));

    /**
     * Steps the simulation by `seconds` in fixed `step`s, yielding between steps so async event
     * scripts keep running, then renders one frame. `fast` yields without a timer: wall-clock timers
     * (the screen wipe) then lag far behind game time.
     */
    game.advance = async (seconds, step = 1 / 30, render = true, fast = false) => {
        let t = 0;
        while (t < seconds - 1e-6) {
            const dt = Math.min(step, seconds - t);
            await game.step(dt);
            t += dt;
            await (fast ? yieldFast() : yieldTimer());
        }
        if (render) game.scene.render(), game.film.frame(seconds);
    };
}
