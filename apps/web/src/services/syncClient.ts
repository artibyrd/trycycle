import type { DailyLog, DayTemplate, Project, Task, TimeBlock } from '@trycycle/shared';
import {
  SYNC_TABLES,
  type SyncTableName,
  type TrycycleWebDB,
  getDirtyKeys,
  getLastSyncedAt,
  makeDirtyKey,
  parseDirtyKey,
  setDirtyKeys,
  setLastSyncedAt,
} from '@/db/dexie';

export interface SyncDeltaPayload {
  projects: Project[];
  tasks: Task[];
  dayTemplates: DayTemplate[];
  dailyLogs: DailyLog[];
  timeBlocks: TimeBlock[];
}

export interface SyncPullResponse extends SyncDeltaPayload {
  serverTime: string;
}

export interface SyncPushResponse {
  applied: number;
  serverTime: string;
}

export interface SyncResult {
  pushedCount: number;
  pulledCount: number;
  serverTime: string;
}

export interface SyncTransport {
  pull(since: string | null): Promise<SyncPullResponse>;
  push(deltas: SyncDeltaPayload): Promise<SyncPushResponse>;
}

export class SyncHttpError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'SyncHttpError';
    this.status = status;
  }
}

export function createEmptyDeltaPayload(): SyncDeltaPayload {
  return {
    projects: [],
    tasks: [],
    dayTemplates: [],
    dailyLogs: [],
    timeBlocks: [],
  };
}

export class HttpSyncTransport implements SyncTransport {
  private readonly baseUrl: string;

  constructor(baseUrl = '/api/sync') {
    this.baseUrl = baseUrl;
  }

  async pull(since: string | null): Promise<SyncPullResponse> {
    const url = since ? `${this.baseUrl}?since=${encodeURIComponent(since)}` : this.baseUrl;
    const response = await fetch(url, {
      method: 'GET',
      credentials: 'include',
      headers: {
        Accept: 'application/json',
      },
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => response.statusText);
      throw new SyncHttpError(response.status, `Sync pull failed (${response.status}): ${detail}`);
    }

    const body = (await response.json()) as Partial<SyncPullResponse>;
    return {
      projects: body.projects ?? [],
      tasks: body.tasks ?? [],
      dayTemplates: body.dayTemplates ?? [],
      dailyLogs: body.dailyLogs ?? [],
      timeBlocks: body.timeBlocks ?? [],
      serverTime: body.serverTime ?? new Date().toISOString(),
    };
  }

  async push(deltas: SyncDeltaPayload): Promise<SyncPushResponse> {
    const response = await fetch(this.baseUrl, {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(deltas),
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => response.statusText);
      throw new SyncHttpError(response.status, `Sync push failed (${response.status}): ${detail}`);
    }

    const body = (await response.json()) as {
      applied?: number | Record<string, number>;
      serverTime?: string;
    };
    let appliedCount = 0;
    if (typeof body.applied === 'number') {
      appliedCount = body.applied;
    } else if (body.applied && typeof body.applied === 'object') {
      appliedCount = Object.values(body.applied).reduce((sum, n) => sum + Number(n || 0), 0);
    }

    return {
      applied: appliedCount,
      serverTime: body.serverTime ?? new Date().toISOString(),
    };
  }
}

export class SyncClient {
  private readonly database: TrycycleWebDB;
  private readonly transport: SyncTransport;
  private inFlightSync: Promise<SyncResult> | null = null;

  constructor(database: TrycycleWebDB, transport: SyncTransport) {
    this.database = database;
    this.transport = transport;
  }

  async syncNow(): Promise<SyncResult> {
    if (this.inFlightSync) {
      return this.inFlightSync;
    }

    this.inFlightSync = this.executeSync().finally(() => {
      this.inFlightSync = null;
    });
    return this.inFlightSync;
  }

  private async executeSync(): Promise<SyncResult> {
    const pushedCount = await this.pushDirtyRecords();
    const { pulledCount, serverTime } = await this.pullAndReconcile();
    return { pushedCount, pulledCount, serverTime };
  }

  private async pushDirtyRecords(): Promise<number> {
    const dirtyMap = await getDirtyKeys(this.database);
    const dirtyEntries = Object.entries(dirtyMap);
    if (dirtyEntries.length === 0) {
      return 0;
    }

    const deltas = createEmptyDeltaPayload();
    const pushedSnapshots = new Map<string, string>();

    for (const [dirtyKey, dirtyTimestamp] of dirtyEntries) {
      const parsed = parseDirtyKey(dirtyKey);
      if (!parsed) {
        continue;
      }
      const record = await this.database.getSyncTable(parsed.table).get(parsed.id);
      if (!record) {
        pushedSnapshots.set(dirtyKey, dirtyTimestamp);
        continue;
      }
      this.appendToDelta(deltas, parsed.table, record);
      pushedSnapshots.set(dirtyKey, dirtyTimestamp);
    }

    const totalToPush =
      deltas.projects.length +
      deltas.tasks.length +
      deltas.dayTemplates.length +
      deltas.dailyLogs.length +
      deltas.timeBlocks.length;

    if (totalToPush > 0) {
      await this.transport.push(deltas);
    }

    // Clear only dirty keys that were not modified again while the push was in flight.
    await this.database.transaction('rw', this.database.syncMeta, async () => {
      const latestDirty = await getDirtyKeys(this.database);
      for (const [key, pushedTimestamp] of pushedSnapshots.entries()) {
        if (latestDirty[key] === pushedTimestamp) {
          delete latestDirty[key];
        }
      }
      await setDirtyKeys(latestDirty, this.database);
    });

    return totalToPush;
  }

  private async pullAndReconcile(): Promise<{ pulledCount: number; serverTime: string }> {
    const since = await getLastSyncedAt(this.database);
    const remote = await this.transport.pull(since);

    let pulledCount = 0;

    await this.database.transaction(
      'rw',
      [
        this.database.projects,
        this.database.tasks,
        this.database.dayTemplates,
        this.database.dailyLogs,
        this.database.timeBlocks,
        this.database.syncMeta,
      ],
      async () => {
        const dirtyMap = await getDirtyKeys(this.database);

        for (const tableName of SYNC_TABLES) {
          const remoteRecords = this.getFromDelta(remote, tableName);
          if (remoteRecords.length === 0) {
            continue;
          }
          const tableRef = this.database.getSyncTable(tableName);

          for (const remoteRecord of remoteRecords) {
            pulledCount += 1;
            const dirtyKey = makeDirtyKey(tableName, remoteRecord.id);
            const isDirty = Object.prototype.hasOwnProperty.call(dirtyMap, dirtyKey);
            const localRecord = await tableRef.get(remoteRecord.id);

            if (isDirty) {
              // Preserve local unsynced edits unless remote has a strictly newer timestamp.
              if (!localRecord || remoteRecord.updatedAt > localRecord.updatedAt) {
                await tableRef.put(remoteRecord);
                delete dirtyMap[dirtyKey];
              }
              continue;
            }

            if (!localRecord || remoteRecord.updatedAt >= localRecord.updatedAt) {
              await tableRef.put(remoteRecord);
            }
          }
        }

        await setDirtyKeys(dirtyMap, this.database);
        await setLastSyncedAt(remote.serverTime, this.database);
      },
    );

    return { pulledCount, serverTime: remote.serverTime };
  }

  private appendToDelta(deltas: SyncDeltaPayload, table: SyncTableName, record: unknown): void {
    switch (table) {
      case 'projects':
        deltas.projects.push(record as Project);
        break;
      case 'tasks':
        deltas.tasks.push(record as Task);
        break;
      case 'dayTemplates':
        deltas.dayTemplates.push(record as DayTemplate);
        break;
      case 'dailyLogs':
        deltas.dailyLogs.push(record as DailyLog);
        break;
      case 'timeBlocks':
        deltas.timeBlocks.push(record as TimeBlock);
        break;
    }
  }

  private getFromDelta(payload: SyncDeltaPayload, table: SyncTableName) {
    switch (table) {
      case 'projects':
        return payload.projects;
      case 'tasks':
        return payload.tasks;
      case 'dayTemplates':
        return payload.dayTemplates;
      case 'dailyLogs':
        return payload.dailyLogs;
      case 'timeBlocks':
        return payload.timeBlocks;
    }
  }
}
