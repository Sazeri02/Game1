import { BUTTONS, PLAYERS, reservedButton, reservedKey, type Button } from "../core/input";
import { keyName, padName } from "../core/keyNames";
import type { Game } from "../game/game";
import { SLOTS, assign, clash, isPad, restore, setOf, unassign, type Place, type SetId } from "../game/rebind";
import { familyOf, holding, padGlyph } from "./glyphs";
import { ICONS } from "./icons";
import { bar, chip } from "./parts";
import { h } from "./ui";
import "./rebind.css";

const JOBS: Record<Button, string> = { left: "Run, left foot", right: "Run, right foot", action: "Action", up: "Aim up", down: "Aim down", showtime: "Call SHOWTIME" };
const SETS: [SetId, string][] = [["solo", "Keyboard, alone"], ["left", "Shared: left half"], ["right", "Shared: right half"], ...PLAYERS.map((p): [SetId, string] => [`pad${p}`, `Player ${p}’s pad`])];
let shown: SetId | null = null;

/** Changing what the keys and pad buttons do: one row to a job, one box to a button. */
export function rebinding(game: Game): HTMLElement {
    const input = game.input;
    // whatever they have in their hands is what they will want to change
    shown ??= holding(0).kind === "pad" ? "pad1" : "solo";
    const note = h("div", { class: "rb-note", role: "status" });
    const jobs = h("div", { class: "rb-jobs" });
    const sets = h("div", { class: "option-row rb-sets" });
    const el = h("div", { class: "rebind" }, sets, jobs, note);
    let waiting: { at: Place; slot: number } | null = null;

    const pad = () => {
        const own = shown && isPad(shown) ? input.deviceOf(Number(shown.slice(3)) as 1) : null;
        return familyOf(own?.startsWith("pad") ? Number(own.slice(3)) : input.lastPad);
    };
    const name = (code: string | number) => (typeof code === "number" ? padName(pad(), code) : keyName(code));
    const face = (code: string | number) => {
        if (typeof code === "string") return h("span", { class: "keycap" }, keyName(code));
        const g = padGlyph(pad(), code);
        return h("span", { class: `keycap ${g.cls}`, html: g.html });
    };
    const say = (...what: (string | HTMLElement)[]) => note.replaceChildren(...what);
    const idle = () => say(isPad(shown!) ? "Choose a box, then press a pad button. The sticks always aim." : "Choose a box, then press a key. Pressing the one already in it takes it off.");

    const stop = () => {
        waiting = null;
        input.capture = null;
        window.removeEventListener("pointerdown", stop, true);
    };
    /** Keeps the change: written down, and heard by the input straight away. */
    const keep = () => {
        input.bindings = game.save.data.settings.bindings;
        game.applySettings();
    };
    const focusBox = (at: Place, slot: number) => {
        const row = jobs.querySelector(`[data-job="${at.button}"]`);
        const boxes = row?.querySelectorAll<HTMLElement>("[data-nav]");
        if (boxes?.length) game.ui.setFocus(boxes[Math.min(slot, boxes.length - 1)], false);
    };
    const put = (at: Place, slot: number, code: string | number) => {
        const b = game.save.data.settings.bindings;
        const other = clash(b, at, code);
        if (!assign(b, at, slot, code)) {
            game.audio.bad();
            say(`${name(code)} is the only button for “${JOBS[other!.button]}”. Give that another one first.`);
            return;
        }
        keep();
        render();
        focusBox(at, slot);
        game.audio.select();
        say(`${name(code)} is now “${JOBS[at.button]}”.`);
    };
    const take = (at: Place, slot: number, got: { key: string } | { pad: number; button: number }) => {
        const wantPad = isPad(at.set);
        const code = "key" in got ? got.key : got.button;
        stop();
        render();
        focusBox(at, slot);
        if (code === "Escape" || (!wantPad && "pad" in got)) return idle();
        if (wantPad !== "pad" in got) return say("That was the keyboard. This page is for a pad: press one of its buttons.");
        if (typeof code === "string" ? reservedKey(code) : reservedButton(code)) {
            game.audio.bad();
            return say(`${name(code)} is spoken for: it belongs to the menus. Try another.`);
        }
        const b = game.save.data.settings.bindings;
        const own = setOf(b, at.set)[at.button];
        if (own[slot] === code) {
            if (!unassign(b, at, slot)) return say(`${name(code)} is the only button for this. Put another in first.`);
            keep();
            render();
            focusBox(at, slot);
            return say(`${name(code)} is free again.`);
        }
        if (own.includes(code)) return say(`${name(code)} does this already.`);
        const other = clash(b, at, code);
        if (!other) return put(at, slot, code);
        // somebody is using it: say who, and let the player decide
        game.audio.bad();
        const whose = other.set === at.set ? "" : ` for the ${other.set} half`;
        const yes = bar(own[slot] === undefined ? "Move it here" : "Swap them", () => put(at, slot, code), { slim: true, primary: true });
        const no = bar("Leave it", () => (idle(), focusBox(at, slot)), { slim: true });
        say(h("span", {}, `${name(code)} is already “${JOBS[other.button]}”${whose}.`), yes, no);
        game.ui.setFocus(yes, false);
    };
    const listen = (at: Place, slot: number) => {
        waiting = { at, slot };
        render();
        focusBox(at, slot);
        say(isPad(at.set) ? `Press the pad button for “${JOBS[at.button]}”. Esc leaves it alone.` : `Press the key for “${JOBS[at.button]}”. Esc leaves it alone.`);
        input.capture = (got) => take(at, slot, got);
        // the mouse changes its mind too (after this click has been and gone)
        setTimeout(() => waiting && window.addEventListener("pointerdown", stopped, { capture: true, once: true }), 0);
    };
    const stopped = () => {
        if (!waiting) return;
        stop();
        render();
        idle();
    };
    const render = () => {
        const set = shown!;
        sets.replaceChildren(
            h("span", { class: "label" }, "Buttons for"),
            ...SETS.map(([id, label]) => chip(label, id === set, () => {
                stop();
                shown = id;
                render();
                idle();
                game.ui.setFocus(sets.querySelector(".selected"), false);
            }))
        );
        const all = setOf(game.save.data.settings.bindings, set);
        jobs.replaceChildren(
            ...BUTTONS.map((button) => {
                const at: Place = { set, button };
                const codes = all[button];
                const box = (slot: number) => {
                    const on = waiting?.at.button === button && waiting.slot === slot;
                    const code = codes[slot];
                    return h(
                        "button",
                        { class: `rb-box${on ? " on" : ""}${code === undefined ? " add" : ""}`, "data-nav": true, "aria-label": code === undefined ? `Add a button for ${JOBS[button]}` : `${JOBS[button]}: ${name(code)}. Change it`, onclick: () => listen(at, slot) },
                        on ? h("span", { class: "rb-wait" }, "Press…") : code === undefined ? h("span", {}, "+") : face(code)
                    );
                };
                const n = Math.min(SLOTS, codes.length + 1);
                return h("div", { class: "rb-row", "data-job": button }, h("span", { class: "label" }, JOBS[button]), ...Array.from({ length: n }, (_, i) => box(i)));
            }),
            h("div", { class: "rb-row" }, h("span", { class: "label" }, ""), bar("Put these back as they were", () => {
                stop();
                restore(game.save.data.settings.bindings, set);
                keep();
                render();
                say("Back to how they came.");
                game.ui.setFocus(jobs.querySelector(".bar"), false);
            }, { slim: true, icon: ICONS.retry }))
        );
    };
    render();
    idle();
    return el;
}
