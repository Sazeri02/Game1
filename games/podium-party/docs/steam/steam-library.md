# Which Steam library, and why

Two were compared in December 2026: `steamworks.js` 0.4.0 and `steamworks-ffi-node` 0.13.0. The game
ships with **steamworks-ffi-node**.

| | steamworks.js 0.4.0 | steamworks-ffi-node 0.13.0 | How it is known |
|---|---|---|---|
| Last release | August 2024 | 2026 | npm |
| Licence | MIT | MIT | read in the packages |
| Known advisories | none | none | OSV |
| Achievements and stats | yes | yes | read in the code |
| **Leaderboards** | **no** | **yes**, with friends and "around me" | read in the code |
| Rich presence | yes | yes | read in the code |
| Overlay opened or closed | a callback | a callback | read in the code; needs a person to see it |
| Deck's floating keyboard | yes | yes | read in the code; needs a person |
| Remote Play Together invitation | no | yes | read in the code; needs a person |
| How it reaches Steam | a compiled Rust module per platform | koffi, a general bridge to C libraries | read |
| Packaging | brings Valve's libraries with it | you add Valve's library from the SDK | packaged and started here |
| With no Steam running | starts, reports failure | starts, reports failure | **ran it** in the packaged Windows and Linux builds |

Leaderboards decided it: the first library has none, and it has been still for two years. The price is
one extra step (copying Valve's library out of the SDK, see `desktop/steampipe/README.md`) and one more
package, koffi.

## If it ever has to change

The game knows nothing of either. It talks to `Services` in `src/platform/services.ts`; the shell answers
from `desktop/steam/`, where `real.mjs` is the only file that names the library. Another one means
rewriting that file and nothing else.

## The overlay

The overlay is known to be unreliable in Electron, because it draws into the process that owns the
window and Electron normally draws from another. So:

- when a build has an app ID, drawing moves into the game's own process (`in-process-gpu`), which is
  what the overlay needs. `"overlay": false` in `desktop/steam.config.json` puts it back;
- nothing depends on it. Leaderboards, honours and the keyboard have their own screens in the game, and
  the invitation says what to do in the Steam client if the overlay does not open;
- when it opens, the game pauses, and when it closes the game waits for Resume.
