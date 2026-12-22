import type { Seat } from "../core/input";
import { h } from "./dom";
import { seatMark } from "./seat";
import { t } from "../text/t";

/** Who to point out this frame, and where they are on the screen (% of it). Seat 0 is you, playing alone. */
export interface SeatTag {
    seat: Seat | 0;
    x: number;
    y: number;
}

/** The badges that ride above the players' heads while several athletes are on the move at once. */
export class SeatTags {
    public readonly el = h("div", { class: "seat-tags", "aria-hidden": "true" });
    private readonly _tags: (HTMLElement | null)[] = [null, null, null, null, null];

    public show(list: readonly SeatTag[]): void {
        const w = this.el.clientWidth;
        const hgt = this.el.clientHeight;
        // the one lower in the picture is nearer: it goes in front
        const placed = list.map((t) => ({ seat: t.seat, x: (t.x / 100) * w, y: (t.y / 100) * hgt })).sort((a, b) => a.y - b.y);
        for (let seat = 0; seat < this._tags.length; seat++) {
            const i = placed.findIndex((t) => t.seat === seat);
            let tag = this._tags[seat];
            if (i < 0) {
                if (tag) tag.style.display = "none";
                continue;
            }
            if (!tag) this.el.append((tag = this._tags[seat] = h("div", { class: `seat-tag seat${seat}` }, seat ? seatMark(seat as Seat) : h("b", {}, t("You")))));
            const { x, y } = placed[i];
            tag.style.display = "";
            tag.style.zIndex = String(i);
            tag.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
        }
    }
}
