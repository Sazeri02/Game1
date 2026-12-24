# What to type into Steamworks

Written by `tools/steamfiles.mjs` from the game's own data. Do not edit it here: change the game and
run `npm run steam:files`.

## Achievements (38)

*Steamworks Settings → Stats & Achievements → Achievements.* Set by: client. None is hidden. The two
pictures for each are in `docs/steam/achievements/`: `ID.png` and `ID-locked.png`. The names and
descriptions can also be uploaded in one go, in all eleven languages, once the ids exist: Valve's guide
asks for a table like `achievements.csv`, and older pages for `achievements.vdf`. Download what
Steamworks has first, and if its top row is not the one in `achievements.csv`, tell me what it says.

| API name | Name | Description | First hour |
|---|---|---|---|
| `FIRST_EVENT` | On Your Marks | Finish an event | yes |
| `FIRST_MEDAL` | Room on the Mantelpiece | Win a medal of any colour | yes |
| `FIRST_GOLD` | The Top Step | Win a gold medal | yes |
| `SHOWTIME` | It’s Showtime | Light all five bands and call SHOWTIME | yes |
| `PERSONAL_BEST` | Better Than Yesterday | Beat your own best | yes |
| `COACH_STAR` | Teacher’s Pet | Earn a star from the coach | yes |
| `WARM_UP` | Properly Warm | Get through a warm-up without a wobble | yes |
| `PARTY` | Sofa So Good | Finish an event with a second player | yes |
| `NO_MARK` | Well, You Were There | Finish an event with nothing to show for it | yes |
| `LAST` | Somebody Has To | Come last | yes |
| `BLOOPER` | One for the Christmas Tape | Get something wrong in a way they will want to see again | yes |
| `KIT` | Kitted Out | Dress your athlete the way you like | yes |
| `RECORD` | Stop the Presses | Break a game record |  |
| `ALL_EVENTS` | The Whole Programme | Set a mark in every event |  |
| `THREE_STARS` | Star Pupil | Earn all three of the coach’s stars in one event |  |
| `RAIN_GOLD` | Bring a Coat | Win gold in the rain |  |
| `CLOSE` | By a Vest | Win a race by three hundredths or less |  |
| `SHOWBOAT` | Unnecessary But Lovely | Play to the crowd in the 100m and win it anyway |  |
| `REACTION` | Quick Off the Mark | Leave the blocks within 0.140 s of the gun |  |
| `CLEAN_HURDLES` | Not a Rattle | Win the hurdles without touching one |  |
| `RIP` | Barely a Ripple | Enter the water without a splash |  |
| `SIX_METRES` | Six Metres of Nothing | Clear 6.00 m in the pole vault |  |
| `INNER_TENS` | Ten, Ten, Ten | Shoot three inner 10s in one final |  |
| `EXTRA_TURN` | One More for Luck | Risk an extra turn in the hammer and still set a mark |  |
| `HIGH_JUMP` | Backwards, in Public | Clear 2.30 m in the high jump |  |
| `FOUR_ROUND` | Which Way Is Up | Go round four times in one bounce |  |
| `TWO_HUNDRED` | Mind Your Back | Lift 200 kg |  |
| `TWO_FOR_ONE` | Two for One | Break two clays with one shot | yes |
| `GAMES_DONE` | Closing Ceremony | See a Summer Games through to the end |  |
| `GAMES_WON` | Champion of the Games | Finish top of the medal table |  |
| `GAMES_WON_HARD` | Against the Good Ones | Finish top of the medal table on Hard or Legend |  |
| `HAT_TRICK` | Hat-trick | Win three golds in one Summer Games |  |
| `TOUR_WIN` | Grudge Settled | Win a Rival Tour |  |
| `SEASON_DONE` | Still on the Air | See a Season through to the Summer Games |  |
| `SEASON_WON` | The Toast of the Coast | Win the Summer Games at the end of a Season |  |
| `PARCEL` | First Class Post | Open a parcel from a rival |  |
| `CIRCUIT_DONE` | Golden Hour | Finish a Sunset Circuit |  |
| `CIRCUIT_GOLD` | Red Sky at Night | Take the gold award in a Sunset Circuit |  |

## Stats (6)

*Stats & Achievements → Stats.* All of type INT, set by client, increment only, default 0.

| API name | Display name |
|---|---|
| `events_finished` | Events finished |
| `golds` | Gold medals |
| `stars` | Coach’s stars |
| `games_won` | Summer Games won |
| `rivals_stamped` | Rivals beaten on tour |
| `circuit_best` | Best Sunset Circuit |

## Leaderboards (14)

*Stats & Achievements → Leaderboards.* The game makes any that are missing the first time somebody
finishes that event, so nothing has to be typed. To make them by hand, use exactly these. Writes:
client. Reads: everybody. Only marks set without an assist are sent.

| Name | Community name | Sort | Display |
|---|---|---|---|
| `best_sprint` | 100m Dash | Ascending | Milliseconds |
| `best_longJump` | Long Jump | Descending | Numeric (thousandths) |
| `best_hurdles` | 110m Hurdles | Ascending | Milliseconds |
| `best_javelin` | Javelin Throw | Descending | Numeric (thousandths) |
| `best_highJump` | High Jump | Descending | Numeric (thousandths) |
| `best_swim` | 50m Freestyle | Ascending | Milliseconds |
| `best_hammer` | Hammer Throw | Descending | Numeric (thousandths) |
| `best_trampoline` | Trampoline | Descending | Numeric (thousandths) |
| `best_clays` | Clay Shooting | Descending | Numeric (thousandths) |
| `best_poleVault` | Pole Vault | Descending | Numeric (thousandths) |
| `best_dive` | 10m Platform | Descending | Numeric (thousandths) |
| `best_weightlifting` | Weightlifting | Descending | Numeric (thousandths) |
| `best_archery` | Archery | Descending | Numeric (thousandths) |
| `best_relay` | 4×100m Relay | Ascending | Milliseconds |

## Rich presence

*Community → Rich Presence Localization.* Upload `rich-presence.vdf`. All eleven languages are in the one
file; where Steam has a language the game has not, it shows the English.

## Steam Cloud

*Application → Steam Cloud.* Auto-Cloud, so there is no code to it.

| Setting | Value |
|---|---|
| Byte quota per user | 20 MB |
| Files per user | 10 |
| Root | `WinAppDataRoaming` |
| Subdirectory | `Podium Party/saves` |
| Pattern | `save-v1.json` |
| Operating systems | Windows |
| Recursive | no |

The Steam Deck runs the Windows build through Proton, which keeps the same folder, so this covers it.
`Podium Party/machine` (window, resolution, graphics) is left out on purpose: it belongs to one screen.
So are the spare copies in `saves`, which are there to rescue that computer's own file.

## Launch options

*Installation → General.* One, Windows, 64-bit: executable `Podium Party.exe`, no arguments.

## Controller

*Application → Steam Input.* Template: Gamepad. The game reads pads itself and shows the right buttons
for Xbox, PlayStation, Switch and Deck. In the store questionnaire: full controller support, no
launcher, text entry by controller, no text under 12 px at 1280 × 800.

On a Steam Deck that template is the whole layout: sticks, D-pad, A B X Y, L1 R1 L2 R2, Menu and View do what
they say. The game does not need the gyro, the trackpads or the four grips behind, so leave them unbound; a
trackpad set to *Mouse* works the menus if somebody wants it. For *Your Game's Compatibility Review*, what
the reviewer looks for and where it is:

| They look for | In the game |
|---|---|
| Every part of it with the default layout | `devicecheck` plays the whole game on a pad alone |
| The Deck's own buttons in the pictures | L1, not LB, when Steam says this is a Deck and no other pad is plugged in |
| A keyboard when there is something to type | Steam's own, over the athlete's name; the game's own if Steam's does not come |
| 1280 × 800 without setting anything | full screen at first launch, and a picture preset of its own |
| Text that can be read | nothing under 12 px, in any language |
| Sleep and wake | an event that was under way waits, with a word of welcome |

## The demo

On Steam a demo is an app of its own, with its own number, depot and builds, made from the full game's
page: *All Associated Packages, DLC, Demos and Tools → Add Demo*. Put its number in `demoAppId` in
`desktop/steam.config.json`, next to the game's own. `npm run demo` packages it into
`desktop/out/demo-win32-x64`; it is uploaded the same way as the game (`desktop/steampipe/README.md`).

| Setting | Value |
|---|---|
| Launch option | `Podium Party Demo.exe`, Windows, 64-bit, no arguments |
| Achievements | none: it never reports any. What was earned is handed over when the save is carried across |
| Rich presence | the same `rich-presence.vdf` |
| Steam Cloud | root `WinAppDataRoaming`, subdirectory `Podium Party Demo/saves`, pattern `save-demo-v1.json` |
| Shared cloud app ID (on the demo) | the full game's number |

For the save to follow somebody to a second computer, add that same demo path to the **full game's**
Auto-Cloud list as well. Valve says a demo's shared cloud does not sync until the full game is out. On
one computer none of this matters: the full game looks in the demo's folder.

Its marks go on boards of its own, on the demo's own app:

| Name | Community name | Sort | Display |
|---|---|---|---|
| `demo_sprint` | 100m Dash | Ascending | Milliseconds |
| `demo_longJump` | Long Jump | Descending | Numeric (thousandths) |
| `demo_archery` | Archery | Descending | Numeric (thousandths) |
