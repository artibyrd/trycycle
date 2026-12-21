import type { ThemeSurface } from '@trycycle/shared';
import { getSolarMinuteOfDay, getSunTimes, type UserLocation } from './sunTimes';

type Rgb = readonly [number, number, number];

export interface CelestialBodyPosition {
  /** Horizontal viewport percentage (0–100). */
  x: number;
  /** Vertical viewport percentage (0–115). */
  y: number;
  /** Layer visibility weight (0–1). */
  visibility: number;
}

export interface SolarSkyTokens {
  skyTop: string;
  skyMid: string;
  skyBot: string;
  celestialLayers: string;
  cardSurface: string;
  twilightFactor: number;
  isDay: boolean;
  sun: CelestialBodyPosition;
  moon: CelestialBodyPosition;
}

// Approved S1 · Twilight Bridge base sky stops (RGB)
const LIGHT_NOON: readonly [Rgb, Rgb, Rgb] = [
  [240, 234, 227], // #F0EAE3
  [236, 231, 226], // #ECE7E2
  [231, 229, 232], // #E7E5E8
];

const LIGHT_TWILIGHT: readonly [Rgb, Rgb, Rgb] = [
  [217, 206, 220], // #D9CEDC
  [225, 212, 216], // #E1D4D8
  [230, 214, 206], // #E6D6CE
];

const DARK_MIDNIGHT: readonly [Rgb, Rgb, Rgb] = [
  [13, 14, 24], // #0D0E18
  [10, 11, 18], // #0A0B12
  [8, 9, 15], // #08090F
];

const DARK_TWILIGHT: readonly [Rgb, Rgb, Rgb] = [
  [33, 24, 50], // #211832
  [27, 21, 41], // #1B1529
  [34, 23, 35], // #221723
];

// Sun temperature ramp (Dawn rose-apricot -> High Noon golden-apricot -> Sunset tangerine)
const DAWN_PRIMARY: Rgb = [255, 114, 78];
const DAWN_SECONDARY: Rgb = [244, 114, 182];
const NOON_PRIMARY: Rgb = [255, 148, 52];
const NOON_SECONDARY: Rgb = [251, 188, 42];
const SUNSET_PRIMARY: Rgb = [249, 102, 28];
const SUNSET_SECONDARY: Rgb = [234, 88, 12];

// BD-3 Moon palette (Indigo-Violet -> Periwinkle zenith)
const MOON_HORIZON_PRIMARY: Rgb = [112, 74, 232];
const MOON_ZENITH_PRIMARY: Rgb = [176, 188, 255];
const MOON_HORIZON_SECONDARY: Rgb = [67, 56, 202];
const MOON_ZENITH_SECONDARY: Rgb = [124, 58, 237];

// Smooth opposition handoff window in minutes around sunrise/sunset
const TWILIGHT_BASE_WINDOW_MIN = 150;
const OPPOSITION_OVERLAP_MIN = 95;

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function lerpRgb(from: Rgb, to: Rgb, t: number): Rgb {
  const k = clamp01(t);
  return [
    Math.round(from[0] + (to[0] - from[0]) * k),
    Math.round(from[1] + (to[1] - from[1]) * k),
    Math.round(from[2] + (to[2] - from[2]) * k),
  ];
}

function rgbToHex([r, g, b]: Rgb): string {
  return `#${[r, g, b]
    .map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()}`;
}

function rgba(rgb: Rgb, alpha: number): string {
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha.toFixed(3)})`;
}

/**
 * Pure deterministic S1 · Twilight Bridge celestial calculator.
 * Computes the continuous 24h Left -> Top -> Right opposition Sun & BD-3 Purple Moon arcs
 * along with base-hue twilight stops so sunrise/sunset transitions dissolve smoothly.
 */
export function computeSolarSkyForMinutes(
  surface: ThemeSurface,
  minuteOfDay: number,
  sunriseMinute = 360,
  sunsetMinute = 1080,
): SolarSkyTokens {
  const min = ((minuteOfDay % 1440) + 1440) % 1440;
  const safeSunrise = Math.max(30, Math.min(700, sunriseMinute));
  const safeSunset = Math.max(safeSunrise + 60, Math.min(1410, sunsetMinute));
  const dayLen = safeSunset - safeSunrise;
  const nightLen = 1440 - dayLen;
  const isDay = min >= safeSunrise && min < safeSunset;

  let sunX = 50;
  let sunY = 115;
  let sunVis = 0;
  let sunDp = 0.5;

  let moonX = 50;
  let moonY = 115;
  let moonVis = 0;
  let moonNp = 0.5;

  let twilightFactor = 0;

  if (isDay) {
    sunDp = (min - safeSunrise) / dayLen;
    const elev = Math.sin(sunDp * Math.PI);
    sunX = 4 + sunDp * 92;
    sunY = 94 - elev * 90;
    sunVis = 1;

    const sinceSunrise = min - safeSunrise;
    const untilSunset = safeSunset - min;
    const distFromEdge = Math.min(sinceSunrise, untilSunset);
    twilightFactor = Math.pow(Math.max(0, 1 - distFromEdge / TWILIGHT_BASE_WINDOW_MIN), 1.35);

    if (sinceSunrise < OPPOSITION_OVERLAP_MIN) {
      moonVis = (1 - sinceSunrise / OPPOSITION_OVERLAP_MIN) * 0.78;
      moonX = 94;
      moonY = 90 + (sinceSunrise / OPPOSITION_OVERLAP_MIN) * 16;
      moonNp = 0.96;
    } else if (untilSunset < OPPOSITION_OVERLAP_MIN) {
      moonVis = (1 - untilSunset / OPPOSITION_OVERLAP_MIN) * 0.78;
      moonX = 6;
      moonY = 90 + (untilSunset / OPPOSITION_OVERLAP_MIN) * 16;
      moonNp = 0.04;
    }
  } else {
    const elapsedNight = min >= safeSunset ? min - safeSunset : min + (1440 - safeSunset);
    moonNp = elapsedNight / nightLen;
    const mElev = Math.sin(moonNp * Math.PI);
    moonX = 4 + moonNp * 92;
    moonY = 94 - mElev * 90;
    moonVis = 1;

    const untilSunrise = nightLen - elapsedNight;
    const distFromEdge = Math.min(elapsedNight, untilSunrise);
    twilightFactor = Math.pow(Math.max(0, 1 - distFromEdge / TWILIGHT_BASE_WINDOW_MIN), 1.35);

    if (elapsedNight < OPPOSITION_OVERLAP_MIN) {
      sunVis = (1 - elapsedNight / OPPOSITION_OVERLAP_MIN) * 0.85;
      sunX = 94;
      sunY = 90 + (elapsedNight / OPPOSITION_OVERLAP_MIN) * 16;
      sunDp = 1;
    } else if (untilSunrise < OPPOSITION_OVERLAP_MIN) {
      sunVis = (1 - untilSunrise / OPPOSITION_OVERLAP_MIN) * 0.85;
      sunX = 6;
      sunY = 90 + (untilSunrise / OPPOSITION_OVERLAP_MIN) * 16;
      sunDp = 0;
    }
  }

  const [baseTop, baseMid, baseBot]: readonly [Rgb, Rgb, Rgb] =
    surface === 'light'
      ? [
          lerpRgb(LIGHT_NOON[0], LIGHT_TWILIGHT[0], twilightFactor),
          lerpRgb(LIGHT_NOON[1], LIGHT_TWILIGHT[1], twilightFactor),
          lerpRgb(LIGHT_NOON[2], LIGHT_TWILIGHT[2], twilightFactor),
        ]
      : [
          lerpRgb(DARK_MIDNIGHT[0], DARK_TWILIGHT[0], twilightFactor),
          lerpRgb(DARK_MIDNIGHT[1], DARK_TWILIGHT[1], twilightFactor),
          lerpRgb(DARK_MIDNIGHT[2], DARK_TWILIGHT[2], twilightFactor),
        ];

  const sx = Math.round(sunX);
  const sy = Math.round(sunY);
  const mx = Math.round(moonX);
  const my = Math.round(moonY);

  const sunPrimary =
    sunDp < 0.5
      ? lerpRgb(DAWN_PRIMARY, NOON_PRIMARY, sunDp * 2)
      : lerpRgb(NOON_PRIMARY, SUNSET_PRIMARY, (sunDp - 0.5) * 2);
  const sunSecondary =
    sunDp < 0.5
      ? lerpRgb(DAWN_SECONDARY, NOON_SECONDARY, sunDp * 2)
      : lerpRgb(NOON_SECONDARY, SUNSET_SECONDARY, (sunDp - 0.5) * 2);

  const moonPeak = Math.sin(moonNp * Math.PI);
  const moonPrimary = lerpRgb(MOON_HORIZON_PRIMARY, MOON_ZENITH_PRIMARY, moonPeak * 0.42);
  const moonSecondary = lerpRgb(MOON_HORIZON_SECONDARY, MOON_ZENITH_SECONDARY, moonPeak * 0.65);

  const layers: string[] = [];
  if (sunVis > 0.01) {
    const a1 = (surface === 'light' ? 0.3 : 0.22) * sunVis;
    const a2 = (surface === 'light' ? 0.21 : 0.15) * sunVis;
    layers.push(
      `radial-gradient(ellipse 84% 60% at ${sx}% ${sy}%, ${rgba(sunPrimary, a1)}, transparent 66%)`,
    );
    layers.push(
      `radial-gradient(ellipse 116% 68% at ${sx}% ${Math.min(104, sy + 6)}%, ${rgba(sunSecondary, a2)}, transparent 72%)`,
    );
  }
  if (moonVis > 0.01) {
    const a1 = (surface === 'dark' ? 0.3 : 0.24) * moonVis;
    const a2 = (surface === 'dark' ? 0.22 : 0.18) * moonVis;
    layers.push(
      `radial-gradient(ellipse 84% 60% at ${mx}% ${my}%, ${rgba(moonPrimary, a1)}, transparent 64%)`,
    );
    layers.push(
      `radial-gradient(ellipse 116% 68% at ${mx}% ${Math.min(104, my + 8)}%, ${rgba(moonSecondary, a2)}, transparent 72%)`,
    );
  }

  const cardSurface =
    surface === 'light'
      ? rgbToHex(lerpRgb([250, 248, 245], [247, 244, 246], twilightFactor))
      : rgbToHex(lerpRgb([20, 23, 29], [24, 23, 36], twilightFactor));

  return {
    skyTop: rgbToHex(baseTop),
    skyMid: rgbToHex(baseMid),
    skyBot: rgbToHex(baseBot),
    celestialLayers: layers.join(', '),
    cardSurface,
    twilightFactor,
    isDay,
    sun: { x: sx, y: sy, visibility: sunVis },
    moon: { x: mx, y: my, visibility: moonVis },
  };
}

/**
 * Computes S1 · Twilight Bridge sky CSS tokens for the current clock timestamp and
 * optional solar location (computed offline via SunCalc).
 */
export function computeSolarSkyTokens(
  surface: ThemeSurface,
  now: Date,
  location: Pick<UserLocation, 'latitude' | 'longitude'> | null = null,
): SolarSkyTokens {
  const { sunriseHour, sunsetHour } = getSunTimes(location, now);
  const minuteOfDay = getSolarMinuteOfDay(location, now);
  return computeSolarSkyForMinutes(surface, minuteOfDay, sunriseHour * 60, sunsetHour * 60);
}
