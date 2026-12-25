import { Plot, Tooltip, usePlotCoordinates, type PlotMarkerState } from '@soundor/components';
import { useTheme } from '@soundor/components/theme';
import { View } from '@soundor/react';
import { Path, Rect, Svg } from '@soundor/react/svg';
import { Fragment, memo, useCallback, useRef, useState } from 'react';
import type { UiNode } from 'soundor:ui';

import { defaultBand, hasGain, isDynamic, rangeEnd, type Band } from '../bands/catalog';
import { beginBandsMove, setBandsField, type BandsMove } from '../bands/edit';
import { formatGain } from '../bands/format';
import { useSelectedSlots } from '../bands/selection';
import { bandsSource, useBandShapes } from '../bands/use-bands';
import { useSelector } from '../utils/store';
import { bandColor } from './band-colors';
import type { Curves } from './curves';
import { handleAt, rangeAt } from './editing';

// How the selected bands' dynamics look on the graph: the region their curve
// can move in, the curve now, and a stem from the marker to the gain now. All
// of it is live sources on the canvas, so nothing here renders while the
// gains move.

const REGION_OPACITY = 0.2;
const END_DASH = [3, 3];
const TIP_RADIUS = 4;

/** The selected bands with dynamics, in slot order; renders for how they are drawn, not where. */
function useSelectedDynamicBands(): readonly Band[] {
  const bands = useBandShapes();
  const selected = useSelectedSlots();
  return bands.filter((band) => selected.includes(band.slot) && isDynamic(band));
}

interface DynamicBandsProps {
  curves: Curves;
  soloSlot: number | undefined;
  bypassed: boolean;
}

/** What every opacity of a band's drawing is multiplied by. */
function strengthOf(band: Band, { soloSlot, bypassed }: DynamicBandsProps) {
  if (bypassed || !band.enabled) return 0.5;
  return soloSlot !== undefined && band.slot !== soloSlot ? 0.4 : 1;
}

/** The regions and the bands' curves now, for under the combined curve. */
export const DynamicRegions = memo(function DynamicRegions(props: DynamicBandsProps) {
  const theme = useTheme();
  const { curves, bypassed } = props;
  return useSelectedDynamicBands().map((band) => {
    const { slot } = band;
    const look = { color: bandColor(theme, slot), hideInReadout: true };
    const strength = strengthOf(band, props);
    return (
      <Fragment key={slot}>
        <Plot.Band
          source={curves.region(slot)}
          {...look}
          opacity={strength}
          fillOpacity={REGION_OPACITY}
        />
        <Plot.Line
          source={curves.end(slot)}
          {...look}
          opacity={0.6 * strength}
          strokeWidth={1}
          dash={END_DASH}
          extend
        />
        {band.enabled && !bypassed && (
          <Plot.Line
            source={curves.live(slot)}
            {...look}
            opacity={strength}
            strokeWidth={1.5}
            extend
          />
        )}
      </Fragment>
    );
  });
});

/** The stems to the gains now, for over the combined curve; none while the dynamics do nothing. */
export const DynamicStems = memo(function DynamicStems(props: DynamicBandsProps) {
  const theme = useTheme();
  const { curves, bypassed } = props;
  return useSelectedDynamicBands().map((band) => {
    if (bypassed || !band.enabled) return null;
    const { slot } = band;
    const look = {
      color: bandColor(theme, slot),
      opacity: strengthOf(band, props),
      hideInReadout: true,
    };
    return (
      <Fragment key={slot}>
        <Plot.Line source={curves.stem(slot)} {...look} strokeWidth={2} />
        <Plot.Points
          source={curves.tip(slot)}
          color={theme.color.display}
          radius={TIP_RADIUS + 1.5}
          hideInReadout
        />
        <Plot.Points source={curves.tip(slot)} {...look} radius={TIP_RADIUS} />
      </Fragment>
    );
  });
});

/**
 * The handle at the end of the range, for one selected band: dragged, or
 * moved with the up and down keys, it sets the range. A double-click puts the
 * default range back. Each is one undo step.
 */
export function RangeHandle({ limit, bypassed }: { limit: number; bypassed: boolean }) {
  const bands = useBandShapes();
  const selected = useSelectedSlots();
  const chosen = bands.filter((band) => selected.includes(band.slot));
  const only = chosen.length === 1 ? chosen[0]! : null;
  if (!only || !isDynamic(only)) return null;
  return (
    <HandleOf key={only.slot} slot={only.slot} limit={limit} dim={bypassed || !only.enabled} />
  );
}

function HandleOf({ slot, limit, dim }: { slot: number; limit: number; dim: boolean }) {
  const theme = useTheme();
  const band = useSelector(
    bandsSource,
    useCallback((bands: readonly Band[]) => bands.find((b) => b.slot === slot), [slot]),
  );
  const { y } = usePlotCoordinates();
  const node = useRef<UiNode>(null);
  const move = useRef<{ edit: BandsMove; band: Band } | null>(null);
  const [moving, setMoving] = useState(false);
  // A band off the plot has no marker, and no handle either.
  if (!band || !hasGain(band.type) || Math.abs(band.gain) > limit) return null;

  const end = rangeEnd(band);
  const { value, outside } = handleAt(band.gain, end, y, limit);
  const color = bandColor(theme, slot);
  const text = `Range ${formatGain(band.range)}`;
  return (
    <>
      <Plot.Marker
        ref={node}
        x={band.frequency}
        y={value}
        radius={HANDLE_WIDTH / 2}
        hitRadius={14}
        styles={HANDLE_STYLES}
        movement="y"
        accessibilityLabel={`Band ${slot} range`}
        accessibilityHint="Up and down arrows set how far the dynamics move the gain."
        describeValue={() => formatGain(band.range)}
        render={(state) => (
          <Handle state={state} color={color} dim={dim} outside={outside ? Math.sign(end) : 0} />
        )}
        onMoveStart={() => {
          move.current = { edit: beginBandsMove([band], ['range'], 'Change range'), band };
          setMoving(true);
        }}
        onMove={([, decibels]) => {
          const active = move.current;
          if (!active) return;
          const start = active.band;
          active.edit.update(() => {
            // At the edge it started from, with the range past it: unchanged.
            const startEnd = rangeEnd(start);
            if (Math.abs(startEnd) > limit && decibels === Math.sign(startEnd) * limit) return {};
            return { range: rangeAt(start.gain, decibels, y) };
          });
        }}
        onMoveCancel={() => move.current?.edit.restore()}
        onMoveEnd={() => {
          move.current?.edit.end();
          move.current = null;
          setMoving(false);
        }}
        onDoubleClick={() => {
          if (band.range !== defaultBand.range)
            setBandsField([slot], 'range', defaultBand.range, 'Reset range');
        }}
      />
      <Tooltip open={moving} anchor={node} side="right" offset={8} content={text} />
    </>
  );
}

const HANDLE_WIDTH = 24;
const HANDLE_HEIGHT = 12;
/** Room around the handle for its focus ring. */
const HANDLE_MARGIN = 4;
const HANDLE_STYLES = { root: { outlineWidth: 0, cursor: 'ns-resize' } } as const;

/** A pill with two lines to hold it by, or an arrow to where the range ends off the plot. */
function Handle({
  state,
  color,
  dim,
  outside,
}: {
  state: PlotMarkerState;
  color: string;
  dim: boolean;
  /** 1 past the top edge, −1 past the bottom one, 0 on the plot. */
  outside: number;
}) {
  const theme = useTheme();
  const width = HANDLE_WIDTH + 2 * HANDLE_MARGIN;
  const height = HANDLE_HEIGHT + 2 * HANDLE_MARGIN;
  const filled = state.dragging || state.hovered;
  const ink = filled ? theme.color.display : color;
  const x = width / 2;
  const y = height / 2;
  return (
    <View style={{ width, height, opacity: dim ? 0.5 : 1 }}>
      <Svg width={width} height={height} viewBox={[0, 0, width, height]}>
        {state.focused && (
          <Rect
            x={1}
            y={1}
            width={width - 2}
            height={height - 2}
            rx={y - 1}
            fill="none"
            stroke={theme.color.focus}
            strokeWidth={theme.size.focusRing}
          />
        )}
        <Rect
          x={HANDLE_MARGIN + 0.75}
          y={HANDLE_MARGIN + 0.75}
          width={HANDLE_WIDTH - 1.5}
          height={HANDLE_HEIGHT - 1.5}
          rx={(HANDLE_HEIGHT - 1.5) / 2}
          fill={filled ? color : theme.color.display}
          stroke={color}
          strokeWidth={1.5}
        />
        <Path
          d={
            outside === 0
              ? `M${x - 5} ${y - 1.5}h10M${x - 5} ${y + 1.5}h10`
              : `M${x - 3} ${y + outside * 1.5}l3 ${-outside * 3}l3 ${outside * 3}`
          }
          fill="none"
          stroke={ink}
          strokeWidth={1}
        />
      </Svg>
    </View>
  );
}
