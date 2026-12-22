import { tr } from "../text/t";
import type { Accessory } from "./appearance";

// What there is to wear that is nobody's national kit. All of it is earned (game/unlocks.ts, by the
// same names) and none of it is any faster.

export type Footwear = "slippers" | "wellies" | "sunsets" | "quicks";
export const FOOTWEAR: readonly Footwear[] = ["slippers", "sunsets", "wellies", "quicks"];

export type Vest = "broadcast" | "dots" | "tux" | "testCard" | "deckchair" | "knit" | "clubVest" | "blazer";
export const VESTS: readonly Vest[] = ["broadcast", "dots", "testCard", "deckchair", "tux", "knit", "clubVest", "blazer"];

/** The colours of a vest, for its trim, the shorts and the portrait. */
export const VEST_COLORS: Record<Vest, { top: string; accent: string; shorts: string }> = {
    broadcast: { top: "#1c1a36", accent: "#ffc83d", shorts: "#1c1a36" },
    dots: { top: "#fff1d6", accent: "#e23d2c", shorts: "#e23d2c" },
    tux: { top: "#1b1a2c", accent: "#fff4dc", shorts: "#1b1a2c" },
    testCard: { top: "#e9e2d0", accent: "#2a9d8f", shorts: "#3a3850" },
    deckchair: { top: "#2a9d8f", accent: "#fff1d6", shorts: "#22305c" },
    knit: { top: "#a8372c", accent: "#fff1d6", shorts: "#5a3a2a" },
    clubVest: { top: "#7f9fc4", accent: "#fff1d6", shorts: "#33415f" },
    blazer: { top: "#1f6f68", accent: "#ffc83d", shorts: "#fff1d6" },
};

type Paint = CanvasRenderingContext2D;
const paper = "#fff4dc";
const ink = "#141634";

/** Draws a vest in millimetres from the centre of the chest, as teamKit.ts does the nations'. */
export function paintVest(c: Paint, vest: Vest, rear: boolean): void {
    const { top, accent } = VEST_COLORS[vest];
    const rect = (x: number, y: number, w: number, h: number, color: string) => {
        c.fillStyle = color;
        c.fillRect(x, y, w, h);
    };
    const disk = (x: number, y: number, r: number, color: string) => {
        c.beginPath();
        c.arc(x, y, r, 0, Math.PI * 2);
        c.fillStyle = color;
        c.fill();
    };
    const shape = (color: string, ...p: number[]) => {
        c.beginPath();
        c.moveTo(p[0], p[1]);
        for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
        c.closePath();
        c.fillStyle = color;
        c.fill();
    };
    rect(-192, -140, 384, 384, top);
    switch (vest) {
        case "broadcast": {
            // the station's own sunrise, coming up over five bands
            const bands = ["#e8432f", "#f28c38", "#ffc83d", "#2a9d8f", "#2f5fc4"];
            bands.forEach((b, i) => rect(-192, 88 + i * 19, 384, 19, b));
            c.save();
            c.beginPath();
            c.rect(-192, -140, 384, 228);
            c.clip();
            for (let i = 0; i <= 12; i++) {
                const a = Math.PI * (i / 12);
                shape(accent, Math.cos(a - 0.05) * 84, 88 - Math.sin(a - 0.05) * 84, Math.cos(a) * 112, 88 - Math.sin(a) * 112, Math.cos(a + 0.05) * 84, 88 - Math.sin(a + 0.05) * 84);
            }
            disk(0, 88, 72, accent);
            c.restore();
            break;
        }
        case "dots":
            for (let row = -3; row < 6; row++) for (let i = -4; i <= 4; i++) disk((i + (row & 1) * 0.5) * 62, row * 46, 19, accent);
            break;
        case "tux":
            if (rear) break;
            shape(paper, -72, -140, 72, -140, 0, 150);
            shape("#34324c", -76, -140, -118, -60, -88, -36, -100, -20, 0, 168, 0, 146);
            shape("#34324c", 76, -140, 118, -60, 88, -36, 100, -20, 0, 168, 0, 146);
            shape("#d8332b", -44, -86, 0, -66, -44, -42);
            shape("#d8332b", 44, -86, 0, -66, 44, -42);
            disk(0, -64, 10, "#a91f22");
            for (let i = 0; i < 4; i++) disk(0, -26 + i * 36, 6, ink);
            shape("#d8332b", 98, 20, 122, 8, 128, 26, 106, 36);
            break;
        case "blazer":
            // striped, with the station's badge on the pocket and a pencil in it
            for (let i = -4; i <= 4; i++) rect(i * 44 - 5, -140, 10, 384, "#2f8c80");
            if (rear) break;
            shape(paper, -40, -140, 40, -140, 0, 10);
            shape("#d8332b", -13, -122, 13, -122, 0, 6);
            shape("#174f4c", -44, -140, -92, -52, -62, -30, -76, -12, 0, 92, 0, 14);
            shape("#174f4c", 44, -140, 92, -52, 62, -30, 76, -12, 0, 92, 0, 14);
            for (const y of [120, 176]) disk(0, y, 8, accent);
            rect(70, 10, 62, 56, "#174f4c");
            disk(101, 40, 17, accent);
            rect(80, 40, 42, 20, "#174f4c");
            rect(76, -22, 7, 34, "#e8432f");
            shape(paper, 76, -22, 83, -22, 79.5, -34);
            break;
        case "testCard": {
            for (let i = -4; i <= 4; i++) {
                rect(i * 46 - 1.5, -140, 3, 384, "#b9b3a6");
                rect(-192, i * 46 - 1.5, 384, 3, "#b9b3a6");
            }
            ["#f6e04a", "#48c5d9", "#4fb457", "#d6479a", "#e03a2c", "#2f55c0"].forEach((b, i) => rect(-138 + i * 46, 92, 46, 60, b));
            for (let i = 0; i < 6; i++) rect(-138 + i * 46, 152, 46, 26, `hsl(40 8% ${10 + i * 16}%)`);
            disk(0, 0, 84, ink);
            disk(0, 0, 77, paper);
            c.save();
            c.beginPath();
            c.arc(0, 0, 77, 0, Math.PI * 2);
            c.clip();
            // whoever it is, they are winning at noughts and crosses
            rect(-80, -8, 160, 90, "#2a9d8f");
            disk(0, -8, 40, "#eab38f");
            shape("#7a3a22", -42, -8, -38, -46, 0, -62, 38, -46, 42, -8, 26, -26, -26, -26);
            disk(-14, -8, 5, ink);
            disk(14, -8, 5, ink);
            rect(-50, 34, 100, 60, "#e8432f");
            c.restore();
            break;
        }
        case "deckchair":
            for (let i = -4; i <= 4; i++) {
                rect(i * 48 - 12, -140, 24, 384, i % 2 ? "#ffc83d" : accent);
                rect(i * 48 - 16, -140, 3, 384, "#1d7268");
                rect(i * 48 + 13, -140, 3, 384, "#1d7268");
            }
            break;
        case "knit": {
            // hand-knitted by somebody's mother: a yoke of stitches, a reindeer, and every row a little out
            const stitch = (x: number, y: number, color: string) => shape(color, x - 6, y - 7, x, y, x + 6, y - 7, x + 6, y, x, y + 8, x - 6, y);
            for (let y = -140, k = 0; y < 244; y += 12, k++) for (let x = -192; x < 192; x += 12) {
                const m = ((x / 12) | 0) + 16;
                const band = k % 10;
                if (band === 2 || band === 6) stitch(x, y, accent);
                else if (band === 3 && m % 4 !== 0) stitch(x, y, "#2c6e54");
                else if (band === 4 && m % 4 === 2) stitch(x, y, accent);
                else if (band === 5 && m % 4 !== 0) stitch(x, y, "#2c6e54");
                else stitch(x, y, (k + m) % 2 ? "#a8372c" : "#b84234");
            }
            if (!rear) {
                const D = ["..x...x.....", ".xxx.xxx....", "..xx.xx.....", "...xxx......", "..xxx.......", ".xxxxxxxxxx.", "...xxxxxxxxx", "...xxxxxxxx.", "...x.x..x.x.", "...x.x..x.x."];
                rect(-78, -66, 156, 132, "#a8372c");
                D.forEach((row, r) => [...row].forEach((ch, q) => ch === "x" && stitch(-66 + q * 12, -48 + r * 12, accent)));
                stitch(-66, -24, "#ffc83d");
            }
            break;
        }
        case "clubVest":
            // forty summers of washing
            rect(-192, 18, 384, 62, "#eadfc6");
            rect(-192, 28, 384, 42, "#a8504a");
            c.globalAlpha = 0.22;
            for (let i = 0; i < 40; i++) rect(-192 + ((i * 97) % 384), -140 + ((i * 61) % 384), 30 + (i % 5) * 8, 3, "#dbe6f2");
            c.globalAlpha = 1;
            if (!rear) {
                // and one honest patch
                rect(70, 112, 62, 54, "#93b0d0");
                c.setLineDash([9, 6]);
                c.lineWidth = 3.5;
                c.strokeStyle = "#33415f";
                c.strokeRect(74, 116, 54, 46);
                c.setLineDash([]);
            }
            break;
    }
}

export const FOOTWEAR_NAMES: Record<Footwear, string> = { slippers: tr("Slippers"), sunsets: tr("Sunset fades"), wellies: tr("Wellies"), quicks: tr("Vance’s quicks") };
export const VEST_NAMES: Record<Vest, string> = { broadcast: tr("The broadcast vest"), dots: tr("Polka dots"), testCard: tr("Test card"), deckchair: tr("Deckchair"), tux: tr("Dinner jacket"), knit: tr("Mrs Wrona’s jumper"), clubVest: tr("Duval’s first vest"), blazer: tr("Babs’s second-best blazer") };
export const ACCESSORY_NAMES: Record<Accessory, string> = {
    none: tr("None"), headband: tr("Headband"), glasses: tr("Glasses"), wristbands: tr("Wristbands"), shades: tr("Shades"), sweatbands: tr("Sweatbands"), laurel: tr("Laurel"),
    plaster: tr("Plaster"), sleepMask: tr("Sleep mask"), pencil: tr("Pencil"), filmShades: tr("Film-star shades"), paperCrown: tr("Paper crown"), shells: tr("Shells"), watch: tr("Watch"), helmet: tr("Old helmet"), bobble: tr("Bobble hat"), headset: tr("Headset"),
};
/** Hats go over a haircut, and some haircuts have to give way. */
export const HATS: readonly Accessory[] = ["helmet", "bobble"];
