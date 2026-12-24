import type { StageId } from "../game/types";
import { icon } from "./icons";

/**
 * Small, original sports prints. The figure and foreground are cut on separate
 * plates, so a change of session can relight the sky behind the same athlete.
 * Coordinates are in a 320 × 180 frame with bleed on either side for menus.
 */
const palm = `<path d="M-4 0Q7 -36 1 -76L4 -76Q11 -30 4 0ZM1 -73Q-31 -71 -31 -43Q-23 -59 1 -73Q-28 -56 -13 -36Q-13 -53 1 -73Q18 -64 22 -42Q34 -64 4 -74Q32 -71 37 -53Q41 -77 4 -76Q23 -87 32 -77Q21 -97 1 -76Q2 -96 -14 -97Q-5 -90 0 -76Q-18 -96 -32 -77Q-16 -84 0 -74Q-31 -81 -39 -60Q-24 -73 1 -73Z"/>`;
const tree = (x: number, y: number, s: number, angle = 0) => `<g transform="translate(${x} ${y}) rotate(${angle}) scale(${s})">${palm}</g>`;

export function sparkle(x: number, y: number, s: number): string {
    return `<path transform="translate(${x} ${y}) scale(${s})" d="M0-11Q0 0 8 0Q0 0 0 11Q0 0-8 0Q0 0 0-11"/>`;
}

const cream = "#fff2c7";
const navy = "#191738";
const ice = "#8df2ef";

function shirt(d: string, trim: string): string {
    return `<path fill="var(--vest)" d="${d}"/><path fill="${cream}" d="${trim}"/>`;
}

// Faces point right. The white headband and separate shapes for each haircut
// keep the silhouettes distinct at the small size used on phones.
function head(x: number, y: number, tilt = 0, pony = false): string {
    return `<g transform="translate(${x} ${y}) rotate(${tilt})">
        <path d="M-8 11L-7 4C-18-4-10-16 1-15Q12-15 12-4L15 1L12 2L11 8Q11 11 4 10L3 15Z"/>
        ${pony ? '<path d="M-8-10Q-13-20-25-15T-50-9Q-36 4-24-7Q-14-14-8-6Z"/>' : '<path d="M-9 0L-16-9L-11-7L-15-15L-6-11L-6-18L4-14L10-16L7-12L13-10L11-6Z"/>'}
        <path fill="${cream}" d="M-12-5L12-8V-5L-12-2Z"/>
    </g>`;
}

const sprinter = (): string => `
        <path d="M155 57Q146 50 127 44L95 54L86 52L81 58L91 64L126 57L148 74ZM142 99Q125 113 106 121L68 108L65 116L109 137Q131 134 158 113Z"/>
        <path d="M130 100Q135 74 164 44L176 33L186 43Q179 69 159 89L155 96Q176 93 195 96Q203 98 201 108L187 149L198 157L178 158L178 147L182 113Q155 121 138 115Q130 113 130 100Z"/>
        ${head(184, 34, 18)}
        ${shirt("M134 87L158 49L173 40L182 49Q177 75 158 94Z", "M139 79L174 64L169 73L135 87ZM153 58L161 46L168 42L159 59Z")}
        <path d="M177 53L196 73L224 52L227 46L234 47L238 55L228 61L199 88Q192 91 187 85L164 64Q161 50 177 53Z"/>
        <path fill="${cream}" d="M64 104L72 108L68 118L57 130H53L57 114ZM177 149L187 149L203 158Q206 162 197 162H174Z"/>
        <path stroke="var(--vest)" stroke-width="4" d="M215 59L221 66M179 137L189 140"/>
    `;

const cuts: Record<PosterId, string> = {
    sprint: `${sprinter()}`,
    hurdles: `
        <path d="M138 70L117 53L82 61L76 67L69 66L65 59L77 54L119 39L153 53ZM151 83L93 91Q78 94 79 83L89 51L97 55L98 72L136 61Z"/>
        <path d="M119 79L147 45L164 32L177 38Q166 73 151 77L189 71L226 57L233 64L197 86L152 98Q120 101 119 79Z"/>
        ${head(176, 33, 28, true)}
        ${shirt("M124 68L150 43L161 37Q168 37 172 47L151 80Z", "M129 64L163 54L158 63L123 71Z")}
        <path d="M164 43L193 49L218 34L226 35L231 40L196 62Q191 64 183 62L158 54Q155 48 164 43Z"/>
        <path fill="${cream}" d="M225 57L235 43Q239 39 239 44L236 66L226 67ZM87 55L68 55L65 51L92 44L98 55Z"/>
        <path d="M103 117H195V169H189V125H109V169H103Z"/><path fill="${cream}" d="M99 114H199V123H99Z"/>
        <path d="M111 114H124V123H111ZM146 114H159V123H146ZM181 114H194V123H181Z"/>
    `,
    longJump: `
        <path d="M142 95L160 61L196 38L204 32L203 24L199 23L191 32L150 50L132 76ZM138 105Q150 121 177 114L218 97L245 91L240 80L182 92L156 85Z"/>
        <path d="M118 48L125 31L136 36L143 52Q154 62 157 94L177 91L213 95L236 106L233 117L186 111L146 122Q128 119 126 110L119 79Z"/>
        ${head(121, 35, -16, true)}
        ${shirt("M118 42L135 44Q154 60 156 93L123 98L117 75Z", "M119 60L151 78L154 89L120 71Z")}
        <path d="M124 50L101 72L73 75L65 69L60 73L68 83L104 87L131 63Q136 49 124 50Z"/>
        <path fill="${cream}" d="M237 81L238 63L242 60L251 91L242 92ZM232 106L241 89L246 89L243 119L232 117Z"/>
        <path fill="${cream}" d="M68 165L236 135L210 148L295 132L223 166Z"/>
    `,
    javelin: `
        <path d="M151 65L119 52L86 56L76 49L72 55L80 64L114 64L148 81ZM141 101L134 127L110 159L115 165L145 141L164 112Z"/>
        <path d="M123 50L138 44L149 54L164 74L176 98L202 111L227 155L221 161L188 123L148 115L137 100Z"/>
        ${head(130, 44, -18)}
        ${shirt("M121 56L135 47L161 68L171 90L142 98Z", "M132 81L157 66L164 73L136 90Z")}
        <path d="M141 59L183 69L211 60L221 59L225 66L186 81Q181 82 176 81L138 72Q132 62 141 59Z"/>
        <path fill="${cream}" d="M109 154L118 159L115 171L94 169L94 165ZM217 158L225 152L242 163L224 166Z"/>
        <path stroke="currentColor" stroke-width="4" d="M38 65L230 14"/><path d="M211 15L252 8L214 20Z"/>
    `,
    hammer: `
        <path d="M139 59L150 78L169 95L157 125L128 159L136 164L176 132L192 108Q196 93 173 72L147 49Z"/>
        ${head(139, 47, -12, true)}
        ${shirt("M135 56L151 49L177 71L190 91L163 99L143 84Z", "M139 71L169 64L177 71L146 79Z")}
        <path d="M155 58L189 43L211 33L218 28L224 35L213 44L186 58L159 70L147 67ZM163 95L188 107L207 127L182 159L175 155L185 130L158 114Z"/>
        <path stroke="currentColor" stroke-width="3" d="M219 32L265 91"/><circle cx="265" cy="91" r="15"/>
        <path fill="${cream}" d="M118 165L131 156L139 164L141 169L117 169ZM175 150L184 156L184 165H160V162Z"/>
        <path fill="none" stroke="${cream}" stroke-width="3" d="M63 86Q80 136 237 118M46 89Q77 157 262 112"/>
    `,
    poleVault: `
        <g transform="translate(12 41) scale(.82)">
        <path fill="none" stroke="${cream}" stroke-width="5" d="M168 57Q257 25 272 230"/>
        <path fill="none" stroke="currentColor" stroke-width="5" stroke-dasharray="16 60" stroke-dashoffset="-8" d="M168 57Q257 25 272 230"/>
        <path d="M181 74L190 41L196 12L208 13L208 43L203 78ZM189 76L215 46L231 17L242 23L231 55L206 92Z"/>
        <path d="M171 69L198 63L209 79L196 97L170 97Z"/>
        ${head(112, 91, -58)}
        ${shirt("M122 78L146 73L180 68L185 82L178 98L139 107Q124 103 122 78Z", "M146 73L157 71L162 102L150 105Z")}
        <path d="M130 83L150 61L166 48L173 55L160 70L143 92ZM137 91L170 74L186 57L193 64L177 84L146 103Z"/>
        <path fill="${cream}" d="M194 15L198-1L206-6L217 1L209 16ZM230 19L238 5L247 3L254 13L242 27Z"/>
        <path fill="${cream}" d="M228 27H340V34H228Z"/><path d="M246 27H264V34H246ZM282 27H300V34H282ZM318 27H336V34H318Z"/>
        <path d="M303 14H311V230H303Z"/>
        </g>
    `,
    highJump: `
        <path d="M60 128H78V170H60ZM253 74H262V134H253Z"/>
        <path fill="${cream}" d="M56 124L262 73V80L56 133Z"/><path d="M84 117L110 111V118L84 125ZM140 103L164 97V104L140 111ZM192 90L214 85V92L192 98Z"/>
        <g transform="translate(0 -6)">
        <path d="M165 47L138 41L117 38L109 41L101 63L91 86L99 91L117 64L122 57L142 66L163 70Z"/>
        <path d="M168 61L140 63L121 60L113 66L112 88L108 107L117 109L127 83L128 76L150 82L171 78Z"/>
        <g transform="translate(228 83) rotate(118) scale(-1 1)">${head(0, 0)}</g>
        ${shirt("M154 44Q178 36 201 50L219 66L212 86L190 77Q174 70 155 77Q148 60 154 44Z", "M176 41L184 43L178 71L170 71Z")}
        <path d="M205 55L190 37L171 24L163 28L168 35L184 46L194 64Z"/>
        <path fill="${cream}" d="M91 83L101 90L94 104L85 104L82 98ZM108 103L118 106L114 121L104 122L101 115Z"/>
        </g>
    `,
    clays: `
        <g transform="translate(-34 12)">
        <g transform="translate(-6 -12)">
        <path fill="${cream}" d="M262 22L276 4L286 12L272 28ZM294 14L312 12L308 26L294 26ZM292 38L310 46L300 56L286 46ZM262 44L272 42L274 58L260 58Z"/>
        <path d="M268 32L282 26L290 34L280 42Z"/>
        </g>
        <path d="M126 72L148 60L178 67L168 107L190 128L203 165L190 167L162 132L141 118L120 164L110 162L118 119Z"/>
        ${head(150, 47, -8, true)}
        ${shirt("M126 67L147 57L166 63L161 107L126 110Z", "M124 88L163 71L163 81L123 98Z")}
        <path d="M137 66L150 58L247 21L250 29L186 57L160 72L142 82L132 80Z"/><path fill="${cream}" d="M206 36L216 32L219 41L209 45Z"/>
        <path d="M130 64L143 62L160 80L186 58L195 48L203 53L198 63L166 95L155 95L134 80ZM154 62L170 60L176 66L170 74L158 74Z"/>
        <path fill="${cream}" d="M109 159L121 159L136 167L107 168ZM189 162L202 159L217 167H191Z"/>
        </g>
    `,
    weightlifting: `
        <g transform="translate(0 6)">
        <path fill="${cream}" d="M8 41H322V47H8Z"/>
        <path d="M30 6H46V82H30ZM284 6H300V82H284Z"/><path fill="${cream}" d="M50 14H58V74H50ZM272 14H280V74H272Z"/><path d="M62 24H68V64H62ZM262 24H268V64H262Z"/>
        <path d="M94 38H108L117 62L147 92L139 108L108 74ZM236 38H222L213 62L183 92L191 108L222 74Z"/>
        <path fill="${cream}" d="M91 35H111V52H94ZM239 35H219V52H236Z"/>
        ${head(167,79,-4)}
        ${shirt("M139 92Q165 99 191 92L197 108L186 134L188 158H142L144 134L133 108Z","M137 118L193 111L189 124L141 131Z")}
        <path d="M143 146L187 146L190 160L232 128L245 140L238 160L241 197L225 199L217 163L183 184H147L113 163L105 199L89 197L92 160L85 140L98 128L140 160Z"/>
        <path fill="${cream}" d="M104 193L107 206L99 213H72L70 205L88 193ZM226 193L223 206L231 213H258L260 205L242 193Z"/>
        </g>
    `,
    trampoline: `
        <path fill="${cream}" d="M64 143H262L272 152H54Z"/><path d="M54 151H272V159H54ZM75 158H84L70 176H61ZM242 158H251L265 176H256Z"/>
        <path stroke="currentColor" stroke-width="3" fill="none" d="M72 159Q163 178 254 159"/>
        <path fill="none" stroke="${cream}" stroke-width="3" d="M99 118A74 74 0 0 1 104 32M226 32A74 74 0 0 1 231 118"/>
        <g transform="translate(172 66) rotate(-116) scale(1.12)">
        <path d="M-15 7L-8 -9L12 -13L41 -41L54 -36L52 -25L17 11L-2 16Z"/>
        <path d="M42 -40L55 -33L50 -6L46 14L36 14L36 -6Z"/>
        <path fill="${cream}" d="M35 12L47 12L62 21L61 27L34 25Z"/>
        ${head(12, -68, 8, true)}
        ${shirt("M-15 8L-17 -12L-9 -46Q4 -56 18 -49L22 -40L13 -12L12 -2Q-2 12 -15 8Z", "M-17 -14L14 -18L12 -9L-17 -4Z")}
        <path d="M-4 -44Q2 -50 9 -46L28 -26L52 -17L57 -11L52 -7L22 -17Z"/>
        </g>
    `,
    swim: `
        <path d="M70 112Q130 80 184 90Q199 94 209 109L234 110L274 102L296 108L286 113L266 111L241 128L126 149Z"/>
        <path fill="var(--vest)" d="M67 112L136 91L154 136L110 157L54 140Z"/>
        <g transform="translate(209 93) rotate(25)">
            <path d="M-24 6C-35-21 7-32 19-9L23 6L17 9L15 16H-14Z"/>
            <path fill="${cream}" d="M-24 5Q-34-23-3-23Q16-23 20-9L4-9L-10 10Z"/>
            <path fill="var(--vest)" d="M-24 0L15-13L18-9L-24 5ZM5 0L17-3L19 3L8 5Z"/>
        </g>
        <path d="M163 93L119 42Q114 36 123 31L178 23L194 19L211 25L205 29L186 28L154 42L188 84Q186 103 163 93Z"/>
        <path fill="${cream}" d="M-10 131L50 130L17 94L97 123L70 89L142 115L226 119L303 89L271 116L336 106L238 141L80 151Z"/>
        <path fill="#218fc6" d="M-20 131L67 144L45 117L132 138L192 129L170 140L340 116V193H-20Z"/>
        <path fill="${ice}" d="M5 167L96 147L76 158L219 143L174 156L303 138L192 165Z"/>
        <g fill="${cream}"><circle cx="92" cy="79" r="6"/><circle cx="47" cy="86" r="3"/><circle cx="68" cy="103" r="6"/><circle cx="263" cy="89" r="5"/><circle cx="278" cy="81" r="3"/></g>
    `,
    dive: `
        <path d="M-40 26H89L86 34H54L30 50H-40Z"/><path d="M-40 21H94V27H-40Z" fill="${cream}"/>
        <g transform="rotate(23 171 93)">
            <path d="M167 134L157 107L168 67L166 16L171 6L179 41L183 76L177 113L173 133Z"/>
            <path d="M161 94L151 66L145 23L151 10L168 50L178 79L172 110Z"/>
            ${shirt("M165 70L182 70L177 115Q173 125 153 115L156 92Z", "M158 85L180 94L179 102L157 94Z")}
            <path d="M165 116L163 140L164 160L171 173L176 166L178 131L177 116Q170 109 165 116Z"/>
            <circle cx="157" cy="128" r="11"/><circle cx="147" cy="123" r="6"/>
        </g>
        <path stroke="${cream}" stroke-width="3" stroke-dasharray="4 9" fill="none" d="M87 17Q133 -18 179 25"/>
        <path fill="${cream}" d="M20 165L135 158L97 169L236 153L164 169H20Z"/>
    `,
    // the same runner twice, and the one thing they have to agree about
    relay: `
        <g transform="translate(-3 41) scale(.7)">${sprinter()}</g>
        <g transform="translate(93 24) scale(.7)" style="--vest:#ffcf5a">${sprinter()}</g>
        <path fill="${cream}" stroke="currentColor" stroke-width="3" d="M155 62L186 73L183 82L152 71Z"/>
        <path fill="var(--vest)" d="M163 66L177 71L175 78L161 73Z"/>
    `,
    archery: `
        <path d="M126 72L148 60L178 67L168 107L190 128L203 165L190 167L162 132L141 118L120 164L110 162L118 119Z"/>
        ${head(146, 48, 0, true)}
        ${shirt("M126 67L147 57L164 65L160 107L126 110Z", "M124 88L163 71L163 81L123 98Z")}
        <path d="M140 63L103 71L85 79L91 87L126 86L160 68L157 59L125 72L114 70L138 70ZM153 62H215L222 59L227 64L219 72L160 76Z"/>
        <path fill="none" stroke="currentColor" stroke-width="5" d="M195 12Q243 62 195 123"/>
        <path fill="none" stroke="currentColor" stroke-width="2" d="M195 12L149 63L195 123M145 62H241"/>
        <path fill="${cream}" d="M109 159L121 159L136 167L107 168ZM189 162L202 159L217 167H191Z"/>
    `,
    // a gull and an ice cream, neither of whom can see where they are going
    halfTime: `
        <path d="M209 108L226 92L238 96L236 116L247 137L240 158L250 165H229L232 139L219 124L204 142L186 145L185 137L198 133Z"/>
        <path fill="${cream}" d="M188 74Q188 51 220 50Q253 52 253 76Q254 96 236 98Q221 104 205 98Q187 94 188 74Z"/>
        <path d="M193 59L223-8L250 60Q222 45 193 59Z"/>
        <path fill="none" stroke="${cream}" stroke-width="2" d="M203 40L240 50M210 23L246 47M239 32L198 52M231 14L207 45"/>
        <path d="M210 72H217V81H210ZM229 72H236V81H229ZM217 88H228V93H217Z"/>
        <path d="M121 113L138 102L158 104L161 126L183 143L180 166L195 172H168L169 148L145 134L124 150L93 152L89 141L116 136Z"/>
        ${shirt("M121 111L142 100L160 105L160 127L126 130Z", "M121 117L160 112V119L123 124Z")}
        <path d="M122 114L93 126L74 114L69 121L93 137L127 126ZM158 108L188 118L207 104L212 110L190 129L159 122Z"/>
        <path fill="${cream}" d="M96 66Q93 25 137 22Q181 23 181 65Q181 103 138 106Q98 104 96 66Z"/>
        <path fill="var(--vest)" d="M174 58L231 74L176 85Q183 72 174 58Z"/><path d="M176 74L213 78L176 85Q179 80 176 74Z"/>
        <path d="M143 49Q143 41 150 41T157 49T150 60T143 49ZM163 51Q163 44 168 44T173 51T168 60T163 51Z"/>
        <path fill="var(--vest)" d="M102 28L160 8L164 21L107 41Z"/><path fill="${cream}" d="M110 21Q112 5 131 1T158 7L160 13L112 29Z"/>
        <path d="M98 84L79 97L94 96L87 107L107 98Z"/>
        <g fill="${cream}">${sparkle(70, 47, .7)}${sparkle(262, 27, .8)}${sparkle(60, 84, .4)}</g>
    `,
    // three tickets out of the drum, and nobody can see what is on them
    lucky: `
        <g transform="translate(112 105) rotate(-24)"><path fill="${navy}" d="M-31-46H31V-9Q24-9 24 0T31 9V46H-31V9Q-24 9-24 0T-31-9Z"/><path fill="#49c2b4" d="M-26-41H26V-12Q18-8 18 0T26 12V41H-26V12Q-18 8-18 0T-26-12Z"/><path d="M-17-31H17V-23H-17ZM-17 24H10V31H-17Z"/></g>
        <g transform="translate(209 104) rotate(21)"><path fill="${navy}" d="M-31-46H31V-9Q24-9 24 0T31 9V46H-31V9Q-24 9-24 0T-31-9Z"/><path fill="var(--vest)" d="M-26-41H26V-12Q18-8 18 0T26 12V41H-26V12Q-18 8-18 0T-26-12Z"/><path d="M-17-31H17V-23H-17ZM-17 24H10V31H-17Z"/></g>
        <g transform="translate(160 91) rotate(-4)"><path fill="${navy}" d="M-43-65H43V-13Q33-12 33 0T43 13V65H-43V13Q-33 12-33 0T-43-13Z"/><path fill="${cream}" d="M-37-59H37V-18Q26-13 26 0T37 18V59H-37V18Q-26 13-26 0T-37-18Z"/>
            <path d="M-20-17Q-21-43 3-43Q25-42 25-21Q25-8 13-1Q7 3 7 13H-9Q-10-4 1-10Q9-15 9-22Q8-29 2-29Q-5-28-5-17ZM-10 20H8V37H-10Z"/></g>
        <g fill="${cream}">${sparkle(83, 42, .8)}${sparkle(240, 38, 1)}${sparkle(224, 21, .5)}</g>
    `,
    ceremony: `
        <path d="M134 95H186V190H134ZM84 119H132V190H84ZM188 131H236V190H188Z"/>
        <path fill="${cream}" d="M134 95H186V101H134ZM84 119H132V125H84ZM188 131H236V137H188ZM156 118L163 113H168V145H160V123L156 126Z"/>
        <path fill="var(--vest)" d="M139 18H181V24H193Q194 49 176 53Q171 63 164 65V77H174V88H146V77H156V65Q149 63 144 53Q126 49 127 24H139ZM139 31H134Q134 42 141 45Q139 39 139 31ZM181 31Q181 39 179 45Q186 42 186 31Z"/>
        <path fill="${cream}" d="M147 25H152Q152 43 158 53Q148 46 147 25Z"/>
        <g fill="${cream}">${sparkle(108, 48, .9)}${sparkle(216, 57, .7)}${sparkle(204, 21, .5)}${sparkle(98, 88, .45)}</g>
    `,
};

/** Every event has a print; so do the lucky dip and the closing ceremony. */
export type PosterId = StageId | "lucky" | "ceremony";

// Sky, horizon, terrain, foreground, singlet, sun's horizontal position.
const inks: Record<PosterId, [string, string, string, string, string, number]> = {
    sprint:  ["#ed3f40", "#ffab4c", "#d53943", "#982e4d", "#ff4439", 199],
    hurdles: ["#fa6a2e", "#ffce61", "#f25b33", "#bf3745", "#ff7737", 109],
    longJump:["#ee9e23", "#ffe881", "#de7947", "#a83b39", "#fbc639", 135],
    javelin: ["#129a9e", "#a0efbd", "#328979", "#195575", "#18be95", 205],
    swim:    ["#1c92d9", "#8af2ed", "#4475c9", "#214695", "#e24c51", 198],
    poleVault:["#5f8f3a", "#ffe58a", "#3f8263", "#1f5560", "#a4c93f", 118],
    highJump:["#2f8f5f", "#ffd98a", "#2f7a5c", "#1f4f56", "#ff8f4a", 196],
    trampoline:["#e2654a", "#ffe19a", "#9a4a72", "#4a2c60", "#2ab7a4", 163],
    clays:   ["#b8405a", "#ffd089", "#7d4a7e", "#3d2a60", "#f2913a", 172],
    weightlifting:["#a85c38", "#ffcf7d", "#8a4a3a", "#4a2740", "#2ab7a4", 163],
    hammer:  ["#3d62c9", "#ffa8ba", "#715eb3", "#3b407f", "#629dff", 158],
    dive:    ["#d53c83", "#ffbb8b", "#cf4678", "#823a6f", "#fd5d83", 145],
    archery: ["#8147a1", "#ff9f94", "#874792", "#463879", "#ba6de0", 209],
    relay:   ["#4c4a9e", "#ff9d7a", "#5a4a9a", "#2c2a66", "#f2664a", 176],
    halfTime:["#d65a80", "#ffd27a", "#b9486f", "#5c2c5e", "#2a9d8f", 214],
    lucky:   ["#24737f", "#ffdc72", "#3a7b73", "#28425f", "#ee5c3d", 160],
    ceremony:["#c23f5c", "#ffc56b", "#a34566", "#5e2f66", "#f5c54a", 160],
};

function venue(id: PosterId): string {
    if (id === "ceremony") return `<path fill="var(--land)" d="M-650 137H950V540H-650Z"/><path d="M-650 149H950M-650 167H950" stroke="${cream}" stroke-width="2" stroke-opacity=".5"/>`;
    if (id === "sprint" || id === "hurdles" || id === "relay") {
        return `<path fill="var(--land)" d="M-650 113H950V540H-650Z"/>
            <path d="M-650 120H950M-650 136H950M-650 151H950M-650 174H950M-650 202H950M-650 237H950M-650 284H950" stroke="${cream}" stroke-width="2" stroke-opacity=".85"/>
            <path d="M183 113L844 436M212 113L875 394" stroke="${cream}" stroke-width="9" stroke-opacity=".8"/>`;
    }
    if (id === "swim" || id === "dive") {
        return `<path fill="var(--land)" d="M-650 124H950V540H-650Z"/>
            <path fill="${ice}" d="M-100 131L163 127L-100 137ZM224 142L420 127V133ZM-100 154L85 140L23 154L112 145L72 154Z"/>`;
    }
    return `<path fill="var(--land)" d="M-650 122L-100 119Q178 138 420 98H950V540H-650Z"/>
        <path d="M-100 161Q100 163 430 123M-80 184Q92 166 425 154" fill="none" stroke="${cream}" stroke-width="3" stroke-opacity=".5"/>`;
}

function stars(): string {
    return [[82, 26, .55], [147, 41, .4], [201, 57, .32], [244, 21, .7], [262, 61, .29], [46, 45, .41], [289, 42, .45], [101, 62, .38], [158, 16, .28]]
        .map(([x, y, s]) => sparkle(x, y, s)).join("");
}

/** The athlete alone, in the 320 × 180 frame, for tools/capsules.mjs. */
export const cutOf = (id: PosterId): string => cuts[id];

/** The selection cards and pre-event cards use the same print. */
export function poster(id: PosterId): HTMLElement {
    const [sky, light, land, shore, vest, x] = inks[id];
    const art = icon(`<svg viewBox="59 0 202 180" aria-hidden="true" focusable="false">
        <g class="poster-sky">
            <g class="sunset" transform="translate(${x} 97)" fill="${cream}">
                <circle r="78" opacity=".1"/><circle r="68" opacity=".22"/><circle r="59"/>
            </g>
            <g class="moon" fill="${cream}">
                <g transform="translate(${x} 60)"><circle r="46" opacity=".16"/><circle r="38"/></g>
                ${stars()}
            </g>
            <path fill="var(--light)" opacity=".65" d="M-50 55L128 50L81 57ZM164 74L295 65L371 70ZM-20 87L103 81L86 86Z"/>
            <path fill="var(--land)" d="M-650 109L-98 42L74 89L122 83L210 102L258 86L280 90L370 52L420 89L950 80V121H-650Z"/>
            <g fill="var(--shore)">
                <path d="M-650 93L-100 84L79 102L182 112L227 108L277 95L412 81L950 97V210H-650Z"/>
                ${tree(38, 111, .9, 13)}${tree(59, 113, .45, -13)}${tree(279, 115, .61, -11)}${tree(300, 109, .8, 7)}
            </g>
        </g>
        ${venue(id)}
        <g class="cut" fill="currentColor" color="${navy}">${cuts[id]}</g>
    </svg>`, "poster");
    for (const [k, value] of Object.entries({ sky, light, land, shore, vest })) art.style.setProperty(`--${k}`, value);
    return art;
}

/** Sunset over the coast, shared between the title sticker and Circuit button. */
export function coast(): HTMLElement {
    return icon(`<svg viewBox="0 0 490 176" aria-hidden="true" focusable="false">
        <g fill="#ff9846">
            <circle cx="351" cy="130" r="122" opacity=".13"/><circle cx="351" cy="130" r="112" opacity=".48"/>
        </g>
        <circle cx="351" cy="130" r="102" fill="#ffbf37"/>
        <path fill="#ffdf69" d="M252 105A102 102 0 0 1 450 105Z"/>
        <path fill="#ff8237" d="M251 109H450V113H251ZM249 119H453V126H249ZM249 131H453L451 142H250Z"/>
        <path fill="#f13c47" d="M251 147H452L448 169H256Z"/>
        <path d="M152 121L238 116L193 127M398 90L467 86L432 91M222 70L344 65L276 72" fill="${cream}"/>
        <g fill="${navy}" stroke="${navy}" stroke-width="1.8">
            ${tree(396, 165, 1.46, -12)}${tree(416, 171, 1.15, 13)}${tree(449, 176, .67, 15)}
            <path d="M0 163L190 120L235 141L251 139V110H259V137H267V125H275V108H281V139H288V118H297V131H303V111H315V139H325V128H340V142Q362 151 373 147L412 133L435 139L459 124L481 143V176H0Z"/>
        </g>
        <g fill="${cream}">${sparkle(220, 30, 1.1)}${sparkle(255, 46, .52)}${sparkle(444, 34, 1.32)}${sparkle(466, 63, .46)}</g>
    </svg>`, "coast");
}
