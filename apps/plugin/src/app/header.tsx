import { Button, Divider, SegmentedControl, Toggle, Tooltip } from '@soundor/components';
import { useTheme, type ThemeName } from '@soundor/components/theme';
import { Copy, Library, Moon, Redo2, Sun, Undo2 } from '@soundor/icons/lucide';
import { Image, useHistory, useParameter, useStateValue, View } from '@soundor/react';
import { parameters } from 'soundor:parameters';
import { state, type CompareSide } from 'soundor:state';

import logoOnDark from '../../../../assets/brand/svg/soundor-prism-logo-on-dark.svg';
import logo from '../../../../assets/brand/svg/soundor-prism-logo.svg';
import { PresetBrowser } from '../presets/browser/browser';
import { browserOpen, useBrowserOpen } from '../presets/browser/open';
import { copyCompare, otherSide, switchCompare } from '../presets/compare';
import { PresetPicker } from '../presets/preset-picker';
import { SaveMenu } from '../presets/save-menu';
import { IconButton } from './icon-button';
import { HEADER_HEIGHT } from './layout';
import { setTheme, useThemeName } from './theme';

const LOGO_GAP = 24;
/** A/B and the theme: segments of one width, as low as the buttons beside them. */
const COMPACT_SWITCH = {
  root: { alignSelf: 'center', padding: 2, borderRadius: 6 },
  segment: { height: 18, minWidth: 28, paddingHorizontal: 0 },
  label: { fontSize: 10, lineHeight: 14 },
} as const;

// Each part reads only what it shows: an undo step renders Undo and Redo, a
// band edit at most the preset's "modified" dot.
export function Header() {
  const theme = useTheme();
  const side = useStateValue(state.compareSide);
  const from = side.toUpperCase();
  const to = otherSide(side).toUpperCase();
  // Equal side lanes keep the A/B switch centered independently of their contents.
  const lane = {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.spaceSm,
  } as const;
  return (
    <View
      accessibilityRole="toolbar"
      accessibilityLabel="Prism"
      style={{
        height: HEADER_HEIGHT,
        flexShrink: 0,
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.spaceSm,
        paddingHorizontal: 14,
        borderBottomWidth: theme.size.borderHairline,
        borderColor: theme.color.divider,
      }}
    >
      <View style={lane}>
        <Image
          source={useThemeName() === 'dark' ? logoOnDark : logo}
          accessibilityLabel="Soundor Prism"
          style={{ width: 78, height: 30, resizeMode: 'contain', marginRight: LOGO_GAP }}
        />
        <PresetPicker />
        <SaveMenu />
        <BrowserButton />
        <Divider length={18} />
        <UndoRedo />
        <Divider length={18} />
      </View>
      <SegmentedControl<CompareSide>
        size="sm"
        label="Compare A/B"
        styles={COMPACT_SWITCH}
        options={SIDES}
        value={side}
        onChange={switchCompare}
      />
      <View style={[lane, { justifyContent: 'space-between' }]}>
        <Button
          size="sm"
          accessibilityLabel={`Copy ${from} to ${to}`}
          renderLeadingIcon={() => (
            <Copy size={12} color={theme.color.textSecondary} strokeWidth={1.75} />
          )}
          onPress={copyCompare}
        >
          {`${from} → ${to}`}
        </Button>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.spaceMd }}>
          <ThemeSwitch />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.spaceSm }}>
            <DeltaToggle />
            <BypassToggle />
          </View>
        </View>
      </View>
    </View>
  );
}

const SIDES = [
  { value: 'a', label: 'A' },
  { value: 'b', label: 'B' },
] as const satisfies readonly { value: CompareSide; label: string }[];

function BrowserButton() {
  return (
    <>
      <IconButton
        icon={Library}
        label="Open preset browser"
        tip="Preset browser"
        active={useBrowserOpen()}
        onPress={() => browserOpen.set(true)}
      />
      <PresetBrowser />
    </>
  );
}

function UndoRedo() {
  const history = useHistory();
  return (
    <>
      <IconButton
        icon={Undo2}
        label="Undo"
        tip={history.undoLabel ? `Undo: ${history.undoLabel}` : 'Undo'}
        disabled={!history.canUndo}
        onPress={history.undo}
      />
      <IconButton
        icon={Redo2}
        label="Redo"
        tip={history.redoLabel ? `Redo: ${history.redoLabel}` : 'Redo'}
        disabled={!history.canRedo}
        onPress={history.redo}
      />
    </>
  );
}

const THEMES = [
  { value: 'light', label: 'Light theme', icon: Sun },
  { value: 'dark', label: 'Dark theme', icon: Moon },
] as const satisfies readonly { value: ThemeName; label: string; icon: unknown }[];

function ThemeSwitch() {
  return (
    <SegmentedControl<ThemeName>
      size="sm"
      label="Theme"
      styles={COMPACT_SWITCH}
      options={THEMES}
      value={useThemeName()}
      onChange={setTheme}
    />
  );
}

/** Lit while on, also during a bypass, as solo is; the tooltip then says it is paused. */
function DeltaToggle() {
  const theme = useTheme();
  const on = useStateValue(state.deltaListening);
  const paused = useParameter(parameters.bypass) && on;
  const tip = paused
    ? 'Delta Listening is paused while Prism is bypassed.'
    : 'Hear what the EQ changes.';
  return (
    <Tooltip content={tip}>
      <Toggle
        label="Delta"
        accessibilityLabel="Delta Listening"
        accessibilityHint={tip}
        size="sm"
        color={theme.color.displayWarning}
        value={on}
        onChange={(next) => state.deltaListening.set(next)}
        style={{ alignSelf: 'center' }}
      />
    </Tooltip>
  );
}

function BypassToggle() {
  return (
    <Toggle
      parameter={parameters.bypass}
      label="Bypass"
      accessibilityLabel="Global bypass"
      size="sm"
      color={useTheme().color.displayWarning}
      style={{ alignSelf: 'center' }}
    />
  );
}
