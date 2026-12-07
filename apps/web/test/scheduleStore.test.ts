import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { createPinia, setActivePinia } from 'pinia';
import {
  createStatLevels,
  createStatVector,
  type DailyLog,
  type TimeBlock,
} from '@trycycle/shared';
import { TrycycleWebDB, getDirtyKeys, saveLocalRecord } from '@/db/dexie';
import { createEmptyDeltaPayload, type SyncTransport } from '@/services/syncClient';
import { formatLocalIsoDate, useScheduleStore } from '@/stores/schedule';
import { useSyncStore } from '@/stores/sync';
import { useTemplatesStore } from '@/stores/templates';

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

function makeDailyLog(
  id: string,
  date: string,
  updatedAt: string,
  templateId: string | null,
): DailyLog {
  return {
    id,
    date,
    templateId,
    isTemplateOverride: true,
    morningStats: createStatLevels(100),
    morningCheckedIn: false,
    eveningReconciled: false,
    endingStats: null,
    morningPlanSnapshot: null,
    updatedAt,
    deletedAt: null,
  };
}

function makeTimeBlock(
  id: string,
  date: string,
  startMinute: number,
  endMinute: number,
  status: TimeBlock['status'],
): TimeBlock {
  return {
    id,
    date,
    label: `Block ${id}`,
    role: 'routine',
    strictness: 'fixed',
    startMinute,
    endMinute,
    status,
    taskId: null,
    projectId: null,
    statProfile: createStatVector(),
    updatedAt: '2026-06-01T08:00:00.000Z',
    deletedAt: null,
  };
}

describe('useScheduleStore', () => {
  let database: TrycycleWebDB;

  beforeEach(() => {
    setActivePinia(createPinia());
    database = new TrycycleWebDB(`trycycle-schedule-test-${Math.random().toString(36).slice(2)}`, {
      indexedDB: new IDBFactory(),
      IDBKeyRange,
    });
    useSyncStore().configure(database, noopTransport);
    useTemplatesStore().configure(database);
    useScheduleStore().configure(database);
  });

  it('formatLocalIsoDate formats local calendar YYYY-MM-DD', () => {
    const d = new Date(2026, 5, 7, 23, 55, 0);
    expect(formatLocalIsoDate(d)).toBe('2026-06-07');
  });

  it('picks latest updatedAt (tie-breaking by id) in getDailyLog and sorts blocksForDate by startMinute', async () => {
    await saveLocalRecord(
      'dailyLogs',
      makeDailyLog('log-a', '2026-06-08', '2026-06-08T08:00:00.000Z', 'tpl-1'),
      database,
    );
    await saveLocalRecord(
      'dailyLogs',
      makeDailyLog('log-b', '2026-06-08', '2026-06-08T09:00:00.000Z', 'tpl-2'),
      database,
    );
    await saveLocalRecord(
      'dailyLogs',
      makeDailyLog('log-c', '2026-06-08', '2026-06-08T09:00:00.000Z', 'tpl-3'),
      database,
    );

    await saveLocalRecord(
      'timeBlocks',
      makeTimeBlock('b-late', '2026-06-08', 900, 960, 'planned'),
      database,
    );
    await saveLocalRecord(
      'timeBlocks',
      makeTimeBlock('b-early', '2026-06-08', 480, 540, 'done'),
      database,
    );

    const scheduleStore = useScheduleStore();
    await scheduleStore.hydrate();

    expect(scheduleStore.getDailyLog('2026-06-08')?.id).toBe('log-c');
    expect(scheduleStore.blocksForDate('2026-06-08').map((b) => b.id)).toEqual([
      'b-early',
      'b-late',
    ]);
  });

  it('validates dateStr, normalizes empty templateId to null, creates deterministic daily-${dateStr} ID, and clears overrides', async () => {
    const templatesStore = useTemplatesStore();
    const scheduleStore = useScheduleStore();

    // 2026-06-08 is a Monday (weekday 1)
    const weekdayTpl = await templatesStore.createTemplate(
      { name: 'Monday Default', weekdays: [1] },
      '2026-06-08T07:00:00.000Z',
    );
    const altTpl = await templatesStore.createTemplate(
      { name: 'Travel Day', weekdays: [] },
      '2026-06-08T07:01:00.000Z',
    );

    expect(scheduleStore.resolvedTemplateForDate('2026-06-08')).toEqual({
      template: weekdayTpl,
      source: 'weekday-default',
      weekday: 1,
    });

    await expect(scheduleStore.setDateTemplateOverride('2026-02-30', altTpl.id)).rejects.toThrow();

    // Empty string normalizes to null override (never writes "")
    const noneOverride = await scheduleStore.setDateTemplateOverride(
      '2026-06-08',
      '',
      '2026-06-08T08:00:00.000Z',
    );
    expect(noneOverride.id).toBe('daily-2026-06-08');
    expect(noneOverride.templateId).toBeNull();
    expect(noneOverride.isTemplateOverride).toBe(true);
    expect(scheduleStore.resolvedTemplateForDate('2026-06-08')).toEqual({
      template: null,
      source: 'override',
      weekday: 1,
    });

    const overrideLog = await scheduleStore.setDateTemplateOverride(
      '2026-06-08',
      altTpl.id,
      '2026-06-08T08:05:00.000Z',
    );
    expect(overrideLog.id).toBe('daily-2026-06-08');
    expect(overrideLog.templateId).toBe(altTpl.id);
    expect(scheduleStore.resolvedTemplateForDate('2026-06-08')).toEqual({
      template: altTpl,
      source: 'override',
      weekday: 1,
    });

    const cleared = await scheduleStore.clearDateTemplateOverride(
      '2026-06-08',
      '2026-06-08T08:10:00.000Z',
    );
    expect(cleared?.isTemplateOverride).toBe(false);
    expect(cleared?.templateId).toBeNull();
    expect(scheduleStore.resolvedTemplateForDate('2026-06-08').source).toBe('weekday-default');

    // No-op when clearing a date with no DailyLog
    expect(await scheduleStore.clearDateTemplateOverride('2026-06-09')).toBeNull();
  });

  it('stampTemplateForDate tombstones prior planned blocks while preserving done and skipped blocks', async () => {
    const templatesStore = useTemplatesStore();
    const scheduleStore = useScheduleStore();

    // 2026-06-08 is Monday (weekday 1)
    await templatesStore.createTemplate(
      {
        name: 'Workday',
        weekdays: [1],
        slots: [
          {
            id: 'slot-1',
            label: 'Deep Work',
            role: 'project',
            strictness: 'fixed',
            startMinute: 540,
            endMinute: 660,
            taskId: null,
            projectId: null,
            statProfile: createStatVector({ analytical: -3 }),
          },
          {
            id: 'slot-2',
            label: 'Sleep',
            role: 'rest',
            strictness: 'fixed',
            startMinute: 1380,
            endMinute: 420,
            taskId: null,
            projectId: null,
            statProfile: createStatVector({ analytical: 2 }),
          },
        ],
      },
      '2026-06-08T07:00:00.000Z',
    );

    const oldPlanned = makeTimeBlock('old-planned', '2026-06-08', 480, 540, 'planned');
    const keptDone = makeTimeBlock('kept-done', '2026-06-08', 420, 480, 'done');
    const keptSkipped = makeTimeBlock('kept-skipped', '2026-06-08', 700, 760, 'skipped');
    await saveLocalRecord('timeBlocks', oldPlanned, database);
    await saveLocalRecord('timeBlocks', keptDone, database);
    await saveLocalRecord('timeBlocks', keptSkipped, database);
    await scheduleStore.hydrate();

    const stamped = await scheduleStore.stampTemplateForDate(
      '2026-06-08',
      '2026-06-08T09:00:00.000Z',
    );
    expect(stamped).toHaveLength(2);
    expect(stamped.map((b) => b.label)).toEqual(['Deep Work', 'Sleep']);

    const dbOldPlanned = await database.timeBlocks.get('old-planned');
    const dbKeptDone = await database.timeBlocks.get('kept-done');
    const dbKeptSkipped = await database.timeBlocks.get('kept-skipped');
    expect(dbOldPlanned?.deletedAt).toBe('2026-06-08T09:00:00.000Z');
    expect(dbKeptDone?.deletedAt).toBeNull();
    expect(dbKeptSkipped?.deletedAt).toBeNull();

    const visibleForDay = scheduleStore.blocksForDate('2026-06-08');
    expect(visibleForDay.map((b) => b.label)).toEqual([
      'Block kept-done',
      'Deep Work',
      'Block kept-skipped',
      'Sleep',
    ]);

    const dirty = await getDirtyKeys(database);
    expect(dirty['timeBlocks:old-planned']).toBe('2026-06-08T09:00:00.000Z');
    for (const block of stamped) {
      expect(dirty[`timeBlocks:${block.id}`]).toBe('2026-06-08T09:00:00.000Z');
    }
  });
});
