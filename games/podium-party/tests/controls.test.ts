import assert from "node:assert/strict";
import { test } from "node:test";
import { BUTTONS, defaultBindings, reservedButton, reservedKey } from "../src/core/input";
import { keyName, padFamily, padName, PAD_FAMILIES } from "../src/core/keyNames";
import { assign, clash, restore, setOf, unassign, type Place, type SetId } from "../src/game/rebind";
import { Machine, middle, PRESETS, presetOf, settle } from "../src/game/machine";

const at = (set: SetId, button: Place["button"]): Place => ({ set, button });

test("the bindings we ship clash with nobody and use nothing reserved", () => {
    const b = defaultBindings();
    for (const set of ["solo", "left", "right", "pad1", "pad2", "pad3", "pad4"] as SetId[]) {
        for (const button of BUTTONS) {
            for (const code of setOf(b, set)[button]) {
                assert.equal(clash(b, at(set, button), code), null, `${set} ${button} ${code}`);
                assert.ok(typeof code === "string" ? !reservedKey(code) : !reservedButton(code), `${set} ${button} ${code} is reserved`);
            }
        }
    }
});

test("a key somebody is using is swapped, not lost", () => {
    const b = defaultBindings();
    assert.deepEqual(clash(b, at("solo", "action"), "KeyA"), at("solo", "left"));
    assert.ok(assign(b, at("solo", "action"), 0, "KeyA"));
    assert.deepEqual(b.solo.action, ["KeyA", "KeyL"]);
    assert.deepEqual(b.solo.left, ["ArrowLeft", "Space", "KeyJ"]);
});

test("the two halves of a shared keyboard warn each other", () => {
    const b = defaultBindings();
    assert.deepEqual(clash(b, at("left", "right"), "ArrowRight"), at("right", "right"));
    // the same key may aim up and act on half a keyboard: it always has
    assert.equal(clash(b, at("left", "up"), "KeyW"), null);
    // but playing alone nobody else is on the keyboard
    assert.equal(clash(b, at("solo", "down"), "KeyM"), null);
});

test("no job is ever left without a button", () => {
    const b = defaultBindings();
    b.solo.left = ["KeyQ"];
    const before = structuredClone(b);
    // a new box, so there is nothing to give in exchange
    assert.equal(assign(b, at("solo", "right"), 3, "KeyQ"), false);
    assert.deepEqual(b, before);
    assert.equal(unassign(b, at("solo", "left"), 0), false);
    assert.ok(unassign(b, at("solo", "right"), 0));
    assert.deepEqual(b.solo.right, ["KeyD", "KeyK"]);
    // swapping still works: the old button goes the other way
    assert.ok(assign(b, at("solo", "right"), 0, "KeyQ"));
    assert.deepEqual([b.solo.left, b.solo.right], [["KeyD"], ["KeyQ", "KeyK"]]);
});

test("one player's pad is their own business, and can be put back", () => {
    const b = defaultBindings();
    assert.ok(assign(b, at("pad2", "action"), 0, 0));
    assert.deepEqual(b.pads[1].action, [0, 3]);
    assert.deepEqual(b.pads[0], defaultBindings().pads[0]);
    restore(b, "pad2");
    assert.deepEqual(b, defaultBindings());
});

test("the pad is recognised from what the browser calls it", () => {
    const seen: [string, string][] = [
        ["Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 02fd)", "xbox"],
        ["DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)", "playstation"],
        ["Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)", "switch"],
        ["Microsoft X-Box 360 pad 0 (STANDARD GAMEPAD Vendor: 28de Product: 11ff)", "deck"],
        ["8BitDo SN30 Pro", "xbox"],
        ["", "xbox"],
    ];
    for (const [id, family] of seen) assert.equal(padFamily(id), family, id);
    for (const f of PAD_FAMILIES) for (let i = 0; i < 16; i++) assert.ok(padName(f, i).length > 0);
    // Nintendo prints the same place on the pad with another letter
    assert.deepEqual([padName("xbox", 0), padName("switch", 0)], ["A", "B"]);
    assert.deepEqual(["KeyQ", "Digit4", "ArrowLeft", "Space", "Numpad7", "ShiftLeft"].map(keyName), ["Q", "4", "←", "SPACE", "NUM 7", "L-SHIFT"]);
});

class Shelf {
    public readonly map = new Map<string, string>();
    public read = (k: string) => this.map.get(k) ?? null;
    public write = (k: string, v: string) => (this.map.set(k, v), true);
    public keys = () => Array.from(this.map.keys());
    public remove = (k: string) => void this.map.delete(k);
}

test("a machine keeps its own settings, and takes over what an older save knew", () => {
    const shelf = new Shelf();
    const first = new Machine(shelf as any, { resolution: 0.6, shadows: false, post: false });
    assert.ok(first.fresh);
    assert.equal(first.data.preset, "low");
    first.data.displayLag = 45;
    first.data.cap = 60;
    first.write();
    const next = new Machine(shelf as any, { resolution: 1 });
    assert.ok(!next.fresh);
    assert.deepEqual([next.data.displayLag, next.data.cap, next.data.resolution], [45, 60, PRESETS.low.resolution]);
    next.use("high");
    assert.equal(presetOf(next.data), "high");
    next.data.shadows = false;
    assert.equal(presetOf(next.data), "custom");
    assert.ok(Object.values(PRESETS).every((p) => p.resolution > 0));
});

test("settings from before the lens had a switch keep their look", () => {
    const shelf = new Shelf();
    const old = (d: object) => (shelf.write("podium-party-display-v1", JSON.stringify(d)), new Machine(shelf as any).data);
    const plain = old({ preset: "custom", resolution: 0.9, shadows: true, post: false });
    assert.deepEqual([plain.preset, plain.lens, plain.resolution], ["custom", false, 0.9]);
    const ultra = old({ preset: "ultra", resolution: 1.4, shadows: true, post: true });
    assert.deepEqual([ultra.preset, ultra.resolution], ["ultra", PRESETS.ultra.resolution]);
});

test("damaged machine settings are mended one by one", () => {
    const shelf = new Shelf();
    shelf.write("podium-party-display-v1", JSON.stringify({ resolution: 90, cap: "lots", displayLag: 60, pad: "atari" }));
    const m = new Machine(shelf as any).data;
    assert.equal(m.displayLag, 60);
    assert.ok(m.resolution <= 2);
    assert.deepEqual([m.cap, m.pad], [0, "auto"]);
    shelf.write("podium-party-display-v1", "{nonsense");
    assert.equal(new Machine(shelf as any).data.displayLag, 0);
});

test("the timing test ignores one wild tap and a hair's breadth", () => {
    const taps = [0.05, 0.061, 0.055, 0.31, 0.047, 0.06, 0.058];
    assert.equal(settle(middle(taps) * 1000, 250), 60);
    assert.equal(settle(9, 250), 0);
    assert.equal(settle(-31, 250), -30);
    assert.equal(settle(900, 250), 250);
});
