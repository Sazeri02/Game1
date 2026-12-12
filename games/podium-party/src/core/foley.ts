import { gain, pan } from "./acoustics";
import { sample } from "./sampleBank";
import type { Effect } from "./samples";

export class Foley {
    constructor(private readonly _ctx: BaseAudioContext, private readonly _sport: AudioNode) {}

    public play(key: Effect, peak: number, at: number, rate = 1, position = 0, output = this._sport, hold?: number): void {
        if (peak <= 0) return;
        const src = this._ctx.createBufferSource();
        src.buffer = sample(this._ctx, key);
        src.playbackRate.value = rate;
        const envelope = gain(this._ctx, pan(this._ctx, output, position), peak);
        if (hold !== undefined) {
            const release = at + hold;
            envelope.gain.setValueAtTime(peak, release);
            envelope.gain.linearRampToValueAtTime(0, release + 0.061);
        }
        src.connect(envelope);
        src.start(at);
        if (hold !== undefined) src.stop(at + hold + 0.065);
    }
}
