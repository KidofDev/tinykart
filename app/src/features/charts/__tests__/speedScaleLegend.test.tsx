import { describe, expect, test } from '@jest/globals';
import { screen } from '@testing-library/react-native';

import { darkColors } from '@/design';
import { renderWithTheme } from '@/design/__tests__/mocks/renderWithTheme';

import { SpeedScaleLegend } from '../SpeedScaleLegend';

describe('SpeedScaleLegend', () => {
  test('shows the slowest and the fastest value around the seven speed steps', async () => {
    await renderWithTheme(
      <SpeedScaleLegend
        scale={darkColors.speedScale}
        minText="47 km/h"
        maxText="66 km/h"
        testID="legend"
      />,
    );
    expect(screen.getByText('47 km/h')).toBeTruthy();
    expect(screen.getByText('66 km/h')).toBeTruthy();
    expect(screen.getByLabelText('47 km/h → 66 km/h')).toBeTruthy();
    // one flat block per step, in the order of the scale (slow → fast)
    const blocks = screen.getByTestId('legend').children[1] as unknown as {
      props: { children: { props: { style: unknown } }[] };
    };
    expect(blocks.props.children).toHaveLength(darkColors.speedScale.length);
  });
});
