import Dexie, { type DexieOptions, type EntityTable, type Table } from 'dexie';
import type {
  DailyLog,
  DayTemplate,
  Project,
  SyncableRecord,
  Task,
  TimeBlock,
} from '@trycycle/shared';

export type SyncTableName = 'projects' | 'tasks' | 'dayTemplates' | 'dailyLogs' | 'timeBlocks';

export const SYNC_TABLES: readonly SyncTableName[] = [
  'projects',
  'tasks',
  'dayTemplates',
  'dailyLogs',
  'timeBlocks',
] as const;

export interface SyncMetaEntry {
  key: string;
  value: unknown;
}

export type DirtyKeyMap = Record<string, string>;

const LAST_SYNCED_AT_KEY = 'lastSyncedAt';
const DIRTY_KEYS_KEY = 'dirtyKeys';
const LAST_USER_ID_KEY = 'lastUserId';

export function makeDirtyKey(table: SyncTableName, id: string): string {
  return `${table}:${id}`;
}

export function parseDirtyKey(dirtyKey: string): { table: SyncTableName; id: string } | null {
  const colonIdx = dirtyKey.indexOf(':');
  if (colonIdx <= 0) {
    return null;
  }
  const table = dirtyKey.slice(0, colonIdx) as SyncTableName;
  const id = dirtyKey.slice(colonIdx + 1);
  if (!SYNC_TABLES.includes(table) || id.length === 0) {
    return null;
  }
  return { table, id };
}

export class TrycycleWebDB extends Dexie {
  projects!: EntityTable<Project, 'id'>;
  tasks!: EntityTable<Task, 'id'>;
  dayTemplates!: EntityTable<DayTemplate, 'id'>;
  dailyLogs!: EntityTable<DailyLog, 'id'>;
  timeBlocks!: EntityTable<TimeBlock, 'id'>;
  syncMeta!: EntityTable<SyncMetaEntry, 'key'>;

  constructor(name = 'trycycle-web-v2', options?: DexieOptions) {
    super(name, options);

    this.version(1).stores({
      projects: 'id, kind, status, updatedAt, deletedAt',
      tasks: 'id, projectId, done, updatedAt, deletedAt',
      dayTemplates: 'id, name, updatedAt, deletedAt',
      dailyLogs: 'id, date, updatedAt, deletedAt',
      timeBlocks: 'id, date, taskId, projectId, updatedAt, deletedAt',
      syncMeta: 'key',
    });
  }

  getSyncTable(table: SyncTableName): Table<SyncableRecord, string> {
    switch (table) {
      case 'projects':
        return this.projects as unknown as Table<SyncableRecord, string>;
      case 'tasks':
        return this.tasks as unknown as Table<SyncableRecord, string>;
      case 'dayTemplates':
        return this.dayTemplates as unknown as Table<SyncableRecord, string>;
      case 'dailyLogs':
        return this.dailyLogs as unknown as Table<SyncableRecord, string>;
      case 'timeBlocks':
        return this.timeBlocks as unknown as Table<SyncableRecord, string>;
    }
  }
}

export const db = new TrycycleWebDB();

export async function getLastSyncedAt(database: TrycycleWebDB = db): Promise<string | null> {
  const entry = await database.syncMeta.get(LAST_SYNCED_AT_KEY);
  return typeof entry?.value === 'string' ? entry.value : null;
}

export async function setLastSyncedAt(
  isoTime: string | null,
  database: TrycycleWebDB = db,
): Promise<void> {
  await database.syncMeta.put({ key: LAST_SYNCED_AT_KEY, value: isoTime });
}

export async function getDirtyKeys(database: TrycycleWebDB = db): Promise<DirtyKeyMap> {
  const entry = await database.syncMeta.get(DIRTY_KEYS_KEY);
  if (!entry || typeof entry.value !== 'object' || entry.value === null) {
    return {};
  }
  const raw = entry.value as Record<string, unknown>;
  const cleaned: DirtyKeyMap = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === 'string') {
      cleaned[k] = v;
    }
  }
  return cleaned;
}

export async function setDirtyKeys(
  dirtyKeys: DirtyKeyMap,
  database: TrycycleWebDB = db,
): Promise<void> {
  await database.syncMeta.put({ key: DIRTY_KEYS_KEY, value: dirtyKeys });
}

export async function markRecordDirty(
  table: SyncTableName,
  id: string,
  updatedAt: string,
  database: TrycycleWebDB = db,
): Promise<void> {
  const key = makeDirtyKey(table, id);
  await database.transaction('rw', database.syncMeta, async () => {
    const dirty = await getDirtyKeys(database);
    dirty[key] = updatedAt;
    await setDirtyKeys(dirty, database);
  });
}

export async function saveLocalRecord<T extends SyncableRecord>(
  table: SyncTableName,
  record: T,
  database: TrycycleWebDB = db,
): Promise<T> {
  const tableRef = database.getSyncTable(table);
  await database.transaction('rw', [tableRef, database.syncMeta], async () => {
    await tableRef.put(record);
    const dirty = await getDirtyKeys(database);
    dirty[makeDirtyKey(table, record.id)] = record.updatedAt;
    await setDirtyKeys(dirty, database);
  });
  return record;
}

export async function tombstoneLocalRecord(
  table: SyncTableName,
  id: string,
  nowIso: string = new Date().toISOString(),
  database: TrycycleWebDB = db,
): Promise<SyncableRecord | null> {
  const tableRef = database.getSyncTable(table);
  let updated: SyncableRecord | null = null;
  await database.transaction('rw', [tableRef, database.syncMeta], async () => {
    const existing = await tableRef.get(id);
    if (!existing) {
      return;
    }
    updated = {
      ...existing,
      updatedAt: nowIso,
      deletedAt: nowIso,
    };
    await tableRef.put(updated);
    const dirty = await getDirtyKeys(database);
    dirty[makeDirtyKey(table, id)] = nowIso;
    await setDirtyKeys(dirty, database);
  });
  return updated;
}

export async function getMetaValue<T>(
  key: string,
  fallback: T,
  database: TrycycleWebDB = db,
): Promise<T> {
  const entry = await database.syncMeta.get(key);
  if (!entry || entry.value === undefined) {
    return fallback;
  }
  return entry.value as T;
}

export async function setMetaValue<T>(
  key: string,
  value: T,
  database: TrycycleWebDB = db,
): Promise<void> {
  await database.syncMeta.put({ key, value });
}

export async function getLastUserId(database: TrycycleWebDB = db): Promise<string | null> {
  const entry = await database.syncMeta.get(LAST_USER_ID_KEY);
  return typeof entry?.value === 'string' && entry.value.length > 0 ? entry.value : null;
}

export async function setLastUserId(
  userId: string | null,
  database: TrycycleWebDB = db,
): Promise<void> {
  if (userId === null) {
    await database.syncMeta.delete(LAST_USER_ID_KEY);
    return;
  }
  await database.syncMeta.put({ key: LAST_USER_ID_KEY, value: userId });
}

export async function clearDomainData(database: TrycycleWebDB = db): Promise<void> {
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
      await Promise.all([
        database.projects.clear(),
        database.tasks.clear(),
        database.dayTemplates.clear(),
        database.dailyLogs.clear(),
        database.timeBlocks.clear(),
        database.syncMeta.delete(LAST_SYNCED_AT_KEY),
        database.syncMeta.delete(DIRTY_KEYS_KEY),
        database.syncMeta.delete(LAST_USER_ID_KEY),
      ]);
    },
  );
}
