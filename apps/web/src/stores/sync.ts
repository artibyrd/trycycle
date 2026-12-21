import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import type { TrycycleBackupV1 } from '@trycycle/shared';
import { db, getDirtyKeys, getLastSyncedAt, type TrycycleWebDB } from '@/db/dexie';
import { getActiveEdition } from '@/edition';
import {
  exportLocalBackup,
  restoreLocalBackup,
  type RestoreBackupOptions,
  type RestoreBackupResult,
} from '@/services/backupService';
import {
  HttpSyncTransport,
  SyncClient,
  SyncHttpError,
  type SyncResult,
  type SyncTransport,
} from '@/services/syncClient';
import { useSettingsStore } from '@/stores/settings';

export type SyncStateStatus = 'idle' | 'syncing' | 'offline' | 'unauthorized' | 'error';

export const useSyncStore = defineStore('sync', () => {
  const status = ref<SyncStateStatus>(
    typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'idle',
  );
  const isOnline = ref(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const lastSyncedAt = ref<string | null>(null);
  const pendingCount = ref(0);
  const lastError = ref<string | null>(null);
  const initialized = ref(false);

  let activeDb: TrycycleWebDB = db;
  let client = new SyncClient(
    activeDb,
    getActiveEdition().createSyncTransport?.(activeDb) ?? new HttpSyncTransport('/api/sync'),
  );
  let backgroundTimer: ReturnType<typeof setTimeout> | null = null;
  let listenersAttached = false;
  const dataChangedListeners = new Set<() => Promise<void> | void>();

  const hasPendingChanges = computed(() => pendingCount.value > 0);

  function onDataChanged(listener: () => Promise<void> | void): () => void {
    dataChangedListeners.add(listener);
    return () => {
      dataChangedListeners.delete(listener);
    };
  }

  async function notifyDataChanged(): Promise<void> {
    const listeners = Array.from(dataChangedListeners);
    await Promise.all(listeners.map((listener) => listener()));
  }

  function cancelBackgroundSync(): void {
    if (backgroundTimer !== null) {
      clearTimeout(backgroundTimer);
      backgroundTimer = null;
    }
  }

  function configure(database: TrycycleWebDB, transport: SyncTransport): void {
    cancelBackgroundSync();
    activeDb = database;
    client = new SyncClient(database, transport);
  }

  async function refreshMeta(): Promise<void> {
    const [syncedAt, dirtyMap] = await Promise.all([
      getLastSyncedAt(activeDb),
      getDirtyKeys(activeDb),
    ]);
    lastSyncedAt.value = syncedAt;
    pendingCount.value = Object.keys(dirtyMap).length;
  }

  function handleOnline(): void {
    isOnline.value = true;
    if (status.value === 'offline') {
      status.value = 'idle';
    }
    void syncNow();
  }

  function handleOffline(): void {
    isOnline.value = false;
    status.value = 'offline';
  }

  async function init(): Promise<void> {
    if (!initialized.value) {
      initialized.value = true;
      if (typeof window !== 'undefined' && !listenersAttached) {
        window.addEventListener('online', handleOnline);
        window.addEventListener('offline', handleOffline);
        listenersAttached = true;
      }
    }
    await refreshMeta();
  }

  async function syncNow(): Promise<SyncResult | null> {
    if (!isOnline.value) {
      status.value = 'offline';
      await refreshMeta();
      return null;
    }

    status.value = 'syncing';
    lastError.value = null;

    try {
      const result = await client.syncNow();
      await refreshMeta();
      await notifyDataChanged();
      status.value = 'idle';
      return result;
    } catch (err) {
      await refreshMeta();
      if (err instanceof SyncHttpError && err.status === 401) {
        status.value = 'unauthorized';
        lastError.value = 'Sign in required to sync';
        return null;
      }
      if (!isOnline.value || (err instanceof TypeError && err.message.includes('fetch'))) {
        status.value = 'offline';
        lastError.value = 'Offline — changes queued locally';
        return null;
      }
      status.value = 'error';
      lastError.value = err instanceof Error ? err.message : 'Sync error';
      return null;
    }
  }

  function scheduleBackgroundSync(delayMs = 300): void {
    if (backgroundTimer !== null) {
      clearTimeout(backgroundTimer);
    }
    backgroundTimer = setTimeout(() => {
      backgroundTimer = null;
      if (isOnline.value) {
        void syncNow();
      }
    }, delayMs);
  }

  async function exportBackup(
    nowIso: string = new Date().toISOString(),
  ): Promise<TrycycleBackupV1> {
    const settingsStore = useSettingsStore();
    return exportLocalBackup(activeDb, settingsStore.snapshotPreferences(), nowIso);
  }

  async function restoreBackup(
    backup: TrycycleBackupV1,
    options: RestoreBackupOptions,
  ): Promise<RestoreBackupResult> {
    const result = await restoreLocalBackup(activeDb, backup, options);
    if (result.restoredPreferences) {
      const settingsStore = useSettingsStore();
      await settingsStore.hydrate();
    }
    await refreshMeta();
    await notifyDataChanged();
    scheduleBackgroundSync();
    return result;
  }

  return {
    status,
    isOnline,
    lastSyncedAt,
    pendingCount,
    lastError,
    hasPendingChanges,
    configure,
    init,
    refreshMeta,
    syncNow,
    scheduleBackgroundSync,
    cancelBackgroundSync,
    onDataChanged,
    notifyDataChanged,
    exportBackup,
    restoreBackup,
  };
});
