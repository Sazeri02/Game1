import type { Seat } from "../core/input";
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
} as const;

/**
 * The four seats. Each is told apart three ways, so that any one of them will do: a colour, a shape
 * and a number. The colours also differ in how light they are (mid, dark, mid, light), and the two
 * in the middle have the least alike shapes, so nothing is lost on a grey screen.
 */
export const SEAT_LOOK: Record<Seat, { mark: string; name: string; color: string; ink: string; /** the shape, from -1 to 1 */ path: string; /** how big a figure fits in it, and how far down it sits */ fit: [number, number] }> = {
    1: { mark: "●", name: "disc", color: PALETTE.vermilion, ink: PALETTE.paper, path: "M0-.9A.9.9 0 1 1 0 .9A.9.9 0 1 1 0-.9Z", fit: [1.2, 0.03] },
    2: { mark: "▲", name: "triangle", color: PALETTE.cobalt, ink: PALETTE.paper, path: "M0-1L1 .74L-1 .74Z", fit: [0.95, 0.24] },
    3: { mark: "■", name: "square", color: PALETTE.teal, ink: PALETTE.paper, path: "M-.8-.8H.8V.8H-.8Z", fit: [1.25, 0.03] },
    4: { mark: "◆", name: "diamond", color: PALETTE.butter, ink: PALETTE.ink, path: "M0-1.06L1.06 0L0 1.06L-1.06 0Z", fit: [1.05, 0.03] },
};

/** "●P1", "▲P2", "■P3", "◆P4": the seat mark and name used wherever a party player is labelled. */
export function seatTag(seat: number | undefined): string {
    const look = SEAT_LOOK[seat as Seat];
    return look ? `${look.mark}P${seat}` : "";
}

/** Across the screen (%), where each player's own things go: prompts, ribbons and rings. */
const COLUMNS = [[50], [50], [25, 75], [17.5, 50, 82.5], [13.2, 37.7, 62.3, 86.8]];
/** Shouts sit nearer the middle when there are only two columns. */
const SHOUTS = [[50], [50], [30, 70], [18, 50, 82], [14, 38, 62, 86]];
export const seatColumn = (players: number, seat: number | undefined): number => (players > 1 && seat ? (COLUMNS[players]?.[seat - 1] ?? 50) : 50);
export const shoutColumn = (players: number, seat: number | undefined): number => (players > 1 && seat ? (SHOUTS[players]?.[seat - 1] ?? 50) : 50);
