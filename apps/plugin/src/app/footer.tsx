import { Divider, SegmentedControl } from '@soundor/components';
import { textStyle, useTheme } from '@soundor/components/theme';
import { ChartColumnBig, Pause, Piano, Play } from '@soundor/icons/lucide';
import { Text, useStateValue, View } from '@soundor/react';
import { useState } from 'react';
import { state, type AnalyzerMode, type DisplayMode, type DisplayRange } from 'soundor:state';

import { AnalyzerSettings, compactSegments } from '../analyzer/settings';
import { rangeDecibels } from '../graph/axes';
import { IconToggle } from './icon-toggle';
import { FOOTER_HEIGHT, GAP } from './layout';
import { TrackInfo } from './track-info';

/** The resize grip's side, as ResizeGrip draws it by default. */
const GRIP_SIZE = 18;

const ANALYZER_MODES: { value: AnalyzerMode; label: string }[] = [
  { value: 'off', label: 'Off' },
  { value: 'pre', label: 'Pre' },
  { value: 'post', label: 'Post' },
  { value: 'prePost', label: 'Pre + Post' },
];
const DISPLAY_MODES: { value: DisplayMode; label: string }[] = [
  { value: 'magnitude', label: 'Magnitude' },
  { value: 'phase', label: 'Phase' },
];
const RANGES = (Object.keys(rangeDecibels) as DisplayRange[]).map((value) => ({
  value,
  label: `±${rangeDecibels[value]}`,
}));

export function Footer({ onFreeze }: { onFreeze: (value: boolean) => void }) {
  const theme = useTheme();
  const analyzer = useStateValue(state.analyzerMode);
  const range = useStateValue(state.displayRange);
  const display = useStateValue(state.displayMode);
  const spectrogram = useStateValue(state.showSpectrogram);
  const keyboard = useStateValue(state.showKeyboard);
  const [frozen, setFrozen] = useState(false);
  const caption = textStyle(theme, 'technical', theme.color.textMuted);
  return (
    <View
      accessibilityRole="toolbar"
      accessibilityLabel="View"
      style={{
        height: FOOTER_HEIGHT,
        flexShrink: 0,
        marginTop: GAP,
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.spaceMd,
        paddingLeft: 14,
        // Clear of the resize grip in the corner.
        paddingRight: 14 + GRIP_SIZE,
        borderTopWidth: theme.size.borderHairline,
        borderColor: theme.color.divider,
      }}
    >
      <Text style={caption}>Analyzer</Text>
      <SegmentedControl<AnalyzerMode>
        label="Analyzer mode"
        size="sm"
        styles={compactSegments}
        value={analyzer}
        options={ANALYZER_MODES}
        onChange={(value) => state.analyzerMode.set(value)}
      />
      <IconToggle
        quiet
        color={theme.color.selectedForeground}
        icon={frozen ? Play : Pause}
        label="Freeze spectrum"
        tip={frozen ? 'Resume the spectrum' : 'Freeze the spectrum'}
        checked={frozen}
        disabled={analyzer === 'off' && !spectrogram}
        onPress={() => {
          setFrozen(!frozen);
          onFreeze(!frozen);
        }}
      />
      <AnalyzerSettings />
      <Divider length={18} />
      <Text style={caption}>Display</Text>
      <SegmentedControl<DisplayMode>
        label="Display"
        size="sm"
        styles={compactSegments}
        value={display}
        options={DISPLAY_MODES}
        onChange={(value) => state.displayMode.set(value)}
      />
      <IconToggle
        quiet
        color={theme.color.selectedForeground}
        icon={ChartColumnBig}
        label="Spectrogram"
        tip={spectrogram ? 'Hide the spectrogram' : 'Show the spectrogram'}
        checked={spectrogram}
        onPress={() => state.showSpectrogram.set(!spectrogram)}
      />
      <IconToggle
        quiet
        color={theme.color.selectedForeground}
        icon={Piano}
        label="Pitch keyboard"
        tip={keyboard ? 'Hide the pitch keyboard' : 'Show the pitch keyboard'}
        checked={keyboard}
        onPress={() => state.showKeyboard.set(!keyboard)}
      />
      <Divider length={18} />
      <Text style={caption}>Range</Text>
      <SegmentedControl<DisplayRange>
        label="Response display range"
        size="sm"
        styles={compactSegments}
        value={range}
        options={RANGES}
        onChange={(value) => state.displayRange.set(value)}
      />
      <TrackInfo />
    </View>
  );
}
