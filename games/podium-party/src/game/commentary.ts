import { inEnglish, say, t, tr } from "../text/t";
import { shortName } from "./nations";
import type { Game } from "./game";
import type { Competitor, EventId } from "./types";

export type Voice = "ray" | "babs";
type Mood = "great" | "bad" | "pass" | "close" | "crowd";

/**
 * The booth. RAY DUNMORE calls the play-by-play (breathless, loves a statistic, has never once
 * been quiet). BABS PRYCE is the colour commentator: three silvers at the Games, no bronze, a dry
 * tongue and a long memory. Ray calls it; Babs, now and then, says what everyone at home is thinking.
 */
const BABS: Record<Mood, string[]> = {
    great: [tr("Oh, that's lovely. I hate it."), tr("I never did that in four Games. Not once."), tr("Textbook. Frame it."), tr("That's what we call making it look easy. I never made it look easy.")],
    bad: [tr("Ooh. I felt that in my knees."), tr("Well. That's one way to do it."), tr("Somebody put that in the highlights. Reluctantly."), tr("I'd say unlucky, Ray, but I've seen the replay."), tr("We don't say 'oh dear' on air. Oh dear.")],
    pass: [tr("There it is. Never underestimate hunger."), tr("That gap was always going to close."), tr("Nobody's safe. Nobody's ever safe.")],
    close: [tr("Don't blink, Ray. I mean it."), tr("I've had two new hips and I'm on my feet."), tr("This is why I didn't retire sooner. Actually I did.")],
    crowd: [tr("Hear that? That's rent money."), tr("A crowd like that is a dangerous thing."), tr("Lovely noise. Used to be for me.")],
};
const BABS_EVENT: Record<EventId, { great: string; bad: string }> = {
    sprint: { great: tr("Out of those blocks like it owed them money."), bad: tr("Ten seconds of preparation, undone by one foot.") },
    hurdles: { great: tr("That's rhythm. You can't teach it. I've tried."), bad: tr("The hurdle won. The hurdle always wins eventually.") },
    longJump: { great: tr("The sand's going to need a minute."), bad: tr("The board is not a suggestion.") },
    javelin: { great: tr("That one is still travelling."), bad: tr("Pointy end forward. That's the whole sport, Ray.") },
    hammer: { great: tr("Somebody check the car park."), bad: tr("Physics: undefeated.") },
    poleVault: { great: tr("Upside down, over a bar, on a stick. Marvellous."), bad: tr("The bar had other plans. So did the ground.") },
    trampoline: { great: tr("Up, round, down. I felt it in my lunch."), bad: tr("It went up very nicely. It is the other half that needs work.") },
    highJump: { great: tr("Backwards, over a bar, onto a mattress. I have done worse on a Sunday."), bad: tr("It was one bit of them. It is always one bit.") },
    swim: { great: tr("That's a lot of water moved."), bad: tr("Breathing. Optional, until it isn't.") },
    clays: { great: tr("I had a dinner service go like that."), bad: tr("Lovely shooting. The clays got home safely, all of them.") },
    weightlifting: { great: tr("I have moved house with less fuss."), bad: tr("It went down. They usually do, if you wait.") },
    dive: { great: tr("Barely a ripple. Disgusting."), bad: tr("Gravity ten, judges nil.") },
    archery: { great: tr("Straight through the heart of it."), bad: tr("Wind. Always the wind. Never the archer.") },
    relay: { great: tr("Like passing the salt. At twenty-five miles an hour."), bad: tr("All that running, and nobody was holding it.") },
};
/** Two-hander before each event: Ray sets the scene, Babs lets the air out. */
const BANTER: Record<EventId, [string, string][]> = {
    sprint: [[tr("Eight lanes, one gun, and about ten seconds of everyone's life."), tr("Nine if they're any good.")], [tr("The fastest ten seconds in sport, Babs!"), tr("Longest ten seconds in the false-start box.")]],
    hurdles: [[tr("Ten barriers, over a metre high, and not one of them gets out of the way."), tr("That's the cruel thing about them.")], [tr("It's all about rhythm over these barriers, Babs."), tr("It's all about not hitting them, Ray.")]],
    longJump: [[tr("The runway, the board, and the sand beyond it."), tr("Two of those are friendly.")], [tr("Hit the board, hold the angle, land deep!"), tr("Or hit the board, hold the angle, land in the stands.")]],
    javelin: [[tr("Carry it fast and let it go high!"), tr("And keep it pointing away from me.")], [tr("A javelin leaves the hand at a hundred kilometres an hour."), tr("Which is why I sit behind the glass.")]],
    hammer: [[tr("Four turns, then send it down the sector."), tr("Hammer throwers are the only people who spin on purpose.")], [tr("Seven and a quarter kilos of steel on a wire."), tr("I've got a handbag that heavy. Different sport.")]],
    poleVault: [[tr("You name the height, you clear the height. That's the bargain today, Babs!"), tr("I named mine once. The bar disagreed.")], [tr("Plant it, bend it, fly over it."), tr("Then fall six metres and call it a good day at work.")]],
    highJump: [[tr("The bar goes up, the crowd claps, and somebody runs at it sideways."), tr("Then over they go, backwards. Whoever thought of that was asked to leave a gymnasium.")], [tr("Listen to them clap, Babs. It gets quicker!"), tr("So does the heart. The bar takes no notice of either.")]],
    trampoline: [[tr("Four trampolines, side by side, and everybody on at once."), tr("It is the only sport where the floor joins in.")], [tr("Every bounce is higher than the one before, Babs."), tr("And every time they think: one more turn. I know the feeling. It was the buffet.")]],
    swim: [[tr("Two lengths, flat out, no place to hide."), tr("Fifty metres of other people's feet.")], [tr("Stroke in time, breathe on cue, Babs!"), tr("Same as the rest of life, Ray. Badly.")]],
    clays: [[tr("You say when, it comes out, and you have about a second and a half."), tr("I have had conversations like that.")], [tr("Two of them cross in the middle, Babs. One shot can have both."), tr("That is what I call shopping.")]],
    weightlifting: [[tr("One bar, two hands, and as much on the ends as you dare."), tr("I had a suitcase like that. Same handle, same noise.")], [tr("The whole stadium shouts with them on the way up, Babs!"), tr("It does help. I have the neighbours do it when I get out of a chair.")]],
    dive: [[tr("Ten metres up. Nothing between them and the water but nerve."), tr("And a very small towel.")], [tr("Spin hard, open late, slip in clean."), tr("Or spin soft, open early, slap in loud.")]],
    archery: [[tr("Seventy metres, six arrows, and a flag that won't sit still."), tr("The flag's got the best seat in the house.")], [tr("Total silence, please, for the archers."), tr("We'll try. Ray's contractually unable.")]],
    relay: [[tr("One lap, four legs, three exchanges, one baton."), tr("And somebody always forgets the last part.")], [tr("Teamwork, Babs! Trust, timing, togetherness."), tr("I had a relay partner once. We exchange cards at Christmas, not batons.")]],
};
/** Longer stories, told an instalment at a time to anybody who has earned them (game/unlocks.ts). */
export type Story = "holidays" | "silver" | "canals";
export const STORIES: Record<Story, [ray: string, babs: string][]> = {
    holidays: [
        [tr("I have booked my holiday, Babs. A fortnight, by the sea."), tr("You work by the sea, Ray.")],
        [tr("The brochure says the hotel is five minutes from the beach."), tr("Everything is, if you fall down the right hill.")],
        [tr("They have written to say the pool is being repaired."), tr("Did they say which decade?")],
        [tr("I went last year. Seven days of rain and one of soup."), tr("I had the postcard. It had run.")],
        [tr("There was a donkey, Babs. We had an understanding."), tr("It was tied to you for most of the Tuesday.")],
        [tr("I won a goldfish at the fair!"), tr("It has outlived two of your marriages to that radio.")],
        [tr("This year I am taking a coat, a torch and a tin-opener."), tr("That is not a holiday. That is an expedition.")],
        [tr("They have cancelled. The hotel has slid into the sea."), tr("Five minutes, then. They were quite right.")],
    ],
    silver: [
        [tr("People ask about the first silver, Babs."), tr("People ask about the two hundredths of a second in front of it.")],
        [tr("And what do you tell them?"), tr("That I blinked. I still have the photograph. I had it enlarged.")],
        [tr("The second silver, four years on. Was it easier?"), tr("It was raining, I had a cold, and I was winning until the cold got there first.")],
        [tr("Where do you keep them?"), tr("One is holding a door open. It has never once let the door go. I respect that.")],
        [tr("And the third? You never speak about the third."), tr("I dived for the line and won it. They measured the wrong nose.")],
        [tr("They measured the wrong nose!"), tr("There was an inquiry. My nose gave evidence.")],
        [tr("Would you swap all three for one gold?"), tr("Every morning until about eleven. Then I have a biscuit.")],
        [tr("Three silvers, though, Babs. Nobody else has that."), tr("Nobody else has kept coming back to check, Ray.")],
    ],
    canals: [
        [tr("The Controller has sent me a book about canals."), tr("He sent me two. I think they are breeding.")],
        [tr("Did you know the summit pound on the old Harbour Cut leaks a million gallons a day?"), tr("I did not, and I was so happy.")],
        [tr("A horse could pull thirty tons on a canal, Babs. Two on a road."), tr("What did the horse say about it?")],
        [tr("They dug forty miles by hand. With spades!"), tr("Nobody stopped them? Nobody walked past and said anything?")],
        [tr("The lock keeper at Lower Dawdle won a prize for his marigolds."), tr("Now that I would watch.")],
        [tr("I have been to see one. It was very calm."), tr("You rang me from it. You were in it.")],
        [tr("There is a tunnel where they lay on their backs and walked the boat along the roof!"), tr("That is the first one of these I have enjoyed.")],
        [tr("The Controller is asking whether we would present it."), tr("Six o’clock on a Sunday. Bring a flask. I have already said yes.")],
    ],
};

/** When it rains on the stadium: the booth would like it noted that they are also outdoors. */
const RAIN_BANTER: [string, string][] = [
    [tr("The heavens have opened, Babs, and nobody has moved from their seat!"), tr("They're stuck to them, Ray.")],
    [tr("It is absolutely hammering down out there. That surface will be like glass."), tr("Lovely. I brought the good shoes.")],
    [tr("A wet track, a gusting wind, and a crowd in full voice!"), tr("And one umbrella between us.")],
    [tr("The timing has to be spot on in conditions like these."), tr("In the dry you get away with it. In this, you go home with it.")],
];
/** Party games: the booth calls a head-to-head between two people on one sofa. */
const PARTY_BANTER: [string, string][] = [
    [tr("Two players, one sofa, and only one of them gets the remote afterwards."), tr("I've seen friendships end over less, Ray.")],
    [tr("Player One against Player Two. A rivalry for the ages, or at least the evening."), tr("Somebody's making the tea after this.")],
    [tr("They share a screen and nothing else today, Babs."), tr("Elbows off the controller, please. We can see you.")],
    [tr("It's head to head, and both heads are in the living room."), tr("And both of them think they're the favourite.")],
];

/** The same, for three or four of them. */
const CROWDED_BANTER: [string, string][] = [
    [tr("A full sofa tonight, Babs. Shoulder to shoulder."), tr("Whoever sat on the arm is regretting it already.")],
    [tr("Everybody here has told me privately that they are going to win."), tr("They told me as well. One of them was crying.")],
    [tr("That is a lot of elbows for one settee."), tr("Mind the biscuits, please. Some of us are working.")],
    [tr("No alliances, I'm told. They have agreed on that."), tr("I saw two of them shake hands behind a cushion, Ray.")],
];

/** ...and when they are all supposed to be on the same side. */
const TEAM_BANTER: [string, string][] = [
    [tr("For once this evening, Babs, they are all on the same side."), tr("Give it one exchange.")],
    [tr("A relay! The sport that asks: do you trust the person next to you on the sofa?"), tr("I have seen how they share crisps, Ray.")],
];

/** What counts as a good, bad, ... line from Ray (the colour man listens for the shape of it). */
const MOOD_RULES: [Mood, RegExp][] = [
    ["bad", /oh dear|false start|pitches|down she goes|over-balanced|clatter|heavy contact|missed|tying up|will want that one back|faceplant|foul|no throw|bust/i],
    ["close", /too close|neck and neck|photo finish/i],
    ["pass", /past|catches|surges|reeled|edges|takes the lead|hits the front|comes through|goes top/i],
    ["great", /stunning|flier|record|touches first|dead centre|inner ten|perfect|love it|gets the touch|a ten/i],
    ["crowd", /crowd|stadium is on its feet|soak it up|listen to/i],
];

/**
 * The broadcast's voice: short caption lines reacting to what actually happens - who got the start,
 * who's coming late, a foul, a photo finish - in the words of a period TV commentator. Rivals are
 * called by their surname or nickname, so their personas show up while you play, not just in menus.
 *
 * Lines have a priority; a new line only replaces the current one if it matters at least as much
 * or the current one has been up long enough to read.
 */
export class Commentary {
    private _until = 0;
    private _priority = 0;
    private _clock = 0;
    private _last = "";
    private _queue: { at: number; text: string; voice: Voice; priority: number }[] = [];
    private _colourAt = 0;
    private _event: EventId | null = null;

    constructor(private readonly _game: Game) {}

    public update(realDt: number): void {
        this._clock += realDt;
        if (this._queue.length && this._clock >= this._queue[0].at) {
            const q = this._queue.shift()!;
            this.say(q.text, q.priority, 3, q.voice);
        }
        if (this._until && this._clock > this._until && !this._queue.length) {
            this._until = 0;
            this._priority = 0;
            this._game.hud.caption(null);
        }
    }

    /** The event the booth is calling (so Babs can be specific). */
    public beginEvent(id: EventId | null): void {
        this._event = id;
        this._colourAt = this._clock + 12;
    }

    /** The stories the booth has been asked for, and how far it has got with each. */
    public stories: readonly Story[] = [];
    private readonly _told: Partial<Record<Story, number>> = {};

    /** Pre-event two-hander; in a party game, half the time the booth talks about you lot. */
    public banter(id: EventId): void {
        if (this.stories.length && Math.random() < 0.55) {
            // the next instalment of whichever is furthest behind
            const story = [...this.stories].sort((a, b) => (this._told[a] ?? 0) - (this._told[b] ?? 0))[0];
            const k = this._told[story] ?? 0;
            this._told[story] = k + 1;
            const [ray, babs] = STORIES[story][k % STORIES[story].length];
            return this.exchange(t(ray), t(babs), 3.9);
        }
        const pair = this.pick(this._game.wet && Math.random() < 0.8 ? RAIN_BANTER : id === "relay" && this._game.party ? TEAM_BANTER : this._game.party && Math.random() < 0.5 ? (this._game.players > 2 ? CROWDED_BANTER : PARTY_BANTER) : BANTER[id]);
        this.exchange(pair[0], pair[1]);
    }

    /** One line from Ray and one back from Babs, `gap` seconds later. */
    public exchange(ray: string, babs: string, gap = 3.4): void {
        this._queue.length = 0;
        this.say(ray, 1, gap + 0.2, "ray");
        this._queue.push({ at: this._clock + gap, text: babs, voice: "babs", priority: 1 });
        this._colourAt = this._clock + 14;
    }

    /** Shows a line. `hold` in seconds; higher `priority` wins over a line still on screen. */
    public say(text: string, priority = 1, hold = 2.6, voice: Voice = "ray"): void {
        if (!text || text === this._last) return;
        const busy = this._until && this._clock < this._until - hold * 0.45;
        if (busy && priority < this._priority) return;
        if (voice === "ray") this._queue.length = 0; // a fresh call from Ray cancels any pending quip
        this._last = text;
        this._priority = priority;
        this._until = this._clock + hold;
        this._game.hud.caption(text, voice);
        this._game.audio.mumble(voice, text);
        // Ray's big calls get a reaction from the colour man, now and then
        if (voice === "ray" && priority >= 2 && this._clock > this._colourAt) {
            const english = inEnglish(text);
            const mood = MOOD_RULES.find(([, re]) => re.test(english))?.[0];
            if (mood && Math.random() < (priority >= 3 ? 0.7 : 0.35)) this._react(mood, hold);
        }
    }

    private _react(mood: Mood, delay: number): void {
        let line: string | null = null;
        const ev = this._event ? BABS_EVENT[this._event] : null;
        if (ev && (mood === "great" || mood === "bad") && Math.random() < 0.5) line = ev[mood];
        if (!line) line = this.pick(BABS[mood]);
        this._queue.length = 0;
        this._queue.push({ at: this._clock + delay + 0.25, text: line, voice: "babs", priority: 2 });
        this._colourAt = this._clock + 14;
    }

    public clear(): void {
        this._until = 0;
        this._priority = 0;
        this._last = "";
        this._queue.length = 0;
        this._game.hud.caption(null);
    }

    /**
     * A head-to-head margin as the booth says it: in hundredths while it was a race, `null` past
     * `cap` seconds. When one player stops racing (an idle runner jogs in, an idle swimmer paddles
     * home) the gap runs to tens of seconds, and Ray never reads out a number like that.
     */
    public margin(seconds: number, cap: number): string | null {
        return isFinite(seconds) && seconds <= cap ? t("{n} seconds", { n: seconds.toFixed(2) }) : null;
    }

    /** How the commentator refers to someone. */
    public name(c: Competitor): string {
        if (c.isPlayer) {
            if (/^Player (One|Two|Three|Four)$/.test(c.name)) return this._game.party ? t("Player {n}", { n: c.playerIndex }) : c.nation.name;
            return shortName(c.name).split(" ").slice(1).join(" ") || c.name;
        }
        return c.name.split(" ").slice(1).join(" ") || c.name;
    }

    /** Name or nickname, mixed up so it doesn't get repetitive. */
    public call(c: Competitor): string {
        if (c.rival && Math.random() < 0.45) return c.rival.nickname;
        return this.name(c);
    }

    public pick<T>(lines: T[]): T {
        return lines[Math.floor(Math.random() * lines.length)];
    }
}
