import { BUTTONS, defaultBindings, type Bindings, type Button } from "../core/input";

// Changing what a key or a pad button does. Pure data, so it can be tested without a page.

/** One set of controls: playing alone, half a shared keyboard, or a player's pad. */
export type SetId = "solo" | "left" | "right" | "pad1" | "pad2" | "pad3" | "pad4";
export const isPad = (set: SetId) => set.startsWith("pad");
/** The most buttons one job can have. */
export const SLOTS = 4;

type Code = string | number;
type Buttons = Record<Button, Code[]>;

export function setOf(b: Bindings, id: SetId): Buttons {
    return isPad(id) ? b.pads[Number(id.slice(3)) - 1] : b[id as "solo" | "left" | "right"];
}

export interface Place {
    set: SetId;
    button: Button;
}

/** One key may jump and aim up at once: half a keyboard has no room to keep them apart, and the game knows which is meant. */
const share = (set: SetId, a: Button, b: Button) => (set === "left" || set === "right") && [a, b].sort().join() === "action,up";

/** Who else uses this button: the same player for another job, or the person on the other half of the keyboard. */
export function clash(b: Bindings, at: Place, code: Code): Place | null {
    const near = at.set === "left" ? "right" : at.set === "right" ? "left" : null;
    for (const button of BUTTONS) if (button !== at.button && setOf(b, at.set)[button].includes(code) && !share(at.set, at.button, button)) return { set: at.set, button };
    if (near) for (const button of BUTTONS) if (setOf(b, near)[button].includes(code)) return { set: near, button };
    return null;
}

/**
 * Puts `code` in a slot (or adds it). Whoever had it takes the old one in exchange, or goes without
 * if they have others. Answers false, changing nothing, if that would leave a job with no button.
 */
export function assign(b: Bindings, at: Place, slot: number, code: Code): boolean {
    const own = setOf(b, at.set)[at.button];
    const old = own[slot] as Code | undefined;
    if (own.includes(code)) return true;
    const other = clash(b, at, code);
    if (other) {
        const theirs = setOf(b, other.set)[other.button];
        const i = theirs.indexOf(code);
        if (old !== undefined && !theirs.includes(old)) theirs[i] = old;
        else if (theirs.length > 1) theirs.splice(i, 1);
        else return false;
    }
    own[Math.min(slot, own.length)] = code;
    return true;
}

/** Takes a button off a job, unless it is the only one it has. */
export function unassign(b: Bindings, at: Place, slot: number): boolean {
    const own = setOf(b, at.set)[at.button];
    if (own.length < 2) return false;
    own.splice(slot, 1);
    return true;
}

export function restore(b: Bindings, set: SetId): void {
    Object.assign(setOf(b, set), setOf(defaultBindings(), set));
}
