import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { launchPlugin, rms, sine, type Vst3Plugin as Plugin } from '@soundor/vitest-e2e';
import { expect, onTestFinished, test } from 'vitest';

// The editor and the audio together: the Debug build in Soundor's VST3 host,
// its native editor open and driven as a user in a DAW would. Build it first
// with `pnpm build:vst3:debug`; on Linux the editor needs a display
// (`xvfb-run`).

const open = (env?: Record<string, string>) =>
  launchPlugin({ sampleRate: 48_000, blockSize: 512, ...(env && { env }) });

/** What the plugin does to a sine at `frequency`, in dB, once settled. */
async function gainAt(plugin: Plugin, frequency: number, amplitude = 0.25) {
  const input = sine(frequency, { seconds: 0.5, amplitude });
  const { outputs } = await plugin.host.process({ inputs: [[input, input]] });
  const settled = (samples: Float32Array) => samples.subarray(samples.length / 2);
  return 20 * Math.log10(rms(settled(outputs[0]![0]!)) / rms(settled(input)));
}

/** Types `value` into a value field (`adjustable` natively, `slider` on the web), as a double-click opens it. */
async function enter(plugin: Plugin, name: string, value: string) {
  const box = await plugin.getByRole('adjustable', { name, exact: true }).getBounds();
  await plugin.pointer.click(box.x + box.width / 2, box.y + box.height / 2, { clickCount: 2 });
  await plugin.keyboard.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
  await plugin.keyboard.type(value);
  await plugin.keyboard.press('Enter');
}

test('the editor opens at its reference size, on the host’s track', async () => {
  const plugin = await open();
  const editor = await plugin.host.getEditor();
  expect([editor.width, editor.height]).toEqual([1200, 720]);
  await expect(plugin.getByRole('group', { name: 'Soundor VST3 Host, 48 kHz' })).toBeVisible();
});

test('a band added and boosted in the editor boosts the audio, and the meter shows it', async () => {
  const plugin = await open();
  await plugin.getByRole('button', { name: 'Add band', exact: true }).click();
  await expect(plugin.parameter('Band 1 active')).toHaveNormalizedValue(1);
  expect(await gainAt(plugin, 1000)).toBeCloseTo(0, 1);

  await enter(plugin, 'Gain', '6');
  expect((await plugin.parameter('Band 1 gain').get()).plain).toBeCloseTo(6, 3);
  expect(await gainAt(plugin, 1000)).toBeCloseTo(6, 1);

  // A sine at 0.25, 6 dB up: about -6 dBFS.
  await expect(
    plugin.getByRole('progressbar', { name: 'Output level, left', exact: true }),
  ).toHaveValueText('−6.0 dB');
});

test('dynamics set in the editor reach the audio, and the editor shows what they do', async () => {
  const plugin = await open();
  await plugin.getByRole('button', { name: 'Add band', exact: true }).click();
  await plugin.getByRole('togglebutton', { name: 'Dynamics', exact: true }).click();
  await expect(plugin.parameter('Band 1 dynamics')).toHaveNormalizedValue(1);
  await enter(plugin, 'Dynamic range', '-4');
  await enter(plugin, 'Threshold', '-40');
  expect(await gainAt(plugin, 1000)).toBeCloseTo(-4, 1);
  await expect(plugin.getByRole('text', { name: 'At limit: −4.0 dB' })).toBeVisible();
  await expect(plugin.getByRole('text', { name: 'Gain now: −4.0 dB' })).toBeVisible();
});

test('host automation shows in the editor', async () => {
  const plugin = await open();
  await plugin.parameter('Band 2 active').set({ plain: 1 });
  await plugin.parameter('Band 2 frequency').set({ plain: 250 });
  await plugin.parameter('Band 2 gain').set({ plain: -9 });
  await expect(
    plugin.getByRole('adjustable', { name: 'Band 2, Bell', exact: true }),
  ).toHaveValueText('250 Hz, −9.0 dB, Q 0.707');
  await expect(plugin.getByText('1/24', { exact: true })).toBeVisible();
});

test('global bypass in the editor passes the audio through untouched', async () => {
  const plugin = await open();
  await plugin.parameter('Band 1 active').set({ plain: 1 });
  await plugin.parameter('Band 1 gain').set({ plain: 12 });
  expect(await gainAt(plugin, 1000)).toBeCloseTo(12, 1);

  await plugin.getByRole('togglebutton', { name: 'Global bypass', exact: true }).click();
  await expect(plugin.parameter('Bypass')).toHaveNormalizedValue(1);
  await gainAt(plugin, 1000); // the crossfade
  const input = sine(1000, { seconds: 0.5, amplitude: 0.25 });
  const { outputs } = await plugin.host.process({ inputs: [[input, input]] });
  expect(outputs[0]![0]).toEqual(input);
});

test('a factory preset picked in the editor reaches the processor', async () => {
  const plugin = await open();
  await plugin.getByRole('button', { name: 'Preset: Init, factory', exact: true }).click();
  await plugin.getByRole('menuitem', { name: 'Rumble Cleanup', exact: true }).click();
  await expect(
    plugin.getByRole('button', { name: 'Preset: Rumble Cleanup, factory', exact: true }),
  ).toBeVisible();
  expect((await plugin.parameter('Band 1 type').get()).display).toBe('Low cut');
  // An octave under its 48 dB/oct low cut at 40 Hz; the bell at 180 Hz
  // leaves 1 kHz alone.
  expect(await gainAt(plugin, 20)).toBeLessThan(-40);
  expect(Math.abs(await gainAt(plugin, 1000))).toBeLessThan(0.2);
});

test('Vocal De-ess leaves quiet tones alone and limits the cut on loud ones', async () => {
  const plugin = await open();
  await plugin.getByRole('button', { name: 'Preset: Init, factory', exact: true }).click();
  await plugin.getByRole('menuitem', { name: 'Vocal De-ess', exact: true }).click();
  await expect(plugin.parameter('Band 1 dynamics')).toHaveNormalizedValue(1);
  // At 6.8 kHz the detector sees the tone itself. The threshold is −30 dBFS.
  expect(await gainAt(plugin, 6800, 0.01)).toBeCloseTo(0, 1);
  expect(await gainAt(plugin, 6800, 0.25)).toBeCloseTo(-6, 1);
});

test('audition changes only playback, ends on editor close, and is absent from saved state', async () => {
  const plugin = await open();
  await plugin.getByRole('button', { name: 'Add band', exact: true }).click();
  await enter(plugin, 'Gain', '6');
  await plugin.getByRole('radio', { name: 'B', exact: true }).click();
  await plugin.getByRole('radio', { name: 'A', exact: true }).click();
  const original = await plugin.host.getState();
  await plugin.getByRole('button', { name: 'Open preset browser', exact: true }).click();
  await plugin.getByRole('option', { name: 'Rumble Cleanup', exact: true }).click();
  await expect(
    plugin.getByRole('text', {
      name: 'Playing Rumble Cleanup · your edits are kept until you press Load',
      exact: true,
    }),
  ).toBeVisible();
  expect(await gainAt(plugin, 20)).toBeLessThan(-40);
  expect((await plugin.parameter('Band 1 type').get()).display).toBe('Bell');
  expect((await plugin.parameter('Band 1 gain').get()).plain).toBeCloseTo(6, 3);

  const bypass = plugin.parameter('Bypass');
  await bypass.set({ plain: 1 });
  await expect(
    plugin.getByRole('text', {
      name: 'Bypass is on, so you won’t hear a difference between presets',
      exact: true,
    }),
  ).toBeVisible();
  expect(await gainAt(plugin, 20)).toBeCloseTo(0, 1);
  await bypass.set({ plain: 0 });
  await expect(
    plugin.getByRole('text', {
      name: 'Playing Rumble Cleanup · your edits are kept until you press Load',
      exact: true,
    }),
  ).toBeVisible();
  expect(await gainAt(plugin, 20)).toBeLessThan(-40);

  const saved = await plugin.host.getState();
  expect(saved.component).toEqual(original.component);
  expect(new TextDecoder().decode(saved.component)).not.toContain('audition');

  await plugin.getByRole('option', { name: 'Kick Tighten', exact: true }).click();
  await expect(
    plugin.getByRole('text', {
      name: 'Playing Kick Tighten · your edits are kept until you press Load',
      exact: true,
    }),
  ).toBeVisible();
  expect(await gainAt(plugin, 20)).toBeGreaterThan(1);

  await plugin.host.closeEditor();
  expect(await gainAt(plugin, 1000)).toBeCloseTo(6, 1);
  expect(Math.abs(await gainAt(plugin, 20))).toBeLessThan(0.2);

  await plugin.host.recreate();
  await plugin.host.setState(saved);
  expect(await gainAt(plugin, 1000)).toBeCloseTo(6, 1);
  await plugin.openEditor();
  await expect(plugin.getByText('1/24', { exact: true })).toBeVisible();
  await plugin.getByRole('button', { name: 'Open preset browser', exact: true }).click();
  await expect(plugin.getByRole('switch', { name: 'Audition', exact: true })).toBeChecked();
  await expect(
    plugin.getByRole('text', {
      name: 'Playing your settings · move to a preset to hear it',
      exact: true,
    }),
  ).toBeVisible();
  expect(await gainAt(plugin, 1000)).toBeCloseTo(6, 1);
});

test('audition pauses solo and lets host automation through when it ends', async () => {
  const plugin = await open();
  await plugin.getByRole('button', { name: 'Add band', exact: true }).click();
  const solo = plugin.getByRole('togglebutton', { name: 'Solo band', exact: true });
  await solo.click();
  const soloGain = await gainAt(plugin, 100);
  expect(soloGain).toBeLessThan(-15);

  const openBrowser = plugin.getByRole('button', { name: 'Open preset browser', exact: true });
  const start = async () => {
    await openBrowser.click();
    await plugin.getByRole('option', { name: 'Rumble Cleanup', exact: true }).click();
    await expect(
      plugin.getByRole('text', {
        name: 'Playing Rumble Cleanup · your edits are kept until you press Load',
        exact: true,
      }),
    ).toBeVisible();
  };
  await start();
  const auditionGain = await gainAt(plugin, 100);
  expect(auditionGain).toBeGreaterThan(-5);

  const output = plugin.parameter('Output gain');
  await output.set({ plain: -6 });
  expect(await gainAt(plugin, 100)).toBeCloseTo(auditionGain, 1);
  await plugin.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(solo).toBeChecked();
  expect(await gainAt(plugin, 100)).toBeCloseTo(soloGain - 6, 1);

  await start();
  await plugin.getByRole('button', { name: 'Load', exact: true }).click();
  await expect(plugin.getByText('SOLO · BAND 1', { exact: true })).toBeHidden();
  expect(await gainAt(plugin, 100)).toBeCloseTo(auditionGain, 1);
});

test('offline rendering uses the committed sound during an audition', async () => {
  const plugin = await launchPlugin({ sampleRate: 48_000, blockSize: 512, processMode: 'offline' });
  await plugin.parameter('Output gain').set({ plain: -6 });
  await plugin.getByRole('button', { name: 'Open preset browser', exact: true }).click();
  await plugin.getByRole('option', { name: 'Rumble Cleanup', exact: true }).click();
  await expect(
    plugin.getByRole('text', {
      name: 'Playing Rumble Cleanup · your edits are kept until you press Load',
      exact: true,
    }),
  ).toBeVisible();
  expect(await gainAt(plugin, 20)).toBeCloseTo(-6, 1);
});

test('legacy audition recovery restores audio before creating an editor', async () => {
  const plugin = await open();
  const component = await readFile(
    new URL('../../lib/tests/fixtures/v1-audition.json', import.meta.url),
  );
  await plugin.host.recreate();
  await plugin.host.setState({ component, controller: new Uint8Array() });
  expect(await gainAt(plugin, 1000)).toBeCloseTo(4, 1);
  expect((await plugin.parameter('Output gain').get()).plain).toBeCloseTo(-2, 3);
  await plugin.openEditor();
  await expect(plugin.getByRole('radio', { name: 'B', exact: true })).toBeChecked();
  await plugin.getByRole('radio', { name: 'A', exact: true }).click();
  expect(await gainAt(plugin, 1000)).toBeCloseTo(3, 1);
  expect((await plugin.parameter('Band 12 frequency').get()).plain).toBeCloseTo(4321, 1);
});

/** A folder of the test's own, removed after it. */
async function temporaryFolder() {
  const folder = await mkdtemp(join(tmpdir(), 'prism-e2e-'));
  onTestFinished(() => rm(folder, { recursive: true, force: true }));
  return folder;
}

test('a preset is exported to the file the user chooses', async () => {
  const path = join(await temporaryFolder(), 'Mine.prism');
  const plugin = await open();
  await plugin.getByRole('button', { name: 'Previous preset', exact: true }).click();
  await plugin.getByRole('button', { name: 'Save preset', exact: true }).click();
  await plugin.answerFileWindow(path);
  await plugin.getByRole('menuitem', { name: 'Export…', exact: true }).click();
  await expect
    .poll(async () => {
      const text = await readFile(path, 'utf8').catch(() => '');
      return text && (JSON.parse(text) as { name: string }).name;
    })
    .toBe('Talking Filter');
});

// On Windows the presets folder cannot be moved away from the user's own.
test.skipIf(process.platform === 'win32')(
  'an imported preset file loads into the processor',
  async () => {
    const folder = await temporaryFolder();
    const path = join(folder, 'Mine.prism');
    const plugin = await open({ XDG_DOCUMENTS_DIR: join(folder, 'documents') });
    await plugin.getByRole('button', { name: 'Open preset browser', exact: true }).click();
    await plugin.getByRole('option', { name: 'Rumble Cleanup', exact: true }).click();
    await plugin.getByRole('button', { name: 'More actions', exact: true }).click();
    await plugin.answerFileWindow(path);
    await plugin.getByRole('menuitem', { name: 'Export…', exact: true }).click();
    await expect.poll(() => readFile(path, 'utf8').catch(() => '')).not.toBe('');

    await plugin.answerFileWindow([path]);
    await plugin.getByRole('button', { name: 'Import…', exact: true }).click();
    await plugin.getByRole('option', { name: 'Rumble Cleanup 2', exact: true }).click();
    await plugin.getByRole('button', { name: 'Load', exact: true }).click();
    await expect(
      plugin.getByRole('button', { name: 'Preset: Rumble Cleanup 2, user', exact: true }),
    ).toBeVisible();
    expect(await gainAt(plugin, 20)).toBeLessThan(-40);
    expect(await readdir(join(folder, 'documents/Soundor/Soundor Prism/Presets'))).toEqual([
      'Rumble Cleanup 2.prism',
    ]);
  },
);

test('solo reaches the processor and pauses while the soloed band is off', async () => {
  const plugin = await open();
  await plugin.getByRole('button', { name: 'Add band', exact: true }).click();
  await plugin.getByRole('togglebutton', { name: 'Solo band', exact: true }).click();
  expect(await gainAt(plugin, 100)).toBeLessThan(-15);
  const solo = plugin.getByText('SOLO · BAND 1', { exact: true });
  await expect(solo).toBeVisible();

  await plugin.parameter('Band 1 on').set({ plain: 0 });
  expect(await gainAt(plugin, 100)).toBeCloseTo(0, 1);
  await expect(solo).toBeHidden();

  await plugin.parameter('Band 1 on').set({ plain: 1 });
  expect(await gainAt(plugin, 100)).toBeLessThan(-15);
  await expect(solo).toBeVisible();
});

test('solo ends with the editor or a restored project, and is not saved', async () => {
  const plugin = await open();
  const solo = plugin.getByRole('togglebutton', { name: 'Solo band', exact: true });
  await plugin.getByRole('button', { name: 'Add band', exact: true }).click();
  await solo.click();
  expect(await gainAt(plugin, 100)).toBeLessThan(-15);

  // Saved while soloed, and restored into the same instance.
  const state = await plugin.host.getState();
  expect(new TextDecoder().decode(state.component)).not.toContain('soloBand');
  await plugin.host.setState(state);
  await expect(solo).not.toBeChecked();
  expect(await gainAt(plugin, 100)).toBeCloseTo(0, 1);

  await solo.click();
  expect(await gainAt(plugin, 100)).toBeLessThan(-15);
  await plugin.host.closeEditor();
  expect(await gainAt(plugin, 100)).toBeCloseTo(0, 1);
  await plugin.openEditor();
  await expect(plugin.getByText('1/24', { exact: true })).toBeVisible();
  await expect(plugin.getByText('SOLO · BAND 1', { exact: true })).toBeHidden();
  expect(await gainAt(plugin, 100)).toBeCloseTo(0, 1);
});

test('analyzer settings from a schema 1 project still restore into an open editor', async () => {
  const plugin = await open();
  const analyzer = {
    analyzerMode: 'post',
    analyzerFftSize: 'fft16384',
    analyzerWindow: 'flatTop',
    analyzerSmoothing: 'off',
    analyzerSpeed: 'fast',
    analyzerTilt: 3,
    analyzerPeakHold: true,
    showSpectrogram: true,
  };
  const component = new TextEncoder().encode(JSON.stringify({ version: 1, state: analyzer }));
  await plugin.host.setState({ component, controller: new Uint8Array() });
  await expect(plugin.getByRole('radio', { name: 'Post', exact: true })).toBeChecked();
  await expect(
    plugin.getByRole('togglebutton', { name: 'Spectrogram', exact: true }),
  ).toBeChecked();

  const saved = await plugin.host.getState();
  expect(JSON.parse(new TextDecoder().decode(saved.component))).toMatchObject({ state: analyzer });
});

test('undo and redo in the editor change what the processor does', async () => {
  const plugin = await open();
  await plugin.getByRole('button', { name: 'Add band', exact: true }).click();
  await enter(plugin, 'Gain', '6');
  expect(await gainAt(plugin, 1000)).toBeCloseTo(6, 1);

  await plugin.getByRole('button', { name: 'Undo', exact: true }).click();
  expect(await gainAt(plugin, 1000)).toBeCloseTo(0, 1);
  await plugin.getByRole('button', { name: 'Redo', exact: true }).click();
  expect(await gainAt(plugin, 1000)).toBeCloseTo(6, 1);
});

test('A and B in the editor each keep what they do to the audio', async () => {
  const plugin = await open();
  await plugin.getByRole('button', { name: 'Add band', exact: true }).click();
  await enter(plugin, 'Gain', '-9');
  expect(await gainAt(plugin, 1000)).toBeCloseTo(-9, 1);

  await plugin.getByRole('radio', { name: 'B', exact: true }).click();
  expect(await gainAt(plugin, 1000)).toBeCloseTo(0, 1);
  await plugin.getByRole('radio', { name: 'A', exact: true }).click();
  expect(await gainAt(plugin, 1000)).toBeCloseTo(-9, 1);
});

test('a saved session brings back the editor and the audio', async () => {
  const plugin = await open();
  await plugin.getByRole('button', { name: 'Add band', exact: true }).click();
  await enter(plugin, 'Gain', '4');
  await plugin.getByRole('radio', { name: 'Off', exact: true }).click();
  await plugin.getByRole('radio', { name: 'B', exact: true }).click();
  const state = await plugin.host.getState();

  await plugin.host.recreate();
  expect(Math.abs(await gainAt(plugin, 1000))).toBeLessThan(0.01);
  await plugin.host.setState(state);
  await plugin.openEditor();

  // B was showing: flat, with A kept behind it.
  await expect(plugin.getByRole('radio', { name: 'B', exact: true })).toBeChecked();
  expect(Math.abs(await gainAt(plugin, 1000))).toBeLessThan(0.01);
  await plugin.getByRole('radio', { name: 'A', exact: true }).click();
  expect(await gainAt(plugin, 1000)).toBeCloseTo(4, 1);
  await expect(plugin.getByText('1/24', { exact: true })).toBeVisible();
  // The view comes back too.
  await expect(plugin.getByRole('radio', { name: 'Off', exact: true })).toBeChecked();
});

test('a 0.1.0 session restores both A/B setups without restoring legacy solo', async () => {
  const plugin = await open();
  // The 0.1.0 VST3 component wrote a version-1 JSON document with per-band
  // Solo parameters and the same boolean inside each saved A/B band.
  const component = new TextEncoder().encode(
    JSON.stringify({
      version: 1,
      parameters: { band1Active: true, band1Gain: -6, band1Solo: true },
      state: {
        compareSide: 'b',
        compareOther: {
          bands: [
            {
              active: true,
              enabled: true,
              type: 'bell',
              frequency: 1000,
              gain: 4,
              q: 1,
              slope: 'db12',
              channel: 'stereo',
              solo: true,
            },
          ],
          inputGain: 0,
          outputGain: 0,
        },
      },
    }),
  );
  await plugin.host.setState({ component, controller: new Uint8Array() });

  await expect(plugin.getByRole('radio', { name: 'B', exact: true })).toBeChecked();
  expect(await gainAt(plugin, 1000)).toBeCloseTo(-6, 1);
  await plugin.getByRole('radio', { name: 'A', exact: true }).click();
  expect(await gainAt(plugin, 1000)).toBeCloseTo(4, 1);
});

test('Auto Gain follows the bands, the editor and the host, beside the output gain', async () => {
  const plugin = await open();
  const toggle = plugin.getByRole('togglebutton', { name: 'Auto Gain', exact: true });
  await plugin.getByRole('button', { name: 'Add band', exact: true }).click();
  await enter(plugin, 'Gain', '12');
  expect(await gainAt(plugin, 1000)).toBeCloseTo(12, 1);
  await expect(plugin.getByText('— dB', { exact: true })).toBeVisible();

  await toggle.click();
  await expect(plugin.parameter('Auto Gain')).toHaveNormalizedValue(1);
  const matched = await gainAt(plugin, 1000);
  expect(matched).toBeLessThan(11);
  // The reading is what the processor took off.
  const reading = `−${(12 - matched).toFixed(1)} dB`;
  await expect(plugin.getByText(reading, { exact: true })).toBeVisible();

  await enter(plugin, 'Output gain', '-6');
  expect(await gainAt(plugin, 1000)).toBeCloseTo(matched - 6, 1);
  await expect(plugin.getByText(reading, { exact: true })).toBeVisible();

  await plugin.parameter('Auto Gain').set({ plain: 0 });
  await expect(toggle).not.toBeChecked();
  expect(await gainAt(plugin, 1000)).toBeCloseTo(6, 1);
  expect((await plugin.parameter('Output gain').get()).plain).toBeCloseTo(-6, 3);
});

test('delta plays what the EQ changes, ends as the editor closes, and is not saved', async () => {
  const plugin = await open();
  const delta = plugin.getByRole('togglebutton', { name: 'Delta Listening', exact: true });
  const badge = plugin.getByText('DELTA LISTENING', { exact: true });
  await plugin.getByRole('button', { name: 'Add band', exact: true }).click();
  await enter(plugin, 'Gain', '12');
  expect(await gainAt(plugin, 1000)).toBeCloseTo(12, 1);

  await delta.click();
  await expect(delta).toBeChecked();
  await expect(badge).toBeVisible();
  const difference = 20 * Math.log10(10 ** (12 / 20) - 1);
  expect(await gainAt(plugin, 1000)).toBeCloseTo(difference, 1);

  // The host's bypass comes first, and leaves delta on.
  await plugin.parameter('Bypass').set({ plain: 1 });
  expect(await gainAt(plugin, 1000)).toBeCloseTo(0, 1);
  await expect(badge).toBeHidden();
  await plugin.parameter('Bypass').set({ plain: 0 });
  expect(await gainAt(plugin, 1000)).toBeCloseTo(difference, 1);
  await expect(badge).toBeVisible();

  await plugin.host.closeEditor();
  expect(await gainAt(plugin, 1000)).toBeCloseTo(12, 1);
  await plugin.openEditor();
  await expect(delta).not.toBeChecked();
  await delta.click();
  await expect(delta).toBeChecked();

  // Into the same instance, then into a new one.
  const state = await plugin.host.getState();
  expect(new TextDecoder().decode(state.component)).not.toMatch(/delta/i);
  await plugin.host.setState(state);
  await expect(delta).not.toBeChecked();
  expect(await gainAt(plugin, 1000)).toBeCloseTo(12, 1);
  await delta.click();
  await expect(delta).toBeChecked();
  await plugin.host.recreate();
  await plugin.host.setState(state);
  await plugin.openEditor();
  await expect(delta).not.toBeChecked();
  expect(await gainAt(plugin, 1000)).toBeCloseTo(12, 1);
});

test('an audition pauses delta, and loading a preset ends it', async () => {
  const plugin = await open();
  const delta = plugin.getByRole('togglebutton', { name: 'Delta Listening', exact: true });
  const audition = async () => {
    await plugin.getByRole('button', { name: 'Open preset browser', exact: true }).click();
    await plugin.getByRole('option', { name: 'Rumble Cleanup', exact: true }).click();
    await expect(
      plugin.getByRole('text', {
        name: 'Playing Rumble Cleanup · nothing changes until you press Load',
        exact: true,
      }),
    ).toBeVisible();
  };
  await delta.click();
  expect(await gainAt(plugin, 1000)).toBeLessThan(-100);
  await audition();
  expect(Math.abs(await gainAt(plugin, 1000))).toBeLessThan(0.2);
  await plugin.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(delta).toBeChecked();
  expect(await gainAt(plugin, 1000)).toBeLessThan(-100);

  await audition();
  await plugin.getByRole('button', { name: 'Load', exact: true }).click();
  await expect(delta).not.toBeChecked();
  expect(Math.abs(await gainAt(plugin, 1000))).toBeLessThan(0.2);
});

test('delta with a solo plays what that band changes', async () => {
  const plugin = await open();
  const delta = plugin.getByRole('togglebutton', { name: 'Delta Listening', exact: true });
  const solo = plugin.getByRole('togglebutton', { name: 'Solo band', exact: true });
  await plugin.parameter('Band 1 active').set({ plain: 1 });
  await plugin.parameter('Band 1 gain').set({ plain: 6 });
  await plugin.getByRole('button', { name: 'Add band', exact: true }).click();
  await enter(plugin, 'Gain', '12');
  const change = (from: number, to: number) => 20 * Math.log10(10 ** (to / 20) - 10 ** (from / 20));

  await delta.click();
  expect(await gainAt(plugin, 1000)).toBeCloseTo(change(0, 18), 1);
  await solo.click();
  await expect(delta).toBeChecked();
  await expect(plugin.getByText('DELTA · BAND 2', { exact: true })).toBeVisible();
  expect(await gainAt(plugin, 1000)).toBeCloseTo(change(6, 18), 1);
  await delta.click();
  await expect(solo).toBeChecked();
  expect(await gainAt(plugin, 1000)).toBeCloseTo(0, 1);

  await delta.click();
  await plugin.host.closeEditor();
  expect(await gainAt(plugin, 1000)).toBeCloseTo(18, 1);
});
