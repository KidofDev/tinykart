/** Fixes for the `[propriétaire: design]` lines of .team/BUGS.md (qa review). */
import { describe, expect, jest, test } from '@jest/globals';
import { useState } from 'react';
import { Pressable, StyleSheet, Text as RNText } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { LiveDisplay } from '../components/LiveDisplay';
import { SectionHeader } from '../components/SectionHeader';
import { Segmented } from '../components/Segmented';
import { ThemeProvider, useTheme, useThemePreference, type ThemePreference } from '../theme';
import { HIT } from '../tokens';
import { renderWithTheme } from './mocks/renderWithTheme';

jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(() => Promise.resolve()),
  selectionAsync: jest.fn(() => Promise.resolve()),
  notificationAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' },
  NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
}));

describe('Segmented', () => {
  test('one testID per option and 44 pt options', async () => {
    const onChange = jest.fn();
    await renderWithTheme(
      <Segmented
        options={[
          { value: 'kmh', label: 'km/h' },
          { value: 'mph', label: 'mph' },
        ]}
        value="kmh"
        onChange={onChange}
        testID="settings-units"
      />,
    );
    const mph = screen.getByTestId('settings-units-mph');
    expect(screen.getByTestId('settings-units-kmh').props.accessibilityState).toMatchObject({
      checked: true,
    });
    const style = StyleSheet.flatten(mph.props.style) as { minHeight?: number };
    expect(style.minHeight).toBeGreaterThanOrEqual(HIT);
    await fireEvent.press(mph);
    expect(onChange).toHaveBeenCalledWith('mph');
  });

  test('no option ids without a group testID', async () => {
    await renderWithTheme(
      <Segmented options={[{ value: 'a', label: 'A' }]} value="a" onChange={() => {}} />,
    );
    expect(screen.queryByTestId('undefined-a')).toBeNull();
  });
});

describe('SectionHeader', () => {
  test('action carries its testID', async () => {
    const onPress = jest.fn();
    await renderWithTheme(
      <SectionHeader
        title="Laps"
        action={{ label: 'Compare', onPress, testID: 'session-compare' }}
      />,
    );
    const btn = screen.getByTestId('session-compare');
    expect(btn.props.accessibilityLabel).toBe('Compare');
    await fireEvent.press(btn);
    expect(onPress).toHaveBeenCalled();
  });
});

describe('LiveDisplay ids on accessible blocks (iOS)', () => {
  test('live-delta / live-clock / stats are the accessible elements and speak the value', async () => {
    await renderWithTheme(
      <LiveDisplay
        lapTimeMs={42_300}
        deltaMs={-420}
        lastLapMs={61_230}
        bestLapMs={60_870}
        predictedMs={60_500}
        lapN={5}
        sector={1}
        sectorCount={3}
        signal="good"
        viewport={{ width: 800, height: 400 }}
      />,
    );
    const cases: [string, string][] = [
      ['live-delta', 'Delta -0.42'],
      ['live-clock', 'Lap time 42.3'],
      ['live-last', 'Last 1:01.23'],
      ['live-best', 'Best 1:00.87'],
      ['live-predicted', 'Predicted 1:00.50'],
    ];
    for (const [id, label] of cases) {
      const node = screen.getByTestId(id);
      expect(node.props.accessible).toBe(true);
      expect(node.props.accessibilityLabel).toBe(label);
    }
  });
});

describe('ThemeProvider controlled preference', () => {
  function Probe() {
    const theme = useTheme();
    const [pref, setPref] = useThemePreference();
    return (
      <>
        <RNText testID="scheme">{`${theme.scheme}/${pref}`}</RNText>
        <Pressable testID="pick-dark" onPress={() => setPref('dark')} />
      </>
    );
  }

  test('follows the prop when it changes (settings reloaded)', async () => {
    const onChange = jest.fn();
    function Host() {
      const [pref, setPref] = useState<ThemePreference>('light');
      return (
        <ThemeProvider
          preference={pref}
          onPreferenceChange={(p) => {
            onChange(p);
            setPref(p);
          }}
        >
          <Probe />
          <Pressable testID="reload" onPress={() => setPref('light')} />
        </ThemeProvider>
      );
    }
    await render(<Host />);
    expect(screen.getByTestId('scheme').props.children).toBe('light/light');
    await fireEvent.press(screen.getByTestId('pick-dark'));
    expect(onChange).toHaveBeenCalledWith('dark');
    expect(screen.getByTestId('scheme').props.children).toBe('dark/dark');
    await fireEvent.press(screen.getByTestId('reload'));
    expect(screen.getByTestId('scheme').props.children).toBe('light/light');
  });

  test('controlled: the prop wins until the parent updates it', async () => {
    const onChange = jest.fn();
    await render(
      <ThemeProvider preference="light" onPreferenceChange={onChange}>
        <Probe />
      </ThemeProvider>,
    );
    await fireEvent.press(screen.getByTestId('pick-dark'));
    expect(onChange).toHaveBeenCalledWith('dark');
    expect(screen.getByTestId('scheme').props.children).toBe('light/light');
  });

  test('uncontrolled initialPreference still works', async () => {
    await render(
      <ThemeProvider initialPreference="light">
        <Probe />
      </ThemeProvider>,
    );
    expect(screen.getByTestId('scheme').props.children).toBe('light/light');
    await fireEvent.press(screen.getByTestId('pick-dark'));
    expect(screen.getByTestId('scheme').props.children).toBe('dark/dark');
  });
});
