import { locale, tr } from "../../text/t";
import { EVENT_INFOS, type EventId } from "../types";
import type { Sponsor } from "./sponsors";
import type { TwistId } from "./twists";

// How many people watched, and why. An event is worth watching for being won, for being close, for
// the noise, for the weather, and for somebody falling flat on their face: there is always something
// to be had, whatever the result.

/** What an event leaves behind that a viewer would care about. */
export interface Seen {
    event: EventId;
    rank: number;
    of: number;
    /** no mark at all */
    blank: boolean;
    /** won or lost by next to nothing */
    close: boolean;
    record: boolean;
    best: boolean;
    showtimes: number;
    /** most bands lit, 0 to 5 */
    peak: number;
    showboat: boolean;
    bloopers: number;
    wet: boolean;
}

export interface Reason {
    why: string;
    n: number;
}

/** A tenth of a point here is a hundred thousand viewers on a Saturday teatime. */
export const BASE = 18;

export function watched(s: Seen, about: { twist: TwistId; sponsor: Sponsor | null; again: boolean; feud: boolean; buzz: number; idea: number }): { total: number; reasons: Reason[] } {
    const { sponsor } = about;
    const reasons: Reason[] = [];
    const add = (why: string, n: number) => n && reasons.push({ why, n: Math.round(n) });
    if (s.blank) add(tr("Went home with nothing"), 4);
    else if (s.rank === 1) add(tr("A win"), 14);
    else if (s.rank <= 3) add(tr("On the podium"), 8);
    else if (s.rank === s.of) add(tr("Last, bravely"), 5);
    else if (s.rank <= 5) add(tr("In the hunt"), 3);
    if (s.close) add(tr("A whisker in it"), 8);
    if (s.showtimes) add(tr("SHOWTIME"), 9 * Math.min(2, s.showtimes) * (about.twist === "library" ? 2 : 1));
    if (s.peak >= 3) add(tr("A crowd in voice"), s.peak >= 4.5 ? 6 : s.peak >= 4 ? 5 : 3);
    if (s.showboat) add(tr("Waving at the wrong moment"), 6);
    if (s.bloopers) add(tr("Fell about"), 8 * Math.min(2, s.bloopers) * (sponsor?.blooper ?? 1));
    if (s.record) add(tr("A record"), 14);
    else if (s.best) add(tr("A personal best"), 5 * (sponsor?.best ?? 1));
    if (s.wet) add(tr("Weather"), 3);
    if (about.feud) add(tr("Bad blood"), 5);
    if (about.idea) add(tr("The idea of it"), about.idea);
    if (about.buzz) add(about.buzz > 0 ? tr("People are talking") : tr("Everybody was too polite"), about.buzz);
    if (about.again) add(tr("That again?"), -8);
    const sum = BASE + reasons.reduce((n, r) => n + r.n, 0);
    const total = Math.max(5, Math.round(sum * (sponsor?.audience ?? 1)));
    if (sponsor?.audience && total !== sum) reasons.push({ why: sponsor.name, n: total - sum });
    return { total, reasons };
}

/** How near is a whisker: in seconds, metres or points. */
export function whisker(id: EventId): number {
    const { unit } = EVENT_INFOS[id];
    if (unit === "time") return id === "relay" ? 0.12 : 0.05;
    if (unit === "distance") return id === "javelin" || id === "hammer" ? 0.8 : id === "poleVault" ? 0.051 : id === "highJump" ? 0.021 : 0.08;
    if (unit === "weight") return 5.1;
    return id === "dive" ? 4 : id === "trampoline" ? 1.5 : 1;
}

/** Interest as viewers, in millions, for a slot that could reach so many. */
export const millions = (interest: number, reach: number): number => (interest / 10) * reach;
/** 1.8, 4.4, 9.7, 62 */
export const million = (interest: number, reach: number): string => {
    const m = millions(interest, reach);
    // (Japanese, Korean and Chinese count people in ten-thousands: 320万, not 3.2 million)
    if (/^(ja|ko|zh)/.test(locale)) return String(Math.round(m * 100));
    return m >= 20 ? String(Math.round(m)) : m.toFixed(1);
};
