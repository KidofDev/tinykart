import { useMemo } from 'react';
import Svg, { Circle, Path } from 'react-native-svg';

import { useTheme } from '../theme';
import { projectTrace, simplify, speedRuns, toPathD, type TraceInputPoint } from '../trace';

export interface TraceThumbnailProps {
  points: readonly TraceInputPoint[];
  width: number;
  height: number;
  /** Colour the line with the speed scale (needs `speed` on points). */
  colorBySpeed?: boolean;
  strokeWidth?: number;
  /** Raw line colour (default: accent). */
  color?: string;
  /** Mark the start / finish point. */
  showStart?: boolean;
  closed?: boolean;
  accessibilityLabel?: string;
  testID?: string;
}

/** Miniature of a lap / session trace (SVG). */
export function TraceThumbnail({
  points,
  width,
  height,
  colorBySpeed = false,
  strokeWidth = 2.5,
  color,
  showStart = true,
  closed = false,
  accessibilityLabel,
  testID,
}: TraceThumbnailProps) {
  const { colors } = useTheme();
  const pad = strokeWidth * 2 + 2;
  const projected = useMemo(
    () => simplify(projectTrace(points, width, height, pad)),
    [points, width, height, pad],
  );
  const runs = useMemo(
    () => (colorBySpeed ? speedRuns(projected, colors.speedScale.length) : []),
    [colorBySpeed, projected, colors.speedScale.length],
  );
  const start = projected[0];
  const line = color ?? colors.accent;
  return (
    <Svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      testID={testID}
      accessible={!!accessibilityLabel}
      accessibilityRole={accessibilityLabel ? 'image' : undefined}
      accessibilityLabel={accessibilityLabel}
    >
      {runs.length > 0 ? (
        runs.map((r, i) => (
          <Path
            key={i}
            d={r.d}
            stroke={colors.speedScale[r.bucket] ?? line}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        ))
      ) : (
        <Path
          d={toPathD(projected, closed)}
          stroke={line}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      )}
      {showStart && start ? (
        <Circle
          cx={start.x}
          cy={start.y}
          r={strokeWidth + 1.5}
          fill={colors.text}
          stroke={colors.bg}
          strokeWidth={1.5}
        />
      ) : null}
    </Svg>
  );
}
