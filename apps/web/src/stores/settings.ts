import { computed, ref, watch } from 'vue';
import { defineStore } from 'pinia';
import {
  MUSCLE_GROUPS,
  isValidHexColor,
  resolvePalette,
  type BackupPreferences,
  type CustomMuscleColors,
  type MuscleGroup,
  type MusclePalette,
  type PaletteId,
  type SavedCustomPalette,
  type ThemeMode,
  type ThemeSurface,
} from '@trycycle/shared';
import { db, getMetaValue, setMetaValue, type TrycycleWebDB } from '@/db/dexie';
import { computeSolarSkyTokens } from '@/utils/solarSky';
import { resolveSolarTheme, type UserLocation } from '@/utils/sunTimes';
import {
  THEME_MODE_STORAGE_KEY,
  applySolarSkyToDocument,
  applyThemeToDocument,
  isThemeMode,
  readSystemPrefersDark,
} from '@/utils/themeDom';

export interface UserPreferences {
  paletteId: PaletteId;
  location: UserLocation | null;
  use24HourClock: boolean;
  themeMode: ThemeMode;
  customPaletteColors?: CustomMuscleColors | null;
  savedCustomPalettes?: SavedCustomPalette[];
  activeCustomPaletteId?: string | null;
}

export const USER_PREFERENCES_KEY = 'userPreferences';

const DEFAULT_PREFERENCES: UserPreferences = {
  paletteId: 'default',
  location: null,
  use24HourClock: true,
  themeMode: 'solar',
  customPaletteColors: null,
  savedCustomPalettes: [],
  activeCustomPaletteId: null,
};

function sanitizeSavedCustomPalettes(raw: unknown): SavedCustomPalette[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const seen = new Set<string>();
  const result: SavedCustomPalette[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === 'string' ? obj.id.trim() : '';
    const name = typeof obj.name === 'string' ? obj.name.trim() : '';
    if (!id || !name || seen.has(id)) continue;
    if (!obj.colors || typeof obj.colors !== 'object' || Array.isArray(obj.colors)) continue;
    const rawColors = obj.colors as Record<string, unknown>;
    const colors = {} as Record<MuscleGroup, string>;
    let allValid = true;
    for (const muscle of MUSCLE_GROUPS) {
      const hex = rawColors[muscle];
      if (!isValidHexColor(hex)) {
        allValid = false;
        break;
      }
      colors[muscle] = hex.toUpperCase();
    }
    if (!allValid) continue;
    seen.add(id);
    result.push({ id, name, colors });
  }
  return result;
}

function sanitizeCustomColors(raw: unknown): CustomMuscleColors | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const source = raw as Record<string, unknown>;
  const cleaned: CustomMuscleColors = {};
  let hasAny = false;
  for (const muscle of MUSCLE_GROUPS) {
    const val = source[muscle];
    if (isValidHexColor(val)) {
      cleaned[muscle] = val.toUpperCase();
      hasAny = true;
    }
  }
  return hasAny ? cleaned : null;
}

const QUICK_THEME_CYCLE: readonly ThemeMode[] = ['solar', 'dark', 'light'];

export const useSettingsStore = defineStore('settings', () => {
  const paletteId = ref<PaletteId>(DEFAULT_PREFERENCES.paletteId);
  const location = ref<UserLocation | null>(DEFAULT_PREFERENCES.location);
  const use24HourClock = ref<boolean>(DEFAULT_PREFERENCES.use24HourClock);
  const themeMode = ref<ThemeMode>(DEFAULT_PREFERENCES.themeMode);
  const customPaletteColors = ref<CustomMuscleColors | null>(null);
  const savedCustomPalettes = ref<SavedCustomPalette[]>([]);
  const activeCustomPaletteId = ref<string | null>(null);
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

  const hasCustomPaletteColors = computed<boolean>(
    () => customPaletteColors.value !== null && Object.keys(customPaletteColors.value).length > 0,
  );

  const isUnsavedCustomPalette = computed<boolean>(
    () => hasCustomPaletteColors.value && activeCustomPaletteId.value === null,
  );

  const activePalette = computed<MusclePalette>(() =>
    resolvePalette(paletteId.value, resolvedTheme.value, customPaletteColors.value),
  );

  function syncThemeDom(persistCache = true): void {
    applyThemeToDocument(themeMode.value, resolvedTheme.value, persistCache);
    applySolarSkyToDocument(
      computeSolarSkyTokens(resolvedTheme.value, new Date(solarClockMs.value), location.value),
    );
  }

  function startThemeSync(): void {
    stopThemeSync();
    solarClockMs.value = Date.now();
    systemPrefersDark.value = readSystemPrefersDark();
    syncThemeDom(true);

    stopWatcher = watch([themeMode, resolvedTheme, location, solarClockMs], () => {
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
    const snapshot: BackupPreferences = {
      paletteId: paletteId.value,
      location: location.value ? { ...location.value } : null,
      use24HourClock: use24HourClock.value,
      themeMode: themeMode.value,
    };
    if (customPaletteColors.value) {
      snapshot.customPaletteColors = { ...customPaletteColors.value };
    }
    if (savedCustomPalettes.value.length > 0) {
      snapshot.savedCustomPalettes = savedCustomPalettes.value.map((p) => ({
        id: p.id,
        name: p.name,
        colors: { ...p.colors },
      }));
    }
    if (activeCustomPaletteId.value) {
      snapshot.activeCustomPaletteId = activeCustomPaletteId.value;
    }
    return snapshot;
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
    customPaletteColors.value = sanitizeCustomColors(saved.customPaletteColors);
    savedCustomPalettes.value = sanitizeSavedCustomPalettes(saved.savedCustomPalettes);
    const savedActiveId =
      typeof saved.activeCustomPaletteId === 'string' &&
      savedCustomPalettes.value.some((p) => p.id === saved.activeCustomPaletteId)
        ? saved.activeCustomPaletteId
        : null;
    activeCustomPaletteId.value = savedActiveId;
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
        customPaletteColors: customPaletteColors.value ? { ...customPaletteColors.value } : null,
        savedCustomPalettes: savedCustomPalettes.value.map((p) => ({
          id: p.id,
          name: p.name,
          colors: { ...p.colors },
        })),
        activeCustomPaletteId: activeCustomPaletteId.value,
      },
      activeDb,
    );
  }

  async function applyPreferences(next: BackupPreferences): Promise<void> {
    paletteId.value = next.paletteId;
    location.value = next.location ? { ...next.location } : null;
    use24HourClock.value = next.use24HourClock;
    themeMode.value = isThemeMode(next.themeMode) ? next.themeMode : DEFAULT_PREFERENCES.themeMode;
    customPaletteColors.value = sanitizeCustomColors(next.customPaletteColors);
    savedCustomPalettes.value = sanitizeSavedCustomPalettes(next.savedCustomPalettes);
    activeCustomPaletteId.value =
      typeof next.activeCustomPaletteId === 'string' &&
      savedCustomPalettes.value.some((p) => p.id === next.activeCustomPaletteId)
        ? next.activeCustomPaletteId
        : null;
    hydrated.value = true;
    syncThemeDom(true);
    await persist();
  }

  async function setPalette(id: PaletteId): Promise<void> {
    paletteId.value = id;
    customPaletteColors.value = null;
    activeCustomPaletteId.value = null;
    await persist();
  }

  async function setCustomMuscleColor(muscle: MuscleGroup, hex: string): Promise<void> {
    if (!isValidHexColor(hex)) {
      return;
    }
    customPaletteColors.value = {
      ...(customPaletteColors.value ?? {}),
      [muscle]: hex.toUpperCase(),
    };
    activeCustomPaletteId.value = null;
    await persist();
  }

  async function selectSavedCustomPalette(id: string): Promise<void> {
    const target = savedCustomPalettes.value.find((p) => p.id === id);
    if (!target) {
      return;
    }
    customPaletteColors.value = { ...target.colors };
    activeCustomPaletteId.value = target.id;
    await persist();
  }

  async function saveCurrentAsCustomPalette(name: string): Promise<SavedCustomPalette | null> {
    const trimmed = name.trim();
    if (!trimmed) {
      return null;
    }
    const colors = {} as Record<MuscleGroup, string>;
    for (const muscle of MUSCLE_GROUPS) {
      colors[muscle] = activePalette.value.muscles[muscle].fill.toUpperCase();
    }
    const created: SavedCustomPalette = {
      id: `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      name: trimmed,
      colors,
    };
    savedCustomPalettes.value = [...savedCustomPalettes.value, created];
    customPaletteColors.value = { ...colors };
    activeCustomPaletteId.value = created.id;
    await persist();
    return created;
  }

  async function deleteSavedCustomPalette(id: string): Promise<void> {
    savedCustomPalettes.value = savedCustomPalettes.value.filter((p) => p.id !== id);
    if (activeCustomPaletteId.value === id) {
      activeCustomPaletteId.value = null;
      customPaletteColors.value = null;
    }
    await persist();
  }

  async function clearCustomPaletteColors(): Promise<void> {
    customPaletteColors.value = null;
    activeCustomPaletteId.value = null;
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
    customPaletteColors,
    savedCustomPalettes,
    activeCustomPaletteId,
    hasCustomPaletteColors,
    isUnsavedCustomPalette,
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
    setCustomMuscleColor,
    selectSavedCustomPalette,
    saveCurrentAsCustomPalette,
    deleteSavedCustomPalette,
    clearCustomPaletteColors,
    setLocation,
    setUse24HourClock,
    setThemeMode,
    cycleQuickTheme,
    setSolarClockForTest,
  };
});
