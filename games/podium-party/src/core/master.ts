/**
 * The master bus: mix trim -> glue compressor -> brickwall limiter -> output.
 *
 * The limiter is a lookahead peak limiter in an AudioWorklet: the signal is delayed by 5 ms, the
 * gain needed to keep every sample under the ceiling is known before the sample leaves, and the
 * gain applied is never above it, so nothing gets past the ceiling (a brickwall). The ceiling sits
 * at -1.9 dBFS, a margin that keeps inter-sample (true) peaks under about -1 dBTP.
 *
 * Where AudioWorklet is missing (very old browsers, file:// pages) a fast compressor and an
 * oversampled hard clipper at the same ceiling stand in.
 *
 * `MIX_TRIM` is the loudness normalisation: tools/loudness.mjs renders the real game mix offline
 * through this chain and measures it (ITU-R BS.1770 integrated loudness); the trim is set so an
 * event at the default volumes sits at about -14 LUFS.
 */

/** Linear gain into the glue compressor (loudness normalisation, measured by tools/loudness.mjs). */
export const MIX_TRIM = 2.48; // +7.9 dB
/** Sample-peak ceiling of the limiter, dBFS (leaves ~0.9 dB for inter-sample peaks: about -1 dBTP). */
export const CEILING_DB = -1.9;

const LIMITER_SRC = `
class PodiumLimiter extends AudioWorkletProcessor {
    constructor(opts) {
        super();
        const p = (opts && opts.processorOptions) || {};
        this.ceil = Math.pow(10, (p.ceilingDb ?? -1.9) / 20);
        this.L = Math.max(16, Math.round(sampleRate * (p.lookahead ?? 0.005)));
        this.size = this.L + 1;
        this.dl = [new Float32Array(this.size), new Float32Array(this.size)];
        this.req = new Float32Array(this.size).fill(1);
        this.w = 0;
        // monotonic deque of indices into req (sliding minimum over the lookahead window)
        this.dq = new Int32Array(this.size * 2);
        this.head = 0;
        this.tail = 0;
        this.n = 0;
        this.env = 1;
        this.att = 1 - Math.exp(-1 / (this.L / 6));
        this.rel = 1 - Math.exp(-1 / (sampleRate * (p.release ?? 0.08)));
        this.minGain = 1;
        this.port.onmessage = () => { this.port.postMessage(this.minGain); this.minGain = 1; };
    }
    process(inputs, outputs) {
        const inp = inputs[0];
        const out = outputs[0];
        const frames = out[0] ? out[0].length : 128;
        const chans = out.length;
        const size = this.size;
        for (let i = 0; i < frames; i++) {
            let peak = 0;
            const w = this.w;
            for (let c = 0; c < 2; c++) {
                const ch = inp && inp.length ? inp[Math.min(c, inp.length - 1)] : null;
                const x = ch ? ch[i] : 0;
                this.dl[c][w] = x;
                const a = x < 0 ? -x : x;
                if (a > peak) peak = a;
            }
            const r = peak > this.ceil ? this.ceil / peak : 1;
            this.req[w] = r;
            // push r into the sliding-min deque (store absolute sample numbers)
            const n = this.n;
            while (this.tail > this.head && this.req[this.dq[(this.tail - 1) % this.dq.length] % size] >= r) this.tail--;
            this.dq[this.tail % this.dq.length] = n;
            this.tail++;
            while (this.dq[this.head % this.dq.length] <= n - size) this.head++;
            const m = this.req[this.dq[this.head % this.dq.length] % size];
            this.env += (m - this.env) * (m < this.env ? this.att : this.rel);
            // the sample leaving now was written L samples ago
            const ro = (w + 1) % size;
            const g = Math.min(this.env, this.req[ro]);
            if (g < this.minGain) this.minGain = g;
            for (let c = 0; c < chans; c++) out[c][i] = this.dl[Math.min(c, 1)][ro] * g;
            this.w = ro;
            this.n = n + 1;
        }
        return true;
    }
}
registerProcessor("podium-limiter", PodiumLimiter);
`;

const loaded = new WeakMap<BaseAudioContext, Promise<boolean>>();

/** Loads the limiter worklet into a context once (resolves false if worklets are unavailable). */
function loadLimiter(ctx: BaseAudioContext): Promise<boolean> {
    let p = loaded.get(ctx);
    if (!p) {
        p = (async () => {
            if (!ctx.audioWorklet || typeof AudioWorkletNode === "undefined") return false;
            const url = URL.createObjectURL(new Blob([LIMITER_SRC], { type: "application/javascript" }));
            try {
                await ctx.audioWorklet.addModule(url);
                return true;
            } catch {
                return false;
            } finally {
                URL.revokeObjectURL(url);
            }
        })();
        loaded.set(ctx, p);
    }
    return p;
}

export interface MasterBus {
    /** Mix in here. */
    input: GainNode;
    /** Processing time of the glue compressor and peak limiter in seconds. */
    latency: number;
    /** The finished mix, before anybody has turned it down. */
    out: GainNode;
    /** The user's master volume (after the limiter, so normalisation is independent of it). */
    volume: GainNode;
    /** Resolves once the brickwall limiter is in the chain (true = worklet, false = fallback). */
    ready: Promise<boolean>;
    /** The worklet node, when loaded (its port reports the deepest gain reduction since last asked). */
    limiter: AudioWorkletNode | null;
}

/** Builds the master chain on a context, ending at `ctx.destination`. */
export function buildMaster(ctx: BaseAudioContext): MasterBus {
    const input = ctx.createGain();
    input.gain.value = MIX_TRIM;
    // glue: a gentle bus compressor that holds the band, the crowd and the effects together
    const glue = ctx.createDynamicsCompressor();
    glue.threshold.value = -10;
    glue.knee.value = 6;
    glue.ratio.value = 2;
    glue.attack.value = 0.012;
    glue.release.value = 0.22;
    input.connect(glue);
    const volume = ctx.createGain();
    volume.connect(ctx.destination);
    const out = ctx.createGain();
    out.connect(volume);
    // fallback limiter until (unless) the worklet is in: fast compressor + 4x oversampled clipper
    const fast = ctx.createDynamicsCompressor();
    fast.threshold.value = CEILING_DB - 1;
    fast.knee.value = 0;
    fast.ratio.value = 20;
    fast.attack.value = 0;
    fast.release.value = 0.08;
    const clip = ctx.createWaveShaper();
    clip.curve = clipCurve(Math.pow(10, CEILING_DB / 20));
    clip.oversample = "4x";
    glue.connect(fast);
    fast.connect(clip);
    clip.connect(out);
    // DynamicsCompressorNode has a fixed 6 ms pre-delay. Include both stages in the
    // rhythm clock, replacing the second compressor with the worklet's own lookahead.
    const lookahead = 0.005;
    const bus: MasterBus = { input, out, volume, latency: 0.012, ready: Promise.resolve(false), limiter: null };
    bus.ready = loadLimiter(ctx).then((ok) => {
        if (!ok) return false;
        try {
            const lim = new AudioWorkletNode(ctx, "podium-limiter", { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], processorOptions: { ceilingDb: CEILING_DB, lookahead, release: 0.08 } });
            glue.disconnect();
            glue.connect(lim);
            lim.connect(out);
            fast.disconnect();
            clip.disconnect();
            bus.limiter = lim;
            bus.latency = 0.006 + lookahead;
            return true;
        } catch {
            return false;
        }
    });
    return bus;
}

/** A transfer curve that is the identity under the ceiling and flat at it above (hard clip). */
function clipCurve(ceil: number): Float32Array<ArrayBuffer> {
    const n = 4097;
    const curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
        const x = (i / (n - 1)) * 2 - 1;
        curve[i] = Math.max(-ceil, Math.min(ceil, x));
    }
    return curve;
}
