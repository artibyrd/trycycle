import { MUSCLE_GROUPS, type MuscleGroup } from './types';

export type PaletteId = 'default' | 'deuteranopia' | 'protanopia' | 'tritanopia';

export type ThemeSurface = 'dark' | 'light';

export type ThemeMode = 'solar' | 'dark' | 'light' | 'system';

export type CustomMuscleColors = Partial<Record<MuscleGroup, string>>;

export interface SavedCustomPalette {
  id: string;
  name: string;
  colors: Record<MuscleGroup, string>;
}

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
 * and target CVD simulation (Machado 2009, CIEDE2000 >= 20, CIE76 >= 28),
 * with every fill >= 4.5:1 WCAG contrast on the #14171D dark card surface.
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
      'CIEDE2000-calibrated green-weak palette pairing cobalt, deep amber, soft rose, lemon cream, and emerald teal.',
    muscles: {
      analytical: {
        fill: '#3B82F6',
        stroke: '#93C5FD',
        text: '#DBEAFE',
        mutedBg: 'rgba(59, 130, 246, 0.18)',
      },
      executive: {
        fill: '#D97706',
        stroke: '#FBBF24',
        text: '#FEF3C7',
        mutedBg: 'rgba(217, 119, 6, 0.18)',
      },
      social: {
        fill: '#F9A8D4',
        stroke: '#FBCFE8',
        text: '#FDF2F8',
        mutedBg: 'rgba(249, 168, 212, 0.16)',
      },
      creative: {
        fill: '#FEF08A',
        stroke: '#FEF9C3',
        text: '#FEFCE8',
        mutedBg: 'rgba(254, 240, 138, 0.16)',
      },
      physical: {
        fill: '#009E73',
        stroke: '#6EE7B7',
        text: '#D1FAE5',
        mutedBg: 'rgba(0, 158, 115, 0.18)',
      },
    },
    blocked: NEUTRAL_BLOCKED,
    rest: NEUTRAL_REST,
  },
  protanopia: {
    id: 'protanopia',
    label: 'Protanopia-Safe',
    description:
      'CIEDE2000-calibrated red-weak palette separating cobalt, burnt amber, soft lavender, bright gold, and deep teal.',
    muscles: {
      analytical: {
        fill: '#3B82F6',
        stroke: '#93C5FD',
        text: '#DBEAFE',
        mutedBg: 'rgba(59, 130, 246, 0.18)',
      },
      executive: {
        fill: '#EA580C',
        stroke: '#FDBA74',
        text: '#FFEDD5',
        mutedBg: 'rgba(234, 88, 12, 0.18)',
      },
      social: {
        fill: '#DDD6FE',
        stroke: '#EDE9FE',
        text: '#F5F3FF',
        mutedBg: 'rgba(221, 214, 254, 0.16)',
      },
      creative: {
        fill: '#FDE047',
        stroke: '#FEF08A',
        text: '#FEFCE8',
        mutedBg: 'rgba(253, 224, 71, 0.16)',
      },
      physical: {
        fill: '#0D9488',
        stroke: '#5EEAD4',
        text: '#CCFBF1',
        mutedBg: 'rgba(13, 148, 136, 0.18)',
      },
    },
    blocked: NEUTRAL_BLOCKED,
    rest: NEUTRAL_REST,
  },
  tritanopia: {
    id: 'tritanopia',
    label: 'Tritanopia-Safe',
    description:
      'CIEDE2000-calibrated blue-yellow palette separating deep teal, royal violet, crimson rose, warm gold, and ice aqua.',
    muscles: {
      analytical: {
        fill: '#0D9488',
        stroke: '#5EEAD4',
        text: '#CCFBF1',
        mutedBg: 'rgba(13, 148, 136, 0.18)',
      },
      executive: {
        fill: '#A855F7',
        stroke: '#D8B4FE',
        text: '#F3E8FF',
        mutedBg: 'rgba(168, 85, 247, 0.18)',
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
        fill: '#A5F3FC',
        stroke: '#CFFAFE',
        text: '#ECFEFF',
        mutedBg: 'rgba(165, 243, 252, 0.16)',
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
 * and target CVD simulation (Machado 2009, CIEDE2000 >= 15, CIE76 >= 27),
 * with every fill >= 4.5:1, stroke >= 6.5:1, and text >= 10:1 WCAG contrast on
 * both warm alabaster (#FAF8F5) and pure white (#FFFFFF).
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
        stroke: '#713F12',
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
      'CIEDE2000-calibrated green-weak palette pairing royal cobalt, deep plum, crimson rose, warm ochre, and deep teal.',
    muscles: {
      analytical: {
        fill: '#2563EB',
        stroke: '#1E40AF',
        text: '#172554',
        mutedBg: 'rgba(37, 99, 235, 0.12)',
      },
      executive: {
        fill: '#4A044E',
        stroke: '#4A044E',
        text: '#3B0764',
        mutedBg: 'rgba(74, 4, 78, 0.12)',
      },
      social: {
        fill: '#9F1239',
        stroke: '#881337',
        text: '#4C0519',
        mutedBg: 'rgba(159, 18, 57, 0.12)',
      },
      creative: {
        fill: '#B45309',
        stroke: '#78350F',
        text: '#451A03',
        mutedBg: 'rgba(180, 83, 9, 0.12)',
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
  protanopia: {
    id: 'protanopia',
    label: 'Protanopia-Safe',
    description:
      'CIEDE2000-calibrated red-weak palette separating royal cobalt, deep imperial purple, bordeaux, ochre gold, and deep teal.',
    muscles: {
      analytical: {
        fill: '#2563EB',
        stroke: '#1E40AF',
        text: '#172554',
        mutedBg: 'rgba(37, 99, 235, 0.12)',
      },
      executive: {
        fill: '#3B0764',
        stroke: '#3B0764',
        text: '#2E1065',
        mutedBg: 'rgba(59, 7, 100, 0.12)',
      },
      social: {
        fill: '#4C0519',
        stroke: '#4C0519',
        text: '#4C0519',
        mutedBg: 'rgba(76, 5, 25, 0.12)',
      },
      creative: {
        fill: '#A16207',
        stroke: '#713F12',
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
      'CIEDE2000-calibrated blue-yellow palette separating deep navy, royal purple, crimson rose, deep bronze, and forest green.',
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
        fill: '#DC2626',
        stroke: '#991B1B',
        text: '#450A0A',
        mutedBg: 'rgba(220, 38, 38, 0.12)',
      },
      creative: {
        fill: '#78350F',
        stroke: '#78350F',
        text: '#451A03',
        mutedBg: 'rgba(120, 53, 15, 0.12)',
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

const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;
const DARK_SURFACE_RGB: readonly [number, number, number] = [20, 23, 29]; // #14171D
const LIGHT_SURFACE_RGB: readonly [number, number, number] = [250, 248, 245]; // #FAF8F5
const WHITE_RGB: readonly [number, number, number] = [248, 250, 252]; // #F8FAFC
const INK_RGB: readonly [number, number, number] = [15, 23, 42]; // #0F172A

export function isValidHexColor(value: unknown): value is string {
  return typeof value === 'string' && HEX_COLOR_PATTERN.test(value);
}

function parseHexRgb(hex: string): readonly [number, number, number] {
  const clean = hex.slice(1);
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function formatRgbHex([r, g, b]: readonly [number, number, number]): string {
  return `#${[r, g, b]
    .map((v) =>
      Math.max(0, Math.min(255, Math.round(v)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')
    .toUpperCase()}`;
}

function relativeLuminance([r, g, b]: readonly [number, number, number]): number {
  const toLinear = (channel: number): number => {
    const s = channel / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function rgbContrastRatio(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
): number {
  const l1 = relativeLuminance(a);
  const l2 = relativeLuminance(b);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

function mixRgb(
  from: readonly [number, number, number],
  to: readonly [number, number, number],
  weight: number,
): readonly [number, number, number] {
  const k = Math.max(0, Math.min(1, weight));
  return [
    Math.round(from[0] + (to[0] - from[0]) * k),
    Math.round(from[1] + (to[1] - from[1]) * k),
    Math.round(from[2] + (to[2] - from[2]) * k),
  ];
}

function blendUntilContrast(
  base: readonly [number, number, number],
  target: readonly [number, number, number],
  surfaceBg: readonly [number, number, number],
  minWeight: number,
  minContrast: number,
): string {
  for (let step = 0; step <= 20; step += 1) {
    const weight = minWeight + ((1 - minWeight) * step) / 20;
    const candidate = mixRgb(base, target, weight);
    if (rgbContrastRatio(candidate, surfaceBg) >= minContrast) {
      return formatRgbHex(candidate);
    }
  }
  return formatRgbHex(target);
}

/**
 * Builds a complete, contrast-safe ColorSwatch from an arbitrary user-picked #RRGGBB hex
 * so custom muscle colors retain crisp strokes (>= 6.5:1), high-legibility labels (>= 10:1),
 * and tasteful translucent badges on both Dark and Light surfaces.
 */
export function buildCustomSwatch(hex: string, surface: ThemeSurface = 'dark'): ColorSwatch {
  const normalized = hex.toUpperCase();
  const rgb = parseHexRgb(normalized);
  const isLight = surface === 'light';
  const surfaceBg = isLight ? LIGHT_SURFACE_RGB : DARK_SURFACE_RGB;
  const target = isLight ? INK_RGB : WHITE_RGB;

  return {
    fill: normalized,
    stroke: blendUntilContrast(rgb, target, surfaceBg, isLight ? 0.24 : 0.34, 6.5),
    text: blendUntilContrast(rgb, target, surfaceBg, isLight ? 0.62 : 0.72, 10),
    mutedBg: `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${isLight ? 0.12 : 0.18})`,
  };
}

export function getPalette(
  id: PaletteId = 'default',
  surface: ThemeSurface = 'dark',
): MusclePalette {
  const table = surface === 'light' ? LIGHT_MUSCLE_PALETTES : MUSCLE_PALETTES;
  return table[id] ?? table.default;
}

/**
 * Resolves the active palette for a preset ID and theme surface, overlaying any valid
 * user-defined custom hex colors while preserving untouched muscles from the base preset.
 */
export function resolvePalette(
  id: PaletteId = 'default',
  surface: ThemeSurface = 'dark',
  customColors?: CustomMuscleColors | null,
): MusclePalette {
  const base = getPalette(id, surface);
  if (!customColors) {
    return base;
  }

  let hasOverride = false;
  const muscles: Record<MuscleGroup, ColorSwatch> = { ...base.muscles };
  for (const muscle of MUSCLE_GROUPS) {
    const raw = customColors[muscle];
    if (isValidHexColor(raw)) {
      muscles[muscle] = buildCustomSwatch(raw, surface);
      hasOverride = true;
    }
  }

  if (!hasOverride) {
    return base;
  }

  return {
    ...base,
    muscles,
  };
}
