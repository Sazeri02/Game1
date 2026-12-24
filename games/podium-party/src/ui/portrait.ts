import type { Accessory, Appearance, HairStyle } from "../characters/appearance";
import { icon } from "./icons";

// The accreditation portrait is drawn from the same editable colours, haircut
// and accessories as the player. All paths are in a 100 × 100 photo aperture.
const fringe: Record<HairStyle, string> = {
    bald: "",
    crop: "M16 47V34Q17 10 51 11T85 48L78 34Q43 27 21 37Z",
    spiky: "M16 47Q8 26 25 17L17 13Q27 8 46 11L43 4Q59 4 66 12L72 6L72 17L91 13Q98 20 80 31L84 46L76 33Q59 39 42 30Q34 37 23 35Z",
    ponytail: "M15 53Q7 11 46 9T84 49L78 37Q42 39 36 25Q35 38 21 38Z",
    bob: "M15 66Q-2 7 51 9Q96 8 88 67L76 38H61L58 27L56 38L21 39Z",
    afro: "M18 57Q-1 54 7 38Q-2 26 14 19Q14 6 32 10Q42-4 55 6Q71-2 76 12Q95 12 90 27Q104 43 83 59L77 37Q69 38 62 33Q50 40 41 33Q26 38 21 35Z",
    buns: "M16 50Q10 12 45 13T84 49L79 32Q57 34 51 24Q38 35 21 33Z",
    mohawk: "M39 30L35 9L44 14L48 2L56 12L65 7L63 28L52 35Z",
    long: "M15 53Q5 10 48 8Q89 5 88 60L78 43Q53 35 44 22Q39 35 21 38Z",
    curly: "M16 49Q6 41 13 31Q5 18 25 17Q26 6 42 11Q50 2 62 12Q75 8 79 21Q95 24 84 47L77 37Q68 43 59 34Q50 42 40 34Q32 42 23 35Z",
};

/** The rest of what there is to wear on a head, as a photo booth would see it. */
const line = 'stroke="#211633" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"';
const worn: Partial<Record<Accessory, string>> = {
    plaster: `<g ${line} fill="#f3c9a0"><rect x="17" y="65" width="21" height="7" rx="3.5" transform="rotate(35 27 68)"/><rect x="17" y="65" width="21" height="7" rx="3.5" transform="rotate(-38 27 68)"/></g>`,
    sleepMask: `<path ${line} fill="#6b4fa0" d="M16 33Q18 17 50 17T84 33Q80 45 65 43Q54 41 50 35Q46 41 35 43Q20 45 16 33Z"/><g fill="none" stroke="#fff1d6" stroke-width="2.2" stroke-linecap="round"><path d="M25 31Q34 38 42 31M58 31Q66 38 75 31"/></g>`,
    pencil: `<path ${line} fill="#ffc42e" d="M7 58L11 53L31 21L25 18L5 50Z"/><path ${line} fill="#f4d6a4" d="M31 21L25 18L34 9Z"/>`,
    filmShades: `<path ${line} fill="#1b1730" d="M14 46Q34 43 47 50Q50 48 53 50Q66 43 86 46Q86 70 68 70Q56 70 53 57Q50 54 47 57Q44 70 32 70Q14 70 14 46Z"/><path d="M22 51L30 50M60 53L68 51" stroke="#fff" opacity=".6" stroke-width="2.4"/>`,
    paperCrown: `<path ${line} fill="#ffc62f" d="M17 33L14 9L27 19L36 3L49 17L62 3L72 19L86 9L83 33Q50 25 17 33Z"/>`,
    helmet: `<path ${line} fill="#e0a75c" d="M14 47Q8 5 50 5T86 47Q78 35 50 34T14 47Z"/><path d="M33 9Q28 20 28 36M50 5V34M67 9Q72 20 72 36" stroke="#8c3f22" stroke-width="3" fill="none"/>`,
    bobble: `<path ${line} fill="#2f5fc4" d="M15 40Q12 9 50 9T85 40Z"/><path fill="#fff1d6" d="M17 27Q50 18 83 27L84 33Q50 24 16 33Z"/><path ${line} fill="#e8432f" d="M12 45Q12 34 50 33T88 45Q50 38 12 45Z"/><circle ${line} fill="#fff1d6" cx="50" cy="8" r="7.5"/>`,
    headset: `<path d="M13 50Q8 4 50 4T87 50" fill="none" stroke="#22203a" stroke-width="5"/><g ${line}><rect x="6" y="42" width="13" height="25" rx="6" fill="#e8432f"/><rect x="81" y="42" width="13" height="25" rx="6" fill="#e8432f"/></g><path d="M12 66Q17 81 36 77" fill="none" stroke="#22203a" stroke-width="3"/><circle cx="38" cy="76" r="4" fill="#ffc83d" stroke="#22203a" stroke-width="1.6"/>`,
    shells: `<g ${line} fill="#fff6e4"><circle cx="28" cy="88" r="4"/><circle cx="39" cy="92" r="4.6"/><circle cx="61" cy="92" r="4.6"/><circle cx="72" cy="88" r="4"/></g><circle ${line} fill="#ffd9c2" cx="50" cy="94" r="5.4"/>`,
};

export function portrait(a: Appearance): HTMLElement {
    const hair = a.hairStyle;
    const glasses = a.accessory === "glasses" || a.accessory === "shades";
    const eye = `<path d="M29 47Q35 43 41 46" fill="none" stroke="var(--hair)" stroke-width="2.8" stroke-linecap="round"/>
        <ellipse cx="35" cy="57" rx="7.5" ry="9" fill="#fff5dc" stroke="#17172c" stroke-width="1.4"/>
        <ellipse cx="36" cy="57" rx="5.8" ry="7.4" fill="var(--eye)"/>
        <circle cx="35" cy="54" r="2.3" fill="white"/><circle cx="39" cy="60" r="1.2" fill="white"/>
        ${a.lashes ? '<path fill="#211633" d="M30 54L23 46L31 50L32 46L35 49Z"/>' : ""}`;
    const p = icon(`<svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">
        <g fill="var(--hair)" stroke="#211633" stroke-width="2">
            ${hair === "buns" ? '<circle cx="23" cy="20" r="16"/><circle cx="78" cy="20" r="16"/>' : ""}
            ${hair === "ponytail" ? '<path d="M64 19Q104 3 97 70Q92 59 84 61L61 28Z"/>' : ""}
            ${hair === "long" || hair === "bob" ? `<rect x="12" y="20" width="76" height="${hair === "long" ? 80 : 56}" rx="18"/>` : ""}
        </g>
        <path fill="var(--kit)" stroke="#211633" stroke-width="3" d="M7 104Q11 78 50 78Q89 78 93 104Z"/>
        <path fill="var(--trim)" d="M21 88L50 96L79 88L84 92L50 102L16 92Z"/>
        <g stroke="#241733" stroke-width="2.4" fill="var(--skin)">
            <ellipse cx="18" cy="54" rx="8" ry="10"/><ellipse cx="82" cy="54" rx="8" ry="10"/>
            <path d="M50 13C6 13 4 85 50 85S94 13 50 13Z"/>
        </g>
        <path d="M23 67Q51 88 78 66Q53 100 23 67Z" fill="#b42e36" opacity=".23"/>
        <path fill="var(--hair)" d="${fringe[hair] ?? ""}" stroke="#211633" stroke-width="1.8" stroke-linejoin="round"/>
        ${a.accessory === "headband" || a.accessory === "sweatbands" ? '<path d="M17 35Q52 26 83 35V44Q52 36 17 44Z" stroke="#211633" fill="var(--acc)" stroke-width="1.5"/><path d="M17 40Q52 31 83 40" stroke="var(--trim)" stroke-width="3" fill="none"/>' : ""}
        ${a.accessory === "laurel" ? '<path d="M50 33Q22 36 13 15Q8 37 50 39Q92 37 87 15Q78 36 50 33Z" fill="#ffce36"/>' : ""}
        ${eye}<g transform="translate(100) scale(-1 1)">${eye}</g>
        ${glasses ? `<g fill="${a.accessory === "shades" ? "#1c2042" : "none"}" stroke="#20152b" stroke-width="3"><circle cx="35" cy="57" r="11"/><circle cx="65" cy="57" r="11"/><path d="M46 56Q50 53 54 56"/></g><path stroke="#fff" opacity=".78" stroke-width="2" d="M30 56L35 51M60 56L65 51"/>` : ""}
        ${worn[a.accessory] ?? ""}
        <path d="M42 70Q50 79 58 70" stroke="#62222d" stroke-width="2.7" fill="none" stroke-linecap="round"/>
    </svg>`, "portrait");
    // Profile data never enters the SVG markup.
    for (const [name, value] of Object.entries({ skin: a.skin, hair: a.hair, eye: a.eyes, kit: a.top, trim: a.topAccent, acc: a.accessoryColor })) {
        p.style.setProperty(`--${name}`, value);
    }
    return p;
}
