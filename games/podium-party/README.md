# Podium Party — Summer Games

![Off the blocks in the rain](../../docs/screenshots/cover.jpg)

Run the 100 m, clear the hurdles and chase your best jump in a summer sports broadcast inspired by
1970s print. The meet spans fourteen events, two venues and a cast of twelve rivals. Play solo, or
with up to four of you on one screen.

**The Season** is ten weeks on the air with Ray and Babs, a sponsor with conditions and a rival to
fall out with, ending at the Summer Games if you are invited. **Sunset Circuit** is a daily solo
challenge: three events and one odd rule, the same for everybody, new at midnight UTC.

| Today's route | Quick Play |
| --- | --- |
| ![Choosing a target in Sunset Circuit](../../docs/screenshots/sunset-circuit.jpg) | ![Event posters, a lucky dip and a choice of light and weather](../../docs/screenshots/quick-play.jpg) |

The game uses the Babylon.js source in this repository. Its athletes, venues, animation, crowd
displays and music are generated in the browser. The printed programme and the broadcast share
a five-colour stripe, from the lettering on the title screen to the running lights on the HUD.

## The fourteen events

| | |
| --- | --- |
| ![The sprint stride ribbon](../../docs/screenshots/sprint-stride.jpg) | ![Clearing the hurdles](../../docs/screenshots/hurdles.jpg) |
| ![The long jumper in flight](../../docs/screenshots/longjump-legs-out.jpg) | ![Javelin run-up](../../docs/screenshots/javelin-run-up.jpg) |
| ![The hammer turn](../../docs/screenshots/hammer.jpg) | ![Front crawl between the lane ropes](../../docs/screenshots/gallery-swim.jpg) |
| ![Somersault from the ten-metre platform](../../docs/screenshots/diving.jpg) | ![The archery target](../../docs/screenshots/archery.jpg) |
| ![Over the bar in the pole vault](../../docs/screenshots/pole-vault.jpg) | ![The pole bent double under the vaulter](../../docs/screenshots/vault-bend.jpg) |
| ![Backwards over the bar in the high jump](../../docs/screenshots/high-jump.jpg) | ![Three trampolines at sunset](docs/steam/store/screenshots/12-trampoline.jpg) |
| ![Overhead, and held](../../docs/screenshots/weightlifting.jpg) | ![Two clays about to cross](../../docs/screenshots/clay-shooting.jpg) |

The [high jump](docs/steam/events/highJump.jpg), the [trampoline](docs/steam/events/trampoline.jpg), the
[weightlifting](docs/steam/events/weightlifting.jpg) and the [clay shooting](docs/steam/events/clays.jpg) each have a
page of pictures, the mishaps included.

These 1920×1080 screenshots come from the running game. See [Verification](#verification) for
the capture command.

## Quick start

```bash
cd games/podium-party
npm install
npm run dev          # http://localhost:5173
```

```bash
npm run build        # release bundle in dist/ (no test hooks)
npm run preview      # serve the release bundle on this computer
npm run build:test   # the same game with the test hooks and URL flags, in dist-test/
npm run playtest     # build that and serve it to the room, with the playtest log on
```

```bash
npm test             # unit tests and the motion check, under a second
npm run check        # everything: types, tests, builds, scans and every browser harness
npm run check -- --quick     # only what needs no browser
npm run check -- --only savecheck,partycheck
```

`npm run check` starts and stops its own servers, prints one table and exits non-zero if anything
failed; each step's output is kept in `tools/out/check/`. The development server listens on this
computer only. Use `npm run playtest` to put the game in front of other people.

```bash
npm ci --prefix desktop      # once: Electron and the Steam library
npm run desktop              # the Windows build, in desktop/out/win32-x64/
npm run desktop:check        # package it for this computer, play it, close it, open it again (Linux)
```

```bash
npm run demo                 # the demo, packaged for Windows, in desktop/out/demo-win32-x64/
npm run build:demo           # only its web build, in dist-demo/
```

`npm run dev`/`build` first run `scripts/prepare-engine.mjs`, which uses the repository's own
`packages/dev/buildTools` to generate Babylon's shader modules (`.fx` → `.ts`, git-ignored).
Use Node.js 20.19+ on the 20.x line or Node.js 22.12+.

## Controls

| | Keyboard | Gamepad | Touch |
|---|---|---|---|
| Alternate feet or swim strokes on the beat | `←` `→` (or `A` `D`, `J` `K`) alternately | `A` `B` / triggers | on-screen L / R |
| Action (lean, jump, throw, release, dive, breathe) | `Space` | `X` / `Y` | on-screen ACTION |
| Pole vault: name a height, then invert and fly | `←` / `→` lower or raise, `Space` sets it; `Space`, `Space` on the pole | `A` / `B`, `X` | L / R, SET, ACTION |
| Diving: spring, tuck, open | hold / let go `Space` | hold / let go `X` | hold / let go ACTION |
| Diving: half twist (when stretched out) | `←` / `→` | `A` / `B` | on-screen L / R |
| Diving: Dive Sheet (before each round) | `←` / `→` pick, `↑` half twist (party: `S` / `↓`), `Space` declare | `A` / `B`, d-pad for the twist, `X` | L / R / ½ TWIST / DECLARE |
| Archery: sight windage (before the draw) | hold `←` / `→` | `A` / `B` | hold L / R |
| Call a banked SHOWTIME | `Shift` (party: each half of the keyboard has a `Shift`) | Select / stick click (each pad calls its own player's) | tap the hype stripe |
| Aim (archery) | arrow keys, or hold-and-drag the mouse | left stick | drag |
| Menus | arrows + `Enter`, `Esc` back | d-pad + `A`, `B` back | tap |
| Showboat (100 m, when clear late) | hold `Space` | hold `X` | hold ACTION |
| Practice rep: again / done | `Space` / `→` (or `Enter`) | `X` / `B` | AGAIN / DONE |
| Celebrate (top three in a race) | `←` / `→` / `Space` | `A` / `B` / `X` | L / R / ACTION |
| Pause | `Esc` / `P` | Start | pause button |

Those are the keys and buttons as they come. *Settings → Controls* changes any of them, for each player
and for each half of a shared keyboard, and warns before one is taken from another job. Every prompt
prints the button in your hand: key caps, or Xbox, PlayStation, Switch and Deck glyphs. A mouse alone
works every menu, and moving it during an event brings up a pause button.

## Two, three or four of you

*Quick Play*, the *Summer Games* and *Party night* all take up to four players on one screen. A join screen
seats whoever presses first, on any mix of pads and the two halves of one keyboard (`A` `D` + `W`, and
`←` `→` + `↑`), so four people need at least two pads.

* **Who is who.** Each seat has a colour, a shape and a number: a red disc, a blue triangle, a teal square and
  a yellow diamond. They are on the bib, the swim cap, the lane chip, the prompts and the crowd stripe, so
  the four can be told apart in shadow and without colour. Everybody's look is edited in *My Athlete*.
* **Races are side by side.** The 100 m, the hurdles and the 50 m freestyle put all of you in neighbouring lanes. In the
  relay you are one team, a leg each and both hands on every baton, or on opposite sides. The booth calls a
  close finish to the hundredth.
* **Field events and archery take turns.** Every run-up, take-off, throw and arrow answers only to the player who is up.
  The others cheer, boo and rattle, and predict the mark before it lands: the best caller scores.
* **A stripe each.** What you earn from the crowd, you spend: on your own SHOWTIME, or on your own Retake.
* **The evening keeps score**, across events and rematches: three points for each friend you beat, one to three for a medal,
  two for the best calls from the sofa.

**The Half-time Show** is three silly half-minutes with nothing at stake but points: the *Mascot Dash* (you, in a foam
head you cannot see out of), the *Tug of War* over a paddling pool, and the *Sack Race*. It turns up in a
party night, or on its own from Quick Play when there are two or more of you.

**Party night** is a whole evening with nobody having to choose anything: seven events and the show, drawn so
that races and turns alternate and tonight is not last night again. It takes about three quarters of an hour, the last event counts
double, and it ends on a rostrum with a wooden spoon, the highlights and a final table. *Draw again* if
you do not like the look of it. (`src/game/playlist.ts`, `src/game/partyNight.ts`, `src/events/halftime/`.)

## Art direction

The meet follows a summer day on the waterfront. The posters, national kits and live timing
graphics share a five-colour stripe. At night the roof lights pick out the stands and two
opposing lights draw warm and blue edges on the athletes. The sky, crowd, pool reflections,
ambient sound and music follow the same clock.

| | |
|---|---|
| **Palette** | Ink `#1f1a2e`, paper `#f6eedc`, and the stripe: vermilion `#e4472f`, tangerine `#f2913a`, butter `#f5c54a`, teal `#2a9d8f`, cobalt `#2f58b8`. Defined once in `engine/look.ts` (`PALETTE`) and mirrored as CSS tokens. |
| **Lens** | `engine/lens.ts` runs before the print pass on a half-float copy of the scene. It darkens creases and contact points (ambient occlusion), traces reflections through the depth buffer on wet or polished floors, softens the stands behind live play and focuses tightly on portraits, blurs with the camera's own movement while the athletes stay sharp, and adds bloom and shafts of sunlight. The softness of each pixel travels in alpha, so the ink lifts where the picture is out of focus. |
| **Turf** | `world/turf.ts` grows a square of real blades that travels with the camera, with nothing uploaded per frame. Blades share the ground's colour, sun and shadows, bend in the wind, and shrink away at chalk lines and at the edge of the square. |
| **Rain** | `world/weather.ts` draws a downpour in two draw calls: strokes under open sky and little crowns where they land. The lens adds puddles and rings, the front rows raise umbrellas, and shoes kick up spray. |
| **Rendering** | `PrintPass` draws ink lines from a geometry buffer (depth Laplacian for silhouettes, normal creases, near-side only, fading with distance), prints the frame onto paper (whites become stock, blacks become ink), adds grain and an uneven-press vignette. `ToonPlugin` gives a crisp two-tone terminator, a cool violet shade side with 45° halftone dots, and a camera-biased key light for characters so faces stay readable. |
| **Stadium** | A wave canopy and light strips follow the oval above a patterned infield. The finish crew, banners and supporter sections sit in front of a harbour skyline with a lighthouse and a moving wheel. See `world/bowl.ts`, `world/harbour.ts` and `world/venueLights.ts`. |
| **Team kit** | Each national jersey has front and back artwork mapped to the moving body. The flag, lettering and trim move with the athlete. Custom saved patterns keep their own colours. |
| **Sun shade** | `engine/sunShade.ts` renders each venue's architecture once into a sun-space depth map; every toon material samples it, so the roof, the stands and the hall's mullions throw crisp printed shadows (violet, halftoned) over the track, the deck and the athletes. Re-baked when the venue changes. |
| **Crowd** | GPU animation drives the whole crowd. The front rows get individually animated faces, scarves, hats and hand poses. Light sticks travel in waves through both venues. Fans turn their cards into flags, new records and SHOWTIME mosaics. |
| **Aquatics hall** | The vaulted hall has backlit windows, suspended lights and a mural above the pool. The water reflects the roof and catches the lane lights. Moving highlights on the tiles respond to depth and the lighting outside. |
| **Type** | Barlow Condensed heavy italic for display (the slant is speed), Barlow Semi Condensed for text, Doto dot-matrix only for clocks and marks. |
| **Interface** | Menus are the programme: paper cards, slanted bars, hard ink shadows, the stripe tab marking focus, an accreditation pass, event tickets. In-event graphics are broadcast: scorebug, lamp clock, LED segment meters, lower thirds, results board. Screen changes wipe across in the five stripe bands. |
| **Callouts** | One centre slot, one voice at a time. A small director (`Hud._showCallout`) queues and prioritises: starter's lamps (*On your marks / Set / GO*), rubber stamps (*Foul*, *Photo finish*), mark plates (big lamp digits with a tag: *Takes the lead*, *New game record*), place plates (gold / silver / bronze ordinal), programme slates (*Round 2 of 3*). The rainbow hero banner is kept for SHOWTIME alone, so it still means something. |
| **Broadcast layer** | What a TV director paints over the field: target lines on the sand and the grass for the game record, the leader and your best (they flash as an attempt passes them), record-pace and best-pace bands sweeping down the track and the pool, and a running-order chip (your place and the gap that matters) beside the speed meter. Flat, unlit, never inked: they read as graphics, not objects. |
| **Print press** | The print pass also misregisters: a big moment knocks the colour plate a few pixels off the ink plate for a beat (`print.slip`), with an optional paper flash; the press inks unevenly (low-frequency mottle) and the stock has fibre and tooth. Combined with a short hit-stop and an FOV kick, impacts feel like they were printed hard. |
| **Pictograms** | The event pictograms and the interface icons are drawn for this game on one rule (100-unit grid, solid head, 11-unit round-capped limbs) in `ui/icons.ts`. No emoji anywhere. |
| **Athletes** | Chibi athletes sculpted as one continuous skinned body: knees, elbows, hips and shoulders bend as one surface, and builds and heights are real changes to the sculpt. Heads are sculpted too: full cheeks and a soft jaw, a button nose, ears, and blush painted into the skin. The kit is drawn per pixel (`engine/kit.ts`) from signed distances to every garment edge, so hems, armholes, sock tops and the nation's chest pattern print as crisp anti-aliased lines at any distance. Race bibs and ink outlines on top. |
| **Cameras** | Each event has directed shots: lane intros, a low tracking shot that widens with speed, a finish-line long lens, a tracking camera that swings from behind the throw into profile at the apex and tilts down on descent, a follow cam that tracks a dive down the tower and cuts to a low shot on the water for the entry, landing close-ups, and a staged champion shot with the field applauding behind. After a race the finishers turn to the main stand and a raised telephoto from beyond the line catches the winner (or you, celebrating) from the front. |

![Desmond Clarke waves to the camera on the start line](../../docs/screenshots/lane-intros.jpg)

## Game design

* **Rival Tour** lets you pick one rival from the twelve flags. Their two best events open and
  close the series. Choose the middle one from the other eight. Each event has eight competitors,
  so you can lose the gold medal and still win a point by beating your rival. Equal marks or
  two missing marks score no points. Two wins in up to three events earn a stamp, and only a
  higher difficulty replaces it.

* **The Field** — twelve named rivals (The Comet, The Diesel, The Professor, The Mountain, The Showboat,
  The Prodigy, The Veteran, The Fish, The Metronome, The Flyer, The Iceberg, The Smile). Their persona is
  mechanical: per-event aptitude plus *start*, *finish* and *nerve* traits feed the AI, so fast starters
  really do lead early and fade, closers surge, steady throwers foul less, the Prodigy improves over a
  Games and the Showboat celebrates before the line. They are introduced in lane intros, quoted on the
  results board, and you keep a head-to-head record against each.
* **Crowd hype** — the stripe under the scorebug lights up band by band from perfect moments (starts,
  take-offs, boards, releases, turns, strokes, tens) and cools on fouls and crashes. Five bands is
  **SHOWTIME**, and it is banked: the crowd chants and the stripe reads *SHIFT: SHOWTIME* until you call
  it (`Shift`, the pad's Select or a stick click, or a tap on the stripe). It burns all five bands over 8 s:
  wider timing windows, +3 % speed for humans in races and run-ups, +0.25 DD at a dive's take-off, a wider
  archery inner ten and the full fanfare. In a Summer Games, half the hype carries into the next event as
  momentum.
* **Rain** — on a wet track the timing windows are 12 % tighter, hype builds 35 % faster, and the wind
  blows harder on the javelin and the range. Each rival has a feel for the wet (or a dread of it), and the booth has a view.
  A Summer Games forecasts one or two showers, never on the opening event and never back to back;
  Quick Play lets you choose. The pool has a roof.
* **The retake** — hype is also money. After a foul or a bust in the long jump, pole vault, javelin, hammer or
  diving, a clapperboard slate (*Director's call: RETAKE?*) offers a second take for two crowd bands:
  `Space` to roll it again, `→` to keep it, or let the five seconds run out. Once per event per player: in a
  party game each player is offered their own and pays from their own stripe.
  So the risky plays (the hammer's greedy turn, showboating) don't just score: they buy insurance. A retake
  is not offered during SHOWTIME, and its slate warns you when it would spend a banked one. Before the
  slate, the camera cuts to the marshal with the white or red flag up and the reason under it (*toe 3 cm
  over the board*, *released 4° wide of the sector*, *front foot 12 cm over the line*), so you know what
  you would be retaking.

* **The deciding frame** — at the moment that decides your attempt, the picture holds for half a second
  and prints the measure and what to change: centimetres over or short of the board (long jump),
  the block in milliseconds against the beat and the front foot against the line (javelin), the
  release in degrees off the centre line (hammer), the flip and the breakout in seconds early or late
  (swimming), and degrees from vertical at the water, opened early or late (diving). The call is read
  from what you can see: the toe of the take-off shoe, the heels in the sand, the hands entering the
  water. In a party race the measure pops up beside your lane and the race keeps running.
* **Archery, arrow by arrow** — each arrow you loose is followed by the same arrow from every rival; the
  board shows each archer's latest arrow beside the total and the booth sets yours against the best of
  theirs. In a party the players take it in turns, arrow by arrow.
* **Showboating** — clear of the field late in the 100 m, hold action to play to the crowd: big hype,
  but you slow down and the rivals can catch you.
* **Races stay races** — on Easy and Normal, mid-race the solo field is drawn gently towards you (runners
  ahead ease off a touch, runners behind find a little more); the last metres are untouched, so the finish
  is always earned. On Hard and Legend there is no pack drama at all: the rivals' traits decide the race. Named rivals passing you (or being passed) get called by the commentary.
* **Something to beat** — every field attempt is laid out against the game record, the leader and your
  best, drawn on the ground; crossing one gets a call and a crowd reaction. Rival attempts can be
  fast-forwarded (`Space`), so a three-round final keeps moving.
* **Celebrations** — finish in the top three of a race and you get a few seconds on the camera:
  `←`, `→` and `Space` pick a celebration, the crowd cheers and the photographers fire, and a little
  hype carries into the next event. Win, and the stands print your nation's flag.
* **The stadium reacts** — the crowd's card stunts answer the race: SHOWTIME, a new record, the
  winner's flag during the anthem.
* **Coach's notes** — three goals per event (a mark, a technique, a style goal) earn stars once each.
  Earn all three and **Babs's list** opens: three more, for people who have nothing left to prove.
* **Things to earn** — kit, shoes, celebrations, ways for the picture to look, songs, and things for the crowd to
  hold. All of it is for show, except the Legend rivals, who are not. `node tools/unlocks.mjs` lists when each is likely to turn up.
* **Ghosts** — in the sprint, the hurdles and the swim, your own best runs in the next lane; on Steam, a
  friend's can (that half has only been tried against a stand-in for Steam).

## Events

| Event | How it plays |
|---|---|
| **100m Dash** | Lane introductions, *On your marks / Set*. In *set*, **hold `Space` to load the coil** and let go on the gun: a coil in the bright band is worth a stride of drive, sitting full too long rolls you out, letting go early is a flinch, and anything under 0.100 s is recalled (2nd false start = DQ). Then the **stride** (tap on the beat, lean out of the blocks and stand up in the bright band, see below) and a **dip gauge** over the last 15 m: dip on the last stride, not before. Photo-finish slow motion. |
| **110m Hurdles** | Tap on the beat to run. The `1-2-3-UP` pips count your strides between barriers: hold the **3-stride rhythm** for a speed and hype streak. `Space` to jump: hold through the jump and let go over the bar to **skim** it; hold too long and the trail leg drags it down. |
| **Long Jump** | 3 rounds on a 26 m runway. Run on the beat; over the last three strides the **board finder** shows where your foot will strike, and three clean micro-steps give the *penultimate drop*. Plant on the board *and* on a beat (a clean run-up tops out at 11.4 m/s), hold `Space` for the angle (~45°). In the air, alternate `←`/`→` for the **hitch-kick**, then `Space` for **Legs out!** |
| **Pole Vault** | 3 attempts, and before each you **name your own height**: anything above your best so far, up to 6.60 m. Clear it and that is your mark, so each round is a bet on yourself. Run up on the beat and plant with your foot on the tape. On the pole there are two moments: tap when it is **bent double** to swing upside down, and again as it **snaps straight** to fly. Speed, plant, swing and release each add or cost centimetres, and the bar asks only whether the sum was enough. A brush can leave it rattling on its pegs. Equal heights go to whoever knocked fewer bars down. |
| **Javelin** | Run-up on the beat. Between 13 m and 6.5 m from the line, `Space` withdraws the javelin into **crossover steps** (scored on the beat; there is room for four clean ones). Plant the **block**, hold for the release angle (~40°). In flight, `←`/`→` **pitch the nose**: ride the lift band on the aero gauge with the wind vane in mind, don't stall. Rivals fly the lift band too and read the gusts by skill and nerve; the ones scored off camera throw in the same wind. The leader's best flight hangs in the air as a **ghost** with a dotted arc, and a live rival's throw plays back in a **picture-in-picture** box with the mark stamped on it. |
| **Hammer** | Tap at the bottom of each of the first four turns: on the beat is best, and a little off it still helps. Once the meter changes, everything slows down; tap at the top to release, or at the bottom to bank an extra turn. Each of the three optional turns adds speed and hype but narrows the next timing window. The beam on the infield shows whether the throw will stay in bounds. |
| **High Jump** | Three attempts, and you name each height, as in the vault. The stand claps you in: nine claps, a curved run, and a foot on every one, quickening. Ask for quicker claps before you set off and there is more height in it and less time to be right. Jump on the ninth, then the **arch**: hold as your shoulders reach the bar and let go as your hips cross it. The bar says by how many centimetres. |
| **Trampoline** | Everybody at once, ten bounces. Press at the very bottom of the bed and it throws you higher; hold to somersault, and let go when the little figure's feet are in the green. Height is time, and time is another turn: a single is safe, a quadruple is a dare. Steer back to the cross, because the edge has springs in it. Come down badly and that bounce is worth nothing, and the next is a small one. The tenth counts double. |
| **Weightlifting** | Three goes at weights you name yourself. Hands on as they slide to the marks, hold to **pull**, and let go at the line. Then stand up with it, one push for each time the crowd shouts, while the bar tips one way and the other. Hold it still for three white lamps. The heavier it is, the narrower everything gets. |
| **Clay Shooting** | Everybody at once, at the same clays, each with a row of the sky and a colour of their own. Swing a ring in front of the clay and press as it flies in: the sooner, the more it is worth. **Pairs** cross in the middle, where one shot can have both, or miss both. In the **flurry** they do not stop, and the gold ones belong to whoever is quickest. |
| **50m Freestyle** | Short course: two 25 m lengths with a bulkhead at the turn. Dive on the horn, stroke in rhythm with the timing ring, breathe before your oxygen runs out. At the wall, `Space` as the *FLIP* ring lights for a **flip turn**; keep holding to **streamline** and let go to break out as the glide meets your stroke speed. From 10 m out there is **no breathing**: hold it and every stroke surges, so breathe just before the mark. |
| **10m Platform** | On the Dive Sheet, choose Safe (103C), Balanced (105C) or Risky (107C), then add a half twist if you want one. Confirm the sheet, release the button, then hold to load the spring and let go at the top of the ring. Twist while straight. Hold to tuck and release when **OPEN** appears. The cue predicts the entry angle from your current rotation and time to the water. Five judges score each dive. The middle three scores count, multiplied by the difficulty of the dive you performed. A different dive from your declaration caps each judge at 2. |
| **Archery** | 2 ends × 3 arrows at 70 m. Pennants down the range and a ribbon on the bow show the crosswind; before the draw, **hold `←`/`→` to click the sight into the wind** (0.5 m/s clicks). Draw, aim through the scope against breathing sway, release; arrow-cam to the target. **Your heartbeat is the clock:** each lub-dub thumps, inks the edge of the scope and kicks the sight; in the **diastolic lull** after it the ink clears, the arm settles and the crowd hushes. Loose in the lull for an *IN THE LULL* call and hype; loose on the beat and you flinch. The heart quickens the longer you hold. Rivals misread the wind by skill. |
| **4×100m Relay** | Four legs and three exchanges, run on the beat. As the incoming runner reaches the bright band, press to go; press again as the hands meet. Early and the baton is not there yet, late and you have both stopped. Two players can be one team, or the opposition. |

Rivals come from the named cast (see *Game design*); field events show a rival's attempt live each
round (two from round 2: the leader and whoever is closest to you; fast-forwardable), and the cameras cut
away to the rest: a foul or a new lead from anyone gets an **Elsewhere** card and a reaction shot at the
bench, with the rival's own line ("I was waving. That's on you."). A live leaderboard keeps the score. Difficulty: Easy / Normal / Hard, and Legend once
earned.

How strong the rivals are at each setting was measured, event by event, with automated players whose presses are out by about
as much as a person's: 90 ms for somebody on their first evening, 45 for most of us, 20 for somebody practised. On Normal the
first of them should have a medal within three goes at most events, and the second should win about every other time; the third
should beat Legend about as often. `tools/medalline.mjs` works out the numbers and `src/game/medalLine.ts` holds them. Whether
90, 45 and 20 describe real people is for playtests to say.

## The stride (sprint and hurdles)

Mashing is gone. **Your feet are the metronome**: every foot strike is a beat, shown on the *stride
ribbon* sliding in from the right towards the plant line. Tap the opposite key to the last one as a
foot comes down. A clean plant builds momentum; a scuffed, doubled or missed one leaks it, and
mashing is slower than running to the beat. The beat quickens as you accelerate (2.4 to 3.6 steps
per second), so you keep re-finding the groove.

* **Lean** (`Space`, sprint only): hold it out of the blocks to drive hard, then **let go while the
  cursor is in the bright band**. Let go early and you give up acceleration; hold on and you
  pitch onto your face (a faceplant costs about two and a half seconds).
* **Groove**: eight clean plants in a row light the ribbon and add a little top speed.
* **Hurdles**: clearing one resets your footfalls, so you land and find the beat again.

The long jump, pole vault and javelin run-ups use the same stride (`src/events/runup.ts`), and each ends in its own
plant: the long jump's take-off foot and the javelin's *block* step are graded against the beat, and
the long jump adds **Legs out!**, a second press in the flight's slow-mo.

The model lives in `src/events/stride.ts` (pure logic); `npm run simulate:stride` prints how a bot, a
sloppy tapper and a masher fare over 100 m.

### The hurdles' risk play: the skim

Hold the jump key through the flight instead of tapping it and you commit to **skimming** the barrier:
a take-off inside a tight window (0.22 m) turns into a flat, low clearance that gains real ground (about
0.04 s a hurdle), pays the crowd and tapes **SKIMMED IT** on the replay; anything worse and the hurdle
wins (**TOO GREEDY!**, a full crash). `?skim=1` / `?skim=2` make the test bot skim cleanly / greedily.

## Warm-ups

Every intro card has an optional **Warm up first** button (or ↑ / W). It cuts to a close shot of your athlete,
Babs gives the cue from the booth, and a ring asks you to rehearse that event's own verb, once, with nothing at
stake. Each clean rep banks up to 1.6 bands of crowd for the real thing; a miss costs nothing. **Enter** skips it
at any time. In a party game the two athletes warm up side by side, each with their own ring and keys (P1
on `A` `D` `W`, P2 on `←` `→` `↑`), and each banks their own crowd. There is no skip: the drill ends when both
are done, and a partner who sits it out times out after a few seconds.

| Event | Drill | What it rehearses |
| --- | --- | --- |
| 100 m | *Build the cadence* | alternate feet on a beat that keeps speeding up |
| Hurdles | *Three to the hurdle* | three strides, then SPACE, over and over |
| Long jump | *Find the board* | hold, let go in the bright band (the 45° release) |
| Pole vault | *Plant, invert, fly* | tap as the marker crosses a window that keeps moving |
| Javelin | *The throwing arm* | hold, release near 40°; the window wanders |
| Hammer | *The swing* | one tap as the marker crosses a window that keeps moving |
| Swimming | *Stroke, stroke, breathe* | alternate, then SPACE to breathe on every fourth |
| Diving | *Hold the tuck* | hold, let go at the very top |
| Archery | *Settle the breath* | draw, let go on the empty lung |

Each ends with a verdict in the event's voice (*"Hamstrings: informed. Gun: bring it."*, *"Red flag. Practice flag.
Still a flag."*). `?warmup=1` opens the warm-up automatically and `?warmup=bot` lets the test bot play it.

**Practice reps.** In the long jump, pole vault, javelin, swimming and diving the warm-up is the real thing, repeated
in isolation: the decision that costs attempts, played live, stopped on its deciding frame (frozen, with
the measure), then *again* (`Space`) or *done* (`→`). Nothing counts; the crowd keeps a warm-up's worth
for clean reps. In a party each player takes their reps in turn.

| Event | Rep | Stops on |
| --- | --- | --- |
| Long jump | *The last three strides*: the run-in, steering the last three steps onto the board | the take-off: centimetres over or short of the board |
| Pole vault | *Plant, invert, fly*: the whole vault over a friendly bar | the top of the flight: the gap over the bar |
| Javelin | *Crossover and block*: withdraw, cross over on the beat, block on the beat | the release: the block in ms against the beat, the front foot against the line |
| Swimming | *The turn and breakout*: from 7 m out, flip as the ring lights, streamline, come up | the breakout: flip and breakout, each in seconds early or late |
| Diving | *The opening*: the Dive Sheet, the spring, the tuck and the opening | the hands entering the water: degrees from vertical |

## Venue sound and the house band

The stadium and pool share a stereo mix. Each space has its own reflections. The audience swells
at the finish, shutters fire from the press seats, and the pool has a continuous water bed.
In a two-player event, left and right cues help you pick out your own timing. Pausing or entering
a replay also changes what you hear.

The 32-bar theme in `src/core/sunset.ts` opens with a four-note trumpet call. A nylon-string
guitar answers, the brass take the bridge and the band reprises the opening. Night brings in
strings and glass percussion without restarting the tune. Listen for the ferry and crickets between events.
The target picker, a scored attempt and a missed double each have their own short cue.

The sample worker builds reusable sounds off the main thread. If workers are unavailable, the game
can synthesise them locally. See `src/core/acoustics.ts`, `audience.ts`, `foley.ts` and
`sampleBank.ts` for the routing and synthesis.

Every event is played live by a synthesised 1970s broadcast band (`src/core/band.ts`): funk bass, drum
machine, clavinet chops, Leslie organ, brass stabs and a solo line, with a different vamp, tempo and
swing per event. The crowd conducts it: the band plays at a low level at zero hype (archery is a shaker
and an organ) and layers in kick, snare, clav, brass and finally the solo as hype climbs; SHOWTIME and an
inner ten get a brass hit and crash, and the band holds its breath while an archer is at full draw.
Nothing is a recording. `node tools/render-band.mjs <theme>` renders a theme offline at several levels
and writes a spectrogram, so the arrangement can be checked without speakers.

## The booth

Two voices call the Games (`src/game/commentary.ts`). **Ray Dunmore** does the play-by-play: breathless,
statistical, never quiet. **Babs Pryce** is the colour commentator: three silvers at the Games, no bronze, a dry
tongue. Before each event they trade a line ("Eight lanes, one gun, and about ten seconds of everyone's
life." / "Nine if they're any good."); during it Ray calls the race (rivals by nickname) and Babs, now and
then, reacts to what he just said, with an event-specific line when it was a great or a terrible one ("The
hurdle won. The hurdle always wins eventually."). Each voice has its own speaker tag and its own
synthesised mumble (`audio.mumble`: formant-filtered buzzes with a sentence's pitch contour, no speech
samples). In party games the pair trade party banter half the time ("They share a screen and nothing else
today, Babs." / "Elbows off the controller, please. We can see you."), and Babs still reacts.

`node tools/booth.mjs sprint --hq` captures the banter and the reactions.

### Elsewhere

When a rival the cameras didn't stay on fouls or takes the lead, a small **Elsewhere** card and a
reaction shot at the bench (`FieldEvent._cutaways`) give them a voice: each of the twelve rivals has a
line for blowing it. `node tools/cutaway.mjs javelin --hq` captures them.

## The broadcast replay

The Games are a TV broadcast, so your big moments come back as an instant replay
(`src/game/replay.ts`, graphics in `src/ui/replay.ts`). While you play, the recorder keeps a rolling take
of every athlete's pose and the flying props (spear, hammer, your lane's hurdles). Afterwards a
director cuts it: a side-on telephoto for the run, a low close-up as each flagged moment lands, a head-on
cut at the line, an arc around the throw in flight, all slowed to a crawl around the
moments the event marked. A telestrator circles you in chalk and tapes a label on the shoulder:
**ON THE BEAT**, **FLAT-FOOTED**, **LEGS OUT!**, **SOLID BLOCK**, **PERFECT RELEASE**, **OVER THE LINE**,
**CLIPPED IT**, **FACEPLANT**... A faceplant out of the blocks replays instead of the finish, because it is
the better replay. Dives replay from the board to the entry: the camera frames the diver at their own
height as they tumble (**BIG SPRING**, **HALF TWIST**, **RIP ENTRY**, **SMACK!**), and the splash is
re-made at the entry because particles aren't recorded. A swim replays the closing stretch into the wall
(**PAST <rival>**, **FIRST TO THE WALL**), or the gasp that cost you the race (**OUT OF AIR**).
Space / Enter / tap skips; *Settings -> Instant replays* turns it off.

Playback only moves the recorded nodes while the event's script waits, so a replay can never change a
result, and the world is handed back exactly as the attempt left it. Events call
`game.replay.begin(athletes, props)` when the athlete starts to move and `game.replay.mark(label, opts)`
at the moments that matter; `tools/shoot.mjs <event> --bot --rshots 1,3,5` captures frames of the replay.

![The sprint replay with a giant flag in the stands](../../docs/screenshots/replay-finish.jpg)

### The highlight reel

Every replay is also quietly clipped (trimmed, thinned, props cloned) into
`src/game/reel.ts`. After the final event and before the final standings the broadcast signs off with
**Highlights**: the five best moments of your Games (six of a party night), one per event at most, ranked by drama (fouls and
faceplants, lead changes, records and hype all score) and played back in running order, across the
stadium and the pool. The cuts keep the original light, kit and lane numbers. The lane ropes come out for diving.
Press Esc to skip the reel.
*Settings -> Instant replays* off skips it entirely. A Summer Games and a party night have one, so quick
play stays snappy. `node tools/reel.mjs longJump,swim,dive --hq` runs events with the bot and captures it.

These frames come from a four-event local party game, captured at 1280×720. Run
`node tools/gamescheck.mjs --events longJump,swim,poleVault,sprint --hq` to capture the highlights and final table.
The frames appear in `tools/out/games`. The gallery uses `reel-b.jpg` and `final.jpg` as
`highlight-party.jpg` and `party-table.jpg`.

| Two-player replay | Final standings |
| --- | --- |
| ![Local multiplayer highlights](../../docs/screenshots/highlight-party.jpg) | ![The final medal table after four events](../../docs/screenshots/party-table.jpg) |

### Saving one to send to somebody

*Save the replay*, on any results board, and *Save the highlights*, at the end of a Summer Games or a party night,
film it again as it plays and leave a 1280×720 video: an MP4 where the browser can make one, otherwise a WebM. The
broadcast graphics are printed again at the film's own size, with the game's title in the corner and a card
at each end. What is on the screen while it films is the film. `Esc` stops it and keeps nothing. The browser version
puts it with your downloads; the desktop version puts it in *Videos/Podium Party* and offers to show you. Nothing
is uploaded anywhere. (`src/game/film.ts`; `src/game/webm.ts` writes the length into a WebM, which browsers forget to.)

### Filming the game properly

`?capture=1` in the test build turns on capture mode, for trailers and store pictures: a clean picture, eight cameras, slow motion and recording, on
`F2` and `F6` to `F10` (`src/capture.ts`). `node tools/capture.mjs` takes the store's screenshots and clips from
a list, `node tools/capsules.mjs` composes the store's artwork, and both leave their work in `docs/steam/store/`.

## Modes

| Rival Tour | Summer Games |
| --- | --- |
| ![Picking a rival and an event](../../docs/screenshots/rival-tour.jpg) | ![The championship schedule](../../docs/screenshots/summer-games-hub.jpg) |
| ![The supporters in the stands](../../docs/screenshots/supporters.jpg) | ![Podium under the floodlights](../../docs/screenshots/medal-ceremony.jpg) |

* **The Season** — ten weeks, or an evening or two. Each week you choose between meetings with a twist of
  their own (a knockout, pairs, one go each), and play for two things at once: the result and the audience. Sponsors
  make offers with conditions. The rivals remember how you treated them and say so. The best eight are invited to
  the Summer Games. Finish one and there is a harder level to start again on. It saves after every event.
* **Sunset Circuit** — three events, their hours and weather, and one rule of the day (the tape runs fast, the
  picture is the wrong way round, everybody has to wear the heads), all worked out from the date. Choose Bronze (100 points),
  Silver (250) or Gold (500) before each start: your mark must meet the target, and one event can pay double. A miss
  scores nothing. 300 in all is a Bronze circuit, 700 Silver, 1,200 Gold. No two days in a month are alike. There are
  daily and weekly boards on Steam (everybody, around you, friends), a result you can copy as text, and a run of days that forgives
  you one.
* **Rival Tour** — best of three against a rival within the full field. Your best stamp for each
  rival stays on your profile. Leaving a series ends that challenge and preserves your Summer Games checkpoint.
* **Summer Games** — the championship: you meet your seven rivals, then the same field contests all fourteen
  events; top 3 earn medals for their nation's medal table; podium ceremony with medals, rising flags and
  an anthem after each event. Crowd hype carries between events.
* **Quick Play** remembers your choice of Day, Sunset or Night, and Dry or Rain. **Lucky dip** draws the
  event, the hour and the weather. Retry any single event solo
  or as a **party of two to four**. Summer Games advances the lighting as the meet progresses.
* **Party night** — two to four players, seven events and the Half-time Show, about 45 minutes, with a
  running score and an award for everybody at the end.
* **My Athlete** — name, nation (33 nations with drawn flags), skin, 10 hairstyles, hair colour, lashes,
  shoes, accessory (headband / glasses / wristbands), build and height. Kit colours follow your nation.
* **Records** — game records (seeded with real-world marks), personal bests, career medals and the
  coach's-notes star track.
* **Settings** — *Display* (window, resolution, quality, frame cap), *Audio* (separate crowd and booth
  levels), *Controls* (every key and button, vibration), *Accessibility* and *Game*.
* **Accessibility** — kinder timing in three steps, taps instead of holds, a slower game when playing
  alone, less flashing, less movement, larger text, a high-contrast broadcast, sounds in words, mono
  sound, and a timing test that learns how late your screen and speakers are. Help is noted on the
  results, never charged for. No cue is told by colour alone.

Progress (profile, records, PBs, medals, settings) is saved in `localStorage`. Each player's profile keeps
its own personal bests and head-to-heads, and a Summer Games is checkpointed when it begins and after
every result: close the tab and the main menu offers to resume it.

---

## How it's built

```
src/
  engine/       babylon.ts  – the ONLY entry to the engine: deep imports from packages/dev/*/src
                lens.ts     – the broadcast lens: ambient occlusion, wet reflections, depth of field,
                              motion blur, bloom and sun shafts
                look.ts     – PALETTE + PrintPass (ink outlines from the G-buffer, paper grade,
                              press misregistration, mottle and paper fibre)
                kit.ts      – per-pixel kit painting from per-vertex signed distances
                toon.ts     – cel-shading MaterialPlugin: violet shade, halftone, character key light
                sunShade.ts – the venue's baked sun-space depth map, sampled by every toon material
  characters/   sculpt/sdf.ts, surfaceNets.ts – signed-distance sculpting kit and a surface-nets mesher
                sculpt/body.ts – the skinned body (one skin, 17-joint weights, per-vertex kit distances),
                              sculpted hands and feet
                sculpt/spikes.ts (track shoes), teamKit.ts (front and back jersey designs)
                sculpt/head.ts – the sculpted head, shrink-wrapped by a UV sphere
                kit.ts      – scene-free geometry kit on Babylon math: Geo buffers, Part tree, sphere,
                              capsule, torus, cone, box, vertex welding, Bézier and Catmull-Rom curves
                chibiFactory.ts – assembles the athlete as a tree of kit Parts (body, head, face parts,
                              parametric hair, accessories)
                bridge.ts   – kit Parts → Babylon TransformNode/Mesh/VertexData with toon materials
                athlete.ts  – runtime athlete: pose application, face expressions, blinking, look-at,
                              spring hair, squash & stretch, inertial lean, somersaults and twists
                              about a pivot
                rig.ts, appearance.ts, portrait.ts (face and body proportions)
  anim/         pose.ts (pose buffers + analytic two-bone IK), clips.ts (procedural + Catmull-Rom keyed
                clips), locomotion.ts (foot trajectories), animator.ts (crossfade stack + masked overlay layers), spring.ts
  world/        stadium.ts, bowl.ts (stands, roof, gate, banners), infield.ts (field apparatus),
                meetCrew.ts (photographers and marshals), crowd.ts (GPU-animated spectators and card stunts), natatorium.ts
                (the hall), pool.ts (water and caustics, the 10 m diving tower), sky.ts (layered clouds),
                mood.ts, venueLights.ts, harbour.ts (waterfront and wheel), rostrum.ts (medal stage),
                turf.ts (living grass), weather.ts (rain), vaultStand.ts and vaultPole.ts,
                palms.ts, props.ts, layout.ts, geo.ts,
                paint.ts (fonts, stripe, lamp dot-matrix for in-world canvases),
                broadcast.ts (target lines, pace bands)
  events/       stage.ts (coroutine-style scripts), base.ts (what every event shares), fieldBase.ts, trackRace.ts, longJump.ts, poleVault.ts,
                javelin.ts, hammer.ts, swimming.ts, diving.ts, archery.ts, relay.ts and exchange.ts, highJump.ts and barEvent.ts, trampoline.ts and
                bounce.ts, weightlifting.ts and lift.ts, clayShooting.ts and clays.ts, ghost.ts, halftime/ (the show),
                divingFlight.ts, fieldCamera.ts, pulseMeter.ts,
                registry.ts, timing.ts (finish crossings and stroke timing)
  game/         game.ts (loop, slow-motion, hit-stop, fast-forward, venues, flow), attract.ts, ceremony.ts, championship.ts, tour.ts,
                circuit.ts, circuitRules.ts (daily schedule and scoring), season/ (its rules, twists, sponsors and story), unlocks.ts, ghosts.ts, streamers.ts, replay.ts, reel.ts,
                film.ts and webm.ts (replays as video), edition.ts (what only the demo says), playlist.ts and partyNight.ts, evening.ts (the running score),
                rivals.ts (the named cast), hype.ts (crowd hype / SHOWTIME), notes.ts (coach's notes,
                unlocks), nations.ts, save.ts, types.ts
  core/         renderer.ts, pace.ts (steps the resolution down on slow machines), camera.ts, input.ts, audio.ts (Web Audio mix), acoustics.ts, foley.ts, audience.ts,
                sampleBank.ts, samples.worker.ts, samples.ts, synth.ts, coastalSounds.ts, sunset.ts,
                band.ts (the house band), master.ts, fx.ts
  ui/           ui.ts (screen manager, spatial navigation, HUD, callout director), screens.ts, fullGame.ts, feedback.ts and carryOver.ts (the demo), styles.css (design system),
                posters.ts, portrait.ts, icons.ts (pictograms + icons), tone.ts (semantic feedback colours)
```

### The desktop build

`desktop/` wraps the same web build in Electron. The page keeps its sandbox: it has no Node, is served
over the game's own `podium://` scheme under a content security policy, and cannot open a window, leave
for another site or reach the network. What it may ask for (write a save, change the window, talk to
Steam) goes through one small bridge that checks every question.

```
desktop/  main.mjs (the shell)   bridge.cjs (what the page may ask)   page.mjs (the scheme and policy)
          files.mjs (saves on disk, whole or not at all)   films.mjs   window.mjs   log.mjs
          steam/   index.mjs (Steam, a stand-in, or nothing)   real.mjs   mock.mjs
          package.mjs (the build)   steampipe/ (uploading it)   art/ (the icon, from tools/icon.mjs)
src/platform/   index.ts (web or desktop)   services.ts (what a game service can do)   mock.ts   desktop.ts
```

A player's files are in `%APPDATA%\Podium Party`: `saves/` (which Steam Cloud keeps), `machine/` (this
screen's own window and graphics settings, which it does not) and `logs/`. A save exported from the
browser version can be imported in *Settings → Game*.

The game never talks to Steam directly and plays the same without it. See
[why this Steam library](docs/steam/steam-library.md), [what to type into Steamworks](docs/steam/steamworks.md),
[how to upload](desktop/steampipe/README.md) and [the one-page script for a real PC](docs/steam/confirm-on-your-pc.md).

### The demo

Three events (100 m, long jump, archery), one round of the Half-time Show, a daily route of its own, one to
four players, and no limit on how often it is played. It is the same code built with `--mode demo`:

* `scripts/demo.mjs` says what is in it, and takes every table entry, `case` and comparison that names
  another event out of the source before it is bundled. What nothing refers to any more is then left out by
  the bundler. `tools/democheck.mjs --scan` looks for every line of text of the other events in the result.
* It keeps its own save (`podium-party-save-demo-v1`) and, packaged, its own folder and Steam numbers. The
  full game finds that save at its first start and offers to carry it over (`src/ui/carryOver.ts`).
* It ends on `src/ui/fullGame.ts`: what else there is, and a button that opens the store page. From there a
  player may open a short form (`src/ui/feedback.ts`), which shows the whole message before anything is
  done with it. It is sent to the address in `demo.config.json` when they press *Send*; with no address
  there, as now, it can only be copied.
* A new event has to be added to `FULL_ONLY` in `scripts/demo.mjs` and to `REST` in `src/game/edition.ts`.
  `tests/demo.test.ts` fails until it is.

Every build writes `THIRD_PARTY_NOTICES.txt` from what is actually in it; the same list is under
*Settings → Game → Credits*.

### Babylon.js from source

`vite.config.ts` aliases `core/*`, `materials/*`, `loaders/*` to this repo's `packages/dev/*/src`.
Babylon's sources use TC39 decorators, which Vite 8's Oxc transform leaves untouched, so – like the
repo's own `packages/tools/devHost` – a small plugin lowers them with esbuild first. Any change you make
to the engine in `packages/dev` is picked up by the game immediately.

### Characters → Babylon

The body is sculpted, not modelled: `sculptBody()` lays out the torso, neck, arms and legs as smooth
unions of ellipsoids, round cones and rounded boxes in an A-pose (proportions follow the athlete's
height and build), and polygonises the field once with naive surface nets. Vertices get smooth normals from the
field's gradient and are skinned to the 17-joint rig with weights that blend across each joint, so a bent knee or a raised arm stays one surface. Each vertex also
carries signed distances to the kit's edges, which `engine/kit.ts` thresholds per pixel.

The head is a separate SDF (cranium, cheeks and jaw, nose, ears) shrink-wrapped by a UV sphere:
each sphere vertex is moved along its direction onto the surface, which gives clean, even topology.
Blush and a warm nose are painted into the vertex colour, and the lower face's normals are bent
forward and up so faces stay lit.

`buildChibi(appearance)` assembles the rest on `characters/kit.ts`, a scene-free geometry kit built on
Babylon's `Vector3`, `Quaternion` and `Color3`: sculpted hands and shoes, a parametric hair shell with a
scalloped fringe (10 styles), and separate face parts (eyes with glints, happy/closed eye variants,
brows, six mouth shapes) so expressions can be animated. `partsToBabylon()` converts the tree of parts
into Babylon nodes 1:1 (the scene runs right-handed like the authored data; only triangle winding is
flipped), and `Athlete` builds a Babylon skeleton whose bones follow the joint nodes. The kit replaced
Three.js, which the characters were first written in: its generators reproduce the old meshes vertex for
vertex, and the main chunk is about 157 kB smaller without it.

### Animation

Poses are float buffers (Euler per joint + hips offset + IK targets) so blending is cheap. Clips are either
procedural cycles driven by a phase (run, walk, swim — phase advances with distance travelled, so feet don't
slide) or key-framed sequences interpolated with Catmull-Rom splines (throws, celebrations, landings).
A runner’s planted foot stays fixed in track space until the heel rolls off the ground. In flight
the shoe folds back, swings forward and sweeps into the next strike. The same contact model
drives the last three steps on a jump approach. Acceleration drives a damped lean, with the chest
and shoulders following through. The finish judge works out when the chest crosses between frames
and gives credit for a dip only if it happened in time.

Divers rotate about their centre of mass (`Athlete.pivot`), with the straight and tucked poses blended by
how far into the tuck they are.
The animator crossfades states and layers masked overlays (e.g. *carry the javelin* on top of *run*).
Feet and hands are planted with analytic two-bone IK; heads get spring follow-through and look-at;
ponytails swing on springs; landings squash & stretch.

## Debug URL flags

* `?quality=low` — no shadows or ink lines, half resolution
* `?crowd=0` — hide the crowd
* `?warmup=1` / `?warmup=bot` — open each event's warm-up straight away (bot plays it for the screenshots)
* `?bot=1` — an expert bot taps the beat, leans and times jumps; used by the automated playtests.
  `?bot=2` plays both party seats
* `?greed=N` — the bot takes N greedy hammer turns; `?skim=1|2` — the bot skims the hurdles (clean / greedy)
* `?sheet=safe|balanced|risky` and `?twist=0|1` — the Dive Sheet the bot declares; `?retake=1` — the bot
  buys every Director's Retake it is offered
* `?maxdt=0.2` — larger frame-time cap for very slow machines
* `?playtest=1` — a playtest log for sessions with people: each human's deciding frame (the measure
  and the advice), field attempt (round, retake, mark or foul, the marshal's verdict), false start,
  reaction, arrow and event result (with player 1's coaching stats: tumbles, knocks, fouls...), with
  the player and the input used last. It is kept in `localStorage["pp-playtest"]` and echoed to the
  console. The main menu gains *Save playtest log*, which downloads it as JSON (phones too) and offers
  to clear it for the next player; `node tools/playtest-report.mjs <files>` summarises the files
* `?steam=mock` or `?steam=deck` — a stand-in for Steam: honours, leaderboards and the Deck's keyboard
* `?manual=1` — the render loop stops advancing time; tests step it with `__game.advance(seconds)` and
  take screenshots at exact moments (`__screens` exposes every screen)

Dev pages (`dev/`): `lineup.html` renders athletes through the real renderer (`?n=6&view=close`),
`icons.html` shows the pictogram and icon sheet.

## Verification

`npm run check` runs everything below, with its own servers, and prints one table (`-- --quick` skips
the browser). To run pieces by hand, from `games/podium-party`:

```bash
npm run typecheck
npm run build
npm run simulate:stride
npm test
```

Start `npm run dev` in another terminal for the browser checks. They look for Chrome or Chromium on
Linux. Set `CHROME` to a local executable if needed. For a production build, set `GAME_URL` to its
server address. Audio checks and the development line-up use source modules and need the dev server.

| Command | Coverage |
| --- | --- |
| `node tools/controlscheck.mjs` | Player ownership of inputs and turns |
| `node tools/devicecheck.mjs` | A Quick Play, a Summer Games event, a rename and a volume change with only a pad, then with only a keyboard, and no button on screen the player is not holding |
| `node tools/mousecheck.mjs` | The menus with a mouse alone |
| `node tools/glyphshots.mjs` | The prompts for a keyboard and four kinds of pad, checked and photographed |
| `node tools/textcheck.mjs` | No text under 12 px at 1280×800 and nothing printed over anything at five window sizes, through every menu and event |
| `node tools/timingcheck.mjs` | The same recorded presses give the same marks at 30, 60, 120 and 144 frames a second, in every event |
| `node tools/shadercheck.mjs` | No shader is compiled once the curtain is up, in any event, the ceremony or the title |
| `node tools/flashcheck.mjs` | Flashes per second in the brightest moments, counted as WCAG 2.3.1 counts them |
| `node tools/accessshots.mjs`, `node tools/eyeshots.mjs` | Pictures: each accessibility option before and after; each gauge through colour-blind eyes |
| `node tools/desktopcheck.mjs` | The packaged game: starts sandboxed, plays an event with a stand-in for Steam, saves, closes and reopens with everything there; refuses scripts, sites, files and the network; recovers a save torn in half |
| `node tools/democheck.mjs [--scan]` | The demo has nothing of the full game in it; is finished by one to four players; ends on its highlights, the full game and a wishlist button; sends nothing; and hands its save to the full game |
| `node tools/steamfiles.mjs --check` | What Steam is told is what the game does |
| `node tools/firsthour.mjs` | Which honours turn up in a first hour of play |
| `node tools/partycheck.mjs` | One, two, three and four players finish every event, and two to four the Half-time Show |
| `node tools/firstlaunch.mjs` | A newcomer's first evening: title to running in under 30 seconds, and a respectable finish |
| `node tools/patchcheck.mjs --from old --to new` | One build put in over another, and back again, with a player's save in between ([patching](docs/steam/launch/patching.md)) |
| `node tools/filmcheck.mjs [--keep folder]` | A replay and a highlight reel are saved, open as videos, say how long they are, carry the title, and leave the game as it was; `Esc` leaves nothing |
| `node tools/storecheck.mjs` | Every file for the store page is there, at Steam's sizes |
| `node tools/bloopercheck.mjs [name or event] [--shots folder]` | Every way of going wrong happens, makes its noise, gets its line from the booth, goes in the collection and is replayed |
| `node tools/savecheck.mjs` | Checkpoints, profiles and medal standings after a reload |
| `node tools/gamescheck.mjs` | Two-player Summer Games through the highlight reel, lighting cuts and final standings |
| `node --import tsx tools/circuitcheck.mjs` | Every rule of the day, marks, bonuses, rollover and one complete run through both venues with a quit and reload |
| `node tools/seasoncheck.mjs` | A whole Season, played by the bot from the first week to the closing ceremony, with a reload in the middle |
| `node tools/ghostcheck.mjs` | A best is kept, raced against, and sent to the boards with its splits |
| `node tools/eventsheet.mjs <event>` | A page of pictures of an event, as it is played |
| `node tools/langcheck.mjs [--lang all] [--shots folder]` | Every menu and event in a language two fifths longer than English, or in any of the ten: nothing cut off, covered, off the edge, too small, broken in the middle of a word or left in English |
| `node tools/textscan.mjs`, `node tools/strings.mjs --check` | No sentence in the source that skips the translator, and none missing from any language |
| `node tools/reviewsheets.mjs [--take de file.csv]` | Writes the pages a native speaker is given, and puts back what they corrected |
| `node tools/sleepcheck.mjs` | The computer goes to sleep in the middle of an event, and wakes |
| `node tools/tourcheck.mjs` | Rival selection, series, drawn events, stamps, reload and quitting |
| `npx tsx tools/pacecheck.ts` | What the frame-pace governor settles on for ten kinds of machine |
| `node tools/audio-check.mjs` | Timing, stereo placement, gain, mute, night ambience, music transitions and pause |
| `node tools/readme-shots.mjs --dpr 1` | Capture the 1920×1080 gallery in `docs/screenshots` |
| `node tools/shoot.mjs poleVault --bot --hq --time dusk` | Capture one event at chosen moments; add `--rain` for a wet track |

## Known limitations

* Up to four people play on one device. There is no online play: a friend elsewhere needs something like
  Steam Remote Play Together, which has not been tried yet.
* In field events and diving, the camera follows one or two live rivals per round. Other results
  are simulated, with cutaways for fouls and lead changes.
* The automated player and audio renders help tune balance and levels. Timing, readability and sound
  on real devices still need human playtesting. See the
  [playtest and listening checklists](docs/commercial-upgrade.md) in sections 5.1 and 5.2.
* Frame rates have not been measured on a range of real machines yet. *Settings → How does it run here?*
  runs a two-minute benchmark and writes one file ([how to use it](docs/steam/benchmark.md)). Low, Medium,
  High and Ultra are picked by a short measurement at first launch. If frames still run slow for a few seconds,
  the game lowers its own resolution in up to three steps and thins the grass (`core/pace.ts`), and undoes it
  if that made no difference.

## Originality note

Podium Party is an original game in the multi-event sports genre. It does not use the names, logos,
mascots, music or assets of any real games, federation or broadcaster; nations are represented with simplified flags.
