/**
 * Chrono Karting design system. Feature code imports ONLY from '@/design'.
 * See ./README.md for principles, tokens, components and accessibility measurements.
 */
export * from './contract';

// tokens, theme, fonts, helpers
export * from './tokens';
export * from './theme';
export { useDesignFonts, designFontMap } from './fonts';
export { haptic, type HapticKind } from './haptics';
export * from './format';
export { compose, contrastRatio, luminance, mix, withAlpha, simulateColorVision } from './color';
export { liveFigureColor, FLASH_WHITE_AT } from './liveFigures';
export { icons, iconNames, type IconName, type IconDef } from './icons';
export { projectTrace, simplify, speedRuns, toPathD } from './trace';
export type { TraceInputPoint, ProjectedPoint } from './trace';

// components
export * from './components/Text';
export * from './components/NumericText';
export * from './components/Icon';
export * from './components/Button';
export * from './components/IconButton';
export * from './components/Card';
export * from './components/Metric';
export * from './components/DeltaBadge';
export * from './components/ListItem';
export * from './components/SectionHeader';
export * from './components/Segmented';
export * from './components/Toggle';
export * from './components/TextField';
export * from './components/NumberField';
export * from './components/Chip';
export * from './components/Badge';
export * from './components/LapRow';
export * from './components/TabBar';
export * from './components/Sheet';
export * from './components/EmptyState';
export * from './components/SignalIndicator';
export * from './components/BatteryIndicator';
export * from './components/SegmentedGauge';
export * from './components/Divider';
export * from './components/Screen';
export * from './components/TraceThumbnail';
export * from './components/ActivityCard';
export * from './components/LiveDisplay';
export * from './components/ShareCard';
export * from './components/BrandMark';
export { Gallery } from './Gallery';

// motion system (owner: motion agent) — see ./motion/README.md
export * from './motion';
