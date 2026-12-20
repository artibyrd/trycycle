import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import {
  MINUTES_PER_DAY,
  addDaysToIsoDate,
  createStatLevels,
  createStatVector,
  durationMinutes,
  getWeekdayForIsoDate,
  resolveComparisonRing,
  resolveTemplateForDate,
  simulateDayStats,
  stampTemplateToBlocks,
  type BlockRole,
  type BlockStatus,
  type ComparisonRingPreset,
  type DailyLog,
  type DaySimulationResult,
  type DonutLens,
  type Project,
  type ResolvedComparisonRing,
  type ResolvedDayTemplate,
  type StatLevels,
  type StatVector,
  type Strictness,
  type Task,
  type TimeBlock,
} from '@trycycle/shared';
import { db, saveLocalRecord, tombstoneLocalRecord, type TrycycleWebDB } from '@/db/dexie';
import { useSyncStore } from '@/stores/sync';
import { useTemplatesStore } from '@/stores/templates';

export interface CreateTimeBlockInput {
  date: string;
  label: string;
  role: BlockRole;
  strictness: Strictness;
  startMinute: number;
  endMinute: number;
  status?: BlockStatus;
  taskId?: string | null;
  projectId?: string | null;
  statProfile?: Partial<StatVector>;
}

export interface UpdateTimeBlockPatch {
  label?: string;
  role?: BlockRole;
  strictness?: Strictness;
  startMinute?: number;
  endMinute?: number;
  status?: BlockStatus;
  taskId?: string | null;
  projectId?: string | null;
  statProfile?: StatVector;
}

export interface DailyLogPatch {
  templateId?: string | null;
  isTemplateOverride?: boolean;
  morningStats?: Partial<StatLevels>;
  morningCheckedIn?: boolean;
  eveningReconciled?: boolean;
  endingStats?: Partial<StatLevels> | null;
  morningPlanSnapshot?: TimeBlock[] | null;
}

export interface TimeBlockBatchInput {
  create?: readonly CreateTimeBlockInput[];
  deleteIds?: readonly string[];
}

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

function normalizeOptionalId(id: string | null | undefined): string | null {
  if (typeof id !== 'string') {
    return null;
  }
  const trimmed = id.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function assertValidSpan(startMinute: number, endMinute: number): void {
  const validStart =
    Number.isInteger(startMinute) && startMinute >= 0 && startMinute <= MINUTES_PER_DAY - 1;
  const validEnd = Number.isInteger(endMinute) && endMinute >= 0 && endMinute <= MINUTES_PER_DAY;
  if (!validStart || !validEnd) {
    throw new Error(`Invalid TimeBlock range: ${startMinute}..${endMinute}`);
  }
  if (durationMinutes(startMinute, endMinute) <= 0) {
    throw new Error('TimeBlock must have positive duration.');
  }
}

function sortTimeBlocks(list: readonly TimeBlock[]): TimeBlock[] {
  return list
    .slice()
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) || a.startMinute - b.startMinute || a.id.localeCompare(b.id),
    );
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
  const selectedDate = ref<string>(formatLocalIsoDate());
  const activeLens = ref<DonutLens>('hybrid');
  const hydrated = ref(false);

  let activeDb: TrycycleWebDB = db;

  function configure(database: TrycycleWebDB): void {
    activeDb = database;
  }

  const visibleDailyLogs = computed(() => dailyLogs.value.filter((log) => log.deletedAt === null));

  const visibleTimeBlocks = computed(() =>
    timeBlocks.value.filter((block) => block.deletedAt === null),
  );

  const activeDateOverrides = computed<DailyLog[]>(() => {
    const byDate = new Map<string, DailyLog>();
    for (const log of visibleDailyLogs.value) {
      const existing = byDate.get(log.date);
      if (
        !existing ||
        log.updatedAt > existing.updatedAt ||
        (log.updatedAt === existing.updatedAt && log.id > existing.id)
      ) {
        byDate.set(log.date, log);
      }
    }
    return Array.from(byDate.values())
      .filter((log) => log.isTemplateOverride)
      .sort((a, b) => a.date.localeCompare(b.date));
  });

  function setSelectedDate(dateStr: string): void {
    getWeekdayForIsoDate(dateStr);
    selectedDate.value = dateStr;
  }

  function shiftSelectedDate(deltaDays: number): void {
    selectedDate.value = addDaysToIsoDate(selectedDate.value, deltaDays);
  }

  function setActiveLens(lens: DonutLens): void {
    activeLens.value = lens;
  }

  async function hydrate(): Promise<void> {
    const [allLogs, allBlocks] = await Promise.all([
      activeDb.dailyLogs.toArray(),
      activeDb.timeBlocks.toArray(),
    ]);
    dailyLogs.value = allLogs
      .filter((l) => l.deletedAt === null)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || b.id.localeCompare(a.id));
    timeBlocks.value = sortTimeBlocks(allBlocks.filter((b) => b.deletedAt === null));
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

  function daySimulationForDate(dateStr: string): DaySimulationResult {
    const log = getDailyLog(dateStr);
    const morningStats = log?.morningStats ?? createStatLevels(100);
    return simulateDayStats(morningStats, blocksForDate(dateStr));
  }

  function comparisonRingForDate(
    preset: ComparisonRingPreset,
    dateStr: string,
  ): ResolvedComparisonRing {
    const templatesStore = useTemplatesStore();
    return resolveComparisonRing(preset, dateStr, {
      timeBlocks: visibleTimeBlocks.value,
      dailyLogs: visibleDailyLogs.value,
      templates: templatesStore.visibleTemplates,
    });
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

  function upsertTimeBlockInMemory(block: TimeBlock): void {
    const exists = timeBlocks.value.some((item) => item.id === block.id);
    const next = exists
      ? timeBlocks.value.map((item) => (item.id === block.id ? block : item))
      : [...timeBlocks.value, block];
    timeBlocks.value = sortTimeBlocks(next);
  }

  async function notifySync(): Promise<void> {
    const syncStore = useSyncStore();
    await syncStore.refreshMeta();
    syncStore.scheduleBackgroundSync();
  }

  async function setDateTemplateOverride(
    dateStr: string,
    templateId: string | null,
    nowIso: string = new Date().toISOString(),
  ): Promise<DailyLog> {
    getWeekdayForIsoDate(dateStr);

    const normalizedTemplateId = normalizeOptionalId(templateId);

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
    await notifySync();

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
    await notifySync();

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

    timeBlocks.value = sortTimeBlocks([
      ...timeBlocks.value.filter((block) => !tombstonedIds.has(block.id)),
      ...stamped,
    ]);

    await notifySync();

    return stamped;
  }

  async function createBlock(
    input: CreateTimeBlockInput,
    nowIso: string = new Date().toISOString(),
  ): Promise<TimeBlock> {
    getWeekdayForIsoDate(input.date);
    const trimmedLabel = input.label.trim();
    if (!trimmedLabel) {
      throw new Error('TimeBlock label is required.');
    }
    assertValidSpan(input.startMinute, input.endMinute);

    const block: TimeBlock = {
      id: generateUuid(),
      date: input.date,
      label: trimmedLabel,
      role: input.role,
      strictness: input.strictness,
      startMinute: input.startMinute,
      endMinute: input.endMinute,
      status: input.status ?? 'planned',
      taskId: normalizeOptionalId(input.taskId),
      projectId: normalizeOptionalId(input.projectId),
      statProfile: createStatVector(input.statProfile),
      updatedAt: nowIso,
      deletedAt: null,
    };

    await saveLocalRecord('timeBlocks', block, activeDb);
    upsertTimeBlockInMemory(block);
    await notifySync();

    return block;
  }

  async function updateBlock(
    id: string,
    patch: UpdateTimeBlockPatch,
    nowIso: string = new Date().toISOString(),
  ): Promise<TimeBlock> {
    const existing =
      (await activeDb.timeBlocks.get(id)) ?? timeBlocks.value.find((b) => b.id === id);
    if (!existing || existing.deletedAt !== null) {
      throw new Error(`TimeBlock not found: ${id}`);
    }

    const nextLabel = patch.label !== undefined ? patch.label.trim() : existing.label;
    if (!nextLabel) {
      throw new Error('TimeBlock label is required.');
    }

    const nextStart = patch.startMinute ?? existing.startMinute;
    const nextEnd = patch.endMinute ?? existing.endMinute;
    assertValidSpan(nextStart, nextEnd);

    const updated: TimeBlock = {
      ...existing,
      label: nextLabel,
      role: patch.role ?? existing.role,
      strictness: patch.strictness ?? existing.strictness,
      startMinute: nextStart,
      endMinute: nextEnd,
      status: patch.status ?? existing.status,
      taskId: patch.taskId !== undefined ? normalizeOptionalId(patch.taskId) : existing.taskId,
      projectId:
        patch.projectId !== undefined ? normalizeOptionalId(patch.projectId) : existing.projectId,
      statProfile:
        patch.statProfile !== undefined
          ? createStatVector(patch.statProfile)
          : { ...existing.statProfile },
      updatedAt: nowIso,
      deletedAt: null,
    };

    await saveLocalRecord('timeBlocks', updated, activeDb);
    upsertTimeBlockInMemory(updated);
    await notifySync();

    return updated;
  }

  async function moveOrResizeBlock(
    id: string,
    nextStartMinute: number,
    nextEndMinute: number,
    nowIso: string = new Date().toISOString(),
  ): Promise<TimeBlock> {
    return updateBlock(id, { startMinute: nextStartMinute, endMinute: nextEndMinute }, nowIso);
  }

  async function setBlockStatus(
    id: string,
    status: BlockStatus,
    nowIso: string = new Date().toISOString(),
  ): Promise<TimeBlock> {
    return updateBlock(id, { status }, nowIso);
  }

  async function deleteBlock(id: string, nowIso: string = new Date().toISOString()): Promise<void> {
    await tombstoneLocalRecord('timeBlocks', id, nowIso, activeDb);
    timeBlocks.value = timeBlocks.value.filter((block) => block.id !== id);
    await notifySync();
  }

  async function swapBlockWithTask(
    blockId: string,
    task: Task,
    project: Project,
    nowIso: string = new Date().toISOString(),
  ): Promise<TimeBlock> {
    return updateBlock(
      blockId,
      {
        label: task.title,
        role: project.kind === 'recurring' ? 'routine' : 'project',
        taskId: task.id,
        projectId: project.id,
        statProfile: createStatVector(task.statProfile),
        status: 'planned',
      },
      nowIso,
    );
  }

  function cloneSnapshotBlocks(blocks: readonly TimeBlock[] | null): TimeBlock[] | null {
    if (blocks === null) return null;
    return blocks.map((b) => ({ ...b, statProfile: createStatVector(b.statProfile) }));
  }

  async function upsertDailyLogPatch(
    dateStr: string,
    patch: DailyLogPatch,
    nowIso: string = new Date().toISOString(),
  ): Promise<DailyLog> {
    getWeekdayForIsoDate(dateStr);

    const existing = await findExistingDailyLog(dateStr);
    const nextLog: DailyLog = {
      id: existing?.id ?? `daily-${dateStr}`,
      date: dateStr,
      templateId:
        patch.templateId !== undefined
          ? normalizeOptionalId(patch.templateId)
          : (existing?.templateId ?? null),
      isTemplateOverride: patch.isTemplateOverride ?? existing?.isTemplateOverride ?? false,
      morningStats: createStatLevels(patch.morningStats ?? existing?.morningStats ?? 100),
      morningCheckedIn: patch.morningCheckedIn ?? existing?.morningCheckedIn ?? false,
      eveningReconciled: patch.eveningReconciled ?? existing?.eveningReconciled ?? false,
      endingStats:
        patch.endingStats !== undefined
          ? patch.endingStats !== null
            ? createStatLevels(patch.endingStats)
            : null
          : existing?.endingStats
            ? createStatLevels(existing.endingStats)
            : null,
      morningPlanSnapshot:
        patch.morningPlanSnapshot !== undefined
          ? cloneSnapshotBlocks(patch.morningPlanSnapshot)
          : cloneSnapshotBlocks(existing?.morningPlanSnapshot ?? null),
      updatedAt: nowIso,
      deletedAt: null,
    };

    await saveLocalRecord('dailyLogs', nextLog, activeDb);
    upsertDailyLogInMemory(nextLog);
    await notifySync();

    return nextLog;
  }

  async function applyBlockBatch(
    batch: TimeBlockBatchInput,
    nowIso: string = new Date().toISOString(),
  ): Promise<TimeBlock[]> {
    const deleteIds = batch.deleteIds ?? [];
    const createInputs = batch.create ?? [];

    // Validate all inputs upfront before mutating IndexedDB so a bad record never leaves orphan tombstones.
    const preparedBlocks: TimeBlock[] = createInputs.map((input) => {
      getWeekdayForIsoDate(input.date);
      const trimmedLabel = input.label.trim();
      if (!trimmedLabel) {
        throw new Error('TimeBlock label is required.');
      }
      assertValidSpan(input.startMinute, input.endMinute);

      return {
        id: generateUuid(),
        date: input.date,
        label: trimmedLabel,
        role: input.role,
        strictness: input.strictness,
        startMinute: input.startMinute,
        endMinute: input.endMinute,
        status: input.status ?? 'planned',
        taskId: normalizeOptionalId(input.taskId),
        projectId: normalizeOptionalId(input.projectId),
        statProfile: createStatVector(input.statProfile),
        updatedAt: nowIso,
        deletedAt: null,
      };
    });

    const deletedSet = new Set<string>();
    for (const id of deleteIds) {
      await tombstoneLocalRecord('timeBlocks', id, nowIso, activeDb);
      deletedSet.add(id);
    }

    for (const block of preparedBlocks) {
      await saveLocalRecord('timeBlocks', block, activeDb);
    }

    timeBlocks.value = sortTimeBlocks([
      ...timeBlocks.value.filter((block) => !deletedSet.has(block.id)),
      ...preparedBlocks,
    ]);

    await notifySync();
    return preparedBlocks;
  }

  async function saveMorningPlanSnapshot(
    dateStr: string,
    nowIso: string = new Date().toISOString(),
  ): Promise<DailyLog> {
    return upsertDailyLogPatch(dateStr, { morningPlanSnapshot: blocksForDate(dateStr) }, nowIso);
  }

  async function clearDay(
    dateStr: string,
    nowIso: string = new Date().toISOString(),
  ): Promise<number> {
    getWeekdayForIsoDate(dateStr);

    const existingBlocks = await activeDb.timeBlocks.where('date').equals(dateStr).toArray();
    const tombstonedIds = new Set<string>();
    for (const block of existingBlocks) {
      if (block.deletedAt === null) {
        await tombstoneLocalRecord('timeBlocks', block.id, nowIso, activeDb);
        tombstonedIds.add(block.id);
      }
    }

    timeBlocks.value = timeBlocks.value.filter((block) => !tombstonedIds.has(block.id));

    const existingLog = await findExistingDailyLog(dateStr);
    if (existingLog) {
      const resetLog: DailyLog = {
        ...existingLog,
        morningStats: createStatLevels(existingLog.morningStats),
        morningCheckedIn: false,
        eveningReconciled: false,
        endingStats: null,
        morningPlanSnapshot: null,
        updatedAt: nowIso,
        deletedAt: null,
      };
      await saveLocalRecord('dailyLogs', resetLog, activeDb);
      upsertDailyLogInMemory(resetLog);
    }

    await notifySync();
    return tombstonedIds.size;
  }

  return {
    dailyLogs,
    timeBlocks,
    selectedDate,
    activeLens,
    hydrated,
    visibleDailyLogs,
    visibleTimeBlocks,
    activeDateOverrides,
    configure,
    hydrate,
    setSelectedDate,
    shiftSelectedDate,
    setActiveLens,
    getDailyLog,
    blocksForDate,
    resolvedTemplateForDate,
    daySimulationForDate,
    comparisonRingForDate,
    setDateTemplateOverride,
    clearDateTemplateOverride,
    stampTemplateForDate,
    createBlock,
    updateBlock,
    moveOrResizeBlock,
    setBlockStatus,
    deleteBlock,
    swapBlockWithTask,
    upsertDailyLogPatch,
    applyBlockBatch,
    saveMorningPlanSnapshot,
    clearDay,
  };
});
