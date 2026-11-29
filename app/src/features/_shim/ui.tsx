/**
 * TEMPORARY shim of the design system components (names/props from .team/briefs/design.md § 4).
 * Deliberately minimal. The lead swaps `@/features/_shim` for `@/design` at merge.
 */
import { useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  Switch,
  Text as RNText,
  TextInput,
  View,
  type StyleProp,
  type TextProps as RNTextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import Animated, { useAnimatedProps, type SharedValue } from 'react-native-reanimated';
import Svg, { Circle, Path, Polyline, Rect } from 'react-native-svg';
import * as Haptics from 'expo-haptics';

import type { LatLon } from '@chrono/timing-core';
import type { SignalQuality } from '@/services/contracts';

import { formatRunningClock } from '../common/clock';
import { delta as fmtDelta, lap as fmtLap } from '../common/format';
import { useTheme } from './theme';

// ------------------------------------------------------------------ Screen
export function Screen({
  children,
  scroll = false,
  edges = ['top', 'left', 'right'],
  padded = true,
  testID,
  style,
}: {
  children: ReactNode;
  scroll?: boolean;
  edges?: Edge[];
  padded?: boolean;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();
  const pad = padded ? t.space(4) : 0;
  return (
    <SafeAreaView edges={edges} style={{ flex: 1, backgroundColor: t.colors.bg }} testID={testID}>
      {scroll ? (
        <ScrollView
          contentContainerStyle={[{ padding: pad, gap: t.space(3), paddingBottom: 48 }, style]}
          keyboardShouldPersistTaps="handled"
        >
          {children}
        </ScrollView>
      ) : (
        <View style={[{ flex: 1, padding: pad, gap: t.space(3) }, style]}>{children}</View>
      )}
    </SafeAreaView>
  );
}

// ------------------------------------------------------------------ Text
export type TextVariant = 'display' | 'title' | 'body' | 'label' | 'caption';
const sizes: Record<TextVariant, TextStyle> = {
  display: { fontSize: 32, fontWeight: '800' },
  title: { fontSize: 20, fontWeight: '700' },
  body: { fontSize: 16 },
  label: { fontSize: 14, fontWeight: '600' },
  caption: { fontSize: 12 },
};

export function Text({
  variant = 'body',
  dim,
  color,
  style,
  ...rest
}: RNTextProps & { variant?: TextVariant; dim?: boolean; color?: string }) {
  const t = useTheme();
  return (
    <RNText
      {...rest}
      style={[
        sizes[variant],
        { color: color ?? (dim ? t.colors.textDim : t.colors.text), fontFamily: t.fonts.text },
        style,
      ]}
    />
  );
}

// ------------------------------------------------------------------ NumericText
export type NumericSize = 'xl' | 'l' | 'm' | 's';
const numSizes: Record<NumericSize, number> = { xl: 96, l: 48, m: 28, s: 18 };

export function NumericText({
  value,
  size = 'm',
  color,
  monospaceDigits = true,
  style,
  ...rest
}: Omit<RNTextProps, 'children'> & {
  value: string;
  size?: NumericSize;
  color?: string;
  monospaceDigits?: boolean;
}) {
  const t = useTheme();
  return (
    <RNText
      {...rest}
      adjustsFontSizeToFit
      numberOfLines={1}
      style={[
        {
          fontSize: numSizes[size],
          fontWeight: '700',
          color: color ?? t.colors.text,
          fontFamily: t.fonts.numeric,
          fontVariant: monospaceDigits ? ['tabular-nums'] : undefined,
        },
        style,
      ]}
    >
      {value}
    </RNText>
  );
}

// ------------------------------------------------------------------ Icon
export type IconName =
  | 'chrono'
  | 'flag'
  | 'track'
  | 'sector'
  | 'box'
  | 'bluetooth'
  | 'gps'
  | 'battery'
  | 'settings'
  | 'share'
  | 'export'
  | 'import'
  | 'kart'
  | 'weather'
  | 'tyre'
  | 'gear'
  | 'trophy'
  | 'map'
  | 'chart'
  | 'play'
  | 'pause'
  | 'stop'
  | 'plus'
  | 'chevron-right'
  | 'chevron-left'
  | 'close'
  | 'check'
  | 'warning'
  | 'info'
  | 'trash'
  | 'edit'
  | 'voice';

const paths: Partial<Record<IconName, string>> = {
  play: 'M7 4l13 8-13 8z',
  stop: 'M6 6h12v12H6z',
  pause: 'M6 5h4v14H6zM14 5h4v14h-4z',
  plus: 'M11 4h2v16h-2zM4 11h16v2H4z',
  close:
    'M5 6.4L6.4 5 12 10.6 17.6 5 19 6.4 13.4 12 19 17.6 17.6 19 12 13.4 6.4 19 5 17.6 10.6 12z',
  check: 'M9 16.2l-4.2-4.2-1.4 1.4L9 19 21 7l-1.4-1.4z',
  'chevron-right': 'M9 6l6 6-6 6-1.4-1.4 4.6-4.6-4.6-4.6z',
  'chevron-left': 'M15 6l-6 6 6 6 1.4-1.4L11.8 12l4.6-4.6z',
  flag: 'M5 3h2v18H5zM8 4h11l-2 4 2 4H8z',
  trash: 'M6 7h12l-1 14H7zM9 3h6l1 2h4v2H4V5h4z',
  edit: 'M4 17.2V20h2.8l8.3-8.3-2.8-2.8zM17.7 9.1l-2.8-2.8 1.4-1.4a1 1 0 011.4 0l1.4 1.4a1 1 0 010 1.4z',
  warning: 'M12 2L1 21h22zM11 9h2v6h-2zm0 8h2v2h-2z',
  info: 'M11 10h2v8h-2zm0-4h2v2h-2zM12 2a10 10 0 100 20 10 10 0 000-20z',
};

export function Icon({
  name,
  size = 24,
  color,
}: {
  name: IconName;
  size?: number;
  color?: string;
}) {
  const t = useTheme();
  const c = color ?? t.colors.text;
  const d = paths[name];
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityElementsHidden>
      {d ? <Path d={d} fill={c} /> : <Circle cx={12} cy={12} r={7} stroke={c} strokeWidth={2} />}
    </Svg>
  );
}

// ------------------------------------------------------------------ Button
export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export function Button({
  title,
  onPress,
  onLongPress,
  delayLongPress,
  variant = 'primary',
  size = 'md',
  loading,
  disabled,
  icon,
  haptic = true,
  testID,
  accessibilityLabel,
  accessibilityHint,
  style,
}: {
  title: string;
  onPress?: () => void;
  onLongPress?: () => void;
  delayLongPress?: number;
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  disabled?: boolean;
  icon?: IconName;
  haptic?: boolean;
  testID?: string;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();
  const bg =
    variant === 'primary'
      ? t.colors.accent
      : variant === 'danger'
        ? t.colors.danger
        : variant === 'secondary'
          ? t.colors.surfaceAlt
          : 'transparent';
  const fg =
    variant === 'primary' ? t.colors.onAccent : variant === 'danger' ? '#fff' : t.colors.text;
  const h = size === 'lg' ? 60 : size === 'sm' ? 44 : 50;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!disabled || !!loading, busy: !!loading }}
      disabled={disabled || loading}
      onPress={() => {
        if (haptic) void Haptics.selectionAsync().catch(() => {});
        onPress?.();
      }}
      onLongPress={onLongPress}
      delayLongPress={delayLongPress}
      style={({ pressed }) => [
        {
          minHeight: h,
          paddingHorizontal: t.space(4),
          borderRadius: t.radius.md,
          backgroundColor: bg,
          borderWidth: variant === 'ghost' ? 1 : 0,
          borderColor: t.colors.border,
          alignItems: 'center',
          justifyContent: 'center',
          flexDirection: 'row',
          gap: t.space(2),
          opacity: disabled ? 0.4 : pressed ? 0.75 : 1,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <>
          {icon ? <Icon name={icon} size={20} color={fg} /> : null}
          <Text variant="label" color={fg} style={{ fontSize: size === 'lg' ? 18 : 15 }}>
            {title}
          </Text>
        </>
      )}
    </Pressable>
  );
}

export function IconButton({
  icon,
  onPress,
  accessibilityLabel,
  testID,
  size = 24,
  color,
}: {
  icon: IconName;
  onPress: () => void;
  accessibilityLabel: string;
  testID?: string;
  size?: number;
  color?: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      hitSlop={8}
      style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
    >
      <Icon name={icon} size={size} color={color} />
    </Pressable>
  );
}

// ------------------------------------------------------------------ Card & lists
export function Card({
  children,
  onPress,
  testID,
  accessibilityLabel,
  style,
}: {
  children: ReactNode;
  onPress?: () => void;
  testID?: string;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();
  const base: ViewStyle = {
    backgroundColor: t.colors.surface,
    borderRadius: t.radius.lg,
    padding: t.space(4),
    gap: t.space(2),
    borderWidth: 1,
    borderColor: t.colors.border,
  };
  if (!onPress)
    return (
      <View testID={testID} style={[base, style]} accessibilityLabel={accessibilityLabel}>
        {children}
      </View>
    );
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [base, { opacity: pressed ? 0.8 : 1 }, style]}
    >
      {children}
    </Pressable>
  );
}

/** Mini SVG outline of a track/trace, normalised into the box. */
export function TraceThumb({
  points,
  width = 72,
  height = 72,
  color,
}: {
  points: readonly LatLon[];
  width?: number;
  height?: number;
  color?: string;
}) {
  const t = useTheme();
  if (points.length < 2) {
    return (
      <View style={{ width, height, borderRadius: 8, backgroundColor: t.colors.surfaceAlt }} />
    );
  }
  const lats = points.map((p) => p.lat);
  const lons = points.map((p) => p.lon);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLon = Math.min(...lons);
  const maxLon = Math.max(...lons);
  const k = Math.cos(((minLat + maxLat) / 2) * (Math.PI / 180));
  const w = Math.max((maxLon - minLon) * k, 1e-9);
  const h = Math.max(maxLat - minLat, 1e-9);
  const s = Math.min((width - 8) / w, (height - 8) / h);
  const ox = (width - w * s) / 2;
  const oy = (height - h * s) / 2;
  const pts = points
    .map((p) => `${ox + (p.lon - minLon) * k * s},${height - oy - (p.lat - minLat) * s}`)
    .join(' ');
  return (
    <Svg width={width} height={height} accessibilityElementsHidden>
      <Rect width={width} height={height} rx={8} fill={t.colors.surfaceAlt} />
      <Polyline points={pts} fill="none" stroke={color ?? t.colors.accent} strokeWidth={2} />
    </Svg>
  );
}

export function ActivityCard({
  title,
  subtitle,
  outline,
  metrics,
  onPress,
  testID,
  highlight,
}: {
  title: string;
  subtitle?: string;
  outline?: readonly LatLon[] | null;
  metrics: { label: string; value: string; testID?: string }[];
  onPress?: () => void;
  testID?: string;
  highlight?: boolean;
}) {
  const t = useTheme();
  return (
    <Card
      onPress={onPress}
      testID={testID}
      accessibilityLabel={[title, subtitle, ...metrics.map((m) => `${m.label} ${m.value}`)]
        .filter(Boolean)
        .join(', ')}
      style={highlight ? { borderColor: t.colors.personalBest } : undefined}
    >
      <View style={{ flexDirection: 'row', gap: t.space(3), alignItems: 'center' }}>
        <TraceThumb points={outline ?? []} />
        <View style={{ flex: 1 }}>
          <Text variant="label" numberOfLines={1}>
            {title}
          </Text>
          {subtitle ? (
            <Text variant="caption" dim>
              {subtitle}
            </Text>
          ) : null}
        </View>
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {metrics.map((m) => (
          <Metric key={m.label} label={m.label} value={m.value} size="s" testID={m.testID} />
        ))}
      </View>
    </Card>
  );
}

export function Metric({
  label,
  value,
  unit,
  deltaMs,
  size = 'm',
  color,
  testID,
}: {
  label: string;
  value: string;
  unit?: string;
  deltaMs?: number | null;
  size?: NumericSize;
  color?: string;
  testID?: string;
}) {
  return (
    <View
      accessible
      accessibilityLabel={`${label} ${value}${unit ? ` ${unit}` : ''}`}
      style={{ gap: 2, flexShrink: 1 }}
    >
      <Text variant="caption" dim>
        {label}
      </Text>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 4 }}>
        <NumericText value={value} size={size} color={color} testID={testID} />
        {unit ? (
          <Text variant="caption" dim>
            {unit}
          </Text>
        ) : null}
      </View>
      {deltaMs != null ? <DeltaBadge deltaMs={deltaMs} /> : null}
    </View>
  );
}

export function DeltaBadge({ deltaMs, testID }: { deltaMs: number | null; testID?: string }) {
  const t = useTheme();
  if (deltaMs == null) return null;
  const c = deltaMs < 0 ? t.colors.faster : deltaMs > 0 ? t.colors.slower : t.colors.textDim;
  return (
    <View
      testID={testID}
      style={{
        alignSelf: 'flex-start',
        paddingHorizontal: 6,
        paddingVertical: 2,
        borderRadius: t.radius.pill,
        backgroundColor: c,
      }}
    >
      <NumericText value={fmtDelta(deltaMs)} size="s" color="#fff" style={{ fontSize: 12 }} />
    </View>
  );
}

export function ListItem({
  title,
  subtitle,
  right,
  onPress,
  icon,
  testID,
  accessibilityLabel,
}: {
  title: string;
  subtitle?: string;
  right?: ReactNode;
  onPress?: () => void;
  icon?: IconName;
  testID?: string;
  accessibilityLabel?: string;
}) {
  const t = useTheme();
  const content = (
    <>
      {icon ? <Icon name={icon} size={22} color={t.colors.textDim} /> : null}
      <View style={{ flex: 1 }}>
        <Text>{title}</Text>
        {subtitle ? (
          <Text variant="caption" dim>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right}
      {onPress && !right ? <Icon name="chevron-right" color={t.colors.textDim} /> : null}
    </>
  );
  const style: ViewStyle = {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: t.space(3),
    paddingVertical: t.space(2),
  };
  if (!onPress)
    return (
      <View style={style} testID={testID} accessible accessibilityLabel={accessibilityLabel}>
        {content}
      </View>
    );
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? (subtitle ? `${title}, ${subtitle}` : title)}
      style={({ pressed }) => [style, { opacity: pressed ? 0.7 : 1 }]}
    >
      {content}
    </Pressable>
  );
}

export function SectionHeader({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <View
      style={{
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginTop: 8,
      }}
    >
      <Text variant="label" dim accessibilityRole="header">
        {title.toUpperCase()}
      </Text>
      {action}
    </View>
  );
}

export function Divider() {
  const t = useTheme();
  return <View style={{ height: 1, backgroundColor: t.colors.border }} />;
}

// ------------------------------------------------------------------ inputs
export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  testID,
  accessibilityLabel,
}: {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  testID?: string;
  accessibilityLabel?: string;
}) {
  const t = useTheme();
  return (
    <View
      testID={testID}
      accessibilityRole="radiogroup"
      accessibilityLabel={accessibilityLabel}
      style={{
        flexDirection: 'row',
        backgroundColor: t.colors.surfaceAlt,
        borderRadius: t.radius.md,
        padding: 3,
      }}
    >
      {options.map((o) => {
        const sel = o.value === value;
        return (
          <Pressable
            key={String(o.value)}
            testID={testID ? `${testID}-${String(o.value)}` : undefined}
            accessibilityRole="radio"
            accessibilityState={{ selected: sel }}
            accessibilityLabel={o.label}
            onPress={() => onChange(o.value)}
            style={{
              flex: 1,
              minHeight: 44,
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: t.radius.md - 2,
              backgroundColor: sel ? t.colors.accent : 'transparent',
            }}
          >
            <Text variant="label" color={sel ? t.colors.onAccent : t.colors.text}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Toggle({
  value,
  onValueChange,
  label,
  description,
  testID,
  disabled,
}: {
  value: boolean;
  onValueChange: (v: boolean) => void;
  label: string;
  description?: string;
  testID?: string;
  disabled?: boolean;
}) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 52, gap: t.space(3) }}>
      <View style={{ flex: 1 }}>
        <Text>{label}</Text>
        {description ? (
          <Text variant="caption" dim>
            {description}
          </Text>
        ) : null}
      </View>
      <Switch
        testID={testID}
        value={value}
        onValueChange={onValueChange}
        disabled={disabled}
        accessibilityLabel={label}
        accessibilityHint={description}
        trackColor={{ true: t.colors.accent, false: t.colors.border }}
      />
    </View>
  );
}

export function Chip({
  label,
  selected,
  onPress,
  testID,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  testID?: string;
}) {
  const t = useTheme();
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      accessibilityLabel={label}
      style={{
        minHeight: 36,
        paddingHorizontal: t.space(3),
        borderRadius: t.radius.pill,
        justifyContent: 'center',
        backgroundColor: selected ? t.colors.accent : t.colors.surfaceAlt,
        borderWidth: 1,
        borderColor: selected ? t.colors.accent : t.colors.border,
      }}
      hitSlop={6}
    >
      <Text variant="label" color={selected ? t.colors.onAccent : t.colors.text}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Labelled text field (not in the design brief list; kept here so features stay themed). */
export function Field({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType,
  testID,
  multiline,
  unit,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  keyboardType?: 'default' | 'numeric' | 'decimal-pad' | 'number-pad';
  testID?: string;
  multiline?: boolean;
  unit?: string;
}) {
  const t = useTheme();
  return (
    <View style={{ gap: 4, flex: 1, minWidth: 120 }}>
      <Text variant="caption" dim>
        {label}
        {unit ? ` (${unit})` : ''}
      </Text>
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
          minHeight: multiline ? 88 : 48,
          color: t.colors.text,
          backgroundColor: t.colors.surfaceAlt,
          borderRadius: t.radius.md,
          paddingHorizontal: t.space(3),
          paddingVertical: t.space(2),
          fontSize: 16,
          fontVariant: ['tabular-nums'],
          textAlignVertical: multiline ? 'top' : 'center',
        }}
      />
    </View>
  );
}

// ------------------------------------------------------------------ Sheet / empty
export function Sheet({
  visible,
  onClose,
  title,
  children,
  testID,
  closeLabel,
}: {
  visible: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  testID?: string;
  closeLabel: string;
}) {
  const t = useTheme();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable
        style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' }}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel={closeLabel}
      />
      <View
        testID={testID}
        accessibilityViewIsModal
        style={{
          backgroundColor: t.colors.surface,
          borderTopLeftRadius: t.radius.lg,
          borderTopRightRadius: t.radius.lg,
          padding: t.space(4),
          paddingBottom: t.space(8),
          gap: t.space(3),
          maxHeight: '85%',
        }}
      >
        {title ? (
          <Text variant="title" accessibilityRole="header">
            {title}
          </Text>
        ) : null}
        <ScrollView contentContainerStyle={{ gap: t.space(3) }} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      </View>
    </Modal>
  );
}

export function EmptyState({
  title,
  message,
  action,
  icon = 'info',
  testID,
}: {
  title: string;
  message?: string;
  action?: ReactNode;
  icon?: IconName;
  testID?: string;
}) {
  const t = useTheme();
  return (
    <View testID={testID} style={{ alignItems: 'center', gap: t.space(3), padding: t.space(6) }}>
      <Icon name={icon} size={40} color={t.colors.textDim} />
      <Text variant="title" style={{ textAlign: 'center' }}>
        {title}
      </Text>
      {message ? (
        <Text dim style={{ textAlign: 'center' }}>
          {message}
        </Text>
      ) : null}
      {action}
    </View>
  );
}

// ------------------------------------------------------------------ indicators
export function SignalIndicator({
  quality,
  rateHz,
  label,
  testID,
}: {
  quality: SignalQuality;
  rateHz?: number | null;
  label?: string;
  testID?: string;
}) {
  const t = useTheme();
  const level = { none: 0, poor: 1, fair: 2, good: 3 }[quality];
  const c =
    quality === 'good'
      ? t.colors.signalGood
      : quality === 'fair'
        ? t.colors.signalFair
        : t.colors.signalPoor;
  return (
    <View
      testID={testID}
      accessible
      accessibilityLabel={label ?? `GPS ${quality}${rateHz ? ` ${Math.round(rateHz)} Hz` : ''}`}
      style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 2 }}
    >
      {[1, 2, 3].map((i) => (
        <View
          key={i}
          style={{
            width: 5,
            height: 5 + i * 4,
            borderRadius: 1,
            backgroundColor: i <= level ? c : t.colors.border,
          }}
        />
      ))}
      {rateHz ? (
        <Text variant="caption" dim style={{ marginLeft: 4, fontVariant: ['tabular-nums'] }}>
          {`${Math.round(rateHz)} Hz`}
        </Text>
      ) : null}
    </View>
  );
}

export function BatteryIndicator({
  pct,
  charging,
  testID,
}: {
  pct: number | null;
  charging?: boolean;
  testID?: string;
}) {
  const t = useTheme();
  if (pct == null) return null;
  const c = pct <= 15 ? t.colors.danger : pct <= 30 ? t.colors.warning : t.colors.signalGood;
  return (
    <View
      testID={testID}
      accessible
      accessibilityLabel={`${pct} %${charging ? ' ⚡' : ''}`}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
    >
      <View
        style={{
          width: 26,
          height: 12,
          borderRadius: 3,
          borderWidth: 1,
          borderColor: t.colors.textDim,
          padding: 1,
        }}
      >
        <View
          style={{
            width: `${Math.max(4, pct)}%`,
            height: '100%',
            backgroundColor: c,
            borderRadius: 2,
          }}
        />
      </View>
      <Text variant="caption" dim style={{ fontVariant: ['tabular-nums'] }}>
        {`${pct}%${charging ? ' +' : ''}`}
      </Text>
    </View>
  );
}

// ------------------------------------------------------------------ LiveDisplay
const AnimatedTextInput = Animated.createAnimatedComponent(TextInput);

/** Text driven by a Reanimated shared value (ms) on the UI thread, no React re-render. */
export function RunningClock({
  ms,
  fontSize,
  color,
  testID,
}: {
  ms: SharedValue<number>;
  fontSize: number;
  color: string;
  testID?: string;
}) {
  const animatedProps = useAnimatedProps(() => {
    const text = formatRunningClock(ms.value);
    return { text, defaultValue: text } as never;
  });
  return (
    <AnimatedTextInput
      testID={testID}
      editable={false}
      underlineColorAndroid="transparent"
      animatedProps={animatedProps}
      accessible={false}
      style={{
        fontSize,
        fontWeight: '800',
        color,
        fontVariant: ['tabular-nums'],
        padding: 0,
        textAlign: 'center',
      }}
    />
  );
}

export function LiveDisplay({
  lapTimeMs,
  lapTimeSv,
  deltaMs,
  lastLapMs,
  bestLapMs,
  predictedMs,
  lapN,
  sector,
  signal,
  rateHz,
  labels,
}: {
  lapTimeMs: number;
  /** optional Reanimated shared value driving the running clock at 60 fps */
  lapTimeSv?: SharedValue<number>;
  deltaMs: number | null;
  lastLapMs: number | null;
  bestLapMs: number | null;
  predictedMs: number | null;
  lapN: number;
  sector: number;
  signal: SignalQuality;
  rateHz?: number;
  labels: { lap: string; last: string; best: string; predicted: string; sector: string };
}) {
  const t = useTheme();
  const bg =
    deltaMs == null
      ? t.colors.bg
      : deltaMs < 0
        ? t.colors.faster
        : deltaMs > 0
          ? t.colors.slower
          : t.colors.bg;
  const [w, setW] = useState(0);
  const clockSize = Math.max(48, Math.min(160, w / 5.2));
  return (
    <View
      testID="live-display"
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
      style={{ flex: 1, backgroundColor: t.colors.bg, padding: 12, gap: 8 }}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text variant="title" testID="live-lap-n">{`${labels.lap} ${lapN}`}</Text>
        <Text variant="title" testID="live-sector">{`${labels.sector} ${sector + 1}`}</Text>
        <SignalIndicator quality={signal} rateHz={rateHz} testID="live-signal" />
      </View>
      <View
        style={{
          flex: 1,
          borderRadius: t.radius.lg,
          backgroundColor: bg,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {lapTimeSv ? (
          <RunningClock
            ms={lapTimeSv}
            fontSize={clockSize}
            color={t.colors.text}
            testID="live-clock"
          />
        ) : (
          <NumericText
            value={formatRunningClock(lapTimeMs)}
            size="xl"
            style={{ fontSize: clockSize }}
            testID="live-clock"
          />
        )}
        <NumericText
          testID="live-delta"
          value={deltaMs == null ? '—' : fmtDelta(deltaMs)}
          size="l"
          accessibilityLiveRegion="polite"
        />
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-around' }}>
        <Metric label={labels.last} value={fmtLap(lastLapMs)} testID="live-last-lap" />
        <Metric
          label={labels.best}
          value={fmtLap(bestLapMs)}
          color={t.colors.personalBest}
          testID="live-best-lap"
        />
        <Metric label={labels.predicted} value={fmtLap(predictedMs)} testID="live-predicted" />
      </View>
    </View>
  );
}

// ------------------------------------------------------------------ ShareCard
export function ShareCard({
  trackName,
  date,
  bestLap,
  outline,
  stats,
  brand,
}: {
  trackName: string;
  date: string;
  bestLap: string;
  outline: readonly LatLon[];
  stats: { label: string; value: string }[];
  brand: string;
}) {
  const t = useTheme();
  return (
    <View
      style={{
        width: 360,
        padding: 24,
        gap: 12,
        backgroundColor: t.colors.bg,
        borderRadius: 24,
      }}
    >
      <Text variant="caption" dim>
        {date}
      </Text>
      <Text variant="display">{trackName}</Text>
      <TraceThumb points={outline} width={312} height={200} />
      <NumericText value={bestLap} size="l" color={t.colors.personalBest} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {stats.map((s) => (
          <Metric key={s.label} label={s.label} value={s.value} size="s" />
        ))}
      </View>
      <Text variant="caption" dim style={{ textAlign: 'right' }}>
        {brand}
      </Text>
    </View>
  );
}
