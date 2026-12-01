import { describe, expect, jest, test } from '@jest/globals';
import { StyleSheet, View } from 'react-native';
import { fireEvent, screen } from '@testing-library/react-native';
import * as Haptics from 'expo-haptics';

import { ActivityCard } from '../components/ActivityCard';
import { BatteryIndicator } from '../components/BatteryIndicator';
import { Button } from '../components/Button';
import { DeltaBadge } from '../components/DeltaBadge';
import { EmptyState } from '../components/EmptyState';
import { Icon } from '../components/Icon';
import { IconButton } from '../components/IconButton';
import {
  deltaIntensity,
  LIVE_DEADBAND_MS,
  LiveDisplay,
  liveBackground,
} from '../components/LiveDisplay';
import { Metric } from '../components/Metric';
import { NumericText } from '../components/NumericText';
import { Segmented } from '../components/Segmented';
import { ShareCard } from '../components/ShareCard';
import { SignalIndicator } from '../components/SignalIndicator';
import { Toggle } from '../components/Toggle';
import { iconNames } from '../icons';
import { darkColors, liveColors } from '../tokens';
import { renderWithTheme } from './mocks/renderWithTheme';

jest.mock('react-native-reanimated', () => jest.requireActual('./mocks/reanimated'));
jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(() => Promise.resolve()),
  selectionAsync: jest.fn(() => Promise.resolve()),
  notificationAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' },
  NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
}));
jest.mock('react-native-worklets', () => ({
  scheduleOnRN: (fn: (...a: unknown[]) => void, ...args: unknown[]) => fn(...args),
}));

const hidden = { includeHiddenElements: true } as const;

const trace = Array.from({ length: 40 }, (_, i) => {
  const a = (i / 40) * Math.PI * 2;
  return { lat: 45 + Math.sin(a) * 0.001, lon: 5 + Math.cos(a) * 0.002, speed: 10 + (i % 10) };
});

function bgOf(testID: string): string | undefined {
  const style = StyleSheet.flatten(screen.getByTestId(testID).props.style) as {
    backgroundColor?: string;
  };
  return style.backgroundColor;
}

describe('NumericText', () => {
  test('renders the value with tabular figures and a spoken label', async () => {
    await renderWithTheme(<NumericText value="−0.42" testID="n" />);
    const node = screen.getByTestId('n');
    expect(node.props.accessibilityLabel).toBe('-0.42');
    const style = StyleSheet.flatten(node.props.style) as { fontVariant?: string[] };
    expect(style.fontVariant).toContain('tabular-nums');
    expect(screen.getByText('−0.42')).toBeTruthy();
  });

  test('monospaceDigits lays one fixed-width cell per glyph', async () => {
    await renderWithTheme(<NumericText value="1:23.4" monospaceDigits testID="m" />);
    const row = screen.getByTestId('m');
    expect(row.props.accessibilityLabel).toBe('1:23.4');
    const widths = ['1', '2', '3', '4'].map(
      (d) =>
        (StyleSheet.flatten(screen.getByText(d, hidden).props.style) as { width: number }).width,
    );
    expect(new Set(widths).size).toBe(1);
    const colon = StyleSheet.flatten(screen.getByText(':', hidden).props.style) as {
      width: number;
    };
    expect(colon.width).toBeLessThan(widths[0]);
  });
});

describe('DeltaBadge', () => {
  test('faster: minus sign, green, spoken as faster', async () => {
    await renderWithTheme(<DeltaBadge deltaMs={-420} testID="d" />);
    expect(screen.getAllByLabelText('0.42 s faster').length).toBeGreaterThan(0);
    expect(screen.getAllByText('−0.42').length).toBeGreaterThan(0);
  });

  test('slower: plus sign, spoken as slower', async () => {
    await renderWithTheme(<DeltaBadge deltaMs={1234} />);
    expect(screen.getAllByLabelText('1.23 s slower').length).toBeGreaterThan(0);
    expect(screen.getAllByText('+1.23').length).toBeGreaterThan(0);
  });

  test('no reference', async () => {
    await renderWithTheme(<DeltaBadge deltaMs={null} />);
    expect(screen.getAllByLabelText('No reference').length).toBeGreaterThan(0);
  });

  test('colour follows the sign', async () => {
    await renderWithTheme(
      <View>
        <DeltaBadge deltaMs={-100} testID="f" />
        <DeltaBadge deltaMs={100} testID="s" />
      </View>,
    );
    expect(bgOf('f')?.startsWith(darkColors.faster)).toBe(true);
    expect(bgOf('s')?.startsWith(darkColors.slower)).toBe(true);
  });
});

describe('Button & IconButton', () => {
  test('button is announced, pressable and fires the haptic', async () => {
    const onPress = jest.fn();
    await renderWithTheme(<Button label="Start" onPress={onPress} haptic="success" />);
    fireEvent.press(screen.getByRole('button', { name: 'Start' }));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(Haptics.notificationAsync).toHaveBeenCalled();
  });

  test('loading button is busy and disabled', async () => {
    const onPress = jest.fn();
    await renderWithTheme(<Button label="Save" onPress={onPress} loading />);
    const btn = screen.getByRole('button', { name: 'Save' });
    expect(btn.props.accessibilityState).toMatchObject({ busy: true, disabled: true });
    fireEvent.press(btn);
    expect(onPress).not.toHaveBeenCalled();
  });

  test('icon button keeps a 44 pt target and its label', async () => {
    await renderWithTheme(
      <IconButton icon="settings" accessibilityLabel="Settings" size={24} testID="ib" />,
    );
    const btn = screen.getByRole('button', { name: 'Settings' });
    const style = StyleSheet.flatten(
      typeof btn.props.style === 'function' ? btn.props.style({ pressed: false }) : btn.props.style,
    ) as { width?: number; minWidth?: number; height?: number; minHeight?: number };
    const hit = btn.props.hitSlop as number | { top: number } | undefined;
    const slop = typeof hit === 'number' ? hit : (hit?.top ?? 0);
    const w = (style.minWidth ?? style.width ?? 0) + 2 * slop;
    expect(w).toBeGreaterThanOrEqual(44);
  });
});

describe('controls', () => {
  test('toggle is a switch with its checked state', async () => {
    const onChange = jest.fn();
    await renderWithTheme(<Toggle value={false} onValueChange={onChange} label="Voice" />);
    const sw = screen.getByRole('switch', { name: 'Voice' });
    expect(sw.props.accessibilityState).toMatchObject({ checked: false });
    fireEvent.press(sw);
    expect(onChange).toHaveBeenCalledWith(true);
  });

  test('segmented exposes the selected option', async () => {
    const onChange = jest.fn();
    await renderWithTheme(
      <Segmented
        value="dark"
        onChange={onChange}
        options={[
          { value: 'system', label: 'System' },
          { value: 'dark', label: 'Dark' },
          { value: 'light', label: 'Light' },
        ]}
      />,
    );
    const selected = screen
      .getAllByRole(/tab|button|radio/)
      .filter((n) => n.props.accessibilityState?.selected);
    expect(selected).toHaveLength(1);
    fireEvent.press(screen.getByText('Light'));
    expect(onChange).toHaveBeenCalledWith('light');
  });
});

describe('data components', () => {
  test('metric is read as one sentence', async () => {
    await renderWithTheme(<Metric label="Top speed" value="72.4" unit="km/h" />);
    expect(screen.getByLabelText('Top speed, 72.4 km/h')).toBeTruthy();
  });

  test('signal and battery have spoken labels', async () => {
    await renderWithTheme(
      <View>
        <SignalIndicator quality="good" hz={25} />
        <BatteryIndicator pct={64} charging />
      </View>,
    );
    expect(screen.getAllByLabelText('GPS signal: good, 25 Hz').length).toBeGreaterThan(0);
    expect(screen.getAllByLabelText('Battery 64 %, charging').length).toBeGreaterThan(0);
  });

  test('activity card: best time as hero with the ★ badge, other figures in one line, opens on press', async () => {
    const onPress = jest.fn();
    await renderWithTheme(
      <ActivityCard
        title="Morning session"
        date={new Date(2026, 5, 14, 10, 30)}
        trace={trace}
        onPress={onPress}
        personalBest
        metrics={[
          { label: 'Best lap', value: '1:02.34', highlight: true },
          { label: 'Laps', value: '18' },
          { label: 'Top speed', value: '78', unit: 'km/h' },
        ]}
      />,
    );
    expect(screen.getByText('Morning session')).toBeTruthy();
    expect(screen.getByText('1:02.34')).toBeTruthy();
    expect(screen.getByText('Best lap')).toBeTruthy();
    expect(screen.getByText('Laps 18 · Top speed 78 km/h')).toBeTruthy();
    expect(screen.getByText('★', { includeHiddenElements: true })).toBeTruthy();
    expect(
      screen.getByLabelText(/Morning session.*Best lap 1:02.34.*Laps 18.*Top speed 78 km\/h/),
    ).toBeTruthy();
    fireEvent.press(screen.getAllByRole('button')[0]);
    expect(onPress).toHaveBeenCalled();
  });

  test('empty state renders its action', async () => {
    const onAction = jest.fn();
    await renderWithTheme(
      <EmptyState
        icon="flag"
        title="No sessions"
        message="Start one"
        action={{ label: 'New session', onPress: onAction }}
      />,
    );
    fireEvent.press(screen.getByRole('button', { name: 'New session' }));
    expect(onAction).toHaveBeenCalled();
  });

  test('every pictogram renders', async () => {
    expect(iconNames.length).toBeGreaterThanOrEqual(30);
    await renderWithTheme(
      <View>
        {iconNames.map((n) => (
          <Icon key={n} name={n} testID={`icon-${n}`} />
        ))}
      </View>,
    );
    for (const n of iconNames) expect(screen.getByTestId(`icon-${n}`, hidden)).toBeTruthy();
  });
});

describe('LiveDisplay', () => {
  const base = {
    lapTimeMs: 42_300,
    lastLapMs: 61_230,
    bestLapMs: 60_870,
    lapN: 5,
    sector: 1,
    sectorCount: 3,
    signal: 'good' as const,
    signalHz: 25,
    predictedMs: 60_500,
    viewport: { width: 800, height: 400 },
  };

  test('intensity: negative delta → green side, positive → red side', () => {
    expect(deltaIntensity(-300)).toBeGreaterThan(0);
    expect(deltaIntensity(300)).toBeLessThan(0);
    expect(deltaIntensity(null)).toBe(0);
    // under half a gauge tick the background stays neutral (no red flicker on a steady lap)
    expect(deltaIntensity(-24)).toBe(0);
    expect(deltaIntensity(24)).toBe(0);
    expect(deltaIntensity(-LIVE_DEADBAND_MS)).toBeGreaterThan(0);
    expect(liveBackground(-10).toLowerCase()).toBe(liveColors.neutral.toLowerCase());
    expect(deltaIntensity(-5000)).toBe(1);
    expect(liveBackground(null).toLowerCase()).toBe(liveColors.neutral.toLowerCase());
    expect(liveBackground(-5000).toLowerCase()).toBe(liveColors.faster.toLowerCase());
    expect(liveBackground(5000).toLowerCase()).toBe(liveColors.slower.toLowerCase());
  });

  test('background turns green when faster and red when slower', async () => {
    const r = await renderWithTheme(<LiveDisplay {...base} deltaMs={-800} />);
    expect(bgOf('live-display')).toBe(liveColors.faster);
    await r.rerender(<LiveDisplay {...base} deltaMs={800} />);
    expect(bgOf('live-display')).toBe(liveColors.slower);
    await r.rerender(<LiveDisplay {...base} deltaMs={null} />);
    expect(bgOf('live-display')).toBe(liveColors.neutral);
  });

  test('shows the figures with spoken labels', async () => {
    await renderWithTheme(<LiveDisplay {...base} deltaMs={-420} />);
    expect(screen.getByLabelText('Delta -0.42')).toBeTruthy();
    expect(screen.getByLabelText('Best 1:00.87')).toBeTruthy();
    expect(screen.getByLabelText('Last 1:01.23')).toBeTruthy();
    expect(screen.getByText('Lap 5')).toBeTruthy();
    expect(screen.getByText('S2')).toBeTruthy();
    expect(screen.getByTestId('live-clock-text').props.defaultValue).toBe('42.3');
  });

  test('portrait fallback and waiting state', async () => {
    await renderWithTheme(
      <LiveDisplay
        {...base}
        lapN={0}
        deltaMs={null}
        lapTimeMs={null}
        orientation="portrait"
        viewport={{ width: 400, height: 800 }}
      />,
    );
    expect(screen.getByText('Waiting for the line')).toBeTruthy();
    expect(screen.queryByText('S2')).toBeNull();
    expect(screen.getByTestId('live-clock-text').props.defaultValue).toBe('—');
  });
});

describe('ShareCard', () => {
  test('renders track, best lap, stats and the discreet brand', async () => {
    await renderWithTheme(
      <ShareCard
        trackName="Sample track"
        date={new Date(2026, 5, 14)}
        bestLapMs={60_870}
        trace={trace}
        kicker="Morning session"
        stats={[
          { label: 'Laps', value: '18' },
          { label: 'Top speed', value: '78', unit: 'km/h' },
          { label: 'Consistency', value: '97', unit: '%' },
        ]}
      />,
      'light',
    );
    expect(screen.getByText('Sample track')).toBeTruthy();
    expect(screen.getByText('1:00.870')).toBeTruthy();
    expect(screen.getByText('Best lap')).toBeTruthy();
    expect(screen.getByText('Chrono Karting')).toBeTruthy();
    expect(screen.getByText('Consistency')).toBeTruthy();
    // story 9:16 by default and always dark, whatever the app theme
    const style = StyleSheet.flatten(screen.getByTestId('share-card').props.style) as {
      width: number;
      height: number;
      backgroundColor: string;
    };
    expect(style.height / style.width).toBeCloseTo(16 / 9);
    expect(style.backgroundColor).toBe(darkColors.bg);
  });

  test('square format is 1:1 and shows the personal best badge', async () => {
    await renderWithTheme(
      <ShareCard
        trackName="Sample track"
        date={new Date(2026, 5, 14)}
        bestLapMs={60_870}
        format="square"
        personalBest
        stats={[
          { label: 'Laps', value: '18' },
          { label: 'Top speed', value: '78' },
          { label: 'Consistency', value: '97' },
        ]}
      />,
      'dark',
    );
    const style = StyleSheet.flatten(screen.getByTestId('share-card').props.style) as {
      width: number;
      height: number;
    };
    expect(style.height).toBe(style.width);
    expect(screen.getByText(/Personal best/i)).toBeTruthy();
  });
});
