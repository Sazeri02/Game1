# The trailer

52 seconds. Play from the first frame, no logos until the last four seconds, and it must work with the
sound off: people give a trailer less than ten seconds, and many never unmute it.

- **Format for Steam:** 1920×1080, 60 fps, H.264 at 20 Mbps, AAC stereo at 48 kHz, .mp4. The clips are all this already.
- **Category:** *Gameplay*, and first in the list.
- **Thumbnail:** `screenshots/03-face-first.jpg`. Steam asks for a frame without text; it is the one that makes people press play.
- **Music:** the game's own theme, one tune from start to finish. The clips have every sound in them except the
  band, so the crowd, the gun and the clatter are already in step with the picture.
- **Words on screen:** five cards, cream on ink, in the game's own lettering, each under a second and a half.
  No review quotes, awards or prices: Steam does not allow them.

| Time | Clip | What we see | Sound | Card |
|---|---|---|---|---|
| 0:00 | `a-gun` | Set. The gun. Eight runners leave, and we are one of them | Silence, then the gun, then the band on the first stride | |
| 0:03 | `b-hurdles` | Three strides and up, three strides and up, PERFECT climbing | Footfalls land on the beat of the tune | |
| 0:07 | `c-clatter` | The same runner meets the same barrier | The band drops out for the crash. Crowd: "ooh" | HIT THE BEAT |
| 0:10 | `c-face-first` | Too much lean. Face down at thirty metres | One held note | …OR DON'T |
| 0:12 | `d-red-flag` | Straight through the long jump. Red flag. The Retake slate drops | Whistle. The band stops dead | |
| 0:16 | `e-retake-jump` | The same jump, right this time | Band back in, an octave up | SPEND THE CROWD ON A RETAKE |
| 0:20 | `f-showtime` | Night. Five bands light, the stand turns its cards over: SHOWTIME | The big chorus | OR ON SHOWTIME |
| 0:25 | `g-pool` | Off the blocks and into the water | Splash on the beat | |
| 0:27 | `h-dive` | Three and a half somersaults, no splash | Air, then a click of water | |
| 0:30 | `j-vault` | The pole bends double and lets go | | |
| 0:32 | `k-hammer` | Three turns and gone | | |
| 0:34 | `l-javelin` | The throw | | |
| 0:35 | `m-archery` | Ten | | FOURTEEN EVENTS |
| 0:37 | `q-party`, `r-halftime` | Four players, one straight, shoulder to shoulder; then the same four in mascot heads, going over | Crowd at its loudest | ONE TO FOUR PLAYERS |
| 0:41 | `i-flop` | The dive again, by somebody else. 3.0, 3.0, 3.5 | The band stumbles | |
| 0:44 | `o-replay` | The replay, ringed in chalk by the booth | Ray and Babs | |
| 0:46 | `p-podium` | Gold, confetti | Last chord | |
| 0:48 | `z-title` | The title | One rimshot | *Podium Party. Wishlist now* (the button is under the video: say it once) |

`node tools/roughcut.mjs` makes `clips/rough-cut.mp4`: it puts the clips in this order against the theme, to judge the pace. It is a sketch for
whoever edits the real one, not the trailer.

## What has to change before it goes up

- The quick run from 0:25 to 0:37 has five spare clips to choose from: the high jump, the trampoline, the clays, the
  weights and the rain (`j-high-jump`, `j-trampoline`, `j-clays`, `j-lift`, `n-rain`).
- An editor should cut it. The order, the clips and the timing are here; the joins, the cards and the last ten per
  cent of the sound are a day's work for somebody who does this for a living, and it shows.

## Taking the clips again

```bash
npm run build:test
```

```bash
GAME_URL=http://127.0.0.1:4301 node tools/capture.mjs --clips
```

with the test build being served (`node tools/serve.mjs dist-test --port 4301`). Every shot is listed in `tools/lib/shots.mjs`:
the event, the light, the luck and the moment. The same list gives the same pictures.
