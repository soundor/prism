import { Tooltip, usePlotCoordinates } from '@soundor/components';
import { ring, textStyle, useTheme } from '@soundor/components/theme';
import { Pressable, Text, View } from '@soundor/react';
import type { UiNode } from 'soundor:ui';
import { memo, type RefObject } from 'react';

import {
  channelBadges,
  filterTypeLabel,
  hasGain,
  hasQ,
  hasSlope,
  isDynamic,
  slopeDecibels,
  type Band,
} from '../bands/catalog';
import { formatFrequency, formatGain, formatNote, formatQ } from '../bands/format';
import { altStore, pointerStore, shiftStore, shownSource } from './pointer';
import { useStore } from '../utils/store';

// Views laid over the plot: the cursor readout, a band's tooltip and the
// hint on an empty graph. None of them takes the pointer.

const SEPARATOR = '   ';
const PHASE_CAPTION_HEIGHT = 26;

/**
 * Where the pointer is, while Alt is held: frequency, the nearest note and,
 * on the magnitude view, gain, in a chip at the plot's top left, and a line
 * down the plot at the pointer. Hidden while a band's tooltip shows its own.
 * Only while it shows does it follow the pointer: a move without Alt renders
 * nothing.
 */
export function Readout({ phase = false }: { phase?: boolean }) {
  const alt = useStore(altStore);
  const band = useStore(shownSource);
  return alt && band === null ? <PointerReadout phase={phase} /> : null;
}

function PointerReadout({ phase }: { phase: boolean }) {
  const theme = useTheme();
  const pointer = useStore(pointerStore);
  const { inner, rect, x, y } = usePlotCoordinates();
  if (!pointer) return null;
  const [px, py] = pointer;
  if (px < inner.left || px > inner.left + inner.width || py < rect.top) return null;
  if (py > rect.top + rect.height) return null;
  const hz = x.invert(px);
  // The vertical position reads as gain only on the magnitude view.
  const parts = [formatFrequency(hz), formatNote(hz)];
  if (!phase) parts.push(formatGain(y.invert(py)));
  const text = parts.join(SEPARATOR);
  return (
    <>
      <View
        style={{
          position: 'absolute',
          left: Math.round(px),
          top: rect.top,
          width: 1,
          height: rect.height,
          backgroundColor: theme.color.displayAxis,
          opacity: 0.7,
          pointerEvents: 'none',
        }}
      />
      <View
        style={{
          position: 'absolute',
          left: inner.left + 8,
          // Below the phase view's caption.
          top: rect.top + (phase ? PHASE_CAPTION_HEIGHT + 16 : 8),
          height: 20,
          paddingHorizontal: 8,
          justifyContent: 'center',
          borderRadius: theme.radius.radiusSm,
          backgroundColor: theme.color.surfaceElevated,
          opacity: 0.94,
          pointerEvents: 'none',
        }}
      >
        <Text
          accessible={false}
          style={{
            fontFamily: theme.font.mono,
            fontSize: 10,
            lineHeight: 14,
            color: theme.color.textSecondary,
          }}
        >
          {text}
        </Text>
      </View>
    </>
  );
}

/** Every setting the band's type uses, as its tooltip shows them: "3 · Bell   3.10 kHz   +2.6 dB   Q 0.900". */
export function tooltipText(band: Band, fine: boolean): string {
  const parts = [`${band.slot} · ${filterTypeLabel(band.type)}`, formatFrequency(band.frequency)];
  if (hasGain(band.type)) parts.push(formatGain(band.gain));
  if (hasQ(band.type, band.slope)) parts.push(`Q ${formatQ(band.q)}`);
  if (isDynamic(band)) parts.push(`Range ${formatGain(band.range)}`);
  if (hasSlope(band.type)) parts.push(`${slopeDecibels[band.slope]} dB/oct`);
  const badge = channelBadges[band.channel];
  if (badge) parts.push(badge);
  if (!band.enabled) parts.push('Bypassed');
  if (fine) parts.push('Fine');
  return parts.join(SEPARATOR);
}

/** Over the marker that is hovered or dragged; "Fine" while Shift slows a drag. */
export function BandTooltip({
  band,
  anchor,
  dragging,
}: {
  band: Band;
  anchor: RefObject<UiNode | null>;
  dragging: boolean;
}) {
  const fine = useStore(shiftStore) && dragging;
  return (
    <Tooltip
      open
      anchor={anchor}
      side="top"
      offset={8}
      content={
        <Tooltip.Content label={tooltipText(band, fine)}>
          <Tooltip.Arrow />
        </Tooltip.Content>
      }
    />
  );
}

/** The graph stays editable while bypassed, soloed or playing delta. */
export const GraphStatus = memo(function GraphStatus({
  label,
  color,
}: {
  label: string;
  color: string;
}) {
  const theme = useTheme();
  return (
    <View
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        top: 16,
        alignItems: 'center',
        pointerEvents: 'none',
      }}
    >
      <View
        style={{
          height: 22,
          paddingHorizontal: 10,
          justifyContent: 'center',
          borderRadius: theme.radius.radiusSm,
          borderWidth: theme.size.borderHairline,
          borderColor: color,
          backgroundColor: theme.color.display,
        }}
      >
        <Text
          accessibilityLabel={label}
          style={[textStyle(theme, 'technical', color), { letterSpacing: 1.8 }]}
        >
          {label.toUpperCase()}
        </Text>
      </View>
    </View>
  );
});

/**
 * In place of the other statuses while another window auditions a preset:
 * the graph shows the plugin's own settings, which are not what is heard.
 */
export function AuditionStatus({ name, onStop }: { name: string; onStop: () => void }) {
  const theme = useTheme();
  const color = theme.color.displayWarning;
  return (
    <View
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        top: 13,
        alignItems: 'center',
        pointerEvents: 'box-none',
      }}
    >
      <View
        style={{
          width: 360,
          height: 26,
          flexDirection: 'row',
          borderRadius: theme.radius.radiusSm,
          borderWidth: theme.size.borderHairline,
          borderColor: color,
          backgroundColor: theme.color.display,
        }}
      >
        <Tooltip content={`Auditioning ${name}`}>
          {/* The tooltip's hint goes to this plain view: on the text it would repeat its label. */}
          <View style={{ flex: 1, minWidth: 0 }}>
            <View
              accessible
              accessibilityRole="text"
              accessibilityLabel={`Auditioning ${name}`}
              style={{
                flex: 1,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 9,
                paddingHorizontal: 10,
              }}
            >
              <Text style={[textStyle(theme, 'technical', color), { letterSpacing: 1.8 }]}>
                AUDITION
              </Text>
              <Text
                numberOfLines={1}
                ellipsizeMode="tail"
                style={[
                  textStyle(theme, 'caption', theme.color.textInverse),
                  { flex: 1, minWidth: 0, fontWeight: 700 },
                ]}
              >
                {name}
              </Text>
            </View>
          </View>
        </Tooltip>
        <Tooltip content="Stop and hear your settings (Esc)">
          <Pressable
            accessibilityLabel={`Stop auditioning ${name}`}
            onPress={onStop}
            onKeyDown={(event) => {
              if (event.key !== 'Escape') return;
              event.preventDefault();
              onStop();
            }}
            style={({ hovered, pressed, focusVisible }) => ({
              paddingHorizontal: 11,
              justifyContent: 'center',
              borderLeftWidth: theme.size.borderHairline,
              borderColor: color,
              backgroundColor: hovered || pressed ? theme.color.displayGrid : undefined,
              ...ring(theme, focusVisible),
            })}
          >
            <Text style={[textStyle(theme, 'caption', color), { fontWeight: 700 }]}>Stop</Text>
          </Pressable>
        </Tooltip>
      </View>
    </View>
  );
}

/** What the phase view shows, at the plot's top left; `live` when dynamics move it. */
export function PhaseCaption({ live }: { live: boolean }) {
  const theme = useTheme();
  const { inner, rect } = usePlotCoordinates();
  return (
    <View
      style={{
        position: 'absolute',
        left: inner.left + 8,
        top: rect.top + 8,
        height: PHASE_CAPTION_HEIGHT,
        gap: 3,
        pointerEvents: 'none',
      }}
    >
      <Text
        style={[textStyle(theme, 'technical', theme.color.displayText), { letterSpacing: 1.8 }]}
      >
        PHASE RESPONSE
      </Text>
      <Text style={textStyle(theme, 'caption', theme.color.displayMuted)}>
        {live
          ? 'Live, with the dynamic gain now · display only'
          : 'Of the current minimum-phase filters · display only'}
      </Text>
    </View>
  );
}

/** On a graph with no bands, how to add one. */
export function EmptyHint() {
  const theme = useTheme();
  const { rect } = usePlotCoordinates();
  return (
    <View
      style={{
        position: 'absolute',
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        pointerEvents: 'none',
      }}
    >
      <Text style={textStyle(theme, 'body', theme.color.displayText)}>
        Double-click anywhere on the graph to add a band
      </Text>
      <Text style={textStyle(theme, 'caption', theme.color.displayMuted)}>
        Near the ends, a low or a high cut. Up to 24 bands.
      </Text>
    </View>
  );
}
