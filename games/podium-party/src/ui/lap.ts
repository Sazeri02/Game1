import { TRACK, lapAt, laneZ } from "../world/layout";
import { TONE } from "./tone";
import { h } from "./dom";
import "./lap.css";
import { shown, t } from "../text/t";

const NS = "http://www.w3.org/2000/svg";
const svg = (tag: string, attrs: Record<string, string | number>): SVGElement => {
    const el = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    return el;
};

/** Where everybody is on the lap: the track from above, the three boxes, and a dot for each team. */
export class LapMap {
    public readonly el: HTMLElement;
    private readonly _dots: SVGElement[];
    private readonly _leg = h("b", {}, "");
    private readonly _word = h("span", {}, "");

    constructor(teams: readonly { tint: string; mark: string; mine: boolean }[], lane: number) {
        const r = laneZ(lane);
        const half = TRACK.straight / 2;
        const box = `${-half - r - 21} ${-r - 21} ${2 * (half + r + 21)} ${2 * (r + 21)}`;
        const pic = svg("svg", { viewBox: box, "aria-hidden": "true" });
        const road = `M ${-half} ${r} H ${half} A ${r} ${r} 0 0 0 ${half} ${-r} H ${-half} A ${r} ${r} 0 0 0 ${-half} ${r} Z`;
        pic.append(svg("path", { d: road, class: "edge" }), svg("path", { d: road, class: "road" }));
        for (let k = 0; k < 4; k++) {
            const p = lapAt(lane, 100 * k);
            const w = 17;
            pic.append(svg("path", { d: `M ${p.x - p.nx * w} ${p.z - p.nz * w} L ${p.x + p.nx * w} ${p.z + p.nz * w}`, class: k ? "box" : "line" }));
        }
        this._dots = teams.map((t) => {
            const g = svg("g", { class: t.mine ? "dot mine" : "dot" });
            g.append(svg("circle", { r: t.mine ? 8.5 : 6, fill: t.tint, stroke: t.mine ? TONE.paper : TONE.ink, "stroke-width": t.mine ? 3 : 1.5 }));
            if (t.mark) {
                const m = svg("text", { "text-anchor": "middle", y: 4.6 });
                m.textContent = t.mark;
                g.append(m);
            }
            return g;
        });
        // yours is drawn last, on top
        pic.append(...this._dots.map((d, i) => ({ d, i })).sort((a, b) => Number(teams[a.i].mine) - Number(teams[b.i].mine)).map((x) => x.d));
        this._lane = lane;
        this.el = h("div", { class: "lap-map" }, h("div", { class: "lap-leg" }, this._word, this._leg));
        this.el.prepend(pic);
    }
    private readonly _lane: number;

    /** Each team's place on the lap (m), in the order they were given. */
    public update(at: readonly number[], leg: number, word = t("Leg")): void {
        at.forEach((s, i) => {
            const p = lapAt(this._lane, s);
            // side by side across the road, or the four of them would be one dot
            const out = (i - (at.length - 1) / 2) * 8.5;
            this._dots[i].setAttribute("transform", `translate(${(p.x + p.nx * out).toFixed(1)} ${(p.z + p.nz * out).toFixed(1)})`);
        });
        const n = t("{n} of {of}", { n: leg, of: 4 });
        if (this._leg.textContent !== n) this._leg.textContent = n;
        word = shown(word);
        if (this._word.textContent !== word) this._word.textContent = word;
    }
}
