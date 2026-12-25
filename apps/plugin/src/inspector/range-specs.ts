import {
  ATTACK_MAX,
  ATTACK_MIN,
  FREQUENCY_MAX,
  FREQUENCY_MIN,
  GAIN_LIMIT,
  Q_MAX,
  Q_MIN,
  RATIO_MAX,
  RATIO_MIN,
  RELEASE_MAX,
  RELEASE_MIN,
  THRESHOLD_MAX,
  THRESHOLD_MIN,
} from '../bands/catalog';
import {
  formatFrequency,
  formatGain,
  formatMilliseconds,
  formatQ,
  formatRatio,
  formatThreshold,
} from '../bands/format';
import type { RangeSpec } from './range-cell';

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** The first number in the text, with a true minus or a comma decimal allowed. */
export function parseNumber(text: string): number | null {
  const match = /[+\-−]?\s*(?:\d+(?:[.,]\d*)?|[.,]\d+)/.exec(text);
  if (!match) return null;
  const value = Number(match[0].replace('−', '-').replace(',', '.').replace(/\s/g, ''));
  return Number.isFinite(value) ? value : null;
}

/** "3.1k", "3.1 kHz", "440", "440 Hz". */
export function parseFrequency(text: string): number | null {
  const value = parseNumber(text);
  if (value === null) return null;
  return /\d\s*k/i.test(text) ? value * 1000 : value;
}

/** "10", "10 ms", "1.5 s". */
export function parseMilliseconds(text: string): number | null {
  const value = parseNumber(text);
  if (value === null) return null;
  return /\d\s*s/i.test(text) ? value * 1000 : value;
}

/** Offsets in dB, for a value from `min` to `max`. */
const decibelOffset = (min: number, max: number): RangeSpec['offset'] => ({
  min: min - max,
  max: max - min,
  step: 0.1,
  format: formatGain,
  parse: parseNumber,
  apply: (start, decibels) => clamp(start + decibels, min, max),
});

/** Offsets by a ratio, held as its log2 (×0.125 to ×8), for a value from `min` to `max`. */
const ratioOffset = (min: number, max: number): RangeSpec['offset'] => ({
  min: -3,
  max: 3,
  step: 0.01,
  format: (octaves) => `×${(2 ** octaves).toFixed(2)}`,
  parse: (text) => {
    const ratio = parseNumber(text);
    return ratio !== null && ratio > 0 ? Math.log2(ratio) : null;
  },
  apply: (start, octaves) => clamp(start * 2 ** octaves, min, max),
});

const signed = (value: number, digits: number) => {
  const shown = Math.abs(value) < 0.5 * 10 ** -digits ? 0 : value;
  return `${shown < 0 ? '−' : '+'}${Math.abs(shown).toFixed(digits)}`;
};

export const frequencySpec: RangeSpec = {
  field: 'frequency',
  label: 'Frequency',
  fieldWidth: 94,
  min: FREQUENCY_MIN,
  max: FREQUENCY_MAX,
  scale: 'log',
  format: formatFrequency,
  parse: parseFrequency,
  offset: {
    min: -4,
    max: 4,
    step: 0.01,
    format: (octaves) => `${signed(octaves, 2)} oct`,
    parse: parseNumber,
    apply: (start, octaves) => clamp(start * 2 ** octaves, FREQUENCY_MIN, FREQUENCY_MAX),
  },
};

export const gainSpec: RangeSpec = {
  field: 'gain',
  label: 'Gain',
  fieldWidth: 74,
  min: -GAIN_LIMIT,
  max: GAIN_LIMIT,
  scale: 'linear',
  format: formatGain,
  parse: parseNumber,
  offset: decibelOffset(-GAIN_LIMIT, GAIN_LIMIT),
};

export const qSpec: RangeSpec = {
  field: 'q',
  label: 'Q',
  fieldWidth: 64,
  min: Q_MIN,
  max: Q_MAX,
  scale: 'log',
  format: formatQ,
  parse: parseNumber,
  offset: ratioOffset(Q_MIN, Q_MAX),
};

export const dynamicRangeSpec: RangeSpec = {
  field: 'range',
  label: 'Range',
  fieldWidth: 74,
  min: -GAIN_LIMIT,
  max: GAIN_LIMIT,
  scale: 'linear',
  format: formatGain,
  parse: parseNumber,
  offset: decibelOffset(-GAIN_LIMIT, GAIN_LIMIT),
};

export const thresholdSpec: RangeSpec = {
  field: 'threshold',
  label: 'Threshold',
  fieldWidth: 88,
  min: THRESHOLD_MIN,
  max: THRESHOLD_MAX,
  scale: 'linear',
  format: formatThreshold,
  parse: parseNumber,
  offset: decibelOffset(THRESHOLD_MIN, THRESHOLD_MAX),
};

export const ratioSpec: RangeSpec = {
  field: 'ratio',
  label: 'Ratio',
  fieldWidth: 58,
  min: RATIO_MIN,
  max: RATIO_MAX,
  scale: 'log',
  format: formatRatio,
  parse: parseNumber,
  offset: ratioOffset(RATIO_MIN, RATIO_MAX),
};

export const attackSpec: RangeSpec = {
  field: 'attack',
  label: 'Attack',
  fieldWidth: 68,
  min: ATTACK_MIN,
  max: ATTACK_MAX,
  scale: 'log',
  format: formatMilliseconds,
  parse: parseMilliseconds,
  offset: ratioOffset(ATTACK_MIN, ATTACK_MAX),
};

export const releaseSpec: RangeSpec = {
  field: 'release',
  label: 'Release',
  fieldWidth: 68,
  min: RELEASE_MIN,
  max: RELEASE_MAX,
  scale: 'log',
  format: formatMilliseconds,
  parse: parseMilliseconds,
  offset: ratioOffset(RELEASE_MIN, RELEASE_MAX),
};
