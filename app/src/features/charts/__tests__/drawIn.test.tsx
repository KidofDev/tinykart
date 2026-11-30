/**
 * Traces and charts draw in on first display, fade in under Reduce Motion, cross-fade on a lap
 * change. Skia is replaced by plain host components (it cannot load under Jest).
 */
import { afterEach, describe, expect, jest, test } from '@jest/globals';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { act, fireEvent, screen } from '@testing-library/react-native';

import { setReducedMotion } from '@/design/__tests__/mocks/reanimated';
import { renderWithTheme } from '@/design/__tests__/mocks/renderWithTheme';
import { SvgTrackMap } from '@/features/map/TrackMap';
import { linesKey, polylineLength } from '@/features/map/geo';

import { LineChart, ProgressChart } from '../Charts';
import { dataKey } from '../paths';

/* eslint-disable react/display-name -- test doubles */
jest.mock('@shopify/react-native-skia', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View } = require('react-native') as typeof import('react-native');
  const host =
    (name: string) =>
    ({ children, ...props }: { children?: ReactNode } & Record<string, unknown>) => (
      <View testID={`skia-${name}`} {...{ skia: props }}>
        {children}
      </View>
    );
  return {
    Canvas: host('canvas'),
    Path: host('path'),
    Group: host('group'),
    Line: host('line'),
    Circle: host('circle'),
    vec: (x: number, y: number) => ({ x, y }),
  };
});
jest.mock('@maplibre/maplibre-react-native', () => ({}));
jest.mock('react-native-svg', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View } = require('react-native') as typeof import('react-native');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const React = require('react') as typeof import('react');
  const host = (name: string) =>
    // class components: Reanimated's createAnimatedComponent may hold a ref
    class extends React.Component<{ children?: ReactNode } & Record<string, unknown>> {
      render() {
        const { children, ...props } = this.props;
        return (
          <View testID={`svg-${name}`} {...{ svg: props }}>
            {children}
          </View>
        );
      }
    };
  return {
    __esModule: true,
    default: host('root'),
    Polyline: host('polyline'),
    Circle: host('circle'),
  };
});

const read = (v: unknown) =>
  typeof v === 'object' && v !== null && 'value' in v ? (v as { value: unknown }).value : v;

afterEach(() => setReducedMotion(false));

const layout = async (testID: string, width = 300) => {
  await fireEvent(screen.getByTestId(testID), 'layout', {
    nativeEvent: { layout: { width, height: 180, x: 0, y: 0 } },
  });
};

const series = (offset: number) => [
  {
    points: Array.from({ length: 20 }, (_, i) => ({ x: i, y: Math.sin(i) + offset })),
    color: '#fff',
  },
];

describe('keys', () => {
  test('dataKey and linesKey only change with the data', () => {
    expect(dataKey([series(0)[0]!.points])).toBe(dataKey([series(0)[0]!.points.slice()]));
    expect(dataKey([series(0)[0]!.points])).not.toBe(dataKey([series(1)[0]!.points]));
    const line = { points: [{ lat: 1, lon: 2 }], color: 'red' };
    expect(linesKey([line])).toBe(linesKey([{ ...line }]));
    expect(
      polylineLength([
        [0, 0],
        [3, 4],
        [3, 10],
      ]),
    ).toBe(11);
  });
});

describe('LineChart', () => {
  test('draws in: the path end animates to 1 and stays fully opaque', async () => {
    await renderWithTheme(<LineChart series={series(0)} label="speed" testID="chart" />);
    await layout('chart');
    const path = screen.getByTestId('skia-path');
    expect(read(path.props.skia.end)).toBe(1);
    expect(read(screen.getByTestId('skia-group').props.skia.opacity)).toBe(1);
  });

  test('Reduce Motion: whole path from the start, fade instead', async () => {
    setReducedMotion(true);
    await renderWithTheme(<LineChart series={series(0)} label="speed" testID="chart" />);
    await layout('chart');
    expect(read(screen.getByTestId('skia-path').props.skia.end)).toBe(1);
    expect(read(screen.getByTestId('skia-group').props.skia.opacity)).toBe(1);
  });

  test('lap change cross-fades to the new lines (old layer removed once faded)', async () => {
    function Host() {
      const [o, setO] = useState(0);
      return (
        <>
          <LineChart series={series(o)} label="speed" testID="chart" />
          <Pressable testID="next" onPress={() => setO(5)} />
        </>
      );
    }
    await renderWithTheme(<Host />);
    await layout('chart');
    expect(screen.getAllByTestId('skia-group')).toHaveLength(1);
    await fireEvent.press(screen.getByTestId('next'));
    await act(async () => {});
    expect(screen.getAllByTestId('skia-group')).toHaveLength(1);
    expect(read(screen.getByTestId('skia-group').props.skia.opacity)).toBe(1);
  });

  test('ProgressChart renders its line and dots', async () => {
    await renderWithTheme(
      <ProgressChart values={[61_000, 60_200, 60_500]} label="p" testID="pc" />,
    );
    await layout('pc');
    expect(screen.getAllByTestId('skia-circle')).toHaveLength(3);
    expect(read(screen.getByTestId('skia-path').props.skia.end)).toBe(1);
  });
});

/** The offline map is a disabled Pressable when not editable: call its layout handler directly. */
const mapLayout = async (label: string) => {
  const onLayout = screen.getByLabelText(label).props.onLayout as (e: unknown) => void;
  await act(async () =>
    onLayout({ nativeEvent: { layout: { width: 300, height: 260, x: 0, y: 0 } } }),
  );
};

describe('SvgTrackMap', () => {
  const lines = [
    {
      points: [
        { lat: 45, lon: 5 },
        { lat: 45.001, lon: 5.001 },
        { lat: 45.002, lon: 5 },
      ],
      color: '#0f0',
    },
  ];

  test('the trace draws in by its dash offset (ends at 0) and stays static when editable', async () => {
    await renderWithTheme(<SvgTrackMap lines={lines} label="map" testID="map" />);
    await mapLayout('map');
    const poly = screen.getAllByTestId('svg-polyline', { includeHiddenElements: true })[0]!;
    expect(poly.props.svg.strokeDashoffset).toBe(0);
    expect(Array.isArray(poly.props.svg.strokeDasharray)).toBe(true);
    await screen.unmount();

    await renderWithTheme(
      <SvgTrackMap
        lines={lines}
        fitPoints={lines[0]!.points}
        onPress={() => {}}
        label="edit"
        testID="map"
      />,
    );
    await mapLayout('edit');
    const still = screen.getAllByTestId('svg-polyline', { includeHiddenElements: true })[0]!;
    expect(still.props.svg.strokeDasharray).toBeUndefined();
  });

  test('Reduce Motion: the layer fades (opacity), no dash animation needed', async () => {
    setReducedMotion(true);
    await renderWithTheme(<SvgTrackMap lines={lines} label="map" testID="map" />);
    await mapLayout('map');
    const poly = screen.getAllByTestId('svg-polyline', { includeHiddenElements: true })[0]!;
    expect(poly.props.svg.strokeDashoffset).toBe(0);
    const layer = screen.getByTestId('track-trace-layer', { includeHiddenElements: true });
    expect((StyleSheet.flatten(layer.props.style) as { opacity?: number }).opacity).toBe(1);
  });
});
