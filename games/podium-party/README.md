# Podium Party — Summer Games (alpha)

A multi-event summer sports game that looks like a 1970s games broadcast printed onto paper:
sprints, hurdles, long jump, javelin, hammer, swimming, 10 m platform diving and archery, against a
cast of named rivals,
in front of a crowd you have to win over.

* **Engine:** the Babylon.js engine **from this repository** (`packages/dev/*/src`), not an npm build.
* **Characters:** sculpted from signed-distance shapes into one continuous **skinned** body, with
  heads, hands, shoes, hair and faces assembled in **Three.js** and bridged into Babylon at runtime.
* **Look:** screen-print rendering (ink outlines, violet shade with halftone dots, paper-stock
  grade), one print palette shared by the 3D world and the interface, and the five-band
  *podium stripe* as the single signature motif.

> Alpha: every mode is feature-complete and playable end to end. Balance, audio and performance are
> still being tuned.

---

## Quick start

```bash
cd games/podium-party
npm install
npm run dev          # http://localhost:5173
```

```bash
npm run build        # production bundle in dist/
npm run preview      # serve the production bundle
npm run typecheck    # type-check the game sources
```

`npm run dev`/`build` first run `scripts/prepare-engine.mjs`, which uses the repository's own
`packages/dev/buildTools` to generate Babylon's shader modules (`.fx` → `.ts`, git-ignored).
Node 20+ is required.

## Controls

| | Keyboard | Gamepad | Touch |
|---|---|---|---|
| Mash (run / swim) | `←` `→` (or `A` `D`, `J` `K`) alternately | `A` `B` / triggers | on-screen L / R |
| Action (jump, throw, release, dive, breathe) | `Space` | `X` / `Y` | on-screen ACTION |
| Diving: spring, tuck, open | hold / let go `Space` | hold / let go `X` | hold / let go ACTION |
| Diving: half twist (when stretched out) | `←` / `→` | `A` / `B` | on-screen L / R |
| Aim (archery) | arrow keys, or hold-and-drag the mouse | left stick | drag |
| Menus | arrows + `Enter`, `Esc` back | d-pad + `A`, `B` back | tap |
| Showboat (100 m, when clear late) | hold `Space` | hold `X` | hold ACTION |
| Pause | `Esc` / `P` | Start | pause button |

**2-player party (Quick Play → Players: 2P):** Player 1 = `A` `D` + `W` (or `Space`),
Player 2 = `←` `→` + `↑` (or `Enter`) — or gamepad 1 and gamepad 2. Sprint, hurdles and swimming are
head-to-head in neighbouring lanes; field events and archery take turns. Player 2's look is edited in
*My Athlete → Player 2*.

## Art direction

**Sunday afternoon broadcast.** Everything comes from two period objects: the printed match
programme and the TV broadcast graphics.

| | |
|---|---|
| **Palette** | Ink `#1f1a2e`, paper `#f6eedc`, and the stripe: vermilion `#e4472f`, tangerine `#f2913a`, butter `#f5c54a`, teal `#2a9d8f`, cobalt `#2f58b8`. Defined once in `engine/look.ts` (`PALETTE`) and mirrored as CSS tokens. |
| **Rendering** | `PrintPass` draws ink lines from a geometry buffer (depth Laplacian for silhouettes, normal creases, near-side only, fading with distance), prints the frame onto paper (whites become stock, blacks become ink), adds grain and an uneven-press vignette. Before the ink goes down, a paired-sample ambient occlusion pass (6 symmetric depth pairs, so flat walls never self-occlude) darkens creases and contact points towards a violet ink rather than grey. `ToonPlugin` gives a crisp two-tone terminator, a cool violet shade side with 45° halftone dots, and a camera-biased key light for characters so faces stay readable. |
| **World** | The stands are painted in the five stripe bands with the crowd dressed by section, so the bowl reads as one giant stripe. Fictional period sponsors on the boards, a lamp-matrix finish clock, a modernist skyline with a broadcast tower, lollipop and poplar trees, a banded poster sky with a flat sun. |
| **Type** | Barlow Condensed heavy italic for display (the slant is speed), Barlow Semi Condensed for text, Doto dot-matrix only for clocks and marks. |
| **Interface** | Menus are the programme: paper cards, slanted bars, hard ink shadows, the stripe tab marking focus, an accreditation pass, event tickets. In-event graphics are broadcast: scorebug, lamp clock, LED segment meters, lower thirds, results board. Screen changes wipe across in the five stripe bands. |
| **Callouts** | One centre slot, one voice at a time. A small director (`Hud._showCallout`) queues and prioritises: starter's lamps (*On your marks / Set / GO*), rubber stamps (*Foul*, *Photo finish*), mark plates (big lamp digits with a tag: *Takes the lead*, *New game record*), place plates (gold / silver / bronze ordinal), programme slates (*Round 2 of 3*). The rainbow hero banner is kept for SHOWTIME alone, so it still means something. |
| **Broadcast layer** | What a TV director paints over the field: target lines on the sand and the grass for the game record, the leader and your best (they flash as an attempt passes them), record-pace and best-pace bands sweeping down the track and the pool, and a running-order chip (your place and the gap that matters) beside the speed meter. Flat, unlit, never inked: they read as graphics, not objects. |
| **Print press** | The print pass also misregisters: a big moment knocks the colour plate a few pixels off the ink plate for a beat (`print.slip`), with an optional paper flash; the press inks unevenly (low-frequency mottle) and the stock has fibre and tooth. Combined with a short hit-stop and an FOV kick, impacts feel like they were printed hard. |
| **Pictograms** | Eight event pictograms and the interface icons are drawn for this game on one rule (100-unit grid, solid head, 11-unit round-capped limbs) in `ui/icons.ts`. No emoji anywhere. |
| **Athletes** | Chibi athletes sculpted as one continuous skinned body: knees, elbows, hips and shoulders bend as one surface, and builds and heights are real changes to the sculpt. Heads are sculpted too: full cheeks and a soft jaw, a button nose, ears, and blush painted into the skin. The kit is drawn per pixel (`engine/kit.ts`) from signed distances to every garment edge, so hems, armholes, sock tops and the nation's chest pattern print as crisp anti-aliased lines at any distance. Race bibs and ink outlines on top. |
| **Cameras** | Each event has directed shots: lane intros, a low tracking shot that widens with speed, a finish-line long lens, a rigid side-on tracking shot for javelin and hammer flights (cut to after a beat on the release), a follow cam that tracks a dive down the tower and cuts to a low shot on the water for the entry, landing close-ups, and a staged champion shot with the field applauding behind. |

## Game design

* **The Field** — twelve named rivals (The Comet, The Diesel, The Professor, The Mountain, The Showboat,
  The Prodigy, The Veteran, The Fish, The Metronome, The Flyer, The Iceberg, The Smile). Their persona is
  mechanical: per-event aptitude plus *start*, *finish* and *nerve* traits feed the AI, so fast starters
  really do lead early and fade, closers surge, steady throwers foul less, the Prodigy improves over a
  Games and the Showboat celebrates before the line. They are introduced in lane intros, quoted on the
  results board, and you keep a head-to-head record against each.
* **Crowd hype** — the stripe under the scorebug lights up band by band from perfect moments (starts,
  take-offs, boards, releases, turns, strokes, tens) and cools on fouls and crashes. Five bands is
  **SHOWTIME**: the crowd roars and for a few seconds every timing window is more forgiving and the bow
  arm steadies. In a Summer Games, half the hype carries into the next event as momentum.
* **Showboating** — clear of the field late in the 100 m, hold action to play to the crowd: big hype,
  but you slow down and the rivals can catch you.
* **Races stay races** — mid-race the solo field is drawn gently towards you (runners ahead ease off a
  touch, runners behind find a little more); the last metres are untouched, so the finish is always
  earned. Named rivals passing you (or being passed) get called by the commentary.
* **Something to beat** — every field attempt is laid out against the game record, the leader and your
  best, drawn on the ground; crossing one gets a call and a crowd reaction. Rival attempts can be
  fast-forwarded (`Space`), so a three-round final keeps moving.
* **Coach's notes** — three goals per event (a mark, a technique, a style goal) earn stars once each.
  Stars unlock shades, gold spikes, sweatbands, a laurel wreath and the Legend rivals.

## Events

| Event | How it plays |
|---|---|
| **100m Dash** | Lane introductions, *On your marks / Set*, false-start rule (2nd one = DQ), reaction time, mash to sprint, `Space` to dip at the line, photo-finish slow motion. |
| **110m Hurdles** | Mash to run, `Space` to jump: perfect take-offs give a boost, mistimed ones clip or crash through the barrier. |
| **Long Jump** | 3 rounds. Sprint down the runway, take off on the board (foul if you overstep), hold `Space` for the angle (~45°), hitch-kick flight, sand landing. |
| **Javelin** | Run-up with the javelin carried overhead, hold to set the release angle (~40°) before the foul line, side-on tracking flight against the skyline, javelin sticks and wobbles. |
| **Hammer** | Tap in rhythm as the hammer passes the green zone to spin faster (4 turns), then release when it points down the sector. |
| **50m Freestyle** | Dive on the horn, stroke in rhythm with the timing ring (mashing too fast splashes), breathe before your oxygen runs out, touch the wall. |
| **10m Platform** | 3 dives. Hold `Space` to crouch at the edge and let go at the top of the ring to spring. In the air, hold to tuck (fast spin) and let go to open out (slow spin); tap `←`/`→` when stretched out for a half twist. Open so you arrive vertical: a clean *rip* gets no splash, over- or under-rotating is a smack or a cannonball. Five judges score the entry, the high and low are dropped, the rest are multiplied by the difficulty of what you actually turned (somersaults, head or feet first, twists). |
| **Archery** | 2 ends × 3 arrows at 70 m. Draw, aim through the scope against breathing sway and wind, release; arrow-cam to the target. |

Rivals come from the named cast (see *Game design*); field events show one rival's attempt live each
round (fast-forwardable) and keep a live leaderboard. Difficulty: Easy / Normal / Hard, and Legend once
earned.

## Modes

* **Summer Games** — the championship: you meet your seven rivals, then the same field contests all 8
  events; top 3 earn medals for their nation's medal table; podium ceremony with medals, rising flags and
  an anthem after each event. Crowd hype carries between events.
* **Quick Play** — any single event against random rivals, with retry. Solo or **2-player party**.
* **My Athlete** — name, nation (33 nations with drawn flags), skin, 10 hairstyles, hair colour, lashes,
  shoes, accessory (headband / glasses / wristbands), build and height. Kit colours follow your nation.
* **Records** — game records (seeded with real-world marks), personal bests, career medals and the
  coach's-notes star track.
* **Settings** — volumes, shadows, post-processing, camera shake, resolution.

Progress (profile, records, PBs, medals, settings) is saved in `localStorage`.

---

## How it's built

```
src/
  engine/       babylon.ts  – the ONLY entry to the engine: deep imports from packages/dev/*/src
                look.ts     – PALETTE + PrintPass (ambient occlusion, ink outlines from the G-buffer,
                              paper grade, press misregistration, mottle and paper fibre)
                kit.ts      – per-pixel kit painting from per-vertex signed distances
                toon.ts     – cel-shading MaterialPlugin: violet shade, halftone, character key light
  characters/   sculpt/sdf.ts, surfaceNets.ts – signed-distance sculpting kit and a surface-nets mesher
                sculpt/body.ts – the skinned body (one skin, 17-joint weights, per-vertex kit distances),
                              sculpted hands and shoes
                sculpt/head.ts – the sculpted head, shrink-wrapped by a UV sphere
                three/chibiFactory.ts – assembles the athlete in Three.js (body, head, face parts,
                              parametric hair, accessories)
                bridge.ts   – Three.js Object3D/BufferGeometry → Babylon TransformNode/Mesh/VertexData,
                              plus the Babylon skeleton for the skinned body
                athlete.ts  – runtime athlete: pose application, face expressions, blinking, look-at,
                              spring hair, squash & stretch, inertial lean, somersaults and twists
                              about a pivot
                rig.ts, appearance.ts
  anim/         pose.ts (pose buffers + analytic two-bone IK), clips.ts (procedural + Catmull-Rom keyed
                clips), animator.ts (crossfade stack + masked overlay layers), spring.ts
  world/        stadium.ts, crowd.ts (GPU-animated thin-instanced spectators), pool.ts (aquatics hall,
                wave shader, the 10 m diving tower), sky.ts (banded poster sky), props.ts, layout.ts, geo.ts,
                paint.ts (fonts, stripe, lamp dot-matrix for in-world canvases),
                broadcast.ts (target lines, pace bands)
  events/       base.ts (coroutine-style event scripts), fieldBase.ts, trackRace.ts, longJump.ts,
                javelin.ts, hammer.ts, swimming.ts, diving.ts, archery.ts,
                registry.ts
  game/         game.ts (loop, slow-motion, hit-stop, fast-forward, venues, flow), attract.ts, ceremony.ts, championship.ts,
                rivals.ts (the named cast), hype.ts (crowd hype / SHOWTIME), notes.ts (coach's notes,
                unlocks), nations.ts, save.ts, types.ts
  core/         renderer.ts, camera.ts, input.ts, audio.ts (fully synthesised WebAudio sfx + music), fx.ts
  ui/           ui.ts (screen manager, spatial navigation, HUD, callout director), screens.ts, styles.css (design system),
                icons.ts (pictograms + icons), tone.ts (semantic feedback colours)
```

### Babylon.js from source

`vite.config.ts` aliases `core/*`, `materials/*`, `loaders/*` to this repo's `packages/dev/*/src`.
Babylon's sources use TC39 decorators, which Vite 8's Oxc transform leaves untouched, so – like the
repo's own `packages/tools/devHost` – a small plugin lowers them with esbuild first. Any change you make
to the engine in `packages/dev` is picked up by the game immediately.

### Three.js characters → Babylon

The body is sculpted, not modelled: `sculptBody()` lays out the torso, neck, arms and legs as smooth
unions of ellipsoids, round cones and rounded boxes in an A-pose (proportions follow the athlete's
height and build), and polygonises the field once with naive surface nets. Vertices get smooth normals from the
field's gradient and are skinned to the 17-joint rig with weights that blend across each joint, so a bent knee or a raised arm stays one surface. Each vertex also
carries signed distances to the kit's edges, which `engine/kit.ts` thresholds per pixel.

The head is a separate SDF (cranium, cheeks and jaw, nose, ears) shrink-wrapped by a UV sphere:
each sphere vertex is moved along its direction onto the surface, which gives clean, even topology.
Blush and a warm nose are painted into the vertex colour, and the lower face's normals are bent
forward and up so faces stay lit.

`buildChibi(appearance)` assembles the rest in Three.js: sculpted hands and shoes, a parametric hair
shell with a scalloped fringe (10 styles), and separate face parts (eyes with glints, happy/closed
eye variants, brows, six mouth shapes) so expressions can be animated. `threeToBabylon()` converts
the hierarchy into Babylon nodes 1:1 and builds a Babylon skeleton whose bones follow the joint
nodes (the Babylon scene runs right-handed like Three; only triangle winding is flipped).

### Animation

Poses are float buffers (Euler per joint + hips offset + IK targets) so blending is cheap. Clips are either
procedural cycles driven by a phase (run, walk, swim — phase advances with distance travelled, so feet don't
slide) or key-framed sequences interpolated with Catmull-Rom splines (throws, celebrations, landings).
The run is a key-posed cycle: eight keys per joint for a jog and for a sprint, looped through periodic
splines and blended by speed, with the hips dropping at mid-stance and the chest and arms countering
the legs. On top of every clip, the athlete's real acceleration along its heading drives a damped
lean (spine and chest forward when speeding up, back when braking, shoulders following through).
Divers rotate about their centre of mass (`Athlete.pivot`), with the straight and tucked poses blended by
how far into the tuck they are.
The animator crossfades states and layers masked overlays (e.g. *carry the javelin* on top of *run*).
Feet and hands are planted with analytic two-bone IK; heads get spring follow-through and look-at;
ponytails swing on springs; landings squash & stretch.

## Debug URL flags

* `?quality=low` — no shadows or ink lines, half resolution
* `?crowd=0` — hide the crowd
* `?bot=1` — auto-mash / auto-time, used by the automated playtests
* `?maxdt=0.2` — larger frame-time cap for very slow machines
* `?manual=1` — the render loop stops advancing time; tests step it with `__game.advance(seconds)` and
  take screenshots at exact moments (`__screens` exposes every screen)

Dev pages (`dev/`): `lineup.html` renders athletes through the real renderer (`?n=6&view=close`),
`icons.html` shows the pictogram and icon sheet.

## Known alpha limitations

* AI rivals in field events and diving are mostly simulated (one rival per round is shown live).
* No online play yet (local 2-player only); audio is synthesised placeholders.
* Balance has been tuned with the automated player; it needs human playtesting.
* Performance target is a mid-range laptop GPU; use *Settings → Resolution / Shadows* on weaker devices.

## Originality note

Podium Party is an original game in the multi-event sports genre. It does not use any official Olympic,
IOC or London 2012 names, logos, mascots, music or assets; nations are represented with simplified flags.
