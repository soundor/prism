import { Button, DropdownMenu, EmptyState } from '@soundor/components';
import { textStyle, useTheme } from '@soundor/components/theme';
import { Ellipsis, Spline } from '@soundor/icons/lucide';
import { Text, View } from '@soundor/react';
import { useMemo } from 'react';
import { presets, type Preset } from 'soundor:presets';

import {
  bandFields,
  bandParameterId,
  bandSlots,
  filterTypeLabel,
  type Band,
} from '../../bands/catalog';
import { BandDot } from '../../inspector/band-strip';
import { setFavorite } from '../favorites';
import { PresetActions, type LoadState, type PresetAction } from './preset-actions';
import { CurvePreview } from './preview';
import { Star } from './star';

const WIDTH = 300;

/** The selected preset: its curve, its bands, and what can be done with it. */
export function PresetDetails({
  preset,
  loadState,
  favorite,
  onAction,
}: {
  preset: Preset | null;
  loadState: LoadState;
  favorite: boolean;
  onAction: (action: PresetAction, preset: Preset) => void;
}) {
  const theme = useTheme();
  return (
    <View
      style={{
        width: WIDTH,
        flexShrink: 0,
        gap: 10,
        paddingVertical: 12,
        paddingHorizontal: 14,
        borderLeftWidth: theme.size.borderHairline,
        borderColor: theme.color.divider,
      }}
    >
      {preset ? (
        <>
          <Summary preset={preset} edited={loadState === 'edited'} />
          <View style={{ flex: 1 }} />
          <View style={{ flexDirection: 'row', gap: theme.spacing.spaceSm }}>
            <Button
              accessibilityState={{ checked: favorite }}
              onPress={() => setFavorite(preset.ref, !favorite)}
              renderLeadingIcon={() => (
                <Star
                  size={13}
                  filled={favorite}
                  color={favorite ? theme.color.warning : theme.color.textSecondary}
                />
              )}
              styles={{ root: { flex: 1 } }}
            >
              {favorite ? 'Favorite' : 'Add to favorites'}
            </Button>
            <DropdownMenu>
              <DropdownMenu.Trigger>
                <Button
                  accessibilityLabel="More actions"
                  leadingIcon={Ellipsis}
                  styles={{ root: { width: 34, paddingHorizontal: 0 } }}
                />
              </DropdownMenu.Trigger>
              <DropdownMenu.Content side="top" align="end">
                <PresetActions
                  preset={preset}
                  loadState={loadState}
                  favorite={favorite}
                  onAction={onAction}
                />
              </DropdownMenu.Content>
            </DropdownMenu>
          </View>
        </>
      ) : (
        <EmptyState icon={Spline} title="Select a preset to see its EQ curve" />
      )}
    </View>
  );
}

function Summary({ preset, edited }: { preset: Preset; edited: boolean }) {
  const theme = useTheme();
  const bands = useMemo(() => {
    const { parameters } = presets.read(preset.ref);
    return bandSlots.flatMap((slot) => {
      if (!parameters[bandParameterId(slot, 'active') as keyof typeof parameters]) return [];
      const fields = bandFields.map((field) => [
        field,
        parameters[bandParameterId(slot, field) as keyof typeof parameters],
      ]);
      return [{ slot, ...Object.fromEntries(fields) } as Band];
    });
  }, [preset]);
  const kind = preset.ref.source === 'factory' ? 'Factory preset · read-only' : 'User preset';
  const count =
    bands.length === 0 ? 'no bands' : bands.length === 1 ? '1 band' : `${bands.length} bands`;
  return (
    <>
      <Text style={textStyle(theme, 'section')}>EQ CURVE</Text>
      <CurvePreview name={preset.name} bands={bands} />
      <View style={{ gap: 3 }}>
        <Text numberOfLines={2} ellipsizeMode="tail" style={textStyle(theme, 'title')}>
          {preset.name}
        </Text>
        <Text style={textStyle(theme, 'caption')}>{`${kind} · ${count}`}</Text>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 3 }}>
        {bands.map((band) => (
          <BandChip key={band.slot} band={band} />
        ))}
      </View>
      {edited && (
        <Text style={textStyle(theme, 'caption', theme.color.warning)}>
          Loaded with unsaved changes. The curve shows the saved version.
        </Text>
      )}
    </>
  );
}

function BandChip({ band }: { band: Band }) {
  const theme = useTheme();
  return (
    <View
      accessibilityRole="text"
      accessibilityLabel={`Band ${band.slot}, ${filterTypeLabel(band.type)}${band.enabled ? '' : ', bypassed'}`}
      style={{
        height: 20,
        minWidth: 30,
        paddingHorizontal: 5,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 4,
        borderRadius: theme.radius.radiusSm,
        borderWidth: theme.size.borderHairline,
        borderColor: theme.color.divider,
        opacity: band.enabled ? 1 : 0.55,
      }}
    >
      <BandDot band={band} />
      <Text
        accessible={false}
        style={{ fontFamily: theme.font.mono, fontSize: 10, color: theme.color.text }}
      >
        {String(band.slot)}
      </Text>
    </View>
  );
}
