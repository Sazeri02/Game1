import type { Game } from "../game/game";
import { ICONS, icon } from "./icons";
import { h } from "./ui";
import sun from "./sun.svg";

// The printed programme's stock pieces: every menu is set from these.

/** A slanted programme bar (button) with an optional icon. */
export function bar(label: string, onclick: () => void, opts: { icon?: string; primary?: boolean; slim?: boolean } = {}): HTMLButtonElement {
    const cls = ["bar", opts.primary ? "primary" : "", opts.slim ? "slim" : ""].filter(Boolean).join(" ");
    return h("button", { class: cls, "data-nav": true, onclick }, opts.icon ? icon(opts.icon) : null, h("span", {}, label));
}

export function backBar(onclick: () => void): HTMLButtonElement {
    return bar("Back", onclick, { icon: ICONS.back, slim: true });
}

/** Page heading: big italic title on the left, optional context tag. */
export function pageTitle(title: string, sub?: string): HTMLElement {
    return h("div", { class: "page-title" }, h("img", { src: sun, alt: "" }), h("h1", {}, title), sub ? h("div", { class: "sub" }, sub) : null);
}

export function chip(label: string, selected: boolean, onclick: () => void): HTMLButtonElement {
    return h("button", { class: `chip${selected ? " selected" : ""}`, "aria-pressed": String(selected), "data-nav": true, onclick }, h("span", {}, label));
}

/**
 * A slider the pad can work: the whole row takes the focus, and left and right move it.
 * `set` gets 0..1; `done` runs once the player lets go.
 */
export function slider(label: string, get: () => number, set: (v: number) => void, opts: { show?: (v: number) => string; done?: () => void; by?: number } = {}): HTMLElement {
    const show = opts.show ?? ((v: number) => String(Math.round(v * 100)));
    const out = h("b", {}, show(get()));
    const input = h("input", {
        type: "range", min: 0, max: 100, tabindex: -1, value: Math.round(get() * 100), "aria-label": label, "data-by": opts.by ?? 5,
        oninput: () => {
            set(Number(input.value) / 100);
            out.textContent = show(Number(input.value) / 100);
        },
        onchange: () => opts.done?.(),
    });
    return h("label", { class: "slider", "data-nav": true, tabindex: 0 }, h("span", {}, label), input, out);
}

/** On / Off, or any short list: the chosen one is filled in. */
export function choice<T>(label: string, options: readonly (readonly [T, string])[], get: () => T, set: (v: T) => void): HTMLElement {
    const row = h("div", { class: "option-row", role: "group", "aria-label": label });
    const render = () => row.replaceChildren(h("span", { class: "label" }, label), ...options.map(([v, text]) => chip(text, get() === v, () => (set(v), render()))));
    render();
    return row;
}

export const toggle = (label: string, get: () => boolean, set: (v: boolean) => void) => choice(label, [[true, "On"], [false, "Off"]] as const, get, set);

/** A box over whatever is on screen. The first button is where the focus starts; `onBack` is Esc and B. */
export function dialog(game: Game, title: string, body: (string | HTMLElement)[], buttons: HTMLButtonElement[], onBack?: () => void): void {
    const focus = buttons.find((b) => b.classList.contains("primary")) ?? buttons[0];
    const el = h("div", { class: "veil" }, h("div", { class: "panel dialog" }, h("h2", {}, title), ...body.map((b) => (typeof b === "string" ? h("p", {}, b) : b)), h("div", { class: "dialog-foot" }, ...buttons)));
    game.ui.overlay(el, { onBack, focus });
}

export function ordinal(n: number): string {
    const s = ["th", "st", "nd", "rd"];
    const v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
}
