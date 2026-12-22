import { useTheme } from '@soundor/components/theme';
import { Text, View } from '@soundor/react';
import { Circle, Path, Svg } from '@soundor/react/svg';
import { useMemo } from 'react';

import { FREQUENCY_MAX, FREQUENCY_MIN, hasGain, type Band } from '../../bands/catalog';
import { formatFrequencyTick } from '../../graph/axes';
import { bandColor } from '../../graph/band-colors';
import { bandResponse, combine, gridFrequencies } from '../../graph/response';

const WIDTH = 270;
const HEIGHT = 150;
const FRAME = { left: 6, right: WIDTH - 6, top: 16, bottom: 132 };
const TICKS = [100, 1000, 10_000];

const x = (hz: number) =>
  FRAME.left +
  (Math.log(hz / FREQUENCY_MIN) / Math.log(FREQUENCY_MAX / FREQUENCY_MIN)) *
    (FRAME.right - FRAME.left);
const gridX = Array.from(gridFrequencies, x);

/** Half the gain axis: 12 dB, or what holds the largest boost or cut. */
export function previewRange(bands: readonly Band[]): number {
  const largest = Math.max(
    0,
    ...bands.filter((band) => band.enabled && hasGain(band.type)).map((b) => Math.abs(b.gain)),
  );
  return largest <= 10 ? 12 : largest <= 22 ? 24 : 36;
}

/** The preset's EQ curve, small: each band's own, and all of them together. */
export function CurvePreview({ name, bands }: { name: string; bands: readonly Band[] }) {
  const theme = useTheme();
  const c = theme.color;
  const range = previewRange(bands);
  const y = (decibels: number) => {
    // Far enough out to leave the picture, near enough to draw.
    const shown = Math.max(-1.5 * range, Math.min(1.5 * range, decibels));
    return FRAME.top + ((range - shown) / (2 * range)) * (FRAME.bottom - FRAME.top);
  };
  const curves = useMemo(() => {
    const line = (values: Float64Array) =>
      gridX.map((at, i) => `${i ? 'L' : 'M'}${at.toFixed(1)} ${y(values[i]!).toFixed(1)}`).join('');
    const responses = bands.map((band) => bandResponse(band, { phase: false }));
    return {
      bands: responses.map((response) => line(response.decibels)),
      combined: line(combine(responses.filter((_, i) => bands[i]!.enabled)).decibels),
    };
    // `y` depends on the bands alone.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bands]);
  const zero = y(0);
  const across = (at: number) => `M${FRAME.left} ${at}H${FRAME.right}`;
  const grid =
    TICKS.map((hz) => `M${x(hz).toFixed(1)} ${FRAME.top}V${FRAME.bottom}`).join('') +
    across(y(range / 2)) +
    across(y(-range / 2));
  const label = { fontFamily: theme.font.mono, fontSize: 8, color: c.displayMuted } as const;

  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={`EQ curve of ${name}`}
      style={{
        width: WIDTH,
        height: HEIGHT,
        flexShrink: 0,
        borderRadius: theme.radius.radiusLg,
        backgroundColor: c.display,
        overflow: 'hidden',
      }}
    >
      <Svg width={WIDTH} height={HEIGHT} viewBox={[0, 0, WIDTH, HEIGHT]}>
        <Path d={grid} stroke={c.displayGrid} strokeWidth={1} fill="none" />
        <Path d={across(zero)} stroke={c.displayAxis} strokeWidth={1} fill="none" />
        {bands.map((band, i) => (
          <Path
            key={band.slot}
            d={curves.bands[i]!}
            stroke={bandColor(theme, band.slot)}
            strokeWidth={1}
            fill="none"
            opacity={band.enabled ? 0.45 : 0.2}
          />
        ))}
        <Path
          d={`${curves.combined}L${FRAME.right} ${zero}L${FRAME.left} ${zero}Z`}
          fill={c.textInverse}
          opacity={0.08}
        />
        <Path d={curves.combined} stroke={c.textInverse} strokeWidth={1.75} fill="none" />
        {bands.map((band) => (
          <Circle
            key={band.slot}
            cx={x(band.frequency)}
            cy={y(hasGain(band.type) ? band.gain : 0)}
            r={3.2}
            fill={bandColor(theme, band.slot)}
            stroke={c.display}
            strokeWidth={1}
            opacity={band.enabled ? 1 : 0.5}
          />
        ))}
      </Svg>
      <Text accessible={false} style={[label, { position: 'absolute', left: 7, top: 4 }]}>
        {`±${range} dB`}
      </Text>
      {TICKS.map((hz) => (
        <Text
          key={hz}
          accessible={false}
          style={[
            label,
            { position: 'absolute', left: x(hz) - 15, bottom: 3, width: 30, textAlign: 'center' },
          ]}
        >
          {formatFrequencyTick(hz)}
        </Text>
      ))}
    </View>
  );
}
