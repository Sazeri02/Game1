// Steam itself, through steamworks-ffi-node (see docs/steam/steam-library.md for why that one).
// Loaded only when a build has an app number and Valve's library beside it. Every call answers, and
// none of them throws: a Steam that has gone away must not take a race with it.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { join } from "node:path";

const SORT = { lowest: 1, highest: 2 };
const SHOW = { number: 1, milliseconds: 3 };
const WHICH = { top: 0, around: 1, friends: 2 };
const KEEP_BEST = 1;

/** Asked to start the game, Valve's library says "yes, just a moment" even where there is no Steam to do it. */
function installed() {
    if (process.platform !== "win32") return existsSync(join(homedir(), ".steam/root/steam.sh"));
    try {
        const said = execFileSync("reg", ["query", "HKCU\\Software\\Valve\\Steam", "/v", "SteamExe"], { windowsHide: true, timeout: 3000, stdio: ["ignore", "pipe", "ignore"] }).toString();
        const exe = /REG_SZ\s+(.+)/.exec(said)?.[1].trim();
        return !!exe && existsSync(exe);
    } catch {
        return false;
    }
}

export async function realSteam({ appId, sdk, log, release }) {
    const SDK = createRequire(import.meta.url)("steamworks-ffi-node");
    const api = (SDK.default ?? SDK).getInstance();
    api.setLogger?.({ debug: () => {}, info: () => {}, warn: (...m) => log(`Steam: ${m.join(" ")}`), error: (...m) => log(`Steam: ${m.join(" ")}`) });
    api.setSdkPath(sdk);
    // started from the folder instead of the library: let Steam start it, so the overlay and the cloud are there
    if (release && !installed()) log("Steam: not installed on this computer");
    else if (release && api.restartAppIfNecessary(appId)) {
        log("Steam: starting the game from the library instead");
        return { steam: null, restarting: true };
    }
    if (!api.init({ appId })) {
        log("Steam: not running, or this player does not own the game here; playing without it");
        return { steam: null, restarting: false };
    }
    const attempt = async (what, fallback, fn) => {
        try {
            return await fn();
        } catch (e) {
            log(`Steam: ${what}: ${e.message}`);
            return fallback;
        }
    };
    const now = (what, fallback, fn) => {
        try {
            return fn();
        } catch (e) {
            log(`Steam: ${what}: ${e.message}`);
            return fallback;
        }
    };
    const me = now("who is playing", "", () => String(api.getStatus().steamId ?? ""));
    const boards = new Map();
    const board = async (b) => {
        if (!boards.has(b.name)) {
            const found = await api.leaderboards.findOrCreateLeaderboard(b.name, b.lowest ? SORT.lowest : SORT.highest, b.time ? SHOW.milliseconds : SHOW.number);
            if (!found) return null;
            boards.set(b.name, found.handle);
        }
        return boards.get(b.name);
    };
    const nameOf = (id) => now("a name", "Somebody", () => (id === me ? api.friends.getPersonaName() : api.friends.getFriendPersonaName(id)) || "Somebody");
    /** @type {import("./index.mjs").Steam} */
    const steam = {
        name: "steam",
        player: now("the player's name", "", () => api.friends.getPersonaName()),
        language: now("the language", "english", () => api.getCurrentGameLanguage() || "english"),
        deck: now("the hardware", false, () => api.utils.isRunningOnSteamHardware() > 0),
        unlock: (id) => attempt(`achievement ${id}`, false, async () => {
            if (await api.achievements.isAchievementUnlocked(id)) return true;
            const done = await api.achievements.unlockAchievement(id);
            log(`Steam: achievement ${id}: ${done ? "unlocked" : "refused"}`);
            return done;
        }),
        stat: (id, value) => attempt(`stat ${id}`, false, () => api.stats.setStatInt(id, Math.round(value))),
        presence: (status, tokens) => now("rich presence", undefined, () => {
            if (status === null) return api.richPresence.clearRichPresence();
            for (const [k, v] of Object.entries(tokens)) api.richPresence.setRichPresence(k, v);
            api.richPresence.setRichPresence("steam_display", status);
        }),
        submit: (b, score, details) => attempt(`leaderboard ${b.name}`, null, async () => {
            const at = await board(b);
            const r = at && (await api.leaderboards.uploadScore(at, Math.round(score), KEEP_BEST, details));
            if (!r) return null;
            log(`Steam: leaderboard ${b.name}: ${r.score}, rank ${r.globalRankNew} (was ${r.globalRankPrevious})`);
            return { rank: r.globalRankNew, before: r.globalRankPrevious, improved: r.scoreChanged };
        }),
        scores: (b, which, count) => attempt(`leaderboard ${b.name}`, null, async () => {
            const at = await board(b);
            if (!at) return null;
            const half = Math.floor(count / 2);
            const got = await api.leaderboards.downloadLeaderboardEntries(at, WHICH[which], which === "around" ? -half : 1, which === "around" ? half : count);
            return got.map((e) => ({ rank: e.globalRank, name: nameOf(e.steamId), score: e.score, me: e.steamId === me, details: e.details }));
        }),
        // Steam's floating keyboard types into whatever field has the cursor, like a real one
        keyboard: (r) => now("the keyboard", false, () => api.utils.showFloatingGamepadTextInput(0, r.x, r.y, r.width, r.height)),
        store: (id) => now("the shop", false, () => {
            if (!api.utils.isOverlayEnabled()) return false;
            api.overlay.activateGameOverlayToStore(id, 0);
            return true;
        }),
        invite: () => now("the invitation", false, () => {
            if (!api.utils.isOverlayEnabled()) return false;
            api.overlay.activateGameOverlayRemotePlayTogetherInviteDialog("0");
            return true;
        }),
        onOverlay: (fn) => now("the overlay", undefined, () => {
            api.overlay.onGameOverlayActivated((e) => {
                log(`Steam: overlay ${e.active ? "opened" : "closed"}`);
                fn(!!e.active);
            });
        }),
        tick: () => now("its messages", undefined, () => api.runCallbacks()),
        close: () => now("closing", undefined, () => api.shutdown()),
    };
    log(`Steam: running as app ${appId}${steam.deck ? " on Valve hardware" : ""}, overlay ${now("the overlay", false, () => api.utils.isOverlayEnabled()) ? "available" : "not available yet"}`);
    return { steam, restarting: false };
}
