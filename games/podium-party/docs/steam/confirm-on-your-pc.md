# Confirming Steam on your own PC

One page, about twenty minutes. It needs Windows, the Steam client signed in, this repository, Node 22
and Valve's Steamworks SDK. The first half works today with Valve's public test game (app 480,
"Spacewar"); the second half needs your own app ID.

## Set up

1. Copy `redistributable_bin` from the SDK into `games/podium-party/desktop/steamworks/`.
2. In `games/podium-party`: `npm ci`, then `npm ci --prefix desktop`, then `npm run desktop`.
3. In PowerShell, from the same folder:

```powershell
$env:PODIUM_APP_ID = "480"
"480" | Out-File -Encoding ascii "desktop\out\win32-x64\steam_appid.txt"
& "desktop\out\win32-x64\Podium Party.exe"
```

## With app 480

| # | Do this | It should |
|---|---|---|
| 1 | Watch it start | Open full screen with no white flash. Your Steam status becomes "Spacewar" |
| 2 | Look in Records | Have a "World" tab: that means Steam answered |
| 3 | Start a 100m, press Shift+Tab | Open the overlay and pause the event. Close it: the game waits for Resume |
| 4 | Finish the 100m | Say where your time comes "in the world". Records, World shows it with your Steam name |
| 5 | Two-player party, "Invite from Steam" | Open Steam's invitation. If a friend accepts, their pad joins as a player |
| 6 | Alt+Enter, move the window to your other screen, quit, start again | Come back as a window, in the same place |
| 7 | Unplug the network and start it | Play as normal, without the World tab's times |
| 8 | Exit Steam completely and start it | Play as normal, with no World tab |

Honours will be earned in the game but refused by Steam here, because 480 does not have ours. The log says
so: `%APPDATA%\Podium Party\logs\desktop.log`.

## With your own app ID

Type in what `docs/steam/steamworks.md` lists, publish it, put your ID in place of 480 in both commands.

| # | Do this | It should |
|---|---|---|
| 9 | Finish any event | Pop up "On Your Marks" from Steam |
| 10 | Have a friend look at you during a race | Read "100m Dash", or "Summer Games, event 3 of 9: Long Jump" |
| 11 | Quit. On a second PC (or after deleting `%APPDATA%\Podium Party\saves`), start it from Steam | Have your medals and times, with that screen's own window and graphics settings |
| 12 | On a Steam Deck: change your athlete's name | Bring up Steam's own keyboard, and show Deck buttons everywhere |

**If a step fails**, press *Settings, Game, Copy details* and keep the text with the number of the step.
Overlay only (3 and 5): set `"overlay": false` in `desktop/steam.config.json`, build again, and note
whether the game looks or runs any differently.

Delete `steam_appid.txt` when you are done. It is never uploaded, but it hides the "start me from Steam"
check while it is there.
