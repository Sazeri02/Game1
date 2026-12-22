import type { ICONS } from "../ui/icons";
import { EVENT_INFOS, type EventId, type EventOutcome } from "./types";
import { tr } from "../text/t";

// The honours board: what each one is called, what it is for, and how it is judged. Pure data and
// pure judgement, so tests can hold it to its word; honours.ts does the awarding.
// The ids are what Steam knows them by. Once the game is out they never change.

/** What there is to judge by when an event has finished. */
export interface Occasion {
    o: EventOutcome;
    party: boolean;
    wet: boolean;
    /** coach's stars this event has now, out of three */
    stars: number;
    /** how many events have a mark of player 1's in the book, and how many there are */
    marks: number;
    events: number;
    /** there was a best to beat, and this beat it */
    better: boolean;
}

export interface Achievement {
    id: string;
    name: string;
    what: string;
    /** drawn with one of the interface's icons, or an event's pictogram */
    mark: keyof typeof ICONS | EventId;
    /** should come by itself in anybody's first hour */
    early?: true;
    /** Judged at the end of an event. The others are awarded where they happen. */
    won?: (x: Occasion) => boolean;
}

const placed = (o: EventOutcome) => !!o.playerRow && isFinite(o.playerRow.value);
const rank = (o: EventOutcome) => (placed(o) ? o.playerRow!.rank : 99);
const stat = (o: EventOutcome, k: string) => o.stats[k] ?? 0;
const is = (o: EventOutcome, id: EventId) => o.eventId === id;

export const ACHIEVEMENTS = [
    { id: "FIRST_EVENT", name: tr("On Your Marks"), what: tr("Finish an event"), mark: "flag", early: true, won: () => true },
    { id: "FIRST_MEDAL", name: tr("Room on the Mantelpiece"), what: tr("Win a medal of any colour"), mark: "medal", early: true, won: ({ o }) => rank(o) <= 3 },
    { id: "FIRST_GOLD", name: tr("The Top Step"), what: tr("Win a gold medal"), mark: "podium", early: true, won: ({ o }) => rank(o) === 1 },
    { id: "SHOWTIME", name: tr("It’s Showtime"), what: tr("Light all five bands and call SHOWTIME"), mark: "star", early: true, won: ({ o }) => stat(o, "showtimes") >= 1 },
    { id: "PERSONAL_BEST", name: tr("Better Than Yesterday"), what: tr("Beat your own best"), mark: "stopwatch", early: true, won: ({ better }) => better },
    { id: "COACH_STAR", name: tr("Teacher’s Pet"), what: tr("Earn a star from the coach"), mark: "check", early: true, won: ({ stars }) => stars > 0 },
    { id: "WARM_UP", name: tr("Properly Warm"), what: tr("Get through a warm-up without a wobble"), mark: "day", early: true, won: ({ o }) => stat(o, "warm") >= 2 },
    { id: "PARTY", name: tr("Sofa So Good"), what: tr("Finish an event with a second player"), mark: "players", early: true, won: ({ party }) => party },
    { id: "NO_MARK", name: tr("Well, You Were There"), what: tr("Finish an event with nothing to show for it"), mark: "help", early: true, won: ({ o }) => !!o.playerRow && !placed(o) },
    { id: "LAST", name: tr("Somebody Has To"), what: tr("Come last"), mark: "spoon", early: true, won: ({ o }) => placed(o) && o.rows.length >= 6 && rank(o) === Math.max(...o.rows.map((r) => r.rank)) },
    { id: "BLOOPER", name: tr("One for the Christmas Tape"), what: tr("Get something wrong in a way they will want to see again"), mark: "blooper", early: true, won: ({ o }) => stat(o, "bloopers") >= 1 },
    { id: "KIT", name: tr("Kitted Out"), what: tr("Dress your athlete the way you like"), mark: "athlete", early: true },
    { id: "RECORD", name: tr("Stop the Presses"), what: tr("Break a game record"), mark: "paper", won: ({ o }) => o.newRecord && rank(o) === 1 },
    { id: "ALL_EVENTS", name: tr("The Whole Programme"), what: tr("Set a mark in every event"), mark: "grid", won: ({ marks, events }) => marks >= events },
    { id: "THREE_STARS", name: tr("Star Pupil"), what: tr("Earn all three of the coach’s stars in one event"), mark: "stars", won: ({ stars }) => stars >= 3 },
    { id: "RAIN_GOLD", name: tr("Bring a Coat"), what: tr("Win gold in the rain"), mark: "rain", won: ({ o, wet }) => wet && rank(o) === 1 },
    { id: "CLOSE", name: tr("By a Vest"), what: tr("Win a race by three hundredths or less"), mark: "sprint", won: ({ o }) => EVENT_INFOS[o.eventId].unit === "time" && rank(o) === 1 && o.rows.some((r) => r.rank > 1 && r.value - o.playerRow!.value <= 0.0301) },
    { id: "SHOWBOAT", name: tr("Unnecessary But Lovely"), what: tr("Play to the crowd in the 100m and win it anyway"), mark: "cheer", won: ({ o }) => is(o, "sprint") && rank(o) === 1 && stat(o, "showboat") > 0.6 },
    { id: "REACTION", name: tr("Quick Off the Mark"), what: tr("Leave the blocks within 0.140 s of the gun"), mark: "fast", won: ({ o }) => o.stats.reaction !== undefined && o.stats.reaction >= 0 && o.stats.reaction < 0.14 },
    { id: "CLEAN_HURDLES", name: tr("Not a Rattle"), what: tr("Win the hurdles without touching one"), mark: "hurdles", won: ({ o }) => is(o, "hurdles") && rank(o) === 1 && stat(o, "knocks") === 0 },
    { id: "RIP", name: tr("Barely a Ripple"), what: tr("Enter the water without a splash"), mark: "dive", won: ({ o }) => stat(o, "rips") >= 1 },
    { id: "SIX_METRES", name: tr("Six Metres of Nothing"), what: tr("Clear 6.00 m in the pole vault"), mark: "poleVault", won: ({ o }) => is(o, "poleVault") && placed(o) && o.playerRow!.value >= 5.999 },
    { id: "INNER_TENS", name: tr("Ten, Ten, Ten"), what: tr("Shoot three inner 10s in one final"), mark: "archery", won: ({ o }) => stat(o, "innerTens") >= 3 },
    { id: "EXTRA_TURN", name: tr("One More for Luck"), what: tr("Risk an extra turn in the hammer and still set a mark"), mark: "hammer", won: ({ o }) => is(o, "hammer") && placed(o) && stat(o, "greedTurns") >= 1 },
    { id: "HIGH_JUMP", name: tr("Backwards, in Public"), what: tr("Clear 2.30 m in the high jump"), mark: "highJump", won: ({ o }) => is(o, "highJump") && placed(o) && o.playerRow!.value >= 2.299 },
    { id: "FOUR_ROUND", name: tr("Which Way Is Up"), what: tr("Go round four times in one bounce"), mark: "trampoline", won: ({ o }) => stat(o, "quads") + stat(o, "quints") >= 1 },
    { id: "TWO_HUNDRED", name: tr("Mind Your Back"), what: tr("Lift 200 kg"), mark: "weightlifting", won: ({ o }) => is(o, "weightlifting") && placed(o) && o.playerRow!.value >= 200 },
    { id: "TWO_FOR_ONE", name: tr("Two for One"), what: tr("Break two clays with one shot"), mark: "clays", early: true, won: ({ o }) => is(o, "clays") && stat(o, "twos") >= 1 },
    { id: "GAMES_DONE", name: tr("Closing Ceremony"), what: tr("See a Summer Games through to the end"), mark: "firework" },
    { id: "GAMES_WON", name: tr("Champion of the Games"), what: tr("Finish top of the medal table"), mark: "cup" },
    { id: "GAMES_WON_HARD", name: tr("Against the Good Ones"), what: tr("Finish top of the medal table on Hard or Legend"), mark: "crown" },
    { id: "HAT_TRICK", name: tr("Hat-trick"), what: tr("Win three golds in one Summer Games"), mark: "hat" },
    { id: "TOUR_WIN", name: tr("Grudge Settled"), what: tr("Win a Rival Tour"), mark: "crossed" },
    { id: "SEASON_DONE", name: tr("Still on the Air"), what: tr("See a Season through to the Summer Games"), mark: "paper" },
    { id: "SEASON_WON", name: tr("The Toast of the Coast"), what: tr("Win the Summer Games at the end of a Season"), mark: "crown" },
    { id: "PARCEL", name: tr("First Class Post"), what: tr("Open a parcel from a rival"), mark: "star" },
    { id: "CIRCUIT_DONE", name: tr("Golden Hour"), what: tr("Finish a Sunset Circuit"), mark: "dusk" },
    { id: "CIRCUIT_GOLD", name: tr("Red Sky at Night"), what: tr("Take the gold award in a Sunset Circuit"), mark: "night" },
] as const satisfies readonly Achievement[];

export type AchievementId = (typeof ACHIEVEMENTS)[number]["id"];

/** For things the demo has only a corner of. A three-event Games does not make a champion of anybody. */
const LATER: readonly string[] = ["ALL_EVENTS", "GAMES_DONE", "GAMES_WON", "GAMES_WON_HARD", "HAT_TRICK", "TOUR_WIN", "SEASON_DONE", "SEASON_WON", "PARCEL", "CIRCUIT_DONE", "CIRCUIT_GOLD"];
/** The ones that can be won here. */
export const HONOURS: readonly Achievement[] = __PP_DEMO__ ? (ACHIEVEMENTS as readonly Achievement[]).filter((a) => !LATER.includes(a.id)) : ACHIEVEMENTS;

/** Everything one finished event has earned, whether or not it was already on the board. */
export function earnedBy(x: Occasion): AchievementId[] {
    return HONOURS.filter((a) => a.won?.(x)).map((a) => a.id as AchievementId);
}

/** Numbers Steam keeps beside the achievements. Whole numbers that only ever go up. */
export const STATS = [
    { id: "events_finished", name: tr("Events finished") },
    { id: "golds", name: tr("Gold medals") },
    { id: "stars", name: tr("Coach’s stars") },
    { id: "games_won", name: tr("Summer Games won") },
    { id: "rivals_stamped", name: tr("Rivals beaten on tour") },
    { id: "circuit_best", name: tr("Best Sunset Circuit") },
] as const;
export type StatId = (typeof STATS)[number]["id"];
