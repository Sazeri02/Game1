import { tr } from "../../text/t";

// What the booth has to say about it all. The Controller of Programmes would rather be showing canals,
// and has given Ray and Babs ten weeks. Each week opens with one of two exchanges, depending on what
// the viewers made of the last one.

export type Exchange = readonly [ray: string, babs: string];

/** Week by week: after a week the viewers liked, and after one they did not. */
export const OPENINGS: readonly { good: Exchange; bad: Exchange }[] = [
    { good: [tr("Good evening, and welcome to a brand-new season! Ten weeks, one stadium, and the Summer Games at the end of it."), tr("The Controller has given us until week ten. After that it is canals.")], bad: [tr("Good evening, and welcome to a brand-new season! Ten weeks, one stadium, and the Summer Games at the end of it."), tr("The Controller has given us until week ten. After that it is canals.")] },
    { good: [tr("Week two, and I am told last week went down very well upstairs."), tr("Somebody up there smiled. They are having it looked at.")], bad: [tr("Week two, Babs. A quiet start with the viewers, but it is early days."), tr("The test card did better. It has a nicer hat.")] },
    { good: [tr("People have been stopping me in the street about this programme!"), tr("They want directions, Ray.")], bad: [tr("A note from the Controller this week. It has a picture of a canal on it."), tr("It is a lovely picture. That is what worries me.")] },
    { good: [tr("I have been given a bigger chair, Babs."), tr("I have been given a chair. I had been wondering.")], bad: [tr("They have moved us to a smaller room, but the view is much the same."), tr("It is a cupboard, Ray. The view is a mop.")] },
    { good: [tr("Half-way! And a viewer in Grimsby has named a dog after you, Babs."), tr("I have seen the dog. I am flattered.")], bad: [tr("Half-way, and there is everything still to play for."), tr("There is a man measuring our booth for a barge.")] },
    { good: [tr("The Controller came down in person, and laughed at something."), tr("At you, Ray. But it counts.")], bad: [tr("The Controller came down in person this week, and asked when it finishes."), tr("I said week ten. I have never seen anybody so relieved.")] },
    { good: [tr("Three weeks to the Games, and there is a queue for tickets."), tr("I joined it by mistake. Lovely people. I am eleventh.")], bad: [tr("Three weeks to the Games. They are showing trailers for the canals now."), tr("In our breaks. With our music.")] },
    { good: [tr("They are saying there might be another series."), tr("Who is? Get it in writing. Get it in ink.")], bad: [tr("I believe we can still turn this around."), tr("You believed in that toupee, and all.")] },
    { good: [tr("The last meeting before the Games, and the whole country is talking about it."), tr("My sister rang. She has not rung since the silver.")], bad: [tr("The last meeting before the Games. One good night is all it takes."), tr("One good night was all I ever needed. I never got it either.")] },
    { good: [tr("This is it. The Summer Games, and they have put the canals back to the autumn."), tr("Nobody has ever fallen off a canal in slow motion. That is what did it.")], bad: [tr("This is it. The Summer Games, whatever happens afterwards."), tr("If it is canals, Ray, it is canals. But they will remember tonight.")] },
];

/** The table and the viewers, at the end of week nine: how you came to be at the Games. */
export const INVITED = {
    table: [tr("Top eight in the standings, so the invitation is yours by right."), tr("It has a proper envelope and everything.")] as Exchange,
    viewers: [tr("Outside the top eight, but the viewers have written in. In sacks."), tr("The Controller has read one of them. That was plenty.")] as Exchange,
    late: [tr("Outside the top eight, but there is a late place going: somebody had the prawns."), tr("I have been to more Games on other people’s prawns than I care to say.")] as Exchange,
};

/** How it ends: by what you won, and by who was watching. */
export const ENDINGS = {
    both: { title: tr("The toast of the coast"), ray: tr("Champion of the Games, and the biggest audience this channel has ever had!"), babs: tr("They have offered us two more series. And the canals want to know if we will do theirs.") },
    champion: { title: tr("Champion, quietly"), ray: tr("Champion of the Summer Games! I only wish more people had been watching."), babs: tr("I watched. I had to, I was here. But I would have anyway.") },
    darling: { title: tr("Everybody’s favourite"), ray: tr("No gold crown this time, but they are renewing us, and it is because of you."), babs: tr("Anybody can win. It takes something to be watched.") },
    neither: { title: tr("Same time next year"), ray: tr("Well, it is canals in the autumn. But another channel has rung, and they have a slot."), babs: tr("After the farming news. I have had worse. I have been worse.") },
} as const;
export type Ending = keyof typeof ENDINGS;

/** What there is to say about an evening, for the front page on Sunday. */
export interface News {
    record: boolean;
    won: boolean;
    last: boolean;
    out: boolean;
    bloopers: number;
    ratings: boolean;
    result: boolean;
    showtimes: number;
    rain: boolean;
    beat: string;
    beatenBy: string;
    twist: string;
    big: boolean;
    /** meetings won in a row, this one included */
    running: number;
    /** first in the season's table */
    top: boolean;
}
/** The best one that is true and has not been printed this season is. {name}, {rival} and {event} are filled in. */
export const HEADLINES: readonly { if: (n: News) => boolean; head: string; sub: string }[] = [
    { if: (n) => n.won && n.bloopers > 1, head: tr("Flat on face, top of table"), sub: tr("Winner found face down, reported to be delighted") },
    { if: (n) => n.out, head: tr("Early bath"), sub: tr("{name} sent home before the last event; bath described as lovely") },
    { if: (n) => n.bloopers > 2, head: tr("Local ground still there"), sub: tr("{name} checks it repeatedly with face") },
    { if: (n) => n.running > 3, head: tr("Oh, them again"), sub: tr("{name} wins so often that the cup is left in the car") },
    { if: (n) => n.won && n.twist === "library", head: tr("Whispers of triumph"), sub: tr("{name} wins so quietly that two people missed it") },
    { if: (n) => n.won && n.twist === "foam", head: tr("Only face in the field wins"), sub: tr("Seven large heads apologise to one another, and to a post") },
    { if: (n) => n.twist === "foam", head: tr("Giant heads run amok"), sub: tr("Children thrilled; one bakery reports a near thing") },
    { if: (n) => n.won && n.twist === "storm", head: tr("Ducks applaud"), sub: tr("{name} wins in weather that sent the gulls home") },
    { if: (n) => n.won && n.twist === "pairs", head: tr("Two heads better than seven"), sub: tr("{name} and {rival} win as a pair, and share a flask") },
    { if: (n) => n.won && n.twist === "grudge", head: tr("That settles that"), sub: tr("{rival} asked for {name}, and got them") },
    { if: (n) => n.won && n.twist === "oneGo", head: tr("Once is enough"), sub: tr("One go each, and {name} was home for the wrestling") },
    { if: (n) => n.won && n.twist === "sealed", head: tr("And the winner is"), sub: tr("Envelope opened; {name} inside it, more or less") },
    { if: (n) => n.won && n.twist === "knockout", head: tr("Last one out, lock up"), sub: tr("Everybody else sent home; {name} left holding the cup and the keys") },
    { if: (n) => n.record, head: tr("Record falls. Tea trolley follows"), sub: tr("New best ever in the {event}; canteen in shock") },
    { if: (n) => n.won && n.running === 2, head: tr("Does it again"), sub: tr("Once was luck, says man; twice is showing off") },
    { if: (n) => n.won && n.ratings, head: tr("Whole town stays in"), sub: tr("Streets empty as {name} wins on a big night") },
    { if: (n) => n.record, head: tr("Old record found in skip"), sub: tr("{event} will never be the same, says {event}") },
    { if: (n) => n.won && n.top, head: tr("View from the top"), sub: tr("{name} leads the season; reports that it is windy") },
    { if: (n) => n.won, head: tr("{name} wins. Nobody more surprised"), sub: tr("Except {rival}, who had ordered a cake") },
    { if: (n) => n.won && n.big, head: tr("Big night, bigger cup"), sub: tr("{name} asks for help carrying it to the bus") },
    { if: (n) => n.record, head: tr("Tape measure sent for tests"), sub: tr("Officials check the {event}, then each other") },
    { if: (n) => n.won, head: tr("Mantelpiece gives way"), sub: tr("Another cup for {name}; joiner on standby") },
    { if: (n) => n.won, head: tr("Trophy goes home on the bus"), sub: tr("{name} buys it a ticket") },
    { if: (n) => n.last && n.ratings, head: tr("Last, and loved"), sub: tr("Biggest cheer of the evening goes to eighth place") },
    { if: (n) => n.last, head: tr("Seven finish ahead of {name}"), sub: tr("“I had a good view of all of them”") },
    { if: (n) => n.last, head: tr("Somebody has to hold it up"), sub: tr("{name} keeps the bottom of the table where it is") },
    { if: (n) => n.showtimes > 1, head: tr("Roof found in next street"), sub: tr("Crowd apologises, will pay for tiles") },
    { if: (n) => n.ratings && !n.result, head: tr("Lost, but have you seen it?"), sub: tr("Switchboard jammed by viewers wanting it on again") },
    { if: (n) => n.result && n.rain, head: tr("Wet, cold and pleased"), sub: tr("{name} wrung out by officials") },
    { if: (n) => n.result && n.top, head: tr("Still up there"), sub: tr("{name} leads the season; neighbours asked to keep it down") },
    { if: (n) => n.result && !!n.beat, head: tr("{rival} shown the way home"), sub: tr("{name} finishes ahead, holds door") },
    { if: (n) => n.result, head: tr("Tidy work at the harbour"), sub: tr("{name} does the job; two or three people watch") },
    { if: (n) => n.ratings, head: tr("Nation late to bed"), sub: tr("{name} blamed by schools") },
    { if: (n) => n.rain, head: tr("Rain stops nothing"), sub: tr("Except {name}, slightly") },
    { if: (n) => !!n.beatenBy, head: tr("{rival} has the better of it"), sub: tr("{name} described as “thinking about it”") },
    { if: (n) => !!n.beatenBy, head: tr("So close, says nobody"), sub: tr("{rival} ahead of {name} by an amount") },
    { if: (n) => n.bloopers > 0, head: tr("Grass stains: the facts"), sub: tr("Our laundry correspondent on {name}’s evening") },
    { if: () => true, head: tr("Meeting held"), sub: tr("Results inside, beneath the tide times") },
    { if: () => true, head: tr("Man sees meeting"), sub: tr("“It was on when I got in,” he tells us") },
    { if: () => true, head: tr("Sport happens"), sub: tr("{name} was there for all of it") },
];

/** Further down the page: what won at the other meetings, and what is on page six. */
export const ELSEWHERE = [
    tr("{rival} won {meeting}, in a coat."), tr("{rival} won {meeting}, and thanked the horse."), tr("{rival} took {meeting}. It has been asked for back."), tr("{meeting} went to {rival}, by a nose. The nose is resting."),
    tr("{rival} won {meeting}. Nobody told {rival} until the bus."), tr("{meeting}: {rival} first, the caretaker a good second."), tr("{rival} won {meeting} and signed a marrow."), tr("{rival} took {meeting}, then took the wrong coat."), tr("{meeting} went to {rival}. The biscuits went early."),
] as const;
export const FOOTERS = [
    tr("Tides, page 6. Marrows, page 7. Canals, pages 8 to 31."), tr("Lost: one glove, page 4. Found: a different glove, page 5."), tr("Weather, page 2. Apology for the weather, page 3."), tr("Crossword, page 12. Answers to a different crossword, page 13."), tr("Letters about the gulls, page 9. Letters from the gulls, page 10."),
    tr("Your stars, page 14. All of them say Tuesday."), tr("Ferry times, page 6. Ferry excuses, page 7."), tr("For sale: deckchair, one careful owner, one careless."), tr("Marrow judge resigns, page 5. Marrow comments, page 6."),
] as const;

/** The microphone afterwards. Three things you could say; kind, cheeky, or nothing much. */
export interface Question {
    if: "beat" | "beaten";
    asks: string;
    kind: string;
    cheeky: string;
    plain: string;
}
export const QUESTIONS: readonly Question[] = [
    { if: "beat", asks: tr("You finished ahead of {rival} tonight. How does it feel?"), kind: tr("They made me work for it. I would not have run like that alone."), cheeky: tr("Who? Oh, behind me. I did not see them."), plain: tr("Good. Tired. Mostly good.") },
    { if: "beat", asks: tr("{rival} says it was the wind. Was it?"), kind: tr("It might have been. Ask me again after we have done it in the calm."), cheeky: tr("It was the same wind. I used mine better."), plain: tr("There was some wind.") },
    { if: "beat", asks: tr("Any message for {rival} at home?"), kind: tr("Same time next week, and the first round is on me."), cheeky: tr("There is a video. I would not watch it."), plain: tr("Not that I can think of.") },
    { if: "beat", asks: tr("People say you and {rival} do not get on."), kind: tr("People should come to breakfast. We get on very well at breakfast."), cheeky: tr("We get on fine. I get on first."), plain: tr("We have not really spoken.") },
    { if: "beaten", asks: tr("{rival} was too good for you tonight."), kind: tr("Best I have seen them. I would have clapped, but I was busy."), cheeky: tr("They were too good for themselves. It will not last."), plain: tr("Tonight, yes.") },
    { if: "beaten", asks: tr("What will you do about {rival}?"), kind: tr("Ask how they did it. I think they would tell me."), cheeky: tr("Hide their shoes."), plain: tr("Train.") },
    { if: "beaten", asks: tr("{rival} sent their best wishes. Will you be sending yours?"), kind: tr("I already have, with a cake."), cheeky: tr("They can have my second-best wishes."), plain: tr("I expect so.") },
    { if: "beat", asks: tr("Could {rival} have caught you, with another ten metres?"), kind: tr("With another five. I was looking for somewhere to lie down."), cheeky: tr("I would have waited. It gets lonely."), plain: tr("We only had the usual number.") },
    { if: "beat", asks: tr("{rival} wants to see your shoes."), kind: tr("They can borrow them. They will need three pairs of socks."), cheeky: tr("They have seen plenty of the soles."), plain: tr("They are shoes.") },
    { if: "beat", asks: tr("Does {rival} worry you at all?"), kind: tr("Every time. That is why I turn up early."), cheeky: tr("Only when they drive the minibus."), plain: tr("Not especially.") },
    { if: "beat", asks: tr("What did you say to {rival} at the end there?"), kind: tr("I said the next one is theirs. I hope I am wrong."), cheeky: tr("I asked if they would hold my coat."), plain: tr("I said well done.") },
    { if: "beaten", asks: tr("{rival} looked very comfortable out there."), kind: tr("They have worked for that. Nobody is born comfortable."), cheeky: tr("So does my sofa. I would not race it either."), plain: tr("They did, yes.") },
    { if: "beaten", asks: tr("Is {rival} simply better than you?"), kind: tr("Tonight they were better than everybody. It was a pleasure to be near it."), cheeky: tr("At evenings, maybe. I am a morning person."), plain: tr("At that, this week.") },
    { if: "beaten", asks: tr("{rival} has offered you some advice."), kind: tr("I will take it. They were right about the socks."), cheeky: tr("I have some for them. It is one word long."), plain: tr("That is good of them.") },
    { if: "beaten", asks: tr("Will you want another go at {rival}?"), kind: tr("As many as they will give me. I learn something every time."), cheeky: tr("They will want to be asleep when I have finished with them."), plain: tr("Yes.") },
    { if: "beaten", asks: tr("Where did {rival} win that, would you say?"), kind: tr("In the winter, when nobody was looking. Fair play."), cheeky: tr("In the car park. They had the good space."), plain: tr("Near the end.") },
];
/** What Babs makes of the answer. */
export const REPLIES = {
    kind: [tr("Lovely manners. Terrible television."), tr("That is what their mother wanted to hear.")],
    cheeky: [tr("Ooh. Somebody turn that up."), tr("That will be read out at breakfast.")],
    plain: [tr("Riveting. Back to you, Ray."), tr("I have had longer chats with the wind sock.")],
} as const;
export type Tone = keyof typeof REPLIES;

/** The rest of the post: a word from the coach, and somebody who wants you to open something. */
export const POST = {
    coach: { from: tr("The coach"), text: tr("I have the ground to myself on Tuesday, and the kettle. Come and do one event properly. I will be looking at one thing only: {note}."), go: tr("Train on Tuesday"), done: tr("That is it. That is the thing. Remember what you did."), missed: tr("Nearly. The kettle is still on. It usually is.") },
    fete: { from: tr("The Harbour Fête Committee"), text: tr("We should be honoured if you would open the fête. You will not have to do anything but smile, and possibly judge a marrow."), go: tr("Open the fête"), done: tr("You judged the marrows. Families have stopped speaking. It was on the front page of everything.") },
    rest: { from: tr("Your own handwriting"), text: tr("Stay in. Feet up. Nobody ever pulled a muscle on a sofa."), go: tr("Have the week off"), done: tr("You had a biscuit. You had another biscuit. You feel wonderful.") },
} as const;

/** The meetings, by size. The same ones come round again, as they do. */
export const MEETINGS = {
    small: [tr("The Lost Property Cup"), tr("Bring Your Own Chair"), tr("The Allotment Society Shield"), tr("Half-Day Closing Games"), tr("The Ferry Crew Open"), tr("The Car Park Classic"), tr("The Fishmongers’ Evening"), tr("The Under-Stairs Trophy"), tr("The Saturday Job Invitational")],
    proper: [tr("The Harbour Board Cup"), tr("The Ice Cream Sellers’ Plate"), tr("The Bus Timetable Trophy"), tr("The Brass Band Benevolent"), tr("The Big Wheel Stakes"), tr("The Deckchair Derby"), tr("The Mayor’s Second-Best Cup"), tr("The Promenade Plate"), tr("The Lifeboat Night")],
    big: [tr("The Golden Kettle"), tr("Night of a Thousand Flasks"), tr("The Controller’s Cup"), tr("The Coast to Coast"), tr("The Sunset Invitational"), tr("The Silver Thermos"), tr("The One With the Fireworks"), tr("The Evening Stripe Trophy"), tr("The Grand Harbour Final")],
} as const;

/** Where on the evening the programme goes out: how hard it is, and how many could be watching. */
export const SLOTS = [
    { name: tr("After the farming news"), what: tr("Gentle rivals, and viewers who were asleep already."), level: "easy", reach: 0.4 },
    { name: tr("Saturday teatime"), what: tr("Rivals on form, and something hot on everybody’s knees."), level: "normal", reach: 1 },
    { name: tr("Prime time"), what: tr("Hard rivals, sharper pencils, and the good curtains."), level: "hard", reach: 2.2 },
    { name: tr("Live by satellite"), what: tr("Legends only. It is breakfast somewhere, and they are all watching."), level: "legend", reach: 14 },
] as const;
