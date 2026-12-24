import type { PlotSamples, PlotSource, SpectrumFrame } from '@soundor/components';
import { analyze, streams } from 'soundor:native';
import { state } from 'soundor:state';

import { FREQUENCY_MAX, FREQUENCY_MIN } from '../bands/catalog';
import { GRID_POINTS, toPoints } from '../graph/response';
import { createStore } from '../utils/store';

// The analyzer's traces and the spectrogram, as the processor measures and
// shapes them (see lib/src/analyzer) about 60 times a second: the pre and
// post spectrum and the latter's held peaks at the graph's grid frequencies,
// and the spectrogram's latest row. Here they are only frozen, and handed to
// the plot.

const SILENCE = -120;
/** Frequency columns drawn across the plot, log-spaced, as the processor sends them. */
export const SPECTROGRAM_COLUMNS = 192;
/** The settings the processor measures with: a change is passed on to it. */
const processorSettings = [
  state.analyzerMode,
  state.analyzerFftSize,
  state.analyzerWindow,
  state.analyzerSpeed,
  state.analyzerSmoothing,
  state.analyzerTilt,
  state.analyzerPeakHold,
  state.showSpectrogram,
] as const;

/** A source the plot reads, published as each frame comes: always new, if often the same object. */
function channel<T>(initial: T) {
  const store = createStore(initial, () => false);
  const source: PlotSource<T> = store;
  return { source, publish: store.set };
}

/** One trace, whose points are written in place. */
function trace() {
  const points = toPoints(new Float64Array(GRID_POINTS).fill(SILENCE));
  const samples: PlotSamples = { points };
  const { source, publish } = channel(samples);
  return {
    source,
    /** Shows the grid's levels found in `values` from `offset`. */
    show(values: Float32Array, offset: number) {
      for (let i = 0; i < GRID_POINTS; i++) points[i]![1] = values[offset + i]!;
      publish({ points });
    },
  };
}

export function createAnalyzer() {
  /** In the order the processor sends them. */
  const traces = [trace(), trace(), trace()] as const;
  const spectrogram = channel<SpectrumFrame>(
    row(new Float32Array(SPECTROGRAM_COLUMNS).fill(SILENCE)),
  );
  let frozen = false;

  function show(spectrum: Float32Array) {
    if (frozen || spectrum.length < traces.length * GRID_POINTS) return;
    if (state.analyzerMode.get() === 'off') return;
    traces.forEach((trace, i) => trace.show(spectrum, i * GRID_POINTS));
  }

  function showFrame(values: Float32Array) {
    if (frozen || !state.showSpectrogram.get()) return;
    spectrogram.publish(row(values));
  }

  return {
    pre: traces[0].source,
    post: traces[1].source,
    peak: traces[2].source,
    spectrogram: spectrogram.source,
    setFrozen(value: boolean) {
      frozen = value;
    },
    /**
     * Asks the processor to analyze, and follows its spectra until the returned
     * function is called. The controller ends the analysis as the editor closes.
     */
    start() {
      analyze();
      const stops = processorSettings.map((field) => field.subscribe(() => analyze()));
      const latest = streams.spectrum.get();
      if (latest) show(latest);
      stops.push(streams.spectrum.subscribe((spectrum) => show(spectrum)));
      stops.push(streams.spectrogram.subscribe(showFrame));
      return () => {
        for (const stop of stops) stop();
      };
    },
  };
}

/** The spectrogram copies a row as it is, having the display's own range, scale and columns. */
const row = (values: Float32Array): SpectrumFrame => ({
  values,
  frequencyRange: [FREQUENCY_MIN, FREQUENCY_MAX],
  scale: 'log',
});

export type Analyzer = ReturnType<typeof createAnalyzer>;
