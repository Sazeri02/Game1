// A stand-in for Steam in test builds: it remembers what it is told in a file a check can read, keeps
// a scoreboard with a few made-up names on it, and can pretend its overlay was opened. No release
// build will start it (see build.json).
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const NAMES = ["Marmalade", "Tin Whistle", "Aunt Doreen", "Left Sock", "The Vicar", "Pip"];

export function mockSteam({ root, log }) {
    const file = join(root, "mock-steam.json");
    const seen = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : { achievements: {}, stats: {}, boards: {}, presence: null, keyboard: 0, invites: 0 };
    const keep = () => writeFileSync(file, JSON.stringify(seen, null, 1));
    let overlay = () => {};
    const sorted = (b) => {
        const mine = seen.boards[b.name];
        if (!mine) return [];
        const step = Math.max(1, Math.abs(mine.score) * 0.013);
        const all = NAMES.map((name, i) => ({ name, score: Math.round(mine.score + (i - 2.5) * step), me: false, details: [] }));
        all.push({ name: "Player One", score: mine.score, me: true, details: mine.details });
        all.sort((x, y) => (b.lowest ? x.score - y.score : y.score - x.score));
        return all.map((e, i) => ({ rank: i + 1, ...e }));
    };
    log("Steam: this is the stand-in");
    return {
        name: "mock",
        player: "Player One",
        language: "english",
        deck: process.env.PODIUM_MOCK_DECK === "1",
        unlock: async (id) => ((seen.achievements[id] ??= new Date().toISOString()), keep(), true),
        stat: async (id, value) => ((seen.stats[id] = Math.round(value)), keep(), true),
        presence: (status, tokens) => ((seen.presence = status === null ? null : { status, tokens }), keep()),
        submit: async (b, score, details) => {
            const old = seen.boards[b.name];
            const improved = !old || (b.lowest ? score < old.score : score > old.score);
            const before = old ? sorted(b).find((e) => e.me).rank : 0;
            if (improved) seen.boards[b.name] = { score: Math.round(score), details, lowest: b.lowest, time: b.time };
            keep();
            return { rank: sorted(b).find((e) => e.me).rank, before, improved };
        },
        scores: async (b, which, count) => sorted(b).filter((e) => which !== "friends" || e.me || e.rank % 2).slice(0, count),
        keyboard: () => ((seen.keyboard += 1), keep(), process.env.PODIUM_MOCK_DECK === "1"),
        store: (id) => ((seen.store = id), keep(), true),
        invite: () => ((seen.invites += 1), keep(), true),
        onOverlay: (fn) => (overlay = fn),
        /** For the check: as if Shift and Tab had been pressed. */
        pretend: (open) => overlay(open),
        tick: () => {},
        close: () => {},
    };
}
