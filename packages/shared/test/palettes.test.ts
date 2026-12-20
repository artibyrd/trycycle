import { describe, expect, it } from 'vitest';
import {
  LIGHT_MUSCLE_PALETTES,
  MUSCLE_GROUPS,
  MUSCLE_LABELS,
  MUSCLE_PALETTES,
  MUSCLE_SHORT_LABELS,
  PALETTE_IDS,
  getPalette,
  type PaletteId,
} from '../src';

const DARK_CARD_BG = '#14171D';
const LIGHT_CARD_BG = '#FFFFFF';

type Rgb = readonly [number, number, number];
type Matrix3 = readonly [Rgb, Rgb, Rgb];

// Machado et al. (2009) linear-RGB severity 1.0 CVD simulation matrices
const CVD_MATRICES: Record<PaletteId, Matrix3> = {
  default: [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ],
  deuteranopia: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  protanopia: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  tritanopia: [
    [1.255528, -0.076749, -0.178779],
    [-0.078411, 0.930809, 0.147602],
    [0.004733, 0.691367, 0.3039],
  ],
};

function hexToLinearRgb(hex: string): Rgb {
  const clean = hex.replace(/^#/, '');
  const toLin = (byteHex: string): number => {
    const s = parseInt(byteHex, 16) / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return [toLin(clean.slice(0, 2)), toLin(clean.slice(2, 4)), toLin(clean.slice(4, 6))];
}

function contrastRatio(hexA: string, hexB: string): number {
  const lum = (hex: string): number => {
    const [r, g, b] = hexToLinearRgb(hex);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const l1 = lum(hexA);
  const l2 = lum(hexB);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

function simulateCvd(hex: string, mode: PaletteId): Rgb {
  const [r, g, b] = hexToLinearRgb(hex);
  const [rowR, rowG, rowB] = CVD_MATRICES[mode];
  const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
  return [
    clamp01(rowR[0] * r + rowR[1] * g + rowR[2] * b),
    clamp01(rowG[0] * r + rowG[1] * g + rowG[2] * b),
    clamp01(rowB[0] * r + rowB[1] * g + rowB[2] * b),
  ];
}

function linearRgbToLab([r, g, b]: Rgb): Rgb {
  const x = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047;
  const y = 0.2126729 * r + 0.7151522 * g + 0.072175 * b;
  const z = (0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883;
  const f = (t: number): number => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = f(x);
  const fy = f(y);
  const fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

function minPairwiseDeltaE(fills: readonly string[], mode: PaletteId): number {
  const labs = fills.map((hex) => linearRgbToLab(simulateCvd(hex, mode)));
  let minDe = Infinity;
  for (let i = 0; i < labs.length; i += 1) {
    for (let j = i + 1; j < labs.length; j += 1) {
      const a = labs[i]!;
      const b = labs[j]!;
      const de = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      if (de < minDe) {
        minDe = de;
      }
    }
  }
  return minDe;
}

describe('MUSCLE_PALETTES dark-cockpit readability & CVD separation', () => {
  it.each(PALETTE_IDS)('%s meets WCAG contrast minimums on dark card background', (paletteId) => {
    const palette = MUSCLE_PALETTES[paletteId];
    for (const muscle of MUSCLE_GROUPS) {
      const swatch = palette.muscles[muscle];
      expect(contrastRatio(swatch.fill, DARK_CARD_BG)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(swatch.stroke, DARK_CARD_BG)).toBeGreaterThanOrEqual(6.5);
      expect(contrastRatio(swatch.text, DARK_CARD_BG)).toBeGreaterThanOrEqual(10);
    }
  });

  it.each(PALETTE_IDS)(
    '%s keeps all 5 muscle fills clearly distinct in both normal vision and target CVD',
    (paletteId) => {
      const palette = MUSCLE_PALETTES[paletteId];
      const fills = MUSCLE_GROUPS.map((m) => palette.muscles[m].fill);

      expect(minPairwiseDeltaE(fills, 'default')).toBeGreaterThanOrEqual(34);
      expect(minPairwiseDeltaE(fills, paletteId)).toBeGreaterThanOrEqual(25);
    },
  );
});

describe('LIGHT_MUSCLE_PALETTES light-cockpit readability & CVD separation', () => {
  it.each(PALETTE_IDS)('%s meets WCAG contrast minimums on light card background', (paletteId) => {
    const palette = LIGHT_MUSCLE_PALETTES[paletteId];
    for (const muscle of MUSCLE_GROUPS) {
      const swatch = palette.muscles[muscle];
      expect(contrastRatio(swatch.fill, LIGHT_CARD_BG)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(swatch.stroke, LIGHT_CARD_BG)).toBeGreaterThanOrEqual(6.5);
      expect(contrastRatio(swatch.text, LIGHT_CARD_BG)).toBeGreaterThanOrEqual(10);
    }
  });

  it.each(PALETTE_IDS)(
    '%s keeps all 5 muscle fills clearly distinct in both normal vision and target CVD on light UI',
    (paletteId) => {
      const palette = LIGHT_MUSCLE_PALETTES[paletteId];
      const fills = MUSCLE_GROUPS.map((m) => palette.muscles[m].fill);

      expect(minPairwiseDeltaE(fills, 'default')).toBeGreaterThanOrEqual(34);
      expect(minPairwiseDeltaE(fills, paletteId)).toBeGreaterThanOrEqual(25);
    },
  );

  it('resolves dark or light palettes via getPalette(id, surface) with dark default', () => {
    expect(getPalette('default')).toEqual(MUSCLE_PALETTES.default);
    expect(getPalette('deuteranopia', 'dark')).toEqual(MUSCLE_PALETTES.deuteranopia);
    expect(getPalette('deuteranopia', 'light')).toEqual(LIGHT_MUSCLE_PALETTES.deuteranopia);
  });

  it('uses canonical Analytical -> Executive -> Social -> Creative -> Physical spectrum order with Palette A aligned standard and CVD mappings', () => {
    expect(MUSCLE_GROUPS).toEqual(['analytical', 'executive', 'social', 'creative', 'physical']);
    expect(MUSCLE_PALETTES.default.muscles.executive.fill).toBe('#C084FC');
    expect(MUSCLE_PALETTES.default.muscles.creative.fill).toBe('#FBBF24');
    expect(LIGHT_MUSCLE_PALETTES.default.muscles.executive.fill).toBe('#7C3AED');
    expect(LIGHT_MUSCLE_PALETTES.default.muscles.creative.fill).toBe('#A16207');

    // CVD palettes align their gold/warm-spark swatch to creative and orchid/rosewood to executive
    expect(MUSCLE_PALETTES.deuteranopia.muscles.creative.fill).toBe('#FDE047');
    expect(MUSCLE_PALETTES.protanopia.muscles.creative.fill).toBe('#FACC15');
    expect(MUSCLE_PALETTES.tritanopia.muscles.creative.fill).toBe('#FB923C');
    expect(LIGHT_MUSCLE_PALETTES.deuteranopia.muscles.creative.fill).toBe('#A16207');
    expect(LIGHT_MUSCLE_PALETTES.protanopia.muscles.creative.fill).toBe('#A16207');
    expect(LIGHT_MUSCLE_PALETTES.tritanopia.muscles.creative.fill).toBe('#DC2626');
  });

  it('provides clean full and compact labels for every muscle without awkward truncation', () => {
    for (const muscle of MUSCLE_GROUPS) {
      expect(MUSCLE_LABELS[muscle].length).toBeGreaterThan(0);
      expect(MUSCLE_SHORT_LABELS[muscle].length).toBeGreaterThan(0);
      expect(MUSCLE_SHORT_LABELS[muscle].toLowerCase()).not.toBe('anal');
    }
  });

  it('keeps Deep Twilight Indigo rest and Architectural Slate blocked legible and distinct from physical on both surfaces', () => {
    for (const id of PALETTE_IDS) {
      const dark = getPalette(id, 'dark');
      expect(contrastRatio(dark.rest.text, DARK_CARD_BG)).toBeGreaterThanOrEqual(10);
      expect(contrastRatio(dark.blocked.text, DARK_CARD_BG)).toBeGreaterThanOrEqual(10);
      expect(dark.rest.fill).not.toBe(dark.muscles.physical.fill);
      expect(dark.rest.fill).not.toBe(dark.blocked.fill);

      const light = getPalette(id, 'light');
      expect(contrastRatio(light.rest.fill, LIGHT_CARD_BG)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(light.blocked.fill, LIGHT_CARD_BG)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(light.rest.text, LIGHT_CARD_BG)).toBeGreaterThanOrEqual(10);
      expect(contrastRatio(light.blocked.text, LIGHT_CARD_BG)).toBeGreaterThanOrEqual(10);
      expect(light.rest.fill).not.toBe(light.muscles.physical.fill);
      expect(light.rest.fill).not.toBe(light.blocked.fill);
    }
  });
});
