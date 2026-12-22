import type { Preset } from 'soundor:presets';
import { expect, test } from 'vitest';

import { nameIssue, uniqueName } from '../names';

const preset = (source: 'factory' | 'user', name: string): Preset => ({
  ref: { source, id: name },
  name,
  metadata: {},
});
const list = [preset('factory', 'Init'), preset('user', 'Warm'), preset('user', 'Warm 2')];

test('suggests a name no preset has', () => {
  expect(uniqueName('Cold', list)).toBe('Cold');
  expect(uniqueName('warm', list)).toBe('warm 3');
});

test('refuses empty, long and factory names, and warns of a user one', () => {
  expect(nameIssue('Cold', list)).toBeNull();
  expect(nameIssue('  ', list)?.kind).toBe('error');
  expect(nameIssue('x'.repeat(129), list)?.kind).toBe('error');
  expect(nameIssue(' init ', list)?.kind).toBe('error');
  expect(nameIssue('WARM', list)).toMatchObject({
    kind: 'replaces',
    ref: { source: 'user', id: 'Warm' },
  });
});
