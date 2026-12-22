import { h } from "../ui/ui";
import { TONE } from "../ui/tone";
import { t } from "../text/t";

/** A mechanical sports chronograph. The hand, coloured sector and narrowing
 * inner ring all run on the game's beat, so the cue stays in sync when paused. */
export class PulseMeter {
    readonly el = h("div", {
        class: "vignette",
        style: { position: "absolute", inset: "0", zIndex: "-1", pointerEvents: "none" },
    });
    private readonly face = h("div", {
        style: {
            position: "absolute", left: "50%", top: "50%", width: "clamp(125px,calc(26 * var(--vmin)),205px)",
            aspectRatio: "1", transform: "translate(-50%, -50%)",
        },
    });
    private readonly needle: SVGElement;
    private readonly ring: SVGElement;
    private readonly pulse: SVGElement;
    private readonly status: SVGElement;
    private readonly rate: SVGElement;
    private readonly shade = h("div", {
        style: { position: "absolute", inset: "0", background: `radial-gradient(ellipse at center, transparent 24%, ${TONE.ink} 100%)` },
    });

    constructor(start: number, end: number) {
        const { ink, paper, good, great, lamp } = TONE;
        const marks = Array.from({ length: 40 }, (_, i) =>
            `<path transform="rotate(${i * 9})" d="M0 -51v${i % 5 === 0 ? 5 : 2}" stroke-width="${i % 5 === 0 ? 1.85 : 1}"/>`
        ).join("");
        this.face.innerHTML = `<svg width="100%" height="100%" viewBox="-78 -78 156 156" fill="none"
            font-family="'Barlow Condensed',sans-serif" font-weight="800" text-anchor="middle">
            <circle r="46" stroke="${paper}" stroke-width="14" opacity=".78"/>
            <circle r="46" stroke="${ink}" stroke-width="12"/>
            <circle r="45" stroke="${good}" stroke-width="8" pathLength="1" transform="rotate(${start * 360 - 90})" stroke-dasharray="${end - start} 1"/>
            <g stroke="${paper}">${marks}</g>
            <g data-ring>
                <circle r="26" stroke="${ink}" stroke-width="4.5"/>
                <circle r="26" stroke="currentColor" stroke-width="2.5"/>
                <path d="M-32 0h14M18 0h14M0 -32v14M0 18v14" stroke="${paper}" stroke-width="2.7"/>
            </g>
            <circle r="2.6" stroke="${ink}" stroke-width="1.6" fill="${paper}"/>
            <g data-needle>
                <path d="M-5 -56H5L0 -40Z" stroke="${ink}" stroke-width="3" fill="${great}" stroke-linejoin="round"/>
                <path d="M-4 -55H4L0 -42Z" fill="${great}"/>
            </g>
            <path d="M-25 58H29L25 74H-29Z" fill="${ink}"/>
            <g transform="translate(-14 66)"><path data-heart d="M0 -3C-5 -10 -10 -2 0 5C10 -2 5 -10 0 -3" fill="${lamp}"/></g>
            <text data-rate x="7" y="71" fill="${paper}" font-size="14"/>
            <path d="M-27 -74H31L27 -58H-31Z" fill="${ink}"/>
            <text data-state y="-62" font-size="13" letter-spacing="1"/>
        </svg>`;
        this.needle = this.face.querySelector("[data-needle]")!;
        this.ring = this.face.querySelector("[data-ring]")!;
        this.pulse = this.face.querySelector("[data-heart]")!;
        this.rate = this.face.querySelector("[data-rate]")!;
        this.status = this.face.querySelector("[data-state]")!;
        this.el.append(this.shade, this.face);
    }

    public update(progress: number, beat: number, calm: number, lull: boolean, interval: number): void {
        this.shade.style.opacity = String(0.54 - 0.21 * calm + 0.29 * beat);
        this.needle.setAttribute("transform", `rotate(${progress * 360})`);
        this.ring.setAttribute("transform", `scale(${0.93 - 0.28 * calm + 0.19 * beat})`);
        this.ring.style.color = lull ? TONE.good : TONE.bad;
        this.pulse.setAttribute("transform", `scale(${0.72 + 0.37 * beat})`);
        const label = lull ? t("LULL") : t("WAIT");
        const bpm = String(Math.round(60 / interval));
        if (this.status.textContent !== label) {
            this.status.textContent = label;
            this.status.setAttribute("fill", lull ? TONE.great : TONE.paper);
        }
        if (this.rate.textContent !== bpm) this.rate.textContent = bpm;
    }
}
