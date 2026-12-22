import { Toggle, Tooltip, type ToggleProps } from '@soundor/components';
import { useTheme } from '@soundor/components/theme';
import type { IconComponent, StrokeIconProps } from '@soundor/icons/lucide';

/**
 * An icon that stays pressed: on, it is drawn in `color` on the selected
 * surface. `quiet` leaves out the edge, and the surface while it is off, as
 * for the plain icon buttons of a toolbar.
 */
export function IconToggle({
  icon: Icon,
  label,
  tip,
  checked,
  disabled = false,
  color,
  quiet = false,
  onPress,
}: {
  icon: IconComponent<StrokeIconProps>;
  label: string;
  tip: string;
  checked: boolean | 'mixed';
  disabled?: boolean;
  color: string;
  quiet?: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const styles: ToggleProps['styles'] = {
    root: ({ on, hovered, disabled }) => ({
      alignSelf: 'center',
      ...(quiet && {
        width: 28,
        borderWidth: 0,
        ...(!on && {
          backgroundColor: hovered && !disabled ? theme.color.surface : 'transparent',
        }),
      }),
    }),
    label: ({ on, mixed }) => !on && !mixed && { color: theme.color.textSecondary },
  };
  return (
    <Tooltip content={tip}>
      <Toggle
        iconOnly
        // The size and stroke of the icon buttons beside it.
        renderIcon={(_, props) => <Icon {...props} size={14} strokeWidth={1.75} />}
        label={label}
        size={quiet ? 'sm' : 'md'}
        color={color}
        value={checked === true}
        mixed={checked === 'mixed'}
        disabled={disabled}
        onChange={onPress}
        styles={styles}
      />
    </Tooltip>
  );
}
