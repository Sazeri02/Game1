<div align="center">

<img src="docs/screenshots/title.jpg" alt="Podium Party title screen: the wordmark over a sunlit athletics stadium, the crowd holding up cards in rainbow stripes and athletes warming up on the track" width="100%">

# Podium Party: Summer Games

**A multi-event summer sports game that looks like a 1970s games broadcast printed on paper.**

Sprint, hurdle, jump, throw, swim, dive and shoot against a cast of twelve named rivals,<br>
in front of a crowd you have to win over.

![Status: beta](https://img.shields.io/badge/status-beta%200.4-e4472f?style=flat-square)
![Platform: web](https://img.shields.io/badge/platform-web%20browser-2f58b8?style=flat-square)
![Players: 1-2](https://img.shields.io/badge/players-1%E2%80%932%20local-2a9d8f?style=flat-square)
![Engine: Babylon.js](https://img.shields.io/badge/engine-Babylon.js%20(from%20source)-f2913a?style=flat-square)
![License: Apache 2.0](https://img.shields.io/badge/license-Apache%202.0-1f1a2e?style=flat-square)

</div>

---

## Contents

- [About the game](#about-the-game)
- [Screenshots](#screenshots)
- [Getting started](#getting-started)
- [Controls](#controls)
- [Game modes and events](#game-modes-and-events)
- [Art direction](#art-direction)
- [Repository layout](#repository-layout)
- [Development](#development)
- [Roadmap and known limitations](#roadmap-and-known-limitations)
- [Credits and license](#credits-and-license)

## About the game

Podium Party is a browser game in the multi-event athletics genre. Every event is a short skill
test built on timing and rhythm: mash to run, time the take-off, hold for the release angle, breathe
between strokes, tuck and open a dive at the right moment, steady the bow against the wind.

Around those events sit four systems that make each run play out differently:

| System | What it does |
|---|---|
| **The Field** | Twelve named rivals (The Comet, The Diesel, The Showboat, The Prodigy…) with event aptitudes and traits that drive the AI. Fast starters lead early and fade, closers surge late, steady throwers rarely foul. You keep a head-to-head record against each one. |
| **Crowd hype** | Perfect moments light the five-band stripe under the scorebug. Light all five for **SHOWTIME**: the crowd roars and timing windows get more forgiving for a few seconds. In a Summer Games, half your hype carries into the next event. |
| **Showboating** | Clear of the field late in the 100 m, hold action to play to the crowd. Big hype, but you slow down, and the rivals can catch you. |
| **Something to beat** | Every field attempt is laid out against lines painted on the ground for the game record, the leader and your best. Races carry record-pace bands and a running-order chip with your place and the gap that matters. Rivals passing you get called. |
| **Coach's notes** | Three goals per event (a mark, a technique, a style goal). Each earns a star; stars unlock kit and the Legend difficulty. |

A live commentary caption reacts to what actually happens in each event, field events end on a
staged champion shot, and medal ceremonies and the Games finale play out at dusk. Finish in the top
three of a race and you get a few seconds to celebrate your way (left, right or action pick the
move); the crowd answers, and a little hype carries into the next event.

The venues are built to be looked at. The stadium is an oval bowl with vomitories, a marathon gate
and a cantilevered roof, and the afternoon sun throws its shadows across the stands and the track.
Every seat holds a card, so the crowd prints pixel mosaics on cue: SHOWTIME, new records, the
winner's flag. The infield has the high jump, shot circle, pole vault and steeplechase water jump,
with photographers kneeling past the line. Swimming and diving move to a 1970s aquatics hall with a
folded concrete roof, sunlit glazing and caustics printed on the pool floor.

The athletes are sculpted, skinned figures: one continuous body with full-cheeked heads, five-finger
hands and kits printed per pixel, live painted faces that blink, glance and pull a dozen expressions,
and hair that catches the light and swings. They move on a key-posed run cycle with weight shifts,
breathing and inertia that carries through the body. More than twenty thousand fans fill the bowl,
each one a little sculpted figure that claps, cheers, stands, waves and turns to watch the action.

## Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/main-menu.jpg" alt="Main menu styled as a printed match programme, with the athlete's accreditation pass"></td>
    <td width="50%"><img src="docs/screenshots/quick-play.jpg" alt="Quick Play event select: eight event tickets in a four-by-two grid with pictograms and earned stars"></td>
  </tr>
  <tr>
    <td><b>Main menu.</b> Menus are printed like a match programme.</td>
    <td><b>Quick Play.</b> Eight events, each with its own pictogram and three coach's notes.</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/lane-intros.jpg" alt="100 m lane introductions: sculpted athletes with painted faces, styled hair and five-finger hands in national kits and race bibs, Desmond Clarke waving to a packed, flag-waving stand, and a broadcast lower third naming him, The Smile"></td>
    <td><img src="docs/screenshots/sprint-showboat.jpg" alt="100 m race late on: the leader mid-stride, the running-order chip in first place, the speed meter and a showboat prompt"></td>
  </tr>
  <tr>
    <td><b>Lane introductions.</b> Every rival has a name, a nickname and a way of racing.</td>
    <td><b>Showboating.</b> Clear late, you can play to the crowd, at a risk. The chip shows your place and the gap.</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/celebration.jpg" alt="After the 100 m: the winner throws their arms wide to the cameras with the field jogging beside them, the finish order with P. One first in 9.42, and the crowd holding up cards that spell GBR across the stand"></td>
    <td><img src="docs/screenshots/aquatics-hall.jpg" alt="The aquatics hall: the 10 m diving tower in front of a sunrise supergraphic and the AQUATICS lettering, bleachers under tall glazing and sunlight striping the deck"></td>
  </tr>
  <tr>
    <td><b>Celebrations.</b> Finish in the top three and pick your celebration; the stands print the winner's nation in cards.</td>
    <td><b>Aquatics hall.</b> A sunrise supergraphic behind the tower, sunlit glazing and caustics printed on the pool floor.</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/results-board.jpg" alt="Results board for the 100 m final: gold and a new record for the player with the reaction time, every time, a coach's note earned and a quote from Dario Vance, The Comet, in front of the beaten field and a stand spelling RECORD! in cards"></td>
    <td><img src="docs/screenshots/medal-ceremony.jpg" alt="Medal ceremony at dusk: the medallists on the podium look up as three flags rise against a sunset sky, with the crowd spelling GBR in cards behind"></td>
  </tr>
  <tr>
    <td><b>Results board.</b> Times, records, coach's notes earned and a word from a rival.</td>
    <td><b>Medal ceremony.</b> Podium, flags and anthem, at dusk.</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/javelin.jpg" alt="Javelin throw: the athlete plants the block foot with the javelin drawn back under a SOLID BLOCK call, with the release-angle gauge, the wind and the round leaderboard"></td>
    <td><img src="docs/screenshots/long-jump.jpg" alt="Long jump in SHOWTIME: the jumper lands in a spray of sand past the lines for the leader and the game record, a 9.96 m new game record on the board, the stands spelling SHOWTIME in cards and speed lines bursting round the pit"></td>
  </tr>
  <tr>
    <td><b>Javelin.</b> Hold to set the release angle on the run-up, then a side-on tracking shot follows the flight.</td>
    <td><b>Long Jump.</b> The lines to beat are painted in the sand. Light all five hype bands for SHOWTIME and the stands spell it out in cards.</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/hammer.jpg" alt="Hammer thrower spinning inside the cage with the turn rhythm ring at 2 of 4, the field watching and the round leaderboard"></td>
    <td><img src="docs/screenshots/swimming.jpg" alt="50 m freestyle touch: a place plate reading 1st in 20.50 as the swimmers in their caps reach the wall between strings of finned lane floats"></td>
  </tr>
  <tr>
    <td><b>Hammer.</b> Four turns in rhythm, then release down the sector. Rivals' throws can be fast-forwarded.</td>
    <td><b>50 m Freestyle.</b> Stroke in rhythm, breathe, and race the record-pace band to the wall.</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/hurdles.jpg" alt="110 m hurdles: the athlete clearing a barrier mid-race, a sparkle for the clean take-off, the running-order chip and speed meter"></td>
    <td><img src="docs/screenshots/archery.jpg" alt="Archery arrow-cam: the arrow lands in the inner ten with a 10 plate, the wind indicator and live end-by-end scores"></td>
  </tr>
  <tr>
    <td><b>110 m Hurdles.</b> Time each take-off: perfect ones give a boost, late ones clip the barrier.</td>
    <td><b>Archery.</b> Aim against breathing sway and wind; the arrow-cam follows every shot to the boss.</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/diving.jpg" alt="10 m platform: a diver tucked mid-somersault in front of the hall's tall glazing and nation flags, with the round leaderboard"></td>
    <td><img src="docs/screenshots/diving-judges.jpg" alt="Diving result: the diver surfaces beaming as five judges' cards read 9.5 and 9.0, the high and low struck out, for three and a half somersaults with a half twist, 92.40 points"></td>
  </tr>
  <tr>
    <td><b>10 m Platform.</b> Hold to tuck and spin, let go to open out, tap left or right for a half twist.</td>
    <td><b>Judges' cards.</b> Five judges score the entry; the high and low are struck out and the rest multiplied by the dive's difficulty.</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/summer-games-hub.jpg" alt="Summer Games hub showing eight event tickets and the nations' medal table"></td>
    <td><img src="docs/screenshots/records.jpg" alt="Records page with game records, personal bests, career medals and the coach's notes star track"></td>
  </tr>
  <tr>
    <td><b>Summer Games.</b> Eight events and a medal table, against the same field.</td>
    <td><b>Records.</b> Game records, personal bests and the star track.</td>
  </tr>
</table>

## Getting started

**Requirements:** Node.js 20 or newer and a browser with WebGL 2. A dedicated or recent integrated
GPU is recommended.

```bash
git clone https://github.com/mirzotipi-wq/Game1.git
```

```bash
cd Game1/games/podium-party
```

```bash
npm install
```

```bash
npm run dev
```

Then open <http://localhost:5173>.

Other scripts, run from `games/podium-party`:

| Command | What it does |
|---|---|
| `npm run build` | Production bundle in `games/podium-party/dist/` |
| `npm run preview` | Serves the production bundle locally |
| `npm run typecheck` | Type-checks the game sources |

The first `dev` or `build` generates the engine's shader modules from the engine sources in
`packages/` (see [Repository layout](#repository-layout)). You do not need to install or build the
whole monorepo.

## Controls

| Action | Keyboard | Gamepad | Touch |
|---|---|---|---|
| Run / swim | Alternate `←` `→` (or `A` `D`, `J` `K`) | `A` `B` or triggers | On-screen L / R |
| Jump, throw, release, dive, breathe | `Space` | `X` / `Y` | On-screen ACTION |
| Spring, tuck and open (diving) | Hold and release `Space` | Hold and release `X` | Hold and release ACTION |
| Half twist (diving, when stretched out) | `←` or `→` | `A` or `B` | On-screen L / R |
| Aim (archery) | Arrow keys, or drag with the mouse | Left stick | Drag |
| Showboat (100 m, when clear late) | Hold `Space` | Hold `X` | Hold ACTION |
| Celebrate (top three in a race) | `←`, `→` or `Space` | `A`, `B` or `X` | L, R or ACTION |
| Fast-forward a rival's attempt | `Space` or `Enter` | `X` / `A` | ACTION |
| Menus | Arrows and `Enter`, `Esc` to go back | D-pad and `A`, `B` to go back | Tap |
| Pause | `Esc` or `P` | Start | Pause button |

**Two-player party** (Quick Play, Players: 2P): Player 1 uses `A` `D` and `W` (or `Space`), Player 2
uses `←` `→` and `↑` (or `Enter`), or two gamepads. Races are head to head in neighbouring lanes;
field events and archery take turns.

## Game modes and events

**Modes**

- **Summer Games:** meet your seven rivals, then contest all eight events with the same field. Top
  three take medals for the nations' medal table, with a podium ceremony after each event.
- **Quick Play:** any single event against random rivals, solo or two-player.
- **My Athlete:** name, nation (33 nations), skin tone, ten hairstyles, kit, build and accessories.
  Kit colours follow your nation; some accessories are unlocked with stars.
- **Records:** game records (seeded with real-world marks), personal bests, career medals and the
  star track.

Difficulty: Easy, Normal and Hard, plus Legend once you have earned 18 stars. Progress is saved in
the browser's local storage.

**Events**

| Event | How it plays |
|---|---|
| 100 m Dash | Lane introductions, false-start rule, reaction time, mash to sprint, dip at the line, photo finish. |
| 110 m Hurdles | Mash to run, time each take-off. Perfect take-offs give a boost; late ones clip the barrier. |
| Long Jump | Three rounds against lines for the record, the leader and your best. Take off on the board without overstepping, hold for the angle. |
| Javelin | Run up, hold to set the release angle, release before the foul line. |
| Hammer | Tap in rhythm through four turns, then release down the sector. |
| 50 m Freestyle | Dive on the horn, stroke in rhythm, breathe before your air runs out. |
| 10 m Platform | Three dives. Spring at the top of the ring, hold to tuck and spin, let go to open out, twist when straight. Rip the entry for the judges. |
| Archery | Two ends of three arrows at 70 m against sway and wind. |

## Art direction

**Sunday afternoon broadcast.** The whole game is drawn from two period objects: the printed match
programme (menus) and the TV broadcast graphics (in-event HUD).

- **Palette.** Ink `#1f1a2e`, paper `#f6eedc`, and the five-band *podium stripe*: vermilion
  `#e4472f`, tangerine `#f2913a`, butter `#f5c54a`, teal `#2a9d8f`, cobalt `#2f58b8`. The stripe is
  the one signature motif: it runs through the logo, the stands, the crowd's shirts, the hype meter
  and the screen transitions.
- **Rendering.** A custom print pass draws ink outlines from depth and normals and grades the frame
  onto paper stock with fibre, grain and uneven press inking. On a big moment the colour plate slips
  off the ink plate for a beat, like a misregistered print. A toon material gives a crisp light/shade
  split, violet shadows with halftone dots, and a dedicated key light that keeps faces readable;
  hair, eyes and shoes take a crisp gloss, kit fabric a soft sheen, and light bleeds warm through
  the edges of skin.
  Contact shadows are screen-space ambient occlusion printed in violet ink, not grey. Each venue's
  architecture is baked once into a sun-space depth map, so the roof, the stands and the hall's
  mullions lay crisp printed shadows across everything below them.
- **Venues.** The stadium bowl is drawn as one stripe: lower and upper tiers in the five bands,
  vomitories and aisles, a marathon gate, a roof hung from crown fins, nation flags, floodlight
  pylons and hand-painted fan banners on the balcony. The aquatics hall is concrete modernism: a
  folded-plate roof with ridge skylights, deep fins with clerestory glass, bucket-seat bleachers,
  dish lamps, ticking pace clocks and a sunrise supergraphic behind the diving tower.
- **Ground.** The track is rubber crumb worked out per pixel, sun-bleached in patches, worn darker
  on the inside lanes, with a polished footpath down every lane. The infield's mown stripes swap
  light and dark as the camera moves, over clumps, drier patches and blade speckle; line paint is
  scuffed thin. Nothing tiles and nothing shimmers.
- **Crowd.** More than twenty thousand sculpted fans (torso, round head, sleeves, hands, legs and
  shoes), each skinned to a ten-bone skeleton in the vertex shader. They clap on the beat, pump
  their fists, throw both arms up, get to their feet when it boils over, wave real nation flags and
  hold up cards. Heads follow the camera's subject and look into the lens when it comes close;
  printed faces blink and shout; there are four hair styles, sun hats and caps, sunglasses and
  children with their feet dangling. The bowl is split into slices that are culled on their own and
  drawn in full detail near the camera. Every seat holds a card, and the bowl turns them into
  animated pixel mosaics: SHOWTIME, records, the winner's flag and code, a rainbow on the title
  screen.
- **Water.** The pool floor carries an animated caustic net printed like a second ink plate; the
  surface takes a grazing sheen and sun glints only where the light reaches it. The lane lines are
  strings of finned floats that ride the swell and spin on the rope.
- **Athletes.** Each body is sculpted from signed-distance shapes into one continuous skinned
  mesh, so knees, elbows and shoulders bend as one surface. Heads have full cheeks, a button nose
  and blush. Kit edges (hems, armholes, sock tops, chest patterns) are drawn per pixel, so they
  print as crisp lines at any distance. Hands have four jointed fingers, a thumb and nails, and
  close into a fist or a grip.
- **Faces.** Eyes, brows and mouth are painted live in the head's shader, so they stay sharp at
  any size: irises with striations and glints, lashes and lid creases, a mouth that opens onto
  teeth and tongue. Every feature runs on a spring: blinks (now and then a double), saccades and a
  gaze that leads the head, lids that follow the eyes, a jaw that works with effort and pants after
  a race.
- **Animation.** A key-posed run cycle blends from jog to sprint, with the hips dropping at
  mid-stance and the chest and arms countering the legs. Speeding up and braking lean the spine,
  and the shoulders follow through. The chest breathes, slow at rest and quick and deep after a
  race. Hair is skinned to its own little bone and swings and bounces with every stride; ponytails
  trail on springs. Divers somersault around their centre of mass.
- **Broadcast layer.** What a TV director paints over the picture: target lines on the sand and the
  grass, record-pace bands sweeping down the track and the pool, and a running-order chip. They are
  flat, unlit and never inked, so they read as graphics laid over the field, not objects in it.
- **Callouts.** One voice at a time: starter's lamps, rubber stamps (*Foul*, *Photo finish*), lamp-digit
  mark plates, place plates and programme slates. The rainbow banner is kept for SHOWTIME alone.
- **Cameras.** Directed shots per event: lane intros, low tracking shots, a finish-line long lens,
  side-on flight shots for the javelin and the hammer, a follow cam down the diving tower, landing
  close-ups and a champion shot with the field applauding behind. After a race the finishers turn
  to the main stand and a raised telephoto from beyond the line catches the winner from the front.
- **Type.** Barlow Condensed heavy italic for display, Barlow Semi Condensed for text, Doto
  dot-matrix for clocks and marks.
- **Interface.** Slanted bars, hard ink shadows, event tickets and an accreditation pass in menus;
  scorebug, lamp clock, LED meters, lower thirds and a results board in events. Every pictogram and
  icon is drawn for the game; there is no emoji.

The full art and design notes are in the [game README](games/podium-party/README.md).

## Repository layout

```
games/podium-party/     The game: source, dev pages, build scripts and its own README
  src/engine/           Rendering look (print pass, ambient occlusion, toon and kit materials) and the
                        single entry to the engine
  src/characters/       Sculpted, skinned athletes (SDF bodies, heads and hands), built with a
                        small geometry kit of their own and bridged into Babylon.js
  src/anim/             Pose blending, procedural and key-framed clips, two-bone IK
  src/world/            Stadium, crowd, aquatics hall with the diving tower, sky, lighting moods
  src/events/           The eight events
  src/game/             Game flow, rivals, crowd hype, coach's notes, commentary, saves
  src/ui/               Screens, HUD, design system (styles.css), pictograms and icons
docs/screenshots/       Images used in this README
packages/               Babylon.js engine sources the game is compiled against
scripts/, specs/, *.json  Engine tooling and tests inherited from Babylon.js
```

The game does not use a published npm build of Babylon.js. Vite aliases the engine imports straight
to `packages/dev/*/src`, so a change to the engine sources is picked up by the game immediately.
Characters are sculpted and assembled with a small geometry kit of their own and converted to
Babylon.js meshes and a skeleton at runtime.

## Development

- All game work happens in `games/podium-party`. See its [README](games/podium-party/README.md) for the
  architecture, animation system and debug URL flags (`?quality=low`, `?bot=1`, `?manual=1`, …).
- `?manual=1` freezes the render loop so automated tests can step time exactly
  (`__game.advance(seconds)`) and take screenshots at precise moments.
- Dev pages in `games/podium-party/dev/` render the athlete line-up and the pictogram sheet in
  isolation.
- The screenshots in this README are retaken by `games/podium-party/tools/readme-shots.mjs`. With
  the dev server running, `node tools/readme-shots.mjs` lets the built-in bot play every scene and
  saves the frames to `docs/screenshots/`; `--only sprint,dive` retakes a few.
- Run `npm run typecheck` and `npm run build` before opening a pull request.

## Roadmap and known limitations

Podium Party is in beta (0.4): every mode is complete, stable and playable end to end, and the
venues, crowd and athletes are at their intended look. Balance, audio and performance are still
being tuned.

- Audio is synthesised placeholder sound effects and music.
- Difficulty and coach's-note thresholds have been tuned with an automated player and need human
  playtesting.
- In field events and diving, rivals' attempts are mostly simulated; one rival per round is shown
  live, and it can be fast-forwarded.
- Local play only; there is no online multiplayer.
- On weaker GPUs, lower *Settings → Resolution* or turn off shadows and ink outlines.

## Credits and license

- **Engine:** [Babylon.js](https://github.com/BabylonJS/Babylon.js), © The Babylon.js team, Apache
  License 2.0. This repository started as a fork of Babylon.js; the engine sources in `packages/` are
  kept so the game can build against them. See [NOTICE.md](NOTICE.md).
- **Character geometry:** the mesh generators in `characters/kit.ts` are ported from
  [Three.js](https://threejs.org), MIT License.
- **Fonts:** Barlow Condensed, Barlow Semi Condensed and Doto, SIL Open Font License, via
  [Fontsource](https://fontsource.org).

Podium Party is an original game in the multi-event sports genre. It does not use any official
Olympic or IOC names, logos, mascots, music or assets; nations are represented with simplified flags.

Licensed under the [Apache License 2.0](license.md).
