import {
  audioFile,
  defineInput,
  drums,
  guitar,
  impulse,
  microphone,
  oscillator,
  piano,
  sine,
  sweep,
  whiteNoise,
} from '@soundor/web-runtime/input';

import { synthLoop, type Channels } from './signals';

/**
 * A source that loops `render`'s samples, rendered once per sample rate and
 * started where the transport is.
 */
function loop(id: string, label: string, render: (rate: number) => Channels) {
  const rendered = new Map<number, Channels>();
  return defineInput({
    id,
    label,
    start({ context, destination, timeInSeconds }) {
      const rate = context.sampleRate;
      let channels = rendered.get(rate);
      if (!channels) {
        channels = render(rate);
        rendered.set(rate, channels);
      }
      const buffer = context.createBuffer(channels.length, channels[0]!.length, rate);
      channels.forEach((samples, channel) => buffer.copyToChannel(samples, channel));
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.connect(destination);
      source.start(0, timeInSeconds % buffer.duration);
      return () => {
        source.stop();
        source.disconnect();
      };
    },
  });
}

export default [
  piano(),
  guitar(),
  drums(),
  sine(),
  whiteNoise(),
  sweep(),
  impulse(),
  oscillator(),
  audioFile(),
  microphone(),
  loop('prism-demo', 'Synth loop', synthLoop),
];
