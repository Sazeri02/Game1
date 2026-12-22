import type { Game } from "../game/game";
import { platform } from "../platform";
import { ICONS } from "./icons";
import { bar } from "./parts";
import { h } from "./ui";
import "./naming.css";
import { t } from "../text/t";

// (letters on keys: not to be translated)
const ROWS = ["1234567890", "QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM-'."];

/**
 * Typing a name with whatever is to hand. A keyboard types straight into the field (Enter keeps it,
 * Esc leaves it alone); a pad, a mouse or a finger uses the keys printed underneath.
 */
export function nameEntry(game: Game, opts: { title: string; value: string; max: number; done: (name: string) => void; closed: () => void }): void {
    const { max } = opts;
    let shift = !opts.value;
    const field = h("input", { class: "name-input", type: "text", value: opts.value, maxlength: max, "aria-label": opts.title, spellcheck: "false", autocomplete: "off" });
    const left = h("span", { class: "left" });
    const keys = h("div", { class: "typewriter" });

    const close = () => {
        game.ui.overlay(null);
        opts.closed();
    };
    const keep = () => {
        const name = field.value.replace(/\s+/g, " ").trim();
        if (name) opts.done(name);
        close();
    };
    const sync = () => {
        left.textContent = t("{n} of {of}", { n: field.value.length, of: max });
        keys.classList.toggle("shift", shift);
        for (const k of keys.querySelectorAll<HTMLElement>("[data-letter]")) k.firstElementChild!.textContent = shift ? k.dataset.letter! : k.dataset.letter!.toLowerCase();
    };
    /** Types at the cursor, as a keyboard would. */
    const type = (text: string) => {
        const a = field.selectionStart ?? field.value.length;
        const b = field.selectionEnd ?? a;
        if (field.value.length - (b - a) + text.length > max) return game.audio.bad();
        field.setRangeText(text, a, b, "end");
        // a capital after a space, small letters after a letter: what a name wants
        shift = text === " " || text === "-";
        sync();
    };
    const rub = () => {
        const a = field.selectionStart ?? field.value.length;
        const b = field.selectionEnd ?? a;
        if (a !== b) field.setRangeText("", a, b, "end");
        else if (a > 0) field.setRangeText("", a - 1, a, "end");
        shift = !field.value;
        sync();
    };
    const key = (label: string, run: () => void, cls = "") => h("button", { class: `key ${cls}`.trim(), "data-nav": true, tabindex: -1, onclick: run, onpointerdown: (e: Event) => e.preventDefault() }, h("span", {}, label));
    for (const row of ROWS) {
        const line = h("div", { class: "keys" });
        for (const c of row) {
            const k = key(c, () => type(shift ? c : c.toLowerCase()));
            if (/[A-Z]/.test(c)) k.dataset.letter = c;
            line.append(k);
        }
        keys.append(line);
    }
    keys.append(h("div", { class: "keys" }, key(t("Shift"), () => ((shift = !shift), sync()), "wide shift-key"), key(t("Space"), () => type(" "), "space"), key(t("Rub out"), rub, "wide")));

    field.addEventListener("input", sync);
    field.addEventListener("keydown", (e) => {
        if (e.isComposing) return;
        if (e.key === "Enter") keep();
        else if (e.key === "Escape") close();
        else return;
        e.preventDefault();
        e.stopPropagation();
    });
    const done = bar(t("That’s the one"), keep, { icon: ICONS.check, primary: true, slim: true });
    /** On a Steam Deck people know Steam's own keyboard: it types into the field, and ours steps aside. */
    const steamKeys = async () => {
        const up = await platform.services?.keyboard(field.getBoundingClientRect());
        if (!field.isConnected) return;
        el.classList.toggle("by-steam", !!up);
        if (up) game.ui.setFocus(done, false);
        field.focus({ preventScroll: true });
    };
    const again = platform.services?.deck ? bar(t("Keyboard"), () => void steamKeys(), { slim: true }) : null;
    const el = h(
        "div",
        { class: "veil" },
        h("div", { class: "panel dialog naming" }, h("h2", {}, opts.title), h("div", { class: "field" }, field, left), keys, h("div", { class: "dialog-foot" }, bar(t("Cancel"), close, { slim: true }), again, done))
    );
    game.ui.overlay(el, { onBack: close, focus: keys.querySelector<HTMLElement>("[data-letter=Q]") });
    sync();
    // the cursor waits in the field whatever the pad is pointing at, so typing always works
    field.focus();
    field.setSelectionRange(field.value.length, field.value.length);
    el.addEventListener("focusin", (e) => {
        if ((e.target as HTMLElement).classList.contains("key")) field.focus({ preventScroll: true });
    });
    if (again) void steamKeys();
}
