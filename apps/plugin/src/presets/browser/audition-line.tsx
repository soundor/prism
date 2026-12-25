import { textStyle, useTheme } from '@soundor/components/theme';
import { Text, View } from '@soundor/react';

import type { useSelectedPreset } from '../library';

export interface AuditionLineText {
  /** The auditioned preset's name, set apart and shortened when long. */
  name: string | null;
  /** What comes before the name, or all of the line without one. */
  before: string;
  after: string;
}

/** What is heard now, and what that means for the user's own settings. */
export function auditionLine({
  bypassed,
  playing,
  waiting,
  current,
}: {
  bypassed: boolean;
  /** The name of the preset that plays, or null for the plugin's own settings. */
  playing: string | null;
  /** Audition is on, with no preset selected to play. */
  waiting: boolean;
  current: ReturnType<typeof useSelectedPreset>;
}): AuditionLineText {
  const line = (before: string) => ({ before, name: null, after: '' });
  if (bypassed) return line('Bypass is on, so you won’t hear a difference between presets');
  if (playing !== null) {
    return {
      before: 'Playing ',
      name: playing,
      after: current.modified
        ? ' · your edits are kept until you press Load'
        : ' · nothing changes until you press Load',
    };
  }
  const own = 'Playing your settings · ';
  if (waiting) return line(`${own}move to a preset to hear it`);
  if (current.source === null) return line(`${own}not saved as a preset`);
  return line(`${own}${current.modified ? 'edited from' : 'same as'} ${current.name}`);
}

export const lineText = ({ before, name, after }: AuditionLineText) =>
  `${before}${name ?? ''}${after}`;

/** The line beside the Audition switch. */
export function AuditionLine({ line }: { line: AuditionLineText }) {
  const theme = useTheme();
  const text = lineText(line);
  const caption = textStyle(theme, 'caption', theme.color.textSecondary);
  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={text}
      style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center' }}
    >
      <Text
        numberOfLines={1}
        ellipsizeMode="tail"
        style={[caption, line.name === null ? { flexShrink: 1, minWidth: 0 } : { flexShrink: 0 }]}
      >
        {/* A plain space at a text's end is not drawn. */}
        {line.before.replace(/ $/, '\u00a0')}
      </Text>
      {line.name !== null && (
        <>
          <Text
            numberOfLines={1}
            ellipsizeMode="tail"
            style={[
              textStyle(theme, 'caption', theme.color.text),
              { maxWidth: 160, flexShrink: 1, minWidth: 0, fontWeight: 700 },
            ]}
          >
            {line.name}
          </Text>
          <Text numberOfLines={1} style={[caption, { flexShrink: 0 }]}>
            {line.after}
          </Text>
        </>
      )}
    </View>
  );
}
