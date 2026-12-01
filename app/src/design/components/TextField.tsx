import { forwardRef, useState, type ComponentRef, type ReactNode } from 'react';
import {
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';

import { useTheme } from '../theme';
import { Text } from './Text';

export type TextFieldKeyboard = 'default' | 'numeric' | 'decimal-pad' | 'number-pad';

export interface TextFieldProps extends Omit<
  TextInputProps,
  'style' | 'value' | 'onChangeText' | 'editable' | 'keyboardType' | 'placeholderTextColor'
> {
  /** Visible label above the field; also the input's accessibility label. */
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  keyboardType?: TextFieldKeyboard;
  multiline?: boolean;
  /** Unit shown at the right edge (`bar`, `°C`, `km/h`). Visible, not part of the value. */
  unit?: string;
  /** Helper text under the field (hidden while an error is shown). */
  hint?: string;
  /** Error message: red border + message under the field, announced to screen readers. */
  error?: string | null;
  disabled?: boolean;
  /** Tabular figures in the input (on by default for numeric keyboards). */
  tabular?: boolean;
  /** Content after the input box, on the same row (e.g. stepper buttons). */
  trailing?: ReactNode;
  /** Outer container (use `{ flex: 1 }` for fields sharing a row). */
  style?: StyleProp<ViewStyle>;
  inputStyle?: StyleProp<TextStyle>;
  testID?: string;
}

const MULTILINE_MIN = 88;
/** Field height of the direction (48 pt; the hit target is 44). */
const FIELD_HEIGHT = 48;

/**
 * Labelled text input: 44 pt minimum height, themed, focus ring, error and disabled states.
 * Drop-in replacement for the former `features/common/Field` (same props, plus extras).
 */
export const TextField = forwardRef<ComponentRef<typeof TextInput>, TextFieldProps>(
  function TextField(
    {
      label,
      value,
      onChangeText,
      placeholder,
      keyboardType = 'default',
      multiline,
      unit,
      hint,
      error,
      disabled = false,
      tabular,
      trailing,
      style,
      inputStyle,
      testID,
      onFocus,
      onBlur,
      accessibilityHint,
      ...rest
    },
    ref,
  ) {
    const theme = useTheme();
    const { colors, space, radius, typography } = theme;
    const [focused, setFocused] = useState(false);
    const hasError = !!error;
    const numeric = tabular ?? keyboardType !== 'default';
    const body = typography.body;
    // interactive outline = textFaint (never `border`)
    const borderColor = hasError ? colors.danger : focused ? colors.accent : colors.textFaint;
    const ring = focused || hasError;
    const below = hasError ? error : hint;
    const a11yHint = [hasError ? error : null, hint, accessibilityHint].filter(Boolean).join('. ');

    return (
      <View style={[{ gap: space(1), opacity: disabled ? 0.4 : 1 }, style]}>
        <Text variant="label" color={hasError ? 'danger' : 'textDim'}>
          {label}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2) }}>
          <View
            testID={testID ? `${testID}-box` : undefined}
            style={{
              flex: 1,
              flexDirection: 'row',
              alignItems: multiline ? 'flex-start' : 'center',
              minHeight: multiline ? MULTILINE_MIN : FIELD_HEIGHT,
              borderRadius: radius.sm,
              // 2 pt ring when focused / in error; padding shrinks by 1 so the text does not move.
              borderWidth: ring ? 2 : 1,
              borderColor,
              backgroundColor: colors.surface,
              paddingHorizontal: space(3) - (ring ? 1 : 0),
              gap: space(2),
            }}
          >
            <TextInput
              ref={ref}
              testID={testID}
              value={value}
              onChangeText={onChangeText}
              placeholder={placeholder}
              placeholderTextColor={colors.textDim}
              keyboardType={keyboardType}
              multiline={multiline}
              editable={!disabled}
              selectionColor={colors.accent}
              cursorColor={colors.accent}
              accessibilityLabel={label}
              accessibilityHint={a11yHint || undefined}
              accessibilityState={{ disabled }}
              allowFontScaling
              maxFontSizeMultiplier={body.maxFontSizeMultiplier}
              onFocus={(e) => {
                setFocused(true);
                onFocus?.(e);
              }}
              onBlur={(e) => {
                setFocused(false);
                onBlur?.(e);
              }}
              style={[
                {
                  flex: 1,
                  color: colors.text,
                  fontFamily: body.fontFamily,
                  fontSize: body.fontSize,
                  paddingVertical: space(2),
                  minHeight: multiline ? MULTILINE_MIN - 4 : FIELD_HEIGHT - 4,
                  textAlignVertical: multiline ? 'top' : 'center',
                },
                numeric ? { fontVariant: ['tabular-nums', 'lining-nums'] } : null,
                inputStyle,
              ]}
              {...rest}
            />
            {unit ? (
              <Text
                color="textDim"
                style={multiline ? { paddingTop: space(2) } : undefined}
                testID={testID ? `${testID}-unit` : undefined}
              >
                {unit}
              </Text>
            ) : null}
          </View>
          {trailing}
        </View>
        {below ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(1) }}>
            {hasError ? (
              <Text variant="caption" color="danger" accessibilityElementsHidden>
                ▲
              </Text>
            ) : null}
            <Text
              variant="caption"
              color={hasError ? 'danger' : 'textDim'}
              accessibilityLiveRegion={hasError ? 'polite' : 'none'}
              testID={testID ? `${testID}-${hasError ? 'error' : 'hint'}` : undefined}
              style={{ flex: 1 }}
            >
              {below}
            </Text>
          </View>
        ) : null}
      </View>
    );
  },
);
