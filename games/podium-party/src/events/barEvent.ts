import { hands } from "../game/hands";
import { chance } from "../core/chance";
import type { Vector3 } from "../engine/babylon";
import { trait } from "../game/rivals";
import type { Competitor } from "../game/types";
import { PALETTE } from "../engine/look";
import { say, t } from "../text/t";
import { TONE } from "../ui/tone";
import { BarCard, HEIGHT_WORDS, type BarWords, type HeightFlag } from "../ui/vault";
import { clamp, difficultyFactor, noise } from "./base";
import { FieldEvent } from "./fieldBase";

/** What there is to know about a bar before anybody has jumped it (m). */
export interface BarRules {
    /** Heights you may ask for, and the step between them. */
    low: number;
    high: number;
    step: number;
    /** Where the pointer starts for somebody with nothing to go on, and how far under a personal best. */
    start: number;
    under: number;
    /**
     * How a field spreads out: what the least and the most gifted clear on an ordinary day, what the hardest
     * difficulty adds, and how much of a vaulter's caution there is to spare (1: decimetres; less for less).
     */
    rival: { base: number; skill: number; hard: number; wobble: number; slip: number; care: number };
    /** The test bot's three heights, and how much less it asks for with shaky hands (m per second of slop). */
    bot: number[];
    botCare: number;
    /** Babs, while they think about it. */
    lines: string[];
    /** What is being named, if it is not a height in metres. */
    words?: BarWords;
}

/** Seconds to name a height. */
const PICK_TIME = 12;

/**
 * An event with a bar in it. Three attempts, and before each you name your own height: it has to beat the
 * best you have cleared, and if it stays up it is your mark. So every round is a bet on yourself.
 * The events bring the bar, the rules of thumb and the jumping.
 */
export abstract class BarEvent extends FieldEvent {
    /** True while a player is naming a height (the test harness waits on it). */
    public naming = false;
    protected abstract readonly rules: BarRules;
    /** Whatever outside shows what has been asked for. */
    protected abstract readonly stand: { raise(v: number, now?: boolean): void };
    protected readonly asked = new Map<string, number>();
    /** The sofa is asked once the height is known (see `putToSofa`). */
    protected override sofaAsks = false;
    protected override foulWord = t("Missed");

    /** Where the camera stands while a height is being named. */
    protected abstract pickShot(): { position: Vector3; target: Vector3; fov: number };

    protected get words(): BarWords {
        return this.rules.words ?? HEIGHT_WORDS;
    }

    /** 5.80, or 145. */
    private _n(v: number): string {
        return v.toFixed(this.words.digits);
    }

    /** 5.80 m, or 145 kg. */
    protected say(v: number): string {
        return t(this.words.unit, { n: this._n(v) });
    }

    /** To the nearest step. */
    protected snap(v: number): number {
        return Math.round(v / this.rules.step) * this.rules.step;
    }

    /** Equal heights go to whoever knocked fewer bars down getting there. */
    protected override countback(c: Competitor): number {
        return (this.marks.get(c.id) ?? []).filter((v) => !isFinite(v)).length;
    }

    protected override bustCall(name: string): string {
        return t("The bar comes down for {name}.", { name });
    }

    protected override foulCalls(name: string): string[] {
        return [t("Down it comes! No height there for {name}.", { name }), t("{name} takes the bar with them.", { name }), t("That's a miss for {name}.", { name })];
    }

    /** What a rival has in the legs on an ordinary day (m). */
    protected potential(c: Competitor): number {
        const r = this.rules.rival;
        return r.base + r.skill * c.skill + r.hard * difficultyFactor(this.game);
    }

    protected lead(but?: Competitor): number {
        const all = this.field.filter((o) => o !== but).map((o) => this.best(o)).filter((x) => isFinite(x));
        return all.length ? Math.max(...all) : NaN;
    }

    /** A rival names a height: something safe first, then up, and in the last round whatever wins it. */
    protected rivalBar(c: Competitor): number {
        const { low, high, step } = this.rules;
        const care = this.rules.rival.care;
        const p = this.potential(c);
        const best = this.best(c);
        const lead = this.lead(c);
        let bar: number;
        if (!isFinite(best)) bar = p - (this.round === 1 ? 0.24 : 0.2) * care;
        else bar = Math.max(best + step, p - (this.round === 2 ? 0.08 : 0.02) * care);
        // the last round is for winning: up to a little more than they usually have
        if (this.round === this.rounds && isFinite(lead) && lead >= (isFinite(best) ? best : 0) && lead + step < p + 0.11 * care) bar = Math.max(bar, lead + step);
        return clamp(this.snap(bar + noise() * 0.03 * care), isFinite(best) ? best + step : low, high);
    }

    /** What a rival gets out of one attempt (m). */
    protected rivalWorth(c: Competitor): number {
        const r = this.rules.rival;
        const nerve = trait(c, "nerve");
        const slip = chance() < (0.07 + 0.08 * (1 - c.skill)) * (1 - 0.5 * nerve) ? r.slip * (0.73 + chance()) : 0;
        return this.potential(c) + noise() * r.wobble * (1 - 0.35 * nerve) - slip;
    }

    protected simulate(c: Competitor): number {
        const bar = this.rivalBar(c);
        this.asked.set(c.id, bar);
        return this.rivalWorth(c) >= bar ? bar : NaN;
    }

    /** The heights worth knowing about when you name yours. */
    private _flags(c: Competitor): HeightFlag[] {
        const flags: HeightFlag[] = [];
        const rec = this.game.save.record(this.info.id).value;
        const lead = this.lead(c);
        const mine = this.best(c);
        const pb = this.game.party ? undefined : this.game.save.data.personalBests[this.info.id];
        if (isFinite(rec)) flags.push({ label: t("Record {what}", { what: this._n(rec) }), at: rec, tone: PALETTE.butter });
        if (isFinite(lead)) flags.push({ label: t("Leader {what}", { what: this._n(lead) }), at: lead, tone: "#ff8a6e" });
        if (isFinite(mine)) flags.push({ label: `${t(this.words.done)} ${this._n(mine)}`, at: mine, tone: "#49c2b4" });
        else if (pb !== undefined && isFinite(pb)) flags.push({ label: t("Your best {what}", { what: this._n(pb) }), at: pb, tone: "#49c2b4" });
        return flags;
    }

    private _stake(c: Competitor, v: number): [string, string] {
        const rec = this.game.save.record(this.info.id).value;
        const lead = this.lead(c);
        const mine = this.best(c);
        // the save's record only moves when the event ends: someone may have gone past it already
        if (isFinite(rec) && v > Math.max(rec, isFinite(lead) ? lead : 0, isFinite(mine) ? mine : 0) + 1e-6) return [t("A new game record"), TONE.great];
        if (isFinite(mine) && (!isFinite(lead) || mine > lead + 1e-6)) return [t("Extends your lead"), TONE.good];
        if (isFinite(lead) && v > lead + 1e-6) return [t("Takes the lead"), TONE.great];
        if (isFinite(lead) && v > lead - 1e-6) return [t("Level with the leader"), TONE.info];
        return isFinite(mine) ? [t("An improvement"), TONE.good] : [t("Gets you on the board"), TONE.paper];
    }

    /** The human names a height; the bar outside goes where they point. */
    protected async nameHeight(c: Competitor): Promise<number> {
        const g = this.game;
        const { low, high, step, start, under, bot, botCare, lines } = this.rules;
        const mine = this.best(c);
        const min = isFinite(mine) ? this.snap(mine + step) : low;
        const pb = g.save.pbs(c.playerIndex ?? 1)[this.info.id];
        const lead = this.lead(c);
        const tried = this.asked.get(c.id);
        // a sensible place to start pointing: near your usual, or a little under the height you just missed; and with
        // one go left and nothing to show for the others, half-way down to where a beginner starts (the best on this
        // save may have been set by whoever had the pad before you)
        const again = tried === undefined ? undefined : this.round === this.rounds ? Math.min(tried - under * 1.5, (tried + start) / 2) : tried - under * 0.5;
        let v = isFinite(mine) ? mine + under * 0.67 : (again ?? (pb !== undefined && isFinite(pb) ? pb - under : start));
        // in the last round, whatever would be worth a medal, if it is not a leap in the dark
        const third = this.field.filter((o) => o !== c).map((o) => this.best(o)).filter((x) => isFinite(x)).sort((a, b) => b - a)[2];
        if (this.round === this.rounds && isFinite(mine) && third !== undefined && third >= mine && third + step <= mine + under * 2) v = Math.max(v, third + step);
        if (this.round === this.rounds && isFinite(lead) && lead >= (isFinite(mine) ? mine : 0) && lead + step - v < under * 1.17) v = Math.max(v, lead + step);
        v = clamp(this.snap(v), min, high);
        const ctl = this.take(c);
        let set = false;
        const move = (d: number) => {
            const to = clamp(this.snap(v + d * step), min, high);
            if (Math.abs(to - v) < 1e-6) return;
            v = to;
            g.audio.blip(0.7 + (0.9 * (v - low)) / (high - low));
            show();
        };
        const party = g.party ? (c.playerIndex ?? 1) : undefined;
        const card = new BarCard(`${party ? `P${party} · ` : ""}${t(this.words.ask)}`, t("Attempt {n} of {of}", { n: this.round, of: this.rounds }), low, high, this._flags(c), { less: () => move(-1), more: () => move(1), set: () => (set = true) }, party ? { player: party } : {}, this.words);
        const show = () => {
            card.set(v, ...this._stake(c, v), min, high);
            this.stand.raise(v);
        };
        show();
        g.cam.shot(this.pickShot(), true);
        g.hud.clearBanners();
        g.hud.custom("bar", card.el);
        this.naming = true;
        g.hud.hidePrompt();
        g.hud.touch(["l", "r", "a"], say("DONE"));
        g.commentary.say(g.commentary.pick(lines), 2, 2.4, "babs");
        const since = this.time;
        let held = 0;
        // (the test bot knows what it is worth; with a beginner's hands it takes what it is offered)
        const knows = (bot[this.round - 1] ?? bot[bot.length - 1]) - botCare * hands.slop;
        const plan = hands.slop > 0.07 ? v : hands.slop > 0.01 ? Math.max(v, knows) : knows;
        await this.until(() => {
            const age = this.time - since;
            card.setTime(1 - age / PICK_TIME);
            if (ctl.bot) {
                const to = clamp(this.snap(plan), min, high);
                if (Math.abs(to - v) > 1e-6 && age > 0.5) move(Math.sign(to - v));
                return age > 1.6 && Math.abs(to - v) < 1e-6;
            }
            const dir = ctl.down("right") ? 1 : ctl.down("left") ? -1 : 0;
            if (ctl.pressed("right")) move(1);
            else if (ctl.pressed("left")) move(-1);
            // held: it walks
            held = dir ? held + g.realDt : 0;
            if (held > 0.34) {
                held -= 0.085;
                move(dir);
            }
            if (age > 0.35 && (ctl.pressed("action") || (!g.party && g.input.pressed("confirm")))) set = true;
            return set || age > PICK_TIME;
        });
        this.naming = false;
        g.hud.custom("bar", null);
        g.hud.touch(null);
        g.audio.select();
        this.stand.raise(v);
        return v;
    }

    /** The height is named: now the sofa can say what it thinks of it. */
    protected putToSofa(c: Competitor, bar: number): void {
        if (this.practicing) return;
        this.sofa?.ask(c, { title: `${c.isPlayer ? t("Player {n}", { n: c.playerIndex }) : this.short(c)} · ${this.say(bar)}`, low: t(this.words.fails), high: t(this.words.does) }, () => true, c.isPlayer);
    }

    /** How it went, once they are down: the plate, or the bar on the floor. `great` is a height worth a roar by itself. */
    protected callBar(c: Competitor, bar: number, cleared: boolean, great: number): void {
        const g = this.game;
        const a = this.ath(c);
        if (!cleared) {
            g.hud.stamp(t(this.words.miss), { tone: TONE.bad, sub: [this.say(bar), this.verdict].filter(Boolean).join(" · "), ms: 1800 });
            g.audio.aww();
            a.setExpression("sad", 2.5);
            return;
        }
        const big = bar >= great || bar > (this.lead(c) || 0);
        this.showMark(c, bar);
        g.audio.cheer(big ? 1 : 0.6, 2.5);
        g.stadium.crowd.cheer(big ? 1 : 0.6, 0.3);
        if (big) g.audio.applause(3, 1);
        a.setExpression(big ? "joy" : "happy", 2.4);
    }
}
