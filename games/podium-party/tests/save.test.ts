import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { Save } from "../src/game/save";
import { MemoryStorage } from "./helpers";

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
