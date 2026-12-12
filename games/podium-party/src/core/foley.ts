import { gain, pan } from "./acoustics";
import { sample } from "./sampleBank";
import type { Effect } from "./samples";

export class Foley {
    private readonly _bank = new Map<Effect, AudioBuffer>();

    constructor(private readonly _ctx: BaseAudioContext, private readonly _sport: AudioNode) {}

    public play(key: Effect, peak: number, at: number, rate = 1, position = 0, output = this._sport): void {
        if (peak <= 0) return;
        let buffer = this._bank.get(key);
        if (!buffer) {
            buffer = sample(this._ctx, key);
            this._bank.set(key, buffer);
        }
        const src = this._ctx.createBufferSource();
        src.buffer = buffer;
        src.playbackRate.value = rate;
        src.connect(gain(this._ctx, pan(this._ctx, output, position), peak));
        src.start(at);
    }
}
