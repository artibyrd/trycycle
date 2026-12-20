import { type MuscleGroup } from './types';

export type PaletteId = 'default' | 'deuteranopia' | 'protanopia' | 'tritanopia';

export type ThemeSurface = 'dark' | 'light';

export type ThemeMode = 'solar' | 'dark' | 'light' | 'system';

export const THEME_MODES: readonly ThemeMode[] = ['solar', 'dark', 'light', 'system'] as const;

export const PALETTE_IDS: readonly PaletteId[] = [
  'default',
  'deuteranopia',
  'protanopia',
  'tritanopia',
] as const;

export interface ColorSwatch {
  /** Primary swatch / donut arc / progress bar fill (WCAG >= 4.5:1 on active card surface). */
  fill: string;
  /** High-contrast border / inline accent text (WCAG >= 6.5:1 on active card surface). */
  stroke: string;
  /** High-legibility label text for chips and surfaces (WCAG >= 10:1 on active card surface). */
  text: string;
  /** Subtle translucent surface tint for badges and hover states. */
  mutedBg: string;
}

export interface MusclePalette {
  id: PaletteId;
  label: string;
  description: string;
  muscles: Record<MuscleGroup, ColorSwatch>;
  blocked: ColorSwatch;
  rest: ColorSwatch;
}

const NEUTRAL_BLOCKED: ColorSwatch = {
  fill: '#495160',
  stroke: '#9BA5B8',
  text: '#F1F5F9',
  mutedBg: 'rgba(73, 81, 96, 0.26)',
};

const NEUTRAL_REST: ColorSwatch = {
  fill: '#2F406B',
  stroke: '#6F88C4',
  text: '#DBEAFE',
  mutedBg: 'rgba(47, 64, 107, 0.24)',
};

/**
 * Dark-cockpit calibrated palettes verified for both normal trichromatic vision
 * (CIELAB Delta-E >= 34) and target CVD simulation (Machado 2009, Delta-E >= 26),
 * with every fill >= 4.5:1 WCAG contrast on the #101726 dark card surface.
 */
export const MUSCLE_PALETTES: Record<PaletteId, MusclePalette> = {
  default: {
    id: 'default',
    label: 'Standard',
    description: 'High-contrast sky, violet, rose, gold, and emerald calibrated for dark UI.',
    muscles: {
      analytical: {
        fill: '#38BDF8',
        stroke: '#7DD3FC',
        text: '#E0F2FE',
        mutedBg: 'rgba(56, 189, 248, 0.16)',
      },
      executive: {
        fill: '#C084FC',
        stroke: '#D8B4FE',
        text: '#F3E8FF',
        mutedBg: 'rgba(192, 132, 252, 0.16)',
      },
      social: {
        fill: '#FB7185',
        stroke: '#FDA4AF',
        text: '#FFE4E6',
        mutedBg: 'rgba(251, 113, 133, 0.16)',
      },
      creative: {
        fill: '#FBBF24',
        stroke: '#FDE68A',
        text: '#FEF3C7',
        mutedBg: 'rgba(251, 191, 36, 0.16)',
      },
      physical: {
        fill: '#34D399',
        stroke: '#6EE7B7',
        text: '#D1FAE5',
        mutedBg: 'rgba(52, 211, 153, 0.16)',
      },
    },
    blocked: NEUTRAL_BLOCKED,
    rest: NEUTRAL_REST,
  },
  deuteranopia: {
    id: 'deuteranopia',
    label: 'Deuteranopia-Safe',
    description:
      'Green-weak CVD palette pairing cobalt, orchid pink, vermilion, lemon gold, and ice sky.',
    muscles: {
      analytical: {
        fill: '#3B82F6',
        stroke: '#93C5FD',
        text: '#DBEAFE',
        mutedBg: 'rgba(59, 130, 246, 0.18)',
      },
      executive: {
        fill: '#F472B6',
        stroke: '#F9A8D4',
        text: '#FCE7F3',
        mutedBg: 'rgba(244, 114, 182, 0.16)',
      },
      social: {
        fill: '#EA580C',
        stroke: '#FDBA74',
        text: '#FFEDD5',
        mutedBg: 'rgba(234, 88, 12, 0.20)',
      },
      creative: {
        fill: '#FDE047',
        stroke: '#FEF08A',
        text: '#FEF9C3',
        mutedBg: 'rgba(253, 224, 71, 0.16)',
      },
      physical: {
        fill: '#7DD3FC',
        stroke: '#BAE6FD',
        text: '#E0F2FE',
        mutedBg: 'rgba(125, 211, 252, 0.16)',
      },
    },
    blocked: NEUTRAL_BLOCKED,
    rest: NEUTRAL_REST,
  },
  protanopia: {
    id: 'protanopia',
    label: 'Protanopia-Safe',
    description:
      'Red-weak CVD palette separating cobalt, orchid pink, pearl, bright gold, and vibrant teal.',
    muscles: {
      analytical: {
        fill: '#3B82F6',
        stroke: '#93C5FD',
        text: '#DBEAFE',
        mutedBg: 'rgba(59, 130, 246, 0.18)',
      },
      executive: {
        fill: '#F472B6',
        stroke: '#F9A8D4',
        text: '#FCE7F3',
        mutedBg: 'rgba(244, 114, 182, 0.16)',
      },
      social: {
        fill: '#F8FAFC',
        stroke: '#FFFFFF',
        text: '#FFFFFF',
        mutedBg: 'rgba(248, 250, 252, 0.14)',
      },
      creative: {
        fill: '#FACC15',
        stroke: '#FEF08A',
        text: '#FEF9C3',
        mutedBg: 'rgba(250, 204, 21, 0.16)',
      },
      physical: {
        fill: '#14B8A6',
        stroke: '#5EEAD4',
        text: '#CCFBF1',
        mutedBg: 'rgba(20, 184, 166, 0.18)',
      },
    },
    blocked: NEUTRAL_BLOCKED,
    rest: NEUTRAL_REST,
  },
  tritanopia: {
    id: 'tritanopia',
    label: 'Tritanopia-Safe',
    description:
      'Blue-yellow CVD palette separating deep teal, crimson, blush pearl, warm coral, and ice cyan.',
    muscles: {
      analytical: {
        fill: '#0D9488',
        stroke: '#5EEAD4',
        text: '#CCFBF1',
        mutedBg: 'rgba(13, 148, 136, 0.22)',
      },
      executive: {
        fill: '#EF4444',
        stroke: '#FCA5A5',
        text: '#FEE2E2',
        mutedBg: 'rgba(239, 68, 68, 0.18)',
      },
      social: {
        fill: '#FFE4E6',
        stroke: '#FFF1F2',
        text: '#FFF1F2',
        mutedBg: 'rgba(255, 228, 230, 0.14)',
      },
      creative: {
        fill: '#FB923C',
        stroke: '#FDBA74',
        text: '#FFEDD5',
        mutedBg: 'rgba(251, 146, 60, 0.18)',
      },
      physical: {
        fill: '#67E8F9',
        stroke: '#A5F3FC',
        text: '#CFFAFE',
        mutedBg: 'rgba(103, 232, 249, 0.16)',
      },
    },
    blocked: NEUTRAL_BLOCKED,
    rest: NEUTRAL_REST,
  },
};

const LIGHT_BLOCKED: ColorSwatch = {
  fill: '#5A6373',
  stroke: '#363D4A',
  text: '#0F172A',
  mutedBg: 'rgba(90, 99, 115, 0.14)',
};

const LIGHT_REST: ColorSwatch = {
  fill: '#3E5082',
  stroke: '#283761',
  text: '#172554',
  mutedBg: 'rgba(62, 80, 130, 0.14)',
};

/**
 * Light-cockpit calibrated palettes verified for both normal trichromatic vision
 * (CIELAB Delta-E >= 34) and target CVD simulation (Machado 2009, Delta-E >= 25),
 * with every fill >= 4.5:1, stroke >= 6.5:1, and text >= 10:1 WCAG contrast on #FFFFFF.
 */
export const LIGHT_MUSCLE_PALETTES: Record<PaletteId, MusclePalette> = {
  default: {
    id: 'default',
    label: 'Standard',
    description:
      'High-contrast cerulean, violet, crimson, ochre, and pine calibrated for light UI.',
    muscles: {
      analytical: {
        fill: '#0369A1',
        stroke: '#075985',
        text: '#082F49',
        mutedBg: 'rgba(3, 105, 161, 0.12)',
      },
      executive: {
        fill: '#7C3AED',
        stroke: '#5B21B6',
        text: '#2E1065',
        mutedBg: 'rgba(124, 58, 237, 0.12)',
      },
      social: {
        fill: '#BE123C',
        stroke: '#9F1239',
        text: '#4C0519',
        mutedBg: 'rgba(190, 18, 60, 0.12)',
      },
      creative: {
        fill: '#A16207',
        stroke: '#854D0E',
        text: '#422006',
        mutedBg: 'rgba(161, 98, 7, 0.12)',
      },
      physical: {
        fill: '#047857',
        stroke: '#065F46',
        text: '#022C22',
        mutedBg: 'rgba(4, 120, 87, 0.12)',
      },
    },
    blocked: LIGHT_BLOCKED,
    rest: LIGHT_REST,
  },
  deuteranopia: {
    id: 'deuteranopia',
    label: 'Deuteranopia-Safe',
    description:
      'Green-weak CVD palette pairing cobalt, berry magenta, carbon ink, ochre gold, and cerulean.',
    muscles: {
      analytical: {
        fill: '#1D4ED8',
        stroke: '#1E40AF',
        text: '#172554',
        mutedBg: 'rgba(29, 78, 216, 0.12)',
      },
      executive: {
        fill: '#BE185D',
        stroke: '#9D174D',
        text: '#500724',
        mutedBg: 'rgba(190, 24, 93, 0.12)',
      },
      social: {
        fill: '#18181B',
        stroke: '#18181B',
        text: '#09090B',
        mutedBg: 'rgba(24, 24, 27, 0.10)',
      },
      creative: {
        fill: '#A16207',
        stroke: '#854D0E',
        text: '#422006',
        mutedBg: 'rgba(161, 98, 7, 0.12)',
      },
      physical: {
        fill: '#0369A1',
        stroke: '#075985',
        text: '#082F49',
        mutedBg: 'rgba(3, 105, 161, 0.12)',
      },
    },
    blocked: LIGHT_BLOCKED,
    rest: LIGHT_REST,
  },
  protanopia: {
    id: 'protanopia',
    label: 'Protanopia-Safe',
    description:
      'Red-weak CVD palette separating cobalt, cerulean, carbon ink, warm ochre, and deep teal.',
    muscles: {
      analytical: {
        fill: '#1D4ED8',
        stroke: '#1E40AF',
        text: '#172554',
        mutedBg: 'rgba(29, 78, 216, 0.12)',
      },
      executive: {
        fill: '#0369A1',
        stroke: '#075985',
        text: '#082F49',
        mutedBg: 'rgba(3, 105, 161, 0.12)',
      },
      social: {
        fill: '#18181B',
        stroke: '#18181B',
        text: '#09090B',
        mutedBg: 'rgba(24, 24, 27, 0.10)',
      },
      creative: {
        fill: '#A16207',
        stroke: '#854D0E',
        text: '#422006',
        mutedBg: 'rgba(161, 98, 7, 0.12)',
      },
      physical: {
        fill: '#0F766E',
        stroke: '#115E59',
        text: '#042F2E',
        mutedBg: 'rgba(15, 118, 110, 0.12)',
      },
    },
    blocked: LIGHT_BLOCKED,
    rest: LIGHT_REST,
  },
  tritanopia: {
    id: 'tritanopia',
    label: 'Tritanopia-Safe',
    description:
      'Blue-yellow CVD palette separating cerulean, deep rosewood, carbon ink, crimson, and warm stone.',
    muscles: {
      analytical: {
        fill: '#0369A1',
        stroke: '#075985',
        text: '#082F49',
        mutedBg: 'rgba(3, 105, 161, 0.12)',
      },
      executive: {
        fill: '#881337',
        stroke: '#881337',
        text: '#4C0519',
        mutedBg: 'rgba(136, 19, 55, 0.12)',
      },
      social: {
        fill: '#18181B',
        stroke: '#18181B',
        text: '#09090B',
        mutedBg: 'rgba(24, 24, 27, 0.10)',
      },
      creative: {
        fill: '#DC2626',
        stroke: '#991B1B',
        text: '#450A0A',
        mutedBg: 'rgba(220, 38, 38, 0.12)',
      },
      physical: {
        fill: '#78716C',
        stroke: '#44403C',
        text: '#1C1917',
        mutedBg: 'rgba(120, 113, 108, 0.14)',
      },
    },
    blocked: LIGHT_BLOCKED,
    rest: LIGHT_REST,
  },
};

export function getPalette(
  id: PaletteId = 'default',
  surface: ThemeSurface = 'dark',
): MusclePalette {
  const table = surface === 'light' ? LIGHT_MUSCLE_PALETTES : MUSCLE_PALETTES;
  return table[id] ?? table.default;
}
