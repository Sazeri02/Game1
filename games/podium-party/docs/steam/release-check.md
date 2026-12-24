# Is it ready? The bars from the brief, with the evidence beside each

Written for version 1.0.0. **Ran it** names the check that ran on the build; every one of them is in `npm run check`
unless it says otherwise. **Read it** means read in the code. **Needs a person** means nobody has tried it yet: a program
playing the game cannot say whether it is fun, funny or well translated, and this computer has no graphics card, no pad,
no speakers and no Steam.

## Every event

| The bar | Evidence |
|---|---|
| Understandable from one sentence and one try | **Ran it:** each has one sentence of at most 90 letters and its buttons beside it (`tests/everyEvent.test.ts`), shown on the card before it starts. Whether a stranger understands it from that: **needs a person** ([playtest](playtest.md)) |
| The deciding moment is always explained with a number | **Ran it:** @@DECIDER@@ The table below says which number |
| A quick path that is easy, and a mastery path with a real gamble in it | **Read it**, one by one, in the table below. **Ran it** for what they are worth: @@GAMBLE@@ |
| Three or more funny failures | **Ran it:** `bloopercheck` makes all 53 of them happen; `everyEvent.test.ts` counts at least three for each event. Whether they are funny: **needs a person** |
| A replay worth watching | **Ran it, and looked:** every event ends in one. Worth watching: **needs a person** |
| A warm-up, three coach's notes, a poster and a pictogram | **Ran it:** `everyEvent.test.ts`, `notes.test.ts`, and the warm-up button on every card in `langcheck`'s pictures |
| One to four players, keyboard and pad, all four difficulties, rain if outdoors | **Ran it:** @@SOAK1@@ `handscheck` plays every event by keyboard, by pad, with taps, and the wrong way round |
| Under 2 minutes for one player, and under 5 for four | **Ran it:** @@LENGTH@@ |

| Event | In a sentence | The easy way | The gamble | The number | Goes wrong | One player | Four |
|---|---|---|---|---|---|---|---|
@@EVENTS@@

## Speed

None of this can be measured here: this computer draws in software. Only the files from the [benchmark](benchmark.md) count.

| Machine | Target | Evidence |
|---|---|---|
| Steam Deck, 1280 × 800 | 60 typical, never below 40 | **Needs a person** |
| Recent built-in graphics, 1080p, Low | 60 | **Needs a person** |
| GTX 1050 class, 1080p, Medium | 60 | **Needs a person** |
| RTX 3060 class, 1440p, Ultra | 120 | **Needs a person** |
| First playable screen from an SSD | under 5 s | **Needs a person.** Here, drawing in software, the first press is answered @@LAUNCH@@ |
| No hitch over 50 ms | none | One known cause is gone: **ran it**, `shadercheck` finds nothing left to compile once an event has begun. The rest **needs a person** |

## It does not break

| The bar | Evidence |
|---|---|
| No known crash, dead end or lost progress | **Ran it:** @@CHECK@@ @@SOAK2@@ An error inside an event goes back to the menu with the career intact (`errorcheck`) |
| A save survives a power cut during writing | **Ran it:** `desktopcheck` kills the packaged game while it writes, over and over, and opens it again; `damagecheck` feeds it saves cut short, scrambled and from the future |
| Works offline and without Steam | **Ran it:** `desktopcheck` runs the packaged game with no network and no Steam. With real Steam in *offline mode*: **needs a person** |

## The screen and the hands

| The bar | Evidence |
|---|---|
| Everything reachable by pad alone | **Ran it:** `padcheck` and `devicecheck`: the whole game on a pad with no keyboard, then on a keyboard with no pad. With a real pad in the hand: **needs a person** |
| No text under 12 px at 1280 × 800, and nothing printed over anything at 1280×720, 1280×800, 1920×1080, 2560×1080 and 3840×2160 | **Ran it:** @@TEXT@@ |
| The same in every language | **Ran it, and looked:** @@LANG@@ |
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

@@KNOWN@@

## What nobody knows yet

These are the honest doubts, the biggest first.

1. **Whether it is fun.** No person has played this build. Everything about pace, jokes and difficulty rests on programs that press
   buttons and on my reading.
2. **How fast it runs on a real computer.** The picture is heavy for a small graphics chip: ink outlines, shadows and a full stand.
   There is a Low setting and it was built for exactly this, but no real card has drawn it.
3. **Whether the rivals are right for people.** They were set against programs whose presses miss by 90, 45 and 20 ms. If a real
   newcomer is worse than that, Normal is too hard; one table (`src/game/medalLine.ts`) puts it right.
4. **How it sounds.** It has been measured for loudness and never listened to by anybody.
5. **Ten languages nobody has checked.** They are machine drafts. The jokes are the likeliest to be wrong.
6. **Everything Steam does.** It was tried against a stand-in: achievements, boards, cloud, the overlay, the shared save between demo and
   game.
