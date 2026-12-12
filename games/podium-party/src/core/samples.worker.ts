import { patches, printSample, type Effect, type Sample } from "./samples";

// Convolver impulses must match the output sample rate. Prepare both common device rates.
// Transfer one sound at a time, starting with the ones used on the very first click.
const queue: Sample[] = ["noise", "stadium-48000", "stadium-44100", "pool-48000", "pool-44100", ...Object.keys(patches) as Effect[]];
for (const key of queue) {
    const sound = printSample(key);
    self.postMessage(sound, { transfer: sound.channels.map((channel) => channel.buffer) });
}
self.postMessage(null);
