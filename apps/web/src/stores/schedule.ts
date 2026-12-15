import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import {
  type DailyLog,
  type ResolvedDayTemplate,
  type TimeBlock,
  createStatLevels,
  getWeekdayForIsoDate,
  resolveTemplateForDate,
  stampTemplateToBlocks,
} from '@trycycle/shared';
import { db, saveLocalRecord, tombstoneLocalRecord, type TrycycleWebDB } from '@/db/dexie';
import { useSyncStore } from '@/stores/sync';
import { useTemplatesStore } from '@/stores/templates';

export function formatLocalIsoDate(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `local-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function pickLatestDailyLog(logs: readonly DailyLog[], dateStr: string): DailyLog | null {
  let best: DailyLog | null = null;
  for (const log of logs) {
    if (log.deletedAt !== null || log.date !== dateStr) {
      continue;
    }
    if (
      best === null ||
      log.updatedAt > best.updatedAt ||
      (log.updatedAt === best.updatedAt && log.id > best.id)
    ) {
      best = log;
    }
  }
  return best;
}

export const useScheduleStore = defineStore('schedule', () => {
  const dailyLogs = ref<DailyLog[]>([]);
  const timeBlocks = ref<TimeBlock[]>([]);
  const hydrated = ref(false);

  let activeDb: TrycycleWebDB = db;

  function configure(database: TrycycleWebDB): void {
    activeDb = database;
  }

  const visibleDailyLogs = computed(() => dailyLogs.value.filter((log) => log.deletedAt === null));

  const visibleTimeBlocks = computed(() =>
    timeBlocks.value.filter((block) => block.deletedAt === null),
  );

  async function hydrate(): Promise<void> {
    const [allLogs, allBlocks] = await Promise.all([
      activeDb.dailyLogs.toArray(),
      activeDb.timeBlocks.toArray(),
    ]);
    dailyLogs.value = allLogs
      .filter((l) => l.deletedAt === null)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || b.id.localeCompare(a.id));
    timeBlocks.value = allBlocks
      .filter((b) => b.deletedAt === null)
      .sort(
        (a, b) =>
          a.date.localeCompare(b.date) || a.startMinute - b.startMinute || a.id.localeCompare(b.id),
      );
    hydrated.value = true;
  }

  function getDailyLog(dateStr: string): DailyLog | null {
    return pickLatestDailyLog(visibleDailyLogs.value, dateStr);
  }

  function blocksForDate(dateStr: string): TimeBlock[] {
    return visibleTimeBlocks.value
      .filter((block) => block.date === dateStr)
      .sort((a, b) => a.startMinute - b.startMinute || a.id.localeCompare(b.id));
  }

  function resolvedTemplateForDate(dateStr: string): ResolvedDayTemplate {
    const templatesStore = useTemplatesStore();
    return resolveTemplateForDate(templatesStore.visibleTemplates, getDailyLog(dateStr), dateStr);
  }

  async function findExistingDailyLog(dateStr: string): Promise<DailyLog | null> {
    const dbLogs = await activeDb.dailyLogs.where('date').equals(dateStr).toArray();
    return pickLatestDailyLog(dbLogs, dateStr);
  }

  function upsertDailyLogInMemory(log: DailyLog): void {
    const exists = dailyLogs.value.some((item) => item.id === log.id);
    dailyLogs.value = exists
      ? dailyLogs.value.map((item) => (item.id === log.id ? log : item))
      : [log, ...dailyLogs.value];
  }

  async function setDateTemplateOverride(
    dateStr: string,
    templateId: string | null,
    nowIso: string = new Date().toISOString(),
  ): Promise<DailyLog> {
    getWeekdayForIsoDate(dateStr);

    const normalizedTemplateId =
      templateId !== null && templateId.trim().length > 0 ? templateId : null;

    const existing = await findExistingDailyLog(dateStr);
    const nextLog: DailyLog = existing
      ? {
          ...existing,
          templateId: normalizedTemplateId,
          isTemplateOverride: true,
          updatedAt: nowIso,
          deletedAt: null,
        }
      : {
          id: `daily-${dateStr}`,
          date: dateStr,
          templateId: normalizedTemplateId,
          isTemplateOverride: true,
          morningStats: createStatLevels(100),
          morningCheckedIn: false,
          eveningReconciled: false,
          endingStats: null,
          morningPlanSnapshot: null,
          updatedAt: nowIso,
          deletedAt: null,
        };

    await saveLocalRecord('dailyLogs', nextLog, activeDb);
    upsertDailyLogInMemory(nextLog);

    const syncStore = useSyncStore();
    await syncStore.refreshMeta();
    syncStore.scheduleBackgroundSync();

    return nextLog;
  }

  async function clearDateTemplateOverride(
    dateStr: string,
    nowIso: string = new Date().toISOString(),
  ): Promise<DailyLog | null> {
    getWeekdayForIsoDate(dateStr);

    const existing = await findExistingDailyLog(dateStr);
    if (!existing) {
      return null;
    }

    const updated: DailyLog = {
      ...existing,
      templateId: null,
      isTemplateOverride: false,
      updatedAt: nowIso,
    };

    await saveLocalRecord('dailyLogs', updated, activeDb);
    upsertDailyLogInMemory(updated);

    const syncStore = useSyncStore();
    await syncStore.refreshMeta();
    syncStore.scheduleBackgroundSync();

    return updated;
  }

  async function stampTemplateForDate(
    dateStr: string,
    nowIso: string = new Date().toISOString(),
  ): Promise<TimeBlock[]> {
    const resolved = resolvedTemplateForDate(dateStr);

    const existingBlocks = await activeDb.timeBlocks.where('date').equals(dateStr).toArray();
    const tombstonedIds = new Set<string>();
    for (const block of existingBlocks) {
      if (block.deletedAt === null && block.status === 'planned') {
        await tombstoneLocalRecord('timeBlocks', block.id, nowIso, activeDb);
        tombstonedIds.add(block.id);
      }
    }

    const stamped =
      resolved.template !== null
        ? stampTemplateToBlocks(resolved.template, dateStr, nowIso, generateUuid)
        : [];

    for (const block of stamped) {
      await saveLocalRecord('timeBlocks', block, activeDb);
    }

    timeBlocks.value = [
      ...timeBlocks.value.filter((block) => !tombstonedIds.has(block.id)),
      ...stamped,
    ];

    const syncStore = useSyncStore();
    await syncStore.refreshMeta();
    syncStore.scheduleBackgroundSync();

    return stamped;
  }

  return {
    dailyLogs,
    timeBlocks,
    hydrated,
    visibleDailyLogs,
    visibleTimeBlocks,
    configure,
    hydrate,
    getDailyLog,
    blocksForDate,
    resolvedTemplateForDate,
    setDateTemplateOverride,
    clearDateTemplateOverride,
    stampTemplateForDate,
  };
});
