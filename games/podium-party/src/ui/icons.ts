import type { EventId } from "../game/types";

/**
 * Pictograms and interface icons, drawn for this game on one construction rule: a 100-unit grid,
 * a solid round head, and limbs as 11-unit strokes with round caps and joins. Props (hurdle, bow,
 * water) use thinner strokes so the figure always reads first. Everything is `currentColor`, so
 * one icon works on paper, on ink and on an event colour.
 */
const W = 11;

function svg(body: string, extra = ""): string {
    return `<svg viewBox="0 0 100 100" aria-hidden="true" focusable="false" ${extra}><g fill="none" stroke="currentColor" stroke-width="${W}" stroke-linecap="round" stroke-linejoin="round">${body}</g></svg>`;
}

const head = (x: number, y: number, r = 9.5) => `<circle cx="${x}" cy="${y}" r="${r}" fill="currentColor" stroke="none"/>`;
const line = (pts: [number, number][], w = W) => `<polyline points="${pts.map((p) => p.join(",")).join(" ")}" stroke-width="${w}"/>`;

export const PICTOGRAMS: Record<EventId, string> = {
    // sprinter at full drive, body pitched forward
    sprint: svg(
        head(64, 15) +
            line([
                [58, 29],
                [44, 54],
            ]) +
            line([
                [55, 33],
                [69, 42],
                [80, 33],
            ]) +
            line([
                [55, 33],
                [41, 37],
                [31, 49],
            ]) +
            line([
                [44, 54],
                [63, 63],
                [61, 84],
            ]) +
            line([
                [44, 54],
                [35, 73],
                [17, 80],
            ])
    ),
    // lead leg straight over the barrier, trail leg folded
    hurdles: svg(
        head(57, 13) +
            line([
                [52, 26],
                [41, 45],
            ]) +
            line([
                [50, 29],
                [66, 30],
                [80, 24],
            ]) +
            line([
                [50, 29],
                [37, 34],
                [28, 43],
            ]) +
            line([
                [41, 45],
                [64, 47],
                [86, 43],
            ]) +
            line([
                [41, 45],
                [26, 52],
                [21, 38],
            ]) +
            line(
                [
                    [30, 68],
                    [74, 68],
                ],
                7
            ) +
            line(
                [
                    [35, 68],
                    [35, 92],
                ],
                5
            ) +
            line(
                [
                    [69, 68],
                    [69, 92],
                ],
                5
            )
    ),
    // hang in the air, arms flung forward, feet reaching for the sand
    longJump: svg(
        head(33, 15) +
            line([
                [37, 28],
                [44, 50],
            ]) +
            line([
                [39, 31],
                [56, 22],
                [70, 14],
            ]) +
            line([
                [44, 50],
                [62, 54],
                [80, 48],
            ]) +
            line([
                [44, 50],
                [58, 64],
                [77, 63],
            ]) +
            `<path d="M 10 88 Q 30 81 50 88 T 92 86" stroke-width="5"/>`
    ),
    // arm drawn back, javelin across the whole frame
    javelin: svg(
        head(46, 18) +
            line([
                [47, 31],
                [53, 55],
            ]) +
            line([
                [47, 34],
                [33, 31],
                [21, 31],
            ]) +
            line([
                [47, 34],
                [62, 41],
                [72, 35],
            ]) +
            line([
                [53, 55],
                [66, 70],
                [77, 88],
            ]) +
            line([
                [53, 55],
                [41, 72],
                [29, 88],
            ]) +
            line(
                [
                    [5, 37],
                    [95, 6],
                ],
                5
            )
    ),
    // turning in the circle, the hammer swinging out on its wire
    hammer: svg(
        head(38, 16) +
            line([
                [38, 29],
                [39, 56],
            ]) +
            line([
                [38, 33],
                [57, 38],
            ]) +
            line([
                [57, 38],
                [79, 22],
            ], 4) +
            `<circle cx="84" cy="18" r="9" fill="currentColor" stroke="none"/>` +
            line([
                [39, 56],
                [28, 72],
                [26, 90],
            ]) +
            line([
                [39, 56],
                [51, 72],
                [55, 90],
            ]) +
            `<path d="M 14 58 A 36 36 0 0 1 52 8" stroke-width="4" stroke-dasharray="1 9"/>`
    ),
    // freestyle: one arm recovering over the water
    swim: svg(
        head(24, 50) +
            line([
                [36, 55],
                [74, 58],
            ]) +
            line([
                [38, 54],
                [36, 31],
                [17, 30],
            ]) +
            line([
                [74, 58],
                [92, 52],
            ]) +
            `<path d="M 4 74 q 8 -7 16 0 t 16 0 t 16 0 t 16 0 t 16 0 t 16 0" stroke-width="5"/>` +
            `<path d="M 12 88 q 8 -7 16 0 t 16 0 t 16 0 t 16 0 t 16 0" stroke-width="5"/>`
    ),
    // head first off the platform, long and straight, arms stretched to the water
    dive: svg(
        `<path d="M 4 22 H 32" stroke-width="6"/>` +
            `<path d="M 26 14 Q 44 -6 60 6" stroke-width="4" stroke-dasharray="1 9"/>` +
            head(52, 61) +
            line([
                [56, 47],
                [64, 23],
            ]) +
            line([
                [64, 23],
                [70, 6],
            ]) +
            line([
                [58, 47],
                [64, 66],
                [56, 80],
            ]) +
            `<path d="M 4 92 q 8 -7 16 0 t 16 0 t 16 0 t 16 0 t 16 0 t 16 0" stroke-width="5"/>`
    ),
    // full draw, arrow on the string
    archery: svg(
        head(38, 18) +
            line([
                [39, 31],
                [42, 58],
            ]) +
            line([
                [40, 36],
                [70, 36],
            ]) +
            line([
                [40, 36],
                [30, 42],
                [50, 34],
            ]) +
            line([
                [42, 58],
                [33, 90],
            ]) +
            line([
                [42, 58],
                [54, 90],
            ]) +
            `<path d="M 68 8 Q 88 36 68 64" stroke-width="5"/>` +
            line(
                [
                    [68, 8],
                    [50, 34],
                    [68, 64],
                ],
                2.5
            ) +
            line(
                [
                    [50, 34],
                    [95, 34],
                ],
                3.5
            ) +
            `<path d="M 88 28 L 96 34 L 88 40" stroke-width="3.5"/>`
    ),
};

/** Interface icons, same construction rule. */
export const ICONS = {
    // the game's mark: a 2-1-3 podium
    podium: svg(`<g fill="currentColor" stroke="none"><rect x="36" y="26" width="28" height="64" rx="3"/><rect x="6" y="46" width="28" height="44" rx="3"/><rect x="66" y="58" width="28" height="32" rx="3"/></g>`),
    stopwatch: svg(`<circle cx="50" cy="56" r="32" stroke-width="10"/>` + line([[50, 56], [50, 36]], 9) + line([[42, 12], [58, 12]], 9) + line([[50, 14], [50, 24]], 9) + line([[78, 26], [84, 20]], 8)),
    // a racing singlet
    athlete: svg(
        `<path d="M 34 10 L 34 22 Q 50 38 66 22 L 66 10 L 78 14 L 76 40 L 80 90 L 20 90 L 24 40 L 22 14 Z" stroke-width="9"/>` + line([[24, 62], [76, 62]], 7)
    ),
    // a ledger of marks
    records: svg(line([[18, 22], [82, 22]], 10) + line([[18, 42], [70, 42]], 10) + line([[18, 62], [82, 62]], 10) + line([[18, 82], [58, 82]], 10)),
    help: svg(`<path d="M 32 34 Q 32 14 50 14 Q 68 14 68 32 Q 68 44 56 50 Q 50 53 50 62 L 50 66"/>` + `<circle cx="50" cy="86" r="7" fill="currentColor" stroke="none"/>`),
    // mixing-desk sliders
    settings: svg(
        line([[22, 14], [22, 86]], 6) +
            line([[50, 14], [50, 86]], 6) +
            line([[78, 14], [78, 86]], 6) +
            `<g fill="currentColor" stroke="none"><rect x="10" y="54" width="24" height="16" rx="4"/><rect x="38" y="24" width="24" height="16" rx="4"/><rect x="66" y="62" width="24" height="16" rx="4"/></g>`
    ),
    back: svg(line([[62, 16], [30, 50], [62, 84]], 13)),
    next: svg(line([[38, 16], [70, 50], [38, 84]], 13)),
    retry: svg(`<path d="M 80 50 A 30 30 0 1 1 68 26" stroke-width="11"/>` + `<path d="M 60 12 L 74 26 L 56 36" stroke-width="10"/>`),
    pause: svg(`<g fill="currentColor" stroke="none"><rect x="22" y="14" width="20" height="72" rx="4"/><rect x="58" y="14" width="20" height="72" rx="4"/></g>`),
    play: svg(`<path d="M 28 14 L 82 50 L 28 86 Z" fill="currentColor" stroke-width="6"/>`),
    check: svg(line([[16, 52], [40, 76], [86, 24]], 13)),
    medal: svg(`<path d="M 30 8 L 44 40 M 70 8 L 56 40" stroke-width="10"/>` + `<circle cx="50" cy="64" r="26" fill="currentColor" stroke="none"/>`),
    star: svg(`<path d="M 50 8 L 62 36 L 92 38 L 68 58 L 76 88 L 50 72 L 24 88 L 32 58 L 8 38 L 38 36 Z" fill="currentColor" stroke-width="4"/>`),
    flag: svg(line([[20, 10], [20, 92]], 9) + `<path d="M 24 14 Q 44 6 58 16 T 88 18 L 88 52 Q 72 62 58 52 T 24 50 Z" fill="currentColor" stroke-width="5"/>`),
};

/** An icon as a DOM element (span wrapping the inline SVG). */
export function icon(svgMarkup: string, cls = "ico"): HTMLElement {
    const s = document.createElement("span");
    s.className = cls;
    s.innerHTML = svgMarkup;
    return s;
}

export function pictogram(id: EventId, cls = "picto"): HTMLElement {
    return icon(PICTOGRAMS[id], cls);
}
