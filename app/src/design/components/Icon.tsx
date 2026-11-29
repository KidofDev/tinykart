import Svg, { Path } from 'react-native-svg';

import { icons, type IconName } from '../icons';
import { useTheme } from '../theme';
import type { TextColor } from './Text';

export interface IconProps {
  name: IconName;
  size?: number;
  /** Theme colour token (default `text`). */
  color?: TextColor;
  /** Raw colour, wins over `color`. */
  rawColor?: string;
  strokeWidth?: number;
  /** When set, the icon is announced; otherwise it is decorative and hidden from readers. */
  accessibilityLabel?: string;
  testID?: string;
}

export function Icon({
  name,
  size = 24,
  color = 'text',
  rawColor,
  strokeWidth = 2,
  accessibilityLabel,
  testID,
}: IconProps) {
  const theme = useTheme();
  const c = rawColor ?? theme.colors[color];
  const def: { stroke?: readonly string[]; fill?: readonly string[] } = icons[name];
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      testID={testID}
      accessible={!!accessibilityLabel}
      accessibilityRole={accessibilityLabel ? 'image' : undefined}
      accessibilityLabel={accessibilityLabel}
      importantForAccessibility={accessibilityLabel ? 'yes' : 'no-hide-descendants'}
    >
      {def.fill?.map((d, i) => (
        <Path key={`f${i}`} d={d} fill={c} />
      ))}
      {def.stroke?.map((d, i) => (
        <Path
          key={`s${i}`}
          d={d}
          fill="none"
          stroke={c}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
    </Svg>
  );
}
