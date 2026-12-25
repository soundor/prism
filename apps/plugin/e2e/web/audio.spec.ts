/// <reference lib="dom" />

import { readFile } from 'node:fs/promises';

import { expect, test, type Page } from '@playwright/test';

// What you hear, through the processor: each test plays a source and reads
// the output meter, which the processor publishes from the audio it put out.

test.use({ viewport: { width: 1600, height: 1100 } });

/** The 1 kHz test tone peaks here: a sine at 0.25. */
const TONE_DBFS = -12;

const host = (page: Page) => page.getByRole('toolbar', { name: 'Host' });
const header = (page: Page) => page.getByRole('toolbar', { name: 'Prism', exact: true });

/** The left channel's output level, in dBFS. */
async function level(page: Page) {
  // A modal hides the background meter from assistive technology while it still measures audio.
  const meter = page.getByRole('progressbar', { name: 'Output level, left', includeHidden: true });
  return Number(await meter.getAttribute('aria-valuenow'));
}

/** Waits for the output level to settle within `tolerance` dB of `dbfs`. */
async function expectLevel(page: Page, dbfs: number, tolerance = 0.3) {
  await expect
    .poll(async () => Math.abs((await level(page)) - dbfs), { timeout: 5000 })
    .toBeLessThan(tolerance);
}

/** Picks `input` in the host's settings, closes them and presses Play. */
async function play(page: Page, input: string) {
  const settings = host(page).getByRole('button', { name: 'Host settings' });
  await settings.click();
  await page
    .getByRole('complementary', { name: 'Host settings' })
    .getByRole('combobox', { name: 'Input' })
    .selectOption({ label: input });
  await settings.click();
  const start = host(page).getByRole('button', { name: 'Play', exact: true });
  if (await start.isVisible()) await start.click();
}

/** Types `value` into the field named `name`, as a double-click opens it. */
async function enter(page: Page, name: string, value: string) {
  await page.getByRole('slider', { name, exact: true }).dblclick();
  const entry = page.locator('input:focus');
  await entry.fill(value);
  await entry.press('Enter');
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(header(page).getByRole('img', { name: 'Soundor Prism' })).toBeVisible();
});

for (const input of ['Synth loop', 'Drum loop', 'Pink noise', 'Sine sweep', '1 kHz sine']) {
  test(`the ${input.toLowerCase()} plays through the processor`, async ({ page }) => {
    await play(page, input);
    await expect.poll(() => level(page), { timeout: 5000 }).toBeGreaterThan(-30);
  });
}

test('a band boosted in the editor raises the level, and bypass takes the boost away', async ({
  page,
}) => {
  await play(page, '1 kHz sine');
  await expectLevel(page, TONE_DBFS);

  // Add puts a bell at 1 kHz, flat until its gain moves.
  await page.getByRole('button', { name: 'Add band' }).click();
  await expectLevel(page, TONE_DBFS);
  await enter(page, 'Gain', '6');
  await expectLevel(page, TONE_DBFS + 6);

  const bypass = header(page).getByRole('button', { name: 'Global bypass' });
  await bypass.click();
  await expectLevel(page, TONE_DBFS);
  await bypass.click();
  await expectLevel(page, TONE_DBFS + 6);

  // The band's own switch, in the inspector.
  await page.getByLabel('Band on', { exact: true }).click();
  await expectLevel(page, TONE_DBFS);
});

test('a dynamic band turns the level down past its threshold, by its ratio and no further than its range', async ({
  page,
}) => {
  await play(page, '1 kHz sine');
  await page.getByRole('button', { name: 'Add band' }).click();
  await page.getByLabel('Dynamics', { exact: true }).click();
  await enter(page, 'Dynamic range', '-12');
  await enter(page, 'Threshold', '-22');
  // 10 dB over the threshold, 2:1.
  await expectLevel(page, TONE_DBFS - 5);
  await expect(page.getByLabel(/^Dynamic: −(4\.9|5\.[01]) dB$/)).toBeVisible();
  await enter(page, 'Dynamic range', '3');
  await expectLevel(page, TONE_DBFS + 3);
  await expect(page.getByLabel('At limit: +3.0 dB')).toBeVisible();
  await enter(page, 'Threshold', '-6');
  await expectLevel(page, TONE_DBFS);
});

test('output gain changes the level', async ({ page }) => {
  await play(page, '1 kHz sine');
  await expectLevel(page, TONE_DBFS);
  await enter(page, 'Output gain', '-6');
  await expectLevel(page, TONE_DBFS - 6);
  await enter(page, 'Input gain', '3');
  await expectLevel(page, TONE_DBFS - 3);
});

test('Auto Gain takes back what a band adds, and shows how much', async ({ page }) => {
  await play(page, '1 kHz sine');
  await page.getByRole('button', { name: 'Add band' }).click();
  await enter(page, 'Gain', '12');
  await expectLevel(page, TONE_DBFS + 12);

  const toggle = page.getByRole('button', { name: 'Auto Gain', exact: true });
  await expect(page.getByLabel('Auto Gain compensation: off')).toBeVisible();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  const reading = page.getByLabel(/^Auto Gain compensation: −\d/);
  await expect(reading).toBeVisible();
  const shown = (await reading.getAttribute('aria-label'))!;
  const compensation = -Number(/−([\d.]+) dB/.exec(shown)![1]);
  expect(compensation).toBeLessThan(-1);
  await expectLevel(page, TONE_DBFS + 12 + compensation);

  await enter(page, 'Output gain', '-6');
  await expectLevel(page, TONE_DBFS + 6 + compensation);
  await toggle.click();
  await expectLevel(page, TONE_DBFS + 6);
});

test('A and B each keep what they do to the audio', async ({ page }) => {
  await play(page, '1 kHz sine');
  await page.getByRole('button', { name: 'Add band' }).click();
  await enter(page, 'Gain', '-9');
  await expectLevel(page, TONE_DBFS - 9);

  await header(page).getByRole('radio', { name: 'B', exact: true }).click();
  await expectLevel(page, TONE_DBFS);
  await header(page).getByRole('radio', { name: 'A', exact: true }).click();
  await expectLevel(page, TONE_DBFS - 9);
});

test('undo and redo change what you hear', async ({ page }) => {
  await play(page, '1 kHz sine');
  await page.getByRole('button', { name: 'Add band' }).click();
  await enter(page, 'Gain', '6');
  await expectLevel(page, TONE_DBFS + 6);

  await header(page).getByRole('button', { name: 'Undo', exact: true }).click();
  await expectLevel(page, TONE_DBFS);
  await header(page).getByRole('button', { name: 'Redo', exact: true }).click();
  await expectLevel(page, TONE_DBFS + 6);
});

test('delta plays and meters only what the EQ changes', async ({ page }) => {
  await play(page, '1 kHz sine');
  await page.getByRole('button', { name: 'Add band' }).click();
  await enter(page, 'Gain', '12');
  await expectLevel(page, TONE_DBFS + 12);

  const delta = header(page).getByRole('button', { name: 'Delta Listening', exact: true });
  await expect(delta).toHaveAttribute('aria-pressed', 'false');
  await delta.focus();
  await delta.press('Space');
  await expect(delta).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('DELTA LISTENING', { exact: true })).toBeVisible();
  const difference = 20 * Math.log10(10 ** (12 / 20) - 1);
  await expectLevel(page, TONE_DBFS + difference);
  await enter(page, 'Output gain', '-6');
  await expectLevel(page, TONE_DBFS + difference - 6);
  // Flat, the EQ changes nothing: the meter falls to its floor.
  await enter(page, 'Gain', '0');
  await expect.poll(() => level(page), { timeout: 5000 }).toBeLessThanOrEqual(-60);

  const bypass = header(page).getByRole('button', { name: 'Global bypass' });
  await bypass.click();
  await expectLevel(page, TONE_DBFS);
  await expect(page.getByText('DELTA LISTENING', { exact: true })).toBeHidden();
  await bypass.click();
  await delta.click();
  await expectLevel(page, TONE_DBFS - 6);

  // Switching A/B ends it.
  await delta.click();
  await expect(delta).toHaveAttribute('aria-pressed', 'true');
  await header(page).getByRole('radio', { name: 'B', exact: true }).click();
  await expect(delta).toHaveAttribute('aria-pressed', 'false');
  await expectLevel(page, TONE_DBFS);
  await page.getByRole('button', { name: 'Add band' }).click();
  await delta.click();
  // Of two bands, a solo leaves what its own changes: 6 dB more, then 12 dB on top.
  await enter(page, 'Gain', '6');
  await page.getByRole('button', { name: 'Add band' }).click();
  await enter(page, 'Gain', '12');
  const change = (from: number, to: number) =>
    TONE_DBFS + 20 * Math.log10(10 ** (to / 20) - 10 ** (from / 20));
  await expectLevel(page, change(0, 18));
  await page.getByLabel('Solo band', { exact: true }).click();
  await expect(delta).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('DELTA · BAND 2', { exact: true })).toBeVisible();
  await expectLevel(page, change(6, 18));
});

test('audition changes the measured audio while the committed EQ stays in the editor', async ({
  page,
}) => {
  await play(page, '1 kHz sine');
  await page.getByRole('button', { name: 'Add band' }).click();
  await enter(page, 'Gain', '6');
  await expectLevel(page, TONE_DBFS + 6);
  await header(page).getByRole('button', { name: 'Open preset browser' }).click();
  const browser = page.getByRole('dialog', { name: 'Presets' });
  await browser.getByRole('option', { name: 'Rumble Cleanup' }).click();
  await expect(
    browser.getByLabel('Playing Rumble Cleanup · your edits are kept until you press Load'),
  ).toBeVisible();
  await expectLevel(page, TONE_DBFS);
  await expect(page.getByText('1/24', { exact: true })).toBeAttached();
  await browser.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expectLevel(page, TONE_DBFS + 6);

  await header(page).getByRole('button', { name: 'Global bypass' }).click();
  await header(page).getByRole('button', { name: 'Open preset browser' }).click();
  await browser.getByRole('option', { name: 'Rumble Cleanup' }).click();
  await expect(
    browser.getByLabel('Bypass is on, so you won’t hear a difference between presets'),
  ).toBeVisible();
  await expect(
    browser.getByLabel('Playing Rumble Cleanup · your edits are kept until you press Load'),
  ).toBeHidden();
  await expectLevel(page, TONE_DBFS);
});

test('the browser migrates an interrupted legacy audition before playing the project', async ({
  page,
}) => {
  const legacy = await readFile(
    new URL('../../lib/tests/fixtures/v1-audition.json', import.meta.url),
    'utf8',
  );
  // Seed the project record written by Soundor Web 0.26 and earlier.
  await page.evaluate(async (document) => {
    await new Promise<void>((resolve, reject) => {
      const open = indexedDB.open('soundor/dev.soundor.prism', 2);
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const transaction = db.transaction('storage', 'readwrite');
        transaction.objectStore('storage').put(document, 'soundor:snapshot:v1');
        transaction.oncomplete = () => {
          db.close();
          resolve();
        };
        transaction.onabort = () => {
          db.close();
          reject(transaction.error);
        };
      };
    });
  }, legacy);
  await page.reload();
  await expect(header(page).getByRole('radio', { name: 'B', exact: true })).toBeChecked();
  await play(page, '1 kHz sine');
  await expectLevel(page, TONE_DBFS + 4);
  await header(page).getByRole('radio', { name: 'A', exact: true }).click();
  await expectLevel(page, TONE_DBFS + 3);
});
