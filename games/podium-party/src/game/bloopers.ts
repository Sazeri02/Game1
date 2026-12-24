import type { ComicNoise } from "../core/audio";
import type { EventId } from "./types";
import { tr } from "../text/t";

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
        event: "sprint", name: tr("Faceplant"), noise: "splat",
        what: tr("Leaned out of the drive until the track arrived."),
        lines: [tr("{name} pitches straight onto the track!"), tr("Too much lean! {name} has gone to inspect the surface."), tr("Over-balanced! The track is fine, everybody.")],
    },
    rolled: {
        event: "sprint", name: tr("Forward roll"), noise: "slideUp",
        what: tr("Held the coil too long and left the blocks sideways up."),
        lines: [tr("{name} has rolled out of the blocks! Tidy, mind you."), tr("Wrong sport, {name}. Lovely technique."), tr("Too much spring in the spring. {name} is already leaving.")],
    },
    dipSlide: {
        event: "sprint", name: tr("The belly slide"), noise: "slideDown",
        what: tr("Dipped for a line that was still ten metres off."),
        lines: [tr("{name} dips for the line! It is over there, {name}."), tr("Down goes {name}, and still travelling!"), tr("That is one way to arrive. Mind the carpet burns.")],
    },
    splits: {
        event: "sprint", name: tr("The splits"), noise: "boing",
        what: tr("Lost count of the legs at full speed."),
        lines: [tr("One leg went left. The other did not get the message."), tr("{name} has done the splits at twenty miles an hour!"), tr("Ooh. I felt that one up here.")],
    },
    // ------------------------------------------------------------------ 110 m hurdles
    shortcut: {
        event: "hurdles", name: tr("The shortcut"), noise: "clatter",
        what: tr("Forgot to jump. The hurdle remembered."),
        lines: [tr("You are supposed to go over it, {name}!"), tr("Straight through! {name} has saved nobody any time."), tr("Down goes the hurdle. It never stood a chance.")],
    },
    astride: {
        event: "hurdles", name: tr("Side-saddle"), noise: "boing",
        what: tr("Took off early and came down on the bar."),
        lines: [tr("{name} has stopped for a sit down!"), tr("Took off a week early, and landed on it. Oh dear."), tr("That is not what the bar is for, {name}.")],
    },
    wearing: {
        event: "hurdles", name: tr("Wearing it"), noise: "bonk",
        what: tr("Hit so many hurdles that one came along."),
        lines: [tr("{name} is wearing that one! Do we count it as cleared?"), tr("Three down, and the last one is coming with us."), tr("I believe that is club property, {name}.")],
    },
    // ------------------------------------------------------------------ long jump
    sandSlide: {
        event: "longJump", name: tr("Through the pit"), noise: "slideDown",
        what: tr("Ran out of runway and carried on regardless."),
        lines: [tr("{name} forgot the jump! Straight in, on the tummy!"), tr("That is a run, technically. A long run."), tr("No jump, plenty of beach.")],
    },
    satDown: {
        event: "longJump", name: tr("Sat down early"), noise: "splat",
        what: tr("Legs out far too soon. The sand took it from there."),
        lines: [tr("Sat down in mid-air! The sand is not impressed."), tr("{name} has taken a seat. We will wait."), tr("Legs out far too soon, and bottom first.")],
    },
    ostrich: {
        event: "longJump", name: tr("The ostrich"), noise: "bonk",
        what: tr("No kick, no reach. Head first."),
        lines: [tr("{name} has gone in head first! Legs are fine!"), tr("Kick in the air next time, {name}. The sand tastes of sand."), tr("If you cannot see us, {name}, we can still see you.")],
    },
    pogo: {
        event: "longJump", name: tr("Straight up"), noise: "boing",
        what: tr("All height, no length."),
        lines: [tr("Up goes {name}! And down goes {name}. In the same place."), tr("A magnificent high jump. Wrong queue."), tr("Straight up! I make that a personal best for altitude.")],
    },
    flop: {
        event: "longJump", name: tr("The superman"), noise: "slideDown",
        what: tr("Let go before the jump had any up in it."),
        lines: [tr("{name} skims in like a flat stone!"), tr("No height at all! That was a very short flight."), tr("All of the pose, none of the flying. The cape is on order.")],
    },
    // ------------------------------------------------------------------ javelin
    teeter: {
        event: "javelin", name: tr("The windmill"), noise: "wobble",
        what: tr("Stopped at the line. Most of them did."),
        lines: [tr("{name} is over! No, holding on! No, over."), tr("Arms going like a windmill, and the line is right there."), tr("The feet stopped. The rest of {name} has plans.")],
    },
    moonshot: {
        event: "javelin", name: tr("What goes up"), noise: "slideUp",
        what: tr("Threw it straight up and had to share a field with it."),
        lines: [tr("Straight up! {name}, I would move if I were you."), tr("It has got to come down somewhere. Oh. There."), tr("Heads! Everybody, heads!")],
    },
    wormBurner: {
        event: "javelin", name: tr("The lawnmower"), noise: "slideDown",
        what: tr("Let go so flat it cut the grass."),
        lines: [tr("That has trimmed the outfield, {name}."), tr("Low. Very low. The worms have complained."), tr("{name} has mown a stripe. The groundsman is delighted.")],
    },
    // ------------------------------------------------------------------ hammer
    caged: {
        event: "hammer", name: tr("Caught in the net"), noise: "wobble",
        what: tr("The cage did its job. Everybody ducked."),
        lines: [tr("Into the net! Get down, {name}!"), tr("That is what the cage is for. Thank you, cage."), tr("{name} has scored! Wrong sort of net.")],
    },
    towed: {
        event: "hammer", name: tr("Attached"), noise: "slideUp",
        what: tr("Would not let go. Neither would the hammer."),
        lines: [tr("Let go, {name}! Let GO!"), tr("The hammer has thrown {name}!"), tr("And there they both go. Measure from the shoes?")],
    },
    dizzy: {
        event: "hammer", name: tr("Still turning"), noise: "birds",
        what: tr("The turns stopped. The stadium did not."),
        lines: [tr("{name} has stopped. The world has not."), tr("Somebody fetch {name} a chair. Oh, found one. The floor."), tr("That is four turns and a sit down.")],
    },
    // ------------------------------------------------------------------ pole vault
    tookBar: {
        event: "poleVault", name: tr("Took it home"), noise: "clatter",
        what: tr("Did not clear the bar. Kept it, though."),
        lines: [tr("{name} has brought the bar down for a closer look."), tr("You were meant to leave that up there, {name}."), tr("That is one way to carry it back.")],
    },
    sender: {
        event: "poleVault", name: tr("Return to sender"), noise: "slideDown",
        what: tr("Hung on, stopped, and came back the way it all began."),
        lines: [tr("Up goes {name}... and stops... and back we come!"), tr("Return to sender! {name} is home already."), tr("Swing up, {name}! It is a pole, not a bus.")],
    },
    metMat: {
        event: "poleVault", name: tr("Met the mat"), noise: "boing",
        what: tr("Ran at a very large cushion. The cushion won."),
        lines: [tr("{name} has run into the furniture!"), tr("No plant, no vault, one very soft landing."), tr("The mat did not see that coming either.")],
    },
    // ------------------------------------------------------------------ high jump
    limbo: {
        event: "highJump", name: tr("Limbo"), noise: "boing",
        what: tr("Forgot to jump. There turned out to be plenty of room underneath."),
        lines: [tr("{name} has gone UNDER it! Backwards! Is that allowed?"), tr("How low can you go, {name}? Lower than that, apparently."), tr("Lovely limbo. Wrong afternoon for it.")],
    },
    goingDown: {
        event: "highJump", name: tr("Going down"), noise: "slideDown",
        what: tr("Sat on the bar. Rode it to the ground floor."),
        lines: [tr("{name} is sitting on it! And... down... we... go."), tr("Second floor. First floor. Ground floor, {name}. Mind the doors."), tr("It is a bar, {name}, not a bench.")],
    },
    tooSoon: {
        event: "highJump", name: tr("Wrong stop"), noise: "bonk",
        what: tr("Got off one clap early, and had to wait underneath."),
        lines: [tr("{name} has jumped at a bar that was not there yet!"), tr("One clap early, {name}. The bar has come down to say so."), tr("Beautiful jump. It was over there, though.")],
    },
    banana: {
        event: "highJump", name: tr("The banana"), noise: "boing",
        what: tr("Arched. Stayed arched. Rocked."),
        lines: [tr("You can stop bending now, {name}."), tr("{name} has set! Somebody fetch a fruit bowl."), tr("Back and forth, back and forth. Very soothing, {name}.")],
    },
    // ------------------------------------------------------------------ trampoline
    tumbleDryer: {
        event: "trampoline", name: tr("Tumble dryer"), noise: "wobble",
        what: tr("Went in on a hot wash. Came out a size smaller."),
        lines: [tr("{name} is in with the towels!"), tr("Round and round {name} goes. Has anybody got change for the machine?"), tr("That is forty minutes on synthetics, that is.")],
    },
    headFirst: {
        event: "trampoline", name: tr("Head and shoulders"), noise: "boing",
        what: tr("Three bounces on the top of the head, arms folded, as if it were the plan."),
        lines: [tr("{name} is bouncing on their HAIR!"), tr("Upside down, arms folded. {name} has decided to own it."), tr("I have seen it done with a stick. Never without.")],
    },
    mindTheGap: {
        event: "trampoline", name: tr("Mind the gap"), noise: "slideDown",
        what: tr("One leg stayed on the trampoline. The other one went to see what was under it."),
        lines: [tr("{name} has gone between the springs!"), tr("Half of {name} is still competing."), tr("Mind the gap, {name}. Oh. Too late to mind it.")],
    },
    nextDoor: {
        event: "trampoline", name: tr("Next door"), noise: "slideUp",
        what: tr("Ran out of trampoline. Used somebody else's."),
        lines: [tr("{name} has gone next door!"), tr("{name} is popping round. They were not expecting company."), tr("That is not your trampoline, {name}!")],
    },
    // ------------------------------------------------------------------ clay shooting
    bothBarrels: {
        event: "clays", name: tr("Both barrels"), noise: "slideUp",
        what: tr("Fired both at once. One went forwards."),
        lines: [tr("{name} has fired both barrels, and left!"), tr("It goes one way, Babs, and {name} goes the other."), tr("One at a time, {name}! One at a time!")],
    },
    rubberDuck: {
        event: "clays", name: tr("The wrong bird"), noise: "slideDown",
        what: tr("Fired before there was anything up there. There was something up there."),
        lines: [tr("{name} has shot down a rubber duck. It is cross."), tr("What was that doing up there?"), tr("Nothing had left yet, {name}! Well. Nothing of ours.")],
    },
    handDelivered: {
        event: "clays", name: tr("Hand delivered"), noise: "slideDown",
        what: tr("Missed three. The next one was brought to the door."),
        lines: [tr("If {name} will not come to the clay, the clay will come to {name}."), tr("They have sent one round in person."), tr("Signed for, {name}?")],
    },
    allTheWayRound: {
        event: "clays", name: tr("All the way round"), noise: "wobble",
        what: tr("Followed it off the end of the sky, and kept going. Everybody else lay down."),
        lines: [tr("{name} is still turning! Everybody DOWN!"), tr("That is the crowd, {name}! That is US!"), tr("Round they go. Very smooth. Nobody is watching, they are all on the floor.")],
    },
    // ------------------------------------------------------------------ weightlifting
    emptyHanded: {
        event: "weightlifting", name: tr("Empty-handed"), noise: "slideDown",
        what: tr("Stood up beautifully. Left the weight where it was."),
        lines: [tr("Magnificent, {name}! Now try it with the bar."), tr("{name} has lifted nothing, perfectly."), tr("Lovely shape. It is still on the floor, {name}.")],
    },
    takenAlong: {
        event: "weightlifting", name: tr("Taken along"), noise: "slideUp",
        what: tr("Would not let go of it. It would not stop."),
        lines: [tr("{name} is leaving! The bar is driving!"), tr("Let GO of it, {name}!"), tr("Off they go together. We will send the coat on.")],
    },
    pinned: {
        event: "weightlifting", name: tr("Tea tray"), noise: "splat",
        what: tr("Sat down under it. Stayed there. Somewhere to put the elbows, at least."),
        lines: [tr("{name} has sat down, and I do not think they will be getting up."), tr("That is a lap tray, {name}. A very heavy lap tray."), tr("Has anybody got a jack? {name} would like to stand up.")],
    },
    seesaw: {
        event: "weightlifting", name: tr("Seesaw"), noise: "clatter",
        what: tr("All the weights went off one end. So the other end went off with the lifter."),
        lines: [tr("And over the top goes {name}! You have to take them off evenly!"), tr("One end first, {name}. That is the one thing they tell you."), tr("{name} has been weighed, and found lighter than the other side.")],
    },
    // ------------------------------------------------------------------ 50 m freestyle
    earlyBird: {
        event: "swim", name: tr("Early bird"), noise: "splat",
        what: tr("Went in before the horn, all alone."),
        lines: [tr("{name} is in! Nobody else is. Come back, {name}."), tr("Lovely and early. A bit too early."), tr("One splash. There should be eight.")],
    },
    dozed: {
        event: "swim", name: tr("Nodded off"), noise: "slideDown",
        what: tr("Missed the horn and toppled in."),
        lines: [tr("The horn has gone, {name}. {name}? Oh, there we go."), tr("Asleep on the blocks! And in."), tr("Seven have left. {name} is following, eventually.")],
    },
    bonk: {
        event: "swim", name: tr("Found the wall"), noise: "bonk",
        what: tr("No flip, just a wall."),
        lines: [tr("{name} has found the wall. With the head."), tr("You turn BEFORE it, {name}."), tr("That is why we put a wall there. So you know when to stop.")],
    },
    gasp: {
        event: "swim", name: tr("Out of puff"), noise: "wobble",
        what: tr("Forgot to breathe. Remembered suddenly."),
        lines: [tr("{name} has run out of air! It is all around, {name}, just up a bit."), tr("That is a swimmer running on fumes."), tr("Breathe, {name}! It is allowed!")],
    },
    // ------------------------------------------------------------------ platform dive
    smack: {
        event: "dive", name: tr("Smack"), noise: "splat",
        what: tr("Ten metres, flat out, on the front."),
        lines: [tr("Ooh! Flat as a letter through a door."), tr("I heard that in the car park."), tr("{name} and the water have had words.")],
    },
    cannonball: {
        event: "dive", name: tr("Cannonball"), noise: "boing",
        what: tr("Never came out of the tuck. The front row got wet."),
        lines: [tr("Cannonball! The judges want a towel."), tr("{name} has emptied half the pool!"), tr("Full marks from the under-tens. Nobody else.")],
    },
    offSheet: {
        event: "dive", name: tr("Off the sheet"), noise: "wobble",
        what: tr("Filled in one dive and did another."),
        lines: [tr("That is not the dive on the sheet!"), tr("{name} improvises. The judges do not care for jazz."), tr("Something was declared. That was something else.")],
    },
    walkedOff: {
        event: "dive", name: tr("Off the end"), noise: "slideDown",
        what: tr("Crouched for so long the board gave up waiting."),
        lines: [tr("{name} has fallen off! It is a long way down!"), tr("No spring at all. Just arms."), tr("That was less a dive than a departure.")],
    },
    // ------------------------------------------------------------------ archery
    scenery: {
        event: "archery", name: tr("Hit the scenery"), noise: "wobble",
        what: tr("Missed the target, the straw and the stand."),
        lines: [tr("{name} has shot the sunset!"), tr("Not the target. A very good hit on the wall, though."), tr("We will need to touch up the paint after that one.")],
    },
    twanged: {
        event: "archery", name: tr("Snatched it"), noise: "boing",
        what: tr("Let go the instant it was drawn. The string had a say."),
        lines: [tr("Ow! The string got {name} on the nose."), tr("Snatched it! Wait for the quiet, {name}."), tr("In a hurry, {name}? The target is not going anywhere.")],
    },
    overWall: {
        event: "archery", name: tr("Over the wall"), noise: "slideUp",
        what: tr("Held until the arms gave out. Somebody's picnic is ruined."),
        lines: [tr("That has gone over the wall! Is there anyone back there?"), tr("Held it, held it, and lost it. Goodbye, arrow."), tr("Somebody out there has a sandwich on a stick.")],
    },
    toes: {
        event: "archery", name: tr("Mind your toes"), noise: "bonk",
        what: tr("The clock ran out, and so did the grip."),
        lines: [tr("Time! And {name} has dropped it. On the foot."), tr("The clock beat {name}. So did gravity."), tr("That is the closest arrow of the day. To {name}.")],
    },
    // ------------------------------------------------------------------ relay
    butterfingers: {
        event: "relay", name: tr("Butterfingers"), noise: "slideDown",
        what: tr("Two hands, one baton, and a disagreement about when."),
        lines: [tr("It's down! The baton is on the floor!"), tr("Dropped it! And it is rolling. Of course it is rolling."), tr("One job. It weighs fifty grams. One job.")],
    },
    ranOff: {
        event: "relay", name: tr("Left without it"), noise: "boing",
        what: tr("A magnificent start. The baton was somewhere else at the time."),
        lines: [tr("They have run out of box, and out of ideas!"), tr("Beautiful running. Nothing in the hand, but beautiful running."), tr("Off like a shot! Somebody tell them it is a relay.")],
    },
    pileUp: {
        event: "relay", name: tr("Rear-ended"), noise: "splat",
        what: tr("Nobody said go. Somebody arrived anyway."),
        lines: [tr("Straight into the back of them! At twenty-five miles an hour!"), tr("They were waiting for the baton. The baton brought a friend."), tr("Ooh! We shall need the insurance details from both parties.")],
    },
    hotPotato: {
        event: "relay", name: tr("Hot potato"), noise: "wobble",
        what: tr("Caught it. Caught it again. Caught it a third time."),
        lines: [tr("Got it! No. Got it! No. Got it."), tr("That is juggling. The circus is next week."), tr("It has been in both hands and I think a foot.")],
    },
} as const satisfies Record<string, Blooper>;

export type BlooperId = keyof typeof BLOOPERS;

export const BLOOPER_IDS = Object.keys(BLOOPERS) as BlooperId[];

export const isBlooper = (id: string): id is BlooperId => Object.prototype.hasOwnProperty.call(BLOOPERS, id);
