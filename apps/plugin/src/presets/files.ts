import { openFiles, saveFile, type OpenedFile } from 'soundor:fs';
import { environment } from 'soundor:host';
import { presets, type PresetRef } from 'soundor:presets';

import { PRESET_EXTENSION } from './extension';
import type { Failure } from './failure-dialog';
import { errorMessage } from './library';
import { uniqueName } from './names';

// A browser has no save window: the file is downloaded.
const web = environment.format === 'web';
export const exportLabel = web ? 'Download preset file' : 'Export…';
export const importLabel = web ? 'Import from file…' : 'Import…';

/** Far more than any preset takes, and little enough to read at once. */
const MAX_SIZE = 1024 * 1024;
const MAX_LISTED = 5;

/** Saves the preset, as it is stored, where the user chooses. */
export async function exportPreset(ref: PresetRef): Promise<void> {
  const { fileName, text } = presets.export(ref);
  await saveFile({ name: fileName, data: text });
}

/** Adds the preset under its name, numbered if any preset, factory ones too, has it. */
async function importPreset(file: OpenedFile): Promise<PresetRef> {
  if (file.size > MAX_SIZE) throw new Error('This is not a preset file');
  const text = await file.text();
  let preset: unknown;
  try {
    preset = JSON.parse(text);
  } catch {
    throw new Error('This is not a preset file');
  }
  const name = (preset as { name?: unknown } | null)?.name;
  return presets.import(
    typeof name === 'string'
      ? JSON.stringify({ ...(preset as object), name: uniqueName(name, presets.list()) })
      : text,
  );
}

export interface Imported {
  /** The last preset added. */
  ref: PresetRef | null;
  /** What to tell the user about the files that were not. */
  failure: Failure | null;
}

/** Adds the preset files the user picks; one that fails does not stop the others. */
export async function importPresets(): Promise<Imported> {
  let files: readonly OpenedFile[] | null;
  try {
    files = await openFiles({ types: [PRESET_EXTENSION], multiple: true });
  } catch (error) {
    return {
      ref: null,
      failure: {
        title: 'The presets could not be imported',
        message:
          error instanceof TypeError
            ? `Choose only preset files, which end in ${PRESET_EXTENSION}.`
            : errorMessage(error),
      },
    };
  }
  let ref: PresetRef | null = null;
  const problems: string[] = [];
  // One at a time, so that each name is numbered after the ones before it.
  for (const file of files ?? []) {
    try {
      ref = await importPreset(file);
    } catch (error) {
      problems.push(`${file.name}: ${errorMessage(error)}`);
    }
  }
  return { ref, failure: problems.length > 0 ? importFailure(problems, files!.length) : null };
}

function importFailure(problems: readonly string[], total: number): Failure {
  const more = problems.length - MAX_LISTED;
  return {
    title:
      total === 1
        ? 'The preset could not be imported'
        : `${problems.length} of ${total} presets could not be imported`,
    message: [...problems.slice(0, MAX_LISTED), ...(more > 0 ? [`and ${more} more`] : [])].join(
      '\n',
    ),
  };
}
