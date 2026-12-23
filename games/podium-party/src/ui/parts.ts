import type { Game } from "../game/game";
import { ICONS, icon } from "./icons";
import { h } from "./ui";
import { locale, shown, t } from "../text/t";
import sun from "./sun.svg";

// The printed programme's stock pieces: every menu is set from these.

/** A slanted programme bar (button) with an optional icon. */
export function bar(label: string, onclick: () => void, opts: { icon?: string; primary?: boolean; slim?: boolean } = {}): HTMLButtonElement {
    const cls = ["bar", opts.primary ? "primary" : "", opts.slim ? "slim" : ""].filter(Boolean).join(" ");
    return h("button", { class: cls, "data-nav": true, onclick }, opts.icon ? icon(opts.icon) : null, h("span", {}, label));
}

export function backBar(onclick: () => void): HTMLButtonElement {
    return bar(t("Back"), onclick, { icon: ICONS.back, slim: true });
}

/** Page heading: big italic title on the left, optional context tag. */
export function pageTitle(title: string, sub?: string): HTMLElement {
    return h("div", { class: "page-title" }, h("img", { src: sun, alt: "" }), h("h1", {}, title), sub ? h("div", { class: "sub" }, sub) : null);
}

const NUMBERS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen"];
/** A small number in words, in English. Other languages would want to know what of, so they get the figure. */
export const number = (n: number): string => (locale === "en" ? (NUMBERS[n] ?? String(n)) : String(n));
export const capital = (s: string): string => s[0].toLocaleUpperCase(locale) + s.slice(1);
/** What was on when a mark was set. It is kept in the save in English, so that a save may change its language. */
export const helped = (assist: string, as: (one: string) => string = shown): string => assist.split(", ").map(as).join(t(", "));
/** "a, b and c". */
export function list(words: readonly string[]): string {
    return words.length < 2 ? shown(words[0] ?? "") : t("{list} and {name}", { list: words.slice(0, -1).map(shown).join(t(", ")), name: words[words.length - 1] });
}

/** `lang`: the language its own word is in, where that is not the page's. */
export function chip(label: string, selected: boolean, onclick: () => void, lang?: string): HTMLButtonElement {
    return h("button", { class: `chip${selected ? " selected" : ""}`, "aria-pressed": String(selected), "data-nav": true, onclick }, h("span", lang ? { lang } : {}, label));
}

/**
 * A slider the pad can work: the whole row takes the focus, and left and right move it.
 * `set` gets 0..1, or a value in `range` ([lowest, highest, step]); `done` runs once the player lets go.
 */
export function slider(label: string, get: () => number, set: (v: number) => void, opts: { show?: (v: number) => string; done?: () => void; range?: readonly [number, number, number] } = {}): HTMLElement {
    const show = opts.show ?? ((v: number) => String(Math.round(v * 100)));
    const [min, max, step] = opts.range ?? [0, 1, 0.01];
    const out = h("b", {}, show(get()));
    const input = h("input", {
        type: "range", min, max, step, tabindex: -1, value: get(), "aria-label": label, "data-by": opts.range ? step : 0.05,
        oninput: () => {
            set(Number(input.value));
            out.textContent = shown(show(Number(input.value)));
        },
        onchange: () => opts.done?.(),
    });
    return h("label", { class: "slider", "data-nav": true, tabindex: 0 }, h("span", {}, label), input, out);
}

/** On / Off, or any short list: the chosen one is filled in. */
export function choice<T>(label: string, options: readonly (readonly [T, string, string?])[], get: () => T, set: (v: T) => void, hint = "", icon = ""): HTMLElement {
    const row = h("div", { class: "option-row", role: "group", "aria-label": label });
    const render = () => row.replaceChildren(h("span", { class: "label" }, icon ? h("i", { class: "ico", html: icon }) : null, label), ...options.map(([v, text, lang]) => chip(text, get() === v, () => (set(v), render()), lang)), hint ? h("span", { class: "hint" }, hint) : "");
    render();
    return row;
}

export const toggle = (label: string, get: () => boolean, set: (v: boolean) => void, hint = "") => choice(label, [[true, t("On")], [false, t("Off")]] as const, get, set, hint);

/** Tabs across the top of a sheet, over a body that `draw` fills. `show` turns to a page, or prints it again. */
export function tabbed<P extends string>(pages: readonly (readonly [P, string])[], draw: (to: P) => (HTMLElement | null)[]): { tabs: HTMLElement; body: HTMLElement; show: (to: P) => void } {
    const body = h("div", { class: "set-body" });
    const show = (to: P) => {
        body.replaceChildren(...draw(to).filter((e): e is HTMLElement => !!e));
        body.scrollTop = 0;
        for (const b of tabs.querySelectorAll<HTMLElement>("[role=tab]")) {
            b.classList.toggle("selected", b.dataset.page === to);
            b.setAttribute("aria-selected", String(b.dataset.page === to));
        }
    };
    const tabs = h("div", { class: "set-tabs", role: "tablist" }, ...pages.map(([id, label]) => h("button", { class: "chip", role: "tab", "data-nav": true, "data-page": id, onclick: () => show(id) }, h("span", {}, label))));
    return { tabs, body, show };
}

/** A box over whatever is on screen. The first button is where the focus starts; `onBack` is Esc and B. */
export function dialog(game: Game, title: string, body: (string | HTMLElement)[], buttons: HTMLButtonElement[], onBack?: () => void): void {
    const focus = buttons.find((b) => b.classList.contains("primary")) ?? buttons[0];
    const el = h("div", { class: "veil" }, h("div", { class: "panel dialog" }, h("h2", {}, title), ...body.map((b) => (typeof b === "string" ? h("p", {}, b) : b)), h("div", { class: "dialog-foot" }, ...buttons)));
    game.ui.overlay(el, { onBack, focus });
}

/** Gives the player a file to keep. */
export function handOver(game: Game, name: string, text: string): void {
    const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    h("a", { href: url, download: name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    game.ui.toast(t("Saved as {name}", { name }), 3200);
}

export { ordinal } from "../text/t";
