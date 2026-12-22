import { tr } from "../../text/t";
import type { EventId } from "../types";

// The twelve of them, and what becomes of you and each of them. Everybody writes three times if you
// answer: first they want something, then they want a race, and then there is a parcel. Which letter
// it is depends on how you have treated them, on the track, at the microphone and in the post.

export interface Arc {
    /** the first letter: what they are after */
    asks: string;
    /** ...what they make of yes, and of no */
    yes: string;
    no: string;
    /** the second: one event, them against you. Friends put it differently */
    event: EventId;
    warm: string;
    cold: string;
    /** the parcel, to a friend and to anybody else */
    friend: string;
    foe: string;
}

export const ARCS: Record<string, Arc> = {
    vance: {
        asks: tr("I start fast. Everybody knows that. I would like somebody to stand next to me at training and not mention what happens after sixty metres."),
        yes: tr("You did not mention it once. I noticed."),
        no: tr("Fine. I will not mention yours either. Loudly."),
        event: "sprint",
        warm: tr("One hundred metres, you and me. I have been practising the second half."),
        cold: tr("One hundred metres. Bring a book for the finish, you will have time to read."),
        friend: tr("I ran the whole thing at one speed this morning. It was awful. Have these, you earned them."),
        foe: tr("I am leaving these outside your door because I am too quick to be seen doing it."),
    },
    okafor: {
        asks: tr("I am not ready before eleven in the morning. Would you tell the organisers it was your idea to start late?"),
        yes: tr("Everybody blamed you. I slept beautifully."),
        no: tr("I was up at seven. I am still up at seven, in my heart."),
        event: "swim",
        warm: tr("Come and swim. I will be behind you until I am not."),
        cold: tr("Two lengths. I will let you have the first one."),
        friend: tr("You waited for me all season. Nobody waits for me. Open it slowly."),
        foe: tr("I meant to send this in week two. It has only just arrived. So have I."),
    },
    lund: {
        asks: tr("I am keeping a notebook on everybody. Yours is thin. May I watch you train, and write?"),
        yes: tr("Eleven pages. Your left foot has a chapter."),
        no: tr("Then I shall have to guess. I am very good at guessing."),
        event: "archery",
        warm: tr("Six arrows each. I have calculated that it will be pleasant."),
        cold: tr("Six arrows each. I have calculated the rest too, but I will not spoil it."),
        friend: tr("The notebook is finished. The last page says: cannot be explained. I have never written that before."),
        foe: tr("The notebook is finished. I am returning the pen I took from you in week one. It was research."),
    },
    wrona: {
        asks: tr("I have bought a piano. It is on the ground floor. It needs to be on the third."),
        yes: tr("You lifted the small end. It is still a piano. Thank you."),
        no: tr("I carried it alone. I played something sad on it."),
        event: "hammer",
        warm: tr("We throw. Then there is soup."),
        cold: tr("We throw. There is soup, but it is mine."),
        friend: tr("My mother made this for you. She has not seen you. She guessed, from the way I lift things when I talk about you."),
        foe: tr("My mother made this for you. She says I must be nicer. So. Here."),
    },
    ferran: {
        asks: tr("I am having my portrait done, and I need somebody in the background, looking impressed. You have the face."),
        yes: tr("You are a natural. You look amazed in all nine."),
        no: tr("I used a coat stand. It was better at it."),
        event: "dive",
        warm: tr("Ten metres, three dives, and the good photographer. Wear something that goes with me."),
        cold: tr("Ten metres, three dives. Stand anywhere you like, they will crop you out."),
        friend: tr("They printed the one with both of us. I look wonderful. You look pleased for me. It is my favourite."),
        foe: tr("I had a spare. I always have a spare. Do not make it a thing."),
    },
    arata: {
        asks: tr("Hello! My teacher says I have to interview an athlete who is old. Are you free?"),
        yes: tr("I got full marks! She said your knees were very moving."),
        no: tr("I interviewed the groundsman. He was in a film once."),
        event: "longJump",
        warm: tr("My whole class is coming on Saturday. Can we do the long jump? They like the sand."),
        cold: tr("My whole class is coming on Saturday. I told them I would beat you. Please turn up."),
        friend: tr("We made you something in class. It took everybody. The glue is still a bit wet."),
        foe: tr("We made this for whoever won. Then we voted, and it was you anyway. I did not vote for you. I am being honest."),
    },
    duval: {
        asks: tr("I have done four of these, chérie, and nobody ever carries my bag. I mention it."),
        yes: tr("Careful with it. There is a cheese in there."),
        no: tr("I see. In my day we carried each other. I carried a Belgian for a week."),
        event: "hurdles",
        warm: tr("Ten hurdles, for old times. My old times. You may borrow them."),
        cold: tr("Ten hurdles. I have been over more of them than you have had breakfasts."),
        friend: tr("I wore this at my first Games. It does not fit me now, and it does not fit you yet. Wear it anyway."),
        foe: tr("I wore this at my first Games. I was insufferable too. It passes. Take it."),
    },
    whitlock: {
        asks: tr("Mate, I am no good on land. Would you walk round a car park with me till I get used to it?"),
        yes: tr("Did the whole multi-storey. Only fell over on level three."),
        no: tr("No worries. Went on me own. Got a parking ticket."),
        event: "swim",
        warm: tr("Come to the pool. You showed me yours, I will show you mine."),
        cold: tr("Pool. Fifty metres. No car parks."),
        friend: tr("Found this in a rock pool when I was six. Been waiting to give it to somebody who can walk."),
        foe: tr("Found this at the bottom of the pool. Reckon it is yours. If it is not, it is now."),
    },
    desta: {
        asks: tr("I count under my breath when I run. The others find it annoying. Would you count with me, so there are two of us?"),
        yes: tr("One, two. Somebody asked us to stop. We were in perfect time."),
        no: tr("One. Two. One. Two. Do you see how lonely that sounds?"),
        event: "relay",
        warm: tr("A relay needs two people who can count. I know two."),
        cold: tr("We could run the relay. I will be with somebody who can count."),
        friend: tr("I have set it to our tempo. If you put it to your ear you will hear us being annoying."),
        foe: tr("You are a quarter of a beat behind. It has bothered me since March. This will help."),
    },
    quintero: {
        asks: tr("I am thinking of jumping off something new. Would you come and say it is a bad idea, so I can say I was warned?"),
        yes: tr("You said it very clearly. I had a lovely time."),
        no: tr("Nobody warned me. I would like that written on the cast."),
        event: "poleVault",
        warm: tr("Name a height. I will name a higher one. It is how I show affection."),
        cold: tr("Name a height. It will look very small from where I am."),
        friend: tr("I dropped this from a great height to see if it was good enough for you. It bounced."),
        foe: tr("I dropped this from a great height to see if it would break. It did not. I suppose that is you all over."),
    },
    halvorsen: {
        asks: tr("I am told I am unapproachable. Approach me. Once. In public."),
        yes: tr("That was sufficient."),
        no: tr("Noted."),
        event: "javelin",
        warm: tr("Javelin. I will say hello first. I have practised it."),
        cold: tr("Javelin."),
        friend: tr("I knitted this. It is my first one. You will wear it."),
        foe: tr("I knitted this. It has a hole in it. You know why."),
    },
    clarke: {
        asks: tr("My friend! I am throwing a party for the whole stadium and I have forgotten to order any food. Do you know anybody with eight thousand sandwiches?"),
        yes: tr("Eight thousand and four! Who were the four for? Beautiful!"),
        no: tr("We ate crisps. It was still beautiful. You were missed, and the sandwiches were missed."),
        event: "sprint",
        warm: tr("Run with me! The loser buys everybody an ice cream, and I have forgotten my wallet!"),
        cold: tr("Run against me! The crowd wants to see you smile, and one of us has to do it!"),
        friend: tr("From everybody in block C! They signed it! Some of them signed it twice!"),
        foe: tr("From everybody in block C! They say you frown at them. They got you this so you would stop!"),
    },
};

/** How things stand between you, from the bottom up. */
export const REGARD = [tr("Not speaking"), tr("Frosty"), tr("Wary"), tr("Nodding terms"), tr("Friendly"), tr("Good friends"), tr("Would hold your towel")];
export const MOST_REGARD = 3;
export const regardName = (n: number): string => REGARD[Math.max(0, Math.min(6, Math.round(n) + 3))];
