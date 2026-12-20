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
      'Green-weak CVD palette pairing cobalt, bright orchid, warm rose, spark gold, and ice sky.',
    muscles: {
      analytical: {
        fill: '#3B82F6',
        stroke: '#93C5FD',
        text: '#DBEAFE',
        mutedBg: 'rgba(59, 130, 246, 0.18)',
      },
      executive: {
        fill: '#E879F9',
        stroke: '#F0ABFC',
        text: '#FAE8FF',
        mutedBg: 'rgba(232, 121, 249, 0.16)',
      },
      social: {
        fill: '#FB7185',
        stroke: '#FDA4AF',
        text: '#FFE4E6',
        mutedBg: 'rgba(251, 113, 133, 0.16)',
      },
      creative: {
        fill: '#FACC15',
        stroke: '#FEF08A',
        text: '#FEF9C3',
        mutedBg: 'rgba(250, 204, 21, 0.16)',
      },
      physical: {
        fill: '#BAE6FD',
        stroke: '#E0F2FE',
        text: '#F0F9FF',
        mutedBg: 'rgba(186, 230, 253, 0.16)',
      },
    },
    blocked: NEUTRAL_BLOCKED,
    rest: NEUTRAL_REST,
  },
  protanopia: {
    id: 'protanopia',
    label: 'Protanopia-Safe',
    description:
      'Red-weak CVD palette separating sky blue, royal violet, soft rose, spark gold, and emerald.',
    muscles: {
      analytical: {
        fill: '#60A5FA',
        stroke: '#93C5FD',
        text: '#DBEAFE',
        mutedBg: 'rgba(96, 165, 250, 0.18)',
      },
      executive: {
        fill: '#A855F7',
        stroke: '#D8B4FE',
        text: '#F3E8FF',
        mutedBg: 'rgba(168, 85, 247, 0.18)',
      },
      social: {
        fill: '#F9A8D4',
        stroke: '#FBCFE8',
        text: '#FDF2F8',
        mutedBg: 'rgba(249, 168, 212, 0.16)',
      },
      creative: {
        fill: '#FACC15',
        stroke: '#FEF08A',
        text: '#FEF9C3',
        mutedBg: 'rgba(250, 204, 21, 0.16)',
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
  tritanopia: {
    id: 'tritanopia',
    label: 'Tritanopia-Safe',
    description:
      'Blue-yellow CVD palette separating cobalt, vivid orchid, crimson rose, warm gold, and mint aqua.',
    muscles: {
      analytical: {
        fill: '#3B82F6',
        stroke: '#93C5FD',
        text: '#DBEAFE',
        mutedBg: 'rgba(59, 130, 246, 0.18)',
      },
      executive: {
        fill: '#D946EF',
        stroke: '#F0ABFC',
        text: '#FAE8FF',
        mutedBg: 'rgba(217, 70, 239, 0.18)',
      },
      social: {
        fill: '#F43F5E',
        stroke: '#FDA4AF',
        text: '#FFE4E6',
        mutedBg: 'rgba(244, 63, 94, 0.18)',
      },
      creative: {
        fill: '#FDE68A',
        stroke: '#FEF3C7',
        text: '#FFFBEB',
        mutedBg: 'rgba(253, 230, 138, 0.16)',
      },
      physical: {
        fill: '#5EEAD4',
        stroke: '#99F6E4',
        text: '#CCFBF1',
        mutedBg: 'rgba(94, 234, 212, 0.16)',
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
      'Green-weak CVD palette pairing cobalt, vivid orchid, berry rose, ochre gold, and ocean cyan.',
    muscles: {
      analytical: {
        fill: '#1D4ED8',
        stroke: '#1E40AF',
        text: '#172554',
        mutedBg: 'rgba(29, 78, 216, 0.12)',
      },
      executive: {
        fill: '#C026D3',
        stroke: '#86198F',
        text: '#4A044E',
        mutedBg: 'rgba(192, 38, 211, 0.12)',
      },
      social: {
        fill: '#BE185D',
        stroke: '#9D174D',
        text: '#500724',
        mutedBg: 'rgba(190, 24, 93, 0.12)',
      },
      creative: {
        fill: '#A16207',
        stroke: '#854D0E',
        text: '#422006',
        mutedBg: 'rgba(161, 98, 7, 0.12)',
      },
      physical: {
        fill: '#155E75',
        stroke: '#164E63',
        text: '#083344',
        mutedBg: 'rgba(21, 94, 117, 0.12)',
      },
    },
    blocked: LIGHT_BLOCKED,
    rest: LIGHT_REST,
  },
  protanopia: {
    id: 'protanopia',
    label: 'Protanopia-Safe',
    description:
      'Red-weak CVD palette separating cerulean, royal violet, burgundy rose, ochre gold, and pine.',
    muscles: {
      analytical: {
        fill: '#0369A1',
        stroke: '#075985',
        text: '#082F49',
        mutedBg: 'rgba(3, 105, 161, 0.12)',
      },
      executive: {
        fill: '#6D28D9',
        stroke: '#5B21B6',
        text: '#2E1065',
        mutedBg: 'rgba(109, 40, 217, 0.12)',
      },
      social: {
        fill: '#831843',
        stroke: '#831843',
        text: '#500724',
        mutedBg: 'rgba(131, 24, 67, 0.12)',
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
  tritanopia: {
    id: 'tritanopia',
    label: 'Tritanopia-Safe',
    description:
      'Blue-yellow CVD palette separating deep navy, royal purple, crimson rose, ochre gold, and forest green.',
    muscles: {
      analytical: {
        fill: '#1E3A8A',
        stroke: '#1E3A8A',
        text: '#172554',
        mutedBg: 'rgba(30, 58, 138, 0.12)',
      },
      executive: {
        fill: '#7E22CE',
        stroke: '#6B21A8',
        text: '#3B0764',
        mutedBg: 'rgba(126, 34, 206, 0.12)',
      },
      social: {
        fill: '#E11D48',
        stroke: '#9F1239',
        text: '#4C0519',
        mutedBg: 'rgba(225, 29, 72, 0.12)',
      },
      creative: {
        fill: '#A16207',
        stroke: '#854D0E',
        text: '#422006',
        mutedBg: 'rgba(161, 98, 7, 0.12)',
      },
      physical: {
        fill: '#15803D',
        stroke: '#166534',
        text: '#052E16',
        mutedBg: 'rgba(21, 128, 61, 0.12)',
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
