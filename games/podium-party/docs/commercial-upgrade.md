# Podium Party: commercial-release upgrade (work log and handoff)

This file records the upgrade pass toward a commercial-quality release: what was built, how it
was checked, what is still open, and how the next person should carry on. It covers the commits
from `343cc33` to the end of branch `claude/modest-goodall-62x4ps`, merged into `master`, and
the continuation pass on branch `claude/laughing-rubin-zqjtnz` (§2.7), which finished the event,
hype, rivals, audio, 2P and balance items.

The goal was a game where every frame reads as a 1970s screen-printed sports broadcast
(`PALETTE` and the print pass in `src/engine/look.ts`), and where each event asks for a
distinct, learnable skill.

---

## 1. Status against the goal

| Area | Item | Status |
|---|---|---|
| Rendering | Two-cascade sun shade, 3×3 PCF before the cel cut, no stair-stepping on the track or runway | Done |
| Rendering | Warm skin shadow ramp `#7a3b4e`, face halftone capped (0.12), bold halftone on the world (0.66) | Done |
| Ink | Semantic ink weights through the G-buffer object id (`metadata.inkWeight` and flags): hairline cages, mullions and crowd; full weight on athletes and hero props | Done |
| Ink | `PALETTE.paper` trap or haze behind athletes on busy grounds | Done |
| Ink | FITA targets printed flat and excluded from AO and shadow crushing | Done |
| VFX | Inked cel puffs, hard-edged sand and turf chips, chalk bursts, water drops, ink rings on water, SHOWTIME focus lines; ceremony confetti and glints kept off faces | Done |
| Characters | Event kits: `aquatic` (suits, bare feet, caps and goggles for swimmers, no shoes, socks, bibs or glasses), `archery` (armguard, tab, quiver), `track` (spikes; glove and chalk for hammer, chalk for javelin) | Done |
| Characters | Ten hairstyles rebuilt from layered, tapered locks with a clean nape hairline | Done |
| Characters | Posed hands (relaxed, fist, open or wave, grip); faces for grit, gasp, squint, shock and grin | Done |
| Characters | Tapered limbs | Done, as part of the sculpt pass in `609b6de` |
| Characters | Replace `three` with native Babylon to cut the bundle | **Not started** (optional item; skipped in the continuation pass) |
| World | Title framed on thirds; menu clear of athletes; boards, markers and marshals only in their own event; SPACE Skip chip bottom-right | Done |
| World | Podium `1/2/3` numerals, 1970s stripe trim, waving cloth flags | Done |
| World | Mown grass stripes, chalk sector wash, raked sand pit with craters and footprints, javelin pocks, hammer divots | Done |
| World | Hammer ball, wire and handle stay connected on landing | Done |
| World | Chibi press pit; marshals in white blazers who raise a white or red flag on every mark | Done |
| World | Non-letter seats dim during card stunts | Done |
| Events | 100 m: hold-to-coil in the blocks (reaction vs. false start) and a dip gauge over the last 15 m | Done |
| Events | 110 m hurdles: 3-stride cadence pips and an on-hurdle skim arc | Done |
| Events | Long jump: 26 m runway, micro-stride board finder over the last 3 steps, hitch-kick in the air | Done |
| Events | Javelin: crossover steps in the final metres; wind vane; pitch control with lift and stall | Done |
| Events | Hammer: greedy-turn camera push and bass build; sector beam on the grass | Done |
| Events | 50 m free: flip turn, streamline breakout, breath-hold surge over the last 10 m | Done; rival pace rebalanced in §2.7 (balance probe, bot only) |
| Events | 10 m dive: Dive Sheet before each round (Safe / Balanced / Risky DD) | Done (§2.7) |
| Events | Archery: wind flags and ribbon, manual windage hold, diastolic heartbeat cue | Done (§2.7) |
| Hype | Player-triggered SHOWTIME, or a higher ceiling (+3 % speed, +0.25 DD, inner 10, fanfare), competing with spending 2 bands on Director's Retake | Done: both. SHOWTIME is banked and called by the player, with the higher ceiling (§2.7) |
| Rivals | Remove rubber-banding on Hard and Legend; field ghosts and picture-in-picture throws | Done (§2.7) |
| Audio | −14 LUFS normalisation, true master limiter, zero-latency rhythm cues | Done (§2.7): measured −14.3 LUFS mean, lookahead brickwall at −1.5 dBFS, cues on the audio clock |
| 2P | Babs and Ray banter, replays and highlight reels in Party mode | Done (§2.7), plus a two-player Summer Games |
| Balance | Swim turn and surge, hammer greed, javelin aero, rival wind handling | Done (§2.7), checked with `tools/balance.mjs` (bot only) |

---

## 2. What was built, area by area

### 2.1 Rendering (`src/engine/`)

* **`sunShade.ts`** now has a far cascade covering the venue and a near cascade that is snapped
  and fitted to the current action. `toon.ts` takes a 3×3 tent PCF sample and only then cuts the
  cel edge, anti-aliased by its screen footprint. The stair-stepped roof shadow on the track and
  runway is gone.
* **`toon.ts` (`ToonPlugin`)** adds a skin mask (painted per pixel by the kit painter, set per
  material for heads and hands) with a warm `#7a3b4e` shadow ramp. Face halftone is capped at
  0.12; the world keeps a bold 0.66.
* **`look.ts` (print pass).** Each mesh's ink weight and flags travel through the G-buffer object
  id. They come from `metadata.inkWeight` plus the flags `body`, `clutter`, `noAO` and `noInk`.
  Mullions and cage poles get hairline ink, athletes and hero props full weight. A paper trap sits
  behind athletes on busy backgrounds. Archery faces are printed flat and kept out of AO.
* **Mesh metadata conventions:** `{ noInk: true }` keeps a mesh out of the ink pass (FX rings, the
  hammer beam). `{ inkWeight: 0.25..1 }` sets the line weight.

### 2.2 VFX (`src/core/fx.ts`, `src/game/ceremony.ts`)

* Particle textures are redrawn as flat fills with ink keylines: cel puffs, irregular chips,
  teardrop and bead water, fat twinkles. Particles grow in and shrink out; only flash bulbs fade.
* Kinds: `dust, chalk, sand, splash, confetti, sparkle, smoke, grass, turf, spray, firework, flash`.
  `burst(kind, pos, count, spread, power, aim?)` takes an optional aim cone.
* `fx.rings(pos, radius, count, life)` prints expanding ink rings on the water. It is used for
  swim starts, touches and turns, and for dive entries.
* HUD speed lines are printed ink and paper streaks. SHOWTIME adds radial focus lines with the
  centre kept clear (`Hud.speedlines`, `Hud.showtimeLines`).
* Ceremony: medal glints spread sideways and fall, and confetti fires from cannons behind the
  podium so nothing crosses a medallist's face.

### 2.3 Characters (`src/characters/`, `src/anim/`)

* `Athlete.setKit("aquatic" | "archery" | "track", opts)` is applied per event in
  `Game.runEvent`.
* Hands: sculpted poses chosen per clip. Feet: bare chibi feet with toes for the pool events.
* Hair: all ten styles rebuilt from layered, tapered locks over caps that follow the scalp.
* Faces: `grit`, `gasp`, `squint`, `shock` and `grin`, used in the sprint, hurdles, hammer,
  javelin, swim and archery. Fixed along the way: mouths that sat inside the face, and headbands
  that covered the eyes.
* `jumpAir` (long jump) reads `p.aux` as the hitch-kick leg phase when it is above zero.

### 2.4 World (`src/world/`)

* `marks.ts` (`GroundMarks`): long jump craters with footprints, hammer divots, javelin pocks.
  They are cleared after each event.
* `stadium.ts`: raked sand pit texture, chalk wash in the throwing sectors, higher-contrast mown
  stripes; owns `marks` and `marshals`.
* `officials.ts` (new): `buildPress()` builds kneeling and standing chibi photographers.
  `Marshals` places a marshal at the long jump board, the javelin arc and the hammer cage; each
  has two cloth flags (`ClothWave`, which needs a texture so the mesh has UVs).
  `marshals.flag(eventId, fair)` is called from `FieldEvent._callMark`.
* Podium numerals and stripe trim; waving cloth flags on poles; card-stunt dimming of non-letter
  seats (`crowd.ts`).

### 2.5 Events (`src/events/`)

**100 m (`trackRace.ts`).**
* Coil: hold SPACE in *set* to load it. The sweet band is worth up to a stride of drive. Sitting at
  full longer than 0.9 s rolls you out. Letting go of a coil above 0.35 before the gun is a flinch.
  Any reaction under 0.100 s is recalled as anticipation.
* Dip gauge over the last 15 m: the right dip gains up to 0.045 s; an early dip brakes you.

**110 m hurdles (`trackRace.ts`).**
* Shorter strides (`strideScale 0.7`) so three fit between barriers at race pace.
* `1-2-3-UP` pips count foot strikes from each landing. A clean 3-stride builds a speed and hype
  streak; chopped or over-reached steps break it.
* The skim is an arc: hold through the jump, release over the bar (window `SKIM`). Holding past it
  drags the trail leg through the hurdle.

**Long jump (`longJump.ts`, `runup.ts`).**
* 26 m runway (`layout.ts: runwayStartX -22`).
* The board finder gauge projects your strike over the last three strides. Clean micro-steps
  resync the stride (`FieldRunup.onMicro`). Three clean steps give *PENULTIMATE DROP*, ×1.012 speed.
* Hitch-kick in the air: alternate ←/→ taps run the legs (`hitch` builds reach), then SPACE puts
  the legs out.

**Javelin (`javelin.ts`, `ui/aero.ts`).**
* Crossover: the first SPACE between 11 and 6.5 m from the line withdraws the javelin. Crossover
  steps are scored on the beat (`FieldRunup.onPlant`); 4 clean ones are worth +7 % run speed. No
  crossover costs 6 %, and withdrawing too early bleeds speed.
* Wind: a per-attempt gusting component along the throw (±2.4 m/s) shown on a vane
  (`AeroGauge`, docked on the right below the standings).
* Flight: ← and → pitch the nose (34°/s). Hands off, it trims back to −1.5°. Lift is
  `0.007·v²·sin 2α`; drag is `0.03·v²·sin²α`, ramped up through a stall band from 12° to 16°.
  The gauge shows the lift band (4–10°) and the stall at 13°. Rivals fly a steady angle set by
  skill.

**Hammer (`hammer.ts`, `core/audio.ts`).**
* Each greedy turn pushes the camera in through the cage mouth (lower, wider), kicks the FOV and
  shakes. `audio.build(level, rate)` starts a pulsing bass drone, and `audio.boom(level)` thumps
  on every pass through the bottom. The band hushes and hits on release.
* A printed chalk beam (`buildCone`) sweeps the turf with the hammer during the release loops:
  vermilion outside the sector, butter inside it, paper on the centre line. It narrows with each
  greedy turn.

**50 m freestyle (`swimming.ts`, `world/broadcast.ts`).**
* Raced short-course: a bulkhead across mid-pool makes it two 25 m lengths. A swimmer's `x` is the
  distance swum, unfolded; `worldX()` folds it back at the bulkhead, so the touch is at the start
  wall. `RacePace` takes `fold` so the record-pace line folds too.
* Flip turn: inside 3.2 m of the wall SPACE becomes the flip. A *FLIP* ring is lit around the
  ideal distance (1.25 m from hips to wall). If you never flip, you get a slow open turn at 0.35 m.
* Streamline: keep holding SPACE after the flip to glide underwater, twisting from back to front.
  Let go to break out; the *GLIDE* ring is lit where glide speed meets your stroke speed. A perfect
  breakout adds a kick.
* Breath-hold surge: from 10 m out there is no breathing. With air left every stroke surges
  (×1.1) while air drains ×1.3. A breath in the zone breaks the hold and costs speed. Breathing
  just before the 10 m mark is the skill.
* Rivals flip, glide and break out by skill.

### 2.7 Continuation pass (branch `claude/laughing-rubin-zqjtnz`)

**Audio (`core/master.ts`, `core/audio.ts`, `tools/loudness.mjs`).**
* Master bus: trim (`MIX_TRIM` +7 dB) → glue compressor → AudioWorklet **lookahead brickwall
  limiter** (5 ms lookahead, sliding-minimum gain, ceiling `CEILING_DB` −1.5 dBFS ≈ −1 dBTP) →
  volume. Without AudioWorklet a compressor plus an oversampled hard clipper at the same ceiling
  stand in.
* `tools/loudness.mjs` renders the real event mix offline and measures BS.1770 integrated loudness
  and true peak: the mix sits at **−14.3 LUFS** mean. Booth mumble, band bus and the gun were
  rebalanced; the default master volume is the reference level.
* Rhythm cues are scheduled on the audio clock (`game.beat(key, ahead, at => …)`, de-duplicated by
  key): footsteps, the hurdles' UP pip, hammer booms, the swim stroke tock and the archery lub-dub
  land on the beat with no frame latency.

**Hype (`game/hype.ts`, `ui/retake.ts`).**
* SHOWTIME no longer fires by itself. A full stripe is **banked** (the crowd chants, the stripe reads
  *SHIFT: SHOWTIME*) until the player calls it: `Shift`, the pad's Select or a stick click, or a tap on
  the stripe. It burns all five bands over `LENGTH` 8 s with the higher ceiling: wider windows,
  `SPEED` ×1.03 for humans in races and run-ups, `DD` +0.25 at a dive take-off, `INNER_TEN` ×1.8 in
  archery, and the full fanfare.
* The Director's Retake is `Hype.spend(RETAKE = 2)`. It is not offered during SHOWTIME, and its slate
  warns when taking it would spend a banked SHOWTIME, so the two compete for the same bands.

**10 m platform (`diving.ts`).** Before each round the diver fills in the **Dive Sheet**
(`SHEET_TIME` 9 s): Safe (103C, DD 1.9), Balanced (105C, 2.5) or Risky (107C, 3.1), optionally with a
half twist (+0.2, solo). The sheet sets the DD and the somersaults to turn; a chip counts them in the
air. A different dive caps every judge at `WRONG_DIVE_CAP` 2; an undeclared or missing twist is two
off every card. AI divers declare what they plan and are marked down when they settle for less.

**Archery (`archery.ts`, `world/props.ts`).**
* `WindFlags`: tapered pennants on the target stands and down both sides of the range, and a ribbon
  on the bow's upper limb. They stream downwind: yaw from the wind, droop when it is calm, flap
  amplitude from the speed (`ClothWave`). The wind wanders between arrows.
* Windage: before the draw, hold ←/→ to click the sight into the wind (2.5 m/s per second, 0.5 m/s
  clicks, `SIGHT_MAX` 4). The miss is `(wind − windage) × DRIFT`.
* Diastolic cue: the heart is a lub-dub on the audio clock (`BEAT` 0.85 s, dub at 0.3) that quickens
  the longer you hold. Each beat inks the edge of the scope and kicks the sight; in the lull
  (`LULL_FROM` 0.42 → `LULL_TO` 0.97 of the beat) the ink clears, the reticle turns teal, the arm
  settles and the crowd ducks (`audio.lull`). Loosing in the lull is clean (*IN THE LULL*, hype);
  on the beat it flinches. Rivals misread the crosswind by skill.

**Rivals (`events/base.ts`, `trackRace.ts`, `swimming.ts`, `fieldBase.ts`).**
* `pureRacing(game)` is true on Hard and Legend: `_packDrama` returns 1 in the sprint, hurdles and
  swim, so the rivals' traits decide the race.
* Field ghosts: the leader's best flight (a rival's or the other player's) is recorded as a path. On
  your attempt it flies again as a flag disc with a dotted arc drawn in as it goes (thin instances),
  with a *Ghost* chip naming whose it is.
* Picture-in-picture: while a live rival throws or jumps, finished frames are copied from the WebGL
  canvas into a small ring of 2D canvases (the print look survives, no second camera). At release
  the box freezes on that moment with the rival's flag and name, and the mark (or *Foul*) is stamped
  on it when it lands.

**2P party (`commentary.ts`, `championship.ts`, `ui/screens.ts`, races).**
* Banter: half of party intros use the party pairs (`PARTY_BANTER`); Babs reacts in party games too.
* Replays: races replay the head-to-head with the camera on whichever player finished first and
  P1/P2 in the title. A party race freezes the replay buffer once the winner is home, so a slow
  second player can no longer push the winner's finish out of the take.
* The **Summer Games** can be played two-player (*Players: 2P* on the Games card): both players and
  six rivals, one medal table with *Player N · Nation* rows (ties on medals go to placing points),
  hub tickets showing both players' medals, and the closing **highlight reel**. The save only
  counts a solo Games win.
* An idle swimmer paddles home at 0.6 m/s, so a party swim always ends.

**Balance (`hammer.ts`, `javelin.ts`, `swimming.ts`, `types.ts`).** Measured with
`tools/balance.mjs` (the bot as a stand-in for a good player; numbers in §3).
* Hammer: release speed ×`RELEASE_K` 0.955 and `GREED_BOOST` 0.55 → 0.28. A perfect throw with no
  greed now lands 83.8 m (it was 85.7–94.0 m), and each greedy turn is worth about 2.8 m: two give
  89.4 m (they gave 103.9–107 m). Normal rivals top out near 79–81 m and Legend near 87–88 m, so on
  Legend the greedy turn is how you win.
* The hammer test bot takes its greedy turn when the hammer sweeps through the bottom, not only when
  a frame lands within 0.1 rad of it: at ~17 rad/s a frame can step over the window, and the bot then
  fell through to the forced wide release (three fouls).
* Javelin: rivals fly the lift band in the moving air. They trim out a share of the gust's angle of
  attack (`0.3 + 0.6·skill + 0.15·nerve`), so a poor reader climbs towards the stall in a headwind.
  Simulated rival marks were `74 + 19·skill + 4·difficulty` and are now `71 + 19·skill +
  3·difficulty`. On Legend the old field threw 97–99 m every final, at or past the 98.48 m world
  record.
* Javelin wind for off-screen rivals: `simulate` draws the same per-attempt wind as a live throw
  (`windDraw`, ±2.4 m/s) and applies `−wind·(0.05 + 0.25·skill)` m. The term was fitted by flying
  the live rival steer and aero offline over a gust-phase sweep: a 2.4 m/s headwind gives +0.3 to
  +0.6 m and a tailwind −0.2 to −0.9 m, more for faster throwers. Live and simulated rivals now
  answer to the same wind.
* Swim: rival cruise speed was `1.95 + 0.3·skill + 0.1·difficulty` m/s and is now
  `1.82 + 0.3·skill + 0.05·difficulty`. Normal rivals swam 19.6 s, faster than the short-course
  world record, and the Legend field was within 0.2 s of each other. The seeded record is now the
  short-course mark, 19.90 (the race became two 25 m lengths), and the event tagline matches.

**HUD clock and flag marshals (`ui/ui.ts`, `game/game.ts`, `world/officials.ts`).**
* HUD cards (callouts, cutaways, captions, popups) used `setTimeout` and `performance.now()`. They
  now run on a HUD clock: `Hud.tick(realDt)` is called from `Game._simulate`, and `Hud._after(fn,
  ms)` replaces `setTimeout`. Cards age with the game's real time, so `advance()`-stepped harness
  shots match play exactly, and a hidden tab no longer expires cards unseen. Menu transitions and
  toasts (`Ui`) stay on wall-clock.
* The long jump marshal stood with their back to the board and the cameras (yaw −1.0), and the
  white flag was hidden behind them. The yaw is now 0.52, which faces the intro camera and the board,
  the same rule as the javelin (−0.55) and hammer (−0.6) marshals.
* The white flag's cloth is mirrored for the left hand, so its winding faced backwards and the toon
  light shaded it dark grey on every marshal. `GeoBuilder.orient` now faces both cloths forward, and
  the white flag reads paper-white.

### 2.6 Tools (`tools/`)

* `gallery.mjs`: 1080p harness covering Title, Menu, the 8 events, Replay and Ceremony, with HUD
  overlap detection. New shots: javelin `cross`, hammer `greed`/`greed2`/`greed3`, swim
  `turn`/`stream`/`surge`. It passes `?greed=N` (default 2) so the bot takes greedy hammer turns.
  Run it with `node tools/gallery.mjs --only a,b --out dir`.
* `partycheck.mjs`: now waits for its own 2P event to own the screen before pressing keys. It used
  to press Enter on the fading menu, which could start a solo game that replaced the party event
  and made the sprint "not finish" at random.
* `_look.mjs` / `_fxlook.mjs` / `_probe.mjs`: one-off world, FX and load-error probes.
* `features.mjs` (continuation): human-only screens the bot never reaches. `--only
  archery,dive,showtime,ghost` covers the sight dial, beat and lull, Dive Sheet, SHOWTIME ready and
  called, field ghost and PiP.
* `gamescheck.mjs` (continuation): drives a two-player Summer Games through the menus (`--events
  longJump,sprint`) to the highlight reel and the final table, and saves reel frames. It stops
  pressing keys once the reel starts, and prints where it got stuck if the Games never finish.
* `balance.mjs` (continuation): plays events solo with the bot at each difficulty and prints the bot's
  mark against the top three rivals. It presses keys only between attempts.
* `loudness.mjs` (continuation): offline BS.1770 loudness and true-peak measurement of the mix.
* `gallery.mjs` adds a javelin `pip` shot and archery draw/aim/hit timing; its overlap check skips
  cards on their way out (`.out`).
* `gallery.mjs` adds `marshal` shots for long jump, javelin and hammer. A target can carry a `setup`
  that runs in the page just before the shot: here it raises the white flag and frames the marshal
  from the event's intro-camera vantage (no live camera holds them with the flag up, because the
  Retake offer and the replay come first).

---

## 3. Verification

### 3.1 Continuation pass (`claude/laughing-rubin-zqjtnz`, final run)

| Check | Result |
|---|---|
| `npm run typecheck` | Pass |
| `npm run build` | Pass. Main chunk **2,172.19 kB → 2,196.43 kB** (gzip 572.68 → 581.56 kB), +24.2 kB. |
| `npm run simulate:stride` | Unchanged (bot 9.89 s … nobody taps 30.17 s) |
| `node tools/gallery.mjs` (1920×1080, HQ) | All 33 shots in one run: Title, Menu, sprint ×2, hurdles, long jump ×3 (with the marshal), Replay, javelin ×5 (PiP inset, marshal), hammer ×6 (three greedy turns, marshal), swim ×4, dive ×3, archery ×3, ceremony ×3. **No page errors, and the overlap check reports nothing.** With HUD cards on the game clock (§2.7) there are no stale cards to explain away: the javelin PiP frame shows the inset alone. |
| `node tools/partycheck.mjs` | **8/8 pass in 2P, zero errors** (sprint 91 s, hurdles 91, long jump 88, javelin 121, hammer 105, swim 53, dive 120, archery 108 s simulated). One run made alongside the gallery left javelin unfinished at 270 s; the javelin alone (112 s) and the full run alone both pass. |
| `node tools/gamescheck.mjs --events sprint,swim` | Two-player Games to the end: highlight reel (2 clips), final table, no page errors |
| `node tools/balance.mjs` | See the table below |

Balance probe: the bot against the top three rivals, 2 runs each.

| Event | Normal before → after | Legend before → after |
|---|---|---|
| Swim | bot 20.2–20.5 s (#4–6) vs 19.6–20.1 → bot 20.41 (#1) vs 20.76 / 20.98 | rivals 18.9–19.2 (the bot's 21.5–21.7, #8, was taken with the old tapping probe) → bot 20.44–20.48 (#5) vs 20.23–20.41 |
| Javelin | bot 89.4 (#4) vs 90–92.7 → bot 88.9–89.3 (#2) vs 89.2–90.2; with wind for simulated rivals: bot 90.3–94.1 (#1) vs 85.5–88.6 | bot 89.5–90.0 (#8) vs 97.4–99.4 → bot 89.3–90.1 (#8) vs 94.0–95.3; with wind: bot 89.2–89.5 (#8) vs 93.6–95.2 |
| Hammer, no greed | bot 85.7–94.0 (#1) vs 77–79 → 83.8 (#1) vs 78–81 | 94.0 (#1) vs 86.2–87.4 → 83.8 (#7) vs 85.6–88.3 |
| Hammer, 2 greedy turns | 103.9–107 → **89.4 (#1)** vs 78 | → **89.4 (#1)** vs 86–88 |

The bot is a stand-in for a good player, not a perfect one. At the javelin it takes only 1–2 of
the 4 crossover steps, which leaves about 5 m for a human with four clean steps and a solid block.

Gallery and probe harness fixes found during the run:
* `balance.mjs` presses keys only between attempts, and only once its own event owns the screen. A
  tap every 1.5 s had been breathing for the swimmer and withdrawing the javelin early (5 m/s
  run-ups, 56 m throws).
* `gallery.mjs` passes `?greed=3` and keys the greed shots on the greedy turn taken (`release1..3`),
  not on seconds. It renders while a rival shot is pending, because the PiP is cut from rendered
  frames.
* The bronze podium step is now 0.55 m (it was 0.45 m), so its *3* plate reads from the wide
  ceremony shot. The numeral was 0.13 m tall and is now 0.23 m.
* The new marshal shots found the long jump marshal facing away from the board, with the white flag
  hidden, and every white flag shaded dark grey. Both are fixed (§2.7).

### 3.2 Previous pass (last run before the merge of `claude/modest-goodall-62x4ps`)

| Check | Result |
|---|---|
| `npm run typecheck` | Pass |
| `npm run build` | Pass. Main chunk **2,104.59 kB → 2,172.19 kB** (gzip 549.88 → 572.68 kB), +67.6 kB. |
| `npm run simulate:stride` | Unchanged from the baseline (bot 9.89 s … nobody taps 30.17 s) |
| `node tools/gallery.mjs` | Shot per event while building; no page errors. Checked frames: javelin run, cross and flight; long jump air and land; hammer greed series and landing; swim race, turn, stream and surge. **A full all-shots 1080p pass (Title, Menu, 8 events, Replay, Ceremony) was not re-run at the end.** |
| `node tools/partycheck.mjs` | **8/8 pass in 2P, zero errors** (sprint, hurdles, long jump, javelin, hammer, swim, dive, archery). Before the harness fix, the sprint failed now and then because of the menu race described in §2.6. |

---

## 4. Constants worth knowing

| File | Constant | Meaning |
|---|---|---|
| `trackRace.ts` | `COIL {rate 1.5, sweet 0.72, hold 0.9, shake 0.45}`, `MIN_REACTION 0.1`, `DIP_LEN`, `DIP_PEAK`, `SKIM` | Start coil, recall threshold, dip and skim windows |
| `stride.ts` | `StrideRunner(maxSpeed, bot, strideScale)` | Hurdles use `strideScale 0.7` |
| `javelin.ts` | `LIFT 0.007`, `DRAG 0.03`, `STALL [12,16]`, `TRIM -1.5`, `CROSS {from 11, to 6.5}` | Flight model and crossover zone |
| `ui/aero.ts` | `AERO {liftFrom 4, liftTo 10, stall 13}` | Gauge bands |
| `hammer.ts` | `CONE_LEN 30`, `CONE_HALF 0.07`, `GREED_BOOST 0.28`, `GREED_MAX 3`, `RELEASE_K 0.955` | Beam, greed and release speed |
| `swimming.ts` | `TURN_X`, `FLIP_AT 1.25`, `FLIP_T 0.42`, `FLIP_RING 3.2`, `HOLD_ZONE 10`, `SURGE 1.1`, `SURGE_DRAIN 1.3`; rival `vTarget 1.82 + 0.3·skill + 0.05·difficulty` | Turn, glide, surge and rival pace |
| `javelin.ts` | `simulate`: `71 + 19·skill + 3·difficulty − wind·(0.05 + 0.25·skill) ± 3.5`; `windDraw` ±2.4 m/s | Simulated rival marks, in the same wind as live throws |
| `officials.ts` | Marshal yaw: long jump 0.52, javelin −0.55, hammer −0.6 | Each faces its event's intro camera |
| `archery.ts` | `BEAT 0.85`, `DUB 0.3`, `LULL_FROM 0.42`, `LULL_TO 0.97`, `DRIFT 0.035`, `SIGHT_MAX 4` | Heartbeat, lull window, wind drift per m/s, sight dial range |
| `diving.ts` | `DD_HEAD`, `DD_TWIST 0.2`, `SHEET_TIME 9`, `WRONG_DIVE_CAP 2` | Dive Sheet |
| `hype.ts` | `MAX 5`, `LENGTH 8`, `SPEED 1.03`, `DD 0.25`, `INNER_TEN 1.8`, `RETAKE 2` | SHOWTIME ceiling and the Retake's price |
| `core/master.ts` | `MIX_TRIM 2.24` (+7 dB), `CEILING_DB -1.5`, lookahead 5 ms, release 80 ms | Master loudness and limiter |
| `fieldBase.ts` | `ghostSize`, `ghostOffset`, `pipLabel` (per event) | Ghost disc and PiP caption |

---

## 5. Known issues and follow-ups

1. **Balance is bot-measured only.** The numbers in §3.1 come from `tools/balance.mjs`. Nobody
   has played the javelin aero, the archery lull and windage, the Dive Sheet risk or the hammer
   greed curve by hand. Check that a skilled human lands near the top on Legend without greed or
   a Risky sheet feeling mandatory.
2. **Bundle size.** The main chunk grew by 24.2 kB this pass (2,196 kB). The optional `three` →
   Babylon port was not attempted.
3. **Audio is measured, not heard.** The offline render measures about −14.3 LUFS with the
   limiter in place. Nobody has listened to the limiter, the diastolic lull or the SHOWTIME
   fanfare on real speakers.
4. **Party mode** has no warm-ups and no Director's Retake. If one player stops, race booth lines
   can quote very large gaps.
5. **Saved records.** The swim record changed to 19.9 s; existing saves keep their old value.

---

## 6. Goal statement for the next agent

> **GOAL: Release candidate for "Podium Party — Summer Games".**
>
> Work in `games/podium-party` on a fresh branch from `master`. Read
> `docs/commercial-upgrade.md` first; every event upgrade, Hype, rivals, audio and 2P items are
> done. Keep every frame in the 1970s screen-print broadcast look (`PALETTE`,
> `src/engine/look.ts`, §2.1).
>
> 1. **Playtest and tune** the §5 balance items by hand on Normal and Legend; record the numbers
>    in §3 and keep `tools/balance.mjs` passing.
> 2. **Party extras:** warm-ups and Retake in 2P, and cap the race gap the booth quotes.
> 3. **Listen** to the mix on real speakers (limiter, lull, fanfare) and adjust by ear.
> 4. **Optional:** replace `three` with native Babylon to shrink the 2.2 MB main chunk.
>
> **Verification (all required):**
> * `npm run typecheck`, `npm run build` (log the main chunk before and after),
>   `npm run simulate:stride`.
> * `node tools/gallery.mjs` at 1920×1080: Title, Menu, 8 events, Replay, Ceremony. No HUD or menu
>   overlaps, bare aquatic feet, smooth shadows, crisp silhouettes, clear podium faces and
>   `1/2/3`, readable targets and stunts.
> * `node tools/partycheck.mjs` passes all 8 events in 2P with zero errors.
> * Update `docs/commercial-upgrade.md` and the README event table with what changed.
