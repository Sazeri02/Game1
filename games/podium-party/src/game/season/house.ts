import type { Broadcast } from "../../engine/look";
import type { Difficulty } from "../types";

/** What is different about the rules tonight. The events ask; anything left out is as usual. */
export interface House {
    /** throws, jumps and dives each, instead of three */
    attempts?: number;
    /** how quickly the crowd warms up (1 as usual), and how many bands it forgets in a minute */
    gain?: number;
    fade?: number;
    /** bands of crowd to start with */
    start?: number;
    /** the width of every timing window (1 as usual) */
    window?: number;
    /** how fast the tape is running (1 as usual) */
    pace?: number;
    /** the rivals have been made to wear the foam heads, or everybody has */
    heads?: true | "all";
    /** the picture is the wrong way round, or comes out some other way (engine/look.ts) */
    mirror?: true;
    look?: Broadcast;
    /** how strong the field is, whatever the setting says */
    level?: Difficulty;
    /** rivals who are better or worse than usual tonight, by id ("*" for all of them) */
    form?: Record<string, number>;
}

/** Two sets of rules at once. */
export function together(a: House, b: House): House {
    const times = (k: "gain" | "window" | "pace") => (a[k] === undefined && b[k] === undefined ? {} : { [k]: (a[k] ?? 1) * (b[k] ?? 1) });
    const form = { ...a.form };
    for (const [id, n] of Object.entries(b.form ?? {})) form[id] = (form[id] ?? 0) + n;
    return { ...a, ...b, ...times("gain"), ...times("window"), ...times("pace"), ...(a.start || b.start ? { start: (a.start ?? 0) + (b.start ?? 0) } : {}), ...(a.fade || b.fade ? { fade: (a.fade ?? 0) + (b.fade ?? 0) } : {}), ...(Object.keys(form).length ? { form } : {}) };
}
