// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { computeSolarSkyForMinutes, computeSolarSkyTokens } from '@/utils/solarSky';
import { applySolarSkyToDocument } from '@/utils/themeDom';

describe('S1 · Twilight Bridge 24h Celestial Sky Engine', () => {
  it('moves the Sun from bottom-left (sunrise) to top-center (high noon) to bottom-right (sunset)', () => {
    const sunrise = computeSolarSkyForMinutes('light', 360, 360, 1080);
    const noon = computeSolarSkyForMinutes('light', 720, 360, 1080);
    const lateSunset = computeSolarSkyForMinutes('light', 1075, 360, 1080);

    expect(sunrise.isDay).toBe(true);
    expect(sunrise.sun.x).toBeLessThanOrEqual(10);
    expect(sunrise.sun.y).toBeGreaterThanOrEqual(88);
    expect(sunrise.sun.visibility).toBe(1);

    expect(noon.isDay).toBe(true);
    expect(noon.sun.x).toBe(50);
    expect(noon.sun.y).toBe(4);
    expect(noon.sun.visibility).toBe(1);
    expect(noon.moon.visibility).toBe(0);
    expect(noon.celestialLayers).toContain('at 50% 4%');

    expect(lateSunset.isDay).toBe(true);
    expect(lateSunset.sun.x).toBeGreaterThanOrEqual(90);
    expect(lateSunset.sun.y).toBeGreaterThanOrEqual(88);
    expect(lateSunset.moon.visibility).toBeGreaterThan(0);
  });

  it('switches overnight to BD-3 purple-indigo Moon arc with zero stray orange at midnight', () => {
    const midnight = computeSolarSkyForMinutes('dark', 0, 360, 1080);

    expect(midnight.isDay).toBe(false);
    expect(midnight.sun.visibility).toBe(0);
    expect(midnight.moon.visibility).toBe(1);
    expect(midnight.moon.x).toBe(50);
    expect(midnight.moon.y).toBe(4);
    expect(midnight.skyTop).toBe('#0D0E18');
    expect(midnight.skyMid).toBe('#0A0B12');
    expect(midnight.skyBot).toBe('#08090F');
    // Only moon layers present at midnight (no sun orange RGB 255,148 / 249,102)
    expect(midnight.celestialLayers).toContain('at 50% 4%');
    expect(midnight.celestialLayers).not.toContain('255, 148');
    expect(midnight.celestialLayers).not.toContain('249, 102');
  });

  it('shifts main background base stops smoothly toward twilight lavender-sand / plum-indigo near sunrise & sunset', () => {
    const noonLight = computeSolarSkyForMinutes('light', 720, 360, 1080);
    const duskLight = computeSolarSkyForMinutes('light', 1070, 360, 1080);
    const duskDark = computeSolarSkyForMinutes('dark', 1090, 360, 1080);
    const midnightDark = computeSolarSkyForMinutes('dark', 0, 360, 1080);

    expect(noonLight.twilightFactor).toBe(0);
    expect(noonLight.skyTop).toBe('#F0EAE3');
    expect(noonLight.skyBot).toBe('#E7E5E8');

    expect(duskLight.twilightFactor).toBeGreaterThan(0.8);
    expect(duskLight.skyTop).not.toBe(noonLight.skyTop);

    expect(duskDark.twilightFactor).toBeGreaterThan(0.8);
    expect(duskDark.skyTop).not.toBe(midnightDark.skyTop);
    // Twilight overlap keeps both sun & moon visible across sunset handoff
    expect(duskDark.sun.visibility).toBeGreaterThan(0.5);
    expect(duskDark.moon.visibility).toBe(1);
  });

  it('computes location-aware tokens offline and writes CSS custom properties to documentElement', () => {
    // 19:00 UTC in Denver (-105 deg) = 12:00 solar noon
    const denverNoon = computeSolarSkyTokens('light', new Date('2026-06-21T19:00:00Z'), {
      latitude: 39.74,
      longitude: -105,
    });
    expect(denverNoon.isDay).toBe(true);
    expect(denverNoon.sun.x).toBeGreaterThan(40);
    expect(denverNoon.sun.x).toBeLessThan(60);
    expect(denverNoon.sun.y).toBeLessThan(15);

    applySolarSkyToDocument(denverNoon);
    const rootStyle = document.documentElement.style;
    expect(rootStyle.getPropertyValue('--sky-top')).toBe(denverNoon.skyTop);
    expect(rootStyle.getPropertyValue('--sky-mid')).toBe(denverNoon.skyMid);
    expect(rootStyle.getPropertyValue('--sky-bot')).toBe(denverNoon.skyBot);
    expect(rootStyle.getPropertyValue('--celestial-layers')).toBe(denverNoon.celestialLayers);
  });
});
