/**
 * The rules of a clay shoot, with nobody watching. The sky is one line, −1 at the left-hand trap to 1 at the
 * right. Clays cross it, quick at first and slower as they go, and everybody has a ring of their own to put
 * on them: left and right swing it, one press fires.
 *
 * Everybody is thrown the same clays at the same moment. The sooner one is hit the more it is worth. In the
 * pairs two cross in the middle, and one shot can have both. And now and then there is a gold one, which
 * belongs to whoever gets it first.
 */
export const SKY = { quick: 1.5, drag: 0.45, end: 2.02, gold: 1.62 } as const;
/** The ring: its reach and how near the middle is dead centre, how fast it swings and how soon it gets going, and where the sky stops. */
export const RING = { reach: 0.06, dead: 0.02, speed: 1.75, start: 0.1, stop: 0.05, edge: 0.96 } as const;
/** Seconds between barrels; a second press sooner than `both` lets the two of them go at once. */
export const GUN = { gap: 0.2, both: 0.13, most: 3 } as const;
/** What a clay is worth, by how far it has flown; what a gold one is; and what there is on top for two with one shot. */
export const WORTH = { quick: 0.7, middle: 1.3, gold: 5, two: 3 } as const;
/** Missed this many running, and the next one is delivered by hand. */
export const COLD = 3;
/** Seconds pushing at the edge of the sky before the feet go round as well. */
export const ROUND = 1.5;

export type Fall = "both" | "duck" | "delivery" | "round";
/** Seconds each of them takes to get over. */
export const LONG: Record<Fall, number> = { both: 2, duck: 1.7, delivery: 1.5, round: 2.1 };

export const flown = (t: number, quick: number = SKY.quick): number => (t <= 0 ? 0 : (quick / SKY.drag) * (1 - Math.exp(-SKY.drag * t)));
export const pace = (t: number, quick: number = SKY.quick): number => quick * Math.exp(-SKY.drag * Math.max(0, t));
/** Seconds until one has flown so far. */
export const when = (s: number, quick: number = SKY.quick): number => -Math.log(1 - (s * SKY.drag) / quick) / SKY.drag;

export interface Clay {
    /** Its place on everybody's sheet; −1 for a gold one. */
    n: number;
    id: number;
    /** The trap it leaves: −1 the left, 1 the right. */
    from: -1 | 1;
    gold: boolean;
    /** Seconds since it left (below nought: on its way). */
    t: number;
    /** A gold one that somebody has had. */
    taken: boolean;
}

export const across = (c: Clay, ago = 0): number => c.from * (1 - flown(c.t - ago, c.gold ? SKY.gold : SKY.quick));
export const heading = (c: Clay): number => -c.from * pace(c.t, c.gold ? SKY.gold : SKY.quick);
export const flying = (c: Clay): boolean => c.t >= 0 && flown(c.t, c.gold ? SKY.gold : SKY.quick) < SKY.end && !c.taken;
export const worth = (c: Clay): number => {
    if (c.gold) return WORTH.gold;
    const s = flown(c.t);
    return s < WORTH.quick ? 3 : s < WORTH.middle ? 2 : 1;
};

// ------------------------------------------------------------------ what is thrown, and when

/** One word from the shooter, and what comes of it. */
export interface Pull {
    /** Seconds from the call until anything happens: nobody knows how many. */
    hold: number;
    clays: { from: -1 | 1; gold?: boolean; after?: number }[];
}
export type Part = "singles" | "pairs" | "flurry";
export const PARTS: readonly Part[] = ["singles", "pairs", "flurry"];
export const PLAN = { singles: 6, pairs: 5, flurry: 9 } as const;
export const CLAYS = PLAN.singles + 2 * PLAN.pairs + PLAN.flurry;
/** As many points as there are: every clay early, every pair with one shot, and all three gold ones. */
export const PERFECT = 3 * PLAN.singles + (2 * 2 + WORTH.two) * PLAN.pairs + 3 * PLAN.flurry + 3 * WORTH.gold;

/** The sheet for one part. The same for everybody, and nobody has seen it. */
export function programme(part: Part, luck: () => number, few = 1): Pull[] {
    let last: -1 | 1 = luck() < 0.5 ? -1 : 1;
    let same = 0;
    // (never three running from the same trap: people stop looking at the other one)
    const side = (): -1 | 1 => {
        const s: -1 | 1 = luck() < 0.5 ? -1 : 1;
        same = s === last ? same + 1 : 0;
        if (same > 1) (last = -s as -1 | 1), (same = 0);
        else last = s;
        return last;
    };
    const hold = () => 0.45 + 0.85 * luck();
    const count = Math.max(1, Math.round(PLAN[part] * few));
    if (part === "singles") return Array.from({ length: count }, () => ({ hold: hold(), clays: [{ from: side() }] }));
    if (part === "pairs") {
        const out: Pull[] = Array.from({ length: count }, () => ({ hold: hold(), clays: [{ from: -1 }, { from: 1 }] }));
        out.splice(Math.min(3, count), 0, { hold: hold(), clays: [{ from: side(), gold: true }] });
        return out;
    }
    // one word, and they do not stop
    const clays: Pull["clays"] = [];
    let at = 0;
    for (let i = 0; i < count; i++) {
        clays.push({ from: side(), after: at });
        if (i === 3 || i === count - 1) clays.push({ from: side(), gold: true, after: at + (i === 3 ? 0.55 : 0.95) });
        at += 1.12 - 0.035 * i + (i === 3 ? 0.5 : 0);
    }
    return [{ hold: hold(), clays }];
}

// ------------------------------------------------------------------ the traps

export type Thrown = { kind: "call"; pull: number } | { kind: "throw"; clay: Clay } | { kind: "gone"; clay: Clay } | { kind: "over" };

/** The traps, and everything in the air: one of these between everybody. */
export class Range {
    public phase: "rest" | "wait" | "fly" | "over" = "rest";
    public readonly clays: Clay[] = [];
    public pull = -1;
    private _t = 0;
    private _n: number;

    /** `first`: the number the next clay has on the sheet. */
    constructor(private readonly _pulls: Pull[], first = 0, private readonly _rest = 0.75) {
        this._n = first;
    }

    public step(dt: number): Thrown[] {
        const out: Thrown[] = [];
        if (this.phase === "over") return out;
        this._t += dt;
        if (this.phase === "rest" && this._t >= this._rest) {
            this.pull++;
            const p = this._pulls[this.pull];
            if (!p) {
                this.phase = "over";
                return [{ kind: "over" }];
            }
            this.clays.length = 0;
            for (const c of p.clays) this.clays.push({ n: c.gold ? -1 : this._n++, id: this.pull * 100 + this.clays.length, from: c.from, gold: !!c.gold, t: -p.hold - (c.after ?? 0), taken: false });
            this.phase = "wait";
            this._t = 0;
            out.push({ kind: "call", pull: this.pull });
        }
        if (this.phase !== "wait" && this.phase !== "fly") return out;
        let left = false;
        for (const c of this.clays) {
            const was = c.t;
            const up = flying(c) || was < 0;
            c.t += dt;
            if (was < 0 && c.t >= 0) {
                this.phase = "fly";
                out.push({ kind: "throw", clay: c });
            }
            if (c.t < 0 || flying(c)) left = true;
            else if (up && !c.taken) out.push({ kind: "gone", clay: c });
        }
        if (!left && this.phase === "fly") {
            this.phase = "rest";
            this._t = 0;
        }
        return out;
    }

    /** Nobody has any use for what is left of this one. */
    public clear(): void {
        if (this.phase !== "fly" || this.clays.some((c) => c.t < 0)) return;
        this.phase = "rest";
        this._t = 0;
    }
}

// ------------------------------------------------------------------ and somebody with a ring

export interface Aim {
    /** −1..1: which way to swing. */
    way: number;
    press: boolean;
    lag?: number;
}

export type Shot =
    | { kind: "hit"; clays: Clay[]; points: number; off: number; both: boolean; dead: boolean }
    | { kind: "miss"; clay: Clay | null; off: number }
    | { kind: "click" }
    | { kind: "fall"; fall: Fall };

/** How each clay went, on one person's sheet: what it was worth, or nothing. */
export type Tick = 0 | 1 | 2 | 3 | null;

export class Shooter {
    public x = 0;
    public u = 0;
    public shells = 2;
    public points = 0;
    public readonly sheet: Tick[] = Array.from({ length: CLAYS }, () => null);
    public golds = 0;
    public twos = 0;
    /** The longest run of clays broken, and the one going on. */
    public streak = 0;
    public run = 0;
    public cold = 0;
    public fallen: Fall | null = null;
    public down = 0;
    /** Seconds since the last press that did anything. */
    public since = 9;
    /** Seconds spent pushing at the edge. */
    public push = 0;
    private _due = false;
    /** How fast the ring is really going, helping hand included. */
    private _going = 0;
    private readonly _had = new Set<number>();

    /** Whether this one is still there as far as they are concerned. */
    public up(c: Clay): boolean {
        return flying(c) && !this._had.has(c.id);
    }

    /** A new pull: two in the gun, and yesterday's clays forgotten. Somebody who has missed three gets the next one in person. */
    public call(): Shot[] {
        this._had.clear();
        this.shells = 2;
        this.push = 0;
        if (!this._due || this.fallen) return [];
        this._due = false;
        this.cold = 0;
        return [this._fall("delivery")];
    }

    /** One has left the trap: in a flurry there is always something to put in the gun. */
    public thrown(c: Clay): void {
        if (c.gold) this.shells = Math.min(GUN.most, this.shells + 1);
        else if (this.shells < 2) this.shells = 2;
    }

    /** One got away. */
    public gone(c: Clay): void {
        if (c.gold || this._had.has(c.id)) return;
        this.sheet[c.n] = 0;
        this.run = 0;
        if (++this.cold >= COLD) this._due = true;
    }

    private _fall(fall: Fall): Shot {
        this.fallen = fall;
        this.down = 0;
        this.u = 0;
        this.push = 0;
        return { kind: "fall", fall };
    }

    public step(dt: number, range: Range, aim: Aim, window = 1): Shot[] {
        const out: Shot[] = [];
        this.since += dt;
        if (this.fallen) {
            this.x += (0 - this.x) * (1 - Math.exp(-dt * 3));
            if ((this.down += dt) >= LONG[this.fallen]) {
                this.fallen = null;
                this.shells = 2;
            }
            return out;
        }
        const way = Math.max(-1, Math.min(1, aim.way));
        const reach = RING.reach * window;
        // a ring that is nearly on something goes along with it a little: nobody's thumbs are that smooth
        let help = 0;
        for (const c of range.clays) {
            if (!this.up(c)) continue;
            const v = heading(c);
            const near = 1 - Math.abs(across(c) - this.x) / (2.6 * reach);
            if (near > 0 && way * v >= 0) help = Math.max(help, 0) + 0.55 * near * v * (Math.abs(help) > 0 ? 0 : 1);
        }
        const want = way * RING.speed;
        this.u += (want - this.u) * (1 - Math.exp(-dt / (Math.abs(way) > 0.05 ? RING.start : RING.stop)));
        this._going = this.u + help * (1 - 0.6 * Math.abs(way));
        this.x += this._going * dt;
        const edge = Math.abs(this.x) >= RING.edge;
        this.x = Math.max(-RING.edge, Math.min(RING.edge, this.x));
        // pushing at the end of the sky: sooner or later the feet follow
        this.push = edge && Math.abs(way) > 0.6 && Math.sign(way) === Math.sign(this.x) ? this.push + dt : 0;
        if (this.push > ROUND) return [this._fall("round")];
        if (aim.press) this._fire(range, aim.lag ?? 0, reach, out);
        return out;
    }

    private _fire(range: Range, lag: number, reach: number, out: Shot[]): void {
        if (range.phase === "rest" || range.phase === "over") return;
        // before there is anything to shoot at: it has to land somewhere
        if (range.phase === "wait") return void out.push(this._fall("duck"));
        if (this.since < GUN.both && this.shells > 0) return void out.push(this._fall("both"));
        if (this.since < GUN.gap) return;
        if (!this.shells) {
            this.since = 0;
            return void out.push({ kind: "click" });
        }
        this.since = 0;
        this.shells--;
        // where the ring was, and where they were, in the picture that was being looked at
        const x = this.x - this._going * lag;
        const near = range.clays.filter((c) => this.up(c)).map((c) => ({ c, off: (x - across(c, lag)) * Math.sign(heading(c)) })).sort((a, b) => Math.abs(a.off) - Math.abs(b.off));
        const hits = near.filter((n) => Math.abs(n.off) <= reach);
        if (!hits.length) return void out.push({ kind: "miss", clay: near[0]?.c ?? null, off: near[0]?.off ?? 0 });
        let points = 0;
        for (const { c } of hits) {
            const w = worth(c);
            points += w;
            this._had.add(c.id);
            if (c.gold) {
                c.taken = true;
                this.golds++;
            } else {
                this.sheet[c.n] = w as Tick;
                this.streak = Math.max(this.streak, ++this.run);
                this.cold = 0;
                this._due = false;
            }
        }
        const both = hits.length > 1;
        if (both) {
            points += WORTH.two;
            this.twos++;
        }
        this.points += points;
        out.push({ kind: "hit", clays: hits.map((n) => n.c), points, off: hits[0].off, both, dead: Math.abs(hits[0].off) <= RING.dead * (reach / RING.reach) });
    }

    public get broken(): number {
        return this.sheet.filter((s) => s).length;
    }
}

/** Somebody who does this for a living, or the machine doing it for you. */
export class Marksman {
    private _pull = -1;
    private readonly _seen = new Map<number, number>();
    private readonly _slips = new Map<string, number>();
    private _wait = 0;
    private _two = false;
    private _eye = 0;

    /** `slip`: how far out one press is (s); `quick`: seconds before they have noticed; `dare`: whether they wait for a pair to cross; `greed`: whether they go for a gold one. */
    constructor(private readonly _slip: (what: string) => number, private readonly _quick: (what: string) => number, private readonly _dare: () => boolean, private readonly _greed: () => boolean = () => true) {}

    private _once(what: string, make: () => number): number {
        const was = this._slips.get(what);
        if (was !== undefined) return was;
        const v = make();
        this._slips.set(what, v);
        return v;
    }

    public aim(s: Shooter, range: Range, dt: number): Aim {
        const out: Aim = { way: 0, press: false };
        this._wait = Math.max(0, this._wait - dt);
        if (s.fallen) return out;
        if (range.pull !== this._pull) {
            this._pull = range.pull;
            this._seen.clear();
            this._slips.clear();
            this._two = this._dare();
            this._eye = this._slip("eye") * 0.9;
        }
        const go = (x: number, hurry = 14) => {
            const d = x - s.x - s.u * 0.05;
            out.way = Math.abs(d) < 0.012 ? 0 : Math.max(-1, Math.min(1, d * hurry));
        };
        const live = range.clays.filter((c) => s.up(c));
        for (const c of live) if (!this._seen.has(c.id)) this._seen.set(c.id, this._quick(`see${c.id}`));
        const known = live.filter((c) => c.t >= this._seen.get(c.id)! && (!c.gold || this._once(`gold${c.id}`, () => Number(this._greed())) > 0));
        if (!known.length) {
            if (range.phase !== "fly" || !live.length) go(0, 5);
            return out;
        }
        const pair = known.filter((c) => !c.gold);
        if (this._two && pair.length === 2 && range.clays.length === 2 && flown(pair[0].t) < 1.02) {
            // stand still in the middle of the sky, and let them come
            go(this._eye);
            const left = when(1) - pair[0].t;
            if (left + this._once("cross", () => this._slip("cross")) <= 0) out.press = this._again("cross");
            return out;
        }
        // whichever will be worth most by the time it can be got to: gold, then whatever is nearly gone and still worth having
        const c = known.slice().sort((a, b) => this._cost(s, b) - this._cost(s, a))[0];
        const v = heading(c);
        const x = across(c);
        const key = `${c.id}:${s.shells}:${s.since > 1 ? 0 : 1}`;
        // go and stand a little way in front of it, and let it fly into the ring
        const gap = (x - s.x) * Math.sign(v);
        const lead = Math.max(0.06, Math.min(0.34, 0.1 + 0.16 * Math.abs(gap)));
        const meets = gap < 0 && Math.abs(s.u) < 0.7;
        // (and nobody's eye is any better than their thumb)
        if (!meets) go(x + Math.sign(v) * lead + this._once(`eye${key}`, () => this._slip(`eye${key}`)) * 0.9);
        else go(s.x);
        const closing = v - s.u;
        const left = Math.abs(closing) > 0.2 ? (s.x - x) / closing : 0;
        const off = Math.abs(s.x - x);
        if (this._wait <= 0 && off < 0.34 && left + this._once(key, () => this._slip(key)) <= 0) out.press = this._again(key);
        return out;
    }

    private _cost(s: Shooter, c: Clay): number {
        const soon = Math.abs(across(c) - s.x) / 2.6;
        const then = { ...c, t: c.t + soon };
        return flying(then) ? worth(then) + flown(then.t) * 0.45 - soon * 0.6 : -1;
    }

    /** One press, and then a moment to see what came of it. */
    private _again(key: string): boolean {
        if (this._wait > 0) return false;
        this._wait = 0.24;
        this._slips.delete(key);
        return true;
    }
}
