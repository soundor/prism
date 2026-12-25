import {
  AlertDialog,
  Button,
  Dialog,
  EmptyState,
  TextField,
  Toggle,
  type SelectableListHandle,
} from '@soundor/components';
import { textStyle, useTheme } from '@soundor/components/theme';
import { List, Search, Star, User } from '@soundor/icons/lucide';
import { Text, View, useAudition, useParameter } from '@soundor/react';
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { environment } from 'soundor:host';
import { parameters } from 'soundor:parameters';
import { presets, type Preset, type PresetRef } from 'soundor:presets';

import { FailureDialog, type Failure } from '../failure-dialog';
import { exportPreset, importLabel, importPresets } from '../files';
import { loadFavorites, moveFavorite, presetKey, setFavorite, useFavorites } from '../favorites';
import {
  errorMessage,
  loadPreset,
  revertPreset,
  samePreset,
  usePresetList,
  useSelectedPreset,
} from '../library';
import { uniqueName } from '../names';
import { SaveAsDialog } from '../save-as-dialog';
import { PresetDetails } from './details';
import { filterPresets, libraryNames, type LibraryId } from './filter';
import { browserOpen, useBrowserOpen } from './open';
import { loadLabels, type LoadState, type PresetAction } from './preset-actions';
import { PresetList } from './preset-list';
import { RenameDialog } from './rename-dialog';
import { Sidebar } from './sidebar';

/** At once: the dialog's content stays mounted while it fades. */
function close() {
  presets.audition.stop();
  browserOpen.set(false);
}

/** Every preset, to look through, hear, load and keep in order. */
export function PresetBrowser() {
  const list = useRef<SelectableListHandle<string>>(null);
  return (
    <Dialog open={useBrowserOpen()} onOpenChange={(open) => !open && close()}>
      <Dialog.Content size="lg" body="fill" initialFocus={list}>
        <Dialog.Title>Presets</Dialog.Title>
        <Dialog.Close accessibilityLabel="Close preset browser" />
        <Contents listRef={list} />
      </Dialog.Content>
    </Dialog>
  );
}

type Question = { kind: 'rename' | 'delete' | 'overwrite'; preset: Preset } | { kind: 'saveAs' };

/** Mounted while the browser is open, so each opening starts afresh. */
function Contents({ listRef }: { listRef: RefObject<SelectableListHandle<string> | null> }) {
  const theme = useTheme();
  const { factory, user } = usePresetList();
  const all = useMemo(() => [...factory, ...user], [factory, user]);
  const favorites = useFavorites();
  const current = useSelectedPreset();

  const [library, setLibrary] = useState<LibraryId>('all');
  const [query, setQuery] = useState('');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [question, setQuestion] = useState<Question | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const playing = useAudition(presets);
  const bypassed = useParameter(parameters.bypass);
  // The switch can wait for a selection when there is nothing to preview yet.
  const [previewOnSelect, setPreviewOnSelect] = useState(true);

  const visible = useMemo(
    () => filterPresets(all, library, query, favorites),
    [all, library, query, favorites],
  );
  const selected = visible.find((preset) => presetKey(preset.ref) === selectedKey) ?? null;
  const loadStateOf = (preset: Preset): LoadState =>
    !samePreset(preset.ref, current.ref) ? 'other' : current.modified ? 'edited' : 'loaded';
  const loadState = selected ? loadStateOf(selected) : 'other';

  useEffect(() => void loadFavorites(), []);

  const stopAudition = () => {
    presets.audition.stop();
    setPreviewOnSelect(false);
  };

  const preview = (preset: Preset | null) => {
    if (!preset || samePreset(preset.ref, current.ref)) {
      presets.audition.stop();
      setPreviewOnSelect(true);
      return;
    }
    try {
      if (!samePreset(preset.ref, presets.audition.get()?.ref ?? null)) {
        presets.audition.start(preset.ref);
      }
      setPreviewOnSelect(false);
    } catch (error) {
      setFailure({ title: 'The preset could not be auditioned', message: errorMessage(error) });
    }
  };

  const select = (key: string | null, preset: Preset | null) => {
    setSelectedKey(key);
    if (previewOnSelect || presets.audition.get()) preview(preset);
  };

  // A preset to focus once the list shows it: one just made, renamed or next
  // to one deleted, after the dialog that did it has given focus back.
  const wanted = useRef<string | null>(null);
  useEffect(() => {
    if (wanted.current !== null && listRef.current?.focus(wanted.current)) wanted.current = null;
  });

  /** Filters the list while keeping the user's selection when it is visible. */
  const show = (nextLibrary: LibraryId, nextQuery: string) => {
    const next = filterPresets(all, nextLibrary, nextQuery, favorites);
    const chosen = next.find((preset) => presetKey(preset.ref) === selectedKey);
    setLibrary(nextLibrary);
    setQuery(nextQuery);
    if (!chosen && selected && presets.audition.get()) preview(null);
    if (chosen && !selected && nextLibrary !== library && previewOnSelect) preview(chosen);
  };
  const reveal = (ref: PresetRef) => {
    if (library === 'factory' || library === 'favorites') setLibrary('user');
    setQuery('');
    setSelectedKey(presetKey(ref));
    wanted.current = presetKey(ref);
  };

  const attempt = async (title: string, work: () => Promise<void>) => {
    try {
      await work();
    } catch (error) {
      setFailure({ title, message: errorMessage(error) });
    }
  };
  const load = (preset: Preset) => {
    const state = loadStateOf(preset);
    try {
      if (state === 'other') loadPreset(preset);
      else if (state === 'edited') revertPreset();
      else presets.audition.stop();
      browserOpen.set(false);
    } catch (error) {
      setFailure({ title: 'The preset could not be loaded', message: errorMessage(error) });
    }
  };
  const duplicate = (preset: Preset) =>
    attempt('The preset could not be duplicated', async () => {
      const file = JSON.parse(presets.export(preset.ref).text) as object;
      const name = uniqueName(`${preset.name} copy`, presets.list());
      reveal(await presets.import(JSON.stringify({ ...file, name })));
    });
  const rename = (preset: Preset, name: string) => {
    setQuestion(null);
    void attempt('The preset could not be renamed', async () => {
      const ref = await presets.rename(preset.ref, name);
      moveFavorite(preset.ref, ref);
      setSelectedKey(presetKey(ref));
      wanted.current = presetKey(ref);
    });
  };
  const remove = (preset: Preset) =>
    attempt('The preset could not be deleted', async () => {
      const at = visible.findIndex((other) => samePreset(other.ref, preset.ref));
      const next = visible[at + 1] ?? visible[at - 1];
      await presets.delete(preset.ref);
      setFavorite(preset.ref, false);
      setSelectedKey(next ? presetKey(next.ref) : null);
      wanted.current = next ? presetKey(next.ref) : null;
    });
  const importFiles = async () => {
    const { ref, failure } = await importPresets();
    if (ref) reveal(ref);
    if (failure) setFailure(failure);
  };
  const overwrite = (preset: Preset) =>
    attempt('The preset could not be saved', async () => {
      await presets.overwrite(preset.ref);
    });

  const onAction = (action: PresetAction, preset: Preset) => {
    if (action === 'load') load(preset);
    else if (action === 'duplicate') void duplicate(preset);
    else if (action === 'export')
      void attempt('The preset could not be exported', () => exportPreset(preset.ref));
    else {
      setQuestion({ kind: action, preset });
    }
  };
  const saveAs = () => setQuestion({ kind: 'saveAs' });

  return (
    <>
      <View style={{ flex: 1, minHeight: 0, flexDirection: 'row' }}>
        <Sidebar
          library={library}
          counts={{
            all: all.length,
            factory: factory.length,
            user: user.length,
            favorites: filterPresets(all, 'favorites', '', favorites).length,
          }}
          onLibrary={(next) => show(next, query)}
          onSaveAs={saveAs}
          onImport={() => void importFiles()}
          onReveal={() =>
            void attempt('The presets folder could not be opened', () => presets.reveal())
          }
        />
        <View style={{ flex: 1, minWidth: 0 }}>
          <View
            style={{
              paddingVertical: 8,
              paddingHorizontal: 10,
              borderBottomWidth: theme.size.borderHairline,
              borderColor: theme.color.divider,
            }}
          >
            <TextField
              accessibilityLabel="Search presets"
              placeholder={
                library === 'all'
                  ? 'Search all presets'
                  : library === 'favorites'
                    ? 'Search favorites'
                    : `Search ${library} presets`
              }
              leadingIcon={Search}
              clearable
              width={420}
              value={query}
              onChange={(text) => show(library, text)}
              onSubmit={() => listRef.current?.focus()}
              onKeyDown={(event) => {
                if (event.key === 'ArrowDown' && listRef.current?.focus()) event.preventDefault();
              }}
            />
          </View>
          {visible.length > 0 ? (
            <View style={{ flex: 1, minHeight: 0, overflowY: 'scroll' }}>
              <View style={{ paddingTop: 6, paddingBottom: 8, paddingHorizontal: 6 }}>
                <PresetList
                  ref={listRef}
                  label={libraryNames[library]}
                  presets={visible}
                  sections={library === 'all' || library === 'favorites'}
                  selected={selected && selectedKey}
                  favorites={favorites}
                  loadStateOf={loadStateOf}
                  onSelect={(key) =>
                    select(key, visible.find((preset) => presetKey(preset.ref) === key) ?? null)
                  }
                  onAction={onAction}
                />
              </View>
            </View>
          ) : (
            <NothingListed
              library={library}
              query={query.trim()}
              elsewhere={filterPresets(all, 'all', query, favorites).length}
              onShow={show}
              onSaveAs={saveAs}
              onImport={() => void importFiles()}
            />
          )}
        </View>
        <PresetDetails
          preset={selected}
          loadState={loadState}
          favorite={selected !== null && favorites.includes(presetKey(selected.ref))}
          onAction={onAction}
        />
      </View>

      <Dialog.Actions>
        <Toggle
          variant="switch"
          style={{ alignSelf: 'center' }}
          label="Audition"
          value={previewOnSelect || playing !== null}
          onChange={(on) => (on ? preview(selected) : stopAudition())}
        />
        <Text
          numberOfLines={1}
          ellipsizeMode="tail"
          style={[
            textStyle(
              theme,
              'caption',
              bypassed ? theme.color.warning : playing ? theme.color.positive : undefined,
            ),
            { flex: 1, minWidth: 0 },
          ]}
        >
          {bypassed
            ? 'Global bypass is on. Audition isn’t audible.'
            : playing
              ? `Auditioning ${playing.name ?? 'preset'}`
              : previewOnSelect
                ? 'Select a preset to hear it'
                : 'Hear each preset as you select it'}
        </Text>
        <Button onPress={close}>{playing ? 'Cancel' : 'Close'}</Button>
        <Button
          variant="accent"
          disabled={!selected || loadState === 'loaded'}
          onPress={() => selected && load(selected)}
          styles={{ root: { minWidth: 86 } }}
        >
          {loadState === 'edited' ? 'Revert' : loadLabels[loadState]}
        </Button>
      </Dialog.Actions>

      <SaveAsDialog
        open={question?.kind === 'saveAs'}
        onClose={() => setQuestion(null)}
        onSaved={reveal}
      />
      <RenameDialog
        preset={question?.kind === 'rename' ? question.preset : null}
        onRename={rename}
        onClose={() => setQuestion(null)}
      />
      <Confirmation
        preset={question?.kind === 'delete' ? question.preset : null}
        verb="Delete"
        onConfirm={(preset) => void remove(preset)}
        onClose={() => setQuestion(null)}
      >
        {`${
          environment.format === 'web'
            ? 'It will be removed from this browser’s storage.'
            : 'Its file will be removed from your presets folder.'
        } This can’t be undone.${
          question?.kind === 'delete' && samePreset(question.preset.ref, current.ref)
            ? ' Your current settings stay as they are.'
            : ''
        }`}
      </Confirmation>
      <Confirmation
        preset={question?.kind === 'overwrite' ? question.preset : null}
        verb="Replace"
        onConfirm={(preset) => void overwrite(preset)}
        onClose={() => setQuestion(null)}
      >
        Its settings will be replaced with the plugin’s current settings. This can’t be undone.
      </Confirmation>
      <FailureDialog failure={failure} onClose={() => setFailure(null)} />
    </>
  );
}

function Confirmation({
  preset,
  verb,
  children,
  onConfirm,
  onClose,
}: {
  preset: Preset | null;
  verb: string;
  children: string;
  onConfirm: (preset: Preset) => void;
  onClose: () => void;
}) {
  return (
    <AlertDialog open={preset !== null} onOpenChange={(open) => !open && onClose()}>
      <AlertDialog.Content>
        <AlertDialog.Title>{`${verb} “${preset?.name}”?`}</AlertDialog.Title>
        <AlertDialog.Description>{children}</AlertDialog.Description>
        <AlertDialog.Actions>
          <AlertDialog.Cancel />
          <AlertDialog.Action variant="danger" onPress={() => preset && onConfirm(preset)}>
            {verb}
          </AlertDialog.Action>
        </AlertDialog.Actions>
      </AlertDialog.Content>
    </AlertDialog>
  );
}

/** Why the list is empty, and a way on. */
function NothingListed({
  library,
  query,
  elsewhere,
  onShow,
  onSaveAs,
  onImport,
}: {
  library: LibraryId;
  query: string;
  /** How many presets of any library match the search. */
  elsewhere: number;
  onShow: (library: LibraryId, query: string) => void;
  onSaveAs: () => void;
  onImport: () => void;
}) {
  if (query && library !== 'all' && elsewhere > 0) {
    return (
      <EmptyState
        icon={Search}
        title={`No matches in ${libraryNames[library]}`}
        description={`${elsewhere} ${elsewhere === 1 ? 'preset' : 'presets'} in other libraries match “${query}”.`}
      >
        <Button onPress={() => onShow('all', query)}>Search all presets</Button>
        <Button variant="ghost" onPress={() => onShow(library, '')}>
          Clear search
        </Button>
      </EmptyState>
    );
  }
  if (query) {
    return (
      <EmptyState
        icon={Search}
        title={`No presets match “${query}”`}
        description="Check the spelling, or search for part of a name."
      >
        <Button onPress={() => onShow(library, '')}>Clear search</Button>
      </EmptyState>
    );
  }
  if (library === 'favorites') {
    return (
      <EmptyState
        icon={Star}
        title="No favorites yet"
        description="Star any preset to keep it here and at the top of the preset menu."
      >
        <Button onPress={() => onShow('all', '')}>Browse all presets</Button>
      </EmptyState>
    );
  }
  return (
    <EmptyState
      icon={library === 'user' ? User : List}
      title={library === 'user' ? 'No user presets yet' : 'No presets'}
      description="Save the current settings to start your own library, or import preset files you’ve exported before."
    >
      <Button onPress={onSaveAs}>Save current settings…</Button>
      <Button variant="ghost" onPress={onImport}>
        {importLabel}
      </Button>
    </EmptyState>
  );
}
