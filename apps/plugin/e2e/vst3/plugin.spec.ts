import { launchHost, rms, sine, type Vst3Host } from '@soundor/vitest-e2e';
import { expect, test } from 'vitest';

// The Release build, loaded in Soundor's headless host: the processor as a
// DAW runs it, through the VST3 adapter. Build it first with `pnpm build:vst3`.
const RELEASE = '.soundor/dist/vst3/Soundor Prism.vst3';

const launch = () => launchHost({ plugin: RELEASE, sampleRate: 48_000, blockSize: 512 });

const tone = (frequency: number, seconds = 1) => sine(frequency, { seconds, amplitude: 0.25 });

/** The level of `output` against `input`, in dB, over their second half. */
function gain(input: Float32Array, output: Float32Array) {
  const settled = (samples: Float32Array) => samples.subarray(samples.length / 2);
  return 20 * Math.log10(rms(settled(output)) / rms(settled(input)));
}

async function process(vst3: Vst3Host, input: Float32Array) {
  const { outputs } = await vst3.process({ inputs: [[input, input]] });
  return outputs[0]!;
}

test('a new instance passes audio through unchanged', async () => {
  const vst3 = await launch();
  const input = tone(440, 0.1);
  const [left, right] = await process(vst3, input);
  expect(left).toEqual(input);
  expect(right).toEqual(input);
});

test('a band filters as its parameters say, and bypass passes the audio through', async () => {
  const vst3 = await launch();
  await vst3.parameter('Band 1 active').set({ plain: 1 });
  await vst3.parameter('Band 1 frequency').set({ plain: 1000 });
  await vst3.parameter('Band 1 gain').set({ plain: 12 });
  const input = tone(1000);
  const [left, right] = await process(vst3, input);
  expect(gain(input, left!)).toBeCloseTo(12, 1);
  expect(gain(input, right!)).toBeCloseTo(12, 1);
  // Far below the bell, only its skirt is left.
  const low = tone(50);
  expect(Math.abs(gain(low, (await process(vst3, low))[0]!))).toBeLessThan(0.1);

  await vst3.parameter('Bypass').set({ plain: 1 });
  await process(vst3, input); // the 10 ms crossfade
  const bypassed = await process(vst3, input);
  expect(bypassed[0]).toEqual(input);
});

test('a saved state brings the bands back', async () => {
  const vst3 = await launch();
  await vst3.parameter('Band 4 active').set({ plain: 1 });
  await vst3.parameter('Band 4 type').set({ plain: 3 }); // low cut
  await vst3.parameter('Band 4 slope').set({ plain: 4 }); // 48 dB/oct
  await vst3.parameter('Band 4 frequency').set({ plain: 400 });
  const state = await vst3.getState();
  await vst3.recreate();
  await vst3.setState(state);
  const input = tone(100);
  const [left] = await process(vst3, input);
  // Two octaves under a 48 dB/oct cut.
  expect(gain(input, left!)).toBeLessThan(-80);
});

test('a dynamic band follows the level, and a saved state brings its dynamics back', async () => {
  const vst3 = await launch();
  await vst3.parameter('Band 1 active').set({ plain: 1 });
  await vst3.parameter('Band 1 dynamics').set({ plain: 1 });
  await vst3.parameter('Band 1 range').set({ plain: -12 });
  await vst3.parameter('Band 1 threshold').set({ plain: -22 });
  const loud = tone(1000);
  const quiet = sine(1000, { seconds: 1, amplitude: 0.025 });
  // The tone peaks 10 dB over the threshold, 2:1.
  expect(gain(loud, (await process(vst3, loud))[0]!)).toBeCloseTo(-5, 1);
  await process(vst3, quiet);
  expect(gain(quiet, (await process(vst3, quiet))[0]!)).toBeCloseTo(0, 1);

  const state = await vst3.getState();
  await vst3.recreate();
  await vst3.setState(state);
  expect(gain(loud, (await process(vst3, loud))[0]!)).toBeCloseTo(-5, 1);
});

/** A wide 12 dB bell at 1 kHz in slot 1. */
async function boost(vst3: Vst3Host) {
  await vst3.parameter('Band 1 active').set({ plain: 1 });
  await vst3.parameter('Band 1 gain').set({ plain: 12 });
  await vst3.parameter('Band 1 Q').set({ plain: 0.5 });
}

test('Auto Gain is a toggle hosts can automate, off in a new instance', async () => {
  const vst3 = await launch();
  const autoGain = (await vst3.getParameters()).find(({ title }) => title === 'Auto Gain');
  expect(autoGain).toMatchObject({ stepCount: 1, normalized: 0, defaultNormalized: 0 });
  expect(autoGain!.flags).toMatchObject({ canAutomate: true, readOnly: false, hidden: false });
});

test('an offline render turns Auto Gain on and off where the automation does', async () => {
  const vst3 = await launchHost({
    plugin: RELEASE,
    sampleRate: 48_000,
    blockSize: 512,
    processMode: 'offline',
  });
  await boost(vst3);
  await vst3.parameter('Output gain').set({ plain: -3 });
  const { id } = await vst3.parameter('Auto Gain').get();
  const input = tone(1000, 3);
  await process(vst3, tone(1000, 0.5)); // the band fades in
  const { outputs } = await vst3.process({
    inputs: [[input, input]],
    parameterChanges: [
      { id, value: 1, time: 48_000 },
      { id, value: 0, time: 96_000 },
    ],
  });
  // The second half of each second, once it has settled.
  const second = (at: number) => {
    const part = (samples: Float32Array) => samples.subarray(at * 48_000, (at + 1) * 48_000);
    return gain(part(input), part(outputs[0]![0]!));
  };
  expect(second(0)).toBeCloseTo(9, 1);
  expect(second(1)).toBeLessThan(6);
  expect(second(1)).toBeGreaterThan(0);
  expect(second(2)).toBeCloseTo(9, 1);
  expect((await vst3.parameter('Output gain').get()).plain).toBeCloseTo(-3, 3);
});

test('a saved state brings Auto Gain back, and the gain it applies', async () => {
  const vst3 = await launch();
  await boost(vst3);
  await vst3.parameter('Auto Gain').set({ plain: 1 });
  const input = tone(1000);
  await process(vst3, input);
  const before = gain(input, (await process(vst3, input))[0]!);
  expect(before).toBeLessThan(9);
  const state = await vst3.getState();
  await vst3.recreate();
  await vst3.setState(state);
  await process(vst3, input);
  expect(gain(input, (await process(vst3, input))[0]!)).toBeCloseTo(before, 3);
});

test('hosts are offered no delta parameter, and no latency', async () => {
  const vst3 = await launch();
  const titles = (await vst3.getParameters()).map(({ title }) => title);
  expect(titles).toContain('Bypass');
  expect(titles.filter((title) => /delta/i.test(title))).toEqual([]);
  expect((await vst3.getLatency()).latencySamples).toBe(0);
});
