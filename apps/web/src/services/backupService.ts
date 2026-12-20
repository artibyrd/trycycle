import {
  ValidationError,
  createBackupSnapshot,
  detectCycle,
  normalizeIsoTimestamp,
  serializeBackupJson,
  validateBackupPayload,
  type BackupDataPayload,
  type BackupPreferences,
  type DailyLog,
  type SyncableRecord,
  type Task,
  type TrycycleBackupV1,
} from '@trycycle/shared';
import {
  SYNC_TABLES,
  type SyncTableName,
  type TrycycleWebDB,
  getDirtyKeys,
  makeDirtyKey,
  setDirtyKeys,
} from '@/db/dexie';
import { USER_PREFERENCES_KEY } from '@/stores/settings';

export type RestoreMode = 'replace' | 'merge';

export interface RestoreBackupOptions {
  mode: RestoreMode;
  restorePreferences: boolean;
  nowIso?: string;
}

export interface RestoreCounts {
  projects: number;
  tasks: number;
  dayTemplates: number;
  dailyLogs: number;
  timeBlocks: number;
}

export interface RestoreBackupResult {
  mode: RestoreMode;
  restoredCounts: RestoreCounts;
  tombstonedCount: number;
  skippedNewerLocalCount: number;
  restoredPreferences: boolean;
}

export function buildBackupFilename(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `trycycle-backup-${year}-${month}-${day}.json`;
}

export function downloadBackupFile(
  backup: TrycycleBackupV1,
  filename: string = buildBackupFilename(),
): void {
  const json = serializeBackupJson(backup);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    link.remove();
    setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 1000);
  }
}

export async function exportLocalBackup(
  database: TrycycleWebDB,
  preferences?: BackupPreferences,
  nowIso: string = new Date().toISOString(),
): Promise<TrycycleBackupV1> {
  const data = await database.transaction(
    'r',
    [
      database.projects,
      database.tasks,
      database.dayTemplates,
      database.dailyLogs,
      database.timeBlocks,
    ],
    async (): Promise<BackupDataPayload> => {
      const [projects, tasks, dayTemplates, dailyLogs, timeBlocks] = await Promise.all([
        database.projects.toArray(),
        database.tasks.toArray(),
        database.dayTemplates.toArray(),
        database.dailyLogs.toArray(),
        database.timeBlocks.toArray(),
      ]);
      return { projects, tasks, dayTemplates, dailyLogs, timeBlocks };
    },
  );

  return createBackupSnapshot(data, {
    exportedAt: nowIso,
    preferences,
  });
}

function computeMonotonicStamp(
  nowIso: string,
  existingByTable: Record<SyncTableName, SyncableRecord[]>,
): string {
  const normalizedNow = normalizeIsoTimestamp(nowIso, 'nowIso');
  let baseMs = Date.parse(normalizedNow);
  let maxExistingMs = Number.NEGATIVE_INFINITY;

  for (const tableName of SYNC_TABLES) {
    for (const record of existingByTable[tableName]) {
      const parsed = Date.parse(record.updatedAt);
      if (!Number.isNaN(parsed) && parsed > maxExistingMs) {
        maxExistingMs = parsed;
      }
    }
  }

  if (maxExistingMs >= baseMs) {
    baseMs = maxExistingMs + 1;
  }

  return new Date(baseMs).toISOString();
}

function shouldApplyMergeRecord(
  local: SyncableRecord | undefined,
  incoming: SyncableRecord,
): boolean {
  if (!local || local.deletedAt !== null) {
    return true;
  }
  return incoming.updatedAt >= local.updatedAt;
}

function assertMergedTaskDagAcyclic(
  existingTasks: readonly Task[],
  incomingTasks: readonly Task[],
): void {
  const mergedById = new Map<string, Task>();
  for (const existing of existingTasks) {
    if (existing.deletedAt === null) {
      mergedById.set(existing.id, existing);
    }
  }
  const existingById = new Map(existingTasks.map((t) => [t.id, t]));
  for (const incoming of incomingTasks) {
    const local = existingById.get(incoming.id);
    if (shouldApplyMergeRecord(local, incoming)) {
      mergedById.set(incoming.id, { ...incoming, deletedAt: null });
    }
  }

  const cycle = detectCycle(Array.from(mergedById.values()));
  if (cycle !== null) {
    throw new ValidationError(
      `Restoring this backup in merge mode would create a task prerequisite cycle: ${cycle.join(' -> ')}`,
    );
  }
}

export async function restoreLocalBackup(
  database: TrycycleWebDB,
  rawBackup: unknown,
  options: RestoreBackupOptions,
): Promise<RestoreBackupResult> {
  const { backup } = validateBackupPayload(rawBackup);
  const nowIso = options.nowIso ?? new Date().toISOString();

  const restoredCounts: RestoreCounts = {
    projects: 0,
    tasks: 0,
    dayTemplates: 0,
    dailyLogs: 0,
    timeBlocks: 0,
  };
  let tombstonedCount = 0;
  let skippedNewerLocalCount = 0;
  let restoredPreferences = false;

  await database.transaction(
    'rw',
    [
      database.projects,
      database.tasks,
      database.dayTemplates,
      database.dailyLogs,
      database.timeBlocks,
      database.syncMeta,
    ],
    async () => {
      const [projects, tasks, dayTemplates, dailyLogs, timeBlocks, dirty] = await Promise.all([
        database.projects.toArray(),
        database.tasks.toArray(),
        database.dayTemplates.toArray(),
        database.dailyLogs.toArray(),
        database.timeBlocks.toArray(),
        getDirtyKeys(database),
      ]);

      const existingByTable: Record<SyncTableName, SyncableRecord[]> = {
        projects,
        tasks,
        dayTemplates,
        dailyLogs,
        timeBlocks,
      };

      // Verify cross-merge DAG integrity BEFORE mutating any table so failure rolls back cleanly.
      if (options.mode === 'merge') {
        assertMergedTaskDagAcyclic(tasks, backup.data.tasks);
      }

      const stampIso = computeMonotonicStamp(nowIso, existingByTable);

      for (const tableName of SYNC_TABLES) {
        const tableRef = database.getSyncTable(tableName);
        const existingRecords = existingByTable[tableName];
        const incomingRecords = backup.data[tableName] as SyncableRecord[];

        if (options.mode === 'replace') {
          const incomingIds = new Set(incomingRecords.map((r) => r.id));

          for (const existing of existingRecords) {
            if (!incomingIds.has(existing.id) && existing.deletedAt === null) {
              const tombstoned: SyncableRecord = {
                ...existing,
                updatedAt: stampIso,
                deletedAt: stampIso,
              };
              await tableRef.put(tombstoned);
              dirty[makeDirtyKey(tableName, existing.id)] = stampIso;
              tombstonedCount += 1;
            }
          }

          for (const incoming of incomingRecords) {
            const stamped: SyncableRecord = {
              ...incoming,
              updatedAt: stampIso,
              deletedAt: null,
            };
            await tableRef.put(stamped);
            dirty[makeDirtyKey(tableName, incoming.id)] = stampIso;
            restoredCounts[tableName] += 1;
          }
          continue;
        }

        // Merge mode: preserve untouched local records and strictly newer local edits.
        const existingById = new Map(existingRecords.map((r) => [r.id, r]));
        const activeLogByDate =
          tableName === 'dailyLogs'
            ? new Map<string, DailyLog>(
                (existingRecords as DailyLog[])
                  .filter((l) => l.deletedAt === null)
                  .map((l) => [l.date, l]),
              )
            : null;

        for (const incoming of incomingRecords) {
          const localById = existingById.get(incoming.id);
          if (!shouldApplyMergeRecord(localById, incoming)) {
            skippedNewerLocalCount += 1;
            continue;
          }

          if (tableName === 'dailyLogs' && activeLogByDate !== null) {
            const incomingLog = incoming as DailyLog;
            const sameDateLog = activeLogByDate.get(incomingLog.date);
            if (sameDateLog && sameDateLog.id !== incomingLog.id) {
              if (sameDateLog.updatedAt > incomingLog.updatedAt) {
                skippedNewerLocalCount += 1;
                continue;
              }
              const tombstonedLog: DailyLog = {
                ...sameDateLog,
                updatedAt: stampIso,
                deletedAt: stampIso,
              };
              await tableRef.put(tombstonedLog);
              dirty[makeDirtyKey('dailyLogs', sameDateLog.id)] = stampIso;
              tombstonedCount += 1;
            }
          }

          const stamped: SyncableRecord = {
            ...incoming,
            updatedAt: stampIso,
            deletedAt: null,
          };
          await tableRef.put(stamped);
          dirty[makeDirtyKey(tableName, incoming.id)] = stampIso;
          restoredCounts[tableName] += 1;

          if (tableName === 'dailyLogs' && activeLogByDate !== null) {
            const stampedLog = stamped as DailyLog;
            const priorLocalLog = localById as DailyLog | undefined;
            if (
              priorLocalLog &&
              priorLocalLog.date !== stampedLog.date &&
              activeLogByDate.get(priorLocalLog.date)?.id === priorLocalLog.id
            ) {
              activeLogByDate.delete(priorLocalLog.date);
            }
            activeLogByDate.set(stampedLog.date, stampedLog);
          }
        }
      }

      await setDirtyKeys(dirty, database);

      if (options.restorePreferences && backup.preferences !== undefined) {
        await database.syncMeta.put({
          key: USER_PREFERENCES_KEY,
          value: backup.preferences,
        });
        restoredPreferences = true;
      }
    },
  );

  return {
    mode: options.mode,
    restoredCounts,
    tombstonedCount,
    skippedNewerLocalCount,
    restoredPreferences,
  };
}
