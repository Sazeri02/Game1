import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { Save } from "../src/game/save";
import { MemoryStorage, seeded } from "./helpers";
import { Championship } from "../src/game/championship";
import type { EventId } from "../src/game/types";

const KEY = "podium-party-save-v1";
let store: MemoryStorage;
beforeEach(() => {
    store = new MemoryStorage();
    (globalThis as any).localStorage = store;
});

/** The save the game would have after `edit`. */
function saved(edit: (s: Save) => void): Record<string, any> {
    const s = new Save();
    edit(s);
    s.write();
    return JSON.parse(store.getItem(KEY)!);
}

test("a first launch starts from the defaults", () => {
    const s = new Save();
    assert.equal(s.data.version, 2);
    assert.equal(s.data.medals.gold, 0);
    assert.equal(s.data.settings.difficulty, "normal");
});

test("progress survives a reload", () => {
    saved((s) => {
        s.data.medals.gold = 42;
        s.data.profile.name = "Dot";
        s.submitPB("sprint", 9.99);
        s.data.settings.master = 0.3;
    });
    const s = new Save();
    assert.equal(s.data.medals.gold, 42);
    assert.equal(s.data.profile.name, "Dot");
    assert.equal(s.pbs(1).sprint, 9.99);
    assert.equal(s.data.settings.master, 0.3);
});

test("bloopers are collected once each, and names this version does not know are kept but not counted", () => {
    saved((s) => {
        assert.equal(s.sawBlooper("faceplant"), true);
        assert.equal(s.sawBlooper("faceplant"), false);
        assert.equal(s.sawBlooper("towed"), true);
        s.data.bloopers.push("fromTheFuture");
    });
    const s = new Save();
    assert.equal(s.bloopers, 2);
    assert.deepEqual(s.data.bloopers, ["faceplant", "towed", "fromTheFuture"]);
});

test("each seat keeps its own name, look and bests, and the old two-player ones stay where they were", () => {
    saved((s) => {
        for (const seat of [1, 2, 3, 4] as const) {
            s.profile(seat).name = `Seat ${seat}`;
            s.submitPB("longJump", 7 + seat / 10, seat);
        }
    });
    const s = new Save();
    for (const seat of [1, 2, 3, 4] as const) {
        assert.equal(s.profile(seat).name, `Seat ${seat}`);
        assert.equal(s.pbs(seat).longJump, 7 + seat / 10);
    }
});

test("a version 1 save: the old long-course swim seed goes, a player's swim record stays", () => {
    const old = saved((s) => {
        s.data.records.swim = { value: 20.91, name: "World Record", nation: "", date: 0 };
        s.data.medals.silver = 7;
    });
    old.version = 1;
    store.setItem(KEY, JSON.stringify(old));
    let s = new Save();
    assert.equal(s.data.version, 2);
    assert.equal(s.data.medals.silver, 7);
    assert.equal(s.record("swim").value, 19.9);

    old.records.swim = { value: 20.5, name: "Player One", nation: old.profile.nation, date: 5 };
    old.personalBests.swim = 20.5;
    store.setItem(KEY, JSON.stringify(old));
    s = new Save();
    assert.equal(s.record("swim").value, 20.5);
});

test("personal bests and records only improve", () => {
    const s = new Save();
    assert.ok(s.submitPB("sprint", 11));
    assert.ok(!s.submitPB("sprint", 11.5));
    assert.ok(!s.submitPB("sprint", NaN));
    assert.ok(s.submitPB("sprint", 10.5));
    assert.ok(!s.submitRecord("sprint", 9.9, "x", "GBR"));
    assert.ok(s.submitRecord("sprint", 9.5, "x", "GBR"));
    assert.equal(s.record("sprint").value, 9.5);
});

// ---------------------------------------------------------------- damage
const career = () =>
    saved((s) => {
        s.data.medals.gold = 42;
        s.data.profile.name = "Dot";
        s.submitPB("sprint", 9.99);
        s.data.notes.sprint = ["medal"];
    });

test("a cut-off save comes back from the previous copy, and the damaged file is kept", () => {
    const s = new Save();
    s.data.medals.gold = 41;
    s.write();
    s.data.medals.gold = 42;
    s.write();
    const cut = store.getItem(KEY)!.slice(0, -40);
    store.setItem(KEY, cut);
    const back = new Save();
    assert.equal(back.data.medals.gold, 41);
    assert.equal(back.notice?.kind, "recovered");
    assert.ok([...store.map.values()].includes(cut), "the damaged text is still there");
    back.data.medals.gold++;
    back.write();
    assert.ok([...store.map.values()].includes(cut), "and still there after the next write");
    assert.equal(new Save().data.medals.gold, 42);
    assert.equal(new Save().notice, null, "told once");
});

test("with no copy to go back to, the player starts again and is told, and the file is kept", () => {
    const cut = JSON.stringify(career()).slice(0, -40);
    store.clear();
    store.setItem(KEY, cut);
    const s = new Save();
    assert.equal(s.notice?.kind, "lost");
    s.write();
    assert.ok([...store.map.values()].includes(cut));
});

test("a missing main file is recovered too", () => {
    career();
    const s = new Save();
    s.data.medals.gold = 43;
    s.write();
    store.removeItem(KEY);
    assert.equal(new Save().data.medals.gold, 42);
});

test("only what is broken is repaired", () => {
    const c = career();
    store.clear();
    store.setItem(KEY, JSON.stringify({ ...c, records: null, duel: 7, medals: { gold: 42, silver: "many", bronze: -3 }, settings: { ...c.settings, master: 9, difficulty: "impossible" }, personalBests: { sprint: 9.99, teaspoon: 4, hammer: "far" } }));
    const s = new Save();
    assert.equal(s.data.medals.gold, 42);
    assert.deepEqual([s.data.medals.silver, s.data.medals.bronze], [0, 0]);
    assert.deepEqual(s.data.personalBests, { sprint: 9.99 });
    assert.deepEqual(s.data.records, {});
    assert.equal(s.data.settings.master, 1);
    assert.equal(s.data.settings.difficulty, "normal");
    assert.equal(s.data.settings.music, c.settings.music);
    assert.equal(s.data.profile.name, "Dot");
    assert.equal(s.notice?.kind, "repaired");
    assert.ok(s.notice?.kind === "repaired" && s.notice.what.includes("the medal count"));
});

test("a field an older version never wrote is not damage", () => {
    const c = career();
    for (const k of ["rivalry2", "duel", "games", "hints", "tour", "circuit", "personalBests2"]) delete c[k];
    delete c.settings.pauseOnBlur;
    delete c.settings.rain;
    store.clear();
    store.setItem(KEY, JSON.stringify(c));
    const s = new Save();
    assert.equal(s.notice, null);
    assert.equal(s.data.medals.gold, 42);
    assert.equal(s.data.settings.pauseOnBlur, true);
});

test("a save from a newer version is left alone", () => {
    const next = JSON.stringify({ ...career(), version: 99, brandNew: 1 });
    store.clear();
    store.setItem(KEY, next);
    const s = new Save();
    assert.equal(s.notice?.kind, "newer");
    s.data.medals.gold = 1;
    s.write();
    s.submitPB("sprint", 9);
    assert.equal(store.getItem(KEY), next);
});

test("a broken Summer Games checkpoint goes as a whole; a sound one stays", () => {
    const c = career();
    const person = (id: string, isPlayer: boolean) => ({ id, name: id, nation: "GBR", appearance: c.profile.appearance, isPlayer, skill: 0.5 });
    const games = { party: false, difficulty: "normal", events: ["sprint", "swim"], field: [person("player", true), person("a", false)], results: [{ eventId: "sprint", newRecord: false, personalBest: false, rows: [{ id: "player", value: null, display: "DNF", rank: 2 }] }], hype: [0, 1, 2], savedAt: 5 };
    const load = (g: unknown) => {
        store.clear();
        store.setItem(KEY, JSON.stringify({ ...c, games: g }));
        return new Save();
    };
    assert.equal(load(games).data.games?.results.length, 1);
    assert.equal(load(games).notice, null);
    for (const wrong of [7, {}, { ...games, field: [] }, { ...games, field: [person("a", false), person("b", false)] }, { ...games, results: "none" }, { ...games, field: [person("player", true), { ...person("a", false), nation: "ZZZ" }] }]) {
        const s = load(wrong);
        assert.equal(s.data.games, null, JSON.stringify(wrong).slice(0, 60));
        assert.equal(s.data.medals.gold, 42);
    }
});

test("a Summer Games left half-way in beta 0.5 goes on with the nine events it began with", () => {
    const c = career();
    const old: EventId[] = ["sprint", "longJump", "hurdles", "javelin", "swim", "hammer", "poleVault", "dive", "archery"];
    const who = (id: string, isPlayer: boolean) => ({ id, name: id, nation: "GBR", appearance: c.profile.appearance, isPlayer, skill: 0.5 });
    const result = (eventId: EventId) => ({ eventId, newRecord: false, personalBest: false, rows: [{ id: "player", value: 9.9, display: "9.90", rank: 1 }, { id: "a", value: 10, display: "10.00", rank: 2 }] });
    store.setItem(KEY, JSON.stringify({ ...c, games: { party: false, difficulty: "normal", events: old, field: [who("player", true), who("a", false)], results: old.slice(0, 4).map(result), showers: ["javelin", "poleVault"], hype: [0, 1, 2], savedAt: 5 } }));
    const s = new Save();
    assert.equal(s.notice, null);
    const games = new Championship({} as never, s.data.games);
    assert.deepEqual(games.events, old);
    assert.equal(games.next, "swim");
    assert.equal(games.medalTable().find((r) => r.isPlayer)?.gold, 4);
});

test("a full disk is noticed and never damages what is there", () => {
    career();
    const s = new Save();
    store.full = true;
    s.data.medals.gold = 50;
    s.write();
    assert.equal(s.notice?.kind, "unwritable");
    store.full = false;
    assert.equal(new Save().data.medals.gold, 42);
});

test("export and import carry a career across, and keep what was replaced", () => {
    career();
    const file = new Save().exportText();
    store.clear();
    const other = new Save();
    other.data.medals.bronze = 3;
    other.write();
    const got = other.inspect(file);
    assert.ok("data" in got && got.bad.length === 0);
    if ("data" in got) other.adopt(got.data);
    assert.equal(new Save().data.medals.gold, 42);
    assert.ok([...store.map.values()].some((v) => v.includes('"bronze":3')));
    assert.deepEqual(other.inspect("hello"), { error: "unreadable" });
    assert.deepEqual(other.inspect("{}"), { error: "unreadable" });
    assert.deepEqual(other.inspect(JSON.stringify({ podiumParty: "save", data: { ...career(), version: 99 } })), { error: "newer" });
});

test("starting over empties the career, keeps the settings and one copy of what was there", () => {
    career();
    const s = new Save();
    s.data.settings.master = 0.25;
    s.write();
    s.adopt(s.blank());
    const after = new Save().data;
    assert.equal(after.medals.gold, 0);
    assert.deepEqual(after.personalBests, {});
    assert.deepEqual(after.hints, []);
    assert.equal(after.settings.master, 0.25);
    assert.ok([...store.map.values()].some((v) => v.includes('"gold":42')));
});

test("whatever is done to the file, the game gets a save it can use", () => {
    const text = JSON.stringify(career());
    const nonsense = [null, 7, -1, "x", [], {}, true, 1e99, [null], { a: null }];
    seeded(5, () => {
        for (let i = 0; i < 1500; i++) {
            store.clear();
            let bad = text;
            if (i % 3 === 0) bad = text.slice(0, Math.floor(Math.random() * text.length));
            else {
                const v = JSON.parse(text);
                for (let n = 0; n <= i % 4; n++) {
                    let at = v;
                    let keys = Object.keys(at);
                    while (Math.random() < 0.6) {
                        const k = keys[Math.floor(Math.random() * keys.length)];
                        if (typeof at[k] !== "object" || !at[k] || !Object.keys(at[k]).length) break;
                        at = at[k];
                        keys = Object.keys(at);
                    }
                    if (keys.length) at[keys[Math.floor(Math.random() * keys.length)]] = structuredClone(nonsense[Math.floor(Math.random() * nonsense.length)]);
                }
                v.version = 2;
                bad = JSON.stringify(v);
            }
            store.setItem(KEY, bad);
            const s = new Save();
            const d = s.data;
            // what every menu leans on
            assert.ok(typeof d.profile.name === "string" && d.profile.appearance.skin.startsWith("#"));
            assert.ok(d.records && d.notes && d.rivalry && d.tour && d.duel && Array.isArray(d.hints));
            assert.ok(d.honours && !Array.isArray(d.honours) && Object.values(d.honours).every((at) => at >= 0) && Number.isSafeInteger(d.career.events));
            assert.ok(d.settings.master >= 0 && d.settings.master <= 1 && d.circuit.legs.length <= 3);
            assert.ok(Number.isSafeInteger(d.medals.gold) && s.stars >= 0);
            s.record("sprint");
            s.duelTotal;
            s.write();
            assert.deepEqual(new Save().notice, null, `a repaired save is sound from then on: ${bad.slice(0, 300)}`);
        }
    });
});
