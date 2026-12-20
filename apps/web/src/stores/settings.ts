import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import {
  getPalette,
  type BackupPreferences,
  type MusclePalette,
  type PaletteId,
} from '@trycycle/shared';
import { db, getMetaValue, setMetaValue, type TrycycleWebDB } from '@/db/dexie';
import type { UserLocation } from '@/utils/sunTimes';

export interface UserPreferences {
  paletteId: PaletteId;
  location: UserLocation | null;
  use24HourClock: boolean;
}

export const USER_PREFERENCES_KEY = 'userPreferences';

const DEFAULT_PREFERENCES: UserPreferences = {
  paletteId: 'default',
  location: null,
  use24HourClock: true,
};

export const useSettingsStore = defineStore('settings', () => {
  const paletteId = ref<PaletteId>(DEFAULT_PREFERENCES.paletteId);
  const location = ref<UserLocation | null>(DEFAULT_PREFERENCES.location);
  const use24HourClock = ref<boolean>(DEFAULT_PREFERENCES.use24HourClock);
  const hydrated = ref(false);

  let activeDb: TrycycleWebDB = db;

  const activePalette = computed<MusclePalette>(() => getPalette(paletteId.value));

  function configure(database: TrycycleWebDB): void {
    activeDb = database;
  }

  function snapshotPreferences(): BackupPreferences {
    return {
      paletteId: paletteId.value,
      location: location.value ? { ...location.value } : null,
      use24HourClock: use24HourClock.value,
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
    hydrated.value = true;
  }

  async function persist(): Promise<void> {
    await setMetaValue<UserPreferences>(USER_PREFERENCES_KEY, snapshotPreferences(), activeDb);
  }

  async function applyPreferences(next: BackupPreferences): Promise<void> {
    paletteId.value = next.paletteId;
    location.value = next.location ? { ...next.location } : null;
    use24HourClock.value = next.use24HourClock;
    hydrated.value = true;
    await persist();
  }

  async function setPalette(id: PaletteId): Promise<void> {
    paletteId.value = id;
    await persist();
  }

  async function setLocation(nextLocation: UserLocation | null): Promise<void> {
    location.value = nextLocation;
    await persist();
  }

  async function setUse24HourClock(enabled: boolean): Promise<void> {
    use24HourClock.value = enabled;
    await persist();
  }

  return {
    paletteId,
    location,
    use24HourClock,
    hydrated,
    activePalette,
    configure,
    snapshotPreferences,
    hydrate,
    applyPreferences,
    setPalette,
    setLocation,
    setUse24HourClock,
  };
});
