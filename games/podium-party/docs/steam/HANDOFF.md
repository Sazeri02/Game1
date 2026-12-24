# Handoff

Written on 24 December 2026, when work stopped. Version 1.0.0, all of it on `master`.

**In one line:** the game is finished enough to put in front of people, and not yet proven enough to sell. The next step is
a person with a pad, not more code.

- [PROGRESS.md](PROGRESS.md): every milestone, how each result is known, the decisions and why, and what needs a person.
- [release-check.md](release-check.md): is it ready? Each bar with its evidence, what is known to be wrong, and the honest doubts.

## Where things stand

| | |
|---|---|
| Done | M0 to M4, M6 to M10: repairs, pads and settings, the Windows build, performance work, four players, the demo, the Season, fourteen events, ten more languages |
| Nearly done | **M5**, the store page: everything but the trailer clips at full quality |
| Started | **M11**, the release candidate: the long checks have not been run on the last build. **M12**, launch: drafts only, by nature |

## Do these first

1. **Play it.** Build it, plug in a pad, play for an evening, and hand it to somebody who has never seen it. [The script](playtest.md).
2. **Run the benchmark** on a real PC and a Steam Deck ([how](benchmark.md)). No real graphics card has ever drawn this game.
3. **Open a Steamworks account** and work through [store/checklist.md](store/checklist.md). The store page wants to be up early: it is
   where people wait.

Build the Windows game (it ends up in `desktop/out/win32-x64`):

```bash
cd games/podium-party && npm ci && npm ci --prefix desktop && npm run desktop
```

Play it in a browser instead:

```bash
cd games/podium-party && npm ci && npm run dev
```

## Left undone

In the order I would take them. Each is a command that exists and works; none has been run on this last build unless it says so.

| What | How | Takes |
|---|---|---|
| The checks in a browser, all of them | `npm run check -- --skip langcheck` | several hours without a graphics card |
| A whole Season, and the demo from start to finish: the rivals changed after both were last run | `npm run check -- --only build:test,build:demo,build:demo:test,seasoncheck,democheck` | about 90 minutes |
| A three-hour soak: no crash, and no more than 10% more memory | `node tools/soak.mjs --hours 3` | those are hours on the game's clock |
| Four events on Normal after the last change to the rivals: trampoline, pole vault, weightlifting, archery | the two commands at the top of `tools/medalline.mjs` | half an hour |
| The trailer clips, then the rough cut | `node tools/capture.mjs --clips`, then `node tools/roughcut.mjs` | about two hours without a graphics card |
| Eleven old pictures in `docs/screenshots`: `highlight-party` (the only one a page shows), four `warmup-`, two `rival-cutaway-`, three `replay-` (hurdles, swim, telestrator) and the band's spectrogram | `tools/gamescheck.mjs`, `warmup.mjs`, `cutaway.mjs`, `shoot.mjs`. `cutaway.mjs` starts before the event has loaded and needs a wait | half an hour |
| The warm-up's title, moved above the booth's caption on the last day: measured at 1920 × 1080 only | play a warm-up in a small window | minutes |
| Loudness | `npm run check -- --only audio-check`, and `tools/loudness.mjs`, after somebody has listened | minutes |

The tools that need a page to play in want a test build being served first:

```bash
npm run build:test && node tools/serve.mjs dist-test --port 4301
```

and `GAME_URL=http://127.0.0.1:4301` in front of the command. `npm run check` does that by itself.

## Only you can do these

The whole list is in [PROGRESS.md](PROGRESS.md#needs-a-person). These block something:

| What | Where it goes | What it blocks |
|---|---|---|
| Steam's numbers for the game and the demo | `appId`, `demoAppId` in `desktop/steam.config.json` | achievements, boards, cloud, the demo's wishlist button |
| Valve's `steam_api64.dll` | `desktop/steamworks/` (git ignores it) | the same |
| The name you publish under | `STUDIO` in `src/ui/credits.ts` | the credits and the store page |
| An address for feedback, or none | `demo.config.json` | the demo's form (it can be copied without one) |
| Which capsule | [store/README.md](store/README.md#which-capsule) | the store page |
| Is the repository to stay public, and under Apache 2.0? | GitHub's settings, and advice from somebody who knows | anybody may build and give away the game as things are |
| Are the names free to use? | a trade mark search | everything with the name on it |
| A native speaker for each language | [languages/](languages) | nothing, but the drafts are a machine's, and the store page has to say so |

## Things worth knowing

- **Difficulty is one table**, `src/game/medalLine.ts`, written by `tools/medalline.mjs` from measured goes. If newcomers find Normal too
  hard, that is the only file to change.
- **The English in the source is the key** for every language. Change a sentence, run `node tools/strings.mjs`, and `npm run check` lists the ten
  translations that are missing.
- **Saves** are repaired field by field and never thrown away. Do not rename the ids in `src/game/notes.ts`, `bloopers.ts` or `unlocks.ts`:
  they are in people's saves.
- **Marks set with help are not sent to the boards.** There is no server of ours, so a determined cheat can still put a false one there;
  the game does not show it if it is impossible.
- **Continuous integration** runs the quick checks on every push. The browser checks run on a schedule, now that the workflow is on `master`,
  or by hand from the Actions tab.
