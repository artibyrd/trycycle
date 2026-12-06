import { describe, expect, it } from 'vitest';
import { getSunTimes } from '@/utils/sunTimes';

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
