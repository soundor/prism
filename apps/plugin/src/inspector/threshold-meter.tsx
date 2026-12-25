import { useSlider } from '@soundor/components/headless';
import { ring, useTheme } from '@soundor/components/theme';
import { View } from '@soundor/react';
import { useCallback } from 'react';

import { THRESHOLD_MAX, THRESHOLD_MIN } from '../bands/catalog';
import { levelsSource } from '../bands/dynamics';
import { bandColor } from '../graph/band-colors';
import { useSelector } from '../utils/store';
import type { Range } from './range-cell';

const WIDTH = 200;
const TRACK = 10;
const THUMB = 4;
const THUMB_HEIGHT = 18;

const position = (dbfs: number) =>
  Math.min(1, Math.max(0, (dbfs - THRESHOLD_MIN) / (THRESHOLD_MAX - THRESHOLD_MIN)));

/**
 * The threshold as a slider over the level it is compared with: grey up to
 * the threshold, the band's colour past it. Several bands show no level, and
 * no thumb either when their thresholds differ.
 */
export function ThresholdMeter({
  range,
  slot,
  disabled,
}: {
  range: Range;
  /** The band whose level it shows, or null for none. */
  slot: number | null;
  disabled: boolean;
}) {
  if (range.kind === 'mixed') return <Track disabled={disabled} />;
  return <ThresholdSlider range={range} slot={slot} disabled={disabled} />;
}

function ThresholdSlider({
  range,
  slot,
  disabled,
}: {
  range: Range;
  slot: number | null;
  disabled: boolean;
}) {
  const theme = useTheme();
  const slider = useSlider(
    { ...range.props, disabled, accessibilityLabel: 'Threshold slider' },
    // The thumb goes from end to end of the track; a press near it holds it
    // where it is.
    { dragMode: 'absolute', inset: 0, grabRadius: 8 },
  );
  const at = Math.round(slider.normalized * WIDTH);
  return (
    <View
      {...slider.handlers}
      style={{
        width: WIDTH,
        height: THUMB_HEIGHT,
        justifyContent: 'center',
        borderRadius: theme.radius.radiusXs,
        cursor: disabled ? 'default' : 'pointer',
        ...ring(theme, slider.focusVisible),
      }}
    >
      <Track disabled={disabled}>{slot !== null && <Level slot={slot} threshold={at} />}</Track>
      <View
        style={{
          position: 'absolute',
          left: at - THUMB / 2,
          top: 0,
          width: THUMB,
          height: THUMB_HEIGHT,
          borderRadius: 2,
          backgroundColor: disabled ? theme.color.textMuted : theme.color.text,
          pointerEvents: 'none',
        }}
      />
    </View>
  );
}

function Track({ disabled, children }: { disabled: boolean; children?: React.ReactNode }) {
  const theme = useTheme();
  return (
    <View
      style={{
        width: WIDTH,
        height: TRACK,
        borderRadius: 3,
        overflow: 'hidden',
        pointerEvents: 'none',
        ...(disabled
          ? { borderWidth: theme.size.borderHairline, borderColor: theme.color.border }
          : { backgroundColor: theme.color.display }),
      }}
    >
      {children}
    </View>
  );
}

/** The level, in whole pixels: it renders when one more or less is lit, and this alone. */
function Level({ slot, threshold }: { slot: number; threshold: number }) {
  const theme = useTheme();
  const level = useSelector(
    levelsSource,
    useCallback(
      (levels: readonly number[]) => Math.round(position(levels[slot - 1]!) * WIDTH),
      [slot],
    ),
  );
  const bar = { position: 'absolute', top: 0, height: TRACK } as const;
  return (
    <>
      <View
        style={{
          ...bar,
          left: 0,
          width: Math.min(level, threshold),
          backgroundColor: LEVEL_BELOW,
        }}
      />
      <View
        style={{
          ...bar,
          left: threshold,
          width: Math.max(0, level - threshold),
          backgroundColor: bandColor(theme, slot),
        }}
      />
    </>
  );
}

/** On the dark track in both themes, as the graph's colours are. */
const LEVEL_BELOW = '#80828F';
