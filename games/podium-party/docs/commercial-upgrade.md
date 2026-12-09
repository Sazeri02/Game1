# Podium Party: commercial-release upgrade (work log and handoff)

This file records the upgrade pass toward a commercial-quality release: what was built, how it
was checked, what is still open, and how the next person should carry on. It covers the commits
from `343cc33` to the end of branch `claude/modest-goodall-62x4ps`, merged into `master`.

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
| Characters | Replace `three` with native Babylon to cut the bundle | **Not started** (optional item) |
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
| Events | 50 m free: flip turn, streamline breakout, breath-hold surge over the last 10 m | Done; tested only with the bot (gallery and party check). See §5. |
| Events | 10 m dive: Dive Sheet before each round (Safe / Balanced / Risky DD) | **Not started** |
| Events | Archery: wind flags and ribbon, manual windage hold, diastolic heartbeat cue | **Partly done.** The heartbeat clock already existed before this pass; wind flags, ribbon and manual windage are not built. |
| Hype | Player-triggered SHOWTIME, or a higher ceiling (+3 % speed, +0.25 DD, inner 10, fanfare), competing with spending 2 bands on Director's Retake | **Not started** |
| Rivals | Remove rubber-banding on Hard and Legend; field ghosts and picture-in-picture throws | **Not started** (`_packDrama` in `swimming.ts` is one remaining rubber band) |
| Audio | −14 LUFS normalisation, true master limiter, zero-latency rhythm cues | **Not started.** The master bus is still a `DynamicsCompressor` (threshold −14 dB, ratio 4). It is not a LUFS measurement. |
| 2P | Babs and Ray banter, replays and highlight reels in Party mode | **Not started** |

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

### 2.6 Tools (`tools/`)

* `gallery.mjs`: 1080p harness covering Title, Menu, the 8 events, Replay and Ceremony, with HUD
  overlap detection. New shots: javelin `cross`, hammer `greed`/`greed2`/`greed3`, swim
  `turn`/`stream`/`surge`. It passes `?greed=N` (default 2) so the bot takes greedy hammer turns.
  Run it with `node tools/gallery.mjs --only a,b --out dir`.
* `partycheck.mjs`: now waits for its own 2P event to own the screen before pressing keys. It used
  to press Enter on the fading menu, which could start a solo game that replaced the party event
  and made the sprint "not finish" at random.
* `_look.mjs` / `_fxlook.mjs` / `_probe.mjs`: one-off world, FX and load-error probes.

---

## 3. Verification (last run before the merge)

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
| `hammer.ts` | `CONE_LEN 30`, `CONE_HALF 0.07`, `GREED_BOOST 0.55`, `GREED_MAX 3` | Beam and greed |
| `swimming.ts` | `TURN_X`, `FLIP_AT 1.25`, `FLIP_T 0.42`, `FLIP_RING 3.2`, `HOLD_ZONE 10`, `SURGE 1.1`, `SURGE_DRAIN 1.3` | Turn, glide and surge |

---

## 5. Known issues and follow-ups

1. **Swim balance.** In one gallery run the bot player was 8th at 17 s. A bot bug that took
   repeated breaths before the 10 m mark is fixed, but the turn, breakout and surge numbers have
   only been checked with the bot. Times are about 0.4 s faster than the old long-course race, so
   check that the saved record and pace lines still feel fair.
2. **Hammer greed is very strong.** With 2 greedy turns the perfect bot threw 103.93 m, far above
   the rivals (~80 m). Rebalance `GREED_BOOST`, or how fast the window narrows.
3. **Javelin aero** has not been played by a person. Rivals fly a fixed angle and ignore wind.
4. **Long jump marshal yaw** was changed to −1.0 to face the board and camera, and that change
   was not re-shot.
5. **Bundle size** grew by 67.6 kB. The optional `three` → Babylon port would be the big saving.
6. Audio is still only verified with the headless bot. Nobody has listened to the bass build, the
   booms, or the master compressor setting.
7. README items still true: Party mode has no warm-ups, no Babs, no highlight reel and no
   Director's Retake.

---

## 6. Goal statement for the next agent

> **GOAL: Finish "Podium Party — Summer Games" for commercial release (continuation).**
>
> Work in `games/podium-party` on a fresh branch from `master`. Read
> `games/podium-party/docs/commercial-upgrade.md` first: rendering, VFX, kits, sculpt, world
> detail and six of the eight event upgrades are done and documented there. Keep every frame in
> the 1970s screen-print broadcast look (`PALETTE`, `src/engine/look.ts`; ink metadata
> conventions in §2.1).
>
> 1. **Finish the event upgrades.**
>    * *10 m Dive:* a pre-round Dive Sheet (Safe / Balanced / Risky DD). The declared dive sets DD
>      and target rotations; a dive that differs from the sheet is marked down.
>    * *Archery:* wind flags on the range and a ribbon on the bow. Manual windage: hold to offset
>      the sight against the wind. Turn the existing heartbeat clock into a diastolic cue: an
>      audio and visual lull to loose in.
> 2. **Hype (`src/game/hype.ts`).** Make 5-band SHOWTIME player-triggered, or a higher ceiling
>    (+3 % speed, +0.25 DD, archery inner-10 widening, fanfare). It must compete with spending 2
>    bands on Director's Retake.
> 3. **Rivals (`src/game/rivals.ts`, events).** Remove rubber-banding on Hard and Legend
>    (including `_packDrama` in `swimming.ts`) so traits decide races. Add field-event ghosts and
>    picture-in-picture throws for live rivals.
> 4. **Audio (`src/core/audio.ts`, `band.ts`).** Normalise the mix to about −14 LUFS with a true
>    master limiter (brickwall after the compressor). Schedule rhythm cues on the audio clock so
>    they have no latency.
> 5. **2P Party mode.** Add Babs and Ray banter, 2P broadcast replays and the end-of-Games
>    highlight reel.
> 6. **Balance pass** on the open issues in §5: swim turn and surge, hammer greed strength,
>    javelin aero, and rival wind handling.
> 7. **Optional:** replace `three` with native Babylon to shrink the 2.17 MB main chunk.
>
> **Verification (all required):**
> * `npm run typecheck`, `npm run build` (log the main chunk before and after),
>   `npm run simulate:stride`.
> * `node tools/gallery.mjs` at 1920×1080: Title, Menu, 8 events, Replay, Ceremony. No HUD or menu
>   overlaps, bare aquatic feet, smooth shadows, crisp silhouettes, clear podium faces and
>   `1/2/3`, readable targets and stunts.
> * `node tools/partycheck.mjs` passes all 8 events in 2P with zero errors.
> * Update `docs/commercial-upgrade.md` and the README event table with what changed.
