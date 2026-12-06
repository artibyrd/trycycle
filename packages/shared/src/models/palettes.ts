import { type MuscleGroup } from './types';

export type PaletteId = 'default' | 'deuteranopia' | 'protanopia' | 'tritanopia';

export const PALETTE_IDS: readonly PaletteId[] = [
  'default',
  'deuteranopia',
  'protanopia',
  'tritanopia',
] as const;

export interface ColorSwatch {
  fill: string;
  stroke: string;
  text: string;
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
  fill: '#475569',
  stroke: '#94A3B8',
  text: '#E2E8F0',
  mutedBg: 'rgba(71, 85, 105, 0.22)',
};

const NEUTRAL_REST: ColorSwatch = {
  fill: '#0F766E',
  stroke: '#2DD4BF',
  text: '#CCFBF1',
  mutedBg: 'rgba(45, 212, 191, 0.16)',
};

export const MUSCLE_PALETTES: Record<PaletteId, MusclePalette> = {
  default: {
    id: 'default',
    label: 'Standard',
    description: 'Balanced high-contrast palette for dark cockpit themes.',
    muscles: {
      analytical: {
        fill: '#0284C7',
        stroke: '#38BDF8',
        text: '#E0F2FE',
        mutedBg: 'rgba(56, 189, 248, 0.18)',
      },
      creative: {
        fill: '#9333EA',
        stroke: '#C084FC',
        text: '#F3E8FF',
        mutedBg: 'rgba(192, 132, 252, 0.18)',
      },
      executive: {
        fill: '#D97706',
        stroke: '#FBBF24',
        text: '#FEF3C7',
        mutedBg: 'rgba(251, 191, 36, 0.18)',
      },
      physical: {
        fill: '#059669',
        stroke: '#34D399',
        text: '#D1FAE5',
        mutedBg: 'rgba(52, 211, 153, 0.18)',
      },
      social: {
        fill: '#E11D48',
        stroke: '#FB7185',
        text: '#FFE4E6',
        mutedBg: 'rgba(251, 113, 133, 0.18)',
      },
    },
    blocked: NEUTRAL_BLOCKED,
    rest: NEUTRAL_REST,
  },
  deuteranopia: {
    id: 'deuteranopia',
    label: 'Deuteranopia-Safe',
    description: 'Red-green CVD-safe palette using blue, sky, orange, magenta, and yellow.',
    muscles: {
      analytical: {
        fill: '#0072B2',
        stroke: '#38BDF8',
        text: '#E0F2FE',
        mutedBg: 'rgba(0, 114, 178, 0.24)',
      },
      creative: {
        fill: '#A2497C',
        stroke: '#E89AC7',
        text: '#FCE7F3',
        mutedBg: 'rgba(204, 121, 167, 0.22)',
      },
      executive: {
        fill: '#C97A00',
        stroke: '#F5B041',
        text: '#FEF3C7',
        mutedBg: 'rgba(230, 159, 0, 0.22)',
      },
      physical: {
        fill: '#0E94C4',
        stroke: '#7DD3FC',
        text: '#E0F2FE',
        mutedBg: 'rgba(86, 180, 233, 0.22)',
      },
      social: {
        fill: '#B59B00',
        stroke: '#F0E442',
        text: '#FEF9C3',
        mutedBg: 'rgba(240, 228, 66, 0.20)',
      },
    },
    blocked: NEUTRAL_BLOCKED,
    rest: {
      fill: '#334155',
      stroke: '#CBD5E1',
      text: '#F1F5F9',
      mutedBg: 'rgba(148, 163, 184, 0.18)',
    },
  },
  protanopia: {
    id: 'protanopia',
    label: 'Protanopia-Safe',
    description: 'Red-weak CVD-safe palette separating cobalt, cyan, lavender, amber, and gold.',
    muscles: {
      analytical: {
        fill: '#1D4ED8',
        stroke: '#60A5FA',
        text: '#DBEAFE',
        mutedBg: 'rgba(59, 130, 246, 0.22)',
      },
      creative: {
        fill: '#7C3AED',
        stroke: '#C4B5FD',
        text: '#EDE9FE',
        mutedBg: 'rgba(167, 139, 250, 0.22)',
      },
      executive: {
        fill: '#D97706',
        stroke: '#FBBF24',
        text: '#FEF3C7',
        mutedBg: 'rgba(245, 158, 11, 0.22)',
      },
      physical: {
        fill: '#0891B2',
        stroke: '#22D3EE',
        text: '#CFFAFE',
        mutedBg: 'rgba(34, 211, 238, 0.20)',
      },
      social: {
        fill: '#A16207',
        stroke: '#FDE047',
        text: '#FEF9C3',
        mutedBg: 'rgba(253, 224, 71, 0.18)',
      },
    },
    blocked: NEUTRAL_BLOCKED,
    rest: {
      fill: '#334155',
      stroke: '#CBD5E1',
      text: '#F1F5F9',
      mutedBg: 'rgba(148, 163, 184, 0.18)',
    },
  },
  tritanopia: {
    id: 'tritanopia',
    label: 'Tritanopia-Safe',
    description: 'Blue-yellow CVD-safe palette pairing crimson, coral, pink, teal, and cyan.',
    muscles: {
      analytical: {
        fill: '#0F766E',
        stroke: '#2DD4BF',
        text: '#CCFBF1',
        mutedBg: 'rgba(45, 212, 191, 0.20)',
      },
      creative: {
        fill: '#BE123C',
        stroke: '#FB7185',
        text: '#FFE4E6',
        mutedBg: 'rgba(225, 29, 72, 0.22)',
      },
      executive: {
        fill: '#C2410C',
        stroke: '#FB923C',
        text: '#FFEDD5',
        mutedBg: 'rgba(251, 146, 60, 0.22)',
      },
      physical: {
        fill: '#0E7490',
        stroke: '#67E8F9',
        text: '#CFFAFE',
        mutedBg: 'rgba(34, 211, 238, 0.20)',
      },
      social: {
        fill: '#9D174D',
        stroke: '#F472B6',
        text: '#FCE7F3',
        mutedBg: 'rgba(244, 114, 182, 0.22)',
      },
    },
    blocked: NEUTRAL_BLOCKED,
    rest: {
      fill: '#3F3F46',
      stroke: '#D4D4D8',
      text: '#F4F4F5',
      mutedBg: 'rgba(161, 161, 170, 0.18)',
    },
  },
};

export function getPalette(id: PaletteId = 'default'): MusclePalette {
  return MUSCLE_PALETTES[id] ?? MUSCLE_PALETTES.default;
}
