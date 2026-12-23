import { Button, DropdownMenu, Menu, Tooltip, type ButtonProps } from '@soundor/components';
import { textStyle, useTheme } from '@soundor/components/theme';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Library,
  type IconComponent,
  type StrokeIconProps,
} from '@soundor/icons/lucide';
import { Text, View } from '@soundor/react';
import { useRef } from 'react';
import type { Preset } from 'soundor:presets';
import type { UiNode } from 'soundor:ui';

import { browserOpen } from './browser/open';
import { presetKey, useFavorites } from './favorites';
import { loadPreset, samePreset, stepPreset, usePresetList, useSelectedPreset } from './library';

const HEIGHT = 28;
/** Inside the capsule's hairline edge. */
const INNER_HEIGHT = HEIGHT - 2;
const FIELD_WIDTH = 252;
const FIELD_PADDING = 10;
const SOURCE_WIDTH = 46;
const ARROW_WIDTH = 26;
/** Two arrows, the field, two dividers and the edge. */
const WIDTH = 2 * ARROW_WIDTH + FIELD_WIDTH + 2 + 2;
const MENU_MAX_HEIGHT = 508;

/** Previous, the loaded preset with its menu, and next, joined in one capsule. */
export function PresetPicker() {
  const theme = useTheme();
  const capsule = useRef<UiNode>(null);
  return (
    <View
      ref={capsule}
      accessibilityRole="toolbar"
      accessibilityLabel="Presets"
      style={{
        width: WIDTH,
        height: HEIGHT,
        flexShrink: 0,
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: theme.radius.radiusMd + 1,
        borderWidth: theme.size.borderHairline,
        borderColor: theme.color.border,
        backgroundColor: theme.color.surfaceElevated,
      }}
    >
      <Arrow
        icon={ChevronLeft}
        label="Previous preset"
        side="left"
        onPress={() => stepPreset(-1)}
      />
      <Hairline />
      <DropdownMenu>
        <DropdownMenu.Trigger>
          <PresetField />
        </DropdownMenu.Trigger>
        <DropdownMenu.Content
          size="md"
          anchor={capsule}
          initialFocus="checked"
          accessibilityLabel="Presets"
          styles={{
            root: { width: WIDTH, maxHeight: MENU_MAX_HEIGHT },
            label: ({ checked }) => checked && { fontWeight: 'bold' },
          }}
        >
          <PresetMenu />
        </DropdownMenu.Content>
      </DropdownMenu>
      <Hairline />
      <Arrow icon={ChevronRight} label="Next preset" side="right" onPress={() => stepPreset(1)} />
    </View>
  );
}

/** The loaded preset. The menu's trigger gives it the props it passes on. */
function PresetField(trigger: Pick<ButtonProps, 'ref' | 'onPress' | 'accessibilityState'>) {
  const theme = useTheme();
  const { source, name, modified } = useSelectedPreset();
  return (
    // The whole name, which the field may cut short.
    <Tooltip content={modified ? `${name} (unsaved changes)` : name}>
      <Button
        {...trigger}
        variant="ghost"
        size="sm"
        accessibilityLabel={[
          `Preset: ${name}`,
          source ?? 'not saved',
          ...(modified ? ['modified'] : []),
        ].join(', ')}
        styles={{
          root: ({ hovered }) => ({
            width: FIELD_WIDTH,
            height: INNER_HEIGHT,
            paddingHorizontal: 0,
            borderWidth: 0,
            borderRadius: 0,
            backgroundColor: hovered ? theme.color.surface : 'transparent',
          }),
        }}
      >
        <View
          style={{
            width: FIELD_WIDTH - 2 * FIELD_PADDING,
            flexDirection: 'row',
            alignItems: 'center',
            gap: theme.spacing.spaceMd,
          }}
        >
          <Text style={[textStyle(theme, 'technical'), { width: SOURCE_WIDTH }]}>
            {(source ?? 'unsaved').toUpperCase()}
          </Text>
          <Text
            numberOfLines={1}
            ellipsizeMode="tail"
            style={[textStyle(theme, 'button'), { flex: 1, minWidth: 0 }]}
          >
            {name}
          </Text>
          {modified && (
            <View
              style={{
                width: 6,
                height: 6,
                flexShrink: 0,
                borderRadius: 3,
                backgroundColor: theme.color.textSecondary,
              }}
            />
          )}
          <ChevronDown size={12} color={theme.color.textMuted} strokeWidth={1.75} />
        </View>
      </Button>
    </Tooltip>
  );
}

function PresetMenu() {
  const { factory, user } = usePresetList();
  const keys = useFavorites();
  const favorites = [...factory, ...user].filter((preset) => keys.includes(presetKey(preset.ref)));
  return (
    <>
      {favorites.length > 0 && (
        <>
          <Menu.Label>Favorites</Menu.Label>
          <PresetItems presets={favorites} />
        </>
      )}
      <Menu.Label>Factory</Menu.Label>
      <PresetItems presets={factory} />
      <Menu.Label>User</Menu.Label>
      {user.length > 0 ? (
        <PresetItems presets={user} />
      ) : (
        <Menu.Item disabled>No user presets yet</Menu.Item>
      )}
      <Menu.Footer>
        <Menu.Item icon={Library} onPress={() => browserOpen.set(true)}>
          Open preset browser…
        </Menu.Item>
      </Menu.Footer>
    </>
  );
}

function PresetItems({ presets }: { presets: readonly Preset[] }) {
  const { ref: selected } = useSelectedPreset();
  return presets.map((preset) => (
    <Menu.Item
      key={presetKey(preset.ref)}
      checked={samePreset(preset.ref, selected)}
      onPress={() => loadPreset(preset)}
    >
      {preset.name}
    </Menu.Item>
  ));
}

function Hairline() {
  const theme = useTheme();
  return (
    <View
      style={{ width: theme.size.borderHairline, height: 16, backgroundColor: theme.color.divider }}
    />
  );
}

function Arrow({
  icon: Icon,
  label,
  side,
  onPress,
}: {
  icon: IconComponent<StrokeIconProps>;
  label: string;
  /** The end of the capsule it sits at, whose corners it follows. */
  side: 'left' | 'right';
  onPress: () => void;
}) {
  const theme = useTheme();
  const radius = theme.radius.radiusMd;
  const corners =
    side === 'left'
      ? { borderTopLeftRadius: radius, borderBottomLeftRadius: radius }
      : { borderTopRightRadius: radius, borderBottomRightRadius: radius };
  return (
    <Tooltip content={label}>
      <Button
        size="sm"
        variant="ghost"
        accessibilityLabel={label}
        onPress={onPress}
        renderLeadingIcon={() => (
          <Icon size={14} color={theme.color.textSecondary} strokeWidth={1.75} />
        )}
        styles={{
          root: ({ hovered }) => ({
            width: ARROW_WIDTH,
            height: INNER_HEIGHT,
            paddingHorizontal: 0,
            borderWidth: 0,
            borderRadius: 0,
            ...corners,
            backgroundColor: hovered ? theme.color.surface : 'transparent',
          }),
        }}
      />
    </Tooltip>
  );
}
