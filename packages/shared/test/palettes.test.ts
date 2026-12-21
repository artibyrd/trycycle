import { describe, expect, it } from 'vitest';
import {
  LIGHT_MUSCLE_PALETTES,
  MUSCLE_GROUPS,
  MUSCLE_LABELS,
  MUSCLE_PALETTES,
  MUSCLE_SHORT_LABELS,
  PALETTE_IDS,
  buildCustomSwatch,
  getPalette,
  isValidHexColor,
  resolvePalette,
  type PaletteId,
} from '../src';

const DARK_CARD_BG = '#14171D';
const LIGHT_CARD_BG = '#FAF8F5';
const LIGHT_WHITE_BG = '#FFFFFF';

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

function ciede2000([l1, a1, b1]: Rgb, [l2, a2, b2]: Rgb): number {
  const rad = (deg: number): number => (deg * Math.PI) / 180;
  const deg = (r: number): number => (r * 180) / Math.PI;

  const c1 = Math.hypot(a1, b1);
  const c2 = Math.hypot(a2, b2);
  const cAvg = (c1 + c2) / 2;
  const cAvg7 = Math.pow(cAvg, 7);
  const g = 0.5 * (1 - Math.sqrt(cAvg7 / (cAvg7 + Math.pow(25, 7))));

  const a1p = (1 + g) * a1;
  const a2p = (1 + g) * a2;
  const c1p = Math.hypot(a1p, b1);
  const c2p = Math.hypot(a2p, b2);

  const hp = (b: number, ap: number): number => {
    if (b === 0 && ap === 0) return 0;
    const angle = deg(Math.atan2(b, ap));
    return angle >= 0 ? angle : angle + 360;
  };
  const h1p = hp(b1, a1p);
  const h2p = hp(b2, a2p);

  const dLp = l2 - l1;
  const dCp = c2p - c1p;

  let dhp = 0;
  if (c1p * c2p !== 0) {
    const diff = h2p - h1p;
    if (Math.abs(diff) <= 180) dhp = diff;
    else if (diff > 180) dhp = diff - 360;
    else dhp = diff + 360;
  }
  const dHp = 2 * Math.sqrt(c1p * c2p) * Math.sin(rad(dhp / 2));

  const lAvg = (l1 + l2) / 2;
  const cAvgP = (c1p + c2p) / 2;
  let hAvgP = h1p + h2p;
  if (c1p * c2p !== 0) {
    if (Math.abs(h1p - h2p) <= 180) hAvgP = (h1p + h2p) / 2;
    else if (h1p + h2p < 360) hAvgP = (h1p + h2p + 360) / 2;
    else hAvgP = (h1p + h2p - 360) / 2;
  }

  const t =
    1 -
    0.17 * Math.cos(rad(hAvgP - 30)) +
    0.24 * Math.cos(rad(2 * hAvgP)) +
    0.32 * Math.cos(rad(3 * hAvgP + 6)) -
    0.2 * Math.cos(rad(4 * hAvgP - 63));

  const dTheta = 30 * Math.exp(-Math.pow((hAvgP - 275) / 25, 2));
  const cAvgP7 = Math.pow(cAvgP, 7);
  const rc = 2 * Math.sqrt(cAvgP7 / (cAvgP7 + Math.pow(25, 7)));
  const l50sq = Math.pow(lAvg - 50, 2);
  const sl = 1 + (0.015 * l50sq) / Math.sqrt(20 + l50sq);
  const sc = 1 + 0.045 * cAvgP;
  const sh = 1 + 0.015 * cAvgP * t;
  const rt = -Math.sin(rad(2 * dTheta)) * rc;

  return Math.sqrt(
    Math.pow(dLp / sl, 2) +
      Math.pow(dCp / sc, 2) +
      Math.pow(dHp / sh, 2) +
      rt * (dCp / sc) * (dHp / sh),
  );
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

function minPairwiseCiede2000(fills: readonly string[], mode: PaletteId): number {
  const labs = fills.map((hex) => linearRgbToLab(simulateCvd(hex, mode)));
  let minDe = Infinity;
  for (let i = 0; i < labs.length; i += 1) {
    for (let j = i + 1; j < labs.length; j += 1) {
      const de = ciede2000(labs[i]!, labs[j]!);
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
    '%s keeps all 5 muscle fills clearly distinct in both normal vision and target CVD (CIE76 & CIEDE2000)',
    (paletteId) => {
      const palette = MUSCLE_PALETTES[paletteId];
      const fills = MUSCLE_GROUPS.map((m) => palette.muscles[m].fill);

      expect(minPairwiseDeltaE(fills, 'default')).toBeGreaterThanOrEqual(34);
      expect(minPairwiseDeltaE(fills, paletteId)).toBeGreaterThanOrEqual(28);
      expect(minPairwiseCiede2000(fills, paletteId)).toBeGreaterThanOrEqual(20);
    },
  );
});

describe('LIGHT_MUSCLE_PALETTES light-cockpit readability & CVD separation', () => {
  it.each(PALETTE_IDS)(
    '%s meets WCAG contrast minimums on both warm alabaster (#FAF8F5) and white (#FFFFFF) cards',
    (paletteId) => {
      const palette = LIGHT_MUSCLE_PALETTES[paletteId];
      for (const muscle of MUSCLE_GROUPS) {
        const swatch = palette.muscles[muscle];
        for (const bg of [LIGHT_CARD_BG, LIGHT_WHITE_BG]) {
          expect(contrastRatio(swatch.fill, bg)).toBeGreaterThanOrEqual(4.5);
          expect(contrastRatio(swatch.stroke, bg)).toBeGreaterThanOrEqual(6.5);
          expect(contrastRatio(swatch.text, bg)).toBeGreaterThanOrEqual(10);
        }
      }
    },
  );

  it.each(PALETTE_IDS)(
    '%s keeps all 5 muscle fills clearly distinct in both normal vision and target CVD on light UI (CIE76 & CIEDE2000)',
    (paletteId) => {
      const palette = LIGHT_MUSCLE_PALETTES[paletteId];
      const fills = MUSCLE_GROUPS.map((m) => palette.muscles[m].fill);

      expect(minPairwiseDeltaE(fills, 'default')).toBeGreaterThanOrEqual(27);
      expect(minPairwiseDeltaE(fills, paletteId)).toBeGreaterThanOrEqual(27);
      expect(minPairwiseCiede2000(fills, paletteId)).toBeGreaterThanOrEqual(15);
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

    // Every CVD palette keeps intuitive colored social hues (no stark black/white)
    for (const id of PALETTE_IDS) {
      expect(MUSCLE_PALETTES[id].muscles.social.fill).not.toBe('#F8FAFC');
      expect(LIGHT_MUSCLE_PALETTES[id].muscles.social.fill).not.toBe('#18181B');
    }
    expect(MUSCLE_PALETTES.tritanopia.muscles.creative.fill).toBe('#FDE68A');
    expect(LIGHT_MUSCLE_PALETTES.tritanopia.muscles.creative.fill).toBe('#78350F');
  });

  it('derives contrast-safe custom swatches and resolves partial custom overrides cleanly', () => {
    expect(isValidHexColor('#38bdf8')).toBe(true);
    expect(isValidHexColor('#38BDF8')).toBe(true);
    expect(isValidHexColor('#fff')).toBe(false);
    expect(isValidHexColor('blue')).toBe(false);

    for (const hex of ['#FF551A', '#000000', '#FFFFFF', '#0EA5E9', '#A855F7']) {
      const darkSwatch = buildCustomSwatch(hex, 'dark');
      expect(darkSwatch.fill).toBe(hex);
      expect(contrastRatio(darkSwatch.stroke, DARK_CARD_BG)).toBeGreaterThanOrEqual(6.5);
      expect(contrastRatio(darkSwatch.text, DARK_CARD_BG)).toBeGreaterThanOrEqual(10);
      expect(darkSwatch.mutedBg).toContain('rgba(');

      const lightSwatch = buildCustomSwatch(hex, 'light');
      expect(lightSwatch.fill).toBe(hex);
      expect(contrastRatio(lightSwatch.stroke, LIGHT_CARD_BG)).toBeGreaterThanOrEqual(6.5);
      expect(contrastRatio(lightSwatch.text, LIGHT_CARD_BG)).toBeGreaterThanOrEqual(10);
      expect(lightSwatch.mutedBg).toContain('rgba(');
    }

    // No custom colors -> returns exact preset reference
    expect(resolvePalette('default', 'dark', null)).toBe(MUSCLE_PALETTES.default);
    expect(resolvePalette('deuteranopia', 'light', {})).toBe(LIGHT_MUSCLE_PALETTES.deuteranopia);

    // Partial custom override updates only chosen muscle and preserves rest
    const custom = resolvePalette('default', 'dark', {
      analytical: '#ff551a',
      social: 'not-a-hex',
    });
    expect(custom.muscles.analytical.fill).toBe('#FF551A');
    expect(custom.muscles.social).toEqual(MUSCLE_PALETTES.default.muscles.social);
    expect(custom.muscles.physical).toEqual(MUSCLE_PALETTES.default.muscles.physical);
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
