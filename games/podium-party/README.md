# Podium Party! — Summer Games (pre-alpha)

A bright, toy-like multi-event summer sports game: button-mash sprints, rhythm hurdles,
long jump, javelin, hammer, swimming and archery, with a full "Summer Games" championship,
medal table and victory ceremonies.

* **Engine:** the Babylon.js engine **from this repository** (`packages/dev/*/src`), not an npm build.
* **Characters:** authored procedurally in **Three.js**, then bridged into Babylon at runtime.
* **Style:** chunky chibi athletes, cel shading with a soft rim light, saturated colours,
  bouncy UI — console-cartoon rather than photoreal.

> Pre-alpha: everything is playable end to end, art and balance are still evolving.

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
| Aim (archery) | arrow keys, or hold-and-drag the mouse | left stick | drag |
| Menus | arrows + `Enter`, `Esc` back | d-pad + `A`, `B` back | tap |
| Pause | `Esc` / `P` | Start | ❚❚ button |

**2-player party (Quick Play → Players: 2P):** Player 1 = `A` `D` + `W` (or `Space`),
Player 2 = `←` `→` + `↑` (or `Enter`) — or gamepad 1 and gamepad 2. Sprint, hurdles and swimming are
head-to-head in neighbouring lanes; field events and archery take turns. Player 2's look is edited in
*My Athlete → Player 2*.

## Events

| Event | How it plays |
|---|---|
| **100m Dash** | Lane introductions, *On your marks / Set*, false-start rule (2nd one = DQ), reaction time, mash to sprint, `Space` to dip at the line, photo-finish slow motion. |
| **110m Hurdles** | Mash to run, `Space` to jump: perfect take-offs give a boost, mistimed ones clip or crash through the barrier. |
| **Long Jump** | 3 rounds. Sprint down the runway, take off on the board (foul if you overstep), hold `Space` for the angle (~45°), hitch-kick flight, sand landing. |
| **Javelin** | Run-up with the javelin carried overhead, hold to set the release angle (~40°) before the foul line, chase-cam flight, javelin sticks and wobbles. |
| **Hammer** | Tap in rhythm as the hammer passes the green zone to spin faster (4 turns), then release when it points down the sector. |
| **50m Freestyle** | Dive on the horn, stroke in rhythm with the timing ring (mashing too fast splashes), breathe before your oxygen runs out, touch the wall. |
| **Archery** | 2 ends × 3 arrows at 70 m. Draw, aim through the scope against breathing sway and wind, release; arrow-cam to the target. |

Rivals are AI athletes from other nations with individual skill; field events show one rival's attempt
live each round and keep a live leaderboard. Difficulty: Easy / Normal / Hard.

## Modes

* **Summer Games** — the championship: the same 8 athletes contest all 7 events; top 3 earn medals for
  their nation's medal table; podium ceremony with medals, rising flags and an anthem after each event.
* **Quick Play** — any single event against random rivals, with retry. Solo or **2-player party**.
* **My Athlete** — name, nation (33 nations with drawn flags), skin, 10 hairstyles, hair colour, lashes,
  shoes, accessory (headband / glasses / wristbands), build and height. Kit colours follow your nation.
* **Records** — game records (seeded with real-world marks) and personal bests, career medals.
* **Settings** — volumes, shadows, post-processing, camera shake, resolution.

Progress (profile, records, PBs, medals, settings) is saved in `localStorage`.

---

## How it's built

```
src/
  engine/       babylon.ts  – the ONLY entry to the engine: deep imports from packages/dev/*/src
                toon.ts     – cel-shading MaterialPlugin for StandardMaterial (keeps shadows & fog)
  characters/   three/chibiFactory.ts – Three.js character authoring (lathes, capsules, parametric hair…)
                bridge.ts   – Three.js Object3D/BufferGeometry → Babylon TransformNode/Mesh/VertexData
                athlete.ts  – runtime athlete: pose application, face expressions, blinking, look-at,
                              spring hair, squash & stretch
                rig.ts, appearance.ts
  anim/         pose.ts (pose buffers + analytic two-bone IK), clips.ts (procedural + Catmull-Rom keyed
                clips), animator.ts (crossfade stack + masked overlay layers), spring.ts
  world/        stadium.ts, crowd.ts (GPU-animated thin-instanced spectators), pool.ts (aquatics hall,
                wave shader), sky.ts, props.ts, layout.ts, geo.ts
  events/       base.ts (coroutine-style event scripts), fieldBase.ts, trackRace.ts, longJump.ts,
                javelin.ts, hammer.ts, swimming.ts, archery.ts, registry.ts
  game/         game.ts (loop, slow-motion, venues, flow), attract.ts, ceremony.ts, championship.ts,
                nations.ts, save.ts, types.ts
  core/         renderer.ts, camera.ts, input.ts, audio.ts (fully synthesised WebAudio sfx + music), fx.ts
  ui/           ui.ts (screen manager, spatial navigation, HUD), screens.ts, styles.css
```

### Babylon.js from source

`vite.config.ts` aliases `core/*`, `materials/*`, `loaders/*` to this repo's `packages/dev/*/src`.
Babylon's sources use TC39 decorators, which Vite 8's Oxc transform leaves untouched, so – like the
repo's own `packages/tools/devHost` – a small plugin lowers them with esbuild first. Any change you make
to the engine in `packages/dev` is picked up by the game immediately.

### Three.js characters → Babylon

`buildChibi(appearance)` builds a stylised athlete purely with Three.js: a lathed torso split across the
spine joints, capsule limbs, mitten hands, rounded-box shoes, a parametric hair shell with scalloped fringe
(10 styles), and separate face parts (eyes with glints, happy/closed eye variants, brows, six mouth shapes)
so expressions can be animated. Parts are vertex-coloured and merged per joint with
`BufferGeometryUtils`. `threeToBabylon()` converts the hierarchy into Babylon nodes 1:1 (the Babylon
scene runs right-handed like Three; only triangle winding is flipped).

### Animation

Poses are float buffers (Euler per joint + hips offset + IK targets) so blending is cheap. Clips are either
procedural cycles driven by a phase (run, walk, swim — phase advances with distance travelled, so feet don't
slide) or key-framed sequences interpolated with Catmull-Rom splines (throws, celebrations, landings).
The animator crossfades states and layers masked overlays (e.g. *carry the javelin* on top of *run*).
Feet and hands are planted with analytic two-bone IK; heads get spring follow-through and look-at;
ponytails swing on springs; landings squash & stretch.

## Debug URL flags

`?quality=low` (no shadows/post, half resolution) · `?crowd=0` · `?bot=1` (auto-mash/auto-time, used by
the automated playtests) · `?maxdt=0.2` (larger frame-time cap for very slow machines).

## Known pre-alpha limitations

* AI rivals in field events are mostly simulated (one rival per round is shown live).
* No online play yet (local 2-player only); audio is synthesised placeholders.
* Performance target is a mid-range laptop GPU; use *Settings → Resolution / Shadows* on weaker devices.

## Originality note

Podium Party is an original game in the multi-event sports genre. It does not use any official Olympic,
IOC or London 2012 names, logos, mascots, music or assets; nations are represented with simplified flags.
