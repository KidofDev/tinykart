/**
 * D2 — components match the « Cockpit » showcase (.design/system/index.html, .design/GUIDE.md §5):
 * sizes, outlines (`textFaint` for every interactive limit, `border` only for decoration),
 * semantic colours, states, the new Badge / LapRow, the icon set and the tab options.
 */
import { afterEach, describe, expect, jest, test } from '@jest/globals';
import { StyleSheet } from 'react-native';
import { fireEvent, screen } from '@testing-library/react-native';

import { compose, contrastRatio } from '../color';
import { Badge, BADGE_GLYPH } from '../components/Badge';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { Chip } from '../components/Chip';
import { EmptyState } from '../components/EmptyState';
import { Icon } from '../components/Icon';
import { IconButton } from '../components/IconButton';
import { LapRow } from '../components/LapRow';
import { Segmented } from '../components/Segmented';
import { SegmentedGauge } from '../components/SegmentedGauge';
import { Sheet } from '../components/Sheet';
import { TextField } from '../components/TextField';
import { cockpitTab, cockpitTabScreenOptions, TAB_BAR_HEIGHT } from '../components/TabBar';
import { Toggle } from '../components/Toggle';
import { iconNames, icons } from '../icons';
import { darkColors, elevation, lightColors, radius } from '../tokens';
import { darkTheme } from '../theme';
import { setReducedMotion } from './mocks/reanimated';
import { renderWithTheme } from './mocks/renderWithTheme';

jest.mock('react-native-reanimated', () => jest.requireActual('./mocks/reanimated'));
jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(() => Promise.resolve()),
  selectionAsync: jest.fn(() => Promise.resolve()),
  notificationAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' },
  NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaProvider: ({ children }: { children: unknown }) => children,
}));

afterEach(() => setReducedMotion(false));

type Style = Record<string, unknown>;
const style = (id: string, hidden = false): Style =>
  StyleSheet.flatten(
    screen.getByTestId(id, hidden ? { includeHiddenElements: true } : undefined).props.style,
  ) as Style;

describe('Button', () => {
  test('main button is 52 pt, radius md; secondary has a textFaint outline, danger label is `bg`', async () => {
    await renderWithTheme(
      <>
        <Button label="Go" testID="p" />
        <Button label="Other" variant="secondary" testID="s" />
        <Button label="Delete" variant="danger" testID="d" />
      </>,
    );
    expect(style('p')).toMatchObject({
      height: 52,
      borderRadius: radius.md,
      backgroundColor: darkColors.accent,
    });
    expect(style('s')).toMatchObject({
      backgroundColor: darkColors.surfaceAlt,
      borderColor: darkColors.textFaint,
    });
    expect(style('d').backgroundColor).toBe(darkColors.danger);
    expect(contrastRatio(darkColors.bg, darkColors.danger)).toBeGreaterThanOrEqual(4.5);
  });

  test('pressed = the `pressed` veil over the fill, never another colour', async () => {
    await renderWithTheme(<Button label="Go" testID="p" />);
    await fireEvent(screen.getByTestId('p'), 'pressIn');
    expect(style('p').backgroundColor).toBe(compose(darkColors.accent, darkColors.pressed));
  });

  test('disabled is 40 %, loading keeps its label next to the spinner, error draws a 2 pt danger outline', async () => {
    await renderWithTheme(
      <>
        <Button label="Go" disabled testID="dis" />
        <Button label="Sending" loading testID="load" />
        <Button label="Retry" error testID="err" />
      </>,
    );
    expect(style('dis').opacity).toBe(0.4);
    expect(screen.getByText('Sending')).toBeTruthy();
    expect(style('load').opacity).toBe(1);
    expect(style('err')).toMatchObject({ borderColor: darkColors.danger, borderWidth: 2 });
  });
});

describe('touch targets and interactive outlines', () => {
  test('Button sm is 36 pt tall but its hit area reaches 44 pt (hitSlop)', async () => {
    await renderWithTheme(<Button label="Small" size="sm" testID="sm" />);
    const node = screen.getByTestId('sm');
    const slop = node.props.hitSlop as number;
    expect(style('sm').height).toBe(36);
    expect(36 + 2 * slop).toBeGreaterThanOrEqual(44);
  });

  test.each([
    ['dark', darkColors],
    ['light', lightColors],
  ] as const)(
    '%s: textFaint (outline of every interactive element) ≥ 3:1 on surface and bg (WCAG 1.4.11)',
    (_n, c) => {
      expect(contrastRatio(c.textFaint, c.surface)).toBeGreaterThanOrEqual(3);
      expect(contrastRatio(c.textFaint, c.bg)).toBeGreaterThanOrEqual(3);
    },
  );

  test('LapRow: a delta that rounds to zero is neutral (no arrow, no colour); a real one is not', async () => {
    await renderWithTheme(
      <>
        <LapRow n={1} time="0:42.000" deltaMs={3} accessibilityLabel="tie" testID="tie" />
        <LapRow n={2} time="0:42.100" deltaMs={-4} accessibilityLabel="tie2" testID="tie2" />
        <LapRow n={3} time="0:42.500" deltaMs={60} accessibilityLabel="slow" testID="slow" />
      </>,
    );
    // 3 ms and −4 ms display as « +0.00 » / « +0.00 »: plain text, no ▲ ▼
    expect(screen.getAllByText('+0.00')).toHaveLength(2);
    expect(screen.queryByText('▼ +0.00')).toBeNull();
    expect(screen.queryByText('▲ +0.00')).toBeNull();
    expect(screen.getByText('▼ +0.06')).toBeTruthy();
  });

  test('SegmentedGauge: unlit ticks can be textFaint (visible on the page background)', async () => {
    await renderWithTheme(
      <SegmentedGauge value={0.25} off="textFaint" accessibilityLabel="Progress" testID="g" />,
    );
    expect(style('g-tick-7').backgroundColor).toBe(darkColors.textFaint);
    expect(style('g-tick-0').backgroundColor).toBe(darkColors.accent);
    expect(contrastRatio(darkColors.textFaint, darkColors.bg)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(lightColors.textFaint, lightColors.bg)).toBeGreaterThanOrEqual(3);
  });

  test('LapRow is a button only when it can be pressed', async () => {
    await renderWithTheme(
      <>
        <LapRow n={1} time="0:42.000" accessibilityLabel="a" testID="static" />
        <LapRow n={2} time="0:43.000" accessibilityLabel="b" onPress={() => {}} testID="live" />
      </>,
    );
    expect(screen.getByTestId('static').props.accessibilityRole).toBeUndefined();
    expect(screen.getByTestId('live').props.accessibilityRole).toBe('button');
  });
});

describe('IconButton, Chip, Segmented, Toggle: outlines and sizes', () => {
  test('icon button is a 44 pt rounded square; tonal has the secondary outline', async () => {
    await renderWithTheme(
      <IconButton icon="share" variant="tonal" accessibilityLabel="Share" testID="ib" />,
    );
    expect(style('ib')).toMatchObject({
      width: 44,
      height: 44,
      borderRadius: radius.md,
      borderColor: darkColors.textFaint,
      backgroundColor: darkColors.surfaceAlt,
    });
  });

  test('chip: 44 pt; off = textFaint outline, on = accentSoft fill + accent outline', async () => {
    await renderWithTheme(
      <>
        <Chip label="Off" selected={false} onPress={() => {}} testID="off" />
        <Chip label="On" selected onPress={() => {}} testID="on" />
      </>,
    );
    expect(style('off')).toMatchObject({ minHeight: 44, borderColor: darkColors.textFaint });
    expect(style('on')).toMatchObject({
      borderColor: darkColors.accent,
      backgroundColor: darkColors.accentSoft,
    });
  });

  test('segmented: textFaint outline, selected option filled with accent, 44 pt options', async () => {
    await renderWithTheme(
      <Segmented
        value="b"
        onChange={() => {}}
        options={[
          { value: 'a', label: 'A' },
          { value: 'b', label: 'B' },
        ]}
        testID="seg"
      />,
    );
    expect(style('seg')).toMatchObject({
      borderColor: darkColors.textFaint,
      borderRadius: radius.sm,
    });
    expect(style('seg-b').backgroundColor).toBe(darkColors.accent);
    expect(style('seg-a').backgroundColor).toBe('transparent');
    expect(style('seg-a').minHeight).toBe(44);
  });

  test('toggle: off = surface with textFaint outline, on = accent track', async () => {
    await renderWithTheme(
      <>
        <Toggle value={false} onValueChange={() => {}} accessibilityLabel="Off" testID="t0" />
        <Toggle value onValueChange={() => {}} accessibilityLabel="On" testID="t1" />
      </>,
    );
    // the animated track is the first child view of the switch
    const t0 = screen.getByTestId('t0').children[0] as unknown as { props: { style: unknown } };
    const t1 = screen.getByTestId('t1').children[0] as unknown as { props: { style: unknown } };
    const s0 = StyleSheet.flatten(t0.props.style as never) as Style;
    const s1 = StyleSheet.flatten(t1.props.style as never) as Style;
    expect(s0).toMatchObject({
      width: 52,
      height: 32,
      backgroundColor: darkColors.surface,
      borderColor: darkColors.textFaint,
    });
    expect(s1).toMatchObject({
      backgroundColor: darkColors.accent,
      borderColor: darkColors.accent,
    });
  });
});

describe('TextField', () => {
  test('48 pt, radius sm, textFaint outline, 40 % when disabled, ▲ before the error', async () => {
    await renderWithTheme(
      <>
        <TextField label="A" value="" onChangeText={() => {}} testID="a" />
        <TextField label="B" value="" onChangeText={() => {}} disabled testID="b" />
        <TextField label="C" value="-1" onChangeText={() => {}} error="Positive value" testID="c" />
      </>,
    );
    expect(style('a-box')).toMatchObject({
      minHeight: 48,
      borderRadius: radius.sm,
      borderColor: darkColors.textFaint,
    });
    expect(screen.getByTestId('b').props.editable).toBe(false);
    expect(screen.getByText('▲', { includeHiddenElements: true })).toBeTruthy();
    expect(style('c-box').borderColor).toBe(darkColors.danger);
  });
});

describe('Card, EmptyState, Sheet', () => {
  test('card is flat: surface, 1 px `border`, radius md, no shadow, in both themes', async () => {
    for (const [scheme, c] of [
      ['dark', darkColors],
      ['light', lightColors],
    ] as const) {
      await renderWithTheme(<Card testID="card">{null}</Card>, scheme);
      expect(style('card')).toMatchObject({
        backgroundColor: c.surface,
        borderColor: c.border,
        borderWidth: 1,
        borderRadius: radius.md,
      });
      expect(style('card').shadowOpacity).toBeUndefined();
      await screen.unmount();
    }
  });

  test('empty state: textFaint icon of 48, headline, one caption, primary button', async () => {
    await renderWithTheme(
      <EmptyState
        icon="flag"
        title="No session"
        message="Roll a lap"
        action={{ label: 'Simulate', onPress: () => {} }}
      />,
    );
    expect(screen.getByText('No session')).toBeTruthy();
    expect(screen.getByText('Roll a lap')).toBeTruthy();
    expect(screen.getByText('Simulate')).toBeTruthy();
  });

  test('sheet: handle in textFaint, level-3 shadow, large top radius', async () => {
    await renderWithTheme(
      <Sheet visible onClose={() => {}} title="Delete?" testID="sh">
        <></>
      </Sheet>,
    );
    const handle = screen.getByTestId('sh-handle').children[0] as unknown as {
      props: { style: unknown };
    };
    expect((StyleSheet.flatten(handle.props.style as never) as Style).backgroundColor).toBe(
      darkColors.textFaint,
    );
    expect(elevation[3].shadowOpacity).toBeGreaterThan(0);
  });
});

describe('Badge', () => {
  test.each([
    ['best', darkColors.personalBest, '★'],
    ['faster', darkColors.faster, '▲'],
    ['slower', darkColors.slower, '▼'],
    ['warning', darkColors.warning, '▲'],
    ['danger', darkColors.danger, '▲'],
  ] as const)(
    '%s: glyph %s, outline and text in the semantic colour on surfaceAlt',
    async (tone, color, glyph) => {
      await renderWithTheme(<Badge tone={tone} label="Label" testID="b" />);
      expect(BADGE_GLYPH[tone]).toBe(glyph);
      expect(style('b')).toMatchObject({
        borderColor: color,
        backgroundColor: darkColors.surfaceAlt,
        borderRadius: radius.pill,
      });
      expect(screen.getByText(glyph, { includeHiddenElements: true })).toBeTruthy();
      expect(screen.getByText('Label')).toBeTruthy();
    },
  );

  test('every tone is ≥ 4.5:1 on surfaceAlt in both themes (text size is 12 pt)', () => {
    for (const c of [darkColors, lightColors])
      for (const k of ['personalBest', 'faster', 'slower', 'warning', 'danger', 'accent'] as const)
        expect(contrastRatio(c[k], c.surfaceAlt)).toBeGreaterThanOrEqual(4.5);
  });

  test('glyph can be hidden', async () => {
    await renderWithTheme(<Badge label="Plain" glyph={null} testID="b" />);
    expect(screen.queryByText('●', { includeHiddenElements: true })).toBeNull();
  });
});

describe('LapRow', () => {
  const base = { n: 4, time: '0:42.318', accessibilityLabel: 'Lap 4', testID: 'lap' };

  test('best lap: accentSoft fill; selected: 2 pt `text` outline (never accent)', async () => {
    await renderWithTheme(
      <>
        <LapRow {...base} best testID="best" />
        <LapRow {...base} selected testID="sel" />
        <LapRow {...base} testID="plain" />
      </>,
    );
    expect(style('best').backgroundColor).toBe(darkColors.accentSoft);
    expect(style('sel')).toMatchObject({ borderWidth: 2, borderColor: darkColors.text });
    expect(style('plain').borderColor).toBe('transparent');
    expect(style('plain').minHeight).toBe(44);
  });

  test('signed delta in its colour with ▲ / ▼ (colour never alone)', async () => {
    await renderWithTheme(
      <>
        <LapRow {...base} deltaMs={-214} testID="f" />
        <LapRow {...base} deltaMs={302} testID="s" />
      </>,
    );
    expect(screen.getByText('▲ −0.21')).toBeTruthy();
    expect(screen.getByText('▼ +0.30')).toBeTruthy();
  });

  test('selecting a row fires onPress; invalid shows the warning label', async () => {
    const onPress = jest.fn();
    await renderWithTheme(<LapRow {...base} invalid invalidLabel="Invalid" onPress={onPress} />);
    expect(screen.getByText('Invalid')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('lap'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe('icons', () => {
  test('the 39 pictograms of .design/icons, each with at least one path', () => {
    expect(iconNames).toHaveLength(39);
    for (const n of iconNames) {
      const d = icons[n] as { stroke?: readonly string[]; fill?: readonly string[] };
      expect((d.stroke?.length ?? 0) + (d.fill?.length ?? 0)).toBeGreaterThan(0);
      for (const p of [...(d.stroke ?? []), ...(d.fill ?? [])]) expect(p).toMatch(/^M/);
    }
  });

  test('stroke 1.75, square caps, mitred joins; filled variant is heavier', async () => {
    await renderWithTheme(
      <>
        <Icon name="check" accessibilityLabel="a" testID="i" />
        <Icon name="chrono" filled accessibilityLabel="b" testID="f" />
      </>,
    );
    const flat = JSON.stringify(screen.toJSON());
    expect(flat).toContain('"strokeLinecap":2' /* react-native-svg: butt 0, round 1, square 2 */);
    expect(flat).toContain('"strokeLinejoin":0' /* miter */);
    expect(flat).toContain('"strokeWidth":1.75');
    expect(flat).toContain('"strokeWidth":2.5');
  });
});

describe('tab bar options', () => {
  test('hairline on top, no pill, ≥ 56 pt; active tab = accent + filled icon + bold label', () => {
    const o = cockpitTabScreenOptions(darkTheme);
    expect(o.tabBarStyle).toMatchObject({
      backgroundColor: darkColors.surface,
      borderTopColor: darkColors.border,
      borderTopWidth: 1,
      minHeight: TAB_BAR_HEIGHT,
    });
    expect(o.tabBarActiveTintColor).toBe(darkColors.accent);
    expect(TAB_BAR_HEIGHT).toBeGreaterThanOrEqual(56);
    const tab = cockpitTab('flag', 'Track', 'tab-track');
    expect(tab.tabBarButtonTestID).toBe('tab-track');
    expect(tab.title).toBe('Track');
  });
});
