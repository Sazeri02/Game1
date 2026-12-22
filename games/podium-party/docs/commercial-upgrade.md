# Podium Party: commercial-release upgrade (work log and handoff)

This file records the upgrade pass toward a commercial-quality release: what was built, how it
was checked, what is still open, and how the next person should carry on. It covers the commits
from `343cc33` to the end of branch `claude/modest-goodall-62x4ps`, merged into `master`, and
the continuation pass on branch `claude/laughing-rubin-zqjtnz` (§2.7), which finished the event,
hype, rivals, audio, 2P and balance items, and the release-candidate pass on branch
`claude/nifty-maxwell-wfi6m6` (§2.8): party warm-ups and Retake, the swim record migration, a fairer
test bot with Legend tuning, and the move off `three`. The readability pass on branch
`claude/upbeat-curie-ku7nfm` (§2.9, verified in §3.0) made every sport readable and fair enough that a
player can see what decided a mark and what to change: equal party controls, HUD lanes on laptop and
phone, framing of the decisive contact, contact-true motion, and practice reps on the deciding frame.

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
| Characters | Replace `three` with native Babylon to cut the bundle | Done (§2.8): authored on `characters/kit.ts` (Babylon math), identical meshes; main chunk 2,203.06 → 2,046.46 kB |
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
| Events | 10 m dive: Dive Sheet before each round (Safe / Balanced / Risky DD) | Done (§2.7); Balanced DD 2.8 and rivals pay for the Risky sheet, live as well as simulated (§2.8) |
| Events | Archery: wind flags and ribbon, manual windage hold, diastolic heartbeat cue | Done (§2.7) |
| Hype | Player-triggered SHOWTIME, or a higher ceiling (+3 % speed, +0.25 DD, inner 10, fanfare), competing with spending 2 bands on Director's Retake | Done: both. SHOWTIME is banked and called by the player, with the higher ceiling (§2.7) |
| Rivals | Remove rubber-banding on Hard and Legend; field ghosts and picture-in-picture throws | Done (§2.7) |
| Audio | −14 LUFS normalisation, true master limiter, zero-latency rhythm cues | Done (§2.7): measured −14.3 LUFS mean, lookahead brickwall at −1.5 dBFS, cues on the audio clock |
| 2P | Babs and Ray banter, replays and highlight reels in Party mode | Done (§2.7), plus a two-player Summer Games |
| 2P | Warm-ups and Director's Retake in Party mode, each player spending their own bands; booth race gap capped | Done (§2.8) |
| Saves | Reset a stored swim record still on the old long-course seed; keep player-set records | Done (§2.8): save format v2 |
| Balance | Swim turn and surge, hammer greed, javelin aero, rival wind handling | Done (§2.7), checked with `tools/balance.mjs` (bot only) |
| Balance | Test bot as a skilled-human stand-in (four javelin crossovers, clean block); every event winnable on Legend without hammer greed or a Risky sheet | Done (§2.8), bot-measured (§3.1): a clean Balanced dive with the twist won all 13 Legend finals probed, and the hammer without greed 6 of 8. Re-measured in §3.0: the dive 3 of 3; the hammer without greed 3 of 10 (second by 0.1–0.6 m in six) |
| Readability (§2.9) | 1. Equal control: party archery, the Dive Sheet's half twist in party and by touch, per-profile bests and rivalries, Games checkpoints | Done, `tools/controlscheck.mjs` and `tools/savecheck.mjs` |
| Readability (§2.9) | 2. Timing, instructions and commentary in separate lanes at 960×540 and 390×844; standings collapse in play; both human lanes in view | Done, screenshots (§3.0) |
| Readability (§2.9) | 3. The decisive contact in frame: javelin against the cage, long-jump boards, hammer through the cage mouth, muted backgrounds, heads that follow, P1/P2 symbols | Done |
| Readability (§2.9) | 4. Weight and contact: hair, goggles, nocked arrow, heel-toe hammer pivots, faceplant, hurdle clearance, the long-jump shoe, the swim wall, the dive hands | Done, contact probes (§3.0) |
| Readability (§2.9) | 5. Teaching: practice reps of the deciding moment, the deciding frame with its measure, the marshal's call before a Retake, archery arrow by arrow | Done |
| Readability (§2.9) | 6. Verify with people | Bots and harnesses done (§3.0); the human sessions are the new §5.1 block, recorded with the `?playtest=1` log |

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
(`SHEET_TIME` 9 s): Safe (103C, DD 1.9), Balanced (105C, 2.5; 2.8 since §2.8) or Risky (107C, 3.1), optionally with a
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
  Legend the greedy turn is how you win. (§2.8 raised `RELEASE_K` to 0.975: no greed now lands
  87.1 m and can win on Legend.)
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

### 2.8 Release-candidate pass (branch `claude/nifty-maxwell-wfi6m6`)

**Party: warm-ups, Retake and SHOWTIME per player (`game/hype.ts`, `events/base.ts`,
`events/fieldBase.ts`, `core/input.ts`, `ui/ui.ts`, `ui/retake.ts`).**
* Hype has *seats*: seat 0 for solo play, seats 1 and 2 for the party players. What a player earns,
  that player spends. Races credit each runner by name (`add(amount, c)`); turn-based events point the
  stripe at whoever is up (`Hype.use(c)`). Each player calls their own banked SHOWTIME: left `Shift`
  or pad 1's Select for player 1, right `Shift` or pad 2's Select for player 2 (the `p1s` / `p2s`
  actions; plain `Shift` still calls it in solo). In a turn-based event only the player who is up can
  call theirs.
* Warm-ups run in party. *Warm up first* on the intro card frames both athletes, and each gets a ring
  in their own half (P1 at 25 %, P2 at 75 %) with prompts in their own keys (*HOLD W* / *HOLD ↑*).
  Each player banks their own crowd, and one stamp gives the pair's verdict (*P1 3/4, P2 2/4*). There
  is no skip key in party, because `Enter` is player 2's action. A partner who sits it out times out
  after 3.5 s. The booth caption rises above the two rings (`.warm-pair`).
* The Director's Retake is offered to each player, once per event, paid from their own stripe and
  answered on their own keys: P1 rolls it on `W` and keeps it on `D`, P2 on `↑` / `→`. The slate is
  titled for the player (*P1 · JAVELIN THROW · 2/3*), and the booth names them (*The director is
  offering Player 1 a second take.*).
* Booth gap cap: `Commentary.margin(seconds, cap)` gives the hundredths only up to `MARGIN_CAP`
  (2 s on the track, 4 s in the pool). Past it the race lines use their *by a distance* variants.
  An idle runner jogs in and an idle swimmer paddles home tens of seconds behind, and Ray no longer
  reads out *by 31.47 seconds*.

**Saves (`game/save.ts`).** The save format is now version 2. Loading a version 1 save runs
`_migrate`. A stored swim record that no player set is deleted, so the 19.90 s short-course seed
shows again. That covers the 20.91 s long-course seed itself, or a rival's mark set against it. A
record a player set is kept: it matches player 1's personal best, or the name and nation of either
profile. The migration was checked offline with a storage shim. Cases: old seed, a rival's 20.70, a
player 1 record under an old name, a player 2 record, a player time equal to the old seed, and an
already-v2 save. Only the player records survive, and other events' records are untouched.

**The test bot as a skilled-human stand-in (`events/stride.ts`, `javelin.ts`, `longJump.ts`,
`diving.ts`, `tools/balance.mjs`).**
* The bot's tap lands the way a key press does: on the frame where the next step reaches the beat
  (`steps + cadence·dt`), not one frame after it.
* `StrideRunner.focus` narrows the bot's timing noise from ±0.045 to ±0.015 of a beat on the steps a
  practised athlete nails: the crossovers, the block and the last strides to the board. `botAim`
  lets an event aim the tap within the beat.
* Javelin: the crossover zone opens at 13 m (it was 11 m), so four crossovers fit on the beat. The bot
  withdraws early and takes all four. It plants the block with `BOT_BLOCK_ROOM` 2.6 m to spare, 10–18 ms
  off the beat.
* Long jump: the bot steers its last strides onto the board, as the board finder shows a human.
* Dive: the bot opens on the frame that brings the body nearest vertical at the water (`_openedAt`
  plays the rest of the fall forward). `?sheet=safe|balanced|risky` and `?twist=0|1` set its Dive
  Sheet, and `?retake=1` makes it buy every Retake it is offered.
* `balance.mjs` steps at 60 fps by default (`--fps`). At 30 fps every tap of the bot, like a person's
  key press, landed up to a frame late, and the swim and long jump came out a place or two worse
  than they play. `--detail` prints the bot's technique on each attempt (crossovers, block, board,
  opening).

**Legend tuning (before and after in §3.1).** With the stand-in playing clean, three events could not
be won on Legend without greed or the Risky sheet, and were tuned:
* Long jump: `RUNUP_TOP` 10.4 → 11.4 m/s and the rivals' base take-off speed `RIVAL_VMAX` 9.7 →
  9.42 m/s. A clean jump (board, beat, penultimate drop, 45°, hitch-kick, legs out) went 8.1–8.25 m
  and lost on Normal as well as Legend. It now goes 9.25–9.43 m, and Legend rivals land just past the
  8.95 m record.
* Hammer: `RELEASE_K` 0.955 → 0.975. A perfect throw with no greed went 83.6 m and came 5th or 6th on
  Legend. It now goes 87.1 m and won 6 Legend finals in 8 (third in the other two, under a metre back). Each greedy
  turn adds about 3 m (three give 96.1 m), so greed is a margin, not the entry fee.
* Dive: Balanced DD 2.5 → 2.8 (`DD_HEAD[2]`). Rivals who declare the Risky sheet now pay for it as a
  human does (`RIVAL_RISKY`): −1.5 on the simulated judges' mark, +0.7 on the live opening spread and
  +9 % misses. Before, a Legend field turned the 3½ as cleanly as the 2½. AI divers also turned two
  half twists when the sheet declared one, and were marked down for the undeclared one. They now turn
  what they declared.
* The dive took two rounds. The first try (DD 2.6, live spread 0.45) left a perfect Balanced dive
  with the twist at its ceiling, 3 × 84 = 252. That won one Legend final in five and was second in the
  rest. A per-dive probe showed why: the rivals the cameras follow live ripped the 3½ with a twist for
  94–99 a dive. Over 25 live Risky dives they averaged 81.6 with 7 rips, against about 76 for the same
  rivals simulated off camera. DD 2.8 raises the Balanced ceiling to 270 (3 wins in 5). A live spread
  of 0.7 brings the live divers into line with the simulated ones: 78.0 a dive over 40 dives, 9 rips.
  After both changes the clean Balanced diver won 13 of 13 Legend finals. A clean Risky sheet still
  scores more (289–295).
* Javelin: no rival change. The wider crossover zone is what lets a skilled thrower take all four
  steps, and that is worth about 13 m over the old bot.
* Sprint, hurdles, swim and archery: no change. The stand-in wins on Legend. The swim's 5th–6th
  place in the earlier probe came from the probe's 30 fps.

**Bundle: `three` replaced with native Babylon (`characters/kit.ts`, `chibiFactory.ts`, `bridge.ts`).**
* `kit.ts` is a scene-free geometry kit on Babylon's `Vector3`, `Quaternion` and `Color3`. `Geo`
  holds Float32 positions, normals and colours with a Uint32 index, plus transforms and
  `computeVertexNormals`. `Part` is a node with a position, a quaternion, a scale, visibility, children,
  `userData` and a material kind (`vc`, `skin`, `flat`, `unlit`).
* The kit's primitives reproduce three r0.187's generators exactly, so the athletes did not change:
  sphere, capsule, torus with arc, cone, circle, box, `mergeVertices`, `mergeGeometries`, Euler
  XYZ/YXZ, centripetal Catmull-Rom and cubic Bézier.
* `chibiFactory.ts` is the factory ported onto the kit, with the same child order and names.
  `bridge.ts` (`partsToBabylon`) turns the parts into `TransformNode`s and `Mesh`es with the four toon
  materials. Babylon's triangles are clockwise, so it swaps the winding.
* Checked bit for bit: an offline harness built 140 appearances with both factories (10 hairstyles ×
  7 accessories × lashes on and off). It compared every node, transform, material, index and vertex,
  5.4 M vertices in all, and found them identical. The kit builds the 140 in 2.62 s against three's
  3.56 s.
* `three` and `@types/three` are gone from `package.json`. Main chunk **2,203.06 → 2,046.46 kB**
  (gzip 584.37 → 542.74 kB), −156.6 kB.

**Fixes found on the way.**
* Audio clock: `Audio.t` read `ctx.currentTime` before the context existed. A sound whose
  `at = this.t` default is evaluated before its `ok` guard threw, and that crashed the event if
  audio was still locked: a warm-up drill's blip in a harness that never unlocked audio. `t` reads 0
  until there is a context.
* The party warm-up's booth caption sat on player 1's ring. It now rides above both rings.


### 2.9 Readability pass (branch `claude/upbeat-curie-ku7nfm`)

The goal: make all eight sports readable and fair enough that players can see what decided a mark
and know what to change on the next attempt, in the same print look and cast.

**1. Equal control (`events/*.ts`, `core/input.ts`, `game/save.ts`, `game/championship.ts`).**
* Every turn-based attempt goes through the active player's `Controls` (`game.controls(c)`): the
  run-up, take-off, block, swings, the archery draw, aim and loose, each with their own up and down
  keys for aiming and a stick per pad. Party archery used the solo keys, so Player 2's `↑` or
  `Enter` left the bow at zero; that is fixed. Archery has a visible shot clock so an idle partner
  cannot stall the match.
* The Dive Sheet's +0.2 half twist is offered in a party (`S` / `↓`) and by touch (a *½ TWIST*
  button). Touch buttons follow whoever is up. The sheet ignores presses for its first 0.35 s, so
  the press that opened it does not declare.
* Each profile keeps its own personal bests and head-to-heads, the party duel is tallied per event,
  and the intro card, tickets, results and Records show both players. A Summer Games is written when
  it begins and after every result (field, results, stripes): a closed tab resumes from the main
  menu, and leaving offers *Save and leave* or *Abandon*.

**2. Separate lanes for timing, instructions and commentary (`ui/styles.css`, `ui/ui.ts`).**
* At 960×540 and 390×844 the booth caption has its own top-centre lane, prompts wrap instead of
  clipping, rings and ribbons sit above the prompt, and popups stay above the ring. The javelin's
  pitch gauge shows only while pitch can be changed. During an attempt the standings collapse to the
  athlete who is up and the mark to beat (always, on a portrait phone). Archery on a phone keeps the
  wind, sight and clock in a left column apart from the standings. Party races lift the camera so the
  near lane never hides the other player.
* Phones: a portrait screen widens the camera (`core/camera.ts`, `PORTRAIT_KEEP 1.3`) so a shot keeps
  at least 1.3× its height in width; before, a phone saw a centre sliver of the landscape shot and
  lost the jumper in the air. The lone stroke or spin ring moves to the right edge, clear of the
  swimmer and the hammer thrower. A long call or its advice wraps inside the screen. The swim's touch
  button reads *BREATHE*, then *FLIP* in the turn zone. The one-off crowd hint waits until the call
  that earned it has cleared, and on a phone it steps aside while a callout is up.

**3. The decisive contact in frame (`world/*.ts`, `events/*.ts`).**
* Hammer: the camera stands out on the sector axis, so the cage mouth frames the thrower with both
  sector lines and the release beam. The cage net prints pale and unlit, so a dark javelin shaft or
  hammer wire crossing it stays readable.
* Long jump: the record and leader boards and the landing pin stand beyond the pit, and landing calls
  sit above the jumper, never over the feet.
* The diving hall's glazing is frosted with pale mullions; archery has a plain backstop behind the
  boards; pool glints are softened over submerged limbs. Waiting throwers turn their heads to follow
  the attempt.
* Party identity: P1 wears a disc and P2 a triangle (with numerals) on the bib, swim cap, lane chip,
  prompts and crowd stripe, so the two survive shadow and monochrome.

**4. Weight and contact (`characters/*.ts`, `anim/*.ts`, `events/*.ts`).**
* Spiky hair is broad, back-raked locks that read as hair in profile. Swimmers pull their goggles down
  over the eyes for the race. An archer carries a nocked arrow from set-up through the draw, and that
  shaft flies.
* Foot IK has a pitch channel, so a foot can roll onto the ball or heel. The hammer spin alternates
  heel-toe pivots and lifts the free foot each turn; the release braces on the ball of the back foot.
  A sprint tumble is a faceplant with a hand catch, the chest held off the track, and a push back up.
* Hurdles: the flight arc peaks over the barrier for a clean take-off, so the lead heel and trailing
  knee clear the bar (drawn at 0.78 m for the cast's legs). A clipped barrier falls when the lead heel
  or trail knee reaches it, not at take-off.
* Long jump: the foul and the board gap are read from the visible take-off shoe's toe, and the mark
  from where the heels meet the sand; the pin goes there. Rivals steer a strike onto their spot
  (`RIVAL_TOE_PER_LEG 0.2`) and take off on it. The take-off pose grows out of the struck stride with
  the foot pinned, so the toe stays where it was judged (within 7 mm through the freeze).
* Swimming: the flip turn rolls the hips toward the bulkhead (`ROLL 0.65`, `STREAM_DEPTH 0.38`) and
  ends coiled with the soles flat on the wall (`wallPush` clip), then the legs drive the streamline
  off it. The hips stay continuous through the push and the stream.
* Diving: the entry is judged as the hands (or feet) reach the water, from the arms locked overhead;
  a straight entry pierces with a small ring and the splash goes up as the head or hips follow.

**5. Teaching (`events/base.ts`, `events/fieldBase.ts`, `world/officials.ts`, `events/archery.ts`).**
* The deciding frame: `SportEvent.decider` holds the picture (`game.freeze`) and stamps the measure
  and what to change: centimetres over or short of the board; the javelin block in ms against the beat
  and the front foot against the line; the hammer release in degrees off the centre line; the swim
  flip and breakout in seconds early or late; the dive in degrees from vertical, opened early or late.
  A foul never reads *0 cm over*. A party race shows it beside the lane and keeps running.
* The marshal's call before a Retake: `Marshals.shot` cuts to the marshal with the flag up, and the
  stamp carries the mark (or *Foul*) and `FieldEvent.verdict` (*toe 3 cm over the board*, *released 4°
  wide of the sector*, *front foot 12 cm over the line*). Then the slate.
* Practice reps (`SportEvent.reps`, `FieldEvent.liveDrill`, `Swimming.warmUp`): in the long jump,
  javelin, swimming and diving the warm-up repeats the deciding part of the real attempt in isolation
  (the last three strides, the crossover and block, the turn and breakout from 7 m out, the opening)
  and stops on the deciding frame. Then *again* or *done* (`Space` / `→`, *AGAIN* / *DONE* on touch).
  Nothing counts (`practicing` blocks stats), and the crowd ends where it started plus a warm-up's
  worth for clean reps. In a party each player takes their reps in turn. The other four events keep
  their abstract drills.
* Archery arrow by arrow: the rivals' arrows for an end are drawn in advance and revealed one arrow at
  a time after yours; the board shows each archer's latest arrow beside the total, and the booth sets
  your arrow against the best of theirs. In a party the players alternate arrow by arrow.

**Found in the short and tall review (§3.0).** The long-jump marshal moved from 2 m to 4.5 m off the
runway (`world/officials.ts`): the take-off replay's close camera looked straight through the jumper
at them, so the two white silhouettes merged at the moment that decides the jump. On short screens
the crowd hint toast is capped at 44vw in the small type, so it stays between the scorebug and the
standings and above the booth's lane.

**Found in verification.** The block call's freeze let the javelin keep its run-up speed through
the windup: during a hit-stop the world's `dt` is 0, but the windup needle runs on real time and the
slow-motion easing kept going, so the bot threw ~114 m instead of ~103 m. A hit-stop now holds slow
motion's easing and timer too (`game.ts`), and the javelin and long-jump needles hold while the frame
is frozen. Bisected against the pre-pass commit with a worktree on a second dev server.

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
* `balance.mjs` (release candidate): steps the game at `--fps` (60 by default, the game's own rate)
  and `--detail` prints the bot's technique on each attempt. `--query` passes harness flags through,
  e.g. `--query sheet=balanced&twist=1` or `--query greed=0`.
* `controlscheck.mjs` (readability): plays party archery, the Dive Sheet, long jump, javelin and
  hammer with real key presses (no bot) and asserts that each player's own keys drive their own
  attempt and the partner's keys do nothing. It also covers the ½ TWIST touch button.
* `savecheck.mjs` (readability): a two-player Games is checkpointed after every result and resumes
  after the tab closes; rivalries and the party duel land on each player's own profile.
* `partycheck.mjs` and `gamescheck.mjs` pass `?bot=2`, so the bot plays both party seats: a turn now
  waits on the active player's own keys, and an idle Player 2 would stall it.
* `shoot.mjs --size 960x540` (or `390x844`, emulated as a touch phone) screenshots the laptop and
  phone layouts; `--height 0.92` (or `1.08`) makes the player short or tall. `?warmup=bot` has the
  bot take the practice reps, so a probe can capture them.
* `?playtest=1` (`game/playtest.ts`): the log for the people sessions in §5.1. Every human deciding
  frame (`SportEvent.logDecision`, called from `decider` and from the party swim's lane popups), field
  attempt with its round, retake flag, mark or foul and the marshal's verdict, false start, reaction,
  arrow, and event result with player 1's coaching stats goes to `localStorage["pp-playtest"]` and the
  console, tagged with the player and `input.lastDevice`. The main menu's *Save playtest log · n*
  downloads it as `podium-playtest-<time>.json` and asks whether to clear it, so a phone needs no
  console. `node tools/playtest-report.mjs <files>` prints, per file, player and sport: the input,
  the practice and live deciding measures, the attempts with the marshal's verdicts, fouls and false
  starts, and whether attempt two (races and archery: the second play) beat attempt one, then the
  totals by input. The device is the input used last, so in a party where one player is on a pad and
  the other on the keyboard, note who used what.

---

## 3. Verification

### 3.0 Readability pass (`claude/upbeat-curie-ku7nfm`, final run)

| Check | Result |
|---|---|
| `npm run typecheck` | Pass |
| `npm run build` | Pass. Main chunk **2,046.55 → 2,073.97 kB** (gzip 542.77 → 552.13 kB), +27.4 kB, with the playtest log |
| `npm run simulate:stride` | Unchanged: bot 9.85 s (99 %), sd 25 ms 9.90, 45 ms 10.07, 70 ms 10.36, 100 ms 10.94, never leans 10.15, leans 4 s 12.59 (1 tumble), mash 8 Hz 13.20, 12 Hz 16.18, 5 Hz 11.73, 3 Hz 10.85, nobody taps 30.17 |
| `node tools/controlscheck.mjs` | **All 60 checks pass**: P2 draws, aims and looses on `↑` and `Enter` while P1's keys do nothing (and the reverse), arrow by arrow; the half twist toggles on `S`, `↓` and the touch button; P2's run-up, take-off and throw in long jump, javelin and hammer |
| `node tools/savecheck.mjs` | **All 12 checks pass**: the Games checkpoint after each result, resume after a closed tab, per-profile rivalries and party duel |
| `node tools/partycheck.mjs` (`bot=2`) | **8/8 pass in 2P, zero errors** (sprint 28 s, hurdles 37, long jump 98, javelin 120, hammer 105, swim 46, dive 125, archery 129 s simulated) |
| `node tools/gamescheck.mjs` (`bot=2`) | Two-player Games of long jump and sprint to the highlight reel (2 clips) and the final table, no page errors |
| `node tools/gallery.mjs --low` | All 33 shots, no page errors. The overlap check reports only successive *GREAT* popups fading at one spot in `swim-turn` and `swim-surge` (popup over popup, both readable) |
| Practice reps (`?warmup=bot`, 960×540) | Long jump, javelin, swim and dive each run two bot reps that stop on the deciding frame with *again* / *done*, then the competition runs normally. Party swim: P1's reps, then P2's, each in their own lane on their own keys |
| Laptop 960×540 and phone 390×844 | Screenshots of all 8 events in play: booth caption, prompt, ring and standings apart; on the phone the athlete stays in frame (`PORTRAIT_KEEP`), the swim and hammer rings sit at the right edge, archery's wind and sight column is apart from the board, and long calls wrap |
| `?playtest=1` log | Bot runs: long jump (two practice reps, three rounds and a retake, each with its measure and the marshal's verdict, then the result and stats), sprint (reaction and coil), archery (six arrows with cm from centre, wind and sight), party swim (both players' flip and breakout). Off by default. *Save playtest log* downloads the file and clears the log at 960×540 and 390×844; the report reads it (long jump 9.10 → 9.38 *better*, sprint 9.45 → 9.76 *worse*) |
| Long jump contact, short and tall | Probes at `h=0.94` and `h=1.06`: no foul; the judged toe is the visible shoe's toe, which drifts ≤ 7 mm through the frozen frame; the plant sole reaches the board |
| Short and tall athletes, live and in slow motion | `tools/shoot.mjs --height 0.92` and `1.08` (the creator slider's ends) at each contact: long-jump take-off and landing plus the slow-motion replay, javelin block, hammer spin and release, dive flight and entry, archery loose, hurdle clearance, the swim turn, the sprint faceplant. Contact reads at both heights. Hurdles measured frame by frame: the lowest heel crosses the 0.78 m bar at 0.82–0.89 m (short, leg 0.819) and 0.81–0.87 m (tall, leg 0.788), with 10 of 10 clean and no knocks. Found and fixed: the long-jump marshal stood right behind the jumper in the slow-motion take-off close-up (now 4.5 m off the runway, still at the board); the one-off crowd hint toast at 960×540 ran over the scorebug's crowd label and the replay's *SLOW-MO* badge and pushed the booth caption (now 44vw and the small type on short screens) |

**Balance on the final code** (`tools/balance.mjs`, bot vs the top rival, one run per cell unless noted):

| Event | Normal | Legend |
|---|---|---|
| 100 m | 9.43 vs 9.88 (#1) | 9.40 vs 9.46 (#1) |
| 110 m hurdles | 11.88 vs 13.17 (#1) | 11.72 vs 12.59 (#1) |
| Long jump | 9.56 vs 8.36 (#1) | 9.57 vs 9.33 (#1) |
| Javelin | 102.52 vs 87.89 (#1) | 103.50 vs 95.44 (#1) |
| Hammer, no greed | 87.10 vs 78.51 (#1); Hard 3 of 3 (#1, rivals ≤ 86.03) | 87.10: **#1 in 3 of 10**, second by 0.12–0.54 m in six, 1.95 m in one (rivals 86.86–89.05) |
| 50 m free | 19.84 vs 20.42 (#1) | 19.84 vs 20.06 (#1) |
| Dive, Balanced + half twist | 285 vs 208.8 (#1) | 267, 270, 270: **#1 in 3 of 3** vs 241.15–262.35, every entry a rip |
| Archery | 60 vs 57 (#1) | 60 vs 60 |

The javelin read 113–118 m partway through the pass, against ~103 m before it. Bisecting the pass's
commits on a second dev server traced it to the block's freeze (§2.9, *Found in verification*); after
the fix it is back to 102.5–103.5 m, and the long jump (9.56–9.57) sits inside its pre-pass range
(9.14–9.63). The hammer without greed won 6 of 8 Legend finals in §3.1 and 3 of 10 here, against the
same rivals and release model: with the bot's throw fixed at 87.10 m, it is the top rival's draw that
varies (85–89 m). One greedy turn (+≈3 m) is the margin on Legend; §5.1 asks people whether that
feels like a choice.

### 3.1 Release-candidate pass (`claude/nifty-maxwell-wfi6m6`, final run)

| Check | Result |
|---|---|
| `npm run typecheck` | Pass |
| `npm run build` | Pass. Main chunk **2,196.43 kB** at the start of the pass (2,203.06 kB with this pass's party, save and balance code, still on `three`) → **2,046.55 kB** final (gzip 581.56 → 542.77 kB). Dropping `three` saved 156.6 kB (41.6 kB gzip). |
| `npm run simulate:stride` | Bot 9.85 s (perfect 99 %; was 9.89 s, now that its tap lands on the frame like a key press). Human models unchanged within noise: sd 25 ms 9.90, 45 ms 10.08, 70 ms 10.38, 100 ms 10.85, never leans 10.13, leans 4 s 12.56 (1 tumble), mash 8 Hz 13.20, 12 Hz 16.18, 5 Hz 11.73, 3 Hz 10.85, nobody taps 30.17. |
| `node tools/gallery.mjs` (1920×1080, HQ) | All 33 shots in one run (Title, Menu, sprint ×2, hurdles, long jump ×3 with the marshal, Replay, javelin ×5, hammer ×6, swim ×4, dive ×3, archery ×3, ceremony ×3). **No page errors, and the overlap check reports nothing.** Every frame was looked at: bare feet in the pool and on the platform, crisp cap stripes and silhouettes, smooth shadows, clear podium faces and *1/2/3*, readable targets and card stunts. The athletes, now built on the kit, look as they did on `three`. Marks in the shots: long jump 9.32 m and javelin 100.87 m (both new game records, the javelin with four crossovers), hammer 96.13 m with three greedy turns; the dive enters a 5171D as a rip. Run twice, before and after the final dive tuning, with the same result. |
| `node tools/partycheck.mjs` (alone) | **8/8 pass in 2P, zero errors** (sprint 91 s, hurdles 93, long jump 91, javelin 112, hammer 111, swim 53, dive 123, archery 113 s simulated). Run alone after the gallery finished, before and after the final dive tuning. |
| `node tools/gamescheck.mjs --events sprint,swim` | Two-player Games to the end: highlight reel (2 clips), final medal table (*Player 1 wins the Games*), no page errors (run before and after the final dive tuning) |
| Swim record migration | Offline with a storage shim (§2.8): the old seed and a rival's mark are reset to the 19.90 seed. A player 1 record (matched by personal best) and a player 2 record (by name and nation) are kept, as is an already-v2 save. |
| Party capture (javelin, 2P, final code) | The warm-up shows both athletes, P1 and P2 rings with *HOLD W* / *HOLD ↑*, both hype stripes, and the booth caption above the rings. The Retake slate reads *P1 · JAVELIN THROW · 2/3*, *W Roll it again, −2 bands*, *D Keep it*, and Ray says *Player 1, two of your bands buys a retake.* The capture never unlocks audio and ran clean (the audio clock fix). |

**Balance: the stand-in on Legend, before and after.** `tools/balance.mjs`, bot against the top three
rivals, 2–5 runs per row. Rows are at 60 fps unless marked. "Before" is the start of this pass, with
the new bot where it matters (four crossovers, steering, opening).

| Event | Before | After | Tuned |
|---|---|---|---|
| 100 m | 9.40–9.43 s (#1) vs 9.42–9.52 | unchanged | No |
| 110 m hurdles | 11.78–11.89 s (#1) vs 12.51–12.72 | unchanged | No |
| Long jump | 8.10–8.22 m (#8) vs 9.33–9.61 (30 fps, bot steering; 7.85–7.86 without). Normal: 8.11–8.25 (#5–7) vs 8.56–8.87 | **9.25–9.43 m (#1)** vs 8.92–9.16. Normal: 9.18–9.43 (#1) vs 8.09–8.35 | `RUNUP_TOP` 10.4 → 11.4, `RIVAL_VMAX` 9.7 → 9.42 |
| Javelin | 89.2–89.5 m (#8) vs 93.6–95.2, old bot with 1–2 crossovers (§3.2) | **101.9–103.8 m (#1)** vs 93.3–96.9: four clean crossovers, block 10–18 ms off the beat | `CROSS.from` 11 → 13 (room for four) |
| Hammer, no greed | 83.57 m (#5–6) vs 85.2–87.9 | **87.10 m: #1 in 6 of 8** (#3 in the others) vs 85.1–87.7; the final 5-run probe: #3, #1, #1, #1, #1 vs a top rival on 85.87–87.45. Normal: 87.10 (#1) vs 77.5–79.6. Three greedy turns: 96.13 m | `RELEASE_K` 0.955 → 0.975 |
| 50 m free | 20.49–20.50 s (#5–6) at 30 fps | **19.92 s (#1)** vs 20.20–20.44 at 60 fps | No (the probe's frame rate) |
| Archery | 60 (#1) vs 59–60 | unchanged | No |
| Dive, Balanced + half twist | 160–163 (#8); Balanced without the twist 174–188 (#8) | First try (DD 2.6, live spread 0.45): 250.6–252, #1 once and #2 four times in five, vs a top rival on 251–267. With DD 2.8 alone: 268.5–270, 3 wins in 5, both losses to live 5171D rips (275.0, 282.1). **Final (DD 2.8, spread 0.7): 267.0–270.0, #1 in 13 of 13** (8-run probe and a 5-run `balance.mjs`) vs a top rival on 240.7–267.5. Normal: 270 (#1) vs 203–232.5 | Bot opening; `DD_HEAD[2]` 2.5 → 2.8; `RIVAL_RISKY` (live spread 0.7); AI divers turn only the declared twist |
| Dive, Balanced, no twist | (as above) | 250.6–252: #1, #3, #1 vs 242.0–268.8 | (as above) |
| Dive, Risky + twist | 261–277 (#7, #1, #3) vs 268–286 | 288.8–295.4 (#1) vs 236.0–265.7 | (as above) |

Each event can be won on Legend by a clean player without a greedy hammer turn or a Risky sheet. The
two closest are the hammer (no greed won 6 of 8; greed is the margin) and the dive. The dive's
Balanced sheet wins on Legend with three rips (270, against fields up to 267.5); a dive short of a rip
can lose. A Risky sheet turned cleanly scores more, which is the intended trade (§5.1 asks for a hand
check). Most of the dive's first jump came from the bot opening on time; the DD and `RIVAL_RISKY`
changes did the rest (§2.8). Long jump, hammer and dive were checked on Normal as well, where the
stand-in wins clearly.

### 3.2 Continuation pass (`claude/laughing-rubin-zqjtnz`, final run)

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
(§2.8 widened the crossover zone and taught the bot all four steps and the block; see §3.1.)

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

### 3.3 Previous pass (last run before the merge of `claude/modest-goodall-62x4ps`)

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
| `javelin.ts` | `LIFT 0.007`, `DRAG 0.03`, `STALL [12,16]`, `TRIM -1.5`, `CROSS {from 13, to 6.5}`, `BOT_BLOCK_ROOM 2.6` | Flight model, crossover zone (room for four on the beat), where the test bot plants its block |
| `ui/aero.ts` | `AERO {liftFrom 4, liftTo 10, stall 13}` | Gauge bands |
| `hammer.ts` | `CONE_LEN 30`, `CONE_HALF 0.07`, `GREED_BOOST 0.28`, `GREED_MAX 3`, `RELEASE_K 0.975` | Beam, greed and release speed (no greed ≈ 87 m, +≈3 m a greedy turn) |
| `longJump.ts` | `RUNUP 26`, `RUNUP_TOP 11.4`, `RIVAL_VMAX 9.42` (+1.55·skill +0.25·difficulty) | Runway, the human's top run-up speed, the rivals' base take-off speed |
| `swimming.ts` | `TURN_X`, `FLIP_AT 1.25`, `FLIP_T 0.42`, `FLIP_RING 3.2`, `HOLD_ZONE 10`, `SURGE 1.1`, `SURGE_DRAIN 1.3`; rival `vTarget 1.82 + 0.3·skill + 0.05·difficulty` | Turn, glide, surge and rival pace |
| `javelin.ts` | `simulate`: `71 + 19·skill + 3·difficulty − wind·(0.05 + 0.25·skill) ± 3.5`; `windDraw` ±2.4 m/s | Simulated rival marks, in the same wind as live throws |
| `officials.ts` | Marshal yaw: long jump 0.52, javelin −0.55, hammer −0.6 | Each faces its event's intro camera |
| `archery.ts` | `BEAT 0.85`, `DUB 0.3`, `LULL_FROM 0.42`, `LULL_TO 0.97`, `DRIFT 0.035`, `SIGHT_MAX 4` | Heartbeat, lull window, wind drift per m/s, sight dial range |
| `diving.ts` | `DD_HEAD [1.4, 1.9, 2.8, 3.1, 3.7]`, `DD_TWIST 0.2`, `SHEET_TIME 9`, `WRONG_DIVE_CAP 2`, `RIVAL_RISKY {cost 1.5, spread 0.7, fail 0.09}` | Dive Sheet, and what a rival's Risky sheet costs them |
| `trackRace.ts`, `swimming.ts` | `MARGIN_CAP` 2 s (track), 4 s (pool) | Largest head-to-head gap the booth quotes in hundredths |
| `save.ts` | `VERSION 2`, `OLD_SWIM_SEED 20.91` | Save format; the long-course swim seed the v2 migration resets |
| `stride.ts` | `StrideRunner.focus` (bot noise ±0.015 instead of ±0.045 of a beat), `botAim` | The test bot's timing on the steps that matter |
| `hype.ts` | `MAX 5`, `LENGTH 8`, `SPEED 1.03`, `DD 0.25`, `INNER_TEN 1.8`, `RETAKE 2`; seat 0 solo, seats 1–2 party | SHOWTIME ceiling, the Retake's price, and whose stripe it is |
| `core/master.ts` | `MIX_TRIM 2.24` (+7 dB), `CEILING_DB -1.5`, lookahead 5 ms, release 80 ms | Master loudness and limiter |
| `fieldBase.ts` | `ghostSize`, `ghostOffset`, `pipLabel` (per event) | Ghost disc and PiP caption |
| `core/camera.ts` | `PORTRAIT_KEEP 1.3` | On a portrait screen a shot keeps at least 1.3× its height in width (the camera widens) |
| `longJump.ts` | `TOE_PER_LEG 0.31`, `RIVAL_TOE_PER_LEG 0.2`, `HEEL_PER_LEG 0.82` (per metre of leg) | Where the planted shoe's toe sits ahead of the hips at take-off (human, rival), and where the heels break the sand |
| `swimming.ts` | `ROLL 0.65`, `STREAM_DEPTH 0.38` | Share of the flip spent rolling (the rest: soles on the wall, then the drive); how deep the hips leave the wall |

---

## 5. Known issues and follow-ups

1. **Balance is bot-measured only.** §3.1 and §3.0 show that the stand-in, playing clean, wins every
   event on Legend without a Risky sheet. It is still a bot. The two tightest are the hammer and the
   dive. A clean no-greed hammer (87.10 m) won 6 Legend finals of 8 in §3.1 but 3 of 10 in §3.0, second
   by 0.1–0.6 m in six, so on Legend one greedy turn is the margin. A Balanced sheet with the half twist
   won 16 of 16, but only with three rips (267–270 against fields up to 267.5), and a Risky sheet
   scores more. Nobody has played the javelin
   aero, the archery lull and windage, the Dive Sheet or the hammer greed curve by hand. §5.1 is the
   checklist.
2. **Audio is measured, not heard.** The offline render measures about −14.3 LUFS with the limiter
   in place. Nobody has listened to the limiter, the diastolic lull or the SHOWTIME fanfare on real
   speakers. §5.2 is the checklist.
3. **Bundle.** `three` is gone (§2.8) and the main chunk is 2,074.0 kB (gzip 552.1 kB) after §2.9. What is left is
   mostly Babylon itself (engine, materials, post-processes) and the game, in one chunk. Vite still
   warns about chunks over 500 kB. The next cut would be code-splitting: load each event and the
   natatorium on demand. Not attempted.
4. **Party mode:** done (§2.8): warm-ups, a Retake and SHOWTIME for each player, and the booth gap
   cap. A party warm-up has no skip key, because `Enter` is player 2's action. It ends when both
   players finish, or 3.5 s after a partner stops playing. Check by hand that this does not feel
   slow.
5. **Saved records:** done (§2.8, save format v2).
6. **Readability is checked by harness and screenshot, not by newcomers.** §3.0 proves the keys,
   saves, lanes and frames; whether a first-timer can explain a miss from the deciding frame and fix it
   on attempt two needs people (§5.1, *Readability with people*).
7. **Practice reps cover four events.** The long jump, javelin, swim and dive rehearse the deciding
   moment; the sprint, hurdles, hammer and archery keep their abstract warm-up drills. If newcomers
   miss the coil, the skim, the release sector or the lull, those are the next reps to build.
8. **Successive popups stack in the swim.** Two *GREAT* stroke popups can overlap for a frame as the
   first fades (the gallery's only overlap report). Both stay readable; not changed.

### 5.1 Hand playtest checklist (for a person: keyboard, one pad, then two people)

Play on Normal, then Legend, at the default settings. Write each mark and place into §3, and note
anything that feels unfair or unclear, with the event and the moment.

- [ ] **100 m (Legend):** hold-to-coil five starts. Does the gold feel fair, and does a recall ever come
      at a reaction you would call clean? Can you win without SHOWTIME?
- [ ] **Hurdles:** can you hold the three-stride pips? Does a skim feel earned and a *TOO GREEDY*
      crash feel like your fault?
- [ ] **Long jump (Legend):** can you steer onto the board on the beat with the board finder at the
      11.4 m/s run-up? Is 9.2 m or more reachable, and does a clean jump win?
- [ ] **Javelin (Legend):** withdraw at 13 m and fit four crossovers on the beat, then a solid block.
      Can you ride the lift band without stalling, and does a clean throw beat the field (about 97 m)?
- [ ] **Hammer (Legend):** with no greed, does a clean throw (about 87 m) medal or win? Does the
      greedy turn feel like a temptation rather than the only way? Is the third greedy turn's
      window fair?
- [ ] **50 m free (Legend):** flip turn, streamline breakout, the no-breath surge. Is about 19.9 s
      reachable? If you stop, do you still get home?
- [ ] **10 m dive (Legend):** three Balanced dives with the half twist. Do you finish in the medals,
      and can you win? Does Risky feel like a choice rather than a must? Are the 9 s on the Dive Sheet
      enough to read it?
- [ ] **Archery:** can you set the windage from the flags alone? Can you find the lull by feel, and
      not only by the teal reticle?
- [ ] **Party (two people, one keyboard):** warm up side by side and check that both rings and
      prompts work and that it ends. Check that each player is offered a Retake on their own keys
      (`W`/`D`, `↑`/`→`), and that left and right `Shift` each call their own SHOWTIME. Let one player
      stop in a race: the booth must not quote a huge gap.
- [ ] **Two-player Summer Games** end to end: the medal table and the highlight reel.
- [ ] **Old save:** load a save made before this pass. The swim record reads 19.90 unless a player set it.
- [ ] **Pads:** SHOWTIME on Select or a stick click. In party, each pad calls its own player's.
- [ ] **Performance:** steady 60 fps on a mid-range laptop at the default settings, in the stadium
      and in the pool.

**Readability with people (goal item 6 of the readability pass, §2.9).** Recruit at least three
first-timers per input (keyboard, one pad, a phone by touch) and two skilled players. Serve the game
to the room with `npm run playtest`: it builds the game with the playtest log switched on, serves
the finished files from a plain file server and prints the address to open on each laptop and phone.
(Never put `npm run dev` on a network: a development server can run code on your computer.) The log records each deciding measure, attempt, foul, false start, arrow and
result with the input used. After each person, *Save playtest log* on the main menu downloads it and
clears it for the next; `node tools/playtest-report.mjs` on the files gives each person's fouls and
whether attempt two improved, by input (§2.6). Beside it, write down for each
first-timer, per sport, the cues they missed (and which), and, after a miss, what they say decided
it. A pass needs every row below ticked.

- [ ] **Each player controls their own attempt:** in a party, every sport, both seats. P2's keys (and
      their pad) draw, aim and loose in archery, toggle the half twist, run, take off and throw. The
      partner's keys never move the active attempt.
- [ ] **Explain and correct a miss:** after a long-jump foul, a javelin block off the beat, a late
      flip, a dive that opened late, or a hammer outside the sector, the newcomer reads the deciding
      frame (*cm over the board*, *ms late*, *s early*, *° from vertical*) and says what they will
      change. Does attempt two (or a practice rep) improve on that measure?
- [ ] **Practice reps:** in the long jump, javelin, swim and dive warm-ups, do *again* / *done* make
      sense without help? Do players use the reps, and do the reps transfer to the live attempt?
- [ ] **The marshal's call before a Retake:** does the flag and the stamp make it clear why a Retake
      is offered before the slate appears?
- [ ] **Archery arrow by arrow:** after the first arrow, can a player say which rival they beat with
      it and by how much?
- [ ] **Every sport solo and in party** on keyboard, one pad and touch (in a party the touch buttons
      follow whoever is up).
- [ ] **Prompts on laptop and phone:** at 960×540 and on a 390×844 phone, the next action, the timing
      ring or ribbon, the booth caption and the standings never cover each other, and the athlete stays
      in frame. In close party races both human lanes stay visible.
- [ ] **Contact agrees with the result** (a first look by screenshot is in §3.0; `tools/shoot.mjs
      --height` repeats it): watch the long jump take-off and landing, hurdle clearance,
      the javelin block, the hammer release, the swim wall and the dive entry at full speed and in the
      replay's slow motion, with a short and a tall athlete (the creator's *Height* slider at each end;
      the §3.0 probes used 0.94 and 1.06). The shoe on the
      board, the heels in the sand, the hands on the water and the soles on the wall must match the
      call.
- [ ] **Skilled routes on Legend:** a clean Balanced sheet with the half twist (three rip entries)
      wins the dive; a clean hammer with no greedy turn wins or comes within a metre. Record each
      skilled player's marks against the field.

### 5.2 Listening checklist (real speakers, then headphones)

Use laptop speakers, a pair of desktop speakers and headphones, at the game's default volume. Note
the event, the moment and the speaker for anything that needs a change.

- [ ] **Level:** against other −14 LUFS material (a streaming service at normal loudness), the menu
      song and a race sit at the same comfortable level. Nothing jumps between the menu, intro, race
      and ceremony.
- [ ] **Limiter:** no audible pumping or crunch on the loudest moments: the SHOWTIME fanfare over a full
      crowd, the starting gun, a hammer boom, a record roar. Listen for the crowd being pushed down
      after the gun.
- [ ] **Rhythm cues:** footsteps, the hurdles' UP pip, the hammer booms, the swim stroke tock and the
      archery lub-dub land on the beat, with no flam against the picture.
- [ ] **Archery lull:** the heartbeat and the lull after it can be heard on laptop speakers. The crowd's
      duck in the lull is noticeable, without sounding like a dropout.
- [ ] **Booth:** Ray and Babs' mumble sits over the band and crowd without masking the gun or the cues.
- [ ] **SHOWTIME:** the fanfare reads as a reward, not a blast. The band's layers build with hype
      without clutter.
- [ ] **Low end:** the hammer's bass build and boom survive small speakers and do not boom on a
      subwoofer.
- [ ] **Settings:** the master, music and sfx sliders (at 0 and at full) do what they say.

---

## 6. Goal statement for the next agent

> **GOAL: Ship "Podium Party — Summer Games" 1.0.**
>
> Work in `games/podium-party` on a fresh branch from `master`. Read `docs/commercial-upgrade.md`
> first, especially §2.9 (readability pass), §3.0 and §3.1 (verification and balance) and §5 (open
> items and the checklists). Everything through the readability pass is done; what is left needs
> people. Keep every frame in the 1970s screen-print broadcast look (`PALETTE`,
> `src/engine/look.ts`, §2.1).
>
> 1. **Act on the §5.1 playtest, readability and §5.2 listening notes** once people have filled them
>    in. Tune the §4 constants only where the notes, or `tools/balance.mjs`, show a problem, and record
>    before and after in §3. Watch the dive and hammer first: a Legend win on the Balanced sheet takes
>    three rips, and a no-greed hammer wins about half of Legend finals. If skilled players find those
>    out of reach by hand, ease them (the Balanced DD or `RIVAL_RISKY`; `RELEASE_K`). Where newcomers
>    cannot explain a miss, add a practice rep for that event (§5, item 7) or sharpen its deciding
>    frame.
> 2. **Optional:** code-split the build (events and the natatorium on demand) to shrink the 2,074 kB
>    main chunk. Log the size before and after.
> 3. **Release:** once the checklists pass, move the version to 1.0 (`package.json`, the README title and
>    *beta* wording) and turn the README's *Known beta limitations* into release notes.
>
> **Verification (all required):**
> * `npm run typecheck`, `npm run build` (log the main chunk before and after), `npm run simulate:stride`.
> * `node tools/gallery.mjs` at 1920×1080: all 33 shots with no page errors, and an overlap report with
>   nothing beyond the swim's fading popups (§5, item 8).
>   Look at every frame: bare aquatic feet, smooth shadows, crisp silhouettes, clear podium faces and
>   `1/2/3`, readable targets and stunts.
> * `node tools/partycheck.mjs` passes all 8 events in 2P with zero errors. Run it alone.
> * `node tools/controlscheck.mjs` and `node tools/savecheck.mjs` pass every check.
> * Screenshots at 960×540 and 390×844 (`tools/shoot.mjs --size`) keep prompts, timing, commentary and
>   standings apart in every event.
> * `node tools/gamescheck.mjs --events sprint,swim` reaches the highlight reel and the final table.
> * Never edit `src` while a Playwright harness is running.
> * Update `docs/commercial-upgrade.md` and the README with what changed.
