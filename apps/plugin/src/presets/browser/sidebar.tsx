import { Button, Divider, SelectableList } from '@soundor/components';
import { textStyle, useTheme } from '@soundor/components/theme';
import {
  Download,
  FolderOpen,
  List,
  Lock,
  Save,
  Star,
  User,
  type IconComponent,
  type StrokeIconProps,
} from '@soundor/icons/lucide';
import { Text, View } from '@soundor/react';
import { useMemo } from 'react';
import { environment } from 'soundor:host';

import { importLabel } from '../files';
import { libraryNames, type LibraryId } from './filter';

const WIDTH = 176;
const LIBRARIES = ['all', 'factory', 'user', 'favorites'] as const satisfies readonly LibraryId[];
const icons: Record<LibraryId, IconComponent<StrokeIconProps>> = {
  all: List,
  factory: Lock,
  user: User,
  favorites: Star,
};

/** Which presets to list, and what to do with the library as a whole. */
export function Sidebar({
  library,
  counts,
  onLibrary,
  onSaveAs,
  onImport,
  onReveal,
}: {
  library: LibraryId;
  counts: Record<LibraryId, number>;
  onLibrary: (library: LibraryId) => void;
  onSaveAs: () => void;
  onImport: () => void;
  onReveal: () => void;
}) {
  const theme = useTheme();
  const c = theme.color;
  const { all, factory, user, favorites } = counts;
  const items = useMemo(() => {
    const count = { all, factory, user, favorites };
    return LIBRARIES.map((id) => ({
      id,
      label: libraryNames[id],
      description: String(count[id]),
    }));
  }, [all, factory, user, favorites]);
  return (
    <View
      style={{
        width: WIDTH,
        flexShrink: 0,
        paddingTop: 12,
        paddingBottom: 10,
        paddingHorizontal: 8,
        backgroundColor: c.background,
        borderRightWidth: theme.size.borderHairline,
        borderColor: c.divider,
      }}
    >
      <Text style={[textStyle(theme, 'section'), { paddingHorizontal: 8, paddingBottom: 8 }]}>
        LIBRARY
      </Text>
      <SelectableList<LibraryId>
        accessibilityLabel="Library"
        selectionFollowsFocus
        items={items}
        selectedIds={[library]}
        onSelectionChange={([id]) => id && onLibrary(id)}
        styles={{
          root: { gap: 2 },
          item: ({ selected, hovered }) => ({
            height: 28,
            padding: 0,
            paddingHorizontal: 8,
            borderWidth: 0,
            borderRadius: theme.radius.radiusMd,
            backgroundColor: selected ? c.selected : hovered ? c.surface : 'transparent',
          }),
        }}
        renderItem={(item, { selected }) => {
          const Icon = icons[item.id];
          const color = selected ? c.selectedForeground : c.text;
          return (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Icon size={14} color={color} strokeWidth={1.75} />
              <Text
                accessible={false}
                style={[
                  textStyle(theme, 'body', color),
                  { flex: 1, fontWeight: selected ? 'bold' : 'normal' },
                ]}
              >
                {item.label}
              </Text>
              <Text accessible={false} style={{ fontFamily: theme.font.mono, fontSize: 10, color }}>
                {item.description}
              </Text>
            </View>
          );
        }}
      />
      <View style={{ flex: 1 }} />
      <Divider orientation="horizontal" length={WIDTH - 24} style={{ margin: 4 }} />
      <SideButton icon={Save} label="Save current as…" onPress={onSaveAs} />
      <SideButton icon={Download} label={importLabel} onPress={onImport} />
      {environment.format !== 'web' && (
        <SideButton icon={FolderOpen} label="Open presets folder" onPress={onReveal} />
      )}
    </View>
  );
}

function SideButton({
  icon: Icon,
  label,
  onPress,
}: {
  icon: IconComponent<StrokeIconProps>;
  label: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Button
      variant="ghost"
      onPress={onPress}
      renderLeadingIcon={() => (
        <Icon size={14} color={theme.color.textSecondary} strokeWidth={1.75} />
      )}
      styles={{
        root: { height: 28, paddingHorizontal: 8, justifyContent: 'flex-start' },
        label: { fontWeight: 'normal', letterSpacing: 0 },
      }}
    >
      {label}
    </Button>
  );
}
