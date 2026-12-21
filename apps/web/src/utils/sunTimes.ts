import { computed, type Ref } from 'vue';
import SunCalc from 'suncalc';
import type { ThemeSurface } from '@trycycle/shared';

export interface UserLocation {
  name: string;
  country?: string;
  latitude: number;
  longitude: number;
}

/** Default sunrise hour when no location is set (6:00 AM). */
const DEFAULT_SUNRISE = 6;

/** Default sunset hour when no location is set (6:00 PM). */
const DEFAULT_SUNSET = 18;

/** Standard SunCalc sunrise/sunset horizon angle (-0.833° in radians). */
const HORIZON_ALTITUDE_RAD = (-0.833 * Math.PI) / 180;

/**
 * Converts a Date to a fractional hour (0–24) in solar local time
 * at the given longitude. Uses UTC hours shifted by the longitude-based
 * offset (each 15° = 1 hour) to avoid browser-timezone distortion
 * for distant locations.
 */
export function dateToSolarHour(date: Date, longitude: number): number {
  const utcHour = date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600;
  const lngOffset = longitude / 15;
  return (((utcHour + lngOffset) % 24) + 24) % 24;
}

/**
 * Returns the minute of day (0–1439.999) aligned with getSunTimes():
 * solar local time when a location is set, or wall-clock local time otherwise.
 */
export function getSolarMinuteOfDay(
  location: Pick<UserLocation, 'latitude' | 'longitude'> | null,
  date: Date,
): number {
  if (!location) {
    return date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60;
  }
  return dateToSolarHour(date, location.longitude) * 60;
}

/**
 * Calculates sunrise and sunset hours for a given date and location.
 * Returns fractional hours in the location's solar local time.
 */
export function getSunTimes(
  location: Pick<UserLocation, 'latitude' | 'longitude'> | null,
  date: Date,
): { sunriseHour: number; sunsetHour: number } {
  if (!location) {
    return { sunriseHour: DEFAULT_SUNRISE, sunsetHour: DEFAULT_SUNSET };
  }

  const times = SunCalc.getTimes(date, location.latitude, location.longitude);

  const sunriseHour = Number.isNaN(times.sunrise.getTime())
    ? DEFAULT_SUNRISE
    : dateToSolarHour(times.sunrise, location.longitude);

  const sunsetHour = Number.isNaN(times.sunset.getTime())
    ? DEFAULT_SUNSET
    : dateToSolarHour(times.sunset, location.longitude);

  return { sunriseHour, sunsetHour };
}

/**
 * Resolves the active Auto Solar theme ('light' during daylight, 'dark' at night).
 * When a location is configured, computes the instantaneous solar altitude via SunCalc
 * so timezone/DST offsets and UTC day rollovers cannot skew transitions.
 * Falls back to local wall-clock 06:00–18:00 when no location is set.
 */
export function resolveSolarTheme(
  location: Pick<UserLocation, 'latitude' | 'longitude'> | null,
  now: Date,
): ThemeSurface {
  if (!location) {
    const localHour = now.getHours() + now.getMinutes() / 60;
    return localHour >= DEFAULT_SUNRISE && localHour < DEFAULT_SUNSET ? 'light' : 'dark';
  }

  const pos = SunCalc.getPosition(now, location.latitude, location.longitude);
  if (!Number.isFinite(pos.altitude)) {
    const localHour = now.getHours() + now.getMinutes() / 60;
    return localHour >= DEFAULT_SUNRISE && localHour < DEFAULT_SUNSET ? 'light' : 'dark';
  }

  return pos.altitude >= HORIZON_ALTITUDE_RAD ? 'light' : 'dark';
}

/**
 * Vue composable providing reactive sunrise/sunset fractional solar hours.
 */
export function useSunTimes(location: Ref<UserLocation | null>, date: Ref<Date>) {
  const sunriseHour = computed(() => getSunTimes(location.value, date.value).sunriseHour);
  const sunsetHour = computed(() => getSunTimes(location.value, date.value).sunsetHour);

  return { sunriseHour, sunsetHour };
}
