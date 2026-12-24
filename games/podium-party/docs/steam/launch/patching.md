# Putting out a fix

For when something is wrong in the build people have paid for. It was rehearsed from start to finish on 24 December 2026, with a
small real fault (in the weightlifting, the word for your last press went before you could read it), on everything but Steam
itself, which needs your account.

| Rehearsed | How it went |
|---|---|
| From a clean checkout to a finished Windows build | **ran it:** 32 seconds, of which 11 fetching packages. It found one real hole: the desktop build's `package-lock.json` was ignored by git, so nobody else could have built it. It is kept now |
| Fix, types, unit tests, new version, new build | **ran it:** 65 seconds |
| Old version → new version → old version, on one player's save | **ran it:** `patchcheck`, 8 checks: marks, honours, settings and name all there each way, and both play on |
| What a player downloads | **ran it:** 22 MB of 307, before Steam compresses it. Nearly all of that is `app.asar`: it is one file, and what follows a change moves along |
| Uploading, and setting it live | **needs a person** |

## Before release day, once

1. On the commit that is sold: `git tag v1.0.0`, and push the tag. A fix starts from there and not from whatever is half done.
2. Keep the folder `desktop/out/win32-x64` and its manifest of that build somewhere safe. It is the way back.
3. In Steamworks make a private branch, `next`, with a password. Every fix goes there first.

## When something is wrong

**First, ten minutes.** Can people play? If not, set the previous build live again (*SteamPipe → Builds*, the older one, default
branch), say so in the forum, and mend it in peace. Going back is safe: the old version reads the new one's save.

Then:

```bash
git switch -c hotfix/1.0.1 v1.0.0
```

1. Make it go wrong on your own computer first. If you cannot, ask for *Copy details* again before changing anything.
2. Write the check that fails. Fix it. Nothing else goes in: no tidying, no other small thing.
3. Put the new number in `package.json` and `desktop/package.json` (and in their lock files: `npm install --package-lock-only` in
   each folder does it), and one line in `CHANGELOG.md`, in words a player would use.
4. Check it:

```bash
npm run check
```

5. Build the two versions with the test hooks in, and put one over the other:

```bash
node desktop/package.mjs --platform linux --channel test --out desktop/out/patch-new
```

```bash
node tools/patchcheck.mjs --from desktop/out/patch-old --to desktop/out/patch-new
```

   (`patch-old` is made the same way from the tag. On Windows, skip this one, and do by hand what it does: play an event in the
   old build, start the new one, look at Records.)

6. Build what is sold:

```bash
npm run desktop
```

7. Upload it ([steampipe](../../../desktop/steampipe/README.md)), set it live on `next`, install it from Steam on a computer that
   is not the one you work on, and play the thing that was broken.
8. Set it live on the default branch. Say so under the report that led to it, and in the announcements if more than a few people
   had it.
9. Bring the fix back to where the work goes on:

```bash
git switch claude/exciting-gates-qwh48j && git cherry-pick hotfix/1.0.1
```

   (or whatever the working branch is called by then), and tag the release `v1.0.1`.

## What not to do

- No fix on a Friday evening, unless people cannot play.
- No change to the save's shape in a hotfix. If it cannot be helped, the version number in the save goes up, and then the old
  build will refuse it: there is no way back, so say that to yourself aloud first.
- No fix that changes anybody's record or clears a leaderboard without saying so where they will see it.
