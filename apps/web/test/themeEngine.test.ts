// @vitest-environment happy-dom
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { createPinia, setActivePinia } from 'pinia';
import { LIGHT_MUSCLE_PALETTES, MUSCLE_PALETTES } from '@trycycle/shared';
import { TrycycleWebDB } from '@/db/dexie';
import { useSettingsStore } from '@/stores/settings';
import {
  THEME_COLOR_DARK,
  THEME_COLOR_LIGHT,
  THEME_MODE_STORAGE_KEY,
  THEME_RESOLVED_STORAGE_KEY,
} from '@/utils/themeDom';

describe('Velodrome Carbon solar auto-theme & settings store', () => {
  let db: TrycycleWebDB;

  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
    globalThis.IDBKeyRange = IDBKeyRange;
    window.localStorage.clear();
    document.head.textContent = '';
    const csMeta = document.createElement('meta');
    csMeta.name = 'color-scheme';
    csMeta.content = 'light dark';
    document.head.appendChild(csMeta);
    const tcMeta = document.createElement('meta');
    tcMeta.name = 'theme-color';
    tcMeta.content = THEME_COLOR_DARK;
    document.head.appendChild(tcMeta);

    setActivePinia(createPinia());
    db = new TrycycleWebDB(`trycycle-theme-test-${Math.random().toString(36).slice(2)}`);
  });

  afterEach(async () => {
    useSettingsStore().stopThemeSync();
    await db.delete();
  });

  it('defaults to Auto Solar and flips light/dark + CVD palettes automatically across sunrise and sunset', async () => {
    const store = useSettingsStore();
    store.configure(db);
    await store.hydrate();

    expect(store.themeMode).toBe('solar');

    await store.setLocation({
      name: 'Denver',
      country: 'US',
      latitude: 39.74,
      longitude: -104.99,
    });
    store.startThemeSync();

    // Midday in Denver (19:00 UTC = 13:00 MDT) -> Light theme + Light CVD palette + S1 midday sky
    store.setSolarClockForTest(new Date('2026-06-21T19:00:00Z').getTime());
    await Promise.resolve();
    expect(store.resolvedTheme).toBe('light');
    expect(store.activePalette).toEqual(LIGHT_MUSCLE_PALETTES.default);
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(document.documentElement.style.getPropertyValue('--sky-top')).toBe('#F0EAE3');
    expect(document.documentElement.style.getPropertyValue('--celestial-layers')).toContain(
      'radial-gradient(',
    );
    expect(document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.content).toBe(
      THEME_COLOR_LIGHT,
    );
    expect(window.localStorage.getItem(THEME_MODE_STORAGE_KEY)).toBe('solar');
    expect(window.localStorage.getItem(THEME_RESOLVED_STORAGE_KEY)).toBe('light');

    // Late night in Denver (05:00 UTC = 23:00 MDT) -> Dark theme + Dark CVD palette + S1 night sky
    store.setSolarClockForTest(new Date('2026-06-22T05:00:00Z').getTime());
    await Promise.resolve();
    expect(store.resolvedTheme).toBe('dark');
    expect(store.activePalette).toEqual(MUSCLE_PALETTES.default);
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(document.documentElement.style.getPropertyValue('--sky-top')).toBe('#0D0E18');
    expect(document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.content).toBe(
      THEME_COLOR_DARK,
    );
  });

  it('persists explicit dark/light/system modes and cycles solar -> dark -> light -> solar', async () => {
    const store = useSettingsStore();
    store.configure(db);
    await store.hydrate();
    store.startThemeSync();

    await store.setThemeMode('dark');
    expect(store.resolvedTheme).toBe('dark');
    expect(document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]')?.content).toBe(
      'dark',
    );

    await store.setThemeMode('light');
    expect(store.resolvedTheme).toBe('light');
    expect(document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]')?.content).toBe(
      'light',
    );

    await store.setThemeMode('system');
    expect(document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]')?.content).toBe(
      'light dark',
    );

    await store.setThemeMode('solar');
    await store.cycleQuickTheme();
    expect(store.themeMode).toBe('dark');
    await store.cycleQuickTheme();
    expect(store.themeMode).toBe('light');
    await store.cycleQuickTheme();
    expect(store.themeMode).toBe('solar');
  });

  it('includes themeMode in backup preference snapshots and falls back to solar for legacy imports', async () => {
    const store = useSettingsStore();
    store.configure(db);
    await store.hydrate();
    await store.setThemeMode('light');

    expect(store.snapshotPreferences().themeMode).toBe('light');

    await store.applyPreferences({
      paletteId: 'deuteranopia',
      location: null,
      use24HourClock: false,
    });
    expect(store.themeMode).toBe('solar');
    expect(store.paletteId).toBe('deuteranopia');
  });
});
