import { randomAppearance, rng, type Appearance } from "../characters/appearance";
import { NATIONS, nationByCode } from "./nations";
import { EVENT_INFOS, isBetter, type Difficulty, type EventId } from "./types";

export interface RecordEntry {
    value: number;
    name: string;
    nation: string;
    date: number;
}

export interface SaveData {
    version: number;
    profile: { name: string; nation: string; appearance: Appearance };
    /** Second player for party mode. */
    profile2: { name: string; nation: string; appearance: Appearance };
    settings: { master: number; music: number; sfx: number; difficulty: Difficulty; shadows: boolean; post: boolean; resolution: number; cameraShake: boolean };
    records: Partial<Record<EventId, RecordEntry>>;
    personalBests: Partial<Record<EventId, number>>;
    medals: { gold: number; silver: number; bronze: number };
    championships: { played: number; won: number };
}

const KEY = "podium-party-save-v1";

function defaults(): SaveData {
    const nation = NATIONS[1];
    const app = randomAppearance(rng(Date.now() & 0xffff), nation.kit);
    app.hairStyle = "spiky";
    const nation2 = NATIONS[2];
    const app2 = randomAppearance(rng((Date.now() >> 7) & 0xffff), nation2.kit);
    app2.hairStyle = "ponytail";
    return {
        version: 1,
        profile: { name: "Player One", nation: nation.code, appearance: app },
        profile2: { name: "Player Two", nation: nation2.code, appearance: app2 },
        settings: { master: 0.8, music: 0.55, sfx: 0.9, difficulty: "normal", shadows: true, post: true, resolution: 1, cameraShake: true },
        records: {},
        personalBests: {},
        medals: { gold: 0, silver: 0, bronze: 0 },
        championships: { played: 0, won: 0 },
    };
}

export class Save {
    public data: SaveData;

    constructor() {
        this.data = defaults();
        try {
            const raw = localStorage.getItem(KEY);
            if (raw) {
                const parsed = JSON.parse(raw) as SaveData;
                const d = defaults();
                this.data = {
                    ...d,
                    ...parsed,
                    profile: { ...d.profile, ...parsed.profile, appearance: { ...d.profile.appearance, ...parsed.profile?.appearance } },
                    profile2: { ...d.profile2, ...parsed.profile2, appearance: { ...d.profile2.appearance, ...parsed.profile2?.appearance } },
                    settings: { ...d.settings, ...parsed.settings },
                    medals: { ...d.medals, ...parsed.medals },
                    championships: { ...d.championships, ...parsed.championships },
                };
            }
        } catch {
            // storage unavailable (private mode etc.) - play without persistence
        }
    }

    public write(): void {
        try {
            localStorage.setItem(KEY, JSON.stringify(this.data));
        } catch {
            // ignore
        }
    }

    public get nation() {
        return nationByCode(this.data.profile.nation);
    }

    /** Current game record for an event (seeded with real-world-like marks). */
    public record(id: EventId): RecordEntry {
        return this.data.records[id] ?? { value: EVENT_INFOS[id].record, name: "World Record", nation: "", date: 0 };
    }

    /** Returns true if `value` beat the game record (and stores it). */
    public submitRecord(id: EventId, value: number, name: string, nation: string): boolean {
        const info = EVENT_INFOS[id];
        if (!isBetter(info, value, this.record(id).value)) return false;
        this.data.records[id] = { value, name, nation, date: Date.now() };
        this.write();
        return true;
    }

    public submitPB(id: EventId, value: number): boolean {
        const info = EVENT_INFOS[id];
        const pb = this.data.personalBests[id];
        if (pb !== undefined && !isBetter(info, value, pb)) return false;
        if (!isFinite(value)) return false;
        this.data.personalBests[id] = value;
        this.write();
        return true;
    }
}
