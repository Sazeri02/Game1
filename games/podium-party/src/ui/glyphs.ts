import type { Button, Channel, Input, Seat } from "../core/input";
import { keyName, learnLayout, padFamily, padName, type PadFamily } from "../core/keyNames";
import { h } from "./dom";
import "./glyphs.css";

/**
 * The buttons, printed. A *cue* says what to do ("action", "left"); what it looks like depends on
 * what the player is holding, and it is printed again the moment that changes. Text uses the same
 * cues in braces: "Hold {action}, let go on the gun".
 */
export type Cue = Base | `hold ${Base}`;
/** "draw" is the action button that leaves the aim alone (W and ↑ do both in a party); "aim" is all four directions, or the stick. */
type Base = Button | keyof typeof MENU | "draw" | "aim";

let input: Input;
/** Whose pictures to print for a pad: what the pad says it is, unless the player chose. */
let house: PadFamily | "auto" = "auto";
/** Tap to begin and tap to let go, instead of holding: the words follow. */
let tapping = false;

export function useGlyphs(from: Input): void {
    input = from;
    input.onDevice.add(repaint);
    learnKeys();
}

/** Asks whose keyboard this is, so that a French player is shown Q where an English one has A. */
export function learnKeys(): void {
    void learnLayout().then(repaint);
}

export function setPadFamily(f: PadFamily | "auto"): void {
    house = f;
    if (input) repaint();
}

export function setTapping(on: boolean): void {
    tapping = on;
}

/** "Hold … let go" as it is played with taps instead. */
export function tapWords(text: string): string {
    if (!tapping) return text;
    return text
        .replace(/\bHold and release\b/g, "Tap, and tap again")
        .replace(/\bHold\b/g, "Tap").replace(/\bhold\b/g, "tap")
        .replace(/\b(Let go|Release)\b/g, "Tap again").replace(/\b(let go|release)\b/g, "tap again");
}

/** Prints every glyph on the page again. */
export function repaint(): void {
    for (const el of document.querySelectorAll<HTMLElement>("[data-cue]")) paint(el);
    for (const el of document.querySelectorAll<HTMLElement>("[data-says]")) say(el);
}

const MENU = { ok: ["Enter", 0], back: ["Escape", 1], pause: ["Escape", 9] } as const;
const TOUCH: Record<Base, string> = { left: "L", right: "R", action: "ACTION", draw: "ACTION", aim: "DRAG", up: "½ TWIST", down: "DOWN", showtime: "TAP", ok: "TAP", back: "BACK", pause: "PAUSE" };

/** What a player is holding: their own device in a party, the last one used when playing alone. */
export function holding(ch: Channel): { kind: "keys"; set: "solo" | "left" | "right" } | { kind: "pad"; index: number } | { kind: "touch" } {
    const dev = input.lastDevice;
    if (dev === "touch") return { kind: "touch" };
    if (ch === 0) return dev === "gamepad" ? { kind: "pad", index: input.lastPad } : { kind: "keys", set: "solo" };
    const own = input.deviceOf(ch as Seat);
    if (own?.startsWith("pad")) return { kind: "pad", index: Number(own.slice(3)) };
    return { kind: "keys", set: (own ?? (ch === 2 ? "keysRight" : "keysLeft")) === "keysRight" ? "right" : "left" };
}

export function familyOf(index: number): PadFamily {
    return house === "auto" ? padFamily(input.padId(index)) : house;
}

const svg = (inner: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${inner}</svg>`;
const SHAPES: Record<string, string> = {
    Cross: svg('<path d="M6 6L18 18M18 6L6 18"/>'),
    Circle: svg('<circle cx="12" cy="12" r="6.6"/>'),
    Square: svg('<path d="M6 6H18V18H6Z"/>'),
    Triangle: svg('<path d="M12 5L19 17.5H5Z"/>'),
    View: svg('<path d="M4 5H14V12H4ZM10 12V19H20V9H14"/>'),
    Create: svg('<path d="M12 4V9M6 6L9 10M18 6L15 10M8 13H16V19H8Z"/>'),
    Menu: svg('<path d="M4 7H20M4 12H20M4 17H20"/>'),
    Options: svg('<path d="M4 7H20M4 12H20M4 17H20"/>'),
    Minus: svg('<path d="M5 12H19"/>'),
    Plus: svg('<path d="M5 12H19M12 5V19"/>'),
};
const FACES = ["south", "east", "west", "north"];

/** A pad button as the programme prints it: ink outline, the maker's letter or shape, our colours. */
export function padGlyph(family: PadFamily, i: number): { cls: string; html: string; name: string } {
    const name = padName(family, i);
    if (i < 4) return { cls: `pad face ${family} ${FACES[i]}`, html: SHAPES[name] ?? name, name };
    if (i < 8) return { cls: `pad ${i < 6 ? "bumper" : "trigger"} ${i % 2 ? "r" : "l"}`, html: name, name };
    if (i < 10) return { cls: "pad mid", html: SHAPES[name] ?? name, name };
    if (i < 12) return { cls: "pad stick", html: name, name };
    if (i < 16) return { cls: "pad dpad", html: svg('<path d="M9 3H15V9H21V15H15V21H9V15H3V9H9Z"/><path class="arm" d="M9.6 9.6V3.6H14.4V9.6Z"/>').replace("<svg", `<svg style="transform:rotate(${[0, 180, 270, 90][i - 12]}deg)"`), name };
    return { cls: "pad mid", html: "HOME", name };
}

interface Face {
    cls: string;
    html: string;
    /** for a screen reader */
    name: string;
    /** for a marker with room for a letter */
    short: string;
}
const plain = (text: string, name = text): Face => ({ cls: "", html: text.replace(/&/g, "&amp;").replace(/</g, "&lt;"), name, short: text });
const PRINTS: Record<string, string> = { Cross: "✕", Circle: "○", Square: "□", Triangle: "△", "D-pad up": "↑", "D-pad down": "↓", "D-pad left": "←", "D-pad right": "→" };

/** One button as its player knows it. */
function face(b: Exclude<Base, "aim">, ch: Channel): Face {
    const dev = holding(ch);
    if (dev.kind === "touch") return plain(TOUCH[b]);
    const menu = b in MENU ? MENU[b as keyof typeof MENU] : null;
    const btn = (b === "draw" ? "action" : b) as Button;
    if (dev.kind === "keys") {
        const set = input.bindings[dev.set];
        const code = menu ? menu[0] : ((b === "draw" && set.action.find((k) => !set.up.includes(k))) || set[btn][0]);
        if (!code) return plain("–", "nothing");
        // either Shift will do when playing alone: no need to say which
        const text = b === "showtime" && dev.set === "solo" && set.showtime.length > 1 ? keyName(code).replace(/^[LR]-/, "") : keyName(code);
        return plain(text);
    }
    const i = menu ? menu[1] : input.bindings.pads[(ch || 1) - 1][btn][0];
    if (i === undefined) return plain("–", "nothing");
    const g = padGlyph(familyOf(dev.index), i);
    return { ...g, short: PRINTS[g.name] ?? g.name };
}

/** The letter or arrow of a button, for a marker on a ribbon or in a ring. */
export function short(b: Button, ch: Channel): string {
    const s = face(b, ch).short;
    return s === "ACTION" ? "A" : s;
}

const faceEl = (f: Face) => h("span", { class: `keycap ${f.cls}`.trim(), html: f.html });

/** Fills one cap in, for what its player is holding now. */
function paint(el: HTMLElement): void {
    const cue = el.dataset.cue!;
    const hold = cue.startsWith("hold ");
    const b = (hold ? cue.slice(5) : cue) as Base;
    const ch = Number(el.dataset.ch ?? 0) as Channel;
    const lit = el.classList.contains("lit") ? " lit" : "";
    el.setAttribute("role", "img");
    if (b === "aim") {
        const dev = holding(ch).kind;
        el.className = "keycap holds";
        el.setAttribute("aria-label", dev === "pad" ? "Left stick" : dev === "touch" ? "Drag" : "The four directions");
        if (dev === "pad") el.replaceChildren(h("span", { class: "keycap pad stick" }, "L"));
        else if (dev === "touch") el.replaceChildren(h("span", { class: "keycap" }, "DRAG"));
        else el.replaceChildren(...(["left", "right", "up", "down"] as const).map((d) => faceEl(face(d, ch))));
        return;
    }
    const f = face(b, ch);
    el.setAttribute("aria-label", hold ? `${tapping ? "Tap" : "Hold"} ${f.name}` : f.name);
    el.className = (hold ? "keycap holds" : `keycap ${f.cls}`.trim()) + lit;
    if (hold) el.replaceChildren(h("i", {}, tapping ? "TAP" : "HOLD"), faceEl(f));
    else el.innerHTML = f.html;
}

export function cap(cue: Cue, ch: Channel = 0): HTMLElement {
    const el = h("span", { class: "keycap", "data-cue": cue, "data-ch": ch });
    paint(el);
    return el;
}

const isCue = (s: string): s is Cue => /^(hold )?(left|right|action|up|down|showtime|ok|back|pause|draw|aim)$/.test(s);

/** A row of caps. Anything that is not a cue is printed as it stands ("4×"). */
export function caps(cues: readonly string[], ch: Channel = 0): HTMLElement {
    return h("span", { class: "caps" }, ...cues.map((c) => (isCue(c) ? cap(c, ch) : h("span", { class: "keycap" }, c))));
}

/** Text with caps in it: "Hold {action} to crouch". */
export function phrase(text: string, ch: Channel = 0): HTMLElement {
    text = tapWords(text);
    const el = h("span", {});
    if (!text.includes("{")) {
        el.textContent = text;
        return el;
    }
    for (const part of text.split(/(\{[a-z ]+\})/)) {
        const cue = part.slice(1, -1);
        if (part.startsWith("{") && isCue(cue)) el.append(cap(cue, ch));
        else if (part) el.append(part);
    }
    return el;
}

/** Text that is worded for the device in hand, and worded again when that changes. */
export function worded(by: { keyboard: string; gamepad: string; touch: string }): HTMLElement {
    const el = h("span", { "data-says": JSON.stringify(by) });
    say(el);
    return el;
}

function say(el: HTMLElement): void {
    const by = JSON.parse(el.dataset.says!) as Record<string, string>;
    el.replaceChildren(...Array.from(phrase(by[input.lastDevice]).childNodes));
}
