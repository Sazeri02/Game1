import type { StageId } from "../game/types";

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

/** Everything with a corner badge: the stages, the end of a party night and the end of a meeting. */
export type BadgeId = StageId | "party" | "season";

export const PICTOGRAMS: Record<BadgeId, string> = {
    // The negative spaces between the arms and the knees survive at scorebug size.
    sprint: svg(
        head(65, 14) +
        line([[56, 29], [40, 54]]) +
        line([[54, 30], [68, 43], [83, 31]]) +
        line([[54, 30], [37, 25], [22, 38]]) +
        line([[40, 54], [63, 62], [60, 85]]) +
        line([[40, 54], [28, 73], [8, 79]])
    ),
    hurdles: svg(
        head(57, 13) +
        line([[50, 28], [39, 46]]) +
        line([[50, 28], [67, 28], [82, 17]], 10) +
        line([[50, 28], [34, 19], [20, 25]], 10) +
        line([[39, 46], [65, 45], [88, 39]]) +
        line([[39, 46], [16, 51], [25, 38]]) +
        line([[29, 65], [74, 65]], 8) +
        line([[34, 65], [34, 91]], 5) +
        line([[69, 65], [69, 91]], 5)
    ),
    longJump: svg(
        head(32, 14) +
        line([[37, 29], [45, 52]]) +
        line([[37, 29], [53, 22], [66, 11]], 10) +
        line([[37, 29], [23, 42], [10, 39]], 10) +
        line([[45, 52], [65, 47], [83, 36]]) +
        line([[45, 52], [62, 65], [85, 56]]) +
        `<path d="M10 88 Q30 81 50 88T92 86" stroke-width="5"/>`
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
        head(37, 24) +
        line([[39, 38], [45, 60]]) +
        line([[39, 38], [58, 43]]) +
        line([[58, 43], [83, 25]], 4) +
        head(85, 24, 9) +
        line([[45, 60], [32, 70], [23, 90]]) +
        line([[45, 60], [62, 72], [69, 90]]) +
        `<path d="M12 60A40 40 0 0 1 77 15" stroke-width="4" stroke-dasharray="1 9"/>`
    ),
    // rocked back on a pole bent double, feet already looking for the bar
    poleVault: svg(
        `<path d="M91 94Q99 24 37 31" stroke-width="5"/>` +
        line([[74, 9], [97, 9]], 6) +
        head(16, 63) +
        line([[30, 58], [52, 55]]) +
        line([[31, 56], [39, 34]], 10) +
        line([[52, 55], [59, 33], [55, 12]]) +
        line([[52, 55], [71, 47], [73, 27]])
    ),
    // folded up small, half way round, over the bed
    trampoline: svg(
        line([[8, 78], [30, 83], [50, 85], [70, 83], [92, 78]], 6) +
        line([[17, 81], [11, 95]], 5) +
        line([[83, 81], [89, 95]], 5) +
        head(69, 49) +
        line([[60, 55], [44, 56], [33, 42]]) +
        line([[33, 42], [55, 33], [40, 17]]) +
        line([[60, 55], [64, 38], [50, 22]])
    ),
    // up it comes, and something that was a saucer a moment ago
    clays: svg(
        head(24, 38) +
        line([[23, 54], [27, 78]], 13) +
        line([[27, 77], [16, 95]]) +
        line([[28, 77], [41, 95]]) +
        line([[23, 57], [40, 60], [52, 45]]) +
        line([[17, 56], [66, 32]], 6) +
        line([[78, 25], [84, 15]], 6) +
        line([[90, 26], [97, 21]], 6) +
        line([[83, 34], [93, 39]], 6) +
        line([[72, 13], [71, 5]], 6)
    ),
    // underneath it, all the way down, with everything still to do
    weightlifting: svg(
        line([[6, 13], [94, 13]], 5) +
        line([[13, 2], [13, 24]], 9) +
        line([[87, 2], [87, 24]], 9) +
        line([[2, 6], [2, 20]], 5) +
        line([[98, 6], [98, 20]], 5) +
        head(50, 30, 9) +
        line([[30, 14], [37, 33], [50, 46], [63, 33], [70, 14]], 9) +
        line([[50, 48], [50, 67]], 13) +
        line([[50, 70], [23, 59], [27, 90], [16, 91]]) +
        line([[50, 70], [77, 59], [73, 90], [84, 91]])
    ),
    // backwards over it: head down on the far side, heels still to come
    highJump: svg(
        line([[4, 62], [96, 62]], 6) +
        line([[9, 62], [9, 94]], 5) +
        line([[91, 62], [91, 94]], 5) +
        head(86, 40) +
        line([[72, 36], [56, 25], [40, 29]]) +
        line([[40, 29], [23, 27], [18, 47]]) +
        line([[70, 36], [58, 46], [44, 45]], 8)
    ),
    // Freestyle recovery with the elbow out of the water.
    swim: svg(
        head(22, 49) +
        line([[37, 53], [69, 56], [89, 50]]) +
        line([[37, 53], [57, 28], [31, 19]]) +
        `<path d="M4 73q8-7 16 0t16 0t16 0t16 0t16 0" stroke-width="5"/>` +
        `<path d="M12 88q8-7 16 0t16 0t16 0t16 0" stroke-width="5"/>`
    ),
    dive: svg(
        `<path d="M4 22H30" stroke-width="6"/>` +
        `<path d="M24 14Q42 -1 60 10" stroke-width="4" stroke-dasharray="1 9"/>` +
        head(42, 54) +
        line([[54, 47], [66, 28]]) +
        line([[66, 28], [76, 8]]) +
        line([[54, 47], [51, 65], [41, 78]]) +
        `<path d="M4 92q8-7 16 0t16 0t16 0t16 0t16 0" stroke-width="5"/>`
    ),
    // full draw, arrow on the string
    // one hand gives, the other takes: the baton is the only upright in the frame
    relay: svg(
        head(72, 13) +
        line([[63, 28], [51, 54]]) +
        line([[62, 29], [76, 42], [91, 31]], 10) +
        line([[62, 29], [37, 40]], 10) +
        line([[3, 52], [21, 46]], 10) +
        line([[24, 28], [33, 57]], 8) +
        line([[51, 54], [73, 62], [71, 86]]) +
        line([[51, 54], [38, 75], [17, 80]])
    ),
    // a very large head on a small pair of legs
    // a sofa, with three good seats and nobody watching the telly
    // a television set, ears up, with somebody winning on it
    season: svg(
        line([[50, 30], [30, 6]], 6) +
        line([[50, 30], [72, 9]], 6) +
        `<rect x="9" y="30" width="82" height="56" rx="9" fill="none" stroke-width="9"/>` +
        head(47, 47, 6) +
        line([[33, 47], [47, 60], [61, 47]], 6) +
        line([[47, 60], [47, 76]], 7) +
        line([[78, 45], [78, 46]], 8) +
        line([[78, 60], [78, 61]], 8) +
        line([[26, 93], [74, 93]], 6)
    ),
    party: svg(
        head(26, 27) + head(50, 21) + head(74, 27) +
        `<g fill="currentColor" stroke="none"><path d="M19 42H81V62H19Z"/><path d="M4 47A8 8 0 0 1 20 47V64H80V47A8 8 0 0 1 96 47V80H4Z"/><path d="M12 84H22V93H12ZM78 84H88V93H78Z"/></g>`
    ),
    halfTime: svg(
        `<circle cx="45" cy="32" r="24" fill="currentColor" stroke="none"/><path d="M66 20L98 33L64 44Z" fill="currentColor" stroke="none"/><path d="M22 9L60 1L63 10L25 18Z" fill="currentColor" stroke="none"/>` +
        line([[46, 56], [44, 70]], 12) +
        line([[45, 60], [22, 68]], 8) +
        line([[45, 60], [68, 66]], 8) +
        line([[44, 70], [60, 80], [54, 95]], 9) +
        line([[44, 70], [31, 83], [12, 84]], 9)
    ),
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
    language: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="9.4"/><path d="M2.6 12H21.4M4.4 6.8H19.6M4.4 17.2H19.6M12 2.6C6.8 8 6.8 16 12 21.4M12 2.6C17.2 8 17.2 16 12 21.4"/></svg>`,
    lock: `<svg viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="2.6" d="M7.5 11V8a4.5 4.5 0 0 1 9 0v3"/><path fill="currentColor" d="M5 10.5h14V21H5z"/></svg>`,
    /** The bloopers: upside down, up to the shoulders in sand. */
    blooper: svg(line([[8, 86], [92, 86]], 9) + line([[50, 84], [50, 50]], 13) + line([[50, 50], [31, 34], [36, 11]], 11) + line([[50, 50], [70, 38], [80, 14]], 11)),
    film: svg(`<g fill="currentColor" stroke="none"><circle cx="30" cy="28" r="17"/><circle cx="62" cy="24" r="13"/><path d="M10 46H70V86H10Z"/><path d="M74 58L94 46V86L74 74Z"/></g>`),
    // ---- the honours board
    spoon: svg(`<ellipse cx="35" cy="31" rx="17" ry="22" transform="rotate(-38 35 31)" fill="currentColor" stroke="none"/><path d="M47 47L83 87" stroke-width="10"/>`),
    paper: svg(`<path d="M16 18H84V82H16Z" stroke-width="8"/><path d="M29 36H71" stroke-width="13"/><path d="M29 54H46M29 67H46M57 54H71M57 67H71" stroke-width="6"/>`),
    grid: svg([20, 50, 80].flatMap((x) => [20, 50, 80].map((y) => `<rect x="${x - 11}" y="${y - 11}" width="22" height="22" rx="5" fill="currentColor" stroke="none"/>`)).join("")),
    stars: svg([[50, 29, 1], [24, 69, 0.86], [76, 69, 0.86]].map(([x, y, k]) => `<path transform="translate(${x} ${y}) scale(${k})" d="M0-24L6.6-8.2L23.8-7L10.7 4.2L14.8 20.9L0 12L-14.8 20.9L-10.7 4.2L-23.8-7L-6.6-8.2Z" fill="currentColor" stroke="none"/>`).join("")),
    cheer: svg(head(50, 22) + line([[50, 40], [50, 62]]) + line([[50, 41], [27, 30], [18, 9]]) + line([[50, 41], [73, 30], [82, 9]]) + line([[50, 62], [36, 74], [33, 92]]) + line([[50, 62], [64, 74], [67, 92]])),
    firework: svg(`<path d="M50 38V10M50 62V90M38 50H10M62 50H90M41.5 41.5L22 22M58.5 41.5L78 22M41.5 58.5L22 78M58.5 58.5L78 78" stroke-width="8"/><circle cx="50" cy="50" r="6" fill="currentColor" stroke="none"/>`),
    cup: svg(`<path d="M29 14H71V38A21 21 0 0 1 29 38Z" fill="currentColor" stroke-width="6"/><path d="M29 21H13V29A17 17 0 0 0 31 45M71 21H87V29A17 17 0 0 1 69 45" stroke-width="7"/><path d="M50 58V76M31 84H69" stroke-width="11"/>`),
    crown: svg(`<path d="M15 72L11 27L33 47L50 18L67 47L89 27L85 72Z" fill="currentColor" stroke-width="6"/><path d="M17 86H83" stroke-width="9"/>`),
    hat: svg(`<path d="M31 20H69L66 66H34Z" fill="currentColor" stroke-width="6"/><path d="M12 74H88" stroke-width="12"/>`),
    crossed: svg(`<path d="M20 90L74 20M80 90L26 20" stroke-width="7"/><path d="M74 14L94 34L76 48L57 32ZM26 14L6 34L24 48L43 32Z" fill="currentColor" stroke-width="4"/>`),
    day: svg('<circle cx="50" cy="50" r="22" fill="currentColor" stroke="none"/><path d="M50 6V15M50 85V94M6 50H15M85 50H94M19 19L25 25M75 75L81 81M19 81L25 75M75 25L81 19" stroke-width="8"/>'),
    dusk: svg('<path fill="currentColor" stroke="none" d="M21 57A29 29 0 0 1 79 57Z"/><path d="M50 7V15M17 20L23 26M83 20L77 26M11 68H89M21 81H79M34 94H66" stroke-width="7"/>'),
    night: svg('<path fill="currentColor" stroke="none" d="M55 6A44 44 0 1 0 94 62A38 38 0 0 1 55 6M78 6Q80 23 95 24Q80 25 78 42Q76 25 61 24Q76 23 78 6"/>'),
    rain: svg('<path fill="currentColor" stroke="none" d="M50 6C62 26 78 42 78 61A28 28 0 0 1 22 61C22 42 38 26 50 6Z"/>'),
    sound: svg('<path d="M10 38H27L48 18V82L27 62H10Z" fill="currentColor" stroke-width="6"/><path d="M64 35Q77 50 64 65 M76 21Q102 50 76 79" stroke-width="8"/>'),
    muted: svg('<path d="M10 38H27L48 18V82L27 62H10Z" fill="currentColor" stroke-width="6"/><path d="M65 39L87 61 M65 61L87 39" stroke-width="8"/>'),
    fullscreen: svg('<path d="M15 39V15H39 M61 15H85V39 M85 61V85H61 M39 85H15V61" stroke-width="9"/>'),
    window: svg('<path d="M39 15V39H15 M85 39H61V15 M61 85V61H85 M15 61H39V85" stroke-width="9"/>'),
    fast: svg('<path d="M8 20L38 50L8 80 M50 20L80 50L50 80" stroke-width="16" stroke-linecap="square" stroke-linejoin="miter"/>'),
    players: svg('<g stroke="none" fill="currentColor"><circle cx="32" cy="29" r="17"/><circle cx="74" cy="34" r="14"/><path d="M4 85V77Q4 52 32 52Q60 52 60 77V85ZM68 85V77Q68 65 61 57Q87 49 96 73V85Z"/></g>'),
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
    // Formatting between paths must not add whitespace to a button's text.
    s.innerHTML = svgMarkup.replace(/>\s+</g, "><");
    return s;
}

export function pictogram(id: BadgeId, cls = "picto"): HTMLElement {
    return icon(PICTOGRAMS[id], cls);
}
