import { PALETTE } from "../engine/look";

/**
 * Semantic colours for in-event feedback (popups, banners, meters). Events speak in these
 * terms - "good", "great", "bad" - never in raw hex, so the whole HUD stays on-palette.
 */
export const TONE = {
    good: PALETTE.teal,
    great: PALETTE.butter,
    bad: PALETTE.vermilion,
    warn: PALETTE.tangerine,
    info: "#7fb6e8",
    muted: "#c9bfae",
    paper: PALETTE.paper,
    ink: PALETTE.ink,
    lamp: "#ffb534",
    /** party mode player colours */
    p1: PALETTE.vermilion,
    p2: PALETTE.cobalt,
} as const;

/** Party seat marks, matching the bib and cap prints: P1 a disc, P2 a triangle (shape reads in monochrome). */
export const SEAT_MARK = ["", "●", "▲"] as const;

/** "●P1" / "▲P2": the seat mark and name used wherever a party player is labelled. */
export function seatTag(seat: number | undefined): string {
    return seat === 1 || seat === 2 ? `${SEAT_MARK[seat]}P${seat}` : "";
}
