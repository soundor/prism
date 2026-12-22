import { Path, Svg } from '@soundor/react/svg';

/** A star, filled for a favorite: Lucide's icons are outlines only. */
export function Star({ size, color, filled }: { size: number; color: string; filled: boolean }) {
  return (
    <Svg width={size} height={size} viewBox={[0, 0, 24, 24]}>
      <Path
        d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"
        fill={filled ? color : 'none'}
        stroke={color}
        strokeWidth={1.75}
      />
    </Svg>
  );
}
