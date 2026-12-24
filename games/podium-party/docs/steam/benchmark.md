# The benchmark, and which computers to run it on

*Settings, Display, "How does it run here?", Benchmark, Start.* Hands off for about two minutes: the game
plays itself through six fixed scenes and times every frame. At the end it saves one file
(`podium-party-benchmark-…json`) and shows a summary. Nothing in it counts towards your career, and
nothing is sent anywhere.

The six scenes are a full house at night in the rain, the pool, the hurdles with SHOWTIME, a replay, a
medal ceremony and four cameras at once. They always use the same luck, so two files can be compared.

## What to run it on

In this order. The first two matter most: they decide what the Low preset has to be.

| Computer | Preset | Window | What we want to see |
|---|---|---|---|
| Steam Deck (the Windows build through Proton) | whatever it picks by itself | full screen, 1280×800 | 60 a second usually, never below 40 |
| A laptop with recent built-in graphics (Intel Iris Xe, AMD 680M or newer) | Low | full screen, 1920×1080 | 60 |
| A desktop with something like a GTX 1050, 1650 or RX 560 | Medium | full screen, 1920×1080 | 60 |
| Something like an RTX 3060 or RX 6600, on a fast screen | Ultra | full screen, 2560×1440 | 120 |
| Anything old you can borrow | whatever it picks | full screen | that it runs, and what it picks |

For each one:

1. Close other games, browsers and recorders. On a laptop, plug it in and choose the best performance mode.
2. Start the game for the **first time** on that computer and note which preset it picks (Settings, Display).
   If it has been run there before, delete `%APPDATA%\Podium Party\machine` first.
3. Run the benchmark on that preset, then once more on the preset in the table if it is a different one.
4. If the summary says exactly 60 (or 120) everywhere, the screen is holding it back. Turn VSync off in
   Settings, **start the game again**, and run it once more.
5. Keep every file. The name has the preset and the size of the picture in it.

If something looks wrong while it runs (a stutter, a scene that seems out of place, a fan that takes off),
write down which scene. `Esc` stops it.

## What is in the file

* `machine`: the graphics chip as the driver names it, processors, memory, screen, and how many seconds
  passed before the title could be seen.
* `picture`: the preset and everything it is made of, and the size the picture was really drawn at.
* `scenes`: for each, frames a second (`fps`), the slowest hundredth (`low1`), the usual and the rarely
  exceeded times (`median`, `p95`, `p99`, in ms), the `longest` frame, how many took more than 50 ms
  (`over50`), and how much of a frame was the game's own script and the graphics chip.
* `hitches`: the twelve longest frames, with the scene and the second they happened in.
* `trials`: one picture of the title at each preset, waiting for the chip to finish. It is what the first
  launch goes by, so these numbers next to `scenes` say whether it picks well.

No name, no account, no save data.
