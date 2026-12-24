<div align="center">

<img src="docs/screenshots/cover.jpg" alt="Sprinters burst from the blocks at night, their reflections stretched across the wet track" width="100%">

# Podium Party: Summer Games

**A multi-event summer sports game that looks like a 1970s games broadcast printed on paper.**

Run, jump, vault, throw, lift, swim, dive, bounce and shoot, with up to four of you on one screen,<br>
in front of a crowd you have to win over.

![Version: 1.0.0, release candidate](https://img.shields.io/badge/version-1.0.0%20release%20candidate-e4472f?style=flat-square)
![Platform: Windows and web](https://img.shields.io/badge/platform-Windows%20%7C%20web%20browser-2f58b8?style=flat-square)
![Players: 1-4](https://img.shields.io/badge/players-1%E2%80%934%20local-2a9d8f?style=flat-square)
![Languages: 11](https://img.shields.io/badge/languages-11-f5c54a?style=flat-square)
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

In **Podium Party**, every event has a rhythm. Alternate feet on the beat to accelerate, plant
your take-off foot at the board and time the last dip across the line. In the pool, trade a stroke
for a breath. At the range, wait for the quiet moment between heartbeats.

**The Season** is ten weeks on the air with Ray and Babs, a sponsor with conditions and a rival to fall
out with, ending at the Summer Games if you are invited. **Party night** is an evening for two to four:
seven events, a silly Half-time Show in the middle and an award for everybody at the end.

Or take on the whole **Summer Games**, challenge a favourite opponent in **Rival Tour**, or try the daily
**Sunset Circuit**: three events and one odd rule, the same for everybody, new at midnight UTC.

Things go wrong in fifty-three different ways, each with its own noise and its own replay. Any replay can
be saved as a film.

> **Where it stands:** version 1.0.0 is finished enough to put in front of people and has not been released. What is
> done, what is left and what is known to be wrong is in the
> [handoff](games/podium-party/docs/steam/HANDOFF.md).

| System | What it does |
|---|---|
| **The Field** | Twelve named rivals (The Comet, The Diesel, The Showboat, The Prodigy…) with event aptitudes and traits that drive the AI. Fast starters lead early and fade, closers surge late, steady throwers rarely foul. You keep a head-to-head record against each one. |
| **Crowd hype** | Perfect moments light the five-band stripe under the scorebug. Light all five for **SHOWTIME**: the crowd roars and timing windows get more forgiving for a few seconds. In a Summer Games, half your hype carries into the next event. |
| **Showboating** | Clear of the field late in the 100 m, hold action to play to the crowd. Big hype, but you slow down, and the rivals can catch you. |
| **Weather** | It can rain on the stadium. The track turns into a mirror, timing windows tighten and the crowd gets louder to make up for it. Some rivals love the wet, others hate it. |
| **Something to beat** | Field attempts are measured against lines painted on the ground for the game record, the leader and your best. Races carry record-pace bands and a running-order chip with your place and the gap that matters. Rivals passing you get called. |
| **Coach's notes** | Three goals per event (a mark, a technique, a style goal). Each earns a star. There are forty-eight things to earn in all, to wear, to see or to hear, and none of them makes you faster. |

The booth calls the action as it happens. Finish on the podium in a race and you have a few seconds
to pick your celebration. The stands answer with a card display. Before the medals, the camera
picks out supporters waving flags and holding scarves above their heads.

Look past the wave roof for the waterfront wheel and lighthouse. Inside the glass-walled
aquatics hall, you can hear the longer echo of each splash. As the sky darkens, the lamps
come up, the house band changes its arrangement and the harbour sounds carry into the stands.

## Screenshots

<table>
  <tr>
    <td width="50%"><img src="games/podium-party/docs/steam/store/screenshots/01-showtime.jpg" alt="Mid-hurdle, with the crowd holding up cards that spell SHOWTIME"></td>
    <td width="50%"><img src="games/podium-party/docs/steam/store/screenshots/02-party.jpg" alt="Four players side by side in one race, each with a colour, a shape and a number"></td>
  </tr>
  <tr>
    <td><b>SHOWTIME.</b> Fill the crowd's five bands, then call it when you need it most.</td>
    <td><b>Four on one screen.</b> Any mixture of pads, and one keyboard shared by two.</td>
  </tr>
  <tr>
    <td><img src="games/podium-party/docs/steam/store/screenshots/03-face-first.jpg" alt="A sprinter face down in lane four while the others run past"></td>
    <td><img src="games/podium-party/docs/steam/store/screenshots/11-halftime.jpg" alt="Three players in enormous foam heads and a fourth face down on the grass"></td>
  </tr>
  <tr>
    <td><b>Face first.</b> One of fifty-three ways to go wrong, all of them kept in a collection.</td>
    <td><b>The Half-time Show.</b> A dash in a foam head you cannot see out of.</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/season-desk.jpg" alt="A week of the Season: three meetings to choose from, the sponsor and the audience figures"></td>
    <td><img src="docs/screenshots/season-paper.jpg" alt="The newspaper after a meeting in the Season"></td>
  </tr>
  <tr>
    <td><b>The Season.</b> Ten weeks, three meetings to choose from in each, and an audience to keep.</td>
    <td><b>The morning after.</b> The paper has its own idea of what happened.</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/high-jump.jpg" alt="A high jumper arching backwards over the bar"></td>
    <td><img src="games/podium-party/docs/steam/store/screenshots/12-trampoline.jpg" alt="Three athletes in the air above a row of trampolines at sunset"></td>
  </tr>
  <tr>
    <td><b>High jump.</b> Step on nine quickening claps, then hold the arch until your hips are over.</td>
    <td><b>Trampoline.</b> Ten bounces, each higher than the last. Come down on your feet.</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/weightlifting.jpg" alt="A weightlifter holding the bar overhead"></td>
    <td><img src="docs/screenshots/clay-shooting.jpg" alt="Two clays crossing above three shooters"></td>
  </tr>
  <tr>
    <td><b>Weightlifting.</b> Name your weight, pull, and push when the crowd shouts.</td>
    <td><b>Clay shooting.</b> Swing ahead of the clay. Wait for two to cross and take both.</td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/pole-vault.jpg" alt="A pole vaulter folding over the bar at sunset with the crowd far below"></td>
    <td width="50%"><img src="docs/screenshots/vault-height.jpg" alt="Choosing the height of the bar before a pole vault attempt"></td>
  </tr>
  <tr>
    <td><b>Pole vault.</b> Plant, swing up as the pole bends, let go as it snaps straight.</td>
    <td><b>Name your height.</b> Every round is a bet on how high you can go.</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/rain-sprint.jpg" alt="The 100 m leader in full stride through night rain, reflected in the track"></td>
    <td><img src="docs/screenshots/rain-javelin.jpg" alt="A javelin run-up past the puddles on a wet afternoon"></td>
  </tr>
  <tr>
    <td><b>Night rain.</b> Tighter timing, louder crowd, and a track like glass.</td>
    <td><b>Showers.</b> Puddles form, umbrellas go up and the wind picks up.</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/title.jpg" alt="Three runners race towards the camera on the title screen, with the Ferris wheel behind the stands"></td>
    <td><img src="docs/screenshots/vault-replay.jpg" alt="A slow-motion replay circles the vaulter, upside down on the pole"></td>
  </tr>
  <tr>
    <td><b>Title screen.</b> The home straight at night, with the harbour behind it.</td>
    <td><b>Instant replay.</b> Your best and worst moments come back in slow motion.</td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/main-menu.jpg" alt="Three athletes posing beside the event menu and player pass"></td>
    <td width="50%"><img src="docs/screenshots/quick-play.jpg" alt="Quick Play selection with fourteen event posters, a lucky dip and a choice of light and weather"></td>
  </tr>
  <tr>
    <td><b>Main menu.</b> Pick a mode, edit your athlete or check your records.</td>
    <td><b>Quick Play.</b> Pick a poster, the light and the weather, or take a lucky dip.</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/sunset-circuit.jpg" alt="Three-event programme and the Bronze, Silver and Gold targets in Sunset Circuit"></td>
    <td><img src="docs/screenshots/archery-aim.jpg" alt="Taking aim at the range with the pulse and wind indicators in view"></td>
  </tr>
  <tr>
    <td><b>Sunset Circuit.</b> Three events and one odd rule a day. Play it safe or double the points.</td>
    <td><b>At the range.</b> Steady your aim between heartbeats.</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/rival-tour.jpg" alt="Dario Vance in his USA kit beside the flags and three events of his challenge"></td>
    <td><img src="docs/screenshots/supporters.jpg" alt="Supporters cheering in the stands before the medals"></td>
  </tr>
  <tr>
    <td><b>Rival Tour.</b> Choose a rival, your event and a difficulty.</td>
    <td><b>The stands.</b> Supporters get their moment on camera too.</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/lane-intros.jpg" alt="An athlete introduced by the trackside camera before the 100 m"></td>
    <td><img src="docs/screenshots/sprint-showboat.jpg" alt="The leader and the hold-to-showboat prompt on the home straight"></td>
  </tr>
  <tr>
    <td><b>Lane introductions.</b> Every rival has a name, a nickname and a way of racing.</td>
    <td><b>Showboating.</b> Get the crowd on your side at the risk of losing the lead.</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/celebration.jpg" alt="The sprint winner celebrating in front of the main stand"></td>
    <td><img src="docs/screenshots/aquatics-hall.jpg" alt="The diving tower and spectator galleries inside the aquatics hall"></td>
  </tr>
  <tr>
    <td><b>Celebrations.</b> Finish in the top three and pick a move.</td>
    <td><b>Aquatics hall.</b> Look through the water for patterns of light on the pool tiles.</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/results-board.jpg" alt="The final sprint standings and a comment from a rival"></td>
    <td><img src="docs/screenshots/medal-ceremony.jpg" alt="Three medallists on the podium under the stadium floodlights"></td>
  </tr>
  <tr>
    <td><b>Results board.</b> Times, records, coach’s notes and a word from a rival.</td>
    <td><b>Medal ceremony.</b> Flags rise behind the winners as the band plays the anthem.</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/javelin.jpg" alt="The thrower plants the front foot and draws the javelin back"></td>
    <td><img src="docs/screenshots/long-jump.jpg" alt="A long jumper landing in the pit with SHOWTIME active"></td>
  </tr>
  <tr>
    <td><b>Javelin.</b> Plant, set the release angle and ride the lift on the way down.</td>
    <td><b>Long Jump.</b> Look for the lines marking the lead and record in the sand.</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/hammer.jpg" alt="A hammer thrower turning in the cage alongside the rhythm meter"></td>
    <td><img src="docs/screenshots/swimming.jpg" alt="The swimmers reaching the wall between the lane ropes"></td>
  </tr>
  <tr>
    <td><b>Hammer.</b> Take an extra turn for speed or release while the angle is right.</td>
    <td><b>50 m Freestyle.</b> Alternate strokes, breathe and race the pace marker to the wall.</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/hurdles.jpg" alt="A runner clearing a barrier during the 110 m hurdles"></td>
    <td><img src="docs/screenshots/archery.jpg" alt="A close view of the target and the score after the arrow lands"></td>
  </tr>
  <tr>
    <td><b>110 m Hurdles.</b> Keep a three-stride rhythm and release over the bar to skim it.</td>
    <td><b>Archery.</b> Read the flags and loose in the lull between heartbeats.</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/diving.jpg" alt="A diver turning a somersault from the ten-metre platform"></td>
    <td><img src="docs/screenshots/diving-judges.jpg" alt="The diver surfaces as the five judges reveal their marks"></td>
  </tr>
  <tr>
    <td><b>10 m Platform.</b> Tuck to spin, open out and twist while straight.</td>
    <td><b>Judges’ cards.</b> The middle three scores count towards the dive.</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/summer-games-hub.jpg" alt="Summer Games schedule and national medal table"></td>
    <td><img src="docs/screenshots/records.jpg" alt="Game records, personal bests, medals and stars"></td>
  </tr>
  <tr>
    <td><b>Summer Games.</b> Meet the same field across all fourteen events.</td>
    <td><b>Records.</b> Compare your best marks and check the next unlock.</td>
  </tr>
</table>

## Getting started

Use Node.js 20.19+ on the 20.x line or Node.js 22.12+ and a WebGL 2 browser.
A recent integrated or dedicated GPU is recommended.

```bash
git clone https://github.com/Sazeri02/Game1.git
cd Game1/games/podium-party
npm install
npm run dev
```

Then open <http://localhost:5173>.

Other scripts, run from `games/podium-party`:

| Command | What it does |
|---|---|
| `npm run build` | Production bundle in `games/podium-party/dist/` |
| `npm run preview` | Serves the production bundle locally |
| `npm run typecheck` | Type-checks the game sources |
| `npm test` | The unit tests and the motion check |
| `npm run check -- --quick` | Everything that needs no browser: types, tests, every build and its scans |
| `npm run check` | Everything, in a browser too. Several hours without a graphics card |
| `npm run desktop` | The Windows game, in `desktop/out/win32-x64/`. Run `npm ci --prefix desktop` once first |
| `npm run demo` | The free demo for Windows, in `desktop/out/demo-win32-x64/` |

The first `dev` or `build` generates the engine's shader modules from the engine sources in
`packages/` (see [Repository layout](#repository-layout)). You do not need to install or build the
whole monorepo.

## Controls

| Action | Keyboard | Gamepad | Touch |
|---|---|---|---|
| Run / swim | Alternate `←` `→` (or `A` `D`, `J` `K`) | `A` `B` or triggers | On-screen L / R |
| Jump, throw, release, dive, breathe | `Space` | `X` / `Y` | On-screen ACTION |
| Set the bar (pole vault, high jump, weightlifting) | `←` `→`, then `Space` | `A` `B`, then `X` | L / R, then SET |
| Spring, tuck and open (diving) | Hold and release `Space` | Hold and release `X` | Hold and release ACTION |
| Half twist (diving, when stretched out) | `←` or `→` | `A` or `B` | On-screen L / R |
| Aim (archery, clay shooting) | Arrow keys, or drag with the mouse | Left stick | Drag |
| Call SHOWTIME with five bands | `Shift` | Select or stick click | Tap the stripe |
| Showboat (100 m, when clear late) | Hold `Space` | Hold `X` | Hold ACTION |
| Celebrate (top three in a race) | `←`, `→` or `Space` | `A`, `B` or `X` | L, R or ACTION |
| Fast-forward a rival's attempt | `Space` or `Enter` | `X` / `A` | ACTION |
| Menus | Arrows and `Enter`, `Esc` to go back | D-pad and `A`, `B` to go back | Tap |
| Pause | `Esc` or `P` | Start | Pause button |

Those are the keys as they come: *Settings → Controls* changes any of them.

**Two, three or four of you:** choose a party in *Quick Play* or *Summer Games*, or play a *Party night*. Whoever
presses first gets the first seat. Two can share a keyboard (`A` `D` and `W`, `←` `→` and `↑`), and any number can
have pads, so four people need at least two. Race in neighbouring lanes, and take turns in most field events.

## Game modes and events

- **The Season** is ten weeks on the air, solo. Choose one of three meetings each week, play for the result and for the
  audience, answer your letters, and please your sponsor or don't. The best eight are invited to the Summer Games.
- **Party night** is for two to four: seven events and the **Half-time Show**, about three quarters of an hour, with a
  running score and an award for everybody.
- **Summer Games** keeps the same field for all fourteen events. Medals count towards the national
  table. The schedule includes a forecast: showers pass over one or two of the stadium events. Each event
  takes you closer to the night finals. Resume a saved Games after closing the tab.
- **Quick Play** lets you choose an event, a time of day and dry or rain, for one to four players.
  **Lucky dip** draws all three for you.
- **Sunset Circuit** gives you three events and one odd rule a day. Bronze targets pay 100 points, Silver 250 and Gold
  500. A miss scores zero. Double one event per run. There are boards for the day and the week, a result to copy
  as text, and a run of days that forgives you one.
- **Rival Tour** pairs you with one of twelve rivals. Pick the middle event before starting.
  A tie is worth zero points. Win twice in up to three events to stamp the rival’s card.
  The highest difficulty you beat is saved. Leaving ends the series and keeps your Games save.
- **My Athlete:** name, nation (33 nations), skin tone, ten hairstyles, kit, build and accessories.
  Kit colours follow your nation; some of what you can wear is earned.
- **Records:** game records (seeded with real-world marks), personal bests, career medals and the
  star track.

Difficulty: Easy, Normal and Hard, plus Legend once you have earned 18 stars. Progress is saved on your own
computer, in the browser or in the Windows game's folder.

The game speaks English, German, French, Spanish, Brazilian Portuguese, Polish, Turkish, Russian, Japanese, Korean and
Simplified Chinese. The ten translations are a machine's drafts and have not been read by native speakers yet.

There are settings for one-button play, taps instead of holds, kinder timing, a slower clock, larger text, captions,
sounds in words, colour, flashes and shake.

**Events**

| Event | How it plays |
|---|---|
| 100 m Dash | Load the start, alternate feet on the beat and dip on the last stride. |
| 110 m Hurdles | Keep the stride rhythm and release just above each barrier for a faster clearance. |
| Long Jump | Three rounds against lines for the record, the leader and your best. Take off on the board without overstepping, hold for the angle. |
| Pole Vault | Name a height, run up on the beat and plant at the tape. Tap as the pole bends, then as it snaps straight. If the bar stays up, that height is your mark. |
| High Jump | Step on the claps, leap on the last one, and hold the arch until your hips are over the bar. |
| Javelin | Run up, hold to set the release angle, release before the foul line. |
| Hammer | Hit four beats, then choose between a release and a faster extra turn. |
| 50 m Freestyle | Dive on the horn, stroke in rhythm, breathe before your air runs out. |
| 10 m Platform | Declare a dive, spring at the top of the ring, twist when straight and release the tuck on OPEN. Rip the entry for the judges. |
| Archery | Two ends of three arrows at 70 m against sway and wind. |
| Trampoline | Press as you land to go higher, hold to go round, and let go to come down on your feet. |
| Weightlifting | Name a weight, rock the bar to your grip, pull it, then push when the crowd shouts. |
| Clay Shooting | Swing the ring ahead of the clay and press once. Wait for two to cross and one shot takes both. |
| 4×100 m Relay | Go as they reach the bright band, then take the baton with both of you at full speed. |

## Art direction

The menus take their colours from seaside sports posters. On the field, the broadcast follows
the light from a warm afternoon through sunset to a blue night sky above the floodlights.

- **Palette.** Ink `#1f1a2e`, paper `#f6eedc`, and the five-band *podium stripe*: vermilion
  `#e4472f`, tangerine `#f2913a`, butter `#f5c54a`, teal `#2a9d8f`, cobalt `#2f58b8`. The stripe is
  the one signature motif: it runs through the logo, the stands, the crowd's shirts, the hype meter
  and the screen transitions.
- **Lens.** Before the ink goes down, the picture passes through a broadcast lens. Lamps and sunlit
  water bloom, the low sun throws shafts of light, the stands fall softly out of focus behind the
  athletes, and fast camera moves streak the background. Wet floors carry traced reflections of
  whatever stands on them, broken up by puddles and raindrop rings.
- **Rendering.** A custom print pass draws ink outlines from depth and normals and grades the frame
  onto paper stock with fibre, grain and uneven press inking. On a big moment the colour plate slips
  off the ink plate for a beat, like a misregistered print. A toon material gives a crisp light/shade
  split, violet shadows with halftone dots, and a dedicated key light that keeps faces readable;
  hair, eyes and shoes take a crisp gloss, kit fabric a soft sheen, and light bleeds warm through
  the edges of skin.
  Contact shadows are screen-space ambient occlusion printed in violet ink, not grey. Each venue's
  architecture is baked once into a sun-space depth map, so the roof, the stands and the hall's
  mullions lay crisp printed shadows across everything below them.
- **Venues.** The stadium wraps two tiers of seats around a coral track and a diamond-cut
  infield. A ribbon of lamps follows the canopy. Look for the press crew by the finish line
  and the harbour beyond the roof. At the pool, curved trusses span the galleries and the
  diving tower. The ceiling lights and glass walls reflect in the moving water.
- **Ground.** The track is rubber crumb worked out per pixel, sun-bleached in patches, worn darker
  on the inside lanes, with a polished footpath down every lane. The infield's mown stripes swap
  light and dark as the camera moves, over clumps and drier patches, and real blades of grass stand up
  around the camera and bend in the wind; line paint is scuffed thin.
- **Rain.** Printed as hard pale strokes under open sky. The roof keeps the stands dry, umbrellas go
  up in the front rows, puddles gather in the low spots of the track and shoes kick up spray.
- **Crowd.** The nearest fans have animated faces, scarves, hats and team colours. They follow
  the athletes, clap, jump and turn towards the camera. At night, lights ripple through the
  crowd. Whole sections lift cards together for a new record or the winning nation's flag.
- **Water.** Light plays across the pool floor. The surface catches the roof lamps and changes
  colour as evening draws in. Finned floats spin on the lane ropes as waves pass.
- **Athletes.** Each body is sculpted from signed-distance shapes into one continuous skinned
  mesh, so knees, elbows and shoulders bend as one surface. Heads have full cheeks, a button nose
  and blush. National jerseys carry team artwork, crests and back lettering. Kit edges (hems, armholes, sock tops, chest patterns) are drawn per pixel, so they
  print as crisp lines at any distance. Hands have four jointed fingers, a thumb and nails, and
  close into a fist or a grip.
- **Faces.** Eyes, brows and mouth are painted live in the head's shader, so they stay sharp at
  any size: irises with striations and glints, lashes and lid creases, a mouth that opens onto
  teeth and tongue. Every feature runs on a spring: blinks (now and then a double), saccades and a
  gaze that leads the head, lids that follow the eyes, a jaw that works with effort and pants after
  a race.
- **Animation.** The planted foot stays in place on the track as the runner passes over it,
  then rolls onto the toe. The board finder uses the same foot contact as the jump animation.
  Swimmers hear the same beat that judges their stroke. Divers rotate about their centre of mass.
- **Sound.** Synthesised footsteps, splashes, applause and camera shutters share a stereo mix
  with the house band. A 32-bar trumpet theme opens the meet. The two venues have different
  reflections, and local players get separate timing cues.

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
- **Interface.** Slanted bars, hard ink shadows, event tickets and a player pass in menus;
  scorebug, lamp clock, LED meters, lower thirds and a results board in events. Every pictogram and
  icon is drawn for the game; there is no emoji.

The full art and design notes are in the [game README](games/podium-party/README.md).

## Repository layout

```
games/podium-party/     The game: source, dev pages, build scripts and its own README
  src/engine/           Rendering look (lens, print pass, toon, turf and kit materials) and the single
                        entry to the engine
  src/characters/       Sculpted, skinned athletes (SDF bodies, heads and hands), built with a
                        small geometry kit of their own and bridged into Babylon.js
  src/anim/             Pose blending, procedural and key-framed clips, two-bone IK
  src/world/            Stadium, turf, crowd, aquatics hall with the diving tower, sky, weather, lighting moods
  src/events/           The fourteen events and the Half-time Show
  src/game/             Game flow, rivals, crowd hype, coach's notes, commentary, saves
  src/ui/               Screens, HUD, design system (styles.css), pictograms and icons
  src/text/             The translator and the ten languages
  desktop/              The Windows game and its link to Steam
  docs/steam/           The handoff, the progress record, the store page and the launch notes
  tools/, tests/        The checks, and the tools that take these pictures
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
- With the dev server running, use `node tools/readme-shots.mjs --dpr 1` from
  `games/podium-party` to capture the gallery at 1920×1080. Add `--only sprint,dive` for a subset.
  The [game README](games/podium-party/README.md#the-highlight-reel) explains how to capture the two multiplayer pictures.
  Set `CHROME` to the path of your Chromium executable if needed.
- Run `npm run typecheck` and `npm run build` before opening a pull request. The
  [game README](games/podium-party/README.md#verification) lists the browser and motion checks.

## Roadmap and known limitations

- The audio mix has automated checks for timing, level and stereo placement. Listening tests on
  speakers and headphones are still needed.
- Difficulty and coach's-note thresholds have been tuned with an automated player and need human
  playtesting.
- In field events and diving, rivals' attempts are mostly simulated; one or two rivals per round appear
  live and can be fast-forwarded.
- No real graphics card, pad or Steam account has met the game yet: see the [handoff](games/podium-party/docs/steam/HANDOFF.md).
- Local play only; there is no online multiplayer.
- The game lowers its own resolution when frames run slow. On weaker GPUs you can also lower
  *Settings → Resolution* or turn off shadows and ink outlines.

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
