import type { Seat } from "../core/input";
import { PALETTE } from "../engine/look";
import { h } from "./dom";
import { SEAT_LOOK } from "./tone";

/** A player's badge: their shape in their colour with their number in it, inked round the edge. */
export function seatMark(seat: Seat, cls = ""): HTMLElement {
    const { path, color, ink, fit, name } = SEAT_LOOK[seat];
    return h("span", {
        class: `seat-mark s${seat}${cls ? ` ${cls}` : ""}`,
        role: "img",
        "aria-label": `Player ${seat}`,
        title: `Player ${seat}, ${name}`,
        html: `<svg viewBox="-1.25 -1.25 2.5 2.5" aria-hidden="true"><path d="${path}" fill="${color}" stroke="${PALETTE.ink}" stroke-width=".2" stroke-linejoin="round"/><text y="${fit[1]}" dy=".36em" font-size="${fit[0]}" text-anchor="middle" fill="${ink}">${seat}</text></svg>`,
    });
}
