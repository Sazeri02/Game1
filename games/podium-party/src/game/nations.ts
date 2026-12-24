import { t, tr } from "../text/t";
/** Nations with simplified, procedurally drawn flags and team kit colours. */
export interface Nation {
    code: string;
    name: string;
    kit: { top: string; accent: string; shorts: string };
    region: keyof typeof NAMES;
    draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
}

type Ctx = CanvasRenderingContext2D;

const vstripes =
    (...cols: string[]) =>
    (c: Ctx, w: number, h: number) =>
        cols.forEach((col, i) => {
            c.fillStyle = col;
            c.fillRect(Math.floor((i * w) / cols.length), 0, Math.ceil(w / cols.length) + 1, h);
        });

const hstripes =
    (...cols: string[]) =>
    (c: Ctx, w: number, h: number) =>
        cols.forEach((col, i) => {
            c.fillStyle = col;
            c.fillRect(0, Math.floor((i * h) / cols.length), w, Math.ceil(h / cols.length) + 1);
        });

function star(c: Ctx, cx: number, cy: number, r: number, color: string, rot = -Math.PI / 2): void {
    c.fillStyle = color;
    c.beginPath();
    for (let i = 0; i < 10; i++) {
        const rr = i % 2 ? r * 0.42 : r;
        const a = rot + (i * Math.PI) / 5;
        c.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
    }
    c.closePath();
    c.fill();
}

function circle(c: Ctx, x: number, y: number, r: number, col: string): void {
    c.fillStyle = col;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
}

function nordic(bg: string, cross: string, inner?: string) {
    return (c: Ctx, w: number, h: number) => {
        c.fillStyle = bg;
        c.fillRect(0, 0, w, h);
        const t = h * 0.22;
        const x = w * 0.36;
        c.fillStyle = cross;
        c.fillRect(x - t / 2, 0, t, h);
        c.fillRect(0, h / 2 - t / 2, w, t);
        if (inner) {
            const ti = t * 0.5;
            c.fillStyle = inner;
            c.fillRect(x - ti / 2, 0, ti, h);
            c.fillRect(0, h / 2 - ti / 2, w, ti);
        }
    };
}

function unionJack(c: Ctx, w: number, h: number): void {
    c.fillStyle = "#012169";
    c.fillRect(0, 0, w, h);
    c.save();
    c.lineCap = "butt";
    c.strokeStyle = "#ffffff";
    c.lineWidth = h * 0.2;
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(w, h);
    c.moveTo(w, 0);
    c.lineTo(0, h);
    c.stroke();
    c.strokeStyle = "#c8102e";
    c.lineWidth = h * 0.07;
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(w, h);
    c.moveTo(w, 0);
    c.lineTo(0, h);
    c.stroke();
    c.restore();
    c.fillStyle = "#ffffff";
    c.fillRect(w / 2 - h * 0.17, 0, h * 0.34, h);
    c.fillRect(0, h / 2 - h * 0.17, w, h * 0.34);
    c.fillStyle = "#c8102e";
    c.fillRect(w / 2 - h * 0.1, 0, h * 0.2, h);
    c.fillRect(0, h / 2 - h * 0.1, w, h * 0.2);
}

export const NATIONS: Nation[] = [
    { code: "JPN", name: tr("Japan"), region: "jp", kit: { top: "#ffffff", accent: "#d7263d", shorts: "#d7263d" }, draw: (c, w, h) => (hstripes("#ffffff")(c, w, h), circle(c, w / 2, h / 2, h * 0.3, "#bc002d")) },
    { code: "GBR", name: tr("Great Britain"), region: "anglo", kit: { top: "#1d3a8a", accent: "#e63946", shorts: "#ffffff" }, draw: unionJack },
    { code: "USA", name: tr("United States"), region: "anglo", kit: { top: "#1d3a8a", accent: "#e63946", shorts: "#ffffff" }, draw: (c, w, h) => {
        hstripes(...Array.from({ length: 13 }, (_, i) => (i % 2 ? "#ffffff" : "#b22234")))(c, w, h);
        c.fillStyle = "#3c3b6e";
        c.fillRect(0, 0, w * 0.42, h * (7 / 13));
        for (let r = 0; r < 4; r++) for (let k = 0; k < 5; k++) circle(c, w * 0.05 + k * w * 0.08, h * 0.07 + r * h * 0.12, h * 0.025, "#fff");
    } },
    { code: "FRA", name: tr("France"), region: "fr", kit: { top: "#1f4fb4", accent: "#ffffff", shorts: "#1f4fb4" }, draw: vstripes("#0055a4", "#ffffff", "#ef4135") },
    { code: "ITA", name: tr("Italy"), region: "it", kit: { top: "#2f7de1", accent: "#ffffff", shorts: "#ffffff" }, draw: vstripes("#009246", "#ffffff", "#ce2b37") },
    { code: "GER", name: tr("Germany"), region: "de", kit: { top: "#ffffff", accent: "#111111", shorts: "#111111" }, draw: hstripes("#000000", "#dd0000", "#ffce00") },
    { code: "JAM", name: tr("Jamaica"), region: "carib", kit: { top: "#ffd100", accent: "#009b3a", shorts: "#009b3a" }, draw: (c, w, h) => {
        c.fillStyle = "#009b3a";
        c.fillRect(0, 0, w, h);
        c.fillStyle = "#000";
        c.beginPath();
        c.moveTo(0, 0);
        c.lineTo(w / 2, h / 2);
        c.lineTo(0, h);
        c.fill();
        c.beginPath();
        c.moveTo(w, 0);
        c.lineTo(w / 2, h / 2);
        c.lineTo(w, h);
        c.fill();
        c.strokeStyle = "#fed100";
        c.lineWidth = h * 0.14;
        c.beginPath();
        c.moveTo(0, 0);
        c.lineTo(w, h);
        c.moveTo(w, 0);
        c.lineTo(0, h);
        c.stroke();
    } },
    { code: "KEN", name: tr("Kenya"), region: "eafrica", kit: { top: "#c8102e", accent: "#ffffff", shorts: "#000000" }, draw: (c, w, h) => {
        hstripes("#000000", "#ffffff", "#bb0000", "#ffffff", "#006600")(c, w, h);
        c.fillStyle = "#bb0000";
        c.fillRect(0, h * 0.28, w, h * 0.44);
        c.fillStyle = "#000";
        c.fillRect(0, 0, w, h * 0.27);
        c.fillStyle = "#006600";
        c.fillRect(0, h * 0.73, w, h * 0.27);
        c.fillStyle = "#bb0000";
        c.beginPath();
        c.ellipse(w / 2, h / 2, w * 0.08, h * 0.38, 0, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = "#000";
        c.beginPath();
        c.ellipse(w / 2, h / 2, w * 0.045, h * 0.3, 0, 0, Math.PI * 2);
        c.fill();
    } },
    { code: "BRA", name: tr("Brazil"), region: "br", kit: { top: "#ffdf00", accent: "#009c3b", shorts: "#002776" }, draw: (c, w, h) => {
        c.fillStyle = "#009c3b";
        c.fillRect(0, 0, w, h);
        c.fillStyle = "#ffdf00";
        c.beginPath();
        c.moveTo(w * 0.08, h / 2);
        c.lineTo(w / 2, h * 0.1);
        c.lineTo(w * 0.92, h / 2);
        c.lineTo(w / 2, h * 0.9);
        c.fill();
        circle(c, w / 2, h / 2, h * 0.23, "#002776");
    } },
    { code: "CHN", name: tr("China"), region: "cn", kit: { top: "#de2910", accent: "#ffde00", shorts: "#de2910" }, draw: (c, w, h) => {
        c.fillStyle = "#de2910";
        c.fillRect(0, 0, w, h);
        star(c, w * 0.17, h * 0.27, h * 0.17, "#ffde00");
        star(c, w * 0.33, h * 0.1, h * 0.05, "#ffde00", 0.3);
        star(c, w * 0.4, h * 0.2, h * 0.05, "#ffde00", 0.6);
        star(c, w * 0.4, h * 0.35, h * 0.05, "#ffde00");
        star(c, w * 0.33, h * 0.45, h * 0.05, "#ffde00", 0.2);
    } },
    { code: "KOR", name: tr("Korea"), region: "kr", kit: { top: "#ffffff", accent: "#cd2e3a", shorts: "#0047a0" }, draw: (c, w, h) => {
        c.fillStyle = "#fff";
        c.fillRect(0, 0, w, h);
        const r = h * 0.25;
        c.fillStyle = "#cd2e3a";
        c.beginPath();
        c.arc(w / 2, h / 2, r, Math.PI, 0);
        c.fill();
        c.fillStyle = "#0047a0";
        c.beginPath();
        c.arc(w / 2, h / 2, r, 0, Math.PI);
        c.fill();
        circle(c, w / 2 - r / 2, h / 2, r / 2, "#cd2e3a");
        circle(c, w / 2 + r / 2, h / 2, r / 2, "#0047a0");
        c.fillStyle = "#000";
        for (const [x, y] of [
            [0.18, 0.2],
            [0.82, 0.2],
            [0.18, 0.8],
            [0.82, 0.8],
        ])
            for (let k = 0; k < 3; k++) c.fillRect(w * x - w * 0.06, h * y - h * 0.09 + k * h * 0.065, w * 0.12, h * 0.04);
    } },
    { code: "SWE", name: tr("Sweden"), region: "nordic", kit: { top: "#fecc02", accent: "#006aa7", shorts: "#006aa7" }, draw: nordic("#006aa7", "#fecc02") },
    { code: "NOR", name: tr("Norway"), region: "nordic", kit: { top: "#ba0c2f", accent: "#ffffff", shorts: "#00205b" }, draw: nordic("#ba0c2f", "#ffffff", "#00205b") },
    { code: "DEN", name: tr("Denmark"), region: "nordic", kit: { top: "#c8102e", accent: "#ffffff", shorts: "#ffffff" }, draw: nordic("#c8102e", "#ffffff") },
    { code: "FIN", name: tr("Finland"), region: "nordic", kit: { top: "#ffffff", accent: "#002f6c", shorts: "#002f6c" }, draw: nordic("#ffffff", "#002f6c") },
    { code: "SUI", name: tr("Switzerland"), region: "de", kit: { top: "#d52b1e", accent: "#ffffff", shorts: "#ffffff" }, draw: (c, w, h) => {
        c.fillStyle = "#d52b1e";
        c.fillRect(0, 0, w, h);
        c.fillStyle = "#fff";
        c.fillRect(w / 2 - h * 0.08, h * 0.2, h * 0.16, h * 0.6);
        c.fillRect(w / 2 - h * 0.3, h / 2 - h * 0.08, h * 0.6, h * 0.16);
    } },
    { code: "CAN", name: tr("Canada"), region: "anglo", kit: { top: "#d80621", accent: "#ffffff", shorts: "#ffffff" }, draw: (c, w, h) => {
        vstripes("#d80621", "#ffffff", "#ffffff", "#d80621")(c, w, h);
        c.fillStyle = "#d80621";
        c.beginPath();
        const cx = w / 2,
            cy = h / 2,
            s = h * 0.32;
        const pts = [
            [0, -1],
            [0.15, -0.65],
            [0.35, -0.75],
            [0.3, -0.25],
            [0.7, -0.45],
            [0.62, -0.2],
            [0.9, 0],
            [0.5, 0.3],
            [0.55, 0.5],
            [0.06, 0.42],
            [0.06, 0.85],
            [-0.06, 0.85],
            [-0.06, 0.42],
            [-0.55, 0.5],
            [-0.5, 0.3],
            [-0.9, 0],
            [-0.62, -0.2],
            [-0.7, -0.45],
            [-0.3, -0.25],
            [-0.35, -0.75],
            [-0.15, -0.65],
        ];
        pts.forEach(([x, y], i) => (i ? c.lineTo(cx + x * s, cy + y * s) : c.moveTo(cx + x * s, cy + y * s)));
        c.fill();
    } },
    { code: "AUS", name: tr("Australia"), region: "anglo", kit: { top: "#ffcd00", accent: "#00843d", shorts: "#00843d" }, draw: (c, w, h) => {
        c.fillStyle = "#012169";
        c.fillRect(0, 0, w, h);
        c.save();
        c.beginPath();
        c.rect(0, 0, w / 2, h / 2);
        c.clip();
        unionJack(c, w / 2, h / 2);
        c.restore();
        star(c, w * 0.25, h * 0.75, h * 0.12, "#fff");
        for (const [x, y] of [
            [0.75, 0.2],
            [0.62, 0.45],
            [0.85, 0.42],
            [0.75, 0.82],
        ])
            star(c, w * x, h * y, h * 0.06, "#fff");
    } },
    { code: "ESP", name: tr("Spain"), region: "es", kit: { top: "#c60b1e", accent: "#ffc400", shorts: "#002b7f" }, draw: (c, w, h) => {
        c.fillStyle = "#c60b1e";
        c.fillRect(0, 0, w, h);
        c.fillStyle = "#ffc400";
        c.fillRect(0, h * 0.25, w, h * 0.5);
    } },
    { code: "MEX", name: tr("Mexico"), region: "latam", kit: { top: "#006847", accent: "#ffffff", shorts: "#ffffff" }, draw: (c, w, h) => (vstripes("#006847", "#ffffff", "#ce1126")(c, w, h), circle(c, w / 2, h / 2, h * 0.14, "#9c6a2b")) },
    { code: "UKR", name: tr("Ukraine"), region: "slav", kit: { top: "#ffd500", accent: "#005bbb", shorts: "#005bbb" }, draw: hstripes("#005bbb", "#ffd500") },
    { code: "POL", name: tr("Poland"), region: "slav", kit: { top: "#ffffff", accent: "#dc143c", shorts: "#dc143c" }, draw: hstripes("#ffffff", "#dc143c") },
    { code: "GRE", name: tr("Greece"), region: "gr", kit: { top: "#0d5eaf", accent: "#ffffff", shorts: "#ffffff" }, draw: (c, w, h) => {
        hstripes(...Array.from({ length: 9 }, (_, i) => (i % 2 ? "#ffffff" : "#0d5eaf")))(c, w, h);
        c.fillStyle = "#0d5eaf";
        c.fillRect(0, 0, h * (5 / 9), h * (5 / 9));
        c.fillStyle = "#fff";
        c.fillRect((h * (5 / 9)) / 2 - h / 18, 0, h / 9, h * (5 / 9));
        c.fillRect(0, (h * (5 / 9)) / 2 - h / 18, h * (5 / 9), h / 9);
    } },
    { code: "IND", name: tr("India"), region: "in", kit: { top: "#ff9933", accent: "#138808", shorts: "#000080" }, draw: (c, w, h) => {
        hstripes("#ff9933", "#ffffff", "#138808")(c, w, h);
        c.strokeStyle = "#000080";
        c.lineWidth = h * 0.03;
        c.beginPath();
        c.arc(w / 2, h / 2, h * 0.13, 0, Math.PI * 2);
        c.stroke();
        circle(c, w / 2, h / 2, h * 0.03, "#000080");
    } },
    { code: "ARG", name: tr("Argentina"), region: "latam", kit: { top: "#74acdf", accent: "#ffffff", shorts: "#1d1d2a" }, draw: (c, w, h) => (hstripes("#74acdf", "#ffffff", "#74acdf")(c, w, h), circle(c, w / 2, h / 2, h * 0.1, "#f6b40e")) },
    { code: "ETH", name: tr("Ethiopia"), region: "eafrica", kit: { top: "#078930", accent: "#fcdd09", shorts: "#da121a" }, draw: (c, w, h) => (hstripes("#078930", "#fcdd09", "#da121a")(c, w, h), circle(c, w / 2, h / 2, h * 0.22, "#0f47af"), star(c, w / 2, h / 2, h * 0.15, "#fcdd09")) },
    { code: "NGR", name: tr("Nigeria"), region: "wafrica", kit: { top: "#008751", accent: "#ffffff", shorts: "#ffffff" }, draw: vstripes("#008751", "#ffffff", "#008751") },
    { code: "NED", name: tr("Netherlands"), region: "de", kit: { top: "#ff7f00", accent: "#ffffff", shorts: "#21468b" }, draw: hstripes("#ae1c28", "#ffffff", "#21468b") },
    { code: "TUR", name: tr("Türkiye"), region: "mena", kit: { top: "#e30a17", accent: "#ffffff", shorts: "#ffffff" }, draw: (c, w, h) => {
        c.fillStyle = "#e30a17";
        c.fillRect(0, 0, w, h);
        circle(c, w * 0.38, h / 2, h * 0.25, "#fff");
        circle(c, w * 0.42, h / 2, h * 0.2, "#e30a17");
        star(c, w * 0.6, h / 2, h * 0.12, "#fff", 0);
    } },
    { code: "IRL", name: tr("Ireland"), region: "anglo", kit: { top: "#169b62", accent: "#ff883e", shorts: "#ffffff" }, draw: vstripes("#169b62", "#ffffff", "#ff883e") },
    { code: "CUB", name: tr("Cuba"), region: "carib", kit: { top: "#cf142b", accent: "#ffffff", shorts: "#002a8f" }, draw: (c, w, h) => {
        hstripes("#002a8f", "#ffffff", "#002a8f", "#ffffff", "#002a8f")(c, w, h);
        c.fillStyle = "#cf142b";
        c.beginPath();
        c.moveTo(0, 0);
        c.lineTo(w * 0.45, h / 2);
        c.lineTo(0, h);
        c.fill();
        star(c, w * 0.15, h / 2, h * 0.13, "#fff");
    } },
    { code: "COL", name: tr("Colombia"), region: "latam", kit: { top: "#fcd116", accent: "#003893", shorts: "#003893" }, draw: (c, w, h) => {
        c.fillStyle = "#fcd116";
        c.fillRect(0, 0, w, h / 2);
        c.fillStyle = "#003893";
        c.fillRect(0, h / 2, w, h / 4);
        c.fillStyle = "#ce1126";
        c.fillRect(0, (h * 3) / 4, w, h / 4);
    } },
    { code: "BEL", name: tr("Belgium"), region: "fr", kit: { top: "#ed2939", accent: "#fae042", shorts: "#000000" }, draw: vstripes("#000000", "#fae042", "#ed2939") },
];

// (people’s names: from here on, not to be translated)
export const NAMES = {
    jp: { first: ["Haruto", "Yui", "Sota", "Hina", "Ren", "Aoi", "Kaito", "Sakura", "Yuto", "Mei"], last: ["Sato", "Tanaka", "Ito", "Kato", "Mori", "Ono", "Ueda", "Kimura"] },
    cn: { first: ["Wei", "Mei", "Jun", "Lin", "Hao", "Xiu", "Bo", "Ying"], last: ["Li", "Wang", "Zhang", "Chen", "Liu", "Zhao", "Huang", "Zhou"] },
    kr: { first: ["Minjun", "Seoyeon", "Jiho", "Haeun", "Doyun", "Jiwoo", "Eunji", "Siwoo"], last: ["Kim", "Lee", "Park", "Choi", "Jung", "Kang", "Yoon", "Han"] },
    anglo: { first: ["Olly", "Maisie", "Jack", "Ruby", "Leo", "Isla", "Finn", "Poppy", "Ted", "Daisy", "Max", "Zoe"], last: ["Hart", "Fletcher", "Brooks", "Parker", "Riley", "Sutton", "Walsh", "Carter", "Hughes"] },
    fr: { first: ["Lucas", "Chloé", "Hugo", "Léa", "Jules", "Manon", "Théo", "Inès"], last: ["Martin", "Bernard", "Moreau", "Laurent", "Lefèvre", "Roux", "Fontaine", "Dupont"] },
    it: { first: ["Luca", "Giulia", "Marco", "Sofia", "Matteo", "Chiara", "Paolo", "Elena"], last: ["Rossi", "Bianchi", "Ferrari", "Russo", "Romano", "Greco", "Conti", "Gallo"] },
    es: { first: ["Pablo", "Lucía", "Diego", "Carmen", "Javi", "Elena", "Mateo", "Alba"], last: ["García", "López", "Martín", "Ruiz", "Navarro", "Torres", "Ortega", "Vidal"] },
    de: { first: ["Lukas", "Mia", "Felix", "Lena", "Jonas", "Hanna", "Noah", "Emma"], last: ["Müller", "Becker", "Wagner", "Vogel", "Hofmann", "Koch", "Bauer", "de Vries"] },
    nordic: { first: ["Erik", "Astrid", "Lars", "Freja", "Mikkel", "Ingrid", "Aksel", "Saga"], last: ["Larsen", "Nilsson", "Berg", "Lund", "Holm", "Dahl", "Virtanen", "Strand"] },
    carib: { first: ["Andre", "Shanice", "Marlon", "Kerry-Ann", "Devon", "Yohan", "Tanisha", "Omar"], last: ["Campbell", "Morgan", "Bailey", "Thompson", "Grant", "Reid", "Morales", "Silva"] },
    eafrica: { first: ["Kipchoge", "Wanjiru", "Abebe", "Tirunesh", "Eliud", "Faith", "Haile", "Amina"], last: ["Kiprop", "Wambui", "Tadesse", "Kosgei", "Bekele", "Chebet", "Mutua", "Gebre"] },
    wafrica: { first: ["Chidi", "Ngozi", "Tunde", "Ada", "Emeka", "Funmi", "Kunle", "Ife"], last: ["Okafor", "Adeyemi", "Eze", "Balogun", "Nwosu", "Okonkwo", "Ade", "Obi"] },
    br: { first: ["Thiago", "Larissa", "Gabriel", "Bianca", "Rafael", "Camila", "Bruno", "Ana"], last: ["Silva", "Santos", "Oliveira", "Souza", "Costa", "Pereira", "Lima", "Rocha"] },
    latam: { first: ["Mateo", "Valentina", "Santiago", "Camila", "Joaquín", "Isabella", "Tomás", "Lucía"], last: ["González", "Rodríguez", "Hernández", "Ramírez", "Flores", "Castro", "Vargas", "Rojas"] },
    slav: { first: ["Oleksandr", "Anya", "Piotr", "Kasia", "Dmytro", "Olena", "Marek", "Zofia"], last: ["Kowalski", "Nowak", "Shevchenko", "Bondar", "Wójcik", "Kovalenko", "Lewandowska", "Melnyk"] },
    gr: { first: ["Nikos", "Eleni", "Giorgos", "Maria", "Kostas", "Sofia", "Dimitris", "Katerina"], last: ["Papadopoulos", "Georgiou", "Nikolaou", "Dimitriou", "Ioannou", "Vlachos"] },
    in: { first: ["Arjun", "Priya", "Rohan", "Ananya", "Vikram", "Isha", "Kabir", "Diya"], last: ["Sharma", "Patel", "Singh", "Reddy", "Nair", "Gupta", "Iyer", "Das"] },
    mena: { first: ["Emre", "Elif", "Mert", "Zeynep", "Can", "Ayşe", "Omar", "Layla"], last: ["Yılmaz", "Kaya", "Demir", "Şahin", "Çelik", "Aydın", "Haddad", "Nasser"] },
};
// to here

export function nationByCode(code: string): Nation {
    return NATIONS.find((n) => n.code === code) ?? NATIONS[0];
}

const flagCache = new Map<string, string>();

/** Data URL of a nation's flag (for the DOM UI). */
export function flagDataUrl(nation: Nation, w = 96, h = 64): string {
    const key = `${nation.code}-${w}x${h}`;
    const hit = flagCache.get(key);
    if (hit) return hit;
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d")!;
    nation.draw(ctx, w, h);
    const url = c.toDataURL();
    flagCache.set(key, url);
    return url;
}

export function drawFlag(ctx: CanvasRenderingContext2D, nation: Nation, x: number, y: number, w: number, h: number): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.clip();
    nation.draw(ctx, w, h);
    ctx.restore();
}

export function randomName(nation: Nation, r: () => number): string {
    const pool = NAMES[nation.region];
    const f = pool.first[Math.floor(r() * pool.first.length)];
    const l = pool.last[Math.floor(r() * pool.last.length)];
    return `${f} ${l}`;
}

export function shortName(full: string): string {
    if (unnamed(full)) return full;
    const parts = full.split(" ");
    if (parts.length < 2) return full;
    return `${parts[0][0]}. ${parts.slice(1).join(" ")}`;
}

/** What people are called until they have said (src/game/save.ts), in any language. */
export const UNNAMED: readonly string[] = [tr("Player One"), tr("Player Two"), tr("Player Three"), tr("Player Four")];
export const unnamed = (full: string): boolean => /^Player \w+$/.test(full) || UNNAMED.some((n) => t(n) === full);

/** The surname, for a caption. Somebody who has not given a name is "Player One", not "One". */
export function lastName(full: string): string {
    return unnamed(full) ? full : full.split(" ").slice(-1)[0];
}
