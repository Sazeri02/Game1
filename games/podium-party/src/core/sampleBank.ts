import { printSample, type Print, type Sample } from "./samples";

const bank = new Map<Sample, Print>();
// One immutable native buffer per sound, shared by both band and field sources.
// Offline tools dispose of each context (and its buffers) after rendering a scene.
const contexts = new WeakMap<BaseAudioContext, Map<Sample, AudioBuffer>>();
let preparing: Promise<void> | null = null;

/** One short-lived worker per page. No dependency on a user gesture or an audio device. */
export function prepareSamples(): Promise<void> {
    if (preparing) return preparing;
    preparing = new Promise((resolve) => {
        try {
            const worker = new Worker(new URL("./samples.worker.ts", import.meta.url), { type: "module" });
            const finish = () => {
                worker.terminate();
                resolve();
            };
            worker.onmessage = ({ data }: MessageEvent<Print | null>) => {
                if (!data) finish();
                else bank.set(data.key, data);
            };
            worker.onerror = finish;
        } catch {
            // No workers or a restrictive CSP. Generate only requested samples on this thread.
            resolve();
        }
    });
    return preparing;
}

/** Build a native buffer lazily. This also handles unusual device sample rates and early unlocks. */
export function sample(ctx: BaseAudioContext, key: Sample): AudioBuffer {
    let buffers = contexts.get(ctx);
    if (!buffers) {
        buffers = new Map();
        contexts.set(ctx, buffers);
    }
    const ready = buffers.get(key);
    if (ready) return ready;
    const { rate, channels } = bank.get(key) ?? printSample(key);
    const buffer = ctx.createBuffer(channels.length, channels[0].length, rate);
    channels.forEach((data, i) => buffer.getChannelData(i).set(data));
    buffers.set(key, buffer);
    return buffer;
}
