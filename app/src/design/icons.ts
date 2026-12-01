/**
 * Chrono Karting pictograms — « Cockpit » set, generated from `.design/icons/*.svg` (24 × 24
 * grid, 1.75 pt stroke, square caps and mitred joins, filled only where the SVG says so).
 * `stroke` paths are outlined, `fill` paths are filled with the same colour.
 * Regenerate after editing the SVGs: `node app/scripts/gen-icons.mjs`.
 */
export interface IconDef {
  stroke?: readonly string[];
  fill?: readonly string[];
}

export const icons = {
  chrono: {
    stroke: [
      'M4.5 13.5a7.5 7.5 0 1 0 15 0a7.5 7.5 0 1 0 -15 0z',
      'M10 2.5h4',
      'M12 2.5v3.5',
      'M12 13.5l3-3',
      'M18.5 5.5l1.5 1.5',
    ],
  },
  flag: {
    stroke: ['M5 21V4', 'M5 4h13v9H5'],
    fill: [
      'M5 4h4.33v3h-4.33z',
      'M13.67 4h4.33v3h-4.33z',
      'M9.33 7h4.33v3h-4.33z',
      'M5 10h4.33v3h-4.33z',
      'M13.67 10h4.33v3h-4.33z',
    ],
  },
  track: {
    stroke: [
      'M7 3h7a4 4 0 0 1 0 8h-4a1.5 1.5 0 0 0 0 3h7a3.5 3.5 0 0 1 0 7H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4z',
    ],
  },
  sector: {
    stroke: ['M3 18c4 0 5-11 9-11s5 11 9 11', 'M8.5 9.5l-2.5-2', 'M15.5 9.5l2.5-2'],
    fill: ['M10 7a2 2 0 1 0 4 0a2 2 0 1 0 -4 0z'],
  },
  box: {
    stroke: ['M7 3h10a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3z', 'M8 16h8'],
    fill: ['M10 9a2 2 0 1 0 4 0a2 2 0 1 0 -4 0z'],
  },
  bluetooth: { stroke: ['M7 7l10 10-5 5V2l5 5L7 17'] },
  gps: {
    stroke: [
      'M12 21.5s-6.5-6-6.5-11.5a6.5 6.5 0 0 1 13 0c0 5.5-6.5 11.5-6.5 11.5z',
      'M9.5 10a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0z',
    ],
  },
  battery: {
    stroke: [
      'M4 7h13a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z',
      'M22 10.5v3',
    ],
    fill: ['M5 10h8v4H5z'],
  },
  settings: {
    stroke: [
      'M4 6h9',
      'M17 6h3',
      'M15 4v4',
      'M4 12h3',
      'M11 12h9',
      'M9 10v4',
      'M4 18h11',
      'M19 18h1',
      'M17 16v4',
    ],
  },
  gear: {
    stroke: [
      'M21.41 10.66L21.41 13.34L18.97 13.79L18.20 15.67L19.60 17.70L17.70 19.60L15.67 18.20L13.79 18.97L13.34 21.41L10.66 21.41L10.21 18.97L8.33 18.20L6.30 19.60L4.40 17.70L5.80 15.67L5.03 13.79L2.59 13.34L2.59 10.66L5.03 10.21L5.80 8.33L4.40 6.30L6.30 4.40L8.33 5.80L10.21 5.03L10.66 2.59L13.34 2.59L13.79 5.03L15.67 5.80L17.70 4.40L19.60 6.30L18.20 8.33L18.97 10.21z',
      'M9 12a3 3 0 1 0 6 0a3 3 0 1 0 -6 0z',
    ],
  },
  share: {
    stroke: [
      'M15.5 5a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0z',
      'M3.5 12a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0z',
      'M15.5 19a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0z',
      'M8.2 10.8l7.6-4.6',
      'M8.2 13.2l7.6 4.6',
    ],
  },
  export: { stroke: ['M12 15V3', 'M7 8l5-5 5 5', 'M4 14v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5'] },
  import: { stroke: ['M12 3v12', 'M7 10l5 5 5-5', 'M4 14v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5'] },
  kart: {
    stroke: [
      'M3.5 17.5a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0z',
      'M15.5 17.5a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0z',
      'M2.5 14h5l3-5h3.5l3 5h4.5',
      'M14 9l2-3.5',
    ],
    fill: ['M9.75 5.5a1.75 1.75 0 1 0 3.5 0a1.75 1.75 0 1 0 -3.5 0z'],
  },
  weather: {
    stroke: [
      'M8 20h9a4 4 0 0 0 .5-7.97A5.5 5.5 0 0 0 7.1 13.6 3.2 3.2 0 0 0 8 20z',
      'M7 3v1.5',
      'M2.5 7.5H4',
      'M3.8 3.8l1 1',
      'M10.2 3.8l-1 1',
    ],
  },
  tyre: {
    stroke: [
      'M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0z',
      'M8.5 12a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0 -7 0z',
      'M12 3v3',
      'M12 18v3',
      'M3 12h3',
      'M18 12h3',
    ],
  },
  trophy: {
    stroke: [
      'M7 4h10v5a5 5 0 0 1-10 0V4z',
      'M7 6H4v1a3 3 0 0 0 3 3',
      'M17 6h3v1a3 3 0 0 1-3 3',
      'M12 14v6',
      'M8 20.5h8',
    ],
  },
  map: { stroke: ['M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3V6z', 'M9 3v15', 'M15 6v15'] },
  chart: { stroke: ['M4 4v16h16', 'M7.5 15l3.5-4 3 2.5 5-6.5'] },
  speed: { stroke: ['M4 18a8 8 0 1 1 16 0', 'M12 18l4.5-5', 'M6.5 12.5l1 .8', 'M12 8.5v1.3'] },
  play: {
    fill: ['M7 4.6v14.8a1 1 0 0 0 1.53.85l11.8-7.4a1 1 0 0 0 0-1.7L8.53 3.75A1 1 0 0 0 7 4.6z'],
  },
  pause: { fill: ['M6 4h4v16H6z', 'M14 4h4v16h-4z'] },
  stop: { fill: ['M7 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z'] },
  plus: { stroke: ['M12 5v14', 'M5 12h14'] },
  minus: { stroke: ['M5 12h14'] },
  chevronLeft: { stroke: ['M15 6l-6 6 6 6'] },
  chevronRight: { stroke: ['M9 6l6 6-6 6'] },
  chevronUp: { stroke: ['M6 15l6-6 6 6'] },
  chevronDown: { stroke: ['M6 9l6 6 6-6'] },
  close: { stroke: ['M6 6l12 12', 'M18 6L6 18'] },
  check: { stroke: ['M5 12.5l4.5 4.5L19 7'] },
  warning: { stroke: ['M12 3.5l9.5 17h-19L12 3.5z', 'M12 10v4.5', 'M12 17.6v.01'] },
  info: { stroke: ['M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0z', 'M12 11v6', 'M12 7.6v.01'] },
  trash: { stroke: ['M4 7h16', 'M10 3.5h4', 'M6 7l1 13h10l1-13', 'M10 11v5.5', 'M14 11v5.5'] },
  edit: { stroke: ['M4 20h4L19 9l-4-4L4 16v4z', 'M13 7l4 4'] },
  voice: { stroke: ['M4 9h3l5-4v14l-5-4H4V9z', 'M16 8.5a5 5 0 0 1 0 7', 'M19 5.5a9 9 0 0 1 0 13'] },
  arrowUp: { stroke: ['M12 19V5', 'M6 11l6-6 6 6'] },
  arrowDown: { stroke: ['M12 5v14', 'M6 13l6 6 6-6'] },
  more: { fill: ['M3.5 10.5h3v3h-3z', 'M10.5 10.5h3v3h-3z', 'M17.5 10.5h3v3h-3z'] },
} as const satisfies Record<string, IconDef>;

export type IconName = keyof typeof icons;
export const iconNames = Object.keys(icons) as IconName[];
