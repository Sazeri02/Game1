import { Color3, DynamicTexture, Texture, type Scene } from "../engine/babylon";
import { NATIONS, type Nation } from "../game/nations";
import { FONT_DISPLAY } from "../world/paint";
import type { Appearance } from "./appearance";
import { paintVest } from "./wardrobe";

/**
 * Each team has two cut pieces of jersey, front and back. The artwork is drawn in
 * millimetres from the centre of the chest, then sampled in the skinned mesh's rest
 * coordinates. Sleeve and side bindings hide the join. A single mipmapped texture
 * carries the illustration, crest and back lettering for every event the athlete plays.
 */
const paper = "#fff4dc";
const ink = "#141634";
const gold = "#ffb83f";

export function teamFabric(scene: Scene, app: Appearance, code?: string): DynamicTexture | null {
    if (app.vest) {
        const vest = app.vest;
        return printed(scene, "vest-" + vest, (c, rear) => paintVest(c, vest, rear));
    }
    // A saved explicit pattern or custom palette stays under the player's control.
    if (app.kitPattern) return null;
    const team = NATIONS.find((n) =>
        (!code || n.code === code) &&
        n.kit.top === app.top && n.kit.accent === app.topAccent && n.kit.shorts === app.shorts);
    if (!team) return null;
    return printed(scene, "jersey-" + team.code, (c, rear) => screenPrint(c, team, rear));
}

function printed(scene: Scene, name: string, paint: (c: CanvasRenderingContext2D, rear: boolean) => void): DynamicTexture {
    const fabric = new DynamicTexture(name, { width: 512, height: 256 }, scene, true, Texture.TRILINEAR_SAMPLINGMODE);
    fabric.wrapU = fabric.wrapV = Texture.CLAMP_ADDRESSMODE;
    const c = fabric.getContext() as unknown as CanvasRenderingContext2D;
    for (const rear of [false, true]) {
        c.save();
        c.translate(rear ? 384 : 128, 0);
        c.scale(2 / 3, 2 / 3);
        c.translate(0, 140);
        c.beginPath();
        c.rect(-192, -140, 384, 384);
        c.clip();
        paint(c, rear);
        c.restore();
    }
    fabric.update(true);
    return fabric;
}

function screenPrint(c: CanvasRenderingContext2D, team: Nation, rear: boolean): void {
    const { top: main, accent, shorts } = team.kit;
    const light = Color3.FromHexString(main).toLuminance() > 0.64;
    const text = light ? ink : paper;
    const rect = (x: number, y: number, width: number, height: number, color: string) => {
        c.fillStyle = color;
        c.fillRect(x, y, width, height);
    };
    const disk = (x: number, y: number, radius: number, color: string) => {
        c.beginPath();
        c.arc(x, y, radius, 0, 2 * Math.PI);
        c.fillStyle = color;
        c.fill();
    };
    const shape = (color: string, ...points: number[]) => {
        c.beginPath();
        c.moveTo(points[0], points[1]);
        for (let i = 2; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);
        c.closePath();
        c.fillStyle = color;
        c.fill();
    };
    const star = (x: number, y: number, r: number, color: string) => {
        const points: number[] = [];
        for (let i = 0; i < 10; ++i) {
            const d = i % 2 === 0 ? r : r * 0.45;
            const a = Math.PI * i / 5;
            points.push(x + d * Math.sin(a), y - d * Math.cos(a));
        }
        shape(color, ...points);
    };
    const arc = (color: string, width: number, x: number, y: number, r: number) => {
        c.beginPath();
        c.arc(x, y, r, 0, Math.PI * 2);
        c.lineWidth = width;
        c.strokeStyle = color;
        c.stroke();
    };
    const chevron = (color: string, y: number, height: number, drop: number) =>
        shape(color, -196, y, 0, y + drop, 196, y, 196, y + height, 0, y + drop + height, -196, y + height);
    const sash = (color: string, shift: number, height: number) =>
        shape(color, -198, 191 + shift, 198, -74 + shift, 198, -74 + shift + height, -198, 191 + shift + height);
    rect(-192, -140, 384, 384, main);
    switch (team.code) {
        case "GBR":
            // Foreshortened Union flag, bursting from the shoulder into a diagonal sash.
            shape(paper, -192, -126, 192, 141, 192, 195, -192, -72);
            shape(accent, -192, -115, 192, 152, 192, 175, -192, -92);
            sash(paper, -46, 116);
            sash(accent, -26, 79);
            sash("#bd183e", 29, 24);
            sash("#8ca0f4", 82, 6);
            break;
        case "USA":
            for (let i = 0; i < 4; ++i) chevron(i % 2 === 0 ? accent : paper, -48 + 28 * i, 29, 100);
            for (let i = -2; i <= 2; ++i) star(i * 40, 23 - Math.abs(i) * 20, 15, paper);
            break;
        case "NGR":
            // Alternating woven lozenges, laid over the emerald ground in offset rows.
            for (let row = -1; row < 7; row++) {
                const y = row * 49;
                for (let i = -3; i <= 3; i++) {
                    const x = 73 * (i + (row % 2) * 0.5);
                    const tone = (i + row) % 2 === 0 ? "#21bf72" : "#066446";
                    shape(tone, x - 34, y, x, y - 44, x + 34, y, x, y + 44);
                    shape(main, x - 15, y, x, y - 19, x + 15, y, x, y + 19);
                }
            }
            chevron(paper, -75, 39, 131);
            chevron("#b2f248", -27, 10, 131);
            chevron(paper, 113, 17, 86);
            break;
        case "JPN":
            for (let i = 0; i < 6; i++) arc("#fab3a3", 3.5, 37, 62, 110 + 14 * i);
            disk(37, 62, 96, accent);
            for (let i = 0; i < 4; i++) rect(-192, 81 + i * 17, 384, 2 + i * 2, main);
            break;
        case "SWE":
        case "NOR":
        case "FIN":
        case "DEN": {
            const border = team.code === "NOR" ? shorts : text;
            rect(-86, -140, 58, 384, accent);
            rect(-192, 48, 384, 58, accent);
            rect(-72, -140, 30, 384, border);
            rect(-192, 62, 384, 30, border);
            for (let i = 0; i < 3; i++) rect(-192, 116 + 13 * i, 384, 7 - 1.5 * i, accent);
            break;
        }
        case "ESP":
        case "CHN": {
            const x = team.code === "ESP" ? 127 : -128;
            const y = 4;
            for (let i = 0; i < 24; i++) {
                const angle = i * Math.PI / 12;
                const span = 0.12;
                shape("#eb3c27", x, y, x + 460 * Math.cos(angle), y + 460 * Math.sin(angle),
                    x + 460 * Math.cos(angle + span), y + 460 * Math.sin(angle + span));
            }
            disk(x, y, 66, accent);
            arc(accent, 19, x, y, 92);
            arc(accent, 6, x, y, 115);
            arc(accent, 4, x, y, 129);
            if (team.code === "CHN") star(52, 55, 34, accent);
            break;
        }
        case "JAM":
            chevron(ink, -93, 172, 164);
            chevron(accent, -112, 104, 164);
            chevron("#81e952", 4, 18, 164);
            chevron(accent, 91, 52, 164);
            break;
        case "COL":
        case "ETH":
        case "GER":
        case "BEL": {
            const mid = team.code === "COL" || team.code === "GER" ? "#e82c3f" : shorts;
            const tail = team.code === "GER" ? gold : accent;
            const y = team.code === "ETH" ? -5 : 29;
            chevron(accent, y, 38, 56);
            chevron(mid, y + 38, 33, 56);
            chevron(tail, y + 80, 10, 56);
            chevron(tail, y + 99, 5, 56);
            break;
        }
        case "AUS":
        case "BRA":
        case "IND":
        case "KOR": {
            const tone = main === "#ffcd00" ? "#05442f" : shorts;
            for (const [i, color] of [accent, paper, tone, accent].entries()) {
                arc(color, 33 - 5 * i, 229, 326, 374 - i * 35);
            }
            for (const [x, y, size] of [[-97, -11, 15], [-59, 7, 8], [-76, 35, 11]]) star(x, y, size, tone);
            break;
        }
        case "FRA":
        case "ITA":
        case "MEX":
        case "IRL":
        case "ARG": {
            const third = team.code === "ARG" ? "#5292cc" : team.code === "IRL" ? paper : "#f14145";
            for (const x of [-154, -84, -14, 56, 126]) {
                shape(accent, x + 5, -132, x + 40, -132, x - 20, 261, x - 36, 261);
                shape(third, x - 1, -132, x + 5, -132, x - 36, 261, x - 41, 261);
            }
            if (team.code === "ITA") rect(-192, 103, 384, 12, "#14955b");
            break;
        }
        case "POL":
        case "CAN":
        case "SUI":
        case "TUR":
            for (const side of [-1, 1]) {
                c.save();
                c.scale(side, 1);
                shape(accent, 172, -140, 192, -140, 192, 244, 93, 244, 32, 152, 104, 41);
                shape(accent, 114, -140, 141, -140, 20, 144, 0, 144);
                c.restore();
            }
            chevron(accent, 121, 120, 55);
            break;
        default:
            sash(accent, -45, 66);
            sash(shorts, 27, 28);
            sash(accent, 61, 10);
            for (let i = 0; i < 4; i++) star(-113 + i * 34, 65 - 23 * i, 11, accent);
            break;
    }
    // A low-contrast jacquard catches highlights on broad areas of solid colour.
    c.globalAlpha = 0.07;
    for (let i = -39; i < 32; i++) {
        const x = i * 10;
        shape(text, x + 139, -140, x + 142, -140, x - 102, 244, x - 105, 244);
    }
    c.globalAlpha = 1;
    if (rear) {
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.font = "italic 900 102px " + FONT_DISPLAY;
        c.lineWidth = 13;
        c.lineJoin = "round";
        c.strokeStyle = light ? paper : ink;
        c.strokeText(team.code, -4, 60, 212);
        c.fillStyle = text;
        c.fillText(team.code, -4, 60, 212);
        return;
    }
    // Flag patch sewn above the bib, with a gilded edge and a shallow shadow.
    c.save();
    c.translate(80, -21);
    const shield = (scale: number, color: string) => {
        c.save();
        c.scale(scale, scale);
        shape(color, -31, -25, 31, -25, 29, 7, 21, 20, 0, 32, -21, 20, -29, 7);
        c.restore();
    };
    shield(1.02, ink);
    shield(0.91, gold);
    shield(0.8, ink);
    c.clip();
    c.translate(-26, -20);
    team.draw(c, 52, 46);
    c.restore();
}
