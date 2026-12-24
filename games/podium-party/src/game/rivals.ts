import { chance } from "../core/chance";
import { randomAppearance, rng, type Appearance } from "../characters/appearance";
import { MEDAL_LINE } from "./medalLine";
import { nationByCode } from "./nations";
import type { Competitor, Difficulty, EventId } from "./types";
import { tr } from "../text/t";

/**
 * The Field: a fixed cast of rivals who turn up event after event. Each one has a persona that
 * changes how the AI actually competes (a fast starter really does get out of the blocks first
 * and really does fade), a signature look, and something to say when they win or lose to you.
 */
export interface Rival {
    id: string;
    name: string;
    nation: string;
    nickname: string;
    /** One line, shown in lane introductions. */
    persona: string;
    /** Per-event aptitude added to the difficulty base (-0.4..0.4). */
    aptitude: Partial<Record<EventId, number>>;
    /** -1..1: reaction & acceleration / late-race speed / consistency under pressure. */
    traits: { start: number; finish: number; nerve: number };
    /** What rain does to them (-0.15..0.15): some sulk, some have trained in nothing else. */
    wet?: number;
    /** Gets better as a Summer Games goes on (per event). */
    growth?: number;
    /** Celebrates before the line when leading. */
    showboat?: boolean;
    look: Partial<Appearance>;
    lines: { win: string[]; beaten: string[] };
}

export const RIVALS: Rival[] = [
    {
        id: "vance",
        name: "Dario Vance",
        nation: "USA",
        nickname: tr("The Comet"),
        persona: tr("Quickest out of the blocks on the circuit. Fades if you hang on."),
        aptitude: { poleVault: 0.1, trampoline: 0.05, weightlifting: -0.1, clays: 0.02, highJump: 0.02, dive: -0.1, sprint: 0.32, hurdles: 0.12, longJump: 0.15, javelin: -0.1, hammer: -0.25, swim: -0.15, archery: -0.15, relay: 0.13 },
        traits: { start: 1, finish: -0.7, nerve: 0 },
        wet: -0.1,
        look: { shoes: "#ef3d39", shoeAccent: "#ffe090", hairStyle: "spiky", hair: "#e0b25c", skin: "#b97a55", accessory: "headband", build: 0.5, height: 1.05 },
        lines: { win: [tr("Blink and you missed it."), tr("Too quick. Always too quick.")], beaten: [tr("Again. I want that one again."), tr("Didn't see you coming. Won't happen twice.")] },
    },
    {
        id: "okafor",
        name: "Adaeze Okafor",
        nation: "NGR",
        nickname: tr("The Diesel"),
        persona: tr("Slow to get going, impossible to stop over the last thirty metres."),
        aptitude: { poleVault: -0.2, trampoline: 0.14, weightlifting: 0.08, clays: -0.12, highJump: -0.12, dive: -0.05, sprint: 0.22, hurdles: 0.2, swim: 0.15, longJump: 0.05, javelin: -0.05, hammer: -0.1, archery: -0.1, relay: 0.15 },
        traits: { start: -0.7, finish: 1, nerve: 0.3 },
        wet: 0.06,
        look: { shoes: "#28d9a0", shoeAccent: "#103b44", hairStyle: "buns", hair: "#2b1d16", skin: "#744530", accessory: "wristbands", build: 0.62, height: 1.0, lashes: true },
        lines: { win: [tr("Races are won at the end."), tr("I was always coming.")], beaten: [tr("Ran out of track. Next time I won't."), tr("Fair play. You held on.")] },
    },
    {
        id: "lund",
        name: "Henrik Lund",
        nation: "SWE",
        nickname: tr("The Professor"),
        persona: tr("Measures everything twice. Has never been seen rattled."),
        aptitude: { poleVault: 0.44, trampoline: 0.16, weightlifting: -0.3, clays: 0.3, highJump: 0.3, dive: 0.12, archery: 0.36, javelin: 0.15, longJump: 0.05, sprint: -0.15, hurdles: -0.05, swim: -0.05, relay: -0.1 },
        traits: { start: 0, finish: 0, nerve: 1 },
        wet: 0.02,
        look: { shoes: "#faf2d4", shoeAccent: "#235daf", hairStyle: "crop", hair: "#c9a44e", skin: "#ffe0c8", accessory: "glasses", build: 0.35, height: 1.07 },
        lines: { win: [tr("Exactly as calculated."), tr("The numbers were never in doubt.")], beaten: [tr("Interesting. I'll need to revise my notes."), tr("A variable I didn't account for.")] },
    },
    {
        id: "wrona",
        name: "Tomasz Wrona",
        nation: "POL",
        nickname: tr("The Mountain"),
        persona: tr("Throws like a crane. Runs like one too."),
        aptitude: { poleVault: -0.35, trampoline: -0.4, weightlifting: 0.46, clays: -0.06, highJump: -0.42, dive: -0.3, hammer: 0.42, javelin: 0.22, archery: 0, sprint: -0.3, hurdles: -0.32, swim: -0.12, longJump: -0.22, relay: -0.21 },
        traits: { start: -0.3, finish: 0, nerve: -0.2 },
        wet: 0.05,
        look: { shoes: "#4b2637", shoeAccent: "#fff5e4", hairStyle: "bald", skin: "#f7cfae", build: 1, height: 1.08, accessory: "none" },
        lines: { win: [tr("Heavy things go far. Simple."), tr("The ground shook. That was me.")], beaten: [tr("Hm. You are stronger than you look."), tr("I will eat more. Then we see.")] },
    },
    {
        id: "ferran",
        name: "Lola Ferrán",
        nation: "ESP",
        nickname: tr("The Showboat"),
        persona: tr("Brilliant on her day. Celebrates before the line on most of the others."),
        aptitude: { poleVault: 0.16, trampoline: 0.34, weightlifting: 0.08, clays: 0.1, highJump: 0.26, dive: 0.3, sprint: 0.14, hurdles: 0.14, longJump: 0.14, javelin: 0.12, hammer: 0.08, swim: 0.1, archery: 0.06, relay: 0.1 },
        traits: { start: 0.3, finish: -0.3, nerve: -1 },
        showboat: true,
        wet: -0.08,
        look: { shoes: "#d62954", shoeAccent: "#ffd15a", hairStyle: "ponytail", hair: "#c43a2a", skin: "#eab38f", accessory: "glasses", build: 0.4, height: 1.02, lashes: true },
        lines: { win: [tr("Did everyone get a photo?"), tr("Smile, it's my day.")], beaten: [tr("I was waving to my mum, it doesn't count."), tr("Enjoy it. The crowd came for me.")] },
    },
    {
        id: "arata",
        name: "Kenji Arata",
        nation: "JPN",
        nickname: tr("The Prodigy"),
        persona: tr("Seventeen, fearless, and better at the end of a Games than the start."),
        aptitude: { poleVault: 0.12, trampoline: 0.32, weightlifting: -0.2, clays: -0.02, highJump: 0.24, dive: 0.2, sprint: 0, hurdles: 0.05, longJump: 0.05, javelin: 0, hammer: -0.05, swim: 0.05, archery: 0.05, relay: 0 },
        traits: { start: 0.2, finish: 0.2, nerve: 0.1 },
        growth: 0.045,
        look: { shoes: "#faf3e4", shoeAccent: "#c42545", hairStyle: "mohawk", hair: "#1d1d2a", skin: "#f7cfae", accessory: "none", build: 0.35, height: 0.95 },
        lines: { win: [tr("Was that a record? Can I keep the medal?"), tr("I'm just getting started.")], beaten: [tr("I'll be faster next year. And the year after."), tr("You're good. I'm taking notes.")] },
    },
    {
        id: "duval",
        name: "Marguerite Duval",
        nation: "FRA",
        nickname: tr("The Veteran"),
        persona: tr("Fourth Games. Knows every trick and most of the officials."),
        aptitude: { poleVault: 0.18, trampoline: 0.12, weightlifting: -0.08, clays: 0.28, highJump: 0.12, dive: 0.05, hurdles: 0.22, javelin: 0.15, archery: 0.2, longJump: 0.1, sprint: -0.05, hammer: 0.02, relay: -0.03 },
        traits: { start: 0.4, finish: 0.3, nerve: 0.7 },
        wet: 0.06,
        look: { shoes: "#f45542", shoeAccent: "#18327f", hairStyle: "bob", hair: "#8a8a96", skin: "#ffe0c8", accessory: "headband", build: 0.45, height: 1.0, lashes: true },
        lines: { win: [tr("Experience, chérie."), tr("I have done this before. Many times.")], beaten: [tr("Ah. So this is how it feels to be young."), tr("Bravo. Truly.")] },
    },
    {
        id: "whitlock",
        name: "Tane Whitlock",
        nation: "AUS",
        nickname: tr("The Fish"),
        persona: tr("Grew up in a rock pool. On dry land, a fish out of water."),
        aptitude: { poleVault: -0.1, trampoline: 0.18, weightlifting: 0.14, clays: -0.15, highJump: -0.08, dive: 0.22, swim: 0.46, sprint: -0.12, hurdles: -0.15, longJump: -0.1, javelin: -0.08, hammer: -0.1, archery: -0.12, relay: -0.08 },
        traits: { start: 0.1, finish: 0.5, nerve: 0.2 },
        wet: 0.12,
        look: { shoes: "#007561", shoeAccent: "#ffdf63", hairStyle: "long", hair: "#f3dc8d", skin: "#eab38f", accessory: "none", build: 0.55, height: 1.06 },
        lines: { win: [tr("Water's lovely today."), tr("Some of us are built for this.")], beaten: [tr("Pool must be slow. Or I'm slow. One of those."), tr("Fair dinkum, that was quick.")] },
    },
    {
        id: "desta",
        name: "Amara Desta",
        nation: "ETH",
        nickname: tr("The Metronome"),
        persona: tr("Same rhythm every stride, every stroke, every turn."),
        aptitude: { poleVault: 0.05, trampoline: -0.05, weightlifting: 0.05, clays: 0.12, highJump: 0.18, dive: 0.08, hurdles: 0.26, swim: 0.2, hammer: 0.12, sprint: 0.05, archery: 0.05, longJump: 0, javelin: -0.05, relay: 0.03 },
        traits: { start: 0, finish: 0.4, nerve: 0.8 },
        wet: 0.03,
        look: { shoes: "#ffd033", shoeAccent: "#d92738", hairStyle: "curly", hair: "#2b1d16", skin: "#97603f", accessory: "headband", build: 0.38, height: 1.03, lashes: true },
        lines: { win: [tr("One, two. One, two. That's all it is."), tr("Keep the rhythm and the rest follows.")], beaten: [tr("You found a better rhythm today."), tr("Good tempo. I noticed.")] },
    },
    {
        id: "quintero",
        name: "Rafael Quintero",
        nation: "COL",
        nickname: tr("The Flyer"),
        persona: tr("Spends more time in the air than on the ground."),
        aptitude: { poleVault: 0.34, trampoline: 0.3, weightlifting: -0.25, clays: 0.04, highJump: 0.46, dive: 0.26, longJump: 0.42, hurdles: 0.15, sprint: 0.1, javelin: 0, hammer: -0.15, swim: -0.15, archery: -0.12, relay: 0.07 },
        traits: { start: 0.2, finish: 0, nerve: -0.3 },
        wet: -0.06,
        look: { shoes: "#1843ba", shoeAccent: "#ffb033", hairStyle: "afro", hair: "#2b1d16", skin: "#97603f", accessory: "none", build: 0.45, height: 1.04 },
        lines: { win: [tr("Gravity is optional."), tr("Did I land yet?")], beaten: [tr("The wind was against me. Probably."), tr("Next time I fly higher.")] },
    },
    {
        id: "halvorsen",
        name: "Ingrid Halvorsen",
        nation: "NOR",
        nickname: tr("The Iceberg"),
        persona: tr("No smile, no nerves, no wasted throws."),
        aptitude: { poleVault: -0.02, trampoline: -0.18, weightlifting: 0.32, clays: 0.36, highJump: 0.04, dive: 0.1, javelin: 0.36, hammer: 0.22, archery: 0.16, sprint: -0.2, swim: -0.1, hurdles: -0.05, longJump: 0, relay: -0.14 },
        traits: { start: -0.1, finish: 0.1, nerve: 0.6 },
        wet: 0.1,
        look: { shoes: "#f9efe0", shoeAccent: "#bd244d", hairStyle: "long", hair: "#f3dc8d", skin: "#ffe0c8", accessory: "none", build: 0.72, height: 1.07, lashes: true },
        lines: { win: [tr("Expected."), tr("Next.")], beaten: [tr("Noted."), tr("...Fine.")] },
    },
    {
        id: "clarke",
        name: "Desmond Clarke",
        nation: "JAM",
        nickname: tr("The Smile"),
        persona: tr("Loves the crowd, and the crowd loves him right back."),
        aptitude: { poleVault: 0.12, trampoline: 0.1, weightlifting: -0.02, clays: 0.2, highJump: 0.1, dive: 0.02, sprint: 0.26, longJump: 0.2, hurdles: 0.1, javelin: 0.02, hammer: -0.2, swim: -0.08, archery: -0.1, relay: 0.18 },
        traits: { start: 0.25, finish: 0.15, nerve: 0.2 },
        wet: -0.04,
        look: { shoes: "#18192a", shoeAccent: "#fbda52", hairStyle: "crop", hair: "#1d1d2a", skin: "#5a3424", accessory: "wristbands", build: 0.55, height: 1.05 },
        lines: { win: [tr("Thank you, thank you, you're too kind!"), tr("What a day to be alive!")], beaten: [tr("Big respect. That was beautiful."), tr("You stole my crowd! I love it.")] },
    },
];

/** What a rival says when a throw or jump doesn't count - one line each, in character. */
const BUST_LINES: Record<string, string> = {
    vance: tr("I was already gone. The throw wasn't."),
    okafor: tr("Slow start. Slow everything. Next one."),
    lund: tr("Statistically, that was unlikely."),
    wrona: tr("Hm. The ground moved."),
    ferran: tr("I was waving. That's on you."),
    arata: tr("Okay. Okay. I'll fix that."),
    duval: tr("Ah. The judges and I have history."),
    whitlock: tr("Dry land. Never my friend."),
    desta: tr("Off the beat. Once. It happens."),
    quintero: tr("Too much sky. Not enough landing."),
    halvorsen: tr("...Noted."),
    clarke: tr("The crowd distracted me. I forgive them!"),
};

export function bustLine(r: Rival | undefined): string {
    return (r && BUST_LINES[r.id]) || "";
}

export function rivalById(id: string): Rival | undefined {
    return RIVALS.find((r) => r.id === id);
}

/** Base strength for a difficulty (matches the previous anonymous rivals on average). */
function base(d: Difficulty): number {
    return d === "easy" ? 0.39 : d === "hard" ? 0.81 : d === "legend" ? 0.95 : 0.61;
}

/** Builds the competitor for a rival (stable look, kit from their nation). */
export function rivalCompetitor(r: Rival, difficulty: Difficulty): Competitor {
    const nation = nationByCode(r.nation);
    const app = randomAppearance(rng(r.id.length * 7919 + r.id.charCodeAt(0) * 131), nation.kit);
    Object.assign(app, r.look);
    app.portrait = r.id;
    app.accessoryColor = nation.kit.accent;
    return { id: `rival-${r.id}`, name: r.name, nation, appearance: app, isPlayer: false, skill: base(difficulty), rival: r };
}

/**
 * Sets each rival's strength for an event: difficulty base + their aptitude for this event
 * (+ growth over a Games, + what they make of the rain). Anonymous competitors keep their skill.
 */
export function prepareFieldFor(field: Competitor[], event: EventId, difficulty: Difficulty, eventsPlayed = 0, wet = false, form: Readonly<Record<string, number>> = {}): void {
    for (const c of field) {
        const r = c.rival;
        if (!r || c.isPlayer) continue;
        const s = base(difficulty) + (r.aptitude[event] ?? 0) * 0.8 + (r.growth ?? 0) * eventsPlayed + (wet ? (r.wet ?? 0) - 0.03 : 0) + (form["*"] ?? 0) + (form[r.id] ?? 0) + (chance() - 0.5) * 0.06;
        c.skill = Math.max(0, Math.min(difficulty === "legend" ? 1 : 0.97, s));
    }
    // (a relay is run by teams: src/events/relay.ts settles those, once it is known who runs with whom)
    if (event !== "relay") settle(field, medalLine(event, difficulty));
}

/** What is taken off the rivals' strength: [off all of them, and off all but the two who are best at it]. */
export const medalLine = (event: EventId, difficulty: Difficulty): readonly [number, number] => MEDAL_LINE[event][difficulty];

/** Nobody weaker than this is sent to a Games, and nobody is stronger: past either it stops looking like sport. */
export const WEAKEST = -1.6;
export const STRONGEST = 1.4;

/**
 * Easy and Normal are for people, and people miss by a tenth of a second. The two who are best at an
 * event keep most of what they have, so there is somebody to beat; behind them the field thins out, so
 * there is a medal within reach of somebody on their first evening. Hard and Legend move the whole field
 * together, up or down, until somebody practised beats Legend about every other time. The numbers were
 * measured, not guessed: tools/medalline.mjs.
 */
export function settle(field: Competitor[], [top, tail]: readonly [number, number]): void {
    const order = field.filter((c) => c.rival && !c.isPlayer).sort((a, b) => b.skill - a.skill);
    order.forEach((c, i) => {
        // (whoever you have come to beat on the Rival Tour is neither: hard to pass, and passable)
        const less = top + (c.tourOpponent ? tail / 2 : i < 2 ? 0 : tail * (1 + 0.12 * (i - 2)));
        c.skill = Math.max(WEAKEST, Math.min(STRONGEST, c.skill - less));
    });
}

/** A rival trait for a competitor (0 for anonymous athletes and players). */
export function trait(c: Competitor, t: keyof Rival["traits"]): number {
    return c.rival?.traits[t] ?? 0;
}

export function pickLine(list: string[]): string {
    return list[Math.floor(Math.random() * list.length)];
}

/** Picks `count` rivals, avoiding the given nations, from a seed. */
export function pickRivals(count: number, seed: number, avoidNations: string[]): Rival[] {
    const r = rng(seed);
    const pool = RIVALS.filter((x) => !avoidNations.includes(x.nation));
    const out: Rival[] = [];
    while (out.length < count && pool.length) {
        out.push(pool.splice(Math.floor(r() * pool.length), 1)[0]);
    }
    return out;
}
