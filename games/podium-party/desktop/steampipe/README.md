# Uploading a build

You need: your app ID, your depot ID, a Steam account with the "Edit App Metadata" and "Publish App
Changes To Steam" permissions, and Valve's Steamworks SDK (its `sdk/tools/ContentBuilder` has
`steamcmd`). None of the numbers or the account belong in this repository if it is public.

1. Put your app ID in `desktop/steam.config.json`, and in `app_build.vdf` with your depot ID.
   In `depot_windows.vdf`, put the depot ID. Put the version where it says VERSION.
2. From the SDK, copy `redistributable_bin` into `desktop/steamworks/`. That folder is ignored by git:
   Valve's library may be shipped with the game, but not published with its source.
3. `npm run desktop`. It should say "Steam's library: included".
4. Look: `steamcmd +login YOUR_ACCOUNT +run_app_build FULL_PATH/desktop/steampipe/app_build.vdf +quit`
   (with `Preview` at `1` nothing is uploaded).
5. Set `Preview` to `0` and run it again.
6. On the Steamworks site: *SteamPipe → Builds*, and set the new build live on a private branch first.

`desktop/out/manifest-win32-release.json` lists every file with its SHA-256. Building the same commit
twice gives the same list.
