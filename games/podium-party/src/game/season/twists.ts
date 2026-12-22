import type { ICONS } from "../../ui/icons";
import type { MoodName } from "../../world/mood";
import { tr } from "../../text/t";
import { EVENT_INFOS, type EventId } from "../types";
import type { House } from "./house";

// One thing about every meeting is not as usual. Some of it is for the events to know about (`house`),
// some of it is only how the evening is scored.

export interface Twist {
    name: string;
    what: string;
    icon: keyof typeof ICONS;
    house?: House;
    /** every event in the open air is run in the rain */
    rain?: true;
    /** the whole meeting is at this hour */
    hour?: MoodName;
    /** what viewers make of the idea by itself */
    interest: number;
    /** which events it can be used on (default: any) */
    fits?: (events: readonly EventId[]) => boolean;
}

/** Events where everybody gets three goes. */
export const THREE_GOES: readonly EventId[] = ["longJump", "javelin", "hammer", "poleVault", "highJump", "weightlifting", "dive"];
const outdoors = (id: EventId) => EVENT_INFOS[id].venue === "stadium";

export const TWISTS = {
    storm: { name: tr("Storm warning"), what: tr("Rain on everything that has no roof."), icon: "rain", rain: true, interest: 4, fits: (e) => e.filter(outdoors).length > 1 },
    double: { name: tr("Double or nothing much"), what: tr("The last event counts twice."), icon: "star", interest: 2 },
    oneGo: { name: tr("One go each"), what: tr("The coach leaves early. One attempt instead of three."), icon: "flag", house: { attempts: 1 }, interest: 4, fits: (e) => e.some((id) => THREE_GOES.includes(id)) },
    knockout: { name: tr("Musical chairs"), what: tr("The bottom two go home after every event. You could be one of them."), icon: "fast", interest: 5 },
    pairs: { name: tr("In pairs"), what: tr("You are drawn with {rival}. Both your places count."), icon: "players", interest: 3 },
    fast: { name: tr("The tape runs fast"), what: tr("Everything is a little quicker than it should be. So is your music."), icon: "stopwatch", house: { pace: 1.1 }, interest: 4 },
    fullHouse: { name: tr("Full house"), what: tr("The crowd warms up twice as fast, and forgets just as quickly."), icon: "cheer", house: { gain: 1.8, fade: 5 }, interest: 3 },
    library: { name: tr("Quiet, please"), what: tr("The neighbours have complained. The crowd is slow to start, but viewers love a SHOWTIME twice as much."), icon: "muted", house: { gain: 0.6 }, interest: 1 },
    sealed: { name: tr("Sealed envelope"), what: tr("Nobody is told what the last event is until it starts."), icon: "paper", interest: 3 },
    grudge: { name: tr("Somebody asked for you"), what: tr("{rival} is on form tonight. Finish ahead every time for three points more."), icon: "crossed", interest: 4 },
    foam: { name: tr("Fancy dress"), what: tr("The rivals have to wear the heads. They cannot see much."), icon: "hat", house: { heads: true, form: { "*": -0.05 } }, interest: 5 },
    late: { name: tr("After the news"), what: tr("All of it under the lights."), icon: "night", hour: "night", interest: 2 },
} as const satisfies Record<string, Twist>;

export type TwistId = keyof typeof TWISTS;
export const TWIST_IDS = Object.keys(TWISTS) as TwistId[];
export const twist = (id: TwistId): Twist => TWISTS[id];
