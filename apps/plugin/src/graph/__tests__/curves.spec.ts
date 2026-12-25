import { publishStream, testParameters } from '@soundor/testing-library/react';
import { expect, test, vi } from 'vitest';

import { createCurves } from '../curves';

test('computes again only the curve of the band that changed', () => {
  testParameters.set('band1Active', true);
  testParameters.set('band2Active', true);
  testParameters.set('band2Frequency', 4000);
  const curves = createCurves();
  const first = curves.band(1).get();
  const second = curves.band(2).get();
  const combined = curves.combined.get();

  testParameters.set('band2Gain', 6);
  expect(curves.band(1).get()).toBe(first);
  expect(curves.band(2).get()).not.toBe(second);
  expect(curves.combined.get()).not.toBe(combined);
});

test('computes the phase when it is drawn', () => {
  testParameters.set('band1Active', true);
  testParameters.set('band1Gain', 6);
  const curves = createCurves();
  curves.combined.get();
  const degrees = (curves.phase.get().points ?? []).map(([, value]) => value);
  expect(degrees.some((value) => value !== 0)).toBe(true);
});

test('one series that stops listening leaves the others listening', () => {
  // A Plot gives every series the same listener, its controller's invalidate.
  const invalidate = vi.fn();
  const curves = createCurves();
  const stopFirst = curves.band(1).subscribe(invalidate);
  const stopSecond = curves.band(2).subscribe(invalidate);
  stopFirst();
  testParameters.set('band2Gain', 3);
  expect(invalidate).toHaveBeenCalled();
  stopSecond();
});

/** The changes the processor sends, by slot, with every level at the floor. */
function publishChanges(changes: Record<number, number>) {
  const values = new Float32Array(48).fill(-60, 0, 24);
  for (const [slot, change] of Object.entries(changes)) values[Number(slot) + 23] = change;
  publishStream('dynamics', values);
}

type Points = readonly (readonly [number, number])[];
const peak = (points: Points) =>
  points.reduce((most, [, value]) => (Math.abs(value) > Math.abs(most) ? value : most), 0);

test('dynamics move the live curves, and leave those of the settings where they are', () => {
  testParameters.set('band1Active', true);
  testParameters.set('band1Gain', 4);
  testParameters.set('band1Dynamic', true);
  testParameters.set('band1Range', -10);
  const curves = createCurves();
  const redraw = vi.fn();
  const redrawStill = vi.fn();
  const stops = [curves.combined.subscribe(redraw), curves.still.subscribe(redrawStill)];
  expect(curves.stem(1).get()!.points).toEqual([]);
  expect(peak(curves.combined.get()!.points as Points)).toBeCloseTo(4, 1);

  publishChanges({ 1: -6 });
  expect(redraw).toHaveBeenCalled();
  expect(redrawStill).not.toHaveBeenCalled();
  expect(peak(curves.combined.get()!.points as Points)).toBeCloseTo(-2, 1);
  expect(peak(curves.live(1).get()!.points as Points)).toBeCloseTo(-2, 1);
  expect(peak(curves.still.get()!.points as Points)).toBeCloseTo(4, 1);
  expect(peak(curves.band(1).get()!.points as Points)).toBeCloseTo(4, 1);
  expect(peak(curves.end(1).get()!.points as Points)).toBeCloseTo(-6, 1);
  expect(peak(curves.region(1).get()!.lower)).toBeCloseTo(-6, 1);
  expect(peak(curves.region(1).get()!.upper)).toBeCloseTo(4, 1);
  const [, tip] = curves.stem(1).get()!.points as Points;
  expect(tip![1]).toBeCloseTo(-2, 1);

  // The same again draws nothing again.
  redraw.mockClear();
  publishChanges({ 1: -6 });
  expect(redraw).not.toHaveBeenCalled();

  // Bypassed, the dynamics are left out, as they are of the sound.
  testParameters.set('bypass', true);
  expect(peak(curves.combined.get()!.points as Points)).toBeCloseTo(4, 1);
  testParameters.set('bypass', false);
  testParameters.set('band1Dynamic', false);
  expect(peak(curves.combined.get()!.points as Points)).toBeCloseTo(4, 1);
  stops.forEach((stop) => stop());
});
