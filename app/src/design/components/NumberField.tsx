import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { decimalSeparator, formatLocaleNumber, parseLocaleNumber, stepDecimals } from '../format';
import { IconButton } from './IconButton';
import { TextField, type TextFieldProps } from './TextField';

export interface NumberFieldProps extends Omit<
  TextFieldProps,
  'value' | 'onChangeText' | 'keyboardType' | 'multiline' | 'trailing'
> {
  value: number | null;
  /** Called on every edit with the parsed number (null when empty or unparseable). */
  onChangeValue: (value: number | null) => void;
  min?: number;
  max?: number;
  /** Increment of the − / + buttons; also sets the displayed decimals unless `decimals` is given. */
  step?: number;
  decimals?: number;
  /** Show − / + buttons (default: when `step` is set). */
  stepper?: boolean;
  /** Whole numbers only (number pad, no separator). */
  integer?: boolean;
  /** Locale for the decimal separator (default: current i18n language). */
  locale?: string;
}

function clamp(n: number, min?: number, max?: number): number {
  let v = n;
  if (min !== undefined && v < min) v = min;
  if (max !== undefined && v > max) v = max;
  return v;
}

/** Keeps only what can become a number: digits, one separator, a leading minus if allowed. */
function sanitize(text: string, allowMinus: boolean, allowDecimal: boolean, sep: string): string {
  let out = '';
  let seenSep = false;
  for (const ch of text.replace('−', '-')) {
    if (ch >= '0' && ch <= '9') out += ch;
    else if ((ch === ',' || ch === '.') && allowDecimal && !seenSep) {
      out += sep;
      seenSep = true;
    } else if (ch === '-' && allowMinus && out.length === 0) out += ch;
  }
  return out;
}

/**
 * Numeric input with unit, bounds and step. Accepts `,` or `.` (French keyboards), shows the
 * locale separator, decimal keyboard, tabular figures. Out-of-range values show an error while
 * typing and are clamped on blur. Optional − / + buttons (44 pt) step by `step`.
 */
export function NumberField({
  value,
  onChangeValue,
  min,
  max,
  step,
  decimals,
  stepper,
  integer = false,
  locale,
  label,
  error,
  disabled,
  testID,
  onBlur,
  ...rest
}: NumberFieldProps) {
  const { t, i18n } = useTranslation('common');
  const loc = locale ?? i18n.language;
  const sep = decimalSeparator(loc);
  const digits = integer ? 0 : (decimals ?? stepDecimals(step));
  const [text, setText] = useState(() => formatLocaleNumber(value, digits, loc));
  const lastEmitted = useRef<number | null>(value);

  // Follow external value changes (reset, stepper, other source) without fighting the typist.
  useEffect(() => {
    if (value !== lastEmitted.current) {
      lastEmitted.current = value;
      setText(formatLocaleNumber(value, digits, loc));
    }
  }, [value, digits, loc]);

  const emit = (n: number | null) => {
    lastEmitted.current = n;
    onChangeValue(n);
  };

  const parsed = parseLocaleNumber(text);
  const outOfRange =
    parsed !== null && ((min !== undefined && parsed < min) || (max !== undefined && parsed > max));
  const rangeMsg =
    min !== undefined && max !== undefined
      ? t('field.range', {
          min: formatLocaleNumber(min, digits, loc),
          max: formatLocaleNumber(max, digits, loc),
        })
      : min !== undefined
        ? t('field.min', { min: formatLocaleNumber(min, digits, loc) })
        : t('field.max', { max: formatLocaleNumber(max ?? 0, digits, loc) });
  const shownError = error ?? (outOfRange ? rangeMsg : null);

  const bump = (dir: 1 | -1) => {
    const s = step ?? 1;
    const base = parsed ?? value ?? min ?? 0;
    const next = clamp(Number((base + dir * s).toFixed(digits)), min, max);
    setText(formatLocaleNumber(next, digits, loc));
    emit(next);
  };

  const showStepper = stepper ?? step !== undefined;
  const current = parsed ?? value;

  return (
    <TextField
      {...rest}
      label={label}
      testID={testID}
      disabled={disabled}
      value={text}
      keyboardType={integer ? 'number-pad' : 'decimal-pad'}
      tabular
      error={shownError}
      onChangeText={(raw) => {
        const clean = sanitize(raw, min === undefined || min < 0, !integer, sep);
        setText(clean);
        emit(parseLocaleNumber(clean));
      }}
      onBlur={(e) => {
        if (parsed !== null) {
          const fixed = clamp(Number(parsed.toFixed(digits)), min, max);
          setText(formatLocaleNumber(fixed, digits, loc));
          if (fixed !== lastEmitted.current) emit(fixed);
        }
        onBlur?.(e);
      }}
      trailing={
        showStepper ? (
          <>
            <IconButton
              icon="minus"
              variant="tonal"
              accessibilityLabel={t('field.decrease', { label })}
              disabled={disabled || (min !== undefined && current !== null && current <= min)}
              onPress={() => bump(-1)}
              haptic="select"
              testID={testID ? `${testID}-dec` : undefined}
            />
            <IconButton
              icon="plus"
              variant="tonal"
              accessibilityLabel={t('field.increase', { label })}
              disabled={disabled || (max !== undefined && current !== null && current >= max)}
              onPress={() => bump(1)}
              haptic="select"
              testID={testID ? `${testID}-inc` : undefined}
            />
          </>
        ) : null
      }
    />
  );
}
