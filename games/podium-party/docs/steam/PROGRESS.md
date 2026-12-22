# Podium Party: progress to release

The working record for the road from beta 0.5 to a Steam release. The brief itself is kept outside
the repository. Each result says how it is known: **ran it** (and what ran), **read it in the code**,
or **needs a person**.

## Milestones

- [x] **M0 Safety net.** Fixed Vite, `npm test`, `npm run check`, the probe harnesses, CI, a build switch for test hooks.
- [x] **M1 Repair.** D1–D14 closed; saves, event errors, pause menu, forecast.
- [x] **M2 Controller, settings and accessibility.** The whole game on a pad or a keyboard alone, buttons shown as they are printed on the pad, and the settings a Steam game is expected to have.
- [x] **M3 Desktop build and Steam.** A Windows build made by one command, saves as files, thirty honours, leaderboards and rich presence through one small layer, credits and licences. The Steam half waits for a real client.
- [ ] **M4 Performance and load.**
- [ ] **M5 Store page kit.**
- [ ] **M6 First ten minutes, and four players.**
- [ ] **M7 The demo.**
- [ ] **M8 Season, progression and the daily.**
- [ ] **M9 Four more events.**
- [ ] **M10 Languages.**
- [ ] **M11 Release candidate.**
- [ ] **M12 Launch and the first 90 days.**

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

## Decisions

| When | Decision | Why |
|---|---|---|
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
| Main script | 2,385 kB (663 kB gzipped) | see `npm run build` |
| Whole build | 4.6 MB | 4.6 MB |
| Scene callbacks after 36 events | 8 more for every throwing event | 3, and no growth |
| JavaScript memory over 36 events | 98 → 99 MB (measured differently) | 212 → 222 MB in the test build with precise counting; growth slows each lap |
| 100 m, on the beat against 12 Hz mashing | 9.90 s / 16.18 s | unchanged (`npm run simulate:stride`) |

Frame rates measured by the harnesses use a software renderer and say nothing about real machines.

## Needs a person

- [ ] Decide whether to make the repository private, and get advice on its licence. It is public and Apache-2.0 today.
- [ ] Check that the names "Podium Party" and "Summer Games" are free to use for a game.
- [ ] Open a Steamworks account. *Blocks: real app and depot numbers, the store page.*
- [ ] Submit the store page, and register for Next Fest.
- [ ] Playtests: at least five newcomers and two groups of four before the demo, and again before release.
- [ ] Listen on laptop speakers, desktop speakers and headphones.
- [ ] Run the benchmark on at least three PCs and a Steam Deck. *Waits for M4.*
- [ ] Upload builds and confirm the Steam features with [the one-page script](confirm-on-your-pc.md). Steps 1 to 8 need no app ID. *Ready now.*
- [ ] Decide what name the game is published under, for the credits and the program's properties.
- [ ] Hold real pads (Xbox, PlayStation, Switch, Deck): are the buttons right, and does the rumble feel right? *Ready now.*
- [ ] Choose the capsule art, or hire an illustrator. *Waits for M5.*
- [ ] Find a native speaker for each language. *Waits for M10.*
- [ ] Post, answer players, and contact streamers. Set the price and the release date.

## Open questions

- The scheduled GitHub Actions run only starts once the workflow is on the default branch.
