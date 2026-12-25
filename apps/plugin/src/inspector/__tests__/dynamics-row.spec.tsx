import {
  act,
  publishStream,
  render,
  screen,
  testParameters,
  userEvent,
  waitFor,
} from '@soundor/testing-library/react';
import { history } from 'soundor:history';
import { parameters } from 'soundor:parameters';
import { beforeEach, expect, test } from 'vitest';

import { App } from '../../app/app';
import { setSelection } from '../../bands/selection';

beforeEach(() => setSelection([]));

async function open(
  bands: Record<number, Record<string, number | boolean | string>>,
  selected: number[],
) {
  await render(<App />);
  await act(() => {
    for (const [slot, settings] of Object.entries(bands)) {
      testParameters.set(`band${slot}Active`, true);
      for (const [field, value] of Object.entries(settings))
        testParameters.set(`band${slot}${field[0]!.toUpperCase()}${field.slice(1)}`, value);
    }
    setSelection(selected);
  });
}

/** What the processor sends: `levels` and `changes` by slot. */
const publish = (levels: Record<number, number>, changes: Record<number, number>) =>
  act(() => {
    const values = new Float32Array(48).fill(-60, 0, 24);
    for (const [slot, level] of Object.entries(levels)) values[Number(slot) - 1] = level;
    for (const [slot, change] of Object.entries(changes)) values[Number(slot) + 23] = change;
    publishStream('dynamics', values);
  });

const dynamics = () => screen.getByLabelText('Dynamics');

test('the switch turns a band’s dynamics on, with the settings it showed dimmed', async () => {
  const user = userEvent.setup();
  await open({ 1: { gain: 3 } }, [1]);
  expect(dynamics()).not.toBeChecked();
  const range = () => screen.getByLabelText('Dynamic range');
  expect(range()).toHaveValueText('−6.0 dB');
  expect(range().accessibility.state?.disabled).toBe(true);
  expect(screen.queryByLabelText(/^Gain now/)).toBeNull();

  await user.click(dynamics());
  await waitFor(() => expect(dynamics()).toBeChecked());
  expect(parameters.band1Dynamic.get()).toBe(true);
  expect(range().accessibility.state?.disabled).toBeFalsy();
  expect(screen.getByLabelText('Threshold')).toHaveValueText('−20.0 dBFS');
  expect(screen.getByLabelText('Ratio')).toHaveValueText('2.0:1');
  expect(screen.getByLabelText('Attack')).toHaveValueText('10.0 ms');
  expect(screen.getByLabelText('Release')).toHaveValueText('120 ms');
  expect(screen.getByRole('option', { name: 'Band 1, Bell, dynamic' })).toBeDefined();

  history.undo();
  await waitFor(() => expect(dynamics()).not.toBeChecked());
});

test('reads what the dynamics do now, and says when the gain is at the end of its range', async () => {
  await open({ 1: { gain: 3, dynamic: true, range: -8 } }, [1]);
  await publish({ 1: -10 }, { 1: -5.3 });
  expect(screen.getByLabelText('Dynamic: −5.3 dB')).toBeDefined();
  expect(screen.getByLabelText('Gain now: −2.3 dB')).toBeDefined();
  await publish({ 1: 0 }, { 1: -8 });
  expect(screen.getByLabelText('At limit: −8.0 dB')).toBeDefined();

  await act(() => testParameters.set('bypass', true));
  expect(screen.queryByLabelText(/^Gain now/)).toBeNull();
  expect(screen.getAllByText('Bypassed').length).toBeGreaterThan(0);
});

test('is not there for a type without gain, or for several bands with one', async () => {
  await open({ 1: { type: 'lowCut', dynamic: true }, 2: { dynamic: true } }, [1]);
  expect(dynamics().accessibility.state?.disabled).toBe(true);
  expect(dynamics()).not.toBeChecked();
  expect(screen.queryByLabelText('Threshold')).toBeNull();
  expect(screen.getByRole('option', { name: 'Band 1, Low cut' })).toBeDefined();
  await act(() => setSelection([1, 2]));
  expect(dynamics().accessibility.state?.disabled).toBe(true);
  // Gain, slope and dynamics.
  expect(screen.getAllByText('Not used by some')).toHaveLength(3);
});

test('of several bands it edits the dynamic ones, and the switch turns on the rest', async () => {
  const user = userEvent.setup();
  await open(
    {
      1: { dynamic: true, threshold: -30, ratio: 4 },
      2: { dynamic: true, threshold: -20, ratio: 4 },
      3: { threshold: -20 },
    },
    [1, 2, 3],
  );
  expect(dynamics().accessibility.state?.checked).toBe('mixed');
  expect(screen.getByText('Editing 2 dynamic bands')).toBeDefined();
  expect(screen.getByLabelText('Ratio')).toHaveValueText('4.0:1');
  expect(screen.queryByLabelText('Threshold slider')).toBeNull();

  const threshold = screen.getByLabelText('Threshold offset');
  expect(threshold).toHaveValueText('Mixed');
  await user.accessibilityAction(threshold, 'setValue', -5);
  await waitFor(() => expect(parameters.band1Threshold.get()).toBeCloseTo(-35));
  expect(parameters.band2Threshold.get()).toBeCloseTo(-25);
  expect(parameters.band3Threshold.get()).toBe(-20);
  history.undo();
  await waitFor(() => expect(parameters.band1Threshold.get()).toBeCloseTo(-30));

  await user.accessibilityAction(screen.getByLabelText('Ratio'), 'setValue', 8);
  await waitFor(() => expect(parameters.band2Ratio.get()).toBeCloseTo(8));
  expect(parameters.band3Ratio.get()).toBe(2);

  await user.click(dynamics());
  await waitFor(() => expect(parameters.band3Dynamic.get()).toBe(true));
  expect(dynamics()).toBeChecked();
  await user.click(dynamics());
  await waitFor(() => expect(parameters.band1Dynamic.get()).toBe(false));
  expect(parameters.band3Dynamic.get()).toBe(false);
});

test('the slider over the level sets the threshold from the keyboard', async () => {
  const user = userEvent.setup();
  await open({ 1: { dynamic: true } }, [1]);
  screen.getByLabelText('Threshold slider').focus();
  await user.keyboard('{ArrowLeft}');
  await waitFor(() => expect(parameters.band1Threshold.get()).toBeLessThan(-20));
  await user.keyboard('{Home}');
  await waitFor(() => expect(parameters.band1Threshold.get()).toBe(-60));
});
