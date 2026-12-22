// What to print on a key or a pad button. Pure data: the drawing is ui/glyphs.ts.

const KEYS: Record<string, string> = {
    ArrowLeft: "←", ArrowRight: "→", ArrowUp: "↑", ArrowDown: "↓",
    Space: "SPACE", Enter: "ENTER", NumpadEnter: "NUM ENTER", Escape: "ESC", Backspace: "BKSP", Tab: "TAB",
    ShiftLeft: "L-SHIFT", ShiftRight: "R-SHIFT", ControlLeft: "L-CTRL", ControlRight: "R-CTRL", AltLeft: "ALT", AltRight: "ALT GR",
    MetaLeft: "WIN", MetaRight: "WIN", CapsLock: "CAPS", ContextMenu: "MENU",
    Minus: "-", Equal: "=", BracketLeft: "[", BracketRight: "]", Backslash: "\\", IntlBackslash: "\\", Semicolon: ";", Quote: "'", Backquote: "`", Comma: ",", Period: ".", Slash: "/",
    Insert: "INS", Delete: "DEL", Home: "HOME", End: "END", PageUp: "PG UP", PageDown: "PG DN",
    NumpadAdd: "NUM +", NumpadSubtract: "NUM -", NumpadMultiply: "NUM *", NumpadDivide: "NUM /", NumpadDecimal: "NUM .",
};

/** Letters move about between layouts (A is Q in France): the browser knows where they are. */
let layout: ReadonlyMap<string, string> | null = null;
export async function learnLayout(): Promise<void> {
    const keyboard = (navigator as { keyboard?: { getLayoutMap?: () => Promise<ReadonlyMap<string, string>> } }).keyboard;
    try {
        layout = (await keyboard?.getLayoutMap?.()) ?? null;
    } catch {
        layout = null; // not allowed here: the names below are the American ones
    }
}

export function keyName(code: string): string {
    if (KEYS[code] && !/^[^A-Z←→↑↓]+$/.test(KEYS[code])) return KEYS[code];
    const local = layout?.get(code);
    if (local && local.trim()) return local.toLocaleUpperCase();
    if (KEYS[code]) return KEYS[code];
    return code.replace(/^Key|^Digit/, "").replace(/^Numpad/, "NUM ").toUpperCase();
}

export type PadFamily = "xbox" | "playstation" | "switch" | "deck";
export const PAD_FAMILIES: readonly PadFamily[] = ["xbox", "playstation", "switch", "deck"];

/** Whose pad it is, from what the browser calls it. Anything unknown is drawn as an Xbox pad, which is what most copy. */
export function padFamily(id: string): PadFamily {
    if (/28de|valve|steam/i.test(id)) return "deck";
    if (/054c|playstation|dualshock|dualsense|\bps[345]\b/i.test(id)) return "playstation";
    if (/057e|nintendo|joy-?con|switch|pro controller/i.test(id)) return "switch";
    return "xbox";
}

/** Button names by family, in the standard order: four faces, shoulders, triggers, the middle two, the sticks. */
export const PAD_NAMES: Record<PadFamily, readonly string[]> = {
    xbox: ["A", "B", "X", "Y", "LB", "RB", "LT", "RT", "View", "Menu", "LS", "RS"],
    playstation: ["Cross", "Circle", "Square", "Triangle", "L1", "R1", "L2", "R2", "Create", "Options", "L3", "R3"],
    // the same places, other letters: Nintendo's A is on the right
    switch: ["B", "A", "Y", "X", "L", "R", "ZL", "ZR", "Minus", "Plus", "LS", "RS"],
    deck: ["A", "B", "X", "Y", "L1", "R1", "L2", "R2", "View", "Menu", "L3", "R3"],
};
const DPAD = ["D-pad up", "D-pad down", "D-pad left", "D-pad right"];

export function padName(family: PadFamily, i: number): string {
    return PAD_NAMES[family][i] ?? DPAD[i - 12] ?? `Button ${i + 1}`;
}
