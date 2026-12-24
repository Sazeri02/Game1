/**
 * The Games' touring band. Nylon guitar, congas, trumpet and bass carry the 32-bar
 * "Sunset Circuit" broadcast theme. Between broadcasts the rhythm section plays a
 * different vamp for every event and layers in or out with an `intensity` value (0..1) driven by the
 * crowd's hype, so a quiet archery end is a shaker and an organ and a SHOWTIME sprint is the whole
 * section. Nothing is a recording.
 *
 * The engine only needs a BaseAudioContext and an output node, so it also runs in an
 * OfflineAudioContext (see tools/render-band.mjs) to be inspected without speakers.
 */

import { gain, pan } from "./acoustics";
import { Foley } from "./foley";
import { SUNSET_BPM, SUNSET_BASS, SUNSET_CHORDS, SUNSET_MELODY, type SunsetNote } from "./sunset";
import { sample } from "./sampleBank";

/** Four more for the front of the programme, under the names they are earned by (game/unlocks.ts). */
export type Request = "strut" | "onAir" | "goodnight" | "conga";
export const REQUESTS: readonly Request[] = ["strut", "onAir", "goodnight", "conga"];
export type SongName = "menu" | "results" | "ceremony" | "finale" | Request;
export type ThemeName = "sprint" | "hurdles" | "longJump" | "javelin" | "swim" | "hammer" | "poleVault" | "highJump" | "trampoline" | "clays" | "weightlifting" | "dive" | "archery" | "relay" | "halfTime" | "highlights";

type Score = SongName | ThemeName;
type Melody = SunsetNote[][];

type Quality = "m7" | "7" | "maj7" | "m9" | "9" | "sus";
const QUALITY: Record<Quality, number[]> = { m7: [0, 3, 7, 10], "7": [0, 4, 7, 10], maj7: [0, 4, 7, 11], m9: [0, 3, 7, 10, 14], "9": [0, 4, 7, 10, 14], sus: [0, 5, 7, 10] };

interface Theme {
    bpm: number;
    /** 0..0.35: how late the off-beat sixteenths land */
    swing: number;
    /** tonic as a midi note (the bass plays two octaves below) */
    root: number;
    /** one chord per bar: [semitones above the tonic, quality] */
    prog: [number, Quality][];
    /** scale for the solo line, semitones above the tonic */
    scale: number[];
    /** intensity with no hype at all, and how far hype can lift it */
    base: number;
    lift: number;
    kick: number[];
    snare: number[];
    bass: number[][];
    clav: number[];
    brass: number[];
    seed: number;
    /** Written top line for the studio cues, intervals above the tonic. */
    melody?: Melody;
    /** Who has the tune (a trumpet, unless it says otherwise), and where the congas fall. */
    lead?: "piano";
    congas?: number[];
}

// The studio broadcasts share the same players. The opening and closing cues
// use a written 32-bar chart while the shorter interludes use the event rhythm section.
const STUDIO: Theme = {
    bpm: SUNSET_BPM,
    swing: 0.082,
    root: 50,
    prog: SUNSET_CHORDS,
    scale: [0, 2, 4, 7, 9, 12, 14],
    base: 0.62,
    lift: 0,
    kick: [0, 6, 8, 14],
    snare: [4, 12],
    bass: [[0, 3, 6, 8, 11, 14], [0, 3, 7, 10, 12, 14], [0, 4, 6, 10, 14]],
    clav: [2, 5, 10, 13],
    brass: [0, 6],
    melody: SUNSET_MELODY,
    seed: 101,
};

const THEMES: Record<Score, Theme> = {
    menu: STUDIO,
    results: {
        ...STUDIO,
        bpm: 101,
        root: 50,
        swing: 0.19,
        prog: [[0, "maj7"], [9, "m9"], [2, "m7"], [7, "9"]],
        base: 0.39,
        kick: [0, 7, 10],
        snare: [12],
        bass: [[0, 7, 8, 14], [0, 3, 6, 12]],
        clav: [2, 10],
        melody: [
            [[0, 0, 2], [3, 7, 2], [6, 11, 2], [9, 12, 4]],
            [[2, 4, 4], [8, 7, 3], [12, 9, 3]],
            [[0, 5, 5], [7, 4, 2], [10, 2, 3]],
            [[3, 2, 2], [6, 5, 3], [10, 7, 3]],
        ],
        seed: 109,
    },
    ceremony: {
        ...STUDIO,
        bpm: 86,
        root: 48,
        swing: 0,
        prog: [[0, "maj7"], [5, "maj7"], [7, "sus"], [0, "maj7"]],
        base: 0.47,
        kick: [0, 8],
        snare: [4, 12, 15],
        bass: [[0, 8]],
        clav: [],
        melody: [
            [[0, 0, 3], [4, 7, 2], [7, 11, 2], [10, 12, 5]],
            [[0, 17, 5], [6, 16, 1.5], [8, 12, 7]],
            [[0, 14, 6], [8, 12, 3], [12, 11, 3]],
            [[0, 12, 13]],
        ],
        seed: 127,
    },
    finale: {
        ...STUDIO,
        bpm: 124,
        root: 52,
        base: 0.86,
        kick: [0, 4, 8, 12],
        brass: [0, 6, 10],
        seed: 131,
    },
    // Promenade Strut: hands in pockets, nowhere to be. A twelve-bar that has been to the seaside.
    strut: {
        ...STUDIO,
        bpm: 104,
        swing: 0.3,
        root: 55,
        prog: [[0, "9"], [5, "9"], [0, "9"], [0, "7"], [5, "9"], [5, "9"], [0, "9"], [9, "7"], [2, "m9"], [7, "9"], [0, "9"], [7, "7"]],
        base: 0.5,
        kick: [0, 7, 8],
        snare: [4, 12],
        bass: [[0, 4, 8, 12, 14], [0, 3, 6, 8, 12], [0, 4, 8, 11, 14]],
        clav: [2, 6, 10, 14],
        brass: [],
        congas: [3, 6, 11, 14],
        melody: [
            [[0, 4, 1.6], [2, 7, 1.6], [4, 9, 3], [8, 7, 1.6], [10, 4, 1.6], [12, 3, 1.4], [14, 4, 1.6]],
            [[0, 0, 3], [6, 9, 1.5], [8, 5, 4]],
            [[0, 4, 1.6], [2, 7, 1.6], [4, 9, 3], [8, 12, 3], [12, 9, 1.6], [14, 7, 1.6]],
            [[0, 10, 6], [8, 9, 1.6], [10, 7, 1.6], [12, 4, 3]],
            [[0, 5, 1.6], [2, 9, 1.6], [4, 12, 3], [8, 9, 1.6], [10, 5, 1.6], [12, 3, 3]],
            [[2, 5, 1.6], [4, 9, 1.6], [6, 12, 4], [12, 14, 1.4], [14, 15, 1.4]],
            [[0, 16, 4], [6, 12, 1.6], [8, 9, 3], [12, 7, 3]],
            [[0, 13, 5], [8, 9, 1.6], [10, 7, 1.6], [12, 4, 3]],
            [[0, 5, 3], [4, 9, 3], [8, 12, 3], [12, 9, 3]],
            [[0, 11, 3], [4, 9, 1.6], [6, 7, 3], [12, 5, 1.6], [14, 2, 1.6]],
            [[0, 0, 5], [8, 4, 1.4], [10, 7, 1.4], [12, 12, 3]],
            [[0, 11, 2], [4, 7, 2], [8, 14, 4]],
        ],
        seed: 211,
    },
    // Ten Weeks on Air: a title sequence with a lot of helicopters in it
    onAir: {
        ...STUDIO,
        bpm: 132,
        swing: 0,
        root: 48,
        prog: [[0, "maj7"], [9, "m9"], [5, "maj7"], [7, "sus"], [0, "maj7"], [4, "m7"], [5, "maj7"], [7, "7"], [9, "m7"], [4, "m7"], [5, "maj7"], [0, "maj7"], [2, "m9"], [7, "9"], [0, "maj7"], [7, "sus"]],
        base: 0.72,
        kick: [0, 4, 8, 12],
        snare: [4, 12],
        bass: [[0, 2, 6, 8, 10, 14], [0, 3, 6, 8, 11, 14]],
        clav: [2, 3, 6, 10, 11, 14],
        brass: [0, 3, 6],
        melody: [
            [[0, 7, 2.6], [3, 12, 2.6], [6, 16, 5], [12, 14, 1.6], [14, 12, 1.6]],
            [[0, 16, 2.6], [3, 12, 2.6], [6, 9, 7]],
            [[0, 9, 2.6], [3, 12, 2.6], [6, 17, 5], [12, 16, 1.6], [14, 14, 1.6]],
            [[0, 12, 2.6], [3, 14, 9]],
            [[0, 7, 2.6], [3, 12, 2.6], [6, 16, 5], [12, 17, 1.6], [14, 16, 1.6]],
            [[0, 19, 2.6], [3, 16, 2.6], [6, 11, 7]],
            [[0, 12, 2], [2, 14, 2], [4, 16, 3], [8, 17, 3], [12, 12, 3]],
            [[0, 11, 2.6], [3, 14, 2.6], [6, 17, 3], [10, 19, 5]],
            [[0, 21, 5], [6, 19, 1.6], [8, 16, 6]],
            [[0, 19, 5], [6, 16, 1.6], [8, 11, 6]],
            [[0, 17, 5], [6, 16, 1.6], [8, 12, 6]],
            [[0, 16, 3], [4, 12, 3], [8, 7, 6]],
            [[0, 9, 2.6], [3, 12, 2.6], [6, 17, 7]],
            [[0, 11, 2.6], [3, 14, 2.6], [6, 19, 7]],
            [[0, 16, 2], [3, 14, 2], [6, 12, 8]],
            [[4, 7, 1.4], [6, 9, 1.4], [8, 11, 1.4], [10, 12, 1.4], [12, 14, 3]],
        ],
        seed: 223,
    },
    // Goodnight, Harbour: the closedown, before the little white dot
    goodnight: {
        ...STUDIO,
        bpm: 69,
        swing: 0,
        root: 53,
        prog: [[0, "maj7"], [4, "m7"], [5, "maj7"], [5, "m7"], [0, "maj7"], [9, "m7"], [2, "m9"], [7, "sus"], [0, "maj7"], [4, "m7"], [5, "maj7"], [5, "m7"], [4, "m7"], [9, "7"], [2, "m9"], [7, "7"]],
        base: 0.24,
        kick: [0, 10],
        snare: [],
        bass: [[0, 8], [0, 6, 8]],
        clav: [],
        brass: [],
        lead: "piano",
        melody: [
            [[0, 7, 6], [6, 9, 2], [8, 12, 7]],
            [[0, 11, 6], [6, 7, 2], [8, 4, 7]],
            [[0, 9, 6], [6, 12, 2], [8, 16, 7]],
            [[0, 15, 6], [6, 14, 2], [8, 12, 7]],
            [[0, 7, 6], [6, 9, 2], [8, 12, 5], [13, 14, 2.6]],
            [[0, 16, 8], [10, 12, 5]],
            [[0, 14, 4], [4, 12, 4], [8, 9, 7]],
            [[0, 12, 6], [8, 11, 7]],
            [[0, 7, 6], [6, 9, 2], [8, 12, 7]],
            [[0, 11, 6], [6, 14, 2], [8, 19, 7]],
            [[0, 17, 6], [6, 16, 2], [8, 12, 7]],
            [[0, 8, 6], [6, 12, 2], [8, 17, 7]],
            [[0, 16, 6], [6, 14, 2], [8, 11, 7]],
            [[0, 13, 6], [8, 9, 7]],
            [[0, 5, 4], [4, 9, 4], [8, 12, 4], [12, 14, 4]],
            [[0, 12, 5], [6, 11, 9]],
        ],
        seed: 227,
    },
    // Conga for One: nobody else got up
    conga: {
        ...STUDIO,
        bpm: 126,
        swing: 0.05,
        root: 57,
        prog: [[0, "m7"], [7, "7"], [7, "7"], [0, "m7"], [5, "m7"], [0, "m7"], [7, "7"], [0, "m7"]],
        base: 0.66,
        kick: [0, 4, 8, 11],
        snare: [11],
        bass: [[0, 4, 8, 11], [0, 3, 6, 8, 11]],
        clav: [2, 6, 10, 14],
        brass: [11],
        congas: [0, 2, 3, 4, 6, 8, 10, 11, 14],
        melody: [
            [[0, 12, 1.6], [2, 12, 1.6], [4, 15, 1.6], [6, 12, 1.6], [8, 10, 1.6], [11, 7, 3.4]],
            [[0, 11, 1.6], [2, 11, 1.6], [4, 14, 1.6], [6, 11, 1.6], [8, 8, 1.6], [11, 7, 3.4]],
            [[0, 11, 1.6], [2, 11, 1.6], [4, 14, 1.6], [6, 17, 1.6], [8, 14, 1.6], [11, 11, 3.4]],
            [[0, 12, 1.6], [2, 10, 1.6], [4, 7, 1.6], [6, 3, 1.6], [8, 5, 1.6], [11, 7, 3.4]],
            [[0, 17, 3], [4, 15, 1.6], [6, 12, 1.6], [8, 8, 1.6], [11, 5, 3.4]],
            [[0, 15, 3], [4, 12, 1.6], [6, 10, 1.6], [8, 7, 1.6], [11, 3, 3.4]],
            [[0, 14, 1.6], [2, 11, 1.6], [4, 8, 1.6], [6, 7, 1.6], [8, 5, 1.6], [11, 4, 3.4]],
            [[0, 3, 1.6], [2, 5, 1.6], [4, 7, 1.6], [8, 12, 1.4], [11, 12, 1.4]],
        ],
        seed: 229,
    },
    // tight, forward, a sprint start: Dm7 - G9 - Dm7 - A7
    sprint: {
        bpm: 118,
        swing: 0.12,
        root: 50,
        prog: [[0, "m7"], [5, "9"], [0, "m7"], [7, "7"]],
        scale: [0, 3, 5, 7, 10, 12, 15],
        base: 0.45,
        lift: 0.5,
        kick: [0, 6, 10],
        snare: [4, 12],
        bass: [[0, 3, 6, 8, 10, 14], [0, 2, 6, 7, 10, 12, 15], [0, 6, 8, 11, 14]],
        clav: [2, 3, 6, 10, 11, 14],
        brass: [0, 6, 10],
        seed: 11,
    },
    // the sprint's cousin, passing one riff round the band: Am7 - D9 - Fmaj7 - E7
    relay: {
        bpm: 122,
        swing: 0.1,
        root: 57,
        prog: [[0, "m7"], [5, "9"], [8, "maj7"], [7, "7"]],
        scale: [0, 3, 5, 7, 10, 12, 15],
        base: 0.48,
        lift: 0.5,
        kick: [0, 6, 8, 14],
        snare: [4, 12],
        bass: [[0, 2, 6, 8, 11, 14], [0, 3, 6, 10, 12, 15], [0, 4, 6, 8, 11, 12]],
        clav: [2, 3, 7, 10, 11, 15],
        brass: [0, 6, 14],
        seed: 71,
    },
    // a seaside bandstand: oom on one, pah on the other three, and nobody taking it seriously
    halfTime: {
        bpm: 132,
        swing: 0,
        root: 55,
        prog: [[0, "7"], [0, "7"], [7, "7"], [0, "7"], [5, "9"], [0, "7"], [7, "7"], [0, "7"]],
        scale: [0, 2, 4, 5, 7, 9, 11, 12],
        base: 0.55,
        lift: 0.4,
        kick: [0, 8],
        snare: [4, 12, 14],
        bass: [[0, 8], [0, 8, 14], [0, 4, 8, 12]],
        clav: [4, 12],
        brass: [4, 6, 12],
        seed: 29,
    },
    // a little busier and brighter
    hurdles: {
        bpm: 126,
        swing: 0.08,
        root: 55,
        prog: [[0, "m7"], [0, "m7"], [3, "maj7"], [5, "9"]],
        scale: [0, 2, 3, 5, 7, 10, 12],
        base: 0.5,
        lift: 0.45,
        kick: [0, 3, 8, 11],
        snare: [4, 12],
        bass: [[0, 2, 4, 8, 10, 12, 14], [0, 3, 7, 8, 11, 14], [0, 4, 6, 8, 12, 15]],
        clav: [1, 3, 5, 9, 11, 13],
        brass: [0, 3, 8],
        seed: 23,
    },
    // sunny: major sevenths, an easy glide
    longJump: {
        bpm: 108,
        swing: 0.16,
        root: 53,
        prog: [[0, "maj7"], [2, "m7"], [4, "m7"], [7, "9"]],
        scale: [0, 2, 4, 7, 9, 12, 14],
        base: 0.4,
        lift: 0.5,
        kick: [0, 7, 10],
        snare: [4, 12],
        bass: [[0, 3, 6, 10, 12], [0, 4, 7, 10, 14], [0, 6, 8, 12, 15]],
        clav: [2, 5, 6, 10, 13],
        brass: [0, 7, 10],
        seed: 37,
    },
    // a long breath before a long throw
    javelin: {
        bpm: 104,
        swing: 0.14,
        root: 57,
        prog: [[0, "m9"], [5, "7"], [3, "maj7"], [7, "sus"]],
        scale: [0, 3, 5, 7, 10, 12, 14],
        base: 0.35,
        lift: 0.55,
        kick: [0, 10],
        snare: [4, 12],
        bass: [[0, 6, 10], [0, 3, 6, 10, 14], [0, 7, 8, 12]],
        clav: [3, 6, 11, 14],
        brass: [0, 10, 14],
        seed: 41,
    },
    // water: slow, floaty, a lazy bossa pulse
    swim: {
        bpm: 96,
        swing: 0.2,
        root: 51,
        prog: [[0, "maj7"], [5, "maj7"], [2, "m7"], [7, "9"]],
        scale: [0, 2, 4, 7, 9, 11, 14],
        base: 0.4,
        lift: 0.45,
        kick: [0, 7, 8],
        snare: [4, 12],
        bass: [[0, 6, 8, 14], [0, 3, 8, 10, 14], [0, 7, 8, 12]],
        clav: [3, 6, 10, 13],
        brass: [0, 6, 14],
        seed: 53,
    },
    // heavy and circular
    hammer: {
        bpm: 100,
        swing: 0.06,
        root: 48,
        prog: [[0, "m7"], [0, "m7"], [8, "maj7"], [7, "7"]],
        scale: [0, 3, 5, 6, 7, 10, 12],
        base: 0.4,
        lift: 0.5,
        kick: [0, 3, 8, 10],
        snare: [4, 12, 15],
        bass: [[0, 2, 3, 8, 10], [0, 3, 6, 8, 11, 14], [0, 8, 10, 12]],
        clav: [2, 6, 10, 14],
        brass: [0, 3, 8],
        seed: 67,
    },
    // coiled: a held breath over a pedal, then the chord opens like the pole
    poleVault: {
        bpm: 112,
        swing: 0.1,
        root: 52,
        prog: [[0, "sus"], [0, "m9"], [5, "9"], [10, "maj7"]],
        scale: [0, 2, 3, 7, 9, 10, 14],
        base: 0.38,
        lift: 0.55,
        kick: [0, 6, 11],
        snare: [4, 12],
        bass: [[0, 6, 11], [0, 3, 6, 10, 14], [0, 6, 8, 11, 14]],
        clav: [3, 7, 10, 13],
        brass: [0, 6, 11],
        seed: 73,
    },
    // a stadium being patient: the bass walks up to it, and leaves the clapping to eight thousand others
    highJump: {
        bpm: 104,
        swing: 0.16,
        root: 53,
        prog: [[0, "m9"], [3, "maj7"], [5, "9"], [7, "sus"]],
        scale: [0, 3, 5, 7, 10, 12, 14],
        base: 0.32,
        lift: 0.6,
        kick: [0, 8, 10],
        snare: [4, 12],
        bass: [[0, 4, 8, 12, 14], [0, 3, 8, 11, 14], [0, 4, 7, 8, 12]],
        clav: [6, 11, 14],
        brass: [0, 14],
        seed: 97,
    },
    // up, and up, and round: it bounces, and the bass is the bed
    trampoline: {
        bpm: 118,
        swing: 0.24,
        root: 50,
        prog: [[0, "9"], [5, "9"], [0, "9"], [7, "sus"]],
        scale: [0, 2, 4, 7, 9, 12, 14],
        base: 0.36,
        lift: 0.62,
        kick: [0, 6, 8],
        snare: [4, 12],
        bass: [[0, 3, 8, 11], [0, 6, 8, 14], [0, 3, 6, 8, 12]],
        clav: [2, 7, 10, 15],
        brass: [0, 10],
        seed: 113,
    },
    // a country walk with its hat on one side: whistling along until something goes off
    clays: {
        bpm: 126,
        swing: 0.34,
        root: 48,
        prog: [[0, "maj7"], [5, "9"], [0, "maj7"], [7, "9"]],
        scale: [0, 2, 3, 4, 7, 9, 12],
        base: 0.32,
        lift: 0.55,
        kick: [0, 8],
        snare: [4, 12],
        bass: [[0, 4, 8, 12], [0, 4, 8, 11, 14], [0, 6, 8, 12]],
        clav: [2, 6, 10, 14],
        brass: [3, 11],
        seed: 97,
    },
    // something very heavy, being walked up to: two notes of bass, a stamp, and a brass section with its chest out
    weightlifting: {
        bpm: 84,
        swing: 0.2,
        root: 43,
        prog: [[0, "m9"], [0, "m9"], [3, "maj7"], [5, "9"]],
        scale: [0, 3, 5, 6, 7, 10, 12],
        base: 0.34,
        lift: 0.6,
        kick: [0, 3, 8],
        snare: [4, 12],
        bass: [[0, 3, 8], [0, 3, 6, 8, 14], [0, 3, 8, 11]],
        clav: [6, 13],
        brass: [0, 3],
        seed: 131,
    },
    // suspense on the tower: suspended chords, space
    dive: {
        bpm: 88,
        swing: 0.1,
        root: 46,
        prog: [[0, "sus"], [5, "m7"], [0, "sus"], [3, "maj7"]],
        scale: [0, 2, 5, 7, 10, 12, 14],
        base: 0.25,
        lift: 0.6,
        kick: [0, 10],
        snare: [8],
        bass: [[0, 10], [0, 7, 12], [0, 6, 14]],
        clav: [6, 14],
        brass: [0, 8],
        seed: 79,
    },
    // hold your breath: barely a band at all until the crowd gets going
    archery: {
        bpm: 80,
        swing: 0.1,
        root: 52,
        prog: [[0, "m7"], [5, "sus"], [0, "m7"], [7, "sus"]],
        scale: [0, 3, 5, 7, 10, 12, 15],
        base: 0.16,
        lift: 0.6,
        kick: [0, 10],
        snare: [12],
        bass: [[0, 10], [0, 8], [0, 6, 14]],
        clav: [6, 14],
        brass: [0, 8],
        seed: 83,
    },
    // the end-of-Games reel: all in
    highlights: {
        bpm: 122,
        swing: 0.12,
        root: 50,
        prog: [[0, "m7"], [5, "9"], [3, "maj7"], [7, "7"]],
        scale: [0, 3, 5, 7, 10, 12, 15],
        base: 0.8,
        lift: 0.2,
        kick: [0, 3, 6, 10],
        snare: [4, 12],
        bass: [[0, 3, 6, 8, 10, 14], [0, 2, 6, 7, 10, 12, 15]],
        clav: [2, 3, 6, 10, 11, 14],
        brass: [0, 6, 10],
        seed: 97,
    },
};

/** Offline tools should measure bars against the transport's actual tempo. */
export const scoreTempo = (score: Score): number => THEMES[score].bpm;
const ratio = (interval: number): number => 2 ** (interval / 12);
const midi = (n: number): number => 440 * ratio(n - 69);
const clamp01 = (x: number): number => Math.max(0, Math.min(1, x));
/** 0 below a, 1 above b */
const ramp = (x: number, a: number, b: number): number => clamp01((x - a) / (b - a));

function rng(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

export class Band {
    /** the level the band is easing towards (0..1); the hype sets it */
    public target = 0.5;
    /** the level the band is playing at now */
    public level = 0.5;
    private _theme: Theme | null = null;
    private _name: Score | null = null;
    private _step = 0;
    private _next = 0;
    private _bus!: GainNode;
    private _balance?: GainNode;
    private _delay!: DelayNode;
    private _noise: AudioBuffer;
    private _left!: AudioNode;
    private _right!: AudioNode;
    private _hats!: AudioNode;
    private readonly _keys: PeriodicWave;
    private readonly _stringsWave: PeriodicWave;
    private readonly _kit: Foley;
    private _solo!: GainNode;
    private readonly _reeds: PeriodicWave;
    private _rand: () => number = rng(1);
    private _phrase: { step: number; deg: number; len: number }[] = [];
    private _hushUntil = 0;
    private _night = 0;

    constructor(
        private readonly _ctx: BaseAudioContext,
        private readonly _out: AudioNode,
        noise?: AudioBuffer
    ) {
        const wave = (partials: number[]) => _ctx.createPeriodicWave(new Float32Array(partials.length), Float32Array.from(partials));
        this._kit = new Foley(_ctx, _out);
        this._stringsWave = wave([0, 1, 0.37, 0.24, 0.18, 0.2, 0.11, 0.066, 0.041]);
        this._keys = wave([0, 1, 0.33, 0.17, 0.056, 0.015]);
        this._reeds = wave([0, 1, 0.48, 0.67, 0.28, 0.32, 0.13, 0.09, 0.08, 0.038]);
        this._noise = noise ?? sample(this._ctx, "noise");
    }

    /** Give each cue its own fader. Sustained organs and already queued notes from the
     * outgoing score must remain faded when the new score opens. The tape has two
     * finite taps so the previous graph can be collected after the last note ends. */
    private _route(bpm: number): void {
        const ctx = this._ctx;
        this._balance = gain(ctx, this._out, this._nightTrim());
        this._bus = gain(ctx, this._balance, 0);
        this._left = pan(ctx, this._bus, -0.66);
        this._right = pan(ctx, this._bus, 0.66);
        this._hats = pan(ctx, this._bus, 0.29);
        this._delay = ctx.createDelay(1);
        const repeat = ctx.createDelay(1);
        this._delay.delayTime.value = repeat.delayTime.value = (60 / bpm) * 0.75;
        const lp = ctx.createBiquadFilter();
        lp.frequency.value = 2400;
        this._delay.connect(lp);
        lp.connect(gain(ctx, this._right, 0.62));
        lp.connect(repeat);
        repeat.connect(gain(ctx, this._left, 0.18));
        this._solo = gain(ctx, this._bus);
        this._solo.connect(gain(ctx, this._delay, 0.38));
        // Early studio reflections give the soloist depth. Keep the bass and
        // drums out of the returning mics to leave the downbeat focused.
        for (const [at, side, level] of [[0.023, -0.92, 0.29], [0.041, 0.94, 0.237]]) {
            const echo = ctx.createDelay(0.05);
            echo.delayTime.value = at;
            this._solo.connect(echo);
            echo.connect(gain(ctx, pan(ctx, this._bus, side), level));
        }
    }

    public get name(): Score | null {
        return this._name;
    }

    public start(name: Score, t0: number): void {
        this.stop(0.05);
        const th = THEMES[name];
        this._name = name;
        this._theme = th;
        this._rand = rng(th.seed);
        this._step = 0;
        this._next = t0;
        this.target = this.level = th.base;
        this._route(th.bpm);
        this._phrase = [];
        this._hushUntil = 0;
        this._bus.gain.setValueAtTime(0, t0);
        const trim = name === "finale" ? 0.86 : name === "menu" ? 0.935 : name === "highlights" ? 0.92 : 1;
        this._bus.gain.linearRampToValueAtTime(trim, t0 + 0.04);
    }

    public stop(fade = 0.5): void {
        if (!this._theme) return;
        const t = this._ctx.currentTime;
        this._bus.gain.cancelScheduledValues(t);
        this._bus.gain.setValueAtTime(Math.max(0.0001, this._bus.gain.value), t);
        this._bus.gain.linearRampToValueAtTime(0, t + fade);
        this._theme = null;
        this._name = null;
    }

    public get tonic(): number {
        return this._theme?.root ?? 50;
    }

    public get firstBeat(): number {
        return this._theme ? this._next - this._step * 15 / this._theme.bpm : 0;
    }

    private _nightTrim(): number {
        const extraPlayers = this._name === "menu" || this._name === "finale";
        return 1 - this._night * (extraPlayers ? 0.136 : 0.029);
    }

    public setNight(value: number): void {
        this._night = value;
        this._balance?.gain.setTargetAtTime(this._nightTrim(), this._ctx.currentTime, 0.12);
    }

    /** The crowd: hype 0..1 maps onto the theme's range. */
    public setHype(h: number, showtime = false): void {
        const th = this._theme;
        if (!th || th.melody) return;
        this.target = clamp01(th.base + th.lift * h + (showtime ? 0.2 : 0));
    }

    /** Pull everything but the rhythm section back for a moment (an archer at full draw). */
    public hush(seconds: number): void {
        this._hushUntil = this._ctx.currentTime + seconds;
    }

    /** A brass hit and a crash, now: the band reacts to a moment. */
    public hit(): void {
        const th = this._theme;
        if (!th) return;
        const t = this._ctx.currentTime + 0.01;
        const step = Math.max(0, this._step - Math.ceil(((this._next - t) * th.bpm) / 15));
        const chord = th.prog[Math.floor(step / 16) % th.prog.length];
        this._brass(th, chord, t, 0.5, 0.9, false);
        this._crash(t);
        this._kick(t, 1);
    }

    /** Schedule the music up to `until` (call from a timer; the lookahead is up to the caller). */
    public schedule(until: number): void {
        const th = this._theme;
        if (!th) return;
        const sd = 60 / th.bpm / 4;
        if (this._next < this._ctx.currentTime - 0.2) this._next = this._ctx.currentTime + 0.05;
        while (this._next < until) {
            this._play(th, this._step, this._next, sd);
            this._step++;
            this._next += sd;
        }
    }

    // ------------------------------------------------------------------ the arrangement
    private _play(th: Theme, st: number, t0: number, sd: number): void {
        const bar = Math.floor(st / 16);
        const s = st % 16;
        const chord = th.prog[bar % th.prog.length];
        // ease the level towards the target a little every sixteenth
        this.level += (this.target - this.level) * 0.06;
        const hushed = t0 < this._hushUntil;
        const I = hushed ? Math.min(this.level, 0.3) : this.level;
        const swing = s % 2 === 1 ? sd * th.swing : 0;
        // a human drummer is a few milliseconds off
        const t = Math.max(this._ctx.currentTime, t0 + swing + (this._rand() - 0.5) * 0.008);
        const r = this._rand;

        if (this._name === "menu" || this._name === "finale") {
            this._sunset(th, bar % SUNSET_CHORDS.length, s, t, sd);
            return;
        }

        // ---- rhythm section
        if (s === 0) this._organChord(th, chord, t0, sd * 16);
        const kickV = ramp(I, 0.1, 0.28);
        if (kickV > 0.05 && th.kick.includes(s)) this._kick(t, kickV);
        else if (kickV > 0.5 && (s === 14 || s === 3) && r() < 0.18) this._kick(t, kickV * 0.7);
        const snareV = ramp(I, 0.22, 0.4);
        if (snareV > 0.05) {
            if (th.snare.includes(s)) this._snare(t, snareV, 1);
            else if (I > 0.55 && (s === 7 || s === 9 || s === 15) && r() < 0.35) this._snare(t, snareV * 0.28, 0.6);
        }
        // hats: always, busier as the level lifts
        const hatV = 0.35 + 0.65 * ramp(I, 0, 0.6);
        if (s % 2 === 0) this._hat(t, (s % 4 === 0 ? 0.8 : 0.55) * hatV, false);
        else if (I > 0.35 || r() < 0.5) this._hat(t, 0.28 * hatV, false);
        if (s === 14 && I > 0.4) this._hat(t, 0.6 * hatV, true);
        // shaker underneath
        this._shaker(t, 0.5 + (s % 4 === 0 ? 0.3 : 0));

        // ---- bass
        const tmpl = th.bass[(bar * 7 + Math.floor(bar / 2)) % th.bass.length];
        if (tmpl.includes(s)) {
            // Keep the lowest roots on the audible side of a four-string bass.
            const bass = th.root + chord[0] - 24;
            const rootN = bass < 28 ? bass + 12 : bass;
            const q = QUALITY[chord[1]];
            const pick = s === 0 ? 0 : tmpl.indexOf(s) % 3 === 2 ? q[2] : tmpl.indexOf(s) % 3 === 1 ? 12 : r() < 0.3 ? q[3] : 0;
            this._bass(rootN + pick, t, sd * (s === 0 ? 2.4 : 1.2), 0.9);
        }

        // ---- clavinet chops
        const clavV = ramp(I, 0.28, 0.5);
        if (clavV > 0.05 && th.clav.includes(s)) {
            const q = QUALITY[chord[1]];
            const notes = [th.root + chord[0] + 12 + q[1], th.root + chord[0] + 12 + q[2], th.root + chord[0] + 24 + q[0]];
            for (const n of notes) this._clav(n, t, clavV * (s % 4 === 3 ? 0.7 : 1));
        }

        // ---- stereo electric piano. The upper voices answer the bass with the third
        // and seventh. Half-time chords and a soft bell remain when the band pulls back.
        const q = QUALITY[chord[1]];
        if (s === 0 || (s === 10 && !hushed && I > 0.32)) {
            const intervals = [q[1], q[3], q[4] ?? 12];
            const start = th.root + chord[0];
            intervals.forEach((iv, i) => this._piano(start + iv, t + 0.007 * i, sd * (s === 0 ? 6 : 3), (1 - I * 0.46) * 0.059, i % 2 === 0 ? this._left : this._right));
        }
        if (th.melody) {
            const notes = th.melody[bar % th.melody.length];
            for (const [step, iv, len] of notes) {
                if (s !== step) continue;
                const n = th.root + 12 + iv;
                if (this._name === "results" || th.lead === "piano") {
                    this._piano(n, t, len * sd, 0.12, this._bus);
                    this._kit.play("glass", 0.08, t, ratio(n - 74), 0, this._left, len * sd);
                } else {
                    this._kit.play("horn", 0.19, t, ratio(n - 62), 0, this._solo, len * sd);
                    this._kit.play("horn", 0.071, t + 0.016, ratio(n - 74), 0, this._right, len * sd);
                }
            }
        }

        if (th.congas?.includes(s)) this._kit.play(s % 4 === 0 ? "conga" : "slap", s % 4 === 0 ? 0.17 : 0.12, t, s % 8 === 6 ? 1.2 : 0.94, 0, s % 2 ? this._left : this._right);

        // The coastal players tag each event in its own register. During full
        // draw and other quiet moments the pulse is left clear for the athlete.
        const root = th.root + chord[0];
        if (!hushed && !th.melody) {
            if (this._name === "swim" || this._name === "dive") {
                if (s === 3 || s === 10 || (s === 13 && I > 0.45)) {
                    const n = root + 12 + (s === 3 ? q[1] : s === 10 ? q[3] : q[2]);
                    this._kit.play("glass", 0.078, t, ratio(n - 74), 0, s === 3 ? this._left : this._right, 0.54);
                }
            } else if (this._name === "archery" || this._name === "javelin" || this._name === "longJump") {
                if (s === 6 || s === 14 || (s === 3 && I > 0.4)) {
                    const n = root + (s === 6 ? q[1] : s === 14 ? q[2] : q[3]);
                    this._kit.play("guitar", 0.118, t, ratio(n - 50), 0, this._right, sd * 2.55);
                }
            } else if (s === 7 || s === 14 || (s === 11 && I > 0.56)) {
                const hammer = this._name === "hammer";
                this._kit.play(s === 7 || hammer ? "conga" : "slap", hammer ? 0.16 : 0.117, t, hammer ? 0.76 : 1.15, 0, this._right);
            }
        }
        if (!hushed && this._night > 0.02) {
            if (s === 0) this._strings(root, q, t, 16 * sd, 0.043 * this._night);
            if (s === 2 || s === 11) {
                this._kit.play("glass", 0.06 * this._night, t, ratio(root + 12 + (s === 2 ? q[3] : q[2]) - 74), 0, this._left, sd * 2);
            }
        }

        // ---- brass section
        const brassV = ramp(I, 0.52, 0.7) * (hushed ? 0.3 : 1);
        if (brassV > 0.05 && th.brass.includes(s) && (bar % 2 === 0 || s !== 0)) {
            this._brass(th, chord, t, sd * (s === 0 ? 2.2 : 1.1), brassV, bar % 4 === 3 && s === 10);
        }

        // ---- the solo line
        const leadV = ramp(I, 0.7, 0.86) * (hushed ? 0 : 1);
        if (this._name === "highlights" && !hushed) {
            // Reprise the title over the reel's Dm–G–F–A turnaround.
            for (const [step, iv, len] of SUNSET_MELODY[[0, 1, 6, 3][bar % 4]]) {
                if (step === s) this._kit.play("horn", 0.178, t, ratio(iv), 0, this._solo, len * sd);
            }
        } else if (!th.melody && leadV > 0.05) {
            if (s === 0 && bar % 2 === 0) this._newPhrase(th, chord);
            for (const n of this._phrase) {
                if (n.step === s + (bar % 2) * 16) this._lead(th.root + 12 + th.scale[n.deg % th.scale.length] + Math.floor(n.deg / th.scale.length) * 12, t, sd * n.len, leadV);
            }
        }

        // ---- fills, crash, claps
        if (I > 0.5 && bar % 4 === 3 && s >= 12) this._snare(t, 0.5 + 0.12 * (s - 12), 0.8);
        if (I > 0.5 && bar % 4 === 0 && s === 0 && bar > 0) this._crash(t);
        if (I > 0.8 && (s === 4 || s === 12)) this._clap(t, 0.5);
        if (I > 0.8 && s % 4 === 2) this._tambourine(t, 0.5);
    }

    /**
     * The opening broadcast is scored independently of event hype. Four eight-bar
     * sections trade the tune, with a bar of stop-time before each big return.
     */
    private _sunset(th: Theme, bar: number, s: number, t: number, sd: number): void {
        const part = Math.floor(bar / 8);
        const final = this._name === "finale";
        const bridge = part === 1;
        const parade = part === 2;
        const big = final || part === 3;
        const night = this._night;
        const [offset, quality] = th.prog[bar];
        const q = QUALITY[quality];
        const n = th.root + offset;
        const kit = this._kit;
        const stop = (bar === 15 || bar === 31) && s >= 10;
        const fill = bar % 8 === 7 && s >= 12;
        const r = this._rand;

        // The drummer opens the hat on the "and", dropping to a cross-stick over
        // the guitar solo. A two-handed conga fill picks up the next section.
        if (!stop) {
            const kick = bridge ? [0, 7, 10] : big || night > 0.67 ? [0, 4, 8, 12] : [0, 6, 10];
            if (kick.includes(s)) this._kick(t, s === 0 ? 0.95 : 0.83);
            if (s === 4 || s === 12) {
                if (bridge) kit.play("block", 0.15, t + 0.009, 0.74, -0.21, this._bus);
                else this._snare(t + 0.008, 0.73, 0.91);
                if (big || night > 0.38) this._clap(t + 0.015, big ? 0.41 : 0.38 * night);
            }
            if (s % 2 === 0) this._hat(t, (s % 4 === 2 ? 0.58 : 0.39) * (bridge ? 0.62 : 1), s === 14 && !bridge);
            else if (big || parade) this._shaker(t, 0.61);
            if (s === 0 && bar % 8 === 0 && !bridge) this._crash(t);
            if (big && s % 4 === 2) this._tambourine(t, 0.56);
            if ([2, 5, 7, 10, 13, 14].includes(s) && !fill) {
                const open = s === 7 || s === 14;
                const level = (open ? 0.18 : 0.11) * (bridge ? 1.18 : 0.91);
                kit.play(open ? "conga" : "slap", level, t + 0.006, (s === 2 || s === 13 ? 0.91 : 1.07) + r() * 0.035, 0, open ? this._left : this._right);
            }
        }
        if (fill) {
            const pitch = [1.28, 1.16, 1.04, 0.89][s - 12];
            kit.play(s < 14 ? "slap" : "conga", 0.23, t, pitch, 0, s % 2 ? this._left : this._right);
        }
        if (stop) return;

        const bass = SUNSET_BASS[bridge ? 2 : parade ? 3 : bar % 2];
        const next = th.prog[(bar + 1) % th.prog.length][0];
        for (const [step, iv, length] of bass) {
            if (step !== s) continue;
            const note = iv === null ? th.root + next - 13 : n - 12 + iv;
            kit.play("bass", (s === 0 ? 0.39 : 0.32) * (1 - night * 0.16), t, ratio(note - 33), 0, this._bus, sd * length);
            if (night > 0.03) this._bass(note, t + 0.003, length * sd, night * 0.39);
        }

        // Voiced strings on opposite sides of the desk. The guitar rakes across
        // the chord in 14 ms. The electric piano answers on the following beat.
        if ((bridge ? [3, 7, 13] : [2, 6, 11, 14]).includes(s)) {
            const strings = [q[1], q[3], q[4] ?? 12];
            if (s === 6 || s === 13) strings.reverse();
            strings.forEach((iv, i) => {
                kit.play("guitar", (0.092 + r() * 0.021) * (1 - 0.42 * night), t + i * 0.007, ratio(n + iv - 50), 0, this._left, sd * (bridge ? 1.9 : 0.76));
            });
        }
        if (s === 0 || (s === 9 && !bridge)) {
            for (const iv of [q[1], q[2], q[3]]) this._piano(n + iv, t + 0.012, sd * (bridge ? 6 : 3.4), 0.053, this._right);
        }
        if (s === 0 && (parade || big || night > 0.1)) {
            this._strings(n, q, t, sd * (bar === 31 ? 9 : 16), (parade || big ? 0.058 : 0.039 * night));
        }
        if (night > 0.02 && s % 4 === 2) {
            const note = n + 12 + q[[1, 3, 2, 1][s >> 2]];
            kit.play("glass", night * 0.057, t, ratio(note - 74), 0, s < 8 ? this._right : this._left, sd * 2.2);
        }

        // The microphone on the trumpet sends a little of each phrase to tape.
        // On the second eight the tune passes to a single nylon-string guitar.
        for (const [step, iv, len, under] of SUNSET_MELODY[bar]) {
            if (s !== step) continue;
            const midi = th.root + 12 + iv;
            const hold = len * sd;
            if (bridge && bar !== 15) {
                kit.play("guitar", 0.23, t, ratio(midi - 50), 0, this._solo, hold);
                kit.play("glass", 0.095, t + 0.006, ratio(midi - 74), 0, this._right, hold);
            } else {
                kit.play("horn", big ? 0.227 : 0.211, t, ratio(midi - 62), 0, this._solo, hold);
                if (under !== undefined && (parade || big || bar === 0 || bar === 15)) {
                    kit.play("horn", 0.124, t + 0.009, ratio(th.root + 12 + under - 62) * 0.997, 0, this._right, hold * 0.93);
                }
                if (s === 0 || big) kit.play("glass", 0.052, t + 0.006, ratio(midi + 12 - 74), 0, this._left, 0.26);
            }
        }
    }

    /** Slow bow-in and slight tuning drift in each half of a 1970s string machine. */
    private _strings(n: number, q: number[], t: number, dur: number, v: number): void {
        const ctx = this._ctx;
        for (const [i, iv] of [q[1], q[2], q[3]].entries()) {
            const out = gain(ctx, i === 1 ? this._left : this._right);
            this._env(out, t, 0.27, v, dur, 0.22, 0.81);
            const o = ctx.createOscillator();
            o.setPeriodicWave(this._stringsWave);
            o.frequency.value = midi(n + iv + 12);
            o.detune.setValueAtTime(i % 2 ? -7 : 4, t);
            o.detune.linearRampToValueAtTime(i % 2 ? 5 : -3, t + dur);
            o.connect(out);
            o.start(t);
            o.stop(t + dur + 0.25);
        }
    }

    private _newPhrase(th: Theme, chord: [number, Quality]): void {
        const r = this._rand;
        const rhythms = [
            [0, 3, 6, 10],
            [0, 4, 7, 8, 12],
            [2, 5, 8, 11, 14],
            [0, 6, 8, 10, 16, 22, 24],
            [3, 6, 11, 14, 19, 22, 27],
        ];
        const base = rhythms[Math.floor(r() * rhythms.length)];
        const q = QUALITY[chord[1]];
        this._phrase = [];
        let deg = 3 + Math.floor(r() * 3);
        for (const step of base) {
            deg = Math.max(0, Math.min(10, deg + [-2, -1, -1, 1, 1, 2][Math.floor(r() * 6)]));
            // land on a chord tone when the note falls on a strong beat
            if (step % 4 === 0) {
                const tone = q[Math.floor(r() * 3) + 1] % 12;
                const idx = th.scale.findIndex((v) => v % 12 === (tone + chord[0]) % 12);
                if (idx >= 0) deg = idx + (deg >= th.scale.length ? th.scale.length : 0);
            }
            this._phrase.push({ step, deg, len: step % 4 === 0 ? 3 : 1.6 });
        }
    }

    // ------------------------------------------------------------------ instruments
    private _env(g: GainNode, t: number, a: number, peak: number, dur: number, release = 0.05, sustain = 0.6): void {
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(peak, t + a);
        g.gain.linearRampToValueAtTime(peak * sustain, t + Math.min(dur, a + 0.12));
        g.gain.setValueAtTime(peak * sustain, t + dur);
        g.gain.linearRampToValueAtTime(0.0001, t + dur + release);
    }

    private _noiseSrc(t: number, dur: number): AudioBufferSourceNode {
        const s = this._ctx.createBufferSource();
        s.buffer = this._noise;
        s.loop = true;
        s.start(t, this._rand() * 1.5);
        s.stop(t + dur);
        return s;
    }

    private _kick(t: number, v: number): void {
        const ctx = this._ctx;
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = "sine";
        o.frequency.setValueAtTime(140, t);
        o.frequency.exponentialRampToValueAtTime(44, t + 0.11);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.47 * v, t + 0.003);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
        o.connect(g);
        g.connect(this._bus);
        o.start(t);
        o.stop(t + 0.3);
        this._click(t, 0.08 * v);
    }

    private _click(t: number, v: number): void {
        const ctx = this._ctx;
        const n = this._noiseSrc(t, 0.02);
        const f = ctx.createBiquadFilter();
        f.type = "highpass";
        f.frequency.value = 3000;
        const g = ctx.createGain();
        g.gain.setValueAtTime(v, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.015);
        n.connect(f);
        f.connect(g);
        g.connect(this._bus);
    }

    private _snare(t: number, v: number, tone: number): void {
        const ctx = this._ctx;
        const n = this._noiseSrc(t, 0.25);
        const f = ctx.createBiquadFilter();
        f.type = "bandpass";
        f.frequency.value = 1900;
        f.Q.value = 0.7;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.38 * v, t + 0.002);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.17);
        n.connect(f);
        f.connect(g);
        g.connect(this._bus);
        const o = ctx.createOscillator();
        const og = ctx.createGain();
        o.type = "triangle";
        o.frequency.setValueAtTime(210, t);
        o.frequency.exponentialRampToValueAtTime(130, t + 0.08);
        og.gain.setValueAtTime(0.0001, t);
        og.gain.linearRampToValueAtTime(0.28 * v * tone, t + 0.002);
        og.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
        o.connect(og);
        og.connect(this._bus);
        o.start(t);
        o.stop(t + 0.12);
    }

    private _hat(t: number, v: number, open: boolean): void {
        const ctx = this._ctx;
        const dur = open ? 0.2 : 0.045;
        const n = this._noiseSrc(t, dur + 0.02);
        const f = ctx.createBiquadFilter();
        f.type = "highpass";
        f.frequency.value = 7500;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.13 * v, t + 0.002);
        g.gain.exponentialRampToValueAtTime(0.001, t + dur);
        n.connect(f);
        f.connect(g);
        g.connect(this._hats);
    }

    private _shaker(t: number, v: number): void {
        const ctx = this._ctx;
        const n = this._noiseSrc(t, 0.06);
        const f = ctx.createBiquadFilter();
        f.type = "bandpass";
        f.frequency.value = 5200;
        f.Q.value = 1.2;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.045 * v, t + 0.012);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
        n.connect(f);
        f.connect(g);
        g.connect(this._left);
    }

    private _clap(t: number, v: number): void {
        const ctx = this._ctx;
        for (let i = 0; i < 3; i++) {
            const tt = t + i * 0.011;
            const n = this._noiseSrc(tt, 0.2);
            const f = ctx.createBiquadFilter();
            f.type = "bandpass";
            f.frequency.value = 1300;
            f.Q.value = 1.1;
            const g = ctx.createGain();
            g.gain.setValueAtTime(0.0001, tt);
            g.gain.linearRampToValueAtTime(0.2 * v, tt + 0.002);
            g.gain.exponentialRampToValueAtTime(0.001, tt + (i === 2 ? 0.14 : 0.03));
            n.connect(f);
            f.connect(g);
            g.connect(this._bus);
        }
    }

    private _tambourine(t: number, v: number): void {
        const ctx = this._ctx;
        const n = this._noiseSrc(t, 0.12);
        const f = ctx.createBiquadFilter();
        f.type = "highpass";
        f.frequency.value = 9000;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.1 * v, t + 0.004);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
        n.connect(f);
        f.connect(g);
        g.connect(this._right);
    }

    private _crash(t: number): void {
        const ctx = this._ctx;
        const n = this._noiseSrc(t, 1.4);
        const f = ctx.createBiquadFilter();
        f.type = "highpass";
        f.frequency.value = 5000;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.16, t + 0.004);
        g.gain.exponentialRampToValueAtTime(0.001, t + 1.3);
        n.connect(f);
        f.connect(g);
        g.connect(this._left);
    }

    private _bass(note: number, t: number, dur: number, v: number): void {
        const ctx = this._ctx;
        const f0 = midi(note);
        const saw = ctx.createOscillator();
        const sub = ctx.createOscillator();
        saw.type = "sawtooth";
        sub.type = "sine";
        saw.frequency.value = f0;
        sub.frequency.value = f0;
        const lp = ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.Q.value = 2;
        lp.frequency.setValueAtTime(1100, t);
        lp.frequency.exponentialRampToValueAtTime(260, t + 0.14);
        const g = ctx.createGain();
        this._env(g, t, 0.004, 0.22 * v, dur * 0.8, 0.04, 0.7);
        saw.connect(lp);
        lp.connect(g);
        const sg = ctx.createGain();
        sg.gain.value = 0.7;
        sub.connect(sg);
        sg.connect(g);
        g.connect(this._bus);
        saw.start(t);
        sub.start(t);
        saw.stop(t + dur + 0.1);
        sub.stop(t + dur + 0.1);
    }

    private _clav(note: number, t: number, v: number): void {
        const ctx = this._ctx;
        const o = ctx.createOscillator();
        o.type = "sawtooth";
        o.frequency.value = midi(note);
        const bp = ctx.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.value = 2200;
        bp.Q.value = 3;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.09 * v, t + 0.002);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
        o.connect(bp);
        bp.connect(g);
        g.connect(this._left);
        const send = ctx.createGain();
        send.gain.value = 0.35;
        g.connect(send);
        send.connect(this._delay);
        o.start(t);
        o.stop(t + 0.1);
    }

    private _organChord(th: Theme, chord: [number, Quality], t: number, dur: number): void {
        const ctx = this._ctx;
        const q = QUALITY[chord[1]];
        const out = ctx.createGain();
        const level = 0.5 - 0.25 * ramp(this.level, 0.5, 1);
        out.gain.setValueAtTime(0.0001, t);
        out.gain.linearRampToValueAtTime(level, t + 0.03);
        out.gain.setValueAtTime(level, t + dur - 0.05);
        out.gain.linearRampToValueAtTime(0.0001, t + dur + 0.05);
        // the Leslie: a slow tremolo
        const trem = ctx.createGain();
        trem.gain.value = 0.8;
        const lfo = ctx.createOscillator();
        lfo.frequency.value = 5.8;
        const lfoG = ctx.createGain();
        lfoG.gain.value = 0.2;
        lfo.connect(lfoG);
        lfoG.connect(trem.gain);
        lfo.start(t);
        lfo.stop(t + dur + 0.1);
        trem.connect(out);
        if (ctx.createStereoPanner) {
            const rotary = ctx.createStereoPanner();
            lfoG.connect(rotary.pan);
            out.connect(rotary);
            rotary.connect(this._bus);
        } else out.connect(this._bus);
        for (const iv of q.slice(0, 4)) {
            const n = th.root + chord[0] + 12 + iv;
            for (const [mult, type, vol] of [[1, "sine", 0.03], [2, "sine", 0.015], [0.5, "triangle", 0.012]] as [number, OscillatorType, number][]) {
                const o = ctx.createOscillator();
                o.type = type;
                o.frequency.value = midi(n) * mult;
                const g = ctx.createGain();
                g.gain.value = vol;
                o.connect(g);
                g.connect(trem);
                o.start(t);
                o.stop(t + dur + 0.1);
            }
        }
    }

    /** Tine piano. The inharmonic strike dies long before the felt-damped body. */
    private _piano(n: number, t: number, dur: number, v: number, out: AudioNode): void {
        const ctx = this._ctx;
        const key = ctx.createOscillator();
        key.setPeriodicWave(this._keys);
        const strike = ctx.createOscillator();
        key.frequency.value = midi(n);
        strike.frequency.value = midi(n) * 3.97;
        const body = gain(ctx, out);
        const bell = gain(ctx, out);
        body.gain.setValueAtTime(0, t);
        body.gain.linearRampToValueAtTime(v, t + 0.006);
        body.gain.exponentialRampToValueAtTime(v * 0.28, t + dur);
        body.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.23);
        bell.gain.setValueAtTime(0, t);
        bell.gain.linearRampToValueAtTime(v * 0.23, t + 0.003);
        bell.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
        key.connect(body);
        strike.connect(bell);
        key.start(t);
        strike.start(t);
        strike.stop(t + 0.16);
        key.stop(t + dur + 0.24);
    }

    /** Four players scoop into harmony at different speeds, then fall away together. */
    private _brass(th: Theme, chord: [number, Quality], t: number, dur: number, v: number, fall: boolean): void {
        const ctx = this._ctx;
        const q = QUALITY[chord[1]];
        const tones = [q[1], q[2], q[3], 12];
        const send = gain(ctx, this._delay, 0.25);
        tones.forEach((iv, i) => {
            const n = th.root + chord[0] + iv + (i < 2 ? 0 : 12);
            const start = t + [0.009, 0.006, 0, 0.013][i];
            const g = gain(ctx, i % 2 ? this._right : this._left);
            this._env(g, start, 0.024, v * 0.133, dur, 0.085, 0.65);
            g.connect(send);
            const horn = ctx.createOscillator();
            horn.setPeriodicWave(this._reeds);
            horn.detune.value = [-7, 3, -3, 6][i];
            horn.frequency.setValueAtTime(midi(n - 0.63), start);
            horn.frequency.exponentialRampToValueAtTime(midi(n), start + 0.035);
            if (fall) {
                horn.frequency.setValueAtTime(midi(n), start + dur * 0.55);
                horn.frequency.exponentialRampToValueAtTime(midi(n - 4), start + dur + 0.072);
            }
            horn.connect(g);
            horn.start(start);
            horn.stop(start + dur + 0.1);
        });
    }

    private _lead(note: number, t: number, dur: number, v: number): void {
        const ctx = this._ctx;
        const a = ctx.createOscillator();
        const b = ctx.createOscillator();
        a.setPeriodicWave(this._reeds);
        b.type = "triangle";
        a.frequency.setValueAtTime(midi(note - 0.34), t);
        a.frequency.exponentialRampToValueAtTime(midi(note), t + 0.03);
        b.frequency.value = midi(note);
        b.detune.value = 6;
        const vib = ctx.createOscillator();
        vib.frequency.value = 5.2;
        const vg = ctx.createGain();
        vg.gain.setValueAtTime(0, t);
        vg.gain.linearRampToValueAtTime(8, t + dur * 0.8);
        vib.connect(vg);
        vg.connect(a.detune);
        vg.connect(b.detune);
        const lp = ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.setValueAtTime(1150, t);
        lp.frequency.linearRampToValueAtTime(2800, t + 0.045);
        lp.frequency.exponentialRampToValueAtTime(1640, t + dur);
        lp.Q.value = 0.5;
        const g = ctx.createGain();
        this._env(g, t, 0.02, 0.104 * v, dur, 0.096, 0.75);
        a.connect(lp);
        b.connect(lp);
        lp.connect(g);
        g.connect(this._bus);
        const send = ctx.createGain();
        send.gain.value = 0.35;
        g.connect(send);
        send.connect(this._delay);
        for (const o of [a, b, vib]) {
            o.start(t);
            o.stop(t + dur + 0.15);
        }
    }
}
