import { defineSoundorConfig, type Formatter, type Parser } from '@soundor/config';
import { vst3Runtime } from '@soundor/vst3-runtime';
import { webRuntime } from '@soundor/web-runtime';

import manifest from './package.json' with { type: 'json' };
import {
  ATTACK_MAX,
  ATTACK_MIN,
  FREQUENCY_MAX,
  FREQUENCY_MIN,
  GAIN_LIMIT,
  IO_GAIN_LIMIT,
  Q_MAX,
  Q_MIN,
  RATIO_MAX,
  RATIO_MIN,
  RELEASE_MAX,
  RELEASE_MIN,
  THRESHOLD_MAX,
  THRESHOLD_MIN,
  bandParameterId,
  bandSlots,
  channels,
  defaultBand,
  filterTypes,
  slopes,
  type BandSettings,
} from './src/bands/catalog';
import { PRESET_EXTENSION } from './src/presets/extension';
import { factoryPresets } from './factory-presets';

// Host-facing text. The UI formats values itself (true minus signs, signed
// gains); hosts and typed input use these, which read back what they write.
const decibels = {
  unit: 'dB',
  format: ((e) => e.concat(e.fixed(e.value, 1), ' dB')) satisfies Formatter<'float32'>,
  parse: ((e) =>
    e.parseFloat32(e.removeSuffix(e.lower(e.trim(e.text)), 'db'))) satisfies Parser<'float32'>,
} as const;

const frequency = {
  type: 'float32',
  min: FREQUENCY_MIN,
  max: FREQUENCY_MAX,
  default: defaultBand.frequency,
  mapping: 'log',
  unit: 'Hz',
  // 31.5 Hz, 240 Hz, 3.10 kHz, 11.5 kHz
  format: ((e) =>
    e.if(
      e.gte(e.value, 10_000),
      e.concat(e.fixed(e.div(e.value, 1000), 1), ' kHz'),
      e.if(
        e.gte(e.value, 1000),
        e.concat(e.fixed(e.div(e.value, 1000), 2), ' kHz'),
        e.if(
          e.gte(e.value, 100),
          e.concat(e.fixed(e.value, 0), ' Hz'),
          e.concat(e.fixed(e.value, 1), ' Hz'),
        ),
      ),
    )) satisfies Formatter<'float32'>,
  // "3.1 kHz", "3.1k", "3100", "440 hz"
  parse: ((e) =>
    e.let(e.lower(e.trim(e.text)), (text) =>
      e.if(
        e.endsWith(text, 'khz'),
        e.map(e.parseFloat32(e.removeSuffix(text, 'khz')), (v) => e.mul(v, 1000)),
        e.if(
          e.endsWith(text, 'k'),
          e.map(e.parseFloat32(e.removeSuffix(text, 'k')), (v) => e.mul(v, 1000)),
          e.parseFloat32(e.removeSuffix(text, 'hz')),
        ),
      ),
    )) satisfies Parser<'float32'>,
} as const;

const q = {
  type: 'float32',
  min: Q_MIN,
  max: Q_MAX,
  default: defaultBand.q,
  mapping: 'log',
  // Three significant figures: 0.707, 1.40, 12.0
  format: ((e) =>
    e.if(
      e.gte(e.value, 10),
      e.fixed(e.value, 1),
      e.if(e.gte(e.value, 1), e.fixed(e.value, 2), e.fixed(e.value, 3)),
    )) satisfies Formatter<'float32'>,
  parse: 'default',
} as const;

const threshold = {
  type: 'float32',
  min: THRESHOLD_MIN,
  max: THRESHOLD_MAX,
  default: defaultBand.threshold,
  unit: 'dBFS',
  format: ((e) => e.concat(e.fixed(e.value, 1), ' dBFS')) satisfies Formatter<'float32'>,
  // "-20 dBFS", "-20 dB", "-20"
  parse: ((e) =>
    e.parseFloat32(
      e.removeSuffix(e.removeSuffix(e.lower(e.trim(e.text)), 'fs'), 'db'),
    )) satisfies Parser<'float32'>,
} as const;

const ratio = {
  type: 'float32',
  min: RATIO_MIN,
  max: RATIO_MAX,
  default: defaultBand.ratio,
  mapping: 'log',
  // "3.0:1", read back with or without the ":1"
  format: ((e) => e.concat(e.fixed(e.value, 1), ':1')) satisfies Formatter<'float32'>,
  parse: ((e) => e.parseFloat32(e.removeSuffix(e.trim(e.text), ':1'))) satisfies Parser<'float32'>,
} as const;

const milliseconds = {
  type: 'float32',
  mapping: 'log',
  unit: 'ms',
  // 0.5 ms, 10.0 ms, 120 ms
  format: ((e) =>
    e.concat(
      e.if(e.gte(e.value, 100), e.fixed(e.value, 0), e.fixed(e.value, 1)),
      ' ms',
    )) satisfies Formatter<'float32'>,
  parse: ((e) =>
    e.parseFloat32(e.removeSuffix(e.lower(e.trim(e.text)), 'ms'))) satisfies Parser<'float32'>,
} as const;

function bandParameters(slot: number) {
  const group = `band${slot}`;
  const label = (name: string) => `Band ${slot} ${name}`;
  return {
    [bandParameterId(slot, 'active')]: {
      type: 'boolean',
      label: label('active'),
      default: defaultBand.active,
      access: 'manual',
      group,
    },
    [bandParameterId(slot, 'enabled')]: {
      type: 'boolean',
      label: label('on'),
      default: defaultBand.enabled,
      group,
    },
    [bandParameterId(slot, 'type')]: {
      type: 'choice',
      label: label('type'),
      options: filterTypes,
      default: defaultBand.type,
      group,
    },
    [bandParameterId(slot, 'frequency')]: { ...frequency, label: label('frequency'), group },
    [bandParameterId(slot, 'gain')]: {
      type: 'float32',
      label: label('gain'),
      min: -GAIN_LIMIT,
      max: GAIN_LIMIT,
      default: defaultBand.gain,
      ...decibels,
      group,
    },
    [bandParameterId(slot, 'q')]: { ...q, label: label('Q'), group },
    [bandParameterId(slot, 'slope')]: {
      type: 'choice',
      label: label('slope'),
      options: slopes,
      default: defaultBand.slope,
      group,
    },
    [bandParameterId(slot, 'channel')]: {
      type: 'choice',
      label: label('channel'),
      options: channels,
      default: defaultBand.channel,
      group,
    },
    [bandParameterId(slot, 'dynamic')]: {
      type: 'boolean',
      label: label('dynamics'),
      default: defaultBand.dynamic,
      group,
    },
    [bandParameterId(slot, 'range')]: {
      type: 'float32',
      label: label('range'),
      min: -GAIN_LIMIT,
      max: GAIN_LIMIT,
      default: defaultBand.range,
      ...decibels,
      group,
    },
    [bandParameterId(slot, 'threshold')]: { ...threshold, label: label('threshold'), group },
    [bandParameterId(slot, 'ratio')]: { ...ratio, label: label('ratio'), group },
    [bandParameterId(slot, 'attack')]: {
      ...milliseconds,
      min: ATTACK_MIN,
      max: ATTACK_MAX,
      default: defaultBand.attack,
      label: label('attack'),
      group,
    },
    [bandParameterId(slot, 'release')]: {
      ...milliseconds,
      min: RELEASE_MIN,
      max: RELEASE_MAX,
      default: defaultBand.release,
      label: label('release'),
      group,
    },
  } as const;
}

function presetParameters(bands: readonly Partial<BandSettings>[]) {
  return Object.fromEntries(
    bands.flatMap((band, i) =>
      Object.entries({ ...defaultBand, ...band, active: true }).map(([field, value]) => [
        bandParameterId(i + 1, field as keyof BandSettings),
        value,
      ]),
    ),
  );
}

export default defineSoundorConfig({
  plugin: {
    // Do not change: VST3 class IDs and saved sessions depend on this ID.
    id: 'dev.soundor.prism',
    name: 'Soundor Prism',
    version: manifest.version,
    vendor: { name: 'Soundor', website: 'https://soundor.dev' },
    categories: ['eq'],
  },
  // One reference layout, zoomed as a whole from 75 % to 200 %.
  editor: {
    width: 1200,
    height: 720,
    resizable: true,
    resize: 'scale',
    minWidth: 900,
    minHeight: 540,
    maxWidth: 2400,
    maxHeight: 1440,
  },
  runtimes: [
    vst3Runtime(),
    webRuntime({ inputs: './web/inputs.ts', defaultAudioInput: 'piano' }),
  ],
  schema: {
    version: 2,
    parameterGroups: {
      global: { label: 'Global' },
      ...Object.fromEntries(bandSlots.map((slot) => [`band${slot}`, { label: `Band ${slot}` }])),
    },
    parameters: {
      bypass: { type: 'boolean', label: 'Bypass', default: false, role: 'bypass', group: 'global' },
      inputGain: {
        type: 'float32',
        label: 'Input gain',
        min: -IO_GAIN_LIMIT,
        max: IO_GAIN_LIMIT,
        default: 0,
        ...decibels,
        group: 'global',
      },
      // Takes back what the bands do to the level. The gain it applies is
      // worked out by the processor, and is neither a parameter nor saved.
      autoGain: { type: 'boolean', label: 'Auto Gain', default: false, group: 'global' },
      outputGain: {
        type: 'float32',
        label: 'Output gain',
        min: -IO_GAIN_LIMIT,
        max: IO_GAIN_LIMIT,
        default: 0,
        ...decibels,
        group: 'global',
      },
      ...Object.assign({}, ...bandSlots.map(bandParameters)),
    },
    types: {
      CompareSide: { enum: ['a', 'b'] },
      AnalyzerMode: { enum: ['off', 'pre', 'post', 'prePost'] },
      AnalyzerFftSize: { enum: ['fft2048', 'fft4096', 'fft8192', 'fft16384'] },
      AnalyzerWindow: { enum: ['hann', 'blackmanHarris', 'hamming', 'flatTop'] },
      AnalyzerSmoothing: { enum: ['off', 'oct12', 'oct6', 'oct3'] },
      AnalyzerSpeed: { enum: ['slow', 'medium', 'fast'] },
      AnalyzerFloor: { enum: ['db60', 'db90', 'db120'] },
      DisplayMode: { enum: ['magnitude', 'phase'] },
      DisplayRange: { enum: ['db3', 'db6', 'db12', 'db24', 'db30'] },
    },
    // Saved with the DAW project. Field names are persistent identities.
    state: {
      // Not in presets: the editor resets A/B as it loads one. View settings
      // stay per track.
      compareSide: { type: 'CompareSide', default: 'a' },
      compareOther: { type: 'preset?', default: null },
      // One-based band slot; zero means no solo. For listening while the editor
      // is open: never saved or undone, and not part of presets or A/B.
      soloBand: { type: 'uint8', default: 0, audio: true, lifetime: 'editor', preset: 'reset' },
      // Plays what the bands change instead of their output, or what the soloed
      // band changes; it lives as solo does.
      deltaListening: {
        type: 'boolean',
        default: false,
        audio: true,
        lifetime: 'editor',
        preset: 'reset',
      },
      analyzerMode: { type: 'AnalyzerMode', default: 'prePost', audio: true },
      analyzerFftSize: { type: 'AnalyzerFftSize', default: 'fft8192', audio: true },
      analyzerWindow: { type: 'AnalyzerWindow', default: 'hann', audio: true },
      analyzerSmoothing: { type: 'AnalyzerSmoothing', default: 'oct6', audio: true },
      analyzerSpeed: { type: 'AnalyzerSpeed', default: 'medium', audio: true },
      analyzerTilt: { type: 'float32', default: 4.5, audio: true },
      analyzerFloor: { type: 'AnalyzerFloor', default: 'db90' },
      analyzerPeakHold: { type: 'boolean', default: false, audio: true },
      displayMode: { type: 'DisplayMode', default: 'magnitude' },
      displayRange: { type: 'DisplayRange', default: 'db12' },
      showSpectrogram: { type: 'boolean', default: false, audio: true },
      showKeyboard: { type: 'boolean', default: false },
    },
  },
  native: {
    // What the processor measures, sent to the editor.
    streams: {
      // The output's peak level per channel (left, right), in dBFS, held
      // over the last 50 ms so that a frame of the editor misses none.
      outputLevels: { type: 'buffer<float32>', maxLength: 2 },
      // The gain Auto Gain applies now, in dB: 0 while it is off, paused by a
      // solo or delta listening, or bypassed.
      compensation: { type: 'float32' },
      // What the dynamic bands do now, for each of the 24 slots: how loud the
      // part of the input it listens to is, in dBFS, from -60 up; then how far
      // that moves its gain, in dB.
      dynamics: { type: 'buffer<float32>', maxLength: 48 },
      // The spectrum as it is drawn, in dBFS at each of the graph's 320 grid
      // frequencies: before the EQ, after it, then the latter's held peaks.
      spectrum: { type: 'buffer<float32>', maxLength: 960 },
      // The latest spectrum after the EQ at the spectrogram's 192 columns,
      // log-spaced across the graph's range, tilted, in dBFS.
      spectrogram: { type: 'buffer<float32>', maxLength: 192 },
    },
  },
  userPresets: { extension: PRESET_EXTENSION },
  presets: factoryPresets.map(({ id, name, bands, autoGain = false }) => ({
    id,
    name,
    parameters: { ...presetParameters(bands), autoGain },
  })),
});
