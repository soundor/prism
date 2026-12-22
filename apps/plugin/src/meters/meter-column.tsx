import {
  LevelMeter,
  ValueField,
  type LevelMeterSourceLevels,
  type PlotSource,
} from '@soundor/components';
import { darkTheme, textStyle, ThemeProvider, useTheme } from '@soundor/components/theme';
import { Text, View, useNativeStream } from '@soundor/react';
import { streams } from 'soundor:native';
import { parameters } from 'soundor:parameters';

import { GRAPH_HEIGHT, METER_WIDTH } from '../app/layout';
import { useThemeName } from '../app/theme';

export function MeterColumn() {
  return (
    <View
      style={{
        width: METER_WIDTH,
        height: GRAPH_HEIGHT,
        flexShrink: 0,
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingVertical: 6,
      }}
    >
      <Gain input />
      <StereoMeter />
      <Gain input={false} />
    </View>
  );
}

function Gain({ input }: { input: boolean }) {
  const theme = useTheme();
  return (
    <View style={{ alignItems: 'center', gap: 4 }}>
      <Text style={textStyle(theme, 'technical', theme.color.textMuted)}>
        {input ? 'IN' : 'OUT'}
      </Text>
      <ValueField
        size="sm"
        width={METER_WIDTH - 2}
        label=""
        accessibilityLabel={input ? 'Input gain' : 'Output gain'}
        parameter={input ? parameters.inputGain : parameters.outputGain}
      />
    </View>
  );
}

const NO_LEVELS = [undefined, undefined];
const CHANNEL_LABELS = ['left', 'right'];
const METER_TICKS = [0, -6, -12, -24, -48];
// An unlit clip lamp is drawn in the display's grid colour, which on the dark
// chrome cannot be seen. Its slot style is not told whether it is lit, so the
// colour changes in the theme rather than there, which would hide the lit red.
const METER_THEMES = {
  light: {},
  dark: { color: { displayGrid: darkTheme.color.track } },
};
const clipResetLabel = (channel: string | undefined) => `Output clip, ${channel}`;

/**
 * The output's level, as the processor measures it: left and right, in dBFS.
 * The meter draws it as it comes, with no render.
 */
const outputLevels: PlotSource<LevelMeterSourceLevels> = {
  get() {
    const levels = streams.outputLevels.get();
    // Two channels from the start, before anything is measured.
    return levels?.length === 2 ? [levels[0], levels[1]] : NO_LEVELS;
  },
  subscribe: (listener) => streams.outputLevels.subscribe(() => listener()),
};

function StereoMeter() {
  return (
    <View style={{ alignItems: 'center', gap: 9 }}>
      <ThemeProvider theme={METER_THEMES[useThemeName()]}>
        <LevelMeter
          source={outputLevels}
          label="Output level"
          channelLabels={CHANNEL_LABELS}
          clipResetLabel={clipResetLabel}
          min={-60}
          max={6}
          fallRate={24}
          peakHold={1.5}
          ticks={METER_TICKS}
          length={362}
          size="md"
        />
      </ThemeProvider>
      <PeakText />
    </View>
  );
}

/** The louder channel's level, in figures. */
function PeakText() {
  const theme = useTheme();
  const levels = useNativeStream(streams.outputLevels);
  const peak = levels?.length === 2 ? Math.max(-60, ...levels) : -60;
  return (
    <Text
      accessible={false}
      style={textStyle(
        theme,
        'technical',
        peak >= 0 ? theme.color.danger : theme.color.textSecondary,
      )}
    >
      {peak >= 0 ? '+' : '−'}
      {Math.abs(peak).toFixed(1)}
    </Text>
  );
}
