import { THEME_MODES, type ThemeMode, type ThemeSurface } from '@trycycle/shared';
import type { SolarSkyTokens } from './solarSky';

export const THEME_MODE_STORAGE_KEY = 'trycycle:theme-mode';
export const THEME_RESOLVED_STORAGE_KEY = 'trycycle:theme-resolved';

export const THEME_COLOR_DARK = '#0b0c0f';
export const THEME_COLOR_LIGHT = '#efeae4';

const VALID_THEME_MODES = new Set<string>(THEME_MODES);

export function isThemeMode(value: unknown): value is ThemeMode {
  return typeof value === 'string' && VALID_THEME_MODES.has(value);
}

export function readSystemPrefersDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return true;
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function readCachedThemeMode(): ThemeMode | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(THEME_MODE_STORAGE_KEY);
    return isThemeMode(raw) ? raw : null;
  } catch {
    return null;
  }
}

export function applyThemeToDocument(
  mode: ThemeMode,
  resolved: ThemeSurface,
  persistCache = true,
): void {
  if (typeof document === 'undefined') return;

  const root = document.documentElement;
  root.dataset.theme = resolved;
  root.dataset.themeMode = mode;
  root.classList.toggle('dark', resolved === 'dark');

  const colorSchemeMeta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (colorSchemeMeta) {
    colorSchemeMeta.content = mode === 'system' ? 'light dark' : resolved;
  }

  const themeColorMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (themeColorMeta) {
    themeColorMeta.content = resolved === 'dark' ? THEME_COLOR_DARK : THEME_COLOR_LIGHT;
  }

  if (persistCache && typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(THEME_MODE_STORAGE_KEY, mode);
      window.localStorage.setItem(THEME_RESOLVED_STORAGE_KEY, resolved);
    } catch {
      // Ignore storage quota or blocked site-data errors
    }
  }
}

export function applySolarSkyToDocument(tokens: SolarSkyTokens): void {
  if (typeof document === 'undefined') return;

  const rootStyle = document.documentElement.style;
  rootStyle.setProperty('--sky-top', tokens.skyTop);
  rootStyle.setProperty('--sky-mid', tokens.skyMid);
  rootStyle.setProperty('--sky-bot', tokens.skyBot);
  rootStyle.setProperty('--celestial-layers', tokens.celestialLayers);
}
