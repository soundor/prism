import { Button, Tooltip, type ButtonProps } from '@soundor/components';
import { useTheme } from '@soundor/components/theme';
import type { IconComponent, StrokeIconProps } from '@soundor/icons/lucide';

/**
 * A toolbar's plain icon button. It passes on what a menu's trigger gives it,
 * and `active` fills it while that menu is open.
 */
export function IconButton({
  icon: Icon,
  label,
  tip = label,
  active = false,
  ...button
}: Pick<ButtonProps, 'ref' | 'onPress' | 'accessibilityState' | 'disabled'> & {
  icon: IconComponent<StrokeIconProps>;
  label: string;
  tip?: string;
  active?: boolean;
}) {
  const theme = useTheme();
  const color = active ? theme.color.selectedForeground : theme.color.textSecondary;
  return (
    <Tooltip content={tip}>
      <Button
        {...button}
        size="sm"
        variant="ghost"
        accessibilityLabel={label}
        renderLeadingIcon={() => <Icon size={14} color={color} strokeWidth={1.75} />}
        styles={{
          root: {
            width: 24,
            paddingHorizontal: 0,
            ...(active && { backgroundColor: theme.color.selected }),
          },
        }}
      />
    </Tooltip>
  );
}
