# Is it ready? The bars from the brief, with the evidence beside each

Written for version 1.0.0. **Ran it** names the check that ran, and where it says *last build* it ran on the one that was
merged. The others passed on an earlier one and want running again before anything is sold: [HANDOFF.md](HANDOFF.md#left-undone). **Read it** means read in the code. **Needs a person** means nobody has tried it yet: a program
playing the game cannot say whether it is fun, funny or well translated, and this computer has no graphics card, no pad,
no speakers and no Steam.

## Every event

| The bar | Evidence |
|---|---|
| Understandable from one sentence and one try | **Ran it:** each has one sentence of at most 90 letters and its buttons beside it (`tests/everyEvent.test.ts`), shown on the card before it starts. Whether a stranger understands it from that: **needs a person** ([playtest](playtest.md)) |
| The deciding moment is always explained with a number | **Ran it, last build:** `numbercheck` plays all fourteen with hands that miss by 45 ms, and every one says how much. Archery and the hurdles did not until this check was written |
| A quick path that is easy, and a mastery path with a real gamble in it | **Read it**, one by one, in the table below. Whether the gamble is tempting: **needs a person** |
| Three or more funny failures | **Ran it:** `bloopercheck` makes all 53 of them happen; `everyEvent.test.ts` counts at least three for each event. Whether they are funny: **needs a person** |
| A replay worth watching | **Ran it, and looked:** every event ends in one. Worth watching: **needs a person** |
| A warm-up, three coach's notes, a poster and a pictogram | **Ran it:** `everyEvent.test.ts`, `notes.test.ts`, and the warm-up button on every card in `langcheck`'s pictures |
| One to four players, keyboard and pad, all four difficulties, rain if outdoors | **Ran it, last build:** `partycheck`, every event with one and with four, on Normal. The other difficulties and the rain were run on earlier ones, and the soak that mixes everything has **not been run** for its three hours. `handscheck` plays every event by keyboard, by pad, with taps, and the wrong way round |
| Under 2 minutes for one player, and under 5 for four | **Ran it, last build:** 98 seconds at most for one, 227 for four. That is an automated player who skips what can be skipped: people who watch the replays will take longer |

| Event | In a sentence | The easy way | The gamble | The number | Goes wrong | One player | Four |
|---|---|---|---|---|---|---|---|
| 100 m | Your feet keep the beat. Tap each one as it lands. | tap on the beat | load the coil in the blocks: too long and you roll out | reaction and dip, in seconds | faceplant, forward roll, belly slide, the splits | 29 s | 29 s |
| 110 m hurdles | Three strides, then jump. Two metres out is the place. | tap, and jump in the band | hold through the jump to skim the bar | how many cm too close or too far out | through it, astride it, wearing it | 39 s | 37 s |
| Long jump | Take off from the board. Early gives away distance, late gives away the jump. | jump anywhere before the board | plant on the very edge, on the beat | cm over the board, and the angle | 5, the ostrich among them | 77 s | 154 s |
| Javelin | Speed throws it, but the angle keeps it up. Let go at 40 degrees. | run and let go | crossover steps before the line | ms off the block, and the angle | the windmill, what goes up, the lawnmower | 78 s | 162 s |
| Hammer | Give it a pull each time it swings through the bottom. Four pulls, then let go. | four pulls and let go | up to three more turns, each harder to time | degrees off the middle | caught in the net, attached, still turning | 84 s | 158 s |
| Pole vault | Plant the pole, wait until it is bent double, then go up with it. | name a height you know | name one you do not | cm over, or short | took it home, return to sender, met the mat | 98 s | 207 s |
| High jump | Step on the claps and jump on the last. Then arch, until your hips are over. | slow claps | ask for quicker ones | cm over, and which part of you touched | limbo, going down, wrong stop, the banana | 82 s | 182 s |
| Trampoline | Press as you sink, and keep holding to go round. Let go when your feet are in the green. | singles | a triple or a quadruple | degrees over or short | tumble dryer, mind the gap, next door, and one more | 83 s | 83 s |
| Clay shooting | Swing your ring in front of the clay, and press once as it flies in. | one at a time | wait for two to cross | cm behind or in front | 4, one of them a duck | 73 s | 72 s |
| Weightlifting | Press as each thing gets to the line, and keep the bar level while you stand up. | a weight you know | ten more kilos | ms late, cm off the grip | empty-handed, taken along, tea tray, seesaw | 97 s | 218 s |
| 50 m freestyle | One stroke each time the ring comes round. Rushing only makes splashes. | stroke and breathe | no breath in the last ten metres | seconds early or late at the wall | early bird, nodded off, found the wall, out of puff | 42 s | 40 s |
| 10 m platform | Tuck and you spin. Stretch out and you stop. Do it when the water says OPEN. | a safe dive on the sheet | a hard one, with a twist | degrees from vertical | smack, cannonball, off the sheet, off the end | 75 s | 170 s |
| Archery | Mind the wind, then let go between two heartbeats. | let go in the lull | hold on for a steadier aim while the heart quickens | cm from the middle, and why | hit the scenery, snatched it, over the wall, mind your toes | 63 s | 227 s |
| 4×100 m relay | Press when they reach the bright band: once to go, once to take the baton. | go when they are close | go early, at full speed | seconds out at the exchange | butterfingers, left without it, rear-ended, hot potato | 62 s | 62 s |

## Speed

None of this can be measured here: this computer draws in software. Only the files from the [benchmark](benchmark.md) count.

| Machine | Target | Evidence |
|---|---|---|
| Steam Deck, 1280 × 800 | 60 typical, never below 40 | **Needs a person** |
| Recent built-in graphics, 1080p, Low | 60 | **Needs a person** |
| GTX 1050 class, 1080p, Medium | 60 | **Needs a person** |
| RTX 3060 class, 1440p, Ultra | 120 | **Needs a person** |
| First playable screen from an SSD | under 5 s | **Needs a person.** Here, drawing in software, the first press is answered at once, and somebody new is running 5.6 seconds after it (`firstlaunch`) |
| No hitch over 50 ms | none | One known cause is gone: **ran it**, `shadercheck` finds nothing left to compile once an event has begun. The rest **needs a person** |

## It does not break

| The bar | Evidence |
|---|---|
| No known crash, dead end or lost progress | **Ran it, last build:** the sixteen quick checks, on a fresh copy and on GitHub, and every event to its end with no error. The three-hour soak: **not run**. An error inside an event goes back to the menu with the career intact (`errorcheck`) |
| A save survives a power cut during writing | **Ran it:** `desktopcheck` kills the packaged game while it writes, over and over, and opens it again; `damagecheck` feeds it saves cut short, scrambled and from the future |
| Works offline and without Steam | **Ran it:** `desktopcheck` runs the packaged game with no network and no Steam. With real Steam in *offline mode*: **needs a person** |

## The screen and the hands

| The bar | Evidence |
|---|---|
| Everything reachable by pad alone | **Ran it:** `padcheck` and `devicecheck`: the whole game on a pad with no keyboard, then on a keyboard with no pad. With a real pad in the hand: **needs a person** |
| No text under 12 px at 1280 × 800, and nothing printed over anything at 1280×720, 1280×800, 1920×1080, 2560×1080 and 3840×2160 | **Ran it** on earlier builds: `textcheck`, at all five sizes. **Not run again** since the last changes to the layout |
| The same in every language | **Ran it, and looked:** `langcheck`, every menu and every event in all ten, at 1280 × 800. What it found is fixed and those events were walked again. The other sizes were not walked in other languages |
| The buttons are the ones on the pad | **Ran it:** `glyphshots` with an Xbox, a PlayStation, a Switch and a Deck pad, pretended. Real ones: **needs a person** |

## Every claim is true

| Where | Evidence |
|---|---|
| The store page | **Read it** against the build, line by line: the table at the end of [words.md](store/words.md). `storecheck` measures the pictures. One paragraph waits for facts only you have (how much a person changed what the assistant made, and who has checked each translation) |
| The README, the [release notes](../../CHANGELOG.md) | **Read it** |
| The credits and the licences | **Ran it:** the licence list is made from what is in the bundle, on every build. The name of the studio is **yours to give** |
| The word *beta* | gone from the game and its pages; it is left where it is history |

## What is known to be wrong

Nothing here loses anything, stops anybody, or happens often. It is what I would tell a friend before they bought it.

- Ray's caption covers part of the crowd's SHOWTIME cards for about three seconds.
- The note that something has gone up on the honours board touches the corner of the results.
- In a small window (960 × 540) two-line messages from the booth touch the messages above them.
- A replay does not show the ghost you were racing.
- An athlete sent up by a perfect trampoline bounce is small on the screen.
- A very good player can clear more than the world record in the pole vault: 6.50 m, where the record is 6.31 m.
- Somebody with Steam in Traditional Chinese gets Simplified, and in Latin American Spanish gets European.

## What nobody knows yet

These are the honest doubts, the biggest first.

1. **Whether it is fun.** No person has played this build. Everything about pace, jokes and difficulty rests on programs that press
   buttons and on my reading.
2. **How fast it runs on a real computer.** The picture is heavy for a small graphics chip: ink outlines, shadows and a full stand.
   There is a Low setting and it was built for exactly this, but no real card has drawn it either.
3. **Whether the rivals are right for people.** They were set against programs whose presses miss by 90, 45 and 20 ms. If a real
   newcomer is worse than that, Normal is too hard; one table (`src/game/medalLine.ts`) puts it right.
4. **How it sounds.** It has been measured for loudness and never listened to by anybody.
5. **Ten languages nobody has checked.** They are machine drafts. The jokes are the likeliest to be wrong.
6. **Everything Steam does.** It was tried against a stand-in: achievements, boards, cloud, the overlay, the shared save between demo and
   game.

## Go or no-go

**Not yet.** Nothing I know of would stop somebody playing, and the free demo could go in front of people as soon as it has its Steam number
and somebody has watched a few strangers play it. The full game should not be sold until the first three doubts above have been answered by
people and by real computers, and the long checks have been run on the build that will be sold.
