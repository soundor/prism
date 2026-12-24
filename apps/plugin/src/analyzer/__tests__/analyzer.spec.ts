import type { PlotSamples, PlotSource } from '@soundor/components';
import { mockNative, publishStream } from '@soundor/testing-library/react';
import { state } from 'soundor:state';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { GRID_POINTS } from '../../graph/response';
import { createAnalyzer, SPECTROGRAM_COLUMNS } from '../analyzer';

const analyze = vi.fn();
beforeEach(() => {
  analyze.mockClear();
  mockNative('analyze', analyze);
});

/** A published spectrum: `pre` dBFS everywhere before the EQ, `post` after, held at `peak`. */
const spectrum = (pre: number, post: number, peak = post) =>
  new Float32Array(3 * GRID_POINTS)
    .fill(pre, 0, GRID_POINTS)
    .fill(post, GRID_POINTS, 2 * GRID_POINTS)
    .fill(peak, 2 * GRID_POINTS);
// The analyzer publishes [Hz, dB] pairs.
const levels = (source: PlotSource<PlotSamples>) =>
  (source.get()!.points as readonly (readonly [number, number])[]).map(([, db]) => db);

let stop: (() => void) | undefined;
afterEach(() => stop?.());

test('asks the processor to analyze while it runs, and again when a setting changes', () => {
  const analyzer = createAnalyzer();
  stop = analyzer.start();
  expect(analyze).toHaveBeenCalledOnce();
  for (const change of [
    () => state.analyzerFftSize.set('fft16384'),
    () => state.analyzerSmoothing.set('oct3'),
    () => state.analyzerTilt.set(3),
    () => state.analyzerPeakHold.set(true),
  ]) {
    analyze.mockClear();
    change();
    expect(analyze).toHaveBeenCalledOnce();
  }
  stop();
  stop = undefined;
  analyze.mockClear();
  state.analyzerTilt.set(6);
  expect(analyze).not.toHaveBeenCalled();
});

test('draws the spectra and peaks as the processor publishes them', () => {
  const analyzer = createAnalyzer();
  stop = analyzer.start();
  publishStream('spectrum', spectrum(-40, -30, -20));
  expect(levels(analyzer.pre).every((db) => db === -40)).toBe(true);
  expect(levels(analyzer.post).every((db) => db === -30)).toBe(true);
  expect(levels(analyzer.peak).every((db) => db === -20)).toBe(true);
});

test('freezing holds the spectrum, and nothing is drawn with the analyzer off', () => {
  const analyzer = createAnalyzer();
  stop = analyzer.start();
  publishStream('spectrum', spectrum(-40, -30));
  analyzer.setFrozen(true);
  publishStream('spectrum', spectrum(-20, -10));
  expect(levels(analyzer.pre)[0]).toBe(-40);
  analyzer.setFrozen(false);
  publishStream('spectrum', spectrum(-20, -10));
  expect(levels(analyzer.pre)[0]).toBe(-20);

  state.analyzerMode.set('off');
  publishStream('spectrum', spectrum(-50, -50));
  expect(levels(analyzer.pre)[0]).toBe(-20);
});

test('draws the spectrogram rows the processor publishes, while it is shown and not frozen', () => {
  const analyzer = createAnalyzer();
  stop = analyzer.start();
  const values = () => Array.from(analyzer.spectrogram.get()!.values);
  const row = (level: number) => new Float32Array(SPECTROGRAM_COLUMNS).fill(level);
  publishStream('spectrogram', row(-30));
  expect(values()).toEqual(Array(SPECTROGRAM_COLUMNS).fill(-120));

  state.showSpectrogram.set(true);
  publishStream('spectrogram', row(-30));
  expect(values()).toEqual(Array(SPECTROGRAM_COLUMNS).fill(-30));

  analyzer.setFrozen(true);
  publishStream('spectrogram', row(-60));
  expect(values()[0]).toBe(-30);
});

test('asks the processor again when the spectrogram is shown or hidden', () => {
  const analyzer = createAnalyzer();
  stop = analyzer.start();
  analyze.mockClear();
  state.showSpectrogram.set(true);
  expect(analyze).toHaveBeenCalledOnce();
});
