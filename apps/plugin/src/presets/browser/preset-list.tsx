import { SelectableList, type SelectableListHandle } from '@soundor/components';
import { textStyle, useTheme } from '@soundor/components/theme';
import { Check } from '@soundor/icons/lucide';
import { Text, View } from '@soundor/react';
import { useMemo, type Ref } from 'react';
import type { Preset } from 'soundor:presets';

import { presetKey, setFavorite } from '../favorites';
import { PresetActions, type LoadState, type PresetAction } from './preset-actions';
import { Star } from './star';

/**
 * The presets, one selected. Enter and a double-click load it; F stars it, F2
 * renames it and Delete asks to delete it.
 */
export function PresetList({
  ref,
  label,
  presets,
  sections,
  selected,
  favorites,
  loadStateOf,
  onSelect,
  onAction,
}: {
  ref: Ref<SelectableListHandle<string>>;
  label: string;
  presets: readonly Preset[];
  /** Whether to head each source's presets with its name. */
  sections: boolean;
  selected: string | null;
  favorites: readonly string[];
  loadStateOf: (preset: Preset) => LoadState;
  onSelect: (key: string) => void;
  onAction: (action: PresetAction, preset: Preset) => void;
}) {
  const theme = useTheme();
  const c = theme.color;
  const byKey = useMemo(
    () => new Map(presets.map((preset) => [presetKey(preset.ref), preset])),
    [presets],
  );
  const loaded = presets.find((preset) => loadStateOf(preset) !== 'other');
  const items = useMemo(() => {
    const factory = presets.filter((preset) => preset.ref.source === 'factory').length;
    const headings = { factory: `Factory ${factory}`, user: `User ${presets.length - factory}` };
    return presets.map((preset) => ({
      id: presetKey(preset.ref),
      label: preset.name,
      ...(sections && { section: headings[preset.ref.source] }),
      ...(preset === loaded && { description: 'loaded' }),
    }));
  }, [presets, sections, loaded]);
  const isFavorite = (id: string) => favorites.includes(id);

  return (
    <SelectableList
      ref={ref}
      accessibilityLabel={label}
      selectionFollowsFocus
      items={items}
      selectedIds={selected === null ? [] : [selected]}
      onSelectionChange={([id]) => id !== undefined && onSelect(id)}
      {...(selected !== null && { initialFocusId: selected })}
      onItemActivate={(id) => onAction('load', byKey.get(id)!)}
      onItemKeyDown={(id, event) => {
        if (event.metaKey || event.ctrlKey || event.altKey) return;
        const preset = byKey.get(id)!;
        const user = preset.ref.source === 'user';
        if (event.key.toLowerCase() === 'f') setFavorite(preset.ref, !isFavorite(id));
        else if (event.key === 'F2' && user) onAction('rename', preset);
        else if ((event.key === 'Delete' || event.key === 'Backspace') && user)
          onAction('delete', preset);
        else return;
        event.preventDefault();
      }}
      itemActions={(item) => {
        const favorite = isFavorite(item.id);
        return [
          {
            label: favorite ? 'Remove from favorites' : 'Add to favorites',
            checked: favorite,
            checkedDescription: 'favorite',
            onPress: () => setFavorite(byKey.get(item.id)!.ref, !favorite),
            renderIcon: (state, { size }) => (
              <Star
                size={size}
                filled={favorite}
                color={
                  state.selected
                    ? favorite
                      ? c.displayWarning
                      : c.selectedForeground
                    : favorite
                      ? c.warning
                      : c.textSecondary
                }
              />
            ),
          },
        ];
      }}
      itemMenu={(item) => {
        const preset = byKey.get(item.id)!;
        return (
          <PresetActions
            preset={preset}
            loadState={loadStateOf(preset)}
            favorite={isFavorite(item.id)}
            onAction={onAction}
          />
        );
      }}
      styles={{
        root: { gap: 0 },
        section: { gap: 0 },
        heading: {
          ...textStyle(theme, 'section'),
          paddingTop: 10,
          paddingBottom: 6,
          paddingHorizontal: 9,
        },
        item: ({ selected, hovered }) => ({
          height: 28,
          padding: 0,
          paddingLeft: 9,
          paddingRight: 5,
          borderWidth: 0,
          borderRadius: theme.radius.radiusMd,
          backgroundColor: selected ? c.selected : hovered ? c.surface : 'transparent',
        }),
        action: ({ selected }) => selected && { backgroundColor: 'transparent' },
      }}
      renderItem={(item, { selected }) => {
        const color = selected ? c.selectedForeground : c.text;
        const isLoaded = item.description !== undefined;
        return (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ width: 10 }}>
              {isLoaded && (
                <Check size={11} color={selected ? color : c.positive} strokeWidth={2.5} />
              )}
            </View>
            <Text
              accessible={false}
              numberOfLines={1}
              ellipsizeMode="tail"
              style={[
                textStyle(theme, 'body', color),
                { flex: 1, minWidth: 0, fontWeight: isLoaded ? 'bold' : 'normal' },
              ]}
            >
              {item.label}
            </Text>
          </View>
        );
      }}
    />
  );
}
