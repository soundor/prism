import { Toggle, Tooltip, type ToggleProps, type ValueFieldProps } from '@soundor/components';
import { textStyle, ThemeProvider, useTheme } from '@soundor/components/theme';
import { Activity, Minus } from '@soundor/icons/lucide';
import { Text, useParameter, View } from '@soundor/react';
import { useCallback } from 'react';
import { parameters } from 'soundor:parameters';

import { hasGain, rangeEnd, type Band } from '../bands/catalog';
import { changesSource } from '../bands/dynamics';
import { setBandsField } from '../bands/edit';
import { formatGain } from '../bands/format';
import { getSelection } from '../bands/selection';
import { bandsSource } from '../bands/use-bands';
import { useSelector } from '../utils/store';
import { CONTROL_HEIGHT, notUsedReason } from './cells';
import { RangeField, useRange, type RangeSpec } from './range-cell';
import { attackSpec, dynamicRangeSpec, ratioSpec, releaseSpec, thresholdSpec } from './range-specs';
import { ThresholdMeter } from './threshold-meter';

const HEIGHT = 44;

/** Off, the settings are still to be read: they are what the band would start with. */
const READABLE = { opacity: { opacityDisabled: 0.65 } };

/**
 * The dynamics of the selected bands: the switch, then range, threshold (on
 * the level it is compared with), ratio, attack and release, and at the end
 * what the dynamics do now. Always there, so nothing moves when it is
 * switched: off, the settings are dimmed. Of several bands, the settings are
 * those of the dynamic ones, and edit no other.
 */
export function DynamicsRow({ bands }: { bands: readonly Band[] }) {
  const theme = useTheme();
  const unused = notUsedReason(bands, hasGain);
  const dynamic = bands.filter((band) => band.dynamic).length;
  const on = unused === null && dynamic > 0;
  return (
    <ThemeProvider theme={READABLE}>
      <View
        style={{
          // The controls keep to the row's top (see ./cells): a row of their own
          // height, in the middle of the space.
          height: CONTROL_HEIGHT,
          marginVertical: (HEIGHT - CONTROL_HEIGHT) / 2,
          flexDirection: 'row',
          alignItems: 'center',
          paddingLeft: 10,
          paddingRight: 15,
        }}
      >
        <Switch
          state={!on ? false : dynamic === bands.length ? true : 'mixed'}
          several={bands.length > 1}
          disabled={unused !== null}
        />
        {unused !== null ? (
          <Text style={[textStyle(theme, 'caption', theme.color.textMuted), { marginLeft: 14 }]}>
            {unused}
          </Text>
        ) : (
          <>
            <Settings
              // Another band, or another set of them: other settings.
              key={bands.map((band) => band.slot).join()}
              slot={bands.length === 1 ? bands[0]!.slot : null}
              listening={bands.length === 1 && bands[0]!.enabled}
              on={on}
            />
            <View style={{ flex: 1 }} />
            {on && <Status bands={bands} dynamic={dynamic} />}
          </>
        )}
      </View>
    </ThemeProvider>
  );
}

function Switch({
  state,
  several,
  disabled,
}: {
  state: boolean | 'mixed';
  several: boolean;
  disabled: boolean;
}) {
  const theme = useTheme();
  const Icon = state === 'mixed' ? Minus : Activity;
  const ink = state === false ? theme.color.text : theme.color.textInverse;
  const styles: ToggleProps['styles'] = {
    root: ({ on, mixed, hovered }) => ({
      width: 100,
      ...(mixed && { backgroundColor: theme.color.selected }),
      ...(!on && !mixed && { backgroundColor: hovered ? theme.color.surface : 'transparent' }),
    }),
  };
  return (
    <Tooltip
      content={
        disabled
          ? 'Dynamics work on bells and shelves'
          : state === true
            ? 'The gain moves with the level: press to turn off'
            : state === 'mixed'
              ? 'Mixed: press to turn all on'
              : 'Move the gain with the level'
      }
    >
      <Toggle
        // The label is drawn with the icon, as written: a Toggle's own is in capitals.
        iconOnly
        renderIcon={(_, props) => (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
            <Icon size={14} strokeWidth={1.75} color={state === true ? props.color : ink} />
            <Text accessible={false} style={[textStyle(theme, 'button', ink), { fontSize: 11 }]}>
              Dynamics
            </Text>
          </View>
        )}
        label="Dynamics"
        color={theme.color.accent}
        value={state === true}
        mixed={state === 'mixed'}
        disabled={disabled}
        styles={styles}
        onChange={() =>
          setBandsField(
            getSelection().map((band) => band.slot),
            'dynamic',
            state !== true,
            `Turn ${several ? 'bands’ ' : ''}dynamics ${state === true ? 'off' : 'on'}`,
          )
        }
      />
    </Tooltip>
  );
}

const isOn = (band: Band) => band.dynamic;
const any = () => true;

const OFF_FIELD: ValueFieldProps['styles'] = {
  control: ({ disabled }) => disabled && { backgroundColor: 'transparent' },
};

function Settings({
  slot,
  listening,
  on,
}: {
  slot: number | null;
  /** One band that is not bypassed: its level can be shown. */
  listening: boolean;
  on: boolean;
}) {
  const bypassed = useParameter(parameters.bypass);
  const among = on ? isOn : any;
  const field = { slot, among, disabled: !on };
  const threshold = useRange(thresholdSpec, slot, among);
  return (
    <>
      <Setting spec={dynamicRangeSpec} name="Dynamic range" {...field} />
      <Caption>Threshold</Caption>
      <ThresholdMeter
        range={threshold}
        slot={on && listening && !bypassed ? slot : null}
        disabled={!on}
      />
      <View style={{ width: 8 }} />
      <RangeField spec={thresholdSpec} range={threshold} disabled={!on} styles={OFF_FIELD} />
      <Setting spec={ratioSpec} {...field} />
      <Setting spec={attackSpec} {...field} />
      <Setting spec={releaseSpec} {...field} />
    </>
  );
}

function Setting({
  spec,
  slot,
  among,
  disabled,
  name,
}: {
  spec: RangeSpec;
  slot: number | null;
  among: (band: Band) => boolean;
  disabled: boolean;
  name?: string;
}) {
  const range = useRange(spec, slot, among);
  return (
    <>
      <Caption>{spec.label}</Caption>
      <RangeField
        spec={spec}
        range={range}
        disabled={disabled}
        styles={OFF_FIELD}
        name={name && range.kind === 'mixed' ? `${name} offset` : name}
      />
    </>
  );
}

function Caption({ children }: { children: string }) {
  const theme = useTheme();
  return (
    <Text
      accessible={false}
      style={[
        textStyle(theme, 'section', theme.color.textSecondary),
        { marginLeft: 12, marginRight: 7 },
      ]}
    >
      {children.toUpperCase()}
    </Text>
  );
}

/** At the row's end: what one band's dynamics do now, or which bands the settings edit. */
function Status({ bands, dynamic }: { bands: readonly Band[]; dynamic: number }) {
  const theme = useTheme();
  const bypassed = useParameter(parameters.bypass);
  const single = bands.length === 1 ? bands[0]! : null;
  if (single?.enabled && !bypassed) return <GainNow slot={single.slot} />;
  return (
    <Text style={textStyle(theme, 'caption', theme.color.textMuted)}>
      {single
        ? 'Bypassed'
        : `Editing ${dynamic === 1 ? '1 dynamic band' : `${dynamic} dynamic bands`}`}
    </Text>
  );
}

/** Within this of the end of the range, in dB, the gain has got there. */
const AT_LIMIT = 0.05;

function GainNow({ slot }: { slot: number }) {
  const theme = useTheme();
  const change = useSelector(
    changesSource,
    useCallback(
      // Rendered only for a change that shows in the figures.
      (changes: readonly number[]) => Math.round(changes[slot - 1]! * 10) / 10,
      [slot],
    ),
  );
  const [gain, room] = useSelector(
    bandsSource,
    useCallback(
      (bands: readonly Band[]) => {
        const band = bands.find((b) => b.slot === slot);
        return band ? ([band.gain, rangeEnd(band) - band.gain] as const) : ([0, 0] as const);
      },
      [slot],
    ),
    (a, b) => a[0] === b[0] && a[1] === b[1],
  );
  const limited =
    change !== 0 && Math.abs(room) > AT_LIMIT && Math.abs(change) >= Math.abs(room) - AT_LIMIT;
  return (
    <View style={{ flexDirection: 'row', gap: 12 }}>
      <Reading
        caption={limited ? 'At limit' : 'Dynamic'}
        text={formatGain(change)}
        color={change === 0 ? theme.color.textMuted : theme.color.text}
      />
      <Reading caption="Gain now" text={formatGain(gain + change)} color={theme.color.text} />
    </View>
  );
}

function Reading({ caption, text, color }: { caption: string; text: string; color: string }) {
  const theme = useTheme();
  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={`${caption}: ${text}`}
      style={{ width: 69, alignItems: 'flex-end', gap: 3 }}
    >
      <Text style={[textStyle(theme, 'section', theme.color.textSecondary), { fontSize: 8 }]}>
        {caption.toUpperCase()}
      </Text>
      <Text style={{ fontFamily: theme.font.mono, fontSize: 11, color }}>{text}</Text>
    </View>
  );
}
