import type { AccentColor } from './themeTokens';

export type CardPaperStyle = 'clean' | 'note' | 'cotton' | 'grid';

export const CARD_PAPER_STYLES: readonly CardPaperStyle[] = [
  'clean',
  'note',
  'cotton',
  'grid',
] as const;

export function normalizeCardPaperStyle(raw: unknown): CardPaperStyle {
  return raw === 'cotton' || raw === 'grid' || raw === 'clean' || raw === 'note'
    ? raw
    : 'note';
}

export function isNoteStockPaper(style: CardPaperStyle): boolean {
  return style === 'note' || style === 'cotton';
}

export interface CardPaperSlot {
  /** Card base background color */
  bg: string;
  /** Hairline border color harmonized with stock tone */
  border: string;
  /** Ambient radial desk wash tint behind the card stack */
  ambientGlow: string;
  /** Scoped CSS custom properties for ink & translucent vellum controls */
  cssVars: Record<string, string>;
}

export interface CardPaperStackSlots {
  /** Current top card slot (deckCardIndex) */
  current: CardPaperSlot;
  /** Underlying next card slot (deckCardIndex + 1) */
  next: CardPaperSlot;
  /** Underlying third card slot (deckCardIndex + 2) */
  afterNext: CardPaperSlot;
  /** Multi-layer cardstock shadow + top rim specular highlight */
  topShadow: string;
  /** Soft backing card elevation shadow */
  underShadow: string;
  /** CSS texture class applied consistently across all 3 paper layers */
  surfaceClass: string;
}

export interface CardPaperPalette {
  /** Top card base background color (Track A & MCQ) */
  topBg: string;
  /** Top card hairline border color */
  topBorder: string;
  /** Multi-layer cardstock shadow + top rim specular highlight */
  topShadow: string;
  /** CSS texture class for top card surface */
  surfaceClass: string;
  /** Pastel sticky-note backing card A (cool side) */
  underCoolBg: string;
  underCoolBorder: string;
  /** Pastel sticky-note backing card B (warm side) */
  underWarmBg: string;
  underWarmBorder: string;
  /** Soft backing card elevation shadow */
  underShadow: string;
}

export interface StackLayerPose {
  x: number;
  y: number;
  scale: number;
  rot: number;
  opacity: number;
}

export interface CompactStackPoses {
  layer1: StackLayerPose;
  layer2: StackLayerPose;
  layer2Promoted: StackLayerPose;
}

// ============================================================================
// Curated Low-Saturation Stationery Cardstock Pools (Light & Dark)
// Every Light stock guarantees > 10.5:1 contrast with its ink pair.
// Every Dark stock stays low-glare tinted charcoal with soft warm/cool ink.
// ============================================================================

const LIGHT_STOCKS = {
  kraft: {
    bg: '#F2D8B8',
    border: 'rgba(156, 112, 64, 0.14)',
    ambientGlow: 'rgba(228, 172, 108, 0.18)',
    cssVars: {
      '--text-primary': '#261E16',
      '--text-secondary': '#5C4A39',
      '--text-muted': '#78624D',
      '--border-subtle': 'rgba(124, 90, 52, 0.18)',
      '--bg-card': 'rgba(255, 250, 242, 0.62)',
      '--bg-subtle': 'rgba(124, 90, 52, 0.08)',
    },
  },
  honey: {
    bg: '#F3C899',
    border: 'rgba(182, 120, 56, 0.16)',
    ambientGlow: 'rgba(238, 164, 96, 0.18)',
    cssVars: {
      '--text-primary': '#291E13',
      '--text-secondary': '#614830',
      '--text-muted': '#7E6146',
      '--border-subtle': 'rgba(146, 92, 40, 0.18)',
      '--bg-card': 'rgba(255, 250, 242, 0.60)',
      '--bg-subtle': 'rgba(146, 92, 40, 0.08)',
    },
  },
  periwinkle: {
    bg: '#CCD6F5',
    border: 'rgba(100, 116, 178, 0.18)',
    ambientGlow: 'rgba(138, 160, 236, 0.18)',
    cssVars: {
      '--text-primary': '#1C2238',
      '--text-secondary': '#455075',
      '--text-muted': '#616C91',
      '--border-subtle': 'rgba(72, 88, 152, 0.18)',
      '--bg-card': 'rgba(248, 250, 255, 0.64)',
      '--bg-subtle': 'rgba(72, 88, 152, 0.08)',
    },
  },
  sage: {
    bg: '#CCE2D5',
    border: 'rgba(76, 132, 100, 0.18)',
    ambientGlow: 'rgba(116, 186, 148, 0.18)',
    cssVars: {
      '--text-primary': '#172A20',
      '--text-secondary': '#3B5849',
      '--text-muted': '#567465',
      '--border-subtle': 'rgba(56, 110, 82, 0.18)',
      '--bg-card': 'rgba(246, 253, 249, 0.62)',
      '--bg-subtle': 'rgba(56, 110, 82, 0.08)',
    },
  },
  sky: {
    bg: '#CBE0F2',
    border: 'rgba(82, 126, 172, 0.18)',
    ambientGlow: 'rgba(122, 174, 224, 0.18)',
    cssVars: {
      '--text-primary': '#162638',
      '--text-secondary': '#3C5470',
      '--text-muted': '#56708C',
      '--border-subtle': 'rgba(60, 102, 148, 0.18)',
      '--bg-card': 'rgba(246, 251, 255, 0.64)',
      '--bg-subtle': 'rgba(60, 102, 148, 0.08)',
    },
  },
  rose: {
    bg: '#EED2D9',
    border: 'rgba(164, 96, 114, 0.18)',
    ambientGlow: 'rgba(224, 148, 168, 0.17)',
    cssVars: {
      '--text-primary': '#2E1A20',
      '--text-secondary': '#63414C',
      '--text-muted': '#825B67',
      '--border-subtle': 'rgba(144, 76, 96, 0.18)',
      '--bg-card': 'rgba(255, 248, 250, 0.62)',
      '--bg-subtle': 'rgba(144, 76, 96, 0.08)',
    },
  },
  celadon: {
    bg: '#C7E1DF',
    border: 'rgba(68, 132, 130, 0.18)',
    ambientGlow: 'rgba(108, 182, 180, 0.17)',
    cssVars: {
      '--text-primary': '#152A2A',
      '--text-secondary': '#3A5958',
      '--text-muted': '#547574',
      '--border-subtle': 'rgba(54, 110, 108, 0.18)',
      '--bg-card': 'rgba(245, 253, 252, 0.62)',
      '--bg-subtle': 'rgba(54, 110, 108, 0.08)',
    },
  },
  lavender: {
    bg: '#DCD4F2',
    border: 'rgba(122, 102, 176, 0.18)',
    ambientGlow: 'rgba(162, 142, 222, 0.18)',
    cssVars: {
      '--text-primary': '#221C38',
      '--text-secondary': '#4F4670',
      '--text-muted': '#6B628E',
      '--border-subtle': 'rgba(98, 78, 152, 0.18)',
      '--bg-card': 'rgba(250, 248, 255, 0.64)',
      '--bg-subtle': 'rgba(98, 78, 152, 0.08)',
    },
  },
  slateMist: {
    bg: '#D9DEE8',
    border: 'rgba(98, 110, 132, 0.18)',
    ambientGlow: 'rgba(142, 156, 180, 0.16)',
    cssVars: {
      '--text-primary': '#1C222D',
      '--text-secondary': '#464F60',
      '--text-muted': '#626C7E',
      '--border-subtle': 'rgba(78, 90, 112, 0.18)',
      '--bg-card': 'rgba(248, 250, 252, 0.64)',
      '--bg-subtle': 'rgba(78, 90, 112, 0.08)',
    },
  },
  cream: {
    bg: '#EFE5D3',
    border: 'rgba(146, 124, 92, 0.16)',
    ambientGlow: 'rgba(210, 186, 146, 0.16)',
    cssVars: {
      '--text-primary': '#262119',
      '--text-secondary': '#594F41',
      '--text-muted': '#766A5A',
      '--border-subtle': 'rgba(122, 102, 74, 0.18)',
      '--bg-card': 'rgba(255, 252, 246, 0.64)',
      '--bg-subtle': 'rgba(122, 102, 74, 0.08)',
    },
  },
} satisfies Record<string, CardPaperSlot>;

const DARK_STOCKS = {
  kraft: {
    bg: '#2A2520',
    border: 'rgba(244, 224, 196, 0.13)',
    ambientGlow: 'rgba(218, 162, 100, 0.11)',
    cssVars: {
      '--text-primary': '#F5EFE6',
      '--text-secondary': '#C8BCAD',
      '--text-muted': '#A19586',
      '--border-subtle': 'rgba(242, 224, 200, 0.14)',
      '--bg-card': 'rgba(255, 246, 234, 0.06)',
      '--bg-subtle': 'rgba(255, 246, 234, 0.09)',
    },
  },
  terracotta: {
    bg: '#352A21',
    border: 'rgba(240, 196, 148, 0.16)',
    ambientGlow: 'rgba(216, 142, 86, 0.11)',
    cssVars: {
      '--text-primary': '#F7EFE5',
      '--text-secondary': '#CEBDAA',
      '--text-muted': '#A89581',
      '--border-subtle': 'rgba(244, 208, 168, 0.15)',
      '--bg-card': 'rgba(255, 242, 226, 0.06)',
      '--bg-subtle': 'rgba(255, 242, 226, 0.09)',
    },
  },
  periwinkle: {
    bg: '#252C43',
    border: 'rgba(170, 188, 244, 0.18)',
    ambientGlow: 'rgba(124, 152, 240, 0.12)',
    cssVars: {
      '--text-primary': '#EEF2FC',
      '--text-secondary': '#B8C3DE',
      '--text-muted': '#8F9BB8',
      '--border-subtle': 'rgba(176, 194, 246, 0.16)',
      '--bg-card': 'rgba(220, 232, 255, 0.06)',
      '--bg-subtle': 'rgba(220, 232, 255, 0.09)',
    },
  },
  sage: {
    bg: '#212E29',
    border: 'rgba(156, 212, 184, 0.17)',
    ambientGlow: 'rgba(104, 184, 144, 0.11)',
    cssVars: {
      '--text-primary': '#ECF5F0',
      '--text-secondary': '#B3C9BE',
      '--text-muted': '#8AA396',
      '--border-subtle': 'rgba(166, 218, 192, 0.15)',
      '--bg-card': 'rgba(224, 248, 236, 0.06)',
      '--bg-subtle': 'rgba(224, 248, 236, 0.09)',
    },
  },
  sky: {
    bg: '#202B3A',
    border: 'rgba(154, 196, 236, 0.17)',
    ambientGlow: 'rgba(108, 168, 226, 0.12)',
    cssVars: {
      '--text-primary': '#ECF3FA',
      '--text-secondary': '#B2C5D8',
      '--text-muted': '#8A9FB5',
      '--border-subtle': 'rgba(162, 202, 240, 0.15)',
      '--bg-card': 'rgba(220, 238, 255, 0.06)',
      '--bg-subtle': 'rgba(220, 238, 255, 0.09)',
    },
  },
  rose: {
    bg: '#312329',
    border: 'rgba(232, 174, 192, 0.17)',
    ambientGlow: 'rgba(216, 132, 158, 0.11)',
    cssVars: {
      '--text-primary': '#F7ECF0',
      '--text-secondary': '#CEB5BE',
      '--text-muted': '#A68C96',
      '--border-subtle': 'rgba(236, 182, 198, 0.15)',
      '--bg-card': 'rgba(255, 228, 236, 0.06)',
      '--bg-subtle': 'rgba(255, 228, 236, 0.09)',
    },
  },
  celadon: {
    bg: '#1F2F31',
    border: 'rgba(148, 208, 208, 0.17)',
    ambientGlow: 'rgba(98, 176, 176, 0.11)',
    cssVars: {
      '--text-primary': '#EAF5F5',
      '--text-secondary': '#B0C8C8',
      '--text-muted': '#87A2A2',
      '--border-subtle': 'rgba(156, 214, 214, 0.15)',
      '--bg-card': 'rgba(220, 246, 246, 0.06)',
      '--bg-subtle': 'rgba(220, 246, 246, 0.09)',
    },
  },
  lavender: {
    bg: '#2A243C',
    border: 'rgba(196, 176, 238, 0.17)',
    ambientGlow: 'rgba(154, 132, 218, 0.12)',
    cssVars: {
      '--text-primary': '#F1EEF8',
      '--text-secondary': '#C0B7D6',
      '--text-muted': '#988FB2',
      '--border-subtle': 'rgba(200, 182, 240, 0.15)',
      '--bg-card': 'rgba(234, 224, 255, 0.06)',
      '--bg-subtle': 'rgba(234, 224, 255, 0.09)',
    },
  },
  slateMist: {
    bg: '#242730',
    border: 'rgba(190, 200, 220, 0.15)',
    ambientGlow: 'rgba(142, 156, 184, 0.11)',
    cssVars: {
      '--text-primary': '#EEF1F6',
      '--text-secondary': '#B8C0CE',
      '--text-muted': '#9099AA',
      '--border-subtle': 'rgba(194, 204, 222, 0.14)',
      '--bg-card': 'rgba(230, 236, 248, 0.06)',
      '--bg-subtle': 'rgba(230, 236, 248, 0.09)',
    },
  },
  warmAsh: {
    bg: '#2C2824',
    border: 'rgba(226, 214, 198, 0.14)',
    ambientGlow: 'rgba(186, 168, 144, 0.11)',
    cssVars: {
      '--text-primary': '#F3EFE9',
      '--text-secondary': '#C6BEB4',
      '--text-muted': '#9E968B',
      '--border-subtle': 'rgba(228, 216, 200, 0.14)',
      '--bg-card': 'rgba(248, 242, 232, 0.06)',
      '--bg-subtle': 'rgba(248, 242, 232, 0.09)',
    },
  },
} satisfies Record<string, CardPaperSlot>;

type NoteCycle = readonly [CardPaperSlot, CardPaperSlot, CardPaperSlot, CardPaperSlot];

const LIGHT_NOTE_BY_ACCENT: Record<AccentColor, NoteCycle> = {
  indigo: [LIGHT_STOCKS.periwinkle, LIGHT_STOCKS.kraft, LIGHT_STOCKS.sage, LIGHT_STOCKS.cream],
  emerald: [LIGHT_STOCKS.sage, LIGHT_STOCKS.cream, LIGHT_STOCKS.celadon, LIGHT_STOCKS.kraft],
  cyan: [LIGHT_STOCKS.sky, LIGHT_STOCKS.cream, LIGHT_STOCKS.celadon, LIGHT_STOCKS.periwinkle],
  rose: [LIGHT_STOCKS.rose, LIGHT_STOCKS.cream, LIGHT_STOCKS.lavender, LIGHT_STOCKS.kraft],
  amber: [LIGHT_STOCKS.kraft, LIGHT_STOCKS.periwinkle, LIGHT_STOCKS.honey, LIGHT_STOCKS.sage],
  teal: [LIGHT_STOCKS.celadon, LIGHT_STOCKS.cream, LIGHT_STOCKS.sky, LIGHT_STOCKS.sage],
  violet: [LIGHT_STOCKS.lavender, LIGHT_STOCKS.rose, LIGHT_STOCKS.periwinkle, LIGHT_STOCKS.cream],
  slate: [LIGHT_STOCKS.slateMist, LIGHT_STOCKS.cream, LIGHT_STOCKS.sky, LIGHT_STOCKS.sage],
};

const DARK_NOTE_BY_ACCENT: Record<AccentColor, NoteCycle> = {
  indigo: [DARK_STOCKS.periwinkle, DARK_STOCKS.kraft, DARK_STOCKS.sage, DARK_STOCKS.terracotta],
  emerald: [DARK_STOCKS.sage, DARK_STOCKS.kraft, DARK_STOCKS.celadon, DARK_STOCKS.periwinkle],
  cyan: [DARK_STOCKS.sky, DARK_STOCKS.warmAsh, DARK_STOCKS.celadon, DARK_STOCKS.periwinkle],
  rose: [DARK_STOCKS.rose, DARK_STOCKS.kraft, DARK_STOCKS.lavender, DARK_STOCKS.terracotta],
  amber: [DARK_STOCKS.kraft, DARK_STOCKS.periwinkle, DARK_STOCKS.terracotta, DARK_STOCKS.sage],
  teal: [DARK_STOCKS.celadon, DARK_STOCKS.warmAsh, DARK_STOCKS.sky, DARK_STOCKS.sage],
  violet: [DARK_STOCKS.lavender, DARK_STOCKS.rose, DARK_STOCKS.periwinkle, DARK_STOCKS.warmAsh],
  slate: [DARK_STOCKS.slateMist, DARK_STOCKS.warmAsh, DARK_STOCKS.sky, DARK_STOCKS.sage],
};

const LIGHT_GRID_BASE_WARM: CardPaperSlot = {
  bg: '#FAF6EE',
  border: 'rgba(124, 110, 90, 0.16)',
  ambientGlow: 'rgba(196, 174, 138, 0.10)',
  cssVars: {},
};
const LIGHT_GRID_BASE_COOL: CardPaperSlot = {
  bg: '#F4F6FA',
  border: 'rgba(104, 118, 148, 0.16)',
  ambientGlow: 'rgba(146, 164, 210, 0.10)',
  cssVars: {},
};
const DARK_GRID_BASE_WARM: CardPaperSlot = {
  bg: '#242220',
  border: 'rgba(232, 196, 154, 0.16)',
  ambientGlow: 'rgba(176, 154, 128, 0.07)',
  cssVars: {},
};
const DARK_GRID_BASE_COOL: CardPaperSlot = {
  bg: '#1F2028',
  border: 'rgba(255, 255, 255, 0.11)',
  ambientGlow: 'rgba(160, 172, 214, 0.07)',
  cssVars: {},
};

const LIGHT_GRID_BY_ACCENT: Record<AccentColor, readonly CardPaperSlot[]> = {
  indigo: [
    { bg: '#F2F5FC', border: 'rgba(92, 114, 164, 0.16)', ambientGlow: 'rgba(132, 156, 218, 0.10)', cssVars: {} },
    LIGHT_GRID_BASE_WARM,
    LIGHT_GRID_BASE_COOL,
  ],
  emerald: [
    { bg: '#F1F7F3', border: 'rgba(78, 126, 98, 0.16)', ambientGlow: 'rgba(116, 178, 142, 0.10)', cssVars: {} },
    LIGHT_GRID_BASE_WARM,
    LIGHT_GRID_BASE_COOL,
  ],
  cyan: [
    { bg: '#F0F6FB', border: 'rgba(82, 122, 164, 0.16)', ambientGlow: 'rgba(120, 168, 216, 0.10)', cssVars: {} },
    LIGHT_GRID_BASE_WARM,
    LIGHT_GRID_BASE_COOL,
  ],
  rose: [
    { bg: '#FAF2F4', border: 'rgba(156, 98, 116, 0.16)', ambientGlow: 'rgba(214, 148, 168, 0.10)', cssVars: {} },
    LIGHT_GRID_BASE_WARM,
    LIGHT_GRID_BASE_COOL,
  ],
  amber: [
    { bg: '#FAF4EA', border: 'rgba(148, 114, 78, 0.16)', ambientGlow: 'rgba(212, 168, 118, 0.10)', cssVars: {} },
    LIGHT_GRID_BASE_COOL,
    LIGHT_GRID_BASE_WARM,
  ],
  teal: [
    { bg: '#F0F7F6', border: 'rgba(74, 126, 126, 0.16)', ambientGlow: 'rgba(112, 178, 176, 0.10)', cssVars: {} },
    LIGHT_GRID_BASE_WARM,
    LIGHT_GRID_BASE_COOL,
  ],
  violet: [
    { bg: '#F5F2FB', border: 'rgba(118, 100, 166, 0.16)', ambientGlow: 'rgba(158, 138, 214, 0.10)', cssVars: {} },
    LIGHT_GRID_BASE_WARM,
    LIGHT_GRID_BASE_COOL,
  ],
  slate: [
    { bg: '#F3F5F8', border: 'rgba(98, 110, 130, 0.16)', ambientGlow: 'rgba(142, 156, 180, 0.10)', cssVars: {} },
    LIGHT_GRID_BASE_WARM,
    LIGHT_GRID_BASE_COOL,
  ],
};

const DARK_GRID_BY_ACCENT: Record<AccentColor, readonly CardPaperSlot[]> = {
  indigo: [
    { bg: '#1F2330', border: 'rgba(162, 184, 236, 0.17)', ambientGlow: 'rgba(130, 156, 224, 0.08)', cssVars: {} },
    DARK_GRID_BASE_WARM,
    DARK_GRID_BASE_COOL,
  ],
  emerald: [
    { bg: '#1E2723', border: 'rgba(148, 202, 174, 0.16)', ambientGlow: 'rgba(112, 178, 144, 0.08)', cssVars: {} },
    DARK_GRID_BASE_WARM,
    DARK_GRID_BASE_COOL,
  ],
  cyan: [
    { bg: '#1D2530', border: 'rgba(148, 190, 232, 0.16)', ambientGlow: 'rgba(114, 164, 218, 0.08)', cssVars: {} },
    DARK_GRID_BASE_WARM,
    DARK_GRID_BASE_COOL,
  ],
  rose: [
    { bg: '#282024', border: 'rgba(222, 168, 184, 0.16)', ambientGlow: 'rgba(206, 134, 156, 0.08)', cssVars: {} },
    DARK_GRID_BASE_WARM,
    DARK_GRID_BASE_COOL,
  ],
  amber: [
    { bg: '#27221D', border: 'rgba(228, 188, 144, 0.16)', ambientGlow: 'rgba(206, 158, 108, 0.08)', cssVars: {} },
    DARK_GRID_BASE_COOL,
    DARK_GRID_BASE_WARM,
  ],
  teal: [
    { bg: '#1D2728', border: 'rgba(144, 198, 198, 0.16)', ambientGlow: 'rgba(104, 172, 172, 0.08)', cssVars: {} },
    DARK_GRID_BASE_WARM,
    DARK_GRID_BASE_COOL,
  ],
  violet: [
    { bg: '#242030', border: 'rgba(190, 170, 230, 0.16)', ambientGlow: 'rgba(154, 132, 212, 0.08)', cssVars: {} },
    DARK_GRID_BASE_WARM,
    DARK_GRID_BASE_COOL,
  ],
  slate: [
    { bg: '#20232B', border: 'rgba(182, 192, 212, 0.14)', ambientGlow: 'rgba(142, 156, 184, 0.07)', cssVars: {} },
    DARK_GRID_BASE_WARM,
    DARK_GRID_BASE_COOL,
  ],
};

const LIGHT_NOTE_TOP_SHADOW =
  '0 8px 20px rgba(84, 58, 30, 0.11), inset 0 1px 0 rgba(255, 253, 248, 0.60), inset 0 -1px 0 rgba(102, 72, 38, 0.08)';
const LIGHT_GRID_TOP_SHADOW =
  '0 12px 28px rgba(56, 46, 32, 0.09), 0 2px 7px rgba(56, 46, 32, 0.05), inset 0 1px 0 rgba(255, 255, 255, 0.85)';
const DARK_TOP_SHADOW =
  '0 10px 24px rgba(0, 0, 0, 0.44), inset 0 1px 0 rgba(255, 246, 232, 0.09), inset 0 -1px 0 rgba(0, 0, 0, 0.24)';

export const LIGHT_NOTE_LIFT_SHADOW =
  '0 22px 46px rgba(68, 46, 22, 0.18), 0 6px 14px rgba(68, 46, 22, 0.10), inset 0 1px 0 rgba(255, 253, 248, 0.72), inset 0 -1.5px 0 rgba(102, 72, 38, 0.09)';
export const DARK_LIFT_SHADOW =
  '0 26px 56px rgba(0, 0, 0, 0.66), 0 8px 18px rgba(0, 0, 0, 0.42), inset 0 1px 0 rgba(255, 246, 232, 0.12), inset 0 -1px 0 rgba(0, 0, 0, 0.32)';

const LIGHT_NOTE_UNDER_SHADOW = '0 4px 10px rgba(72, 54, 34, 0.06)';
const LIGHT_GRID_UNDER_SHADOW =
  '0 7px 16px rgba(56, 46, 32, 0.07), 0 2px 4px rgba(56, 46, 32, 0.04)';
const DARK_UNDER_SHADOW = '0 6px 14px rgba(0, 0, 0, 0.30)';

function modIndex(idx: number, len: number): number {
  return ((idx % len) + len) % len;
}

/**
 * Deterministic 3-layer card stack slots derived from `accent`, `isDark`, `style`, and `deckCardIndex`.
 * Guarantee: `getCardPaperStackSlots(..., i + 1).current` is strictly identical
 * to `getCardPaperStackSlots(..., i).next`, so advancing promotes the exact same
 * paper stock, border, texture, and ink variables with zero color teleport.
 */
export function getCardPaperStackSlots(
  accent: AccentColor,
  isDark: boolean,
  style: CardPaperStyle,
  deckCardIndex: number
): CardPaperStackSlots {
  if (style === 'clean') {
    if (isDark) {
      return {
        current: {
          bg: '#1C1E28',
          border: 'rgba(255, 255, 255, 0.11)',
          ambientGlow: 'transparent',
          cssVars: {},
        },
        next: {
          bg: '#151822',
          border: 'rgba(255, 255, 255, 0.09)',
          ambientGlow: 'transparent',
          cssVars: {},
        },
        afterNext: {
          bg: '#191B24',
          border: 'rgba(255, 255, 255, 0.08)',
          ambientGlow: 'transparent',
          cssVars: {},
        },
        topShadow:
          '0 14px 36px rgba(0, 0, 0, 0.48), inset 0 1px 0 rgba(255, 255, 255, 0.06)',
        underShadow: DARK_UNDER_SHADOW,
        surfaceClass: '',
      };
    }
    return {
      current: {
        bg: 'var(--bg-card)',
        border: 'var(--border-subtle)',
        ambientGlow: 'transparent',
        cssVars: {},
      },
      next: {
        bg: 'color-mix(in srgb, var(--bg-card) 62%, var(--bg-subtle))',
        border: 'var(--border-subtle)',
        ambientGlow: 'transparent',
        cssVars: {},
      },
      afterNext: {
        bg: 'color-mix(in srgb, var(--bg-subtle) 84%, var(--border-subtle))',
        border: 'var(--border-subtle)',
        ambientGlow: 'transparent',
        cssVars: {},
      },
      topShadow: '0 12px 32px rgba(20, 24, 32, 0.09), 0 2px 6px rgba(20, 24, 32, 0.04)',
      underShadow: '0 6px 16px rgba(20, 24, 32, 0.06)',
      surfaceClass: '',
    };
  }

  if (style === 'grid') {
    const cycle =
      (isDark ? DARK_GRID_BY_ACCENT[accent] : LIGHT_GRID_BY_ACCENT[accent]) ??
      (isDark ? DARK_GRID_BY_ACCENT.indigo : LIGHT_GRID_BY_ACCENT.indigo);
    return {
      current: cycle[modIndex(deckCardIndex, cycle.length)],
      next: cycle[modIndex(deckCardIndex + 1, cycle.length)],
      afterNext: cycle[modIndex(deckCardIndex + 2, cycle.length)],
      topShadow: isDark ? DARK_TOP_SHADOW : LIGHT_GRID_TOP_SHADOW,
      underShadow: isDark ? DARK_UNDER_SHADOW : LIGHT_GRID_UNDER_SHADOW,
      surfaceClass: 'card-paper-grid',
    };
  }

  const cycle =
    (isDark ? DARK_NOTE_BY_ACCENT[accent] : LIGHT_NOTE_BY_ACCENT[accent]) ??
    (isDark ? DARK_NOTE_BY_ACCENT.indigo : LIGHT_NOTE_BY_ACCENT.indigo);
  return {
    current: cycle[modIndex(deckCardIndex, cycle.length)],
    next: cycle[modIndex(deckCardIndex + 1, cycle.length)],
    afterNext: cycle[modIndex(deckCardIndex + 2, cycle.length)],
    topShadow: isDark ? DARK_TOP_SHADOW : LIGHT_NOTE_TOP_SHADOW,
    underShadow: isDark ? DARK_UNDER_SHADOW : LIGHT_NOTE_UNDER_SHADOW,
    surfaceClass: style === 'cotton' ? 'card-paper-cotton' : 'card-paper-note',
  };
}

/**
 * Palette summary used by swatch pickers in Settings & Reviewer Display popover.
 */
export function getCardPaperPalette(
  accent: AccentColor,
  isDark: boolean,
  style: CardPaperStyle
): CardPaperPalette {
  const slots = getCardPaperStackSlots(accent, isDark, style, 0);
  return {
    topBg: slots.current.bg,
    topBorder: slots.current.border,
    topShadow: slots.topShadow,
    surfaceClass: slots.surfaceClass,
    underCoolBg: slots.next.bg,
    underCoolBorder: slots.next.border,
    underWarmBg: slots.afterNext.bg,
    underWarmBorder: slots.afterNext.border,
    underShadow: slots.underShadow,
  };
}

/**
 * Deterministic angled stack geometry for desktop Reviewer Stage.
 * When `parity` flips (`1 -> -1`) on card advance, `layer2Promoted`
 * exactly matches the next card's `layer1` rest pose for zero snap jump.
 */
export function getExpandedStackPoses(parity: 1 | -1): CompactStackPoses {
  return {
    layer1: { x: -5 * parity, y: 3, scale: 0.988, rot: -2.8 * parity, opacity: 1 },
    layer2: { x: 5 * parity, y: 6, scale: 0.976, rot: 3.2 * parity, opacity: 1 },
    layer2Promoted: { x: 5 * parity, y: 3, scale: 0.988, rot: 2.8 * parity, opacity: 1 },
  };
}

export function formatStackTransform(
  pose: Pick<StackLayerPose, 'x' | 'y' | 'scale' | 'rot'>
): string {
  return `translate3d(${pose.x.toFixed(1)}px, ${pose.y.toFixed(1)}px, 0) scale(${pose.scale.toFixed(4)}) rotate(${pose.rot.toFixed(2)}deg)`;
}
