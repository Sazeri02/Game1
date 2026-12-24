import { tr } from "../text/t";
import type { SaveData } from "./save";

// Everything there is to be given, and what for. All of it is for show: nothing in here makes
// anybody faster, except at laughing. There are several ways in, so that a bad evening earns
// something as well: turning up, playing well, going wrong, the Season, the circuit and a party.

/** What is counted towards it. */
export type Track = "stars" | "ticks" | "events" | "bloopers" | "weeks" | "seasons" | "crowns" | "circuits" | "parties" | "parcel";
export type Kind = "kit" | "shoes" | "accessory" | "celebration" | "look" | "song" | "crowd" | "booth" | "difficulty";

export interface Unlock {
    id: string;
    name: string;
    kind: Kind;
    track: Track;
    need: number;
    /** the rival whose parcel it comes in */
    from?: string;
}

const T: [id: string, name: string, kind: Kind, track: Track, need: number, from?: string][] = [
    // the coach's notes: for doing it properly
    ["shades", tr("Shades"), "accessory", "stars", 3],
    ["goldSpikes", tr("Gold spikes"), "shoes", "stars", 6],
    ["sweatbands", tr("Sweatbands"), "accessory", "stars", 10],
    ["laurel", tr("Laurel wreath"), "accessory", "stars", 14],
    ["legend", tr("Legend rivals"), "difficulty", "stars", 18],
    ["robot", tr("The robot"), "celebration", "stars", 22],
    ["twoInks", tr("Two inks"), "look", "stars", 26],
    ["broadcast", tr("The broadcast vest"), "kit", "stars", 30],
    // Babs's list: for doing it again, on purpose
    ["headset", tr("Commentator’s headset"), "accessory", "ticks", 5],
    ["blazer", tr("Babs’s second-best blazer"), "kit", "ticks", 15],
    // turning up
    ["strut", tr("Promenade Strut"), "song", "events", 3],
    ["bow", tr("Take a bow"), "celebration", "events", 7],
    ["dots", tr("Polka dots"), "kit", "events", 13],
    ["holidays", tr("Ray’s holidays"), "booth", "events", 20],
    ["slippers", tr("Carpet slippers"), "shoes", "events", 30],
    ["guitar", tr("Air guitar"), "celebration", "events", 42],
    ["wornTape", tr("Worn tape"), "look", "events", 60],
    ["tux", tr("Dinner jacket"), "kit", "events", 90],
    // going wrong
    ["plaster", tr("Sticking plaster"), "accessory", "bloopers", 4],
    ["testCard", tr("Test card"), "kit", "bloopers", 9],
    ["meantIt", tr("I meant that"), "celebration", "bloopers", 15],
    ["ducks", tr("Rubber ducks"), "crowd", "bloopers", 22],
    ["silver", tr("Babs and the silver"), "booth", "bloopers", 30],
    // the Season
    ["oldSet", tr("The old set"), "look", "weeks", 2],
    ["umbrellas", tr("Umbrellas"), "crowd", "weeks", 4],
    ["tea", tr("Tea break"), "celebration", "weeks", 6],
    ["onAir", tr("Ten Weeks on Air"), "song", "weeks", 8],
    ["wellies", tr("Wellingtons"), "shoes", "weeks", 13],
    ["postcard", tr("Postcard"), "look", "seasons", 1],
    ["canals", tr("Everything about canals"), "booth", "seasons", 2],
    ["goodnight", tr("Goodnight, Harbour"), "song", "crowns", 1],
    // the circuit, day by day
    ["sunsets", tr("Sunset fades"), "shoes", "circuits", 1],
    ["deckchair", tr("Deckchair stripes"), "kit", "circuits", 4],
    ["sunsetPrint", tr("Sunset print"), "look", "circuits", 10],
    // company
    ["balloons", tr("Balloons"), "crowd", "parties", 1],
    ["conga", tr("Conga for One"), "song", "parties", 3],
    // and twelve parcels
    ["quicks", tr("Vance’s quicks"), "shoes", "parcel", 1, "vance"],
    ["sleepMask", tr("Okafor’s sleep mask"), "accessory", "parcel", 1, "okafor"],
    ["pencil", tr("Lund’s pencil"), "accessory", "parcel", 1, "lund"],
    ["knit", tr("Mrs Wrona’s jumper"), "kit", "parcel", 1, "wrona"],
    ["filmShades", tr("Ferran’s spare sunglasses"), "accessory", "parcel", 1, "ferran"],
    ["paperCrown", tr("Paper crown"), "accessory", "parcel", 1, "arata"],
    ["clubVest", tr("Duval’s first vest"), "kit", "parcel", 1, "duval"],
    ["shells", tr("Whitlock’s shells"), "accessory", "parcel", 1, "whitlock"],
    ["watch", tr("Desta’s watch"), "accessory", "parcel", 1, "desta"],
    ["helmet", tr("Quintero’s old helmet"), "accessory", "parcel", 1, "quintero"],
    ["bobble", tr("Halvorsen’s hat"), "accessory", "parcel", 1, "halvorsen"],
    ["foamHands", tr("Foam hands"), "crowd", "parcel", 1, "clarke"],
];
export const UNLOCKS: readonly Unlock[] = T.map(([id, name, kind, track, need, from]) => ({ id, name, kind, track, need, from }));
export const unlockById = (id: string): Unlock | undefined => UNLOCKS.find((u) => u.id === id);
export const keepsake = (rival: string): Unlock => UNLOCKS.find((u) => u.from === rival)!;

/** What it is, in a word. */
export const KINDS: Record<Kind, string> = { kit: tr("kit"), shoes: tr("shoes"), accessory: tr("accessory"), celebration: tr("celebration"), look: tr("picture"), song: tr("song"), crowd: tr("for the crowd"), booth: tr("for the booth"), difficulty: tr("difficulty") };
/** How to come by it, for one and for more than one. {n} is how many. */
export const WAYS: Record<Track, readonly [one: string, other: string]> = {
    stars: [tr("One of the coach’s stars"), tr("{n} of the coach’s stars")],
    ticks: [tr("One thing off Babs’s list"), tr("{n} things off Babs’s list")],
    events: [tr("Finish an event"), tr("Finish {n} events")],
    bloopers: [tr("Go wrong once"), tr("Go wrong in {n} different ways")],
    weeks: [tr("A week of the Season"), tr("{n} weeks of the Season")],
    seasons: [tr("Finish a Season"), tr("Finish {n} Seasons")],
    crowns: [tr("Win the Games at the end of a Season"), tr("Win the Games at the end of {n} Seasons")],
    circuits: [tr("Finish a Sunset Circuit"), tr("Finish {n} Sunset Circuits")],
    parties: [tr("See a party night through"), tr("See {n} party nights through")],
    parcel: [tr("In a parcel from {rival}"), tr("In {n} parcels from {rival}")],
};

/** How far along each track somebody is. */
export function progress(d: Pick<SaveData, "notes" | "ticks" | "career" | "bloopers" | "seasons" | "circuit">, u: Unlock): number {
    switch (u.track) {
        case "stars": return Object.values(d.notes).reduce((n, l) => n + (l?.length ?? 0), 0);
        case "ticks": return Object.values(d.ticks).reduce((n, l) => n + (l?.length ?? 0), 0);
        case "events": return d.career.events;
        case "bloopers": return d.bloopers.length;
        case "weeks": return d.seasons.weeks;
        case "seasons": return d.seasons.finished.reduce((a, b) => a + b, 0);
        case "crowns": return d.seasons.won.reduce((a, b) => a + b, 0);
        case "circuits": return d.circuit.completed;
        case "parties": return d.career.parties;
        case "parcel": return d.seasons.parcels.includes(u.from!) ? 1 : 0;
    }
}
export const got = (d: Parameters<typeof progress>[0], u: Unlock): boolean => progress(d, u) >= u.need;
