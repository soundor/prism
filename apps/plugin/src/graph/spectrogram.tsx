import { Plot, type PlotSource, type SpectrumFrame } from '@soundor/components';
import { useTheme, type Theme } from '@soundor/components/theme';
import { memo, useMemo } from 'react';

import { SPECTROGRAM_COLUMNS } from '../analyzer/analyzer';
import { hexToOklab, mixOklab } from './oklab';

// The spectrogram view: the spectrum's history under the curves, in place of
// the spectrum. Frequency runs across, as on the graph, and time down.

/** Rows of history: about four seconds at the 60 spectra a second the processor measures. */
const HISTORY = 240;

/** Its colours span the analyzer's range, from `floor` to 0 dBFS, as the dBFS axis does. */
export const SpectrogramLayer = memo(function SpectrogramLayer({
  source,
  floor,
}: {
  source: PlotSource<SpectrumFrame>;
  floor: number;
}) {
  const theme = useTheme();
  const colorMap = useMemo(() => heatMap(theme), [theme]);
  return (
    <Plot.Spectrogram
      source={source}
      amplitudeRange={[floor, 0]}
      historyLength={HISTORY}
      bins={SPECTROGRAM_COLUMNS}
      colorMap={colorMap}
    />
  );
});

/**
 * A sequential ramp in Prism's purple: from the graph's ground, so that
 * silence disappears into it, through dark violets that keep quiet material
 * unobtrusive, to a near-white lilac for the loudest. Lightness rises at
 * every stop, so louder always reads as brighter; blended in OKLab, so that
 * it rises evenly between the stops too.
 */
export function heatMap(theme: Theme): (fraction: number) => string {
  const stops = (
    [
      [0, theme.color.display],
      [1 / 7, '#20192f'],
      [2 / 7, '#35234f'],
      [3 / 7, '#56367c'],
      [4 / 7, '#8654b5'],
      [5 / 7, '#b78adf'],
      [6 / 7, '#dfc1f1'],
      [1, '#fff1fa'],
    ] as const
  ).map(([at, hex]) => [at, hexToOklab(hex)] as const);
  return (fraction) => {
    const n = Math.min(1, Math.max(0, fraction));
    let i = 1;
    while (i < stops.length - 1 && stops[i]![0] < n) i++;
    const [p0, c0] = stops[i - 1]!;
    const [p1, c1] = stops[i]!;
    return mixOklab(c0, c1, (n - p0) / (p1 - p0));
  };
}
