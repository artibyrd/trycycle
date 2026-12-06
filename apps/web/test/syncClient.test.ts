import { beforeEach, describe, expect, it } from 'vitest';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import type { Project, SyncableRecord, Task } from '@trycycle/shared';
import {
  TrycycleWebDB,
  getDirtyKeys,
  getLastSyncedAt,
  saveLocalRecord,
  tombstoneLocalRecord,
} from '@/db/dexie';
import {
  SyncClient,
  type SyncDeltaPayload,
  type SyncPullResponse,
  type SyncPushResponse,
  type SyncTransport,
} from '@/services/syncClient';

class InMemorySyncTransport implements SyncTransport {
  readonly projects = new Map<string, Project>();
  readonly tasks = new Map<string, Task>();
  clock = 1000;
  pushCalls: SyncDeltaPayload[] = [];
  pullCalls: Array<string | null> = [];
  onBeforePull?: () => void;

  nextIso(): string {
    this.clock += 1000;
    return new Date(Date.UTC(2026, 0, 1, 0, 0, 0) + this.clock).toISOString();
  }

  private upsertLww<T extends SyncableRecord>(store: Map<string, T>, records: T[]): number {
    let applied = 0;
    for (const record of records) {
      const existing = store.get(record.id);
      if (!existing || record.updatedAt >= existing.updatedAt) {
        store.set(record.id, structuredClone(record));
        applied += 1;
      }
    }
    return applied;
  }

  async push(deltas: SyncDeltaPayload): Promise<SyncPushResponse> {
    this.pushCalls.push(structuredClone(deltas));
    let applied = 0;
    applied += this.upsertLww(this.projects, deltas.projects);
    applied += this.upsertLww(this.tasks, deltas.tasks);
    return {
      applied,
      serverTime: this.nextIso(),
    };
  }

  async pull(since: string | null): Promise<SyncPullResponse> {
    this.pullCalls.push(since);
    this.onBeforePull?.();

    const filterSince = <T extends SyncableRecord>(records: Iterable<T>): T[] => {
      const out: T[] = [];
      for (const rec of records) {
        if (!since || rec.updatedAt > since) {
          out.push(structuredClone(rec));
        }
      }
      return out;
    };

    return {
      projects: filterSince(this.projects.values()),
      tasks: filterSince(this.tasks.values()),
      dayTemplates: [],
      dailyLogs: [],
      timeBlocks: [],
      serverTime: this.nextIso(),
    };
  }
}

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

function makeTask(id: string, projectId: string, title: string, updatedAt: string): Task {
  return {
    id,
    projectId,
    title,
    notes: '',
    leftOffNote: '',
    size: 'M',
    statProfile: { analytical: -2, creative: 0, executive: -1, physical: 0, social: 0 },
    prerequisites: [],
    done: false,
    recurrenceCadence: null,
    customCadenceDays: null,
    createdAt: updatedAt,
    updatedAt,
    deletedAt: null,
  };
}

describe('SyncClient with Dexie + fake-indexeddb', () => {
  let database: TrycycleWebDB;
  let transport: InMemorySyncTransport;
  let syncClient: SyncClient;

  beforeEach(() => {
    const dbName = `trycycle-test-${Math.random().toString(36).slice(2)}`;
    database = new TrycycleWebDB(dbName, {
      indexedDB: new IDBFactory(),
      IDBKeyRange,
    });
    transport = new InMemorySyncTransport();
    syncClient = new SyncClient(database, transport);
  });

  it('pushes offline creates and tombstone deletes and clears dirty keys', async () => {
    const t1 = '2026-01-01T10:00:00.000Z';
    const t2 = '2026-01-01T10:05:00.000Z';

    const proj = makeProject('proj-1', 'Trycycle v2', t1);
    const task = makeTask('task-1', 'proj-1', 'Wire Dexie', t1);

    await saveLocalRecord('projects', proj, database);
    await saveLocalRecord('tasks', task, database);
    await tombstoneLocalRecord('tasks', 'task-1', t2, database);

    const dirtyBefore = await getDirtyKeys(database);
    expect(Object.keys(dirtyBefore).sort()).toEqual(['projects:proj-1', 'tasks:task-1']);

    const result = await syncClient.syncNow();
    expect(result.pushedCount).toBe(2);
    expect(transport.pushCalls).toHaveLength(1);
    expect(transport.projects.get('proj-1')?.title).toBe('Trycycle v2');
    expect(transport.tasks.get('task-1')?.deletedAt).toBe(t2);

    const dirtyAfter = await getDirtyKeys(database);
    expect(dirtyAfter).toEqual({});
    expect(await getLastSyncedAt(database)).toBe(result.serverTime);
  });

  it('merges remote tombstones into local Dexie during pull', async () => {
    const t1 = '2026-01-01T10:00:00.000Z';
    const t2 = '2026-01-01T11:00:00.000Z';

    // Seed an existing synced project locally and on server
    const initial = makeProject('proj-remote', 'Remote Project', t1);
    transport.projects.set(initial.id, initial);
    await syncClient.syncNow();

    expect((await database.projects.get('proj-remote'))?.deletedAt).toBeNull();

    // Another device tombstones the project on the server
    transport.projects.set('proj-remote', {
      ...initial,
      updatedAt: t2,
      deletedAt: t2,
    });

    await syncClient.syncNow();

    const localAfter = await database.projects.get('proj-remote');
    expect(localAfter?.deletedAt).toBe(t2);
    const active = await database.projects.filter((p) => p.deletedAt === null).toArray();
    expect(active).toHaveLength(0);
  });

  it('preserves dirty local edits against older remote records and accepts strictly newer remote wins', async () => {
    const t1 = '2026-01-01T09:00:00.000Z';
    const t2 = '2026-01-01T10:00:00.000Z';
    const t3 = '2026-01-01T11:00:00.000Z';
    const t3Midflight = '2026-01-01T11:30:00.000Z';
    const t4 = '2026-01-01T12:00:00.000Z';

    // Initial sync with two projects
    transport.projects.set('proj-local-wins', makeProject('proj-local-wins', 'Initial A', t1));
    transport.projects.set('proj-remote-wins', makeProject('proj-remote-wins', 'Initial B', t1));
    await syncClient.syncNow();

    // Edit both locally offline (dirty)
    await saveLocalRecord(
      'projects',
      makeProject('proj-local-wins', 'Local Newer A', t3),
      database,
    );
    await saveLocalRecord(
      'projects',
      makeProject('proj-remote-wins', 'Local Older B', t2),
      database,
    );

    // Simulate a transport where pull delivers an older A (t1) and a strictly newer B (t4),
    // while local A is edited again mid-flight during push (t3Midflight > t3).
    const racingTransport: SyncTransport = {
      async push() {
        await saveLocalRecord(
          'projects',
          makeProject('proj-local-wins', 'Local Midflight A', t3Midflight),
          database,
        );
        return { applied: 2, serverTime: t3 };
      },
      async pull() {
        return {
          projects: [
            makeProject('proj-local-wins', 'Stale Remote A', t1),
            makeProject('proj-remote-wins', 'Remote Newer B', t4),
          ],
          tasks: [],
          dayTemplates: [],
          dailyLogs: [],
          timeBlocks: [],
          serverTime: t4,
        };
      },
    };

    const racingClient = new SyncClient(database, racingTransport);
    await racingClient.syncNow();

    // Local dirty A (t3Midflight > t1) must NOT be clobbered by stale remote A (t1)
    const localA = await database.projects.get('proj-local-wins');
    expect(localA?.title).toBe('Local Midflight A');
    const remainingDirty = await getDirtyKeys(database);
    expect(remainingDirty['projects:proj-local-wins']).toBe(t3Midflight);

    // Strictly newer remote B (t4 > t2) wins and clears B's dirty key
    const localB = await database.projects.get('proj-remote-wins');
    expect(localB?.title).toBe('Remote Newer B');
    expect(remainingDirty['projects:proj-remote-wins']).toBeUndefined();
  });

  it('handles idempotent synced_at >= since re-delivery and clock-skewed remote records cleanly', async () => {
    const tSkewedPast = '2026-01-01T08:00:00.000Z';
    const tSynced = '2026-01-01T10:00:00.000Z';
    const tTombstone = '2026-01-01T10:30:00.000Z';
    const tMidflight = '2026-01-01T11:30:00.000Z';
    const s1 = '2026-01-01T11:00:00.000Z';
    const s2 = '2026-01-01T12:00:00.000Z';

    const syncedLive = makeProject('proj-live', 'Synced Live', tSynced);
    const syncedTombstone = {
      ...makeProject('proj-tombstone', 'Deleted Elsewhere', tTombstone),
      deletedAt: tTombstone,
    };
    const localDirty = makeProject('proj-dirty', 'Local Initial Edit', tSynced);

    await database.projects.put(syncedLive);
    await database.projects.put(syncedTombstone);
    await saveLocalRecord('projects', localDirty, database);
    await database.syncMeta.put({ key: 'lastSyncedAt', value: s1 });

    // Server records tagged with server-assigned monotonic syncedAt
    const serverProjects = new Map<string, { record: Project; syncedAt: string }>([
      ['proj-live', { record: structuredClone(syncedLive), syncedAt: s1 }],
      ['proj-tombstone', { record: structuredClone(syncedTombstone), syncedAt: s1 }],
      [
        'proj-clock-skewed',
        {
          record: makeProject('proj-clock-skewed', 'Clock Skewed Device B', tSkewedPast),
          syncedAt: s2,
        },
      ],
    ]);

    const overlapTransport: SyncTransport = {
      async push(deltas) {
        for (const p of deltas.projects) {
          const existing = serverProjects.get(p.id);
          if (!existing || p.updatedAt >= existing.record.updatedAt) {
            serverProjects.set(p.id, { record: structuredClone(p), syncedAt: s2 });
          }
        }
        // Simulate a concurrent mid-flight edit to proj-dirty right before pull
        await saveLocalRecord(
          'projects',
          makeProject('proj-dirty', 'Local Midflight Edit', tMidflight),
          database,
        );
        return { applied: deltas.projects.length, serverTime: s2 };
      },
      async pull(since) {
        expect(since).toBe(s1);
        const pulledProjects: Project[] = [];
        for (const entry of serverProjects.values()) {
          if (!since || entry.syncedAt >= since) {
            pulledProjects.push(structuredClone(entry.record));
          }
        }
        return {
          projects: pulledProjects,
          tasks: [],
          dayTemplates: [],
          dailyLogs: [],
          timeBlocks: [],
          serverTime: s2,
        };
      },
    };

    const overlapClient = new SyncClient(database, overlapTransport);
    const result = await overlapClient.syncNow();

    expect(result.pulledCount).toBe(4);
    expect(await getLastSyncedAt(database)).toBe(s2);

    // Live and tombstone records remain intact after idempotent synced_at >= since re-delivery
    expect((await database.projects.get('proj-live'))?.title).toBe('Synced Live');
    expect((await database.projects.get('proj-tombstone'))?.deletedAt).toBe(tTombstone);

    // Mid-flight dirty local edit is preserved when pull re-delivers the earlier s2/tSynced copy
    expect((await database.projects.get('proj-dirty'))?.title).toBe('Local Midflight Edit');
    const dirtyAfter = await getDirtyKeys(database);
    expect(dirtyAfter['projects:proj-dirty']).toBe(tMidflight);

    // Clock-skewed record (updatedAt < since) delivered via synced_at >= since is stored locally
    expect((await database.projects.get('proj-clock-skewed'))?.title).toBe('Clock Skewed Device B');
  });
});
