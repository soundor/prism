import type { PlotBandSamples, PlotSamples, PlotSource } from '@soundor/components';

import { isDynamic, rangeEnd, type Band } from '../bands/catalog';
import { changesSource } from '../bands/dynamics';
import { getBands, bandsSource } from '../bands/use-bands';
import { phasePoints } from './phase';
import { bandResponse, combine, GRID_POINTS, toPoints, type Response } from './response';

// The curves the graph draws from the bands, as live sources the Plot reads
// when it draws, rather than as props: an edit, or the dynamics moving a gain,
// then redraws the canvas without rendering a single view, and only the band
// that changed is computed again. Nothing is computed until a curve is drawn,
// and the phase only while the phase view draws it.
//
// A dynamic band has three curves: at its own gain, at the gain it has now,
// and at the end of its range.

interface Entry {
  key: string;
  /** Computed with the phase, or with zeros in its place. */
  response: Response;
  withPhase: boolean;
  samples: PlotSamples;
}

const shapeKey = (band: Band) =>
  `${band.type}|${band.frequency}|${band.gain}|${band.q}|${band.slope}`;

const zeroPoints = toPoints(new Float64Array(GRID_POINTS));
const NO_SAMPLES: PlotSamples = { points: [] };

/** Curves by slot, each computed again only when the band it is asked for has another shape. */
function curveCache() {
  const entries = new Map<number, Entry>();
  return {
    of(band: Band, withPhase = false): Entry {
      const key = shapeKey(band);
      const entry = entries.get(band.slot);
      if (entry && entry.key === key && (entry.withPhase || !withPhase)) return entry;
      const response = bandResponse(band, { phase: withPhase });
      const made = { key, response, withPhase, samples: { points: toPoints(response.decibels) } };
      entries.set(band.slot, made);
      return made;
    },
    keepOnly(bands: readonly Band[]) {
      for (const slot of entries.keys())
        if (!bands.some((band) => band.slot === slot)) entries.delete(slot);
    },
  };
}

/** One source per slot, made when first asked for. */
function perSlot<T>(make: (slot: number) => PlotSource<T>) {
  const sources = new Map<number, PlotSource<T>>();
  return (slot: number) => {
    let source = sources.get(slot);
    if (!source) sources.set(slot, (source = make(slot)));
    return source;
  };
}

const find = (slot: number) => getBands().find((band) => band.slot === slot);

/** The band with the gain its dynamics give it now; itself while they add none. */
function bandNow(band: Band): Band {
  const change = band.enabled && isDynamic(band) ? changesSource.get()[band.slot - 1]! : 0;
  return change === 0 ? band : { ...band, gain: band.gain + change };
}

// A wrapper of its own for each subscription: every series of a Plot
// subscribes the same function, its controller's invalidate, and the sources
// keep their listeners in a set, where one unsubscribing would remove all.
const onEdit = (listener: () => void) => bandsSource.subscribe(() => listener());
function onEditOrMove(listener: () => void) {
  const stops = [onEdit(listener), changesSource.subscribe(() => listener())];
  return () => stops.forEach((stop) => stop());
}

export function createCurves() {
  /** At the bands' own gains, at their gains now where those differ, and at the ends of their ranges. */
  const own = curveCache();
  const moved = curveCache();
  const ends = curveCache();
  let bands: readonly Band[] | null = null;
  let changes: readonly number[] | null = null;
  /** Something draws the phase: compute it with each band's response. */
  let phaseReaders = 0;
  let combined: PlotSamples = { points: zeroPoints };
  let phase: PlotSamples | null = null;
  let still: { bands: readonly Band[]; samples: PlotSamples } | null = null;

  function entryNow(band: Band, withPhase: boolean) {
    const now = bandNow(band);
    return (now === band ? own : moved).of(now, withPhase);
  }

  /** Brings the sums up to date with the bands, and computes the phase if it is wanted. */
  function refresh(withPhase = phaseReaders > 0) {
    const now = getBands();
    const moves = changesSource.get();
    if (now === bands && moves === changes && (!withPhase || phase)) return;
    if (now !== bands) for (const cache of [own, moved, ends]) cache.keepOnly(now);
    bands = now;
    changes = moves;
    const sum = combine(
      now.filter((band) => band.enabled).map((band) => entryNow(band, withPhase).response),
    );
    combined = { points: toPoints(sum.decibels) };
    phase = withPhase ? { points: phasePoints(sum.phase) } : null;
  }

  /** A source read from one band, or `none` once its slot has none. */
  const fromBand = <T>(subscribe: PlotSource<T>['subscribe'], none: T, read: (band: Band) => T) =>
    perSlot<T>((slot) => ({
      get() {
        const band = find(slot);
        return band ? read(band) : none;
      },
      subscribe,
    }));

  const endOf = (band: Band) => ends.of({ ...band, gain: rangeEnd(band) });
  const regions = new Map<number, { from: Entry; to: Entry; samples: PlotBandSamples }>();

  return {
    /** One band's curve at its own gain, without its dynamics. */
    band: fromBand<PlotSamples>(onEdit, { points: zeroPoints }, (band) => own.of(band).samples),
    /** One band's curve at the gain it has now. */
    live: fromBand<PlotSamples>(
      onEditOrMove,
      { points: zeroPoints },
      (band) => entryNow(band, false).samples,
    ),
    /** One band's curve at the end of its range. */
    end: fromBand<PlotSamples>(onEdit, { points: zeroPoints }, (band) => endOf(band).samples),
    /** Everywhere one band's curve can be: between its own gain and the end of its range. */
    region: fromBand<PlotBandSamples>(onEdit, { lower: [], upper: [] }, (band) => {
      const from = own.of(band);
      const to = endOf(band);
      const made = regions.get(band.slot);
      if (made?.from === from && made.to === to) return made.samples;
      const [lower, upper] = [Math.min, Math.max].map((pick) =>
        toPoints(from.response.decibels.map((value, i) => pick(value, to.response.decibels[i]!))),
      ) as [[number, number][], [number, number][]];
      const samples = { lower, upper };
      regions.set(band.slot, { from, to, samples });
      return samples;
    }),
    /** From one band's own gain to its gain now, at its frequency; empty while they are the same. */
    stem: fromBand<PlotSamples>(onEditOrMove, NO_SAMPLES, (band) => {
      const now = bandNow(band);
      if (now === band) return NO_SAMPLES;
      return {
        points: [
          [band.frequency, band.gain],
          [band.frequency, now.gain],
        ],
      };
    }),
    /** One band's gain now, at its frequency; empty while it is the band's own. */
    tip: fromBand<PlotSamples>(onEditOrMove, NO_SAMPLES, (band) => {
      const now = bandNow(band);
      return now === band ? NO_SAMPLES : { points: [[band.frequency, now.gain]] };
    }),
    /** The bands that are on, in series, with their gains now. */
    combined: {
      get() {
        refresh();
        return combined;
      },
      subscribe: onEditOrMove,
    } satisfies PlotSource<PlotSamples>,
    /** The same without dynamics: every band at its own gain. */
    still: {
      get() {
        const now = getBands();
        if (still?.bands !== now) {
          const on = now.filter((band) => band.enabled);
          const sum = combine(on.map((band) => own.of(band).response));
          still = { bands: now, samples: { points: toPoints(sum.decibels) } };
        }
        return still.samples;
      },
      subscribe: onEdit,
    } satisfies PlotSource<PlotSamples>,
    /** The combined phase in degrees, wrapped to ±180°. */
    phase: {
      get() {
        refresh(true);
        return phase!;
      },
      subscribe(listener: () => void) {
        phaseReaders++;
        const stop = onEditOrMove(listener);
        return () => {
          phaseReaders--;
          stop();
        };
      },
    } satisfies PlotSource<PlotSamples>,
  };
}

export type Curves = ReturnType<typeof createCurves>;
