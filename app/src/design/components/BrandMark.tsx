import Svg, { Circle, Line, Rect } from 'react-native-svg';

import { darkColors } from '../tokens';

export interface BrandMarkProps {
  size?: number;
  /** Ring / checker colour. */
  color?: string;
  /** Hand colour. */
  accent?: string;
  /** Draw the app-icon background square. */
  tile?: boolean;
  testID?: string;
}

const CHECKER: [number, number][] = [
  [0, 0],
  [2, 0],
  [1, 1],
  [0, 2],
  [2, 2],
];

/** The Chrono Karting mark (same geometry as `assets/brand-src/icon.svg`). Decorative. */
export function BrandMark({
  size = 24,
  color = darkColors.text,
  accent = darkColors.accent,
  tile = false,
  testID,
}: BrandMarkProps) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox={tile ? '0 0 1024 1024' : '132 139 760 760'}
      testID={testID}
      importantForAccessibility="no-hide-descendants"
    >
      {tile ? <Rect x={0} y={0} width={1024} height={1024} rx={224} fill={darkColors.bg} /> : null}
      <Rect x={462} y={146} width={100} height={72} rx={18} fill={color} />
      <Rect x={490} y={210} width={44} height={60} fill={color} />
      <Circle cx={512} cy={560} r={300} fill="none" stroke={color} strokeWidth={64} />
      {CHECKER.map(([i, j]) => (
        <Rect
          key={`${i}${j}`}
          x={560 + 46 * i}
          y={380 + 46 * j}
          width={46}
          height={46}
          fill={color}
        />
      ))}
      <Line
        x1={512}
        y1={560}
        x2={664}
        y2={408}
        stroke={accent}
        strokeWidth={40}
        strokeLinecap="round"
      />
      <Circle cx={512} cy={560} r={42} fill={accent} />
    </Svg>
  );
}
