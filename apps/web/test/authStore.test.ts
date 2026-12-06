import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { createPinia, setActivePinia } from 'pinia';
import type { Project } from '@trycycle/shared';
import {
  TrycycleWebDB,
  clearDomainData,
  getDirtyKeys,
  getLastSyncedAt,
  getLastUserId,
  getMetaValue,
  saveLocalRecord,
  setLastSyncedAt,
  setMetaValue,
} from '@/db/dexie';
import { useAuthStore } from '@/stores/auth';
import { useSyncStore } from '@/stores/sync';
import { createEmptyDeltaPayload, type SyncTransport } from '@/services/syncClient';

function makeProject(id: string, title: string, updatedAt: string): Project {
  return {
    id,
    kind: 'project',
    status: 'active',
    title,
    description: '',
    createdAt: updatedAt,
    updatedAt,
    deletedAt: null,
  };
}

const noopTransport: SyncTransport = {
  async pull() {
    return {
      ...createEmptyDeltaPayload(),
      serverTime: '2026-01-01T00:00:00.000Z',
    };
  },
  async push() {
    return { applied: 0, serverTime: '2026-01-01T00:00:00.000Z' };
  },
};

describe('Multi-account local IndexedDB isolation', () => {
  let database: TrycycleWebDB;

  beforeEach(() => {
    setActivePinia(createPinia());
    const dbName = `trycycle-auth-test-${Math.random().toString(36).slice(2)}`;
    database = new TrycycleWebDB(dbName, {
      indexedDB: new IDBFactory(),
      IDBKeyRange,
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('clearDomainData clears domain tables and sync cursors while preserving userPreferences', async () => {
    await saveLocalRecord(
      'projects',
      makeProject('p1', 'User A Project', '2026-01-01T00:00:00.000Z'),
      database,
    );
    await setLastSyncedAt('2026-01-01T01:00:00.000Z', database);
    await setMetaValue('userPreferences', { paletteId: 'deuteranopia' }, database);

    await clearDomainData(database);

    expect(await database.projects.count()).toBe(0);
    expect(await getLastSyncedAt(database)).toBeNull();
    expect(await getDirtyKeys(database)).toEqual({});
    expect(await getLastUserId(database)).toBeNull();
    expect(await getMetaValue('userPreferences', null, database)).toEqual({
      paletteId: 'deuteranopia',
    });
  });

  it('clears local domain data on signOut in session mode and when switching users in refreshSession', async () => {
    let activeUser = { id: 'user-a', email: 'a@example.com', name: 'User A' };
    let activeMode: 'session' | 'dev-bypass' = 'session';

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string) => {
        if (input === '/api/me') {
          return new Response(JSON.stringify({ user: activeUser, authMode: activeMode }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(JSON.stringify({}), { status: 200 });
      }),
    );

    const authStore = useAuthStore();
    const syncStore = useSyncStore();
    authStore.configure(database);
    syncStore.configure(database, noopTransport);

    // 1. User A signs in and creates local data
    await authStore.refreshSession();
    expect(await getLastUserId(database)).toBe('user-a');

    await saveLocalRecord(
      'projects',
      makeProject('p-user-a', 'Secret Project A', '2026-01-01T10:00:00.000Z'),
      database,
    );
    await setLastSyncedAt('2026-01-01T10:05:00.000Z', database);
    await syncStore.refreshMeta();
    expect(syncStore.pendingCount).toBe(1);

    // 2. User A signs out from 'session' mode -> local Dexie data is cleared
    await authStore.signOut();
    expect(await database.projects.count()).toBe(0);
    expect(await getLastSyncedAt(database)).toBeNull();
    expect(await getDirtyKeys(database)).toEqual({});
    expect(await getLastUserId(database)).toBeNull();
    expect(syncStore.pendingCount).toBe(0);

    // 3. Simulate User A signing back in, leaving data, then session expiring without signOut,
    // and User B authenticating on the same browser profile
    await authStore.refreshSession();
    await saveLocalRecord(
      'projects',
      makeProject('p-user-a-2', 'Stale User A Project', '2026-01-01T11:00:00.000Z'),
      database,
    );
    await setLastSyncedAt('2026-01-01T11:05:00.000Z', database);

    activeUser = { id: 'user-b', email: 'b@example.com', name: 'User B' };
    await authStore.refreshSession();

    expect(await getLastUserId(database)).toBe('user-b');
    expect(await database.projects.count()).toBe(0);
    expect(await getLastSyncedAt(database)).toBeNull();
    expect(await getDirtyKeys(database)).toEqual({});

    // 4. Verify dev-bypass signOut preserves local data
    activeMode = 'dev-bypass';
    await authStore.refreshSession();
    await saveLocalRecord(
      'projects',
      makeProject('p-dev', 'Dev Local Project', '2026-01-01T12:00:00.000Z'),
      database,
    );
    await authStore.signOut();
    expect(await database.projects.count()).toBe(1);
  });
});
