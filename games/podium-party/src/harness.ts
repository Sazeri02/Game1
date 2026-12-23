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
    // what a button says, in English: the harnesses press "Start event" whatever is printed on it
    const patterns: [RegExp, string][] = [];
    w.__say = t;
    w.__english = (said: string): string => {
        const words = inUse();
        if (!patterns.length)
            // (not "{name}: {what}", which is anything at all)
            for (const [key, all] of Object.entries(words).filter(([key]) => /\p{L}/u.test(key.replace(/\{\w+\}/g, ""))))
                for (const text of all.split("¦")) patterns.push([new RegExp(`^${text.split(/\{\w+\}/).map((s) => s.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&")).join("(.*)")}$`, "i"), key]);
        // (what is printed in bits, "Player 2’s pad" beside "Ready", is looked up whole first and in bits after)
        const one = (s: string): string => {
            const plain = patterns.filter(([re]) => re.test(s)).sort((a, b) => b[1].replace(/\{\w+\}/g, "").length - a[1].replace(/\{\w+\}/g, "").length)[0];
            if (!plain) return s;
            const got = plain[0].exec(s)!.slice(1);
            let i = 0;
            const order = (words[plain[1]].split("¦")[0].match(/\{\w+\}/g) ?? []) as string[];
            return plain[1].replace(/\{\w+\}/g, (blank) => got[order.indexOf(blank)] ?? got[i++] ?? "");
        };
        return one(said.trim());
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
