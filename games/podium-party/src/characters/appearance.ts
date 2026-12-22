export type HairStyle = "crop" | "spiky" | "ponytail" | "bob" | "afro" | "buns" | "mohawk" | "long" | "curly" | "bald";
export type Accessory = "none" | "headband" | "glasses" | "wristbands" | "shades" | "sweatbands" | "laurel" | "plaster" | "sleepMask" | "pencil" | "filmShades" | "paperCrown" | "shells" | "watch" | "helmet" | "bobble" | "headset";

export interface Appearance {
    /** A named rival's portrait. Ordinary profiles use their editable proportions. */
    portrait?: string;
    skin: string;
    hair: string;
    hairStyle: HairStyle;
    eyes: string;
    lashes: boolean;
    /** Kit colours (usually taken from the athlete's nation). */
    top: string;
    topAccent: string;
    shorts: string;
    shoes: string;
    shoeAccent: string;
    /** What is on their feet when it is not spikes. */
    footwear?: import("./wardrobe").Footwear;
    /** A vest of their own, worn instead of the nation's. */
    vest?: import("./wardrobe").Vest;
    /** What they do when they win. Absent: whatever suits the event. */
    party?: import("../anim/clips").Celebration;
    accessory: Accessory;
    accessoryColor: string;
    /** 0 = slim, 1 = stocky. */
    build: number;
    /** Height multiplier around 1. */
    height: number;
    /** Singlet pattern; when absent it follows the kit colours (so every nation keeps one look). */
    kitPattern?: import("./sculpt/body").KitPattern;
}

export const SKIN_TONES = ["#ffe0c8", "#f7cfae", "#eab38f", "#d69a72", "#b97a55", "#97603f", "#744530", "#5a3424"];
export const HAIR_COLORS = ["#2b1d16", "#4a2c1c", "#7a4a26", "#b5703a", "#e0b25c", "#f3dc8d", "#c43a2a", "#1d1d2a", "#8a8a96", "#ef7fb6", "#4bb0e6", "#6bd18b"];
export const EYE_COLORS = ["#1b1410", "#2a1c12", "#1b2a3a", "#1d3324", "#3a2a1a"];
export const HAIR_STYLES: HairStyle[] = ["crop", "spiky", "ponytail", "bob", "afro", "buns", "mohawk", "long", "curly", "bald"];
export const ACCESSORIES: Accessory[] = ["none", "headband", "glasses", "wristbands", "shades", "sweatbands", "laurel", "plaster", "sleepMask", "pencil", "filmShades", "paperCrown", "shells", "watch", "helmet", "bobble", "headset"];
/** The ones anybody may wear from the start. The rest are earned, under the same names (game/unlocks.ts). */
export const FREE_ACCESSORIES: readonly Accessory[] = ["none", "headband", "glasses", "wristbands"];
export const GOLD_SPIKES = "#e8b23a";
export const SHOE_COLORS = ["#ff4f6d", "#ffd23f", "#3ddc97", "#4d9de0", "#ff8c42", "#ffffff", "#9b5de5", "#1f1f2e"];

/** Small deterministic PRNG so generated rosters are reproducible from a seed. */
export function rng(seed: number): () => number {
    let s = seed >>> 0 || 1;
    return () => {
        s ^= s << 13;
        s ^= s >>> 17;
        s ^= s << 5;
        return ((s >>> 0) % 100000) / 100000;
    };
}

export function pick<T>(r: () => number, list: readonly T[]): T {
    return list[Math.floor(r() * list.length) % list.length];
}

export interface KitColors {
    top: string;
    accent: string;
    shorts: string;
}

export function randomAppearance(r: () => number, kit: KitColors): Appearance {
    const style = pick(r, HAIR_STYLES);
    const natural = r() < 0.82;
    return {
        skin: pick(r, SKIN_TONES),
        hair: natural ? pick(r, HAIR_COLORS.slice(0, 7)) : pick(r, HAIR_COLORS),
        hairStyle: style,
        eyes: pick(r, EYE_COLORS),
        lashes: style === "ponytail" || style === "bob" || style === "buns" || style === "long" ? r() < 0.85 : r() < 0.12,
        top: kit.top,
        topAccent: kit.accent,
        shorts: kit.shorts,
        shoes: pick(r, SHOE_COLORS),
        shoeAccent: "#ffffff",
        accessory: r() < 0.55 ? "none" : pick(r, ACCESSORIES.slice(0, 4)),
        accessoryColor: kit.accent,
        build: Math.min(1, Math.max(0, 0.45 + (r() - 0.5) * 0.8)),
        height: 0.94 + r() * 0.12,
    };
}
