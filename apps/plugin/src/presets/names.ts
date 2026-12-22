import type { Preset, PresetRef } from 'soundor:presets';

/** The longest name Soundor takes. */
const MAX_LENGTH = 128;

const key = (name: string) => name.trim().toLowerCase();

/** `base`, or with the first number that no preset's name has: "Warm copy 2". */
export function uniqueName(base: string, list: readonly Preset[]): string {
  const taken = new Set(list.map((preset) => key(preset.name)));
  let name = base;
  for (let i = 2; taken.has(key(name)); i++) name = `${base} ${i}`;
  return name;
}

/** Why a new preset can't have the name, or the user preset it would replace. */
export type NameIssue =
  | { kind: 'error'; message: string }
  | { kind: 'replaces'; message: string; ref: PresetRef; name: string };

export function nameIssue(name: string, list: readonly Preset[]): NameIssue | null {
  if (!name.trim()) return { kind: 'error', message: 'Enter a name for the preset.' };
  if (name.trim().length > MAX_LENGTH) {
    return { kind: 'error', message: `Use at most ${MAX_LENGTH} characters.` };
  }
  const same = list.filter((preset) => key(preset.name) === key(name));
  if (same.some((preset) => preset.ref.source === 'factory')) {
    return {
      kind: 'error',
      message: 'A factory preset already has this name.',
    };
  }
  const user = same[0];
  return user
    ? {
        kind: 'replaces',
        message: 'A user preset already has this name. Saving replaces it.',
        ref: user.ref,
        name: user.name,
      }
    : null;
}
