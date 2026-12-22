// Everything the shell knows about Steam goes through here. Three answers are possible: Steam, a
// stand-in for tests, or null, and null is an ordinary answer: the game plays the same without it.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * @typedef {object} Steam
 * @property {"steam" | "mock"} name
 * @property {string} player the player's own Steam name
 * @property {string} language what the game is set to in Steam ("english")
 * @property {boolean} deck running on Valve's own hardware
 * @property {(id: string) => Promise<boolean>} unlock
 * @property {(id: string, value: number) => Promise<boolean>} stat
 * @property {(status: string | null, tokens: Record<string, string>) => void} presence
 * @property {(board: Board, score: number, details: number[]) => Promise<{ rank: number, before: number, improved: boolean } | null>} submit
 * @property {(board: Board, which: "top" | "around" | "friends", count: number) => Promise<Entry[] | null>} scores
 * @property {(rect: { x: number, y: number, width: number, height: number }) => boolean} keyboard
 * @property {() => boolean} invite Remote Play Together
 * @property {(appId: number) => boolean} store opens an app's page in the shop, over the game
 * @property {(fn: (open: boolean) => void) => void} onOverlay
 * @property {() => void} tick
 * @property {() => void} close
 *
 * @typedef {{ name: string, lowest: boolean, time: boolean }} Board
 * @typedef {{ rank: number, name: string, score: number, me: boolean, details: number[] }} Entry
 */

/** The numbers Valve gives out. 0 is "not yet": the build runs without Steam. */
export function steamConfig(dir) {
    const file = join(dir, "steam.config.json");
    const c = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
    return { appId: Number(process.env.PODIUM_APP_ID ?? c.appId ?? 0) || 0, fullAppId: Number(process.env.PODIUM_FULL_APP_ID ?? c.fullAppId ?? c.appId ?? 0) || 0, overlay: c.overlay !== false };
}

/**
 * Whether Steam started this game, and if not, asks it to. True: this copy should close, Steam is
 * opening another.
 */
export async function openSteam({ appId, sdk, mock, root, log, release }) {
    if (mock) {
        // (not in a release build at all)
        const { mockSteam } = await import("./mock.mjs");
        return { steam: mockSteam({ root, log }), restarting: false };
    }
    if (!appId) {
        log("Steam: no app number in this build, playing without it");
        return { steam: null, restarting: false };
    }
    if (!sdk) {
        log("Steam: its library is not in this build, playing without it");
        return { steam: null, restarting: false };
    }
    try {
        const { realSteam } = await import("./real.mjs");
        return await realSteam({ appId, sdk, log, release });
    } catch (e) {
        log(`Steam: could not start (${e.message}), playing without it`);
        return { steam: null, restarting: false };
    }
}
