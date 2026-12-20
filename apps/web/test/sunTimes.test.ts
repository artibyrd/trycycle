import { describe, expect, it } from 'vitest';
import { getSunTimes, resolveSolarTheme } from '@/utils/sunTimes';

describe('getSunTimes solar accuracy', () => {
  it('falls back to 6:00 / 18:00 when no location is configured', () => {
    const result = getSunTimes(null, new Date('2026-06-21T12:00:00Z'));
    expect(result).toEqual({ sunriseHour: 6, sunsetHour: 18 });
  });

  it('computes seasonal daylight shifts accurately for Northern Hemisphere (Denver)', () => {
    const denver = { latitude: 39.74, longitude: -104.99 };

    const summer = getSunTimes(denver, new Date('2026-06-21T12:00:00Z'));
    expect(summer.sunriseHour).toBeGreaterThan(4);
    expect(summer.sunriseHour).toBeLessThan(5.5);
    expect(summer.sunsetHour).toBeGreaterThan(18.5);
    expect(summer.sunsetHour).toBeLessThan(20.5);
    expect(summer.sunsetHour - summer.sunriseHour).toBeGreaterThan(14);

    const winter = getSunTimes(denver, new Date('2026-12-21T12:00:00Z'));
    expect(winter.sunriseHour).toBeGreaterThan(6.5);
    expect(winter.sunriseHour).toBeLessThan(8);
    expect(winter.sunsetHour).toBeGreaterThan(16);
    expect(winter.sunsetHour).toBeLessThan(17.5);
    expect(winter.sunsetHour - winter.sunriseHour).toBeLessThan(10);
  });

  it('reverses seasonal daylight duration in the Southern Hemisphere (Sydney)', () => {
    const sydney = { latitude: -33.87, longitude: 151.21 };

    const june = getSunTimes(sydney, new Date('2026-06-21T12:00:00Z'));
    const december = getSunTimes(sydney, new Date('2026-12-21T12:00:00Z'));

    const juneDaylight = june.sunsetHour - june.sunriseHour;
    const decDaylight = december.sunsetHour - december.sunriseHour;

    expect(decDaylight).toBeGreaterThan(13.5);
    expect(juneDaylight).toBeLessThan(10.5);
  });

  it('handles polar night/midnight sun cleanly without NaN', () => {
    const tromso = { latitude: 69.65, longitude: 18.96 };

    const polarWinter = getSunTimes(tromso, new Date('2026-12-21T12:00:00Z'));
    expect(Number.isNaN(polarWinter.sunriseHour)).toBe(false);
    expect(Number.isNaN(polarWinter.sunsetHour)).toBe(false);
    expect(polarWinter.sunriseHour).toBeGreaterThanOrEqual(0);
    expect(polarWinter.sunriseHour).toBeLessThan(24);
    expect(polarWinter.sunsetHour).toBeGreaterThanOrEqual(0);
    expect(polarWinter.sunsetHour).toBeLessThan(24);
  });
});

describe('resolveSolarTheme Auto Solar daylight detection', () => {
  it('uses 06:00–18:00 local wall-clock fallback when location is null', () => {
    expect(resolveSolarTheme(null, new Date(2026, 5, 21, 5, 59))).toBe('dark');
    expect(resolveSolarTheme(null, new Date(2026, 5, 21, 6, 0))).toBe('light');
    expect(resolveSolarTheme(null, new Date(2026, 5, 21, 12, 30))).toBe('light');
    expect(resolveSolarTheme(null, new Date(2026, 5, 21, 17, 59))).toBe('light');
    expect(resolveSolarTheme(null, new Date(2026, 5, 21, 18, 0))).toBe('dark');
  });

  it('resolves daylight vs night accurately across UTC day rollovers using instantaneous solar altitude', () => {
    const denver = { latitude: 39.74, longitude: -104.99 };
    // 2026-06-21 19:00 UTC = 13:00 MDT (bright midday in Denver)
    expect(resolveSolarTheme(denver, new Date('2026-06-21T19:00:00Z'))).toBe('light');
    // 2026-06-22 05:00 UTC = 23:00 MDT previous evening (deep night in Denver)
    expect(resolveSolarTheme(denver, new Date('2026-06-22T05:00:00Z'))).toBe('dark');
    // 2026-12-21 23:55 UTC = 16:55 MST (after winter sunset ~16:39 MST in Denver)
    expect(resolveSolarTheme(denver, new Date('2026-12-21T23:55:00Z'))).toBe('dark');
    // 2026-12-21 22:00 UTC = 15:00 MST (afternoon daylight in Denver winter)
    expect(resolveSolarTheme(denver, new Date('2026-12-21T22:00:00Z'))).toBe('light');
  });

  it('stays dark during Arctic polar night and light during midnight sun', () => {
    const tromso = { latitude: 69.65, longitude: 18.96 };
    expect(resolveSolarTheme(tromso, new Date('2026-12-21T11:00:00Z'))).toBe('dark');
    expect(resolveSolarTheme(tromso, new Date('2026-06-21T23:00:00Z'))).toBe('light');
  });
});
