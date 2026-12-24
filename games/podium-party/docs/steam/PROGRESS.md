# Podium Party: progress to release

The working record for the road from beta 0.5 to a Steam release. The brief itself is kept outside
the repository. Each result says how it is known: **ran it** (and what ran), **read it in the code**,
or **needs a person**.

## Milestones

- [x] **M0 Safety net.** Fixed Vite, `npm test`, `npm run check`, the probe harnesses, CI, a build switch for test hooks.
- [x] **M1 Repair.** D1–D14 closed; saves, event errors, pause menu, forecast.
- [x] **M2 Controller, settings and accessibility.** The whole game on a pad or a keyboard alone, buttons shown as they are printed on the pad, and the settings a Steam game is expected to have.
- [x] **M3 Desktop build and Steam.** A Windows build made by one command, saves as files, thirty honours, leaderboards and rich presence through one small layer, credits and licences. The Steam half waits for a real client.
- [x] **M4 Performance and load.** A fifth fewer bytes to download, a quarter to three fifths fewer triangles, nothing compiled during play, four picture presets and a benchmark in Settings. Real frame rates wait for real machines.
- [ ] **M5 Store page kit.** Twelve screenshots, three sets of capsules, the words in eleven languages, a press kit, a trailer shot list and a checklist. **Left:** the clips at full quality, and the rough cut made from them.
- [x] **M6 First ten minutes, and four players.** Running within half a minute of the first press, thirty-seven ways to fall over, a relay, a Half-time Show, a Party night, films of the best bits, and one to four players everywhere. Whether it is funny waits for people.
- [x] **M7 The demo.** Three events, a round of the show and a daily route in a build of its own, which ends on the wishlist button and hands its save to the full game. It needs a Steam number, and an address for the form.
- [x] **M8 Season, progression and the daily.** Ten weeks, 48 things to earn, a daily circuit, ghosts and leaderboards. A Season is about two and a half hours for a player who never misses: the aim was three to four.
- [x] **M9 Four more events.** High jump, trampoline, weightlifting and clay shooting. Fourteen in all.
- [x] **M10 Languages.** Ten besides English, every screen and event walked in each. All of them machine drafts, waiting for native speakers.
- [ ] **M11 Release candidate.** Version 1.0.0, difficulty measured, README, credits and release notes done. **Left:** the long checks below, and everything that needs a person.
- [ ] **M12 Launch and the first 90 days.** The patch is rehearsed and the drafts are in [launch/](launch). The rest happens after release.

**Picking this up again? Start with [HANDOFF.md](HANDOFF.md).** What is ready and what is not, line by line: [release-check.md](release-check.md).

The store page has a date on it: if it is past 1 March 2027 and the page is not public, M5 comes next.

## M1: what was found and what closed it

| # | Defect | Closed by | Proof |
|---|---|---|---|
| D1 | A damaged save wiped progress | `saveRepair.ts`, `store.ts`: field-by-field repair, a previous good copy, anything unreadable set aside, newer versions refused | `damagecheck` (7 failed before, passes now), `tests/save.test.ts` |
| D2 | An error in an event stranded the player | `Game.runEvent` / `_recover`: back to a menu with a message, progress kept, "Play it again" | `errorcheck` (9 failed before, passes now) |
| D3 | Vulnerable Vite, open dev server | M0 | `npm audit` |
| D4 | Sliders and name out of a pad's reach | every control is in the focus order; on-screen keyboard | `padcheck` (5 failed before, passes now) |
| D5 | "Press space" shown to a pad | the title's prompt follows the last device | `padcheck` |
| D6 | No pause on unplugging or losing focus | pause that names the player; a setting for focus | `padcheck` |
| D7 | D-pad and stick | both navigate, the D-pad also runs | `padcheck` |
| D8 | Throw trails kept updating for the rest of the session | `Streamer` in `core/fx.ts` stops before it is disposed | `memorycheck`: 3 callbacks after 9, 36 and 63 events. With the leak put back: 19 after 9, 36 after 36 |
| D9 | How to Play got SHOWTIME and Records wrong | text fixed; head-to-heads are now in Records | `tests/facts.test.ts`, screenshot |
| D10 | The forecast was never shown | hour and weather on every ticket, and a line from the booth | screenshot |
| D11 | An invented mark called real | marks are now "Real-world", "House" or "A perfect score" | `tests/facts.test.ts` |
| D12 | The booth's wrong distances | text fixed | `tests/facts.test.ts` |
| D13 | A bare pause menu | Resume, Restart event, Settings, Controls, Quit event (Quit to desktop with the desktop build) | screenshot |
| D14 | Test hooks in the release | M0 | `release-scan` |

### The same bugs elsewhere (every event's code read for them)

Fixed as they were found:

1. **Two quick presses started two events.** Nothing ignored a press while the wipe was still crossing the screen; a double press on one ticket and a third on another started three. `errorcheck` covers it.
2. **"Takes the lead" for a worse throw.** Someone already leading who threw shorter than their own best was announced as going top, on the plate and by the booth. In field events and diving. `src/events/standing.ts` now decides, with tests.
3. **"New game record" twice.** The bar height in the pole vault and the record line on the field ignored a record already broken earlier in the same event.
4. **A lead that never was.** With several unseen rivals going top in one round, the cutaway could show one who had already been passed.
5. **Replay captions that were not always true:** "Close at the line" for a clear second place, "Every foot on the beat" and "Textbook" for any win, "Six metres of nothing underneath" at any height, "Four turns" after a fifth, and a 50 m pool in the swimming warm-up (the course is 25 m).
6. **Two bursts of dust in one frame could both land in the second place.** The effects pool handed out a system that was still waiting to emit.
7. **A hint about the crowd could pop up over the next screen**, because its timer outlived the event.

Looked for and not found: any other object that outlives its event (`memorycheck` now also quits every event at three different moments), and any other promise nobody waits for (`npm run typecheck` now refuses them).

## M2: how each "done when" is known

| Done when | How it is known |
|---|---|
| Quick Play, a Summer Games event, a rename and a volume change on a pad alone, then on a keyboard alone | **ran it:** `devicecheck`, 20 checks. The mouse alone: `mousecheck`, 16 |
| The right buttons for each device | **ran it:** `glyphshots` photographs keyboard, Xbox, PlayStation, Switch and Deck, and checks a French keyboard shows Z and Q where W and A would be. The pads are simulated: **needs a person** to hold real ones |
| No text under 12 px at 1280×800 | **ran it:** `textcheck` measured 34,000 pieces of text over 27 menus and every event, alone and with a party, at 1280×800; it also looks for one thing printed over another at 1280×720, 1920×1080, 2560×1080 and 3840×2160 |
| A before and after for every accessibility option | **ran it:** `accessshots` writes the pairs to `tools/out/access`; all were looked at |

Found while doing it, and fixed:

1. **The flash that blanked the scoreboard.** One CSS rule meant for the camera flash also caught the hype stripe and the javelin's air gauge, and made them vanish for a moment.
2. **White screens in a row.** Two perfect hits close together could flash the whole screen more than three times a second. There is now one limiter that everything bright goes through; `flashcheck` counts them.
3. **The frame cap of 60 gave 48** on a 144 Hz screen.
4. **A mouse alone could not pause.**
5. **The keyboard's own letters were never asked for**, so every keyboard was shown as American.
6. **The javelin's flight panel covered the angle gauge** at 1280×720.
7. **Long pages could not be scrolled with a pad** (How to play, the licences).

## M3: how each "done when" is known

| Done when | How it is known |
|---|---|
| The packaged build starts under test, plays an event with the stand-in for Steam, saves, closes and reopens with progress intact | **ran it:** `desktopcheck`, 41 checks on the packaged Linux build, as an unprivileged user with Chromium's sandbox on |
| The Windows build | **ran it:** made twice from the same sources with the same SHA-256. Its `.exe` starts under Wine, accepts its own seal, loads Valve's library, finds no Steam and goes on. This Wine cannot open an Electron window of any kind, so **needs a person** to see it on Windows |
| The whole of `npm run check` still passes | **ran it** (see the last full run, below) |
| A one-page script for a real PC | [confirm-on-your-pc.md](confirm-on-your-pc.md) |
| About thirty achievements, a third in the first hour, no grind | **ran it:** `firsthour` counts ten in the first eleven minutes when the bot plays well two times out of three. A newcomer will be slower: **needs a person** |
| Overlay, Deck keyboard, cloud, leaderboards, Remote Play with real Steam | **needs a person**, with the script |

Found while doing it, and fixed:

1. **A white window for a tenth of a second** before the first frame. Filmed at 60 frames a second, found, removed, and now checked. On Windows the cure is different (the window stays transparent until its first frame) and has not been seen working.
2. **The package left out one file of the Steam library.** Every shipped build would have played without Steam and only the log would have said so.
3. **With no Steam installed, the game closed without a word**: Valve's library offers to start the game through a Steam that is not there. It now looks first.
4. **Chromium asked Google for a spelling dictionary** at every start. It is off, and the shell now has no way to the network at all.
5. **`npm run build` left the engine's own third-party notices out.** Babylon carries TinyEXR and OpenEXR code whose licences have to travel with it; the notices are now collected from the files that ship.

## M4: how each "done when" is known

| Done when | How it is known |
|---|---|
| Improvements that can be measured here, with before and after | **ran it:** the tables below |
| The same recorded inputs give the same result at 30, 60, 120 and 144 frames a second | **ran it:** `timingcheck`, 55 checks: every event, the same presses, the same marks to the last digit. The rules run on a fixed clock of 120 ticks a second; the picture runs on whatever the screen does |
| Nothing hitches the first time it appears | **ran it:** `shadercheck` plays the title, all nine events and the ceremony, and a night race in the rain, and fails if one shader is compiled after the curtain lifts |
| A preset picked at first launch | **ran it** in a clean browser: it measured, chose Low for this software renderer, and kept it at the next start. Whether it chooses well on real cards: **needs a person** |
| The benchmark | **ran it:** started from Settings the way a player would, through all six scenes, to the file at the end; the career is untouched by it. [What to run it on](benchmark.md) |
| The frame-rate targets | *waiting for the benchmark files* (next table) |

| Machine | Target | State |
|---|---|---|
| Steam Deck, 1280×800 | 60 typical, never below 40 | *waiting for my benchmark files* |
| Recent integrated graphics, 1080p, Low | 60 | *waiting for my benchmark files* |
| GTX 1050 class, 1080p, Medium | 60 | *waiting for my benchmark files* |
| RTX 3060 class, 1440p, Ultra | 120 | *waiting for my benchmark files* |
| First playable screen from an SSD | under 5 s | *waiting for my benchmark files* |
| Hitches during play | none over 50 ms | shader hitches are gone (**ran it**); the rest is *waiting for my benchmark files* |

What there is to download and start:

| | Before | After |
|---|---|---|
| Files in the build | 203 | 50 |
| Whole build | 4,383,518 bytes (1,825,414 gzipped) | 3,430,175 (1,273,977) |
| JavaScript | 3,297,169 bytes in 136 files | 2,761,448 in 12 |
| The first script | 2,448,118 bytes | 853,718, and the engine beside it (1,525,744), which only changes when Babylon does |
| Loaded when first needed | nothing of note | the pool, the ceremony, the credits, calibration, the benchmark |

What one frame costs, at 1280×720 on High (draw calls / thousands of triangles):

| | Before | After |
|---|---|---|
| Title | 211 / 3,647 | 177 / 2,692 |
| 100 m, introduction | 366 / 3,956 | 296 / 1,852 |
| 100 m, racing | 381 / 5,408 | 298 / 3,075 |
| Hurdles, racing | 376 / 5,202 | 312 / 3,095 |
| Long jump, introduction and run-up | 382 / 4,639 and 273 / 3,587 | 320 / 2,200 and 197 / 1,724 |
| Javelin, introduction and run-up | 284 / 4,204 and 239 / 2,849 | 185 / 2,016 and 107 / 1,128 |
| Hammer, introduction and turning | 382 / 5,996 and 266 / 3,058 | 320 / 3,339 and 168 / 1,171 |
| Pole vault, introduction and run-up | 283 / 3,709 and 307 / 3,062 | 208 / 1,542 and 218 / 1,306 |
| Shader programs after a whole evening | 142, with 1 to 17 new ones during each event | 72 for the stadium events, none of them during play |

Found while doing it, and fixed:

1. **A hurdle, a pole or a hammer wire compiled a second copy of its shader**, because it was stretched along one side. Every such mesh now says which kind it is once.
2. **The list of what casts a shadow was filled again on every frame**, and each time the engine took it for a change in the lighting and looked at every material again.
3. **Every event was built after the curtain had gone up.** Building and starting are now two steps, and one picture is drawn behind the curtain between them.
4. **Ink outlines and motion blur in a split picture came from the first camera only.** Each view now has its own.
5. **The replay of a race you had won was labelled "Second, by this much"**, and a second place "The line". Found on a contact sheet for the store page.

## M5: how each "done when" is known

| Done when | How it is known |
|---|---|
| A folder with everything at the right sizes, **checked by script** | **ran it:** `storecheck`, 22 checks. It says itself that the clips are not there |
| **Checked by eye** | **looked at** every screenshot and every capsule. Taken again on 24 December from the finished build, except the first |
| The four best screenshots explain the game to somebody who has never heard of it | I think so: SHOWTIME, four players, face first, the Retake. **Needs a person** who has never heard of it |
| A numbered checklist | [store/checklist.md](store/checklist.md) |
| Clips at 1080p60, and a shot list | The list is in [store/trailer.md](store/trailer.md). Every shot on it was taken as a quick draft and looked at. **Not done:** the full-quality ones (about two hours on this computer) |

## M6: how each "done when" is known

| Done when | How it is known |
|---|---|
| Harnesses run every event with one to four players | **ran it:** `partycheck`, all ten events with 1, 2, 3 and 4 players and the Half-time Show with 2 to 4, no errors. The relay again on every difficulty and in the rain. `textcheck`: 36 event line-ups at five window sizes, and every button of 46 menu screens within reach |
| A scripted first launch reaches the first race within 30 seconds of input | **ran it:** `firstlaunch`: running 5.6 s after the first press, the gun after 13 s |
| Screenshots prove four players can be told apart in greyscale | **ran it and looked:** `greyshots` for races, the pool, the long jump, the results and the show at 1280×800 and 1920×1080: a circle 1, a triangle 2, a square 3 and a diamond 4 over each player, on their row and on their gauge |
| A one-page playtest script for five newcomers and one party of four | [playtest.md](playtest.md). Holding them: **needs a person** |

| What was added | How it is known |
|---|---|
| Bloopers: 37 ways of going wrong, each with its own noise, line and slow-motion replay, kept in a collection | **ran it:** `bloopercheck` makes every one of them happen |
| 4×100 m relay, together or against each other | **ran it** with 1 to 4 players; ceremony and replays looked at |
| Half-time Show: mascot dash, tug of war, sack race | **ran it** with 2 to 4 |
| Party night: seven events and a show, a running score, an award for everybody | **ran it** to its last board: 41 to 48 minutes as a party that reads and watches everything (simulated) |
| Save a replay, or the highlight reel, as a video | **ran it:** `filmcheck` opens each one in another browser and checks its length; `desktopcheck` finds the file on disk. On a real graphics card: **needs a person** |

## M7: how each "done when" is known

| Done when | How it is known |
|---|---|
| Builds from one command | **ran it:** `npm run demo`, 316 MB in `desktop/out/demo-win32-x64` |
| Passes its own harness run | **ran it:** `democheck`: one to four players through its events and its round of the show; a first evening from the title to the last page; the daily route; a party night of four |
| Contains no full-game events, checked in the bundle | **ran it:** `democheck --scan` looks for every line of text belonging to the other seven events and two rounds: all found in the full game, none in the demo |
| Carries a save into the full game under test | **ran it** in the browser and in the packaged programs, both answers: bringing it, and starting fresh |
| Ends on a high | **ran it:** highlight reel, medal table, then what the full game adds. The wishlist button opens the full game's page in the stand-in for Steam. In Steam: **needs a person** |
| Its own leaderboard | **ran it** against the stand-in: `demo_sprint`, `demo_longJump`, `demo_archery` |
| An optional, anonymous form | **ran it:** nothing leaves the game by itself; the box shows the whole message; with no address in `demo.config.json` it can only be copied |
| About 25 minutes on a first play | *estimated.* The automated player needs 9 minutes of play for the first race, a Games and a circuit, without reading, repeating or watching anything. A first Season week joins it in M8 |

Next Fest, June 2027, from Steam's own page: registration closes 25 April; page and demo in review by
10 May to be ready for the press preview on 3 June (24 May at the very latest); the festival is 14 to 21
June, and the game must not come out before it ends.

## M8: how each "done when" is known

| Done when | How it is known |
|---|---|
| The bot completes a whole Season, with its length by week | **ran it:** `seasoncheck`, 58 checks, from the slot to the ending with a reload in the middle and another during the Games. The table below |
| When each unlock is likely to arrive, for three kinds of player | **ran it:** `node tools/unlocks.mjs`, 300 careers of each. Something new in 11.6, 11.3 and 10.8 of the first thirteen sittings of 45 minutes (weak, average, strong), and never more than 1.2 sittings to wait. 35, 36 and 37 of the 48 things inside ten hours |
| 365 daily routes, no repeats within a month, no impossible targets | **ran it:** `tests/circuit.test.ts`, on every push |
| Old saves load | **ran it:** `tests/save.test.ts`, with a version 1 save and with a Summer Games left half-way in beta 0.5, which goes on with its own nine events; `damagecheck` with broken ones |

How long a Season is. *Playing* is the game's own clock with an automated player who never misses and never
repeats anything; *reading* is an estimate at 200 words a minute, with three seconds for each choice:

| Week | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10, the Games | In all |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Playing, minutes | 3.5 | 9.6 | 10.1 | 6.4 | 6.7 | 7.3 | 8.2 | 7.5 | 10.8 | 27.0 | 97.0 |
| Reading, minutes | 3.3 | 4.5 | 5.1 | 3.7 | 4.5 | 4.8 | 4.0 | 4.2 | 4.8 | 8.9 | 47.8 |
| Both | 6.8 | 14.1 | 15.2 | 10.1 | 11.1 | 12.1 | 12.2 | 11.7 | 15.6 | 35.9 | **144.8 (2.4 hours)** |

The aim was three to four hours the first time. Somebody who fails, warms up, retries and laughs at replays will
take longer than this; how much longer **needs a person**. Meetings have three to five events, not two or three:
with fourteen events, shorter meetings left some of them unmet in a whole Season.

| What was added | How it is known |
|---|---|
| The Season: ten weeks, a choice of three meetings each week, 12 twists, sponsors with strings attached, audience figures, 12 rivals who write, four hours of the day to be shown at (which is how hard it is), and four ways for it to end | **ran it**, and looked at every screen |
| 48 things to earn, all to wear, see or hear | **ran it:** `tests/unlocks.test.ts` proves each can be had and none is there from the start |
| Coach's notes for all fourteen events, and Babs's list for people who have run out of notes | **ran it** |
| Sunset Circuit: three events, conditions and one rule a day; today's, the week's and your own boards; friends, around you, everybody; a result to paste; one missed day forgiven | **ran it:** `circuitcheck`, against the stand-in for Steam |
| Scores that cannot be are not shown | **ran it.** They are thrown out by the game that reads them. There is no server of ours, so somebody determined can still put a false mark on Steam's board; it will not be shown in the game unless it is also possible |
| Ghosts in the sprint, the hurdles and the pool: your best, or the friend just ahead | **ran it:** `ghostcheck`. Between two real accounts: **needs a person** |

## M9: how each "done when" is known

Fourteen events. The four new ones against the checklist in the brief; `partycheck`, `handscheck`, `timingcheck`,
`bloopercheck` and `textcheck` were run on each.

| | High jump | Trampoline | Weightlifting | Clay shooting |
|---|---|---|---|---|
| In one sentence | Run on the claps, leap at the mark, hold the arch over the bar | Press as you land to go higher, turn, and come down on your feet | Rock the bar to your grip, pull, then push when the crowd shouts | Swing the ring in front of the clay, and one press |
| The number at the deciding moment | centimetres over or under, milliseconds early or late | milliseconds off the bed, degrees off upright | milliseconds, and how far off balance | how far behind or in front |
| The safe way and the gamble | clear a height, or pass and wait for the next | tuck and bank it, or one more turn | the weight you know, or ten more kilos | one shot, or both with one |
| Ways to go wrong | 4 | 4 | 4 | 4, and one of them is a duck |
| Replay, warm-up, three notes, poster, pictogram | all | all | all | all |
| 1 to 4 players, keys and pad, four difficulties, rain | all | all | all | all |
| Length, one player and four | 86 s, 178 s | under 2 and 5 minutes | 93 to 137 s, 216 s | 72 s, 77 s: everybody shoots at once |
| Pictures | [sheet](events/highJump.jpg) | [sheet](events/trampoline.jpg) | [sheet](events/weightlifting.jpg) | [sheet](events/clays.jpg) |

What automated players score when every press is off by up to so much, and what the best rivals do:

| | Perfect | 20 ms | 45 ms | 90 ms | Best rival: Normal | Legend |
|---|---|---|---|---|---|---|
| High jump, m | 2.42 | 2.40 | 2.36 | 2.24 | 2.34 | 2.42 |
| Trampoline | 80.8 | 76 | 60 | 28 | 62 | 75 (predicted) |
| Weightlifting, kg | 225 | 205 | 200 | 135 | 185 | 210 |
| Clay shooting | 79 | 71 | 63 | 50 | 65 | 72 |

(The middle one of about twenty goes. Easy is below Normal, and Hard half-way to Legend.) Whether any of the four is *fun* is not something I can tell: all four are in the [playtest](playtest.md).

## M10: how each "done when" is known

> **Every translation is a machine draft.** The coding assistant wrote all ten languages, in the game and on the store page. No native
> speaker has read a line of them. The AI answer for Steam in [words.md](store/words.md) says so.

| Done when | How it is known |
|---|---|
| Every screen in every language, with nothing cut off and nothing over anything else, **by script** | **ran it:** `langcheck`, 1280×800. Menus: 66 screens in each of the ten languages, 3,784 to 3,817 pieces of text each. Events: all fourteen and the Half-time Show, with one player and with four, from the card to the results, about 114,000 pieces of text each. What it found is fixed, and the events it was found in were walked again |
| The same, **by looking** | **ran it, and looked:** every menu in all ten languages, and a sample of about 25 pictures from the events in each. Looking found what the script had not: see below |
| A review sheet for each language | [languages/](languages): one page to read first, and a table of all 3,531 sentences in the order worth reading them. A corrected table goes straight back into the game (`node tools/reviewsheets.mjs --take`) |

| What was added | How it is known |
|---|---|
| Every sentence in the game goes through one door, the booth and the names of things included | **ran it:** `textscan` reads the source and fails on any text that does not; `strings --check` fails on a missing sentence, a lost blank or a missing plural. Both on every push |
| Names, numbers, plurals and word order | **ran it:** `tests/text.test.ts`: Russian and Polish plurals, decimal commas, a blank anywhere in the sentence, a player called Gold who stays Gold |
| A pretend language that is two fifths longer | **ran it:** `?lang=qps`, through every screen and event |
| Letters for Russian, Japanese, Korean and Chinese in the poster's style, fetched only when needed | **ran it:** English downloads none of them. Fira Sans Extra Condensed, Dela Gothic One, Black Han Sans and Noto Sans, all under the SIL Open Font License and in the licence list |
| The language of the computer, or Steam's | **ran it** against the stand-in, and in Settings without a restart. In real Steam: **needs a person** |
| The store page in ten languages | [store/languages/](store/languages). Machine drafts too |

What looking found that the script had not, all fixed: the medal *Gold* translated as the colour in eight languages; rivals' names in Turkish
capitals (İNGRİD); stamps pushed off the edge of the results in Japanese; a Turkish title touching the line above it; *m* and *kg* in Latin
letters in Russian and Chinese; a tie on points called a tie at the finishing line. The script now looks for the ones a script can see.

Honest notes. English is what is written in the source, and it is the key: `src/text/lang/en.json` is a list made from it, not a file to edit. What stays in
English everywhere: the logo, the signs round the stadium, the crowd's cards, and the names of the athletes. Steam lists Traditional Chinese and
Latin American Spanish separately: somebody with either gets Simplified and European Spanish.

## M11: where it stands

| Asked for | How it is known |
|---|---|
| A newcomer reaches a podium on Normal within three tries at most events | **ran it**, with automated players whose presses miss by up to 90 ms: 73% or better in eight events as first measured, and the other six were then made kinder. Two of those six were measured again: long jump 78%, javelin 94%. The other four (trampoline, pole vault, weightlifting, archery) are **predicted** at 74% to 87% and not measured again |
| Legend beats a strong player about half the time | **ran it**, with ±20 ms. After the second round: trampoline 10 of 20, pole vault 10 of 20, dive 14 of 20. The others are near half in the first round, or predicted to be |
| Those really are what a newcomer's and a strong player's hands do | **needs a person** |
| Audio: act on the listening notes, run the loudness tools again | There are no notes yet. **Not run again** |
| A full pass, and a three-hour soak | **Not done.** The soak is ready: `tools/soak.mjs --hours 3` |
| Steam Deck: pad layout, readable text, 800p preset, suspend in the middle of an event | **ran it:** `glyphshots`, `textcheck`, `sleepcheck` on a pretended Deck. A real one: **needs a person** |
| README, version, credits, release notes, no *beta*, no claim the build does not keep | done, and **read** against the build. The studio's name is missing from the credits because nobody has given one |

## M12: where it stands

| Asked for | How it is known |
|---|---|
| A hotfix branch and a rehearsed patch | **ran it:** from fix to finished build in 65 seconds, a 22 to 23 MB download; `patchcheck` opens an old save in the new version, 8 of 8. The steps: [launch/patching.md](launch/patching.md) |
| Answers, launch-day posts, a weekly list, one free update | Drafts in [launch/](launch), for you to edit |
| A monthly page of numbers | Given to you as a file. It is not in the repository, on purpose |

## Decisions
| When | Decision | Why |
|---|---|---|
| M11 | The rivals are set by automated players whose presses miss the way people's do, not by a perfect one | A perfect player wins everything on Legend, and says nothing about a first evening. The numbers are in one table, `src/game/medalLine.ts`, written by `tools/medalline.mjs` |
| M11 | On Normal the field thins out behind the two best | There is somebody to beat, and a medal within reach behind them |
| M11 | After two misses at a bar event, the third bar offered is much lower | The best on a save may have been set by somebody else on the same sofa |
| M10 | The English in the source is the key | Nobody has to invent and look up names for 3,531 sentences; a changed sentence shows up as missing in ten languages |
| M7 | What is not in the demo is taken out of the source before it is bundled | A flag that hides events would still ship them |
| M7 | The full game looks for the demo's save and asks | Nobody should have to know what a save file is. Both answers leave the demo's save alone |
| M7 | The demo reports no achievements to Steam, and hands them over later | Valve's own advice |
| M7 | A Games of three events does not count as winning the Games | It would make the real one a second time |
| M6 | Up to four seats, each with a shape, a number and a colour | Colour alone fails one man in twelve, and any photograph of the screen |
| M6 | The first race is the 100 m with a shorter start and gentler rivals | Winning something in the first minute is worth more than a tutorial |
| M6 | The Half-time Show is not in the blooper collection | Everything in it is a blooper |
| M6 | A Party night is not saved half-way | The people are the state |
| M6 | Films are made on the player's own computer, and kept there | Nothing is uploaded |
| M4 | The rules run at 120 ticks a second, whatever the screen does | The same on every machine, and one tick is only 8 ms |
| M4 | Luck that counts comes from the event's own seed; decoration may use any | Recorded inputs can only give the same result if the wind does |
| M4 | Four presets, picked at first launch by drawing the title a few times and timing it | A guess from the name of the graphics card is wrong too often. Settings says which was picked and lets it be changed |
| M4 | The benchmark is in the shipped game, and its file stays on the player's computer | Nothing is sent anywhere. It asks where to save |
| M4 | The four-player split view is one camera used four times | Four cameras would mean four sets of post-processing in memory |
| M3 | The Steam library is `steamworks-ffi-node` | The other has no leaderboards and has been still for two years: [steam-library.md](steam-library.md) |
| M3 | Marks set with an assist are not sent to the leaderboards, and say so | A slower clock is there so more people can play, not so they can top a table |
| M3 | Windows opens full screen by default; borderless is not offered as a third choice | Electron's full screen is already a borderless window |
| M3 | Only `save-v1.json` syncs | Spare copies and screen settings belong to one computer |
| M3 | The credits do not name a studio yet | There is no name to print. One line in `src/ui/credits.ts` |
| M0 | Harnesses run against a built test copy, not the dev server | Faster, and it is what ships minus one switch |
| M0 | The debug switch is a compile-time constant (`__PP_DEBUG__`) | The hooks are removed from the release, not hidden in it |
| M1 | A broken field in a save is repaired on its own; the rest is kept | One bad number should not cost a career |
| M1 | A save from a newer version is left alone and the game runs on a fresh one, with a message | Downgrading would lose what the older game cannot read |
| M1 | "Restart event" is not offered in the Summer Games | A free restart would make every result a formality. An event that breaks can be replayed |
| M1 | The pole vault's game record moved to 6.31 m | It is called the real-world mark, so it has to be the current one |

## Baselines

| What | At the audit | Now |
|---|---|---|
| Main script | 2,385 kB (663 kB gzipped) | 854 kB, and 1,526 kB of engine |
| Whole build | 4.6 MB | 3.4 MB |
| Scene callbacks after 36 events | 8 more for every throwing event | 3, and no growth |
| JavaScript memory over 36 events | 98 → 99 MB (measured differently) | 212 → 222 MB in the test build with precise counting; growth slows each lap |
| 100 m, on the beat against 12 Hz mashing | 9.90 s / 16.18 s | unchanged (`npm run simulate:stride`) |

Frame rates measured by the harnesses use a software renderer and say nothing about real machines.

## Needs a person

- [ ] Decide whether to make the repository private, and get advice on its licence. It is public and Apache-2.0 today.
- [ ] Check that the names "Podium Party" and "Summer Games" are free to use for a game.
- [ ] Open a Steamworks account. *Blocks: real app and depot numbers, the store page.*
- [ ] Submit the store page, and register for Next Fest.
- [ ] Make a demo app on Steamworks and put its number in `desktop/steam.config.json` (`demoAppId`): [the settings](steamworks.md#the-demo).
- [ ] Decide where the demo's form should go: an `https` address in `demo.config.json`, or leave it as it is (it can be copied, not sent).
- [ ] Playtests: at least five newcomers and two groups of four before the demo, and again before release: [the script](playtest.md). *Ready now.*
- [ ] Listen on laptop speakers, desktop speakers and headphones.
- [ ] Run the benchmark on at least three PCs and a Steam Deck, and send the files back: [which, and how](benchmark.md). *Ready now.*
- [ ] Upload builds and confirm the Steam features with [the one-page script](confirm-on-your-pc.md). Steps 1 to 8 need no app ID. *Ready now.*
- [ ] Decide what name the game is published under, for the credits and the program's properties.
- [ ] Hold real pads (Xbox, PlayStation, Switch, Deck): are the buttons right, and does the rumble feel right? *Ready now.*
- [ ] Choose the capsule art (three directions in [store/capsules](store/capsules); my pick is **b**), or hire an illustrator. *Ready now.*
- [ ] Find a native speaker for each language, and give them [their sheet](languages). *Ready now.*
- [ ] Post, answer players, and contact streamers. Set the price and the release date.

## Open questions

- The scheduled GitHub Actions run only starts once the workflow is on the default branch.
