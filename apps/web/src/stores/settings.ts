import { computed, ref, watch } from 'vue';
import { defineStore } from 'pinia';
import {
  getPalette,
  type BackupPreferences,
  type MusclePalette,
  type PaletteId,
  type ThemeMode,
  type ThemeSurface,
} from '@trycycle/shared';
import { db, getMetaValue, setMetaValue, type TrycycleWebDB } from '@/db/dexie';
import { resolveSolarTheme, type UserLocation } from '@/utils/sunTimes';
import {
  THEME_MODE_STORAGE_KEY,
  applyThemeToDocument,
  isThemeMode,
  readSystemPrefersDark,
} from '@/utils/themeDom';

export interface UserPreferences {
  paletteId: PaletteId;
  location: UserLocation | null;
  use24HourClock: boolean;
  themeMode: ThemeMode;
}

export const USER_PREFERENCES_KEY = 'userPreferences';

const DEFAULT_PREFERENCES: UserPreferences = {
  paletteId: 'default',
  location: null,
  use24HourClock: true,
  themeMode: 'solar',
};

const QUICK_THEME_CYCLE: readonly ThemeMode[] = ['solar', 'dark', 'light'];

export const useSettingsStore = defineStore('settings', () => {
  const paletteId = ref<PaletteId>(DEFAULT_PREFERENCES.paletteId);
  const location = ref<UserLocation | null>(DEFAULT_PREFERENCES.location);
  const use24HourClock = ref<boolean>(DEFAULT_PREFERENCES.use24HourClock);
  const themeMode = ref<ThemeMode>(DEFAULT_PREFERENCES.themeMode);
  const hydrated = ref(false);

  const systemPrefersDark = ref<boolean>(readSystemPrefersDark());
  const solarClockMs = ref<number>(Date.now());

  let activeDb: TrycycleWebDB = db;
  let stopWatcher: (() => void) | null = null;
  let solarTimer: ReturnType<typeof setInterval> | null = null;
  let mediaQueryList: MediaQueryList | null = null;
  let mediaListener: ((event: MediaQueryListEvent) => void) | null = null;
  let storageListener: ((event: StorageEvent) => void) | null = null;

  const resolvedTheme = computed<ThemeSurface>(() => {
    switch (themeMode.value) {
      case 'dark':
        return 'dark';
      case 'light':
        return 'light';
      case 'system':
        return systemPrefersDark.value ? 'dark' : 'light';
      case 'solar':
      default:
        return resolveSolarTheme(location.value, new Date(solarClockMs.value));
    }
  });

  const activePalette = computed<MusclePalette>(() =>
    getPalette(paletteId.value, resolvedTheme.value),
  );

  function syncThemeDom(persistCache = true): void {
    applyThemeToDocument(themeMode.value, resolvedTheme.value, persistCache);
  }

  function startThemeSync(): void {
    stopThemeSync();
    solarClockMs.value = Date.now();
    systemPrefersDark.value = readSystemPrefersDark();
    syncThemeDom(true);

    stopWatcher = watch([themeMode, resolvedTheme], () => {
      syncThemeDom(true);
    });

    if (typeof window !== 'undefined') {
      solarTimer = setInterval(() => {
        solarClockMs.value = Date.now();
      }, 60_000);

      if (typeof window.matchMedia === 'function') {
        mediaQueryList = window.matchMedia('(prefers-color-scheme: dark)');
        mediaListener = (event: MediaQueryListEvent) => {
          systemPrefersDark.value = event.matches;
        };
        mediaQueryList.addEventListener?.('change', mediaListener);
      }

      storageListener = (event: StorageEvent) => {
        if (event.key === THEME_MODE_STORAGE_KEY && isThemeMode(event.newValue)) {
          themeMode.value = event.newValue;
        }
      };
      window.addEventListener('storage', storageListener);
    }
  }

  function stopThemeSync(): void {
    if (stopWatcher) {
      stopWatcher();
      stopWatcher = null;
    }
    if (solarTimer !== null) {
      clearInterval(solarTimer);
      solarTimer = null;
    }
    if (mediaQueryList && mediaListener) {
      mediaQueryList.removeEventListener?.('change', mediaListener);
    }
    mediaQueryList = null;
    mediaListener = null;
    if (storageListener && typeof window !== 'undefined') {
      window.removeEventListener('storage', storageListener);
    }
    storageListener = null;
  }

  function configure(database: TrycycleWebDB): void {
    activeDb = database;
  }

  function snapshotPreferences(): BackupPreferences {
    return {
      paletteId: paletteId.value,
      location: location.value ? { ...location.value } : null,
      use24HourClock: use24HourClock.value,
      themeMode: themeMode.value,
    };
  }

  async function hydrate(): Promise<void> {
    const saved = await getMetaValue<Partial<UserPreferences>>(
      USER_PREFERENCES_KEY,
      DEFAULT_PREFERENCES,
      activeDb,
    );
    paletteId.value = saved.paletteId ?? DEFAULT_PREFERENCES.paletteId;
    location.value = saved.location ?? DEFAULT_PREFERENCES.location;
    use24HourClock.value = saved.use24HourClock ?? DEFAULT_PREFERENCES.use24HourClock;
    themeMode.value = isThemeMode(saved.themeMode)
      ? saved.themeMode
      : DEFAULT_PREFERENCES.themeMode;
    hydrated.value = true;
    syncThemeDom(true);
  }

  async function persist(): Promise<void> {
    await setMetaValue<UserPreferences>(
      USER_PREFERENCES_KEY,
      {
        paletteId: paletteId.value,
        location: location.value ? { ...location.value } : null,
        use24HourClock: use24HourClock.value,
        themeMode: themeMode.value,
      },
      activeDb,
    );
  }

  async function applyPreferences(next: BackupPreferences): Promise<void> {
    paletteId.value = next.paletteId;
    location.value = next.location ? { ...next.location } : null;
    use24HourClock.value = next.use24HourClock;
    themeMode.value = isThemeMode(next.themeMode) ? next.themeMode : DEFAULT_PREFERENCES.themeMode;
    hydrated.value = true;
    syncThemeDom(true);
    await persist();
  }

  async function setPalette(id: PaletteId): Promise<void> {
    paletteId.value = id;
    await persist();
  }

  async function setLocation(nextLocation: UserLocation | null): Promise<void> {
    location.value = nextLocation;
    syncThemeDom(true);
    await persist();
  }

  async function setUse24HourClock(enabled: boolean): Promise<void> {
    use24HourClock.value = enabled;
    await persist();
  }

  async function setThemeMode(mode: ThemeMode): Promise<void> {
    themeMode.value = mode;
    syncThemeDom(true);
    await persist();
  }

  async function cycleQuickTheme(): Promise<void> {
    const idx = QUICK_THEME_CYCLE.indexOf(themeMode.value);
    const next = QUICK_THEME_CYCLE[(idx + 1) % QUICK_THEME_CYCLE.length] ?? 'solar';
    await setThemeMode(next);
  }

  function setSolarClockForTest(ms: number): void {
    solarClockMs.value = ms;
  }

  return {
    paletteId,
    location,
    use24HourClock,
    themeMode,
    resolvedTheme,
    hydrated,
    activePalette,
    configure,
    startThemeSync,
    stopThemeSync,
    snapshotPreferences,
    hydrate,
    applyPreferences,
    setPalette,
    setLocation,
    setUse24HourClock,
    setThemeMode,
    cycleQuickTheme,
    setSolarClockForTest,
  };
});
