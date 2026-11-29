/**
 * Labelled text input (the design system has no input component yet).
 * Uses only theme tokens; 44 pt minimum height.
 */
import { TextInput, View } from 'react-native';

import { Text, useTheme } from '@/design';

export function Field({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType = 'default',
  multiline,
  unit,
  testID,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  keyboardType?: 'default' | 'numeric' | 'decimal-pad' | 'number-pad';
  multiline?: boolean;
  unit?: string;
  testID?: string;
}) {
  const t = useTheme();
  return (
    <View style={{ gap: t.space(1), flexGrow: 1, flexBasis: 140 }}>
      <Text variant="label" color="textDim">
        {label}
      </Text>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          minHeight: t.hitSlop,
          borderRadius: t.radius.md,
          borderWidth: 1,
          borderColor: t.colors.border,
          backgroundColor: t.colors.surface,
          paddingHorizontal: t.space(3),
        }}
      >
        <TextInput
          testID={testID}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={t.colors.textDim}
          keyboardType={keyboardType}
          multiline={multiline}
          accessibilityLabel={label}
          style={{
            flex: 1,
            color: t.colors.text,
            fontFamily: t.fonts.text,
            fontSize: 16,
            paddingVertical: t.space(2),
            minHeight: multiline ? 88 : undefined,
            textAlignVertical: multiline ? 'top' : 'center',
          }}
        />
        {unit ? <Text color="textDim">{unit}</Text> : null}
      </View>
    </View>
  );
}

/** Parses a user-typed decimal ("2,5" or "2.5"); empty → null. */
export function parseDecimal(s: string): number | null {
  const v = s.trim().replace(',', '.');
  if (!v) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
