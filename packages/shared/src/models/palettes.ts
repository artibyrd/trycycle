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
  fill: '#64748B',
  stroke: '#CBD5E1',
  text: '#F1F5F9',
  mutedBg: 'rgba(100, 116, 139, 0.24)',
};

const NEUTRAL_REST: ColorSwatch = {
  fill: '#2DD4BF',
  stroke: '#5EEAD4',
  text: '#CCFBF1',
  mutedBg: 'rgba(45, 212, 191, 0.16)',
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
    description: 'High-contrast sky, violet, amber, emerald, and rose calibrated for dark UI.',
    muscles: {
      analytical: {
        fill: '#38BDF8',
        stroke: '#7DD3FC',
        text: '#E0F2FE',
        mutedBg: 'rgba(56, 189, 248, 0.16)',
      },
      creative: {
        fill: '#C084FC',
        stroke: '#D8B4FE',
        text: '#F3E8FF',
        mutedBg: 'rgba(192, 132, 252, 0.16)',
      },
      executive: {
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
      social: {
        fill: '#FB7185',
        stroke: '#FDA4AF',
        text: '#FFE4E6',
        mutedBg: 'rgba(251, 113, 133, 0.16)',
      },
    },
    blocked: NEUTRAL_BLOCKED,
    rest: NEUTRAL_REST,
  },
  deuteranopia: {
    id: 'deuteranopia',
    label: 'Deuteranopia-Safe',
    description:
      'Green-weak CVD palette pairing cobalt, orchid pink, vermilion orange, ice sky, and lemon.',
    muscles: {
      analytical: {
        fill: '#3B82F6',
        stroke: '#93C5FD',
        text: '#DBEAFE',
        mutedBg: 'rgba(59, 130, 246, 0.18)',
      },
      creative: {
        fill: '#F472B6',
        stroke: '#F9A8D4',
        text: '#FCE7F3',
        mutedBg: 'rgba(244, 114, 182, 0.16)',
      },
      executive: {
        fill: '#EA580C',
        stroke: '#FDBA74',
        text: '#FFEDD5',
        mutedBg: 'rgba(234, 88, 12, 0.20)',
      },
      physical: {
        fill: '#7DD3FC',
        stroke: '#BAE6FD',
        text: '#E0F2FE',
        mutedBg: 'rgba(125, 211, 252, 0.16)',
      },
      social: {
        fill: '#FDE047',
        stroke: '#FEF08A',
        text: '#FEF9C3',
        mutedBg: 'rgba(253, 224, 71, 0.16)',
      },
    },
    blocked: NEUTRAL_BLOCKED,
    rest: {
      fill: '#94A3B8',
      stroke: '#CBD5E1',
      text: '#F1F5F9',
      mutedBg: 'rgba(148, 163, 184, 0.18)',
    },
  },
  protanopia: {
    id: 'protanopia',
    label: 'Protanopia-Safe',
    description:
      'Red-weak CVD palette separating cobalt, orchid pink, bright gold, vibrant teal, and pearl.',
    muscles: {
      analytical: {
        fill: '#3B82F6',
        stroke: '#93C5FD',
        text: '#DBEAFE',
        mutedBg: 'rgba(59, 130, 246, 0.18)',
      },
      creative: {
        fill: '#F472B6',
        stroke: '#F9A8D4',
        text: '#FCE7F3',
        mutedBg: 'rgba(244, 114, 182, 0.16)',
      },
      executive: {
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
      social: {
        fill: '#F8FAFC',
        stroke: '#FFFFFF',
        text: '#FFFFFF',
        mutedBg: 'rgba(248, 250, 252, 0.14)',
      },
    },
    blocked: NEUTRAL_BLOCKED,
    rest: {
      fill: '#94A3B8',
      stroke: '#CBD5E1',
      text: '#F1F5F9',
      mutedBg: 'rgba(148, 163, 184, 0.18)',
    },
  },
  tritanopia: {
    id: 'tritanopia',
    label: 'Tritanopia-Safe',
    description:
      'Blue-yellow CVD palette separating deep teal, crimson, coral, ice cyan, and blush white.',
    muscles: {
      analytical: {
        fill: '#0D9488',
        stroke: '#5EEAD4',
        text: '#CCFBF1',
        mutedBg: 'rgba(13, 148, 136, 0.22)',
      },
      creative: {
        fill: '#EF4444',
        stroke: '#FCA5A5',
        text: '#FEE2E2',
        mutedBg: 'rgba(239, 68, 68, 0.18)',
      },
      executive: {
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
      social: {
        fill: '#FFE4E6',
        stroke: '#FFF1F2',
        text: '#FFF1F2',
        mutedBg: 'rgba(255, 228, 230, 0.14)',
      },
    },
    blocked: NEUTRAL_BLOCKED,
    rest: {
      fill: '#A1A1AA',
      stroke: '#D4D4D8',
      text: '#F4F4F5',
      mutedBg: 'rgba(161, 161, 170, 0.18)',
    },
  },
};

const LIGHT_BLOCKED: ColorSwatch = {
  fill: '#525B6B',
  stroke: '#334155',
  text: '#0F172A',
  mutedBg: 'rgba(82, 91, 107, 0.14)',
};

const LIGHT_REST: ColorSwatch = {
  fill: '#0F766E',
  stroke: '#115E59',
  text: '#042F2E',
  mutedBg: 'rgba(15, 118, 110, 0.12)',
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
      'High-contrast cerulean, violet, ochre, pine, and crimson calibrated for light UI.',
    muscles: {
      analytical: {
        fill: '#0369A1',
        stroke: '#075985',
        text: '#082F49',
        mutedBg: 'rgba(3, 105, 161, 0.12)',
      },
      creative: {
        fill: '#7C3AED',
        stroke: '#5B21B6',
        text: '#2E1065',
        mutedBg: 'rgba(124, 58, 237, 0.12)',
      },
      executive: {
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
      social: {
        fill: '#BE123C',
        stroke: '#9F1239',
        text: '#4C0519',
        mutedBg: 'rgba(190, 18, 60, 0.12)',
      },
    },
    blocked: LIGHT_BLOCKED,
    rest: LIGHT_REST,
  },
  deuteranopia: {
    id: 'deuteranopia',
    label: 'Deuteranopia-Safe',
    description:
      'Green-weak CVD palette pairing cobalt, berry magenta, ochre gold, cerulean, and carbon ink.',
    muscles: {
      analytical: {
        fill: '#1D4ED8',
        stroke: '#1E40AF',
        text: '#172554',
        mutedBg: 'rgba(29, 78, 216, 0.12)',
      },
      creative: {
        fill: '#BE185D',
        stroke: '#9D174D',
        text: '#500724',
        mutedBg: 'rgba(190, 24, 93, 0.12)',
      },
      executive: {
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
      social: {
        fill: '#18181B',
        stroke: '#18181B',
        text: '#09090B',
        mutedBg: 'rgba(24, 24, 27, 0.10)',
      },
    },
    blocked: LIGHT_BLOCKED,
    rest: {
      fill: '#475569',
      stroke: '#334155',
      text: '#0F172A',
      mutedBg: 'rgba(71, 85, 105, 0.12)',
    },
  },
  protanopia: {
    id: 'protanopia',
    label: 'Protanopia-Safe',
    description:
      'Red-weak CVD palette separating cobalt, cerulean, warm ochre, deep teal, and carbon ink.',
    muscles: {
      analytical: {
        fill: '#1D4ED8',
        stroke: '#1E40AF',
        text: '#172554',
        mutedBg: 'rgba(29, 78, 216, 0.12)',
      },
      creative: {
        fill: '#0369A1',
        stroke: '#075985',
        text: '#082F49',
        mutedBg: 'rgba(3, 105, 161, 0.12)',
      },
      executive: {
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
      social: {
        fill: '#18181B',
        stroke: '#18181B',
        text: '#09090B',
        mutedBg: 'rgba(24, 24, 27, 0.10)',
      },
    },
    blocked: LIGHT_BLOCKED,
    rest: {
      fill: '#475569',
      stroke: '#334155',
      text: '#0F172A',
      mutedBg: 'rgba(71, 85, 105, 0.12)',
    },
  },
  tritanopia: {
    id: 'tritanopia',
    label: 'Tritanopia-Safe',
    description:
      'Blue-yellow CVD palette separating cerulean, crimson, deep rosewood, warm stone, and carbon ink.',
    muscles: {
      analytical: {
        fill: '#0369A1',
        stroke: '#075985',
        text: '#082F49',
        mutedBg: 'rgba(3, 105, 161, 0.12)',
      },
      creative: {
        fill: '#DC2626',
        stroke: '#991B1B',
        text: '#450A0A',
        mutedBg: 'rgba(220, 38, 38, 0.12)',
      },
      executive: {
        fill: '#881337',
        stroke: '#881337',
        text: '#4C0519',
        mutedBg: 'rgba(136, 19, 55, 0.12)',
      },
      physical: {
        fill: '#78716C',
        stroke: '#44403C',
        text: '#1C1917',
        mutedBg: 'rgba(120, 113, 108, 0.14)',
      },
      social: {
        fill: '#18181B',
        stroke: '#18181B',
        text: '#09090B',
        mutedBg: 'rgba(24, 24, 27, 0.10)',
      },
    },
    blocked: LIGHT_BLOCKED,
    rest: {
      fill: '#52525B',
      stroke: '#3F3F46',
      text: '#18181B',
      mutedBg: 'rgba(82, 82, 91, 0.12)',
    },
  },
};

export function getPalette(
  id: PaletteId = 'default',
  surface: ThemeSurface = 'dark',
): MusclePalette {
  const table = surface === 'light' ? LIGHT_MUSCLE_PALETTES : MUSCLE_PALETTES;
  return table[id] ?? table.default;
}
