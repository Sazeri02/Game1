import type { ComicNoise } from "../core/audio";
import type { EventId } from "./types";

/**
 * The bloopers: every way there is to go wrong with style. An event shows one (animation, noise, a line from
 * the booth and a replay built round it) with `SportEvent.mishap`; the first time each is seen it goes on the
 * collection in the record book.
 */
export interface Blooper {
    event: EventId;
    /** The caption on the replay, and the title in the collection. */
    name: string;
    /** What happened, for the collection. */
    what: string;
    /** The booth. {name} is whoever did it. */
    lines: readonly string[];
    noise: ComicNoise;
}

export const BLOOPERS = {
    // ------------------------------------------------------------------ 100 metres
    faceplant: {
        event: "sprint", name: "Faceplant", noise: "splat",
        what: "Leaned out of the drive until the track arrived.",
        lines: ["{name} pitches straight onto the track!", "Too much lean! {name} has gone to inspect the surface.", "Over-balanced! The track is fine, everybody."],
    },
    rolled: {
        event: "sprint", name: "Forward roll", noise: "slideUp",
        what: "Held the coil too long and left the blocks sideways up.",
        lines: ["{name} has rolled out of the blocks! Tidy, mind you.", "Wrong sport, {name}. Lovely technique.", "Too much spring in the spring. {name} is already leaving."],
    },
    dipSlide: {
        event: "sprint", name: "The belly slide", noise: "slideDown",
        what: "Dipped for a line that was still ten metres off.",
        lines: ["{name} dips for the line! It is over there, {name}.", "Down goes {name}, and still travelling!", "That is one way to arrive. Mind the carpet burns."],
    },
    splits: {
        event: "sprint", name: "The splits", noise: "boing",
        what: "Lost count of the legs at full speed.",
        lines: ["One leg went left. The other did not get the message.", "{name} has done the splits at twenty miles an hour!", "Ooh. I felt that one up here."],
    },
    // ------------------------------------------------------------------ 110 m hurdles
    shortcut: {
        event: "hurdles", name: "The shortcut", noise: "clatter",
        what: "Forgot to jump. The hurdle remembered.",
        lines: ["You are supposed to go over it, {name}!", "Straight through! {name} has saved nobody any time.", "Down goes the hurdle. It never stood a chance."],
    },
    astride: {
        event: "hurdles", name: "Side-saddle", noise: "boing",
        what: "Took off early and came down on the bar.",
        lines: ["{name} has stopped for a sit down!", "Took off a week early, and landed on it. Oh dear.", "That is not what the bar is for, {name}."],
    },
    wearing: {
        event: "hurdles", name: "Wearing it", noise: "bonk",
        what: "Hit so many hurdles that one came along.",
        lines: ["{name} is wearing that one! Do we count it as cleared?", "Three down, and the last one is coming with us.", "I believe that is club property, {name}."],
    },
    // ------------------------------------------------------------------ long jump
    sandSlide: {
        event: "longJump", name: "Through the pit", noise: "slideDown",
        what: "Ran out of runway and carried on regardless.",
        lines: ["{name} forgot the jump! Straight in, on the tummy!", "That is a run, technically. A long run.", "No jump, plenty of beach."],
    },
    satDown: {
        event: "longJump", name: "Sat down early", noise: "splat",
        what: "Legs out far too soon. The sand took it from there.",
        lines: ["Sat down in mid-air! The sand is not impressed.", "{name} has taken a seat. We will wait.", "Legs out far too soon, and bottom first."],
    },
    ostrich: {
        event: "longJump", name: "The ostrich", noise: "bonk",
        what: "No kick, no reach. Head first.",
        lines: ["{name} has gone in head first! Legs are fine!", "Kick in the air next time, {name}. The sand tastes of sand.", "If you cannot see us, {name}, we can still see you."],
    },
    pogo: {
        event: "longJump", name: "Straight up", noise: "boing",
        what: "All height, no length.",
        lines: ["Up goes {name}! And down goes {name}. In the same place.", "A magnificent high jump. Wrong queue.", "Straight up! I make that a personal best for altitude."],
    },
    flop: {
        event: "longJump", name: "The superman", noise: "slideDown",
        what: "Let go before the jump had any up in it.",
        lines: ["{name} skims in like a flat stone!", "No height at all! That was a very short flight.", "All of the pose, none of the flying. The cape is on order."],
    },
    // ------------------------------------------------------------------ javelin
    teeter: {
        event: "javelin", name: "The windmill", noise: "wobble",
        what: "Stopped at the line. Most of them did.",
        lines: ["{name} is over! No, holding on! No, over.", "Arms going like a windmill, and the line is right there.", "The feet stopped. The rest of {name} has plans."],
    },
    moonshot: {
        event: "javelin", name: "What goes up", noise: "slideUp",
        what: "Threw it straight up and had to share a field with it.",
        lines: ["Straight up! {name}, I would move if I were you.", "It has got to come down somewhere. Oh. There.", "Heads! Everybody, heads!"],
    },
    wormBurner: {
        event: "javelin", name: "The lawnmower", noise: "slideDown",
        what: "Let go so flat it cut the grass.",
        lines: ["That has trimmed the outfield, {name}.", "Low. Very low. The worms have complained.", "{name} has mown a stripe. The groundsman is delighted."],
    },
    // ------------------------------------------------------------------ hammer
    caged: {
        event: "hammer", name: "Caught in the net", noise: "wobble",
        what: "The cage did its job. Everybody ducked.",
        lines: ["Into the net! Get down, {name}!", "That is what the cage is for. Thank you, cage.", "{name} has scored! Wrong sort of net."],
    },
    towed: {
        event: "hammer", name: "Attached", noise: "slideUp",
        what: "Would not let go. Neither would the hammer.",
        lines: ["Let go, {name}! Let GO!", "The hammer has thrown {name}!", "And there they both go. Measure from the shoes?"],
    },
    dizzy: {
        event: "hammer", name: "Still turning", noise: "birds",
        what: "The turns stopped. The stadium did not.",
        lines: ["{name} has stopped. The world has not.", "Somebody fetch {name} a chair. Oh, found one. The floor.", "That is four turns and a sit down."],
    },
    // ------------------------------------------------------------------ pole vault
    tookBar: {
        event: "poleVault", name: "Took it home", noise: "clatter",
        what: "Did not clear the bar. Kept it, though.",
        lines: ["{name} has brought the bar down for a closer look.", "You were meant to leave that up there, {name}.", "That is one way to carry it back."],
    },
    sender: {
        event: "poleVault", name: "Return to sender", noise: "slideDown",
        what: "Hung on, stopped, and came back the way it all began.",
        lines: ["Up goes {name}... and stops... and back we come!", "Return to sender! {name} is home already.", "Swing up, {name}! It is a pole, not a bus."],
    },
    metMat: {
        event: "poleVault", name: "Met the mat", noise: "boing",
        what: "Ran at a very large cushion. The cushion won.",
        lines: ["{name} has run into the furniture!", "No plant, no vault, one very soft landing.", "The mat did not see that coming either."],
    },
    // ------------------------------------------------------------------ high jump
    limbo: {
        event: "highJump", name: "Limbo", noise: "boing",
        what: "Forgot to jump. There turned out to be plenty of room underneath.",
        lines: ["{name} has gone UNDER it! Backwards! Is that allowed?", "How low can you go, {name}? Lower than that, apparently.", "Lovely limbo. Wrong afternoon for it."],
    },
    goingDown: {
        event: "highJump", name: "Going down", noise: "slideDown",
        what: "Sat on the bar. Rode it to the ground floor.",
        lines: ["{name} is sitting on it! And... down... we... go.", "Second floor. First floor. Ground floor, {name}. Mind the doors.", "It is a bar, {name}, not a bench."],
    },
    tooSoon: {
        event: "highJump", name: "Wrong stop", noise: "bonk",
        what: "Got off one clap early, and had to wait underneath.",
        lines: ["{name} has jumped at a bar that was not there yet!", "One clap early, {name}. The bar has come down to say so.", "Beautiful jump. It was over there, though."],
    },
    banana: {
        event: "highJump", name: "The banana", noise: "boing",
        what: "Arched. Stayed arched. Rocked.",
        lines: ["You can stop bending now, {name}.", "{name} has set! Somebody fetch a fruit bowl.", "Back and forth, back and forth. Very soothing, {name}."],
    },
    // ------------------------------------------------------------------ trampoline
    tumbleDryer: {
        event: "trampoline", name: "Tumble dryer", noise: "wobble",
        what: "Went in on a hot wash. Came out a size smaller.",
        lines: ["{name} is in with the towels!", "Round and round {name} goes. Has anybody got change for the machine?", "That is forty minutes on synthetics, that is."],
    },
    headFirst: {
        event: "trampoline", name: "Head and shoulders", noise: "boing",
        what: "Three bounces on the top of the head, arms folded, as if it were the plan.",
        lines: ["{name} is bouncing on their HAIR!", "Upside down, arms folded. {name} has decided to own it.", "I have seen it done with a stick. Never without."],
    },
    mindTheGap: {
        event: "trampoline", name: "Mind the gap", noise: "slideDown",
        what: "One leg stayed on the trampoline. The other one went to see what was under it.",
        lines: ["{name} has gone between the springs!", "Half of {name} is still competing.", "Mind the gap, {name}. Oh. Too late to mind it."],
    },
    nextDoor: {
        event: "trampoline", name: "Next door", noise: "slideUp",
        what: "Ran out of trampoline. Used somebody else's.",
        lines: ["{name} has gone next door!", "{name} is popping round. They were not expecting company.", "That is not your trampoline, {name}!"],
    },
    // ------------------------------------------------------------------ clay shooting
    bothBarrels: {
        event: "clays", name: "Both barrels", noise: "slideUp",
        what: "Fired both at once. One went forwards.",
        lines: ["{name} has fired both barrels, and left!", "It goes one way, Babs, and {name} goes the other.", "One at a time, {name}! One at a time!"],
    },
    rubberDuck: {
        event: "clays", name: "The wrong bird", noise: "slideDown",
        what: "Fired before there was anything up there. There was something up there.",
        lines: ["{name} has shot down a rubber duck. It is cross.", "What was that doing up there?", "Nothing had left yet, {name}! Well. Nothing of ours."],
    },
    handDelivered: {
        event: "clays", name: "Hand delivered", noise: "slideDown",
        what: "Missed three. The next one was brought to the door.",
        lines: ["If {name} will not come to the clay, the clay will come to {name}.", "They have sent one round in person.", "Signed for, {name}?"],
    },
    allTheWayRound: {
        event: "clays", name: "All the way round", noise: "wobble",
        what: "Followed it off the end of the sky, and kept going. Everybody else lay down.",
        lines: ["{name} is still turning! Everybody DOWN!", "That is the crowd, {name}! That is US!", "Round they go. Very smooth. Nobody is watching, they are all on the floor."],
    },
    // ------------------------------------------------------------------ weightlifting
    emptyHanded: {
        event: "weightlifting", name: "Empty-handed", noise: "slideDown",
        what: "Stood up beautifully. Left the weight where it was.",
        lines: ["Magnificent, {name}! Now try it with the bar.", "{name} has lifted nothing, perfectly.", "Lovely shape. It is still on the floor, {name}."],
    },
    takenAlong: {
        event: "weightlifting", name: "Taken along", noise: "slideUp",
        what: "Would not let go of it. It would not stop.",
        lines: ["{name} is leaving! The bar is driving!", "Let GO of it, {name}!", "Off they go together. We will send the coat on."],
    },
    pinned: {
        event: "weightlifting", name: "Tea tray", noise: "splat",
        what: "Sat down under it. Stayed there. Somewhere to put the elbows, at least.",
        lines: ["{name} has sat down, and I do not think they will be getting up.", "That is a lap tray, {name}. A very heavy lap tray.", "Has anybody got a jack? {name} would like to stand up."],
    },
    seesaw: {
        event: "weightlifting", name: "Seesaw", noise: "clatter",
        what: "All the weights went off one end. So the other end went off with the lifter.",
        lines: ["And over the top goes {name}! You have to take them off evenly!", "One end first, {name}. That is the one thing they tell you.", "{name} has been weighed, and found lighter than the other side."],
    },
    // ------------------------------------------------------------------ 50 m freestyle
    earlyBird: {
        event: "swim", name: "Early bird", noise: "splat",
        what: "Went in before the horn, all alone.",
        lines: ["{name} is in! Nobody else is. Come back, {name}.", "Lovely and early. A bit too early.", "One splash. There should be eight."],
    },
    dozed: {
        event: "swim", name: "Nodded off", noise: "slideDown",
        what: "Missed the horn and toppled in.",
        lines: ["The horn has gone, {name}. {name}? Oh, there we go.", "Asleep on the blocks! And in.", "Seven have left. {name} is following, eventually."],
    },
    bonk: {
        event: "swim", name: "Found the wall", noise: "bonk",
        what: "No flip, just a wall.",
        lines: ["{name} has found the wall. With the head.", "You turn BEFORE it, {name}.", "That is why we put a wall there. So you know when to stop."],
    },
    gasp: {
        event: "swim", name: "Out of puff", noise: "wobble",
        what: "Forgot to breathe. Remembered suddenly.",
        lines: ["{name} has run out of air! It is all around, {name}, just up a bit.", "That is a swimmer running on fumes.", "Breathe, {name}! It is allowed!"],
    },
    // ------------------------------------------------------------------ platform dive
    smack: {
        event: "dive", name: "Smack", noise: "splat",
        what: "Ten metres, flat out, on the front.",
        lines: ["Ooh! Flat as a letter through a door.", "I heard that in the car park.", "{name} and the water have had words."],
    },
    cannonball: {
        event: "dive", name: "Cannonball", noise: "boing",
        what: "Never came out of the tuck. The front row got wet.",
        lines: ["Cannonball! The judges want a towel.", "{name} has emptied half the pool!", "Full marks from the under-tens. Nobody else."],
    },
    offSheet: {
        event: "dive", name: "Off the sheet", noise: "wobble",
        what: "Filled in one dive and did another.",
        lines: ["That is not the dive on the sheet!", "{name} improvises. The judges do not care for jazz.", "Something was declared. That was something else."],
    },
    walkedOff: {
        event: "dive", name: "Off the end", noise: "slideDown",
        what: "Crouched for so long the board gave up waiting.",
        lines: ["{name} has fallen off! It is a long way down!", "No spring at all. Just arms.", "That was less a dive than a departure."],
    },
    // ------------------------------------------------------------------ archery
    scenery: {
        event: "archery", name: "Hit the scenery", noise: "wobble",
        what: "Missed the target, the straw and the stand.",
        lines: ["{name} has shot the sunset!", "Not the target. A very good hit on the wall, though.", "We will need to touch up the paint after that one."],
    },
    twanged: {
        event: "archery", name: "Snatched it", noise: "boing",
        what: "Let go the instant it was drawn. The string had a say.",
        lines: ["Ow! The string got {name} on the nose.", "Snatched it! Wait for the quiet, {name}.", "In a hurry, {name}? The target is not going anywhere."],
    },
    overWall: {
        event: "archery", name: "Over the wall", noise: "slideUp",
        what: "Held until the arms gave out. Somebody's picnic is ruined.",
        lines: ["That has gone over the wall! Is there anyone back there?", "Held it, held it, and lost it. Goodbye, arrow.", "Somebody out there has a sandwich on a stick."],
    },
    toes: {
        event: "archery", name: "Mind your toes", noise: "bonk",
        what: "The clock ran out, and so did the grip.",
        lines: ["Time! And {name} has dropped it. On the foot.", "The clock beat {name}. So did gravity.", "That is the closest arrow of the day. To {name}."],
    },
    // ------------------------------------------------------------------ relay
    butterfingers: {
        event: "relay", name: "Butterfingers", noise: "slideDown",
        what: "Two hands, one baton, and a disagreement about when.",
        lines: ["It's down! The baton is on the floor!", "Dropped it! And it is rolling. Of course it is rolling.", "One job. It weighs fifty grams. One job."],
    },
    ranOff: {
        event: "relay", name: "Left without it", noise: "boing",
        what: "A magnificent start. The baton was somewhere else at the time.",
        lines: ["They have run out of box, and out of ideas!", "Beautiful running. Nothing in the hand, but beautiful running.", "Off like a shot! Somebody tell them it is a relay."],
    },
    pileUp: {
        event: "relay", name: "Rear-ended", noise: "splat",
        what: "Nobody said go. Somebody arrived anyway.",
        lines: ["Straight into the back of them! At twenty-five miles an hour!", "They were waiting for the baton. The baton brought a friend.", "Ooh! We shall need the insurance details from both parties."],
    },
    hotPotato: {
        event: "relay", name: "Hot potato", noise: "wobble",
        what: "Caught it. Caught it again. Caught it a third time.",
        lines: ["Got it! No. Got it! No. Got it.", "That is juggling. The circus is next week.", "It has been in both hands and I think a foot."],
    },
} as const satisfies Record<string, Blooper>;

export type BlooperId = keyof typeof BLOOPERS;

export const BLOOPER_IDS = Object.keys(BLOOPERS) as BlooperId[];

export const isBlooper = (id: string): id is BlooperId => Object.prototype.hasOwnProperty.call(BLOOPERS, id);
