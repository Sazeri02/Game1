import { tr } from "../../text/t";
import type { House } from "./house";

/** Somebody who would like their name on your vest. Every offer gives with one hand. */
export interface Sponsor {
    name: string;
    slogan: string;
    /** what you get out of it, and what they do */
    gives: string;
    takes: string;
    weeks: number;
    house?: House;
    /** viewers, multiplied */
    audience?: number;
    /** season points for a win, and for anything else, multiplied */
    win?: number;
    other?: number;
    /** what a blooper and a personal best are worth to viewers, multiplied */
    blooper?: number;
    best?: number;
    /** every event in the open air is run in the rain, or everything at night */
    rain?: true;
    night?: true;
}

export const SPONSORS = {
    umbrella: { name: tr("Grimsdyke Umbrellas"), slogan: tr("It will."), gives: tr("A fifth more viewers"), takes: tr("They have arranged for rain. All of it, outdoors"), weeks: 2, audience: 1.2, rain: true },
    tea: { name: tr("Slow Morning Tea"), slogan: tr("There is no hurry."), gives: tr("Timing is a little kinder"), takes: tr("The crowd nods off: it warms up more slowly"), weeks: 3, house: { window: 1.14, gain: 0.7 } },
    polish: { name: tr("Thrupp & Sons Brass Polish"), slogan: tr("Second place shows."), gives: tr("Winning a meeting is worth half as much again"), takes: tr("Anything else is worth half"), weeks: 2, win: 1.5, other: 0.5 },
    pickles: { name: tr("Marrow & Daughters Pickles"), slogan: tr("Go on, then."), gives: tr("Every blooper brings in twice the viewers"), takes: tr("Getting it right brings in fewer"), weeks: 3, blooper: 2, audience: 0.92 },
    clocks: { name: tr("Tock Brothers Clocks"), slogan: tr("Nearly right, all day."), gives: tr("A personal best brings in three times the viewers"), takes: tr("Their clock runs a shade fast, and so do you"), weeks: 2, best: 3, house: { pace: 1.06 } },
    candles: { name: tr("Holloway Candles"), slogan: tr("For when it goes off again."), gives: tr("More viewers, all of them up late"), takes: tr("Everything at night, against rivals who slept well"), weeks: 2, night: true, audience: 1.15, house: { form: { "*": 0.04 } } },
    boots: { name: tr("Clodhopper Boots"), slogan: tr("You will know you have them on."), gives: tr("The rivals have to wear them too, and slow down"), takes: tr("So do you: timing is a little stricter"), weeks: 2, house: { window: 0.9, form: { "*": -0.07 } } },
    trumpets: { name: tr("Fanfare Trumpets"), slogan: tr("Louder than necessary."), gives: tr("The crowd warms up half as fast again"), takes: tr("And goes quiet the moment you stop"), weeks: 3, house: { gain: 1.5, fade: 6 } },
} as const satisfies Record<string, Sponsor>;

export type SponsorId = keyof typeof SPONSORS;
export const SPONSOR_IDS = Object.keys(SPONSORS) as SponsorId[];
export const sponsor = (id: SponsorId): Sponsor => SPONSORS[id];
