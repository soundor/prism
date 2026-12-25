import { Button, Tooltip } from '@soundor/components';
import { useTheme } from '@soundor/components/theme';
import { useStateValue } from '@soundor/react';
import { Headphones, Power, Trash } from '@soundor/icons/lucide';
import { state } from 'soundor:state';

import { IconToggle } from '../app/icon-toggle';
import { getSelection } from '../bands/selection';
import { deleteBands, setBandsField, toggleSolo } from '../bands/edit';

/** The selected slots, read when a button is pressed. */
const selectedNow = () => getSelection().map((band) => band.slot);

/**
 * Band on, solo and delete, for the selected bands. Only a single selected
 * band has a `slot` and can be soloed.
 */
export function Actions({
  on,
  slot,
  count,
}: {
  on: boolean | 'mixed';
  slot: number | null;
  count: number;
}) {
  const theme = useTheme();
  const soloBand = useStateValue(state.soloBand);
  const delta = useStateValue(state.deltaListening);
  const canSolo = slot !== null && on === true;
  const several = count > 1;
  const deleteLabel = several ? `Delete ${count} bands` : 'Delete band';

  return (
    <>
      <IconToggle
        icon={Power}
        label={several ? 'Bands on' : 'Band on'}
        tip={
          on === true
            ? 'Bypass (the band stays in place)'
            : on === 'mixed'
              ? 'Mixed: press to turn all on'
              : 'Turn on'
        }
        checked={on}
        color={theme.color.accent}
        onPress={() =>
          setBandsField(
            selectedNow(),
            'enabled',
            on !== true,
            on === true ? 'Bypass band' : 'Turn band on',
          )
        }
      />
      <IconToggle
        icon={Headphones}
        label="Solo band"
        tip={
          slot === null
            ? 'Solo works on one band'
            : canSolo
              ? delta
                ? 'Solo: hear what this band changes'
                : 'Solo: hear this band alone'
              : 'Turn the band on to solo it'
        }
        checked={canSolo && slot === soloBand}
        disabled={!canSolo}
        color={theme.color.displayWarning}
        onPress={() => {
          const slots = selectedNow();
          if (slots.length === 1) toggleSolo(slots[0]!);
        }}
      />
      <Tooltip content={deleteLabel}>
        <Button
          size="md"
          variant="ghost"
          accessibilityLabel={deleteLabel}
          styles={DELETE_STYLES}
          onPress={() => deleteBands(selectedNow())}
          renderLeadingIcon={() => (
            <Trash size={14} color={theme.color.textSecondary} strokeWidth={1.75} />
          )}
        />
      </Tooltip>
    </>
  );
}

const DELETE_STYLES = {
  root: { width: 30, paddingHorizontal: 0, justifyContent: 'center' },
} as const;
