import {
  LevelMeter,
  Toggle,
  Tooltip,
  ValueField,
  type LevelMeterSourceLevels,
  type PlotSource,
  type ToggleProps,
} from '@soundor/components';
import { darkTheme, textStyle, ThemeProvider, useTheme } from '@soundor/components/theme';
import { Text, View, useNativeStream, useParameter, useStateValue } from '@soundor/react';
import { streams } from 'soundor:native';
import { parameters } from 'soundor:parameters';
import { state } from 'soundor:state';

import { GRAPH_HEIGHT, METER_WIDTH } from '../app/layout';
import { useThemeName } from '../app/theme';
import { useBandShapes } from '../bands/use-bands';
import { useSelector, type Source } from '../utils/store';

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
      <View style={{ alignItems: 'center', gap: 6 }}>
        <Gain input={false} />
        <AutoGain />
      </View>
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

const compensation: Source<number | undefined> = {
  get: streams.compensation.get,
  subscribe: (listener) => streams.compensation.subscribe(() => listener()),
};
/** −2.4 dB, as the processor applies it; no sign on what rounds to nothing. */
function formatCompensation(decibels: number | undefined): string {
  const size = Math.abs(decibels ?? 0).toFixed(1);
  return `${size === '0.0' ? '' : decibels! > 0 ? '+' : '−'}${size} dB`;
}

/** As wide as the gain field above it. */
const AUTO_GAIN_STYLES: ToggleProps['styles'] = {
  root: { width: METER_WIDTH - 2, paddingHorizontal: 0 },
};

/** Why the processor leaves Auto Gain out of what is heard, or null while it applies. */
function useAutoGainPause(): string | null {
  const bypassed = useParameter(parameters.bypass);
  const delta = useStateValue(state.deltaListening);
  const solo = useStateValue(state.soloBand);
  const soloed = useBandShapes().some((band) => band.slot === solo && band.enabled);
  if (bypassed) return 'while Prism is bypassed';
  if (delta) return 'while Delta is on';
  return soloed ? 'while a band is soloed' : null;
}

/** Auto Gain's switch, and the gain it applies: a reading, not a setting. */
function AutoGain() {
  const theme = useTheme();
  const on = useParameter(parameters.autoGain);
  // Renders when the text changes, not with every block.
  const applied = useSelector(compensation, formatCompensation);
  const pause = useAutoGainPause();
  const paused = on && pause !== null;
  const tip = paused
    ? `Auto Gain is paused ${pause}.`
    : 'Compensates for overall gain changes caused by EQ.';
  return (
    <View style={{ alignItems: 'center', gap: 3 }}>
      <Tooltip content={tip}>
        <Toggle
          parameter={parameters.autoGain}
          label="Auto"
          accessibilityLabel="Auto Gain"
          size="sm"
          styles={AUTO_GAIN_STYLES}
        />
      </Tooltip>
      <Tooltip content={tip} side="left">
        <Text
          accessibilityLabel={`Auto Gain compensation: ${paused ? `paused ${pause}` : on ? applied : 'off'}`}
          style={textStyle(
            theme,
            'technical',
            on && !paused ? theme.color.text : theme.color.textMuted,
          )}
        >
          {paused ? 'Paused' : on ? applied : '— dB'}
        </Text>
      </Tooltip>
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
          length={330}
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
