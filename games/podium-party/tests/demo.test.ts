import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { DEMO_EVENTS, DEMO_ROUNDS, FULL_ONLY, withoutTheRest } from "../scripts/demo.mjs";
import { Save, type SaveData } from "../src/game/save";
import { EVENT_INFOS, EVENT_ORDER } from "../src/game/types";
import { REST, letter } from "../src/game/edition";

const ROUNDS = ["mascotDash", "tugOfWar", "sackRace"];

test("every event and round is either in the demo or left out of it", () => {
    assert.deepEqual([...DEMO_EVENTS, ...DEMO_ROUNDS, ...FULL_ONLY].sort(), [...EVENT_ORDER, ...ROUNDS].sort());
});

test("the demo says which events the full game adds, all of them and in order", () => {
    const missing = EVENT_ORDER.filter((id) => !DEMO_EVENTS.includes(id));
    assert.equal(REST.length, missing.length);
    // "the hurdles" for "110m Hurdles": a word of the name is in it
    missing.forEach((id, i) => assert.ok(EVENT_INFOS[id].name.toLowerCase().split(" ").some((w) => REST[i].toLowerCase().includes(w)), `${REST[i]} for ${EVENT_INFOS[id].name}`));
});

test("leaving the rest out takes the entry, the case, the question and nothing else", () => {
    const out = (code: string) => withoutTheRest(code).replace(/\s+/g, " ").trim();
    assert.equal(out(`const t = { sprint: 1, hurdles: 2, archery: 3, relay: 4 };`), `const t = { sprint: 1, archery: 3, };`);
    assert.equal(out(`const o: EventId[] = ["sprint", "swim", "archery", "dive"];`), `const o: EventId[] = ["sprint", "archery", ];`);
    assert.equal(out(`const other = ["swim", "suit"];`), `const other = ["swim", "suit"];`);
    assert.equal(out(`const b = { splat: { event: "dive", name: "x" }, trip: { event: "sprint", name: "y" } };`), `const b = { trip: { event: "sprint", name: "y" } };`);
    assert.equal(out(`switch (id) { case "sprint": a(); break; case "hammer": case "javelin": b(); break; case "archery": c(); }`), `switch (id) { case "sprint": a(); break; case "archery": c(); }`);
    assert.equal(out(`switch (id) { case "hammer": case "archery": c(); }`), `switch (id) { case "archery": c(); }`);
    assert.equal(out(`const wet = id === "swim" || o.eventId !== "dive" || clip === "swim";`), `const wet = false || true || clip === "swim";`);
});

test("the real tables come through it still readable", () => {
    for (const f of ["types", "bloopers", "commentary", "notes", "warmup", "achievements", "circuitRules", "playlist"]) {
        const code = readFileSync(`src/game/${f}.ts`, "utf8");
        const left = withoutTheRest(code);
        assert.ok(left.length < code.length, f);
        // it parses, and doing it again finds nothing more to do
        assert.equal(withoutTheRest(left), left, f);
    }
});

test("the form is what was answered and no more", () => {
    assert.equal(letter([null, null, null], "  "), "Podium Party demo test");
    assert.equal(letter(["Loved it", null, "Too easy"], " more of it "), "Podium Party demo test\nHow was it? Loved it\nWorst bit? Too easy\nAnything else? more of it");
    assert.ok(letter([null, null, null], "x".repeat(5000)).length < 450);
});

/** A drawer of slots in memory. */
const drawer = (slots: Record<string, string>) => {
    const map = new Map(Object.entries(slots));
    return { map, read: (s: string) => map.get(s) ?? null, write: (s: string, t: string) => (map.set(s, t), true), remove: (s: string) => void map.delete(s), slots: () => [...map.keys()] };
};

test("a demo save is offered to the full game once there is something in it", () => {
    assert.equal(new Save(drawer({})).fromDemo(), null);
    const played = new Save(drawer({})).data as SaveData;
    played.profile.name = "Ada";
    assert.equal(new Save(drawer({ "podium-party-save-demo-v1": JSON.stringify(played) })).fromDemo(), null, "opened and closed");
    played.career.events = 6;
    played.medals.gold = 2;
    played.personalBests.archery = 55;
    played.championships.won = 1;
    const got = new Save(drawer({ "podium-party-save-demo-v1": JSON.stringify(played) })).fromDemo()!;
    assert.equal(got.profile.name, "Ada");
    assert.equal(got.medals.gold, 2);
    assert.equal(got.personalBests.archery, 55);
    assert.equal(got.championships.won, 0, "a short Games makes no champion");
    assert.equal(new Save(drawer({ "podium-party-save-demo-v1": "half a sa" })).fromDemo(), null);
});
