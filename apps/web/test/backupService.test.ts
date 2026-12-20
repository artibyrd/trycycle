// @vitest-environment happy-dom
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { createPinia, setActivePinia } from 'pinia';
import {
  BACKUP_FORMAT,
  BACKUP_SCHEMA_VERSION,
  ValidationError,
  createStatLevels,
  createStatVector,
  type BackupPreferences,
  type DailyLog,
  type DayTemplate,
  type Project,
  type SyncableRecord,
  type Task,
  type TimeBlock,
  type TrycycleBackupV1,
} from '@trycycle/shared';
import {
  SYNC_TABLES,
  TrycycleWebDB,
  getDirtyKeys,
  saveLocalRecord,
  tombstoneLocalRecord,
} from '@/db/dexie';
import {
  buildBackupFilename,
  exportLocalBackup,
  restoreLocalBackup,
} from '@/services/backupService';
import {
  SyncClient,
  createEmptyDeltaPayload,
  type SyncDeltaPayload,
  type SyncPullResponse,
  type SyncPushResponse,
  type SyncTransport,
} from '@/services/syncClient';
import { useProjectsStore } from '@/stores/projects';
import { useScheduleStore } from '@/stores/schedule';
import { useSettingsStore } from '@/stores/settings';
import { useSyncStore } from '@/stores/sync';
import { useTemplatesStore } from '@/stores/templates';

const T1 = '2026-12-10T08:00:00.000Z';
const T2 = '2026-12-15T10:00:00.000Z';
const T3 = '2026-12-19T20:00:00.000Z';

function makeProject(overrides: Partial<Project> = {}): Project {
  return {
    id: 'proj-1',
    kind: 'project',
    status: 'active',
    title: 'Project Alpha',
    description: 'Core project',
    createdAt: T1,
    updatedAt: T1,
    deletedAt: null,
    ...overrides,
  };
}

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 'task-1',
    projectId: 'proj-1',
    title: 'Initial Task',
    notes: '',
    leftOffNote: '',
    size: 'M',
    statProfile: createStatVector({ analytical: -2 }),
    prerequisites: [],
    done: false,
    recurrenceCadence: null,
    customCadenceDays: null,
    createdAt: T1,
    updatedAt: T1,
    deletedAt: null,
    ...overrides,
  };
}

function makeTemplate(overrides: Partial<DayTemplate> = {}): DayTemplate {
  return {
    id: 'tpl-1',
    name: 'Workday',
    weekdays: [1, 2, 3, 4, 5],
    slots: [
      {
        id: 'slot-1',
        label: 'Sleep',
        role: 'rest',
        strictness: 'fixed',
        startMinute: 1380,
        endMinute: 420,
        taskId: null,
        projectId: null,
        statProfile: createStatVector({ analytical: 2, physical: 2 }),
      },
    ],
    updatedAt: T1,
    deletedAt: null,
    ...overrides,
  };
}

function makeDailyLog(overrides: Partial<DailyLog> = {}): DailyLog {
  return {
    id: 'log-1',
    date: '2026-12-19',
    templateId: 'tpl-1',
    isTemplateOverride: false,
    morningStats: createStatLevels(90),
    morningCheckedIn: true,
    eveningReconciled: false,
    endingStats: null,
    morningPlanSnapshot: null,
    updatedAt: T1,
    deletedAt: null,
    ...overrides,
  };
}

function makeTimeBlock(overrides: Partial<TimeBlock> = {}): TimeBlock {
  return {
    id: 'block-1',
    date: '2026-12-19',
    label: 'Deep Work',
    role: 'project',
    strictness: 'flexible',
    startMinute: 540,
    endMinute: 660,
    status: 'planned',
    taskId: 'task-1',
    projectId: 'proj-1',
    statProfile: createStatVector({ analytical: -2 }),
    updatedAt: T1,
    deletedAt: null,
    ...overrides,
  };
}

/**
 * In-memory transport mirroring D1 LWW (`excluded.updated_at >= table.updated_at`)
 * and server-assigned `synced_at` delta pulls.
 */
function createInMemoryLwwTransport(serverClock: () => string): {
  transport: SyncTransport;
  tables: {
    projects: Map<string, Project & { syncedAt: string }>;
    tasks: Map<string, Task & { syncedAt: string }>;
    dayTemplates: Map<string, DayTemplate & { syncedAt: string }>;
    dailyLogs: Map<string, DailyLog & { syncedAt: string }>;
    timeBlocks: Map<string, TimeBlock & { syncedAt: string }>;
  };
} {
  const tables = {
    projects: new Map<string, Project & { syncedAt: string }>(),
    tasks: new Map<string, Task & { syncedAt: string }>(),
    dayTemplates: new Map<string, DayTemplate & { syncedAt: string }>(),
    dailyLogs: new Map<string, DailyLog & { syncedAt: string }>(),
    timeBlocks: new Map<string, TimeBlock & { syncedAt: string }>(),
  };

  const transport: SyncTransport = {
    async push(deltas: SyncDeltaPayload): Promise<SyncPushResponse> {
      const serverTime = serverClock();
      let applied = 0;
      for (const tableName of SYNC_TABLES) {
        const incomingList = deltas[tableName] as SyncableRecord[];
        const map = tables[tableName] as Map<string, SyncableRecord & { syncedAt: string }>;
        for (const record of incomingList) {
          const existing = map.get(record.id);
          if (!existing || record.updatedAt >= existing.updatedAt) {
            map.set(record.id, { ...record, syncedAt: serverTime });
            applied += 1;
          }
        }
      }
      return { applied, serverTime };
    },
    async pull(since: string | null): Promise<SyncPullResponse> {
      const serverTime = serverClock();
      const result = createEmptyDeltaPayload();
      for (const tableName of SYNC_TABLES) {
        for (const entry of tables[tableName].values()) {
          if (since === null || entry.syncedAt >= since) {
            const { syncedAt: _syncedAt, ...record } = entry;
            (result[tableName] as SyncableRecord[]).push(record);
          }
        }
      }
      return { ...result, serverTime };
    },
  };

  return { transport, tables };
}

describe('Dexie Backup & Restore Service + Sync Interop', () => {
  let database: TrycycleWebDB;

  beforeEach(() => {
    setActivePinia(createPinia());
    database = new TrycycleWebDB(`trycycle-backup-${Math.random().toString(36).slice(2)}`, {
      indexedDB: new IDBFactory(),
      IDBKeyRange,
    });
  });

  afterEach(async () => {
    useSyncStore().cancelBackgroundSync();
    await database.delete();
  });

  it('builds a clean local-date backup filename', () => {
    const filename = buildBackupFilename(new Date(2026, 11, 19, 20, 30, 0));
    expect(filename).toBe('trycycle-backup-2026-12-19.json');
  });

  it('exports active local records and preferences while excluding tombstones', async () => {
    await saveLocalRecord('projects', makeProject({ id: 'proj-live' }), database);
    await saveLocalRecord('projects', makeProject({ id: 'proj-dead' }), database);
    await tombstoneLocalRecord('projects', 'proj-dead', T2, database);
    await saveLocalRecord('tasks', makeTask({ id: 'task-1', projectId: 'proj-live' }), database);
    await saveLocalRecord('dayTemplates', makeTemplate(), database);
    await saveLocalRecord('dailyLogs', makeDailyLog(), database);
    await saveLocalRecord(
      'timeBlocks',
      makeTimeBlock({ projectId: 'proj-live', taskId: 'task-1' }),
      database,
    );

    const prefs: BackupPreferences = {
      paletteId: 'protanopia',
      location: { name: 'Tokyo', country: 'JP', latitude: 35.6762, longitude: 139.6503 },
      use24HourClock: false,
    };

    const snapshot = await exportLocalBackup(database, prefs, T3);
    expect(snapshot.format).toBe(BACKUP_FORMAT);
    expect(snapshot.schemaVersion).toBe(BACKUP_SCHEMA_VERSION);
    expect(snapshot.exportedAt).toBe(T3);
    expect(snapshot.data.projects.map((p) => p.id)).toEqual(['proj-live']);
    expect(snapshot.data.tasks.map((t) => t.id)).toEqual(['task-1']);
    expect(snapshot.data.dayTemplates.map((t) => t.id)).toEqual(['tpl-1']);
    expect(snapshot.data.dailyLogs.map((l) => l.id)).toEqual(['log-1']);
    expect(snapshot.data.timeBlocks.map((b) => b.id)).toEqual(['block-1']);
    expect(snapshot.preferences).toEqual(prefs);
  });

  it('replaces local data by tombstoning removed items and bumping LWW timestamps so subsequent D1 sync mirrors the restore', async () => {
    let clockIso = '2026-12-15T10:00:00.000Z';
    const { transport, tables } = createInMemoryLwwTransport(() => clockIso);
    const client = new SyncClient(database, transport);

    // Initial state synced to remote D1 at T2: proj-keep (newer edit at T2) + proj-extra
    await saveLocalRecord(
      'projects',
      makeProject({ id: 'proj-keep', title: 'Newer Title After Backup', updatedAt: T2 }),
      database,
    );
    await saveLocalRecord(
      'projects',
      makeProject({ id: 'proj-extra', title: 'Created After Backup', updatedAt: T2 }),
      database,
    );
    await client.syncNow();
    expect(tables.projects.size).toBe(2);

    // Backup snapshot taken earlier at T1 (only has proj-keep with older title + proj-restored)
    const olderBackup: TrycycleBackupV1 = {
      format: BACKUP_FORMAT,
      schemaVersion: BACKUP_SCHEMA_VERSION,
      exportedAt: T1,
      data: {
        projects: [
          makeProject({ id: 'proj-keep', title: 'Restored Older Title', updatedAt: T1 }),
          makeProject({ id: 'proj-restored', title: 'Recovered Project', updatedAt: T1 }),
        ],
        tasks: [],
        dayTemplates: [],
        dailyLogs: [],
        timeBlocks: [],
      },
    };

    // Even if restore clock lags slightly behind a future-skewed local record, monotonic stamp wins LWW
    const result = await restoreLocalBackup(database, olderBackup, {
      mode: 'replace',
      restorePreferences: false,
      nowIso: '2026-12-15T09:59:00.000Z',
    });

    expect(result.mode).toBe('replace');
    expect(result.restoredCounts.projects).toBe(2);
    expect(result.tombstonedCount).toBe(1);

    // Local Dexie kept proj-extra as a tombstone (not hard-deleted!) and marked all 3 dirty
    const localExtra = await database.projects.get('proj-extra');
    expect(localExtra?.deletedAt).not.toBeNull();
    const dirty = await getDirtyKeys(database);
    expect(Object.keys(dirty).sort()).toEqual([
      'projects:proj-extra',
      'projects:proj-keep',
      'projects:proj-restored',
    ]);

    // Syncing now pushes restored records + tombstone to remote D1 and pull does NOT clobber them
    clockIso = '2026-12-19T20:05:00.000Z';
    const syncRes = await client.syncNow();
    expect(syncRes.pushedCount).toBe(3);

    expect(tables.projects.get('proj-keep')?.title).toBe('Restored Older Title');
    expect(tables.projects.get('proj-keep')?.deletedAt).toBeNull();
    expect(tables.projects.get('proj-restored')?.title).toBe('Recovered Project');
    expect(tables.projects.get('proj-extra')?.deletedAt).not.toBeNull();

    // Local active projects match backup exactly after pull reconciliation
    const localActive = (await database.projects.toArray()).filter((p) => p.deletedAt === null);
    expect(localActive.map((p) => p.id).sort()).toEqual(['proj-keep', 'proj-restored']);
    expect(localActive.find((p) => p.id === 'proj-keep')?.title).toBe('Restored Older Title');
  });

  it('merges backups without deleting local items, preserves strictly newer local edits, revives tombstoned IDs, and deduplicates same-date dailyLogs', async () => {
    await saveLocalRecord(
      'projects',
      makeProject({ id: 'proj-newer-local', title: 'Fresh Local Edit', updatedAt: T2 }),
      database,
    );
    await saveLocalRecord(
      'projects',
      makeProject({ id: 'proj-older-local', title: 'Stale Local', updatedAt: T1 }),
      database,
    );
    await saveLocalRecord(
      'projects',
      makeProject({ id: 'proj-local-only', title: 'Keep Me', updatedAt: T2 }),
      database,
    );
    await saveLocalRecord('projects', makeProject({ id: 'proj-revive', updatedAt: T1 }), database);
    await tombstoneLocalRecord('projects', 'proj-revive', T2, database);

    // Existing daily log for 2026-12-19 with older updatedAt and different ID
    await saveLocalRecord(
      'dailyLogs',
      makeDailyLog({ id: 'log-local-old', date: '2026-12-19', updatedAt: T1 }),
      database,
    );

    const mergeBackup: TrycycleBackupV1 = {
      format: BACKUP_FORMAT,
      schemaVersion: BACKUP_SCHEMA_VERSION,
      exportedAt: T3,
      data: {
        projects: [
          makeProject({ id: 'proj-newer-local', title: 'Older Backup Version', updatedAt: T1 }),
          makeProject({ id: 'proj-older-local', title: 'Newer Backup Version', updatedAt: T2 }),
          makeProject({ id: 'proj-revive', title: 'Revived From Backup', updatedAt: T1 }),
          makeProject({ id: 'proj-brand-new', title: 'Brand New', updatedAt: T1 }),
        ],
        tasks: [],
        dayTemplates: [],
        dailyLogs: [
          makeDailyLog({
            id: 'log-backup-newer',
            date: '2026-12-19',
            eveningReconciled: true,
            updatedAt: T2,
          }),
        ],
        timeBlocks: [],
      },
    };

    const result = await restoreLocalBackup(database, mergeBackup, {
      mode: 'merge',
      restorePreferences: false,
      nowIso: T3,
    });

    expect(result.mode).toBe('merge');
    expect(result.restoredCounts.projects).toBe(3); // older-local, revive, brand-new
    expect(result.skippedNewerLocalCount).toBe(1); // proj-newer-local preserved
    expect(result.tombstonedCount).toBe(1); // log-local-old replaced by newer same-date log-backup-newer

    const projects = (await database.projects.toArray()).filter((p) => p.deletedAt === null);
    const byId = new Map(projects.map((p) => [p.id, p]));
    expect(byId.size).toBe(5);
    expect(byId.get('proj-newer-local')?.title).toBe('Fresh Local Edit');
    expect(byId.get('proj-older-local')?.title).toBe('Newer Backup Version');
    expect(byId.get('proj-local-only')?.title).toBe('Keep Me');
    expect(byId.get('proj-revive')?.title).toBe('Revived From Backup');
    expect(byId.get('proj-brand-new')?.title).toBe('Brand New');

    const activeLogs = (await database.dailyLogs.toArray()).filter((l) => l.deletedAt === null);
    expect(activeLogs).toHaveLength(1);
    expect(activeLogs[0]?.id).toBe('log-backup-newer');
    expect(activeLogs[0]?.eveningReconciled).toBe(true);
  });

  it('aborts merge atomically if merging incoming tasks would introduce a prerequisite cycle with existing local tasks', async () => {
    await saveLocalRecord('projects', makeProject({ id: 'proj-1' }), database);
    await saveLocalRecord(
      'tasks',
      makeTask({ id: 'task-a', projectId: 'proj-1', prerequisites: ['task-b'], updatedAt: T2 }),
      database,
    );

    const cyclicMergeBackup: TrycycleBackupV1 = {
      format: BACKUP_FORMAT,
      schemaVersion: BACKUP_SCHEMA_VERSION,
      exportedAt: T3,
      data: {
        projects: [makeProject({ id: 'proj-2', title: 'Should Not Be Written' })],
        tasks: [
          makeTask({ id: 'task-b', projectId: 'proj-1', prerequisites: ['task-a'], updatedAt: T2 }),
        ],
        dayTemplates: [],
        dailyLogs: [],
        timeBlocks: [],
      },
    };

    await expect(
      restoreLocalBackup(database, cyclicMergeBackup, {
        mode: 'merge',
        restorePreferences: false,
        nowIso: T3,
      }),
    ).rejects.toThrow(ValidationError);

    // Transaction rolled back completely: proj-2 was NOT written
    expect(await database.projects.get('proj-2')).toBeUndefined();
    expect(await database.tasks.get('task-b')).toBeUndefined();
  });

  it('restores preferences and notifies all Pinia stores through useSyncStore.restoreBackup', async () => {
    const { transport } = createInMemoryLwwTransport(() => T3);
    const syncStore = useSyncStore();
    const settingsStore = useSettingsStore();
    const projectsStore = useProjectsStore();
    const templatesStore = useTemplatesStore();
    const scheduleStore = useScheduleStore();

    syncStore.configure(database, transport);
    settingsStore.configure(database);
    projectsStore.configure(database);
    templatesStore.configure(database);
    scheduleStore.configure(database);

    const stop = syncStore.onDataChanged(async () => {
      await Promise.all([
        projectsStore.hydrate(),
        templatesStore.hydrate(),
        scheduleStore.hydrate(),
      ]);
    });

    try {
      const backup: TrycycleBackupV1 = {
        format: BACKUP_FORMAT,
        schemaVersion: BACKUP_SCHEMA_VERSION,
        exportedAt: T3,
        data: {
          projects: [makeProject({ id: 'proj-synced', title: 'Hydrated Project' })],
          tasks: [makeTask({ id: 'task-synced', projectId: 'proj-synced' })],
          dayTemplates: [makeTemplate()],
          dailyLogs: [makeDailyLog()],
          timeBlocks: [makeTimeBlock({ projectId: 'proj-synced', taskId: 'task-synced' })],
        },
        preferences: {
          paletteId: 'tritanopia',
          location: { name: 'London', country: 'GB', latitude: 51.5072, longitude: -0.1276 },
          use24HourClock: false,
        },
      };

      const res = await syncStore.restoreBackup(backup, {
        mode: 'replace',
        restorePreferences: true,
        nowIso: T3,
      });

      expect(res.restoredPreferences).toBe(true);
      expect(settingsStore.paletteId).toBe('tritanopia');
      expect(settingsStore.use24HourClock).toBe(false);
      expect(settingsStore.location?.name).toBe('London');
      expect(projectsStore.visibleProjects.map((p) => p.title)).toEqual(['Hydrated Project']);
      expect(templatesStore.visibleTemplates).toHaveLength(1);
      expect(scheduleStore.visibleTimeBlocks).toHaveLength(1);
      expect(syncStore.pendingCount).toBe(5);

      const exported = await syncStore.exportBackup(T3);
      expect(exported.data.projects.map((p) => p.id)).toEqual(['proj-synced']);
      expect(exported.preferences?.paletteId).toBe('tritanopia');
    } finally {
      stop();
    }
  });
});
