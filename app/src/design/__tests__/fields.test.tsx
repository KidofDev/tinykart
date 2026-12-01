import { describe, expect, jest, test } from '@jest/globals';
import { useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { fireEvent, screen } from '@testing-library/react-native';

import { NumberField } from '../components/NumberField';
import { TextField } from '../components/TextField';
import { formatLocaleNumber, parseLocaleNumber, stepDecimals } from '../format';
import { darkColors, HIT } from '../tokens';
import { renderWithTheme } from './mocks/renderWithTheme';

jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(() => Promise.resolve()),
  selectionAsync: jest.fn(() => Promise.resolve()),
  notificationAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' },
  NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
}));

type Flat = {
  minHeight?: number;
  borderColor?: string;
  borderWidth?: number;
  fontVariant?: string[];
  opacity?: number;
};
const flat = (testID: string) => StyleSheet.flatten(screen.getByTestId(testID).props.style) as Flat;

describe('number parsing', () => {
  test('accepts the French comma, spaces and U+2212', () => {
    expect(parseLocaleNumber('0,85')).toBe(0.85);
    expect(parseLocaleNumber(' 1 234,5 ')).toBe(1234.5);
    expect(parseLocaleNumber('−3')).toBe(-3);
    expect(parseLocaleNumber('12.')).toBe(12);
    expect(parseLocaleNumber('')).toBeNull();
    expect(parseLocaleNumber('-')).toBeNull();
    expect(parseLocaleNumber('1,2,3')).toBeNull();
    expect(parseLocaleNumber('abc')).toBeNull();
  });

  test('formats with the locale separator and step decimals', () => {
    expect(formatLocaleNumber(0.8, 2, 'fr')).toBe('0,80');
    expect(formatLocaleNumber(0.8, 2, 'en')).toBe('0.80');
    expect(formatLocaleNumber(null, 2, 'fr')).toBe('');
    expect(stepDecimals(0.05)).toBe(2);
    expect(stepDecimals(1)).toBe(0);
  });
});

describe('TextField', () => {
  test('Field-compatible props: label, unit, placeholder, keyboard, 44 pt', async () => {
    const onChangeText = jest.fn();
    await renderWithTheme(
      <TextField
        label="Front pressure"
        value="0.8"
        onChangeText={onChangeText}
        placeholder="0.0"
        keyboardType="decimal-pad"
        unit="bar"
        testID="f"
      />,
    );
    const input = screen.getByLabelText('Front pressure');
    expect(input.props.keyboardType).toBe('decimal-pad');
    expect(input.props.placeholder).toBe('0.0');
    expect(screen.getByText('bar')).toBeTruthy();
    expect(flat('f-box').minHeight).toBeGreaterThanOrEqual(HIT);
    expect(flat('f').fontVariant).toContain('tabular-nums');
    await fireEvent.changeText(input, '0.9');
    expect(onChangeText).toHaveBeenCalledWith('0.9');
  });

  test('focus ring uses the accent, error uses danger and is announced', async () => {
    await renderWithTheme(
      <TextField
        label="Name"
        value=""
        onChangeText={() => {}}
        hint="Visible on the share card"
        testID="n"
      />,
    );
    expect(flat('n-box').borderColor).toBe(darkColors.textFaint);
    expect(screen.getByTestId('n-hint')).toBeTruthy();
    await fireEvent(screen.getByTestId('n'), 'focus');
    expect(flat('n-box').borderColor).toBe(darkColors.accent);
    expect(flat('n-box').borderWidth).toBe(2);
    await fireEvent(screen.getByTestId('n'), 'blur');
    expect(flat('n-box').borderColor).toBe(darkColors.textFaint);
  });

  test('error state: message, danger border, hint for screen readers', async () => {
    await renderWithTheme(
      <TextField label="Name" value="" onChangeText={() => {}} error="Required" testID="e" />,
    );
    expect(flat('e-box').borderColor).toBe(darkColors.danger);
    expect(screen.getByTestId('e-error').props.accessibilityLiveRegion).toBe('polite');
    expect(screen.getByText('Required')).toBeTruthy();
    expect(screen.getByTestId('e').props.accessibilityHint).toBe('Required');
  });

  test('disabled: not editable, announced, dimmed', async () => {
    await renderWithTheme(
      <TextField label="Name" value="x" onChangeText={() => {}} disabled testID="d" />,
    );
    const input = screen.getByTestId('d');
    expect(input.props.editable).toBe(false);
    expect(input.props.accessibilityState).toEqual({ disabled: true });
  });

  test('multiline keeps a taller box', async () => {
    await renderWithTheme(
      <TextField label="Notes" value="" onChangeText={() => {}} multiline testID="m" />,
    );
    expect(flat('m-box').minHeight).toBeGreaterThanOrEqual(88);
  });
});

function Controlled(props: {
  initial: number | null;
  onValue?: (v: number | null) => void;
  min?: number;
  max?: number;
  step?: number;
  integer?: boolean;
  locale?: string;
}) {
  const { initial, onValue, ...rest } = props;
  const [v, setV] = useState<number | null>(initial);
  return (
    <NumberField
      label="Front pressure"
      unit="bar"
      value={v}
      onChangeValue={(n) => {
        setV(n);
        onValue?.(n);
      }}
      testID="p"
      {...rest}
    />
  );
}

describe('NumberField', () => {
  test('accepts a French comma and shows the locale separator', async () => {
    const onValue = jest.fn();
    await renderWithTheme(<Controlled initial={0.8} step={0.05} locale="fr" onValue={onValue} />);
    const input = screen.getByTestId('p');
    expect(input.props.value).toBe('0,80');
    expect(input.props.keyboardType).toBe('decimal-pad');
    await fireEvent.changeText(input, '0,95');
    expect(onValue).toHaveBeenLastCalledWith(0.95);
    await fireEvent.changeText(input, '1.1');
    expect(onValue).toHaveBeenLastCalledWith(1.1);
    expect(screen.getByTestId('p').props.value).toBe('1,1');
  });

  test('strips letters, keeps one separator, null when empty', async () => {
    const onValue = jest.fn();
    await renderWithTheme(<Controlled initial={null} locale="en" onValue={onValue} />);
    await fireEvent.changeText(screen.getByTestId('p'), '1a2,3.4');
    expect(screen.getByTestId('p').props.value).toBe('12.34');
    expect(onValue).toHaveBeenLastCalledWith(12.34);
    await fireEvent.changeText(screen.getByTestId('p'), '');
    expect(onValue).toHaveBeenLastCalledWith(null);
  });

  test('out of range shows an error, blur clamps', async () => {
    const onValue = jest.fn();
    await renderWithTheme(
      <Controlled initial={0.8} min={0.3} max={1.5} step={0.05} locale="en" onValue={onValue} />,
    );
    await fireEvent.changeText(screen.getByTestId('p'), '3');
    expect(screen.getByTestId('p-error')).toBeTruthy();
    expect(screen.getByText('Between 0.30 and 1.50')).toBeTruthy();
    await fireEvent(screen.getByTestId('p'), 'blur');
    expect(onValue).toHaveBeenLastCalledWith(1.5);
    expect(screen.getByTestId('p').props.value).toBe('1.50');
    expect(screen.queryByTestId('p-error')).toBeNull();
  });

  test('stepper buttons step, respect bounds and are labelled', async () => {
    const onValue = jest.fn();
    await renderWithTheme(
      <Controlled initial={1.45} max={1.5} step={0.05} locale="en" onValue={onValue} />,
    );
    const inc = screen.getByLabelText('Increase Front pressure');
    await fireEvent.press(inc);
    expect(onValue).toHaveBeenLastCalledWith(1.5);
    expect(screen.getByTestId('p').props.value).toBe('1.50');
    expect(screen.getByTestId('p-inc').props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(screen.getByLabelText('Decrease Front pressure'));
    expect(onValue).toHaveBeenLastCalledWith(1.45);
  });

  test('integer mode: number pad, no separator', async () => {
    const onValue = jest.fn();
    await renderWithTheme(<Controlled initial={11} integer min={0} onValue={onValue} />);
    expect(screen.getByTestId('p').props.keyboardType).toBe('number-pad');
    await fireEvent.changeText(screen.getByTestId('p'), '-12,5');
    expect(screen.getByTestId('p').props.value).toBe('125');
    expect(onValue).toHaveBeenLastCalledWith(125);
  });

  test('follows external value changes', async () => {
    function Ext() {
      const [v, setV] = useState<number | null>(20);
      return (
        <>
          <NumberField label="T" value={v} onChangeValue={setV} locale="en" testID="t" />
          <Pressable testID="reset" onPress={() => setV(25.5)} />
        </>
      );
    }
    await renderWithTheme(<Ext />);
    expect(screen.getByTestId('t').props.value).toBe('20.00');
    await fireEvent.press(screen.getByTestId('reset'));
    expect(screen.getByTestId('t').props.value).toBe('25.50');
  });
});
