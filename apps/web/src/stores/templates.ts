import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import {
  type DayTemplate,
  type SlotValidationIssue,
  type TemplateSlot,
  createStarterTemplates,
  reconcileWeekdayAssignments,
  validateTemplateSlots,
} from '@trycycle/shared';
import { db, saveLocalRecord, tombstoneLocalRecord, type TrycycleWebDB } from '@/db/dexie';
import { useSyncStore } from '@/stores/sync';

export interface CreateTemplateInput {
  name: string;
  weekdays?: number[];
  slots?: TemplateSlot[];
}

export type UpdateTemplateInput = Partial<Pick<DayTemplate, 'name' | 'weekdays' | 'slots'>>;

export class TemplateValidationError extends Error {
  readonly issues: SlotValidationIssue[];

  constructor(issues: SlotValidationIssue[]) {
    super(issues.map((issue) => issue.message).join('; ') || 'Invalid template slots');
    this.name = 'TemplateValidationError';
    this.issues = issues;
  }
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
  return id.trim().length > 0 ? id : null;
}

function cloneSlots(slots: readonly TemplateSlot[]): TemplateSlot[] {
  return slots.map((slot) => ({
    ...slot,
    taskId: normalizeOptionalId(slot.taskId),
    projectId: normalizeOptionalId(slot.projectId),
    statProfile: { ...slot.statProfile },
  }));
}

function sortTemplates(list: readonly DayTemplate[]): DayTemplate[] {
  return [...list].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

export const useTemplatesStore = defineStore('templates', () => {
  const templates = ref<DayTemplate[]>([]);
  const hydrated = ref(false);

  let activeDb: TrycycleWebDB = db;

  function configure(database: TrycycleWebDB): void {
    activeDb = database;
  }

  const visibleTemplates = computed(() =>
    sortTemplates(templates.value.filter((template) => template.deletedAt === null)),
  );

  async function hydrate(): Promise<void> {
    const allTemplates = await activeDb.dayTemplates.toArray();
    templates.value = sortTemplates(allTemplates.filter((t) => t.deletedAt === null));
    hydrated.value = true;
  }

  async function createTemplate(
    input: CreateTemplateInput,
    nowIso: string = new Date().toISOString(),
  ): Promise<DayTemplate> {
    const normalizedSlots = cloneSlots(input.slots ?? []);
    const issues = validateTemplateSlots(normalizedSlots);
    if (issues.length > 0) {
      throw new TemplateValidationError(issues);
    }

    const id = generateUuid();
    const draft: DayTemplate = {
      id,
      name: input.name.trim(),
      weekdays: [],
      slots: normalizedSlots,
      updatedAt: nowIso,
      deletedAt: null,
    };

    const existingLive = (await activeDb.dayTemplates.toArray()).filter(
      (t) => t.deletedAt === null,
    );
    const reconciled = reconcileWeekdayAssignments(
      [...existingLive, draft],
      id,
      input.weekdays ?? [],
      nowIso,
    );

    const existingById = new Map(existingLive.map((t) => [t.id, t]));
    let created: DayTemplate = draft;

    for (const item of reconciled) {
      if (item.id === id) {
        created = item;
        continue;
      }
      const prev = existingById.get(item.id);
      if (prev && prev !== item) {
        await saveLocalRecord('dayTemplates', item, activeDb);
      }
    }

    await saveLocalRecord('dayTemplates', created, activeDb);
    templates.value = sortTemplates(reconciled);

    const syncStore = useSyncStore();
    await syncStore.refreshMeta();
    syncStore.scheduleBackgroundSync();

    return created;
  }

  async function updateTemplate(
    id: string,
    patch: UpdateTemplateInput,
    nowIso: string = new Date().toISOString(),
  ): Promise<DayTemplate | null> {
    const existing = await activeDb.dayTemplates.get(id);
    if (!existing || existing.deletedAt !== null) {
      return null;
    }

    const nextSlots = patch.slots !== undefined ? cloneSlots(patch.slots) : existing.slots;
    if (patch.slots !== undefined) {
      const issues = validateTemplateSlots(nextSlots);
      if (issues.length > 0) {
        throw new TemplateValidationError(issues);
      }
    }

    const candidate: DayTemplate = {
      ...existing,
      name: patch.name !== undefined ? patch.name.trim() : existing.name,
      slots: nextSlots,
      updatedAt: nowIso,
    };

    if (patch.weekdays !== undefined) {
      const existingLive = (await activeDb.dayTemplates.toArray()).filter(
        (t) => t.deletedAt === null,
      );
      const beforeById = new Map(existingLive.map((t) => [t.id, t]));
      const withCandidate = existingLive.map((t) => (t.id === id ? candidate : t));
      const reconciled = reconcileWeekdayAssignments(withCandidate, id, patch.weekdays, nowIso);

      let updatedTarget = candidate;
      for (const item of reconciled) {
        if (item.id === id) {
          updatedTarget = item;
          await saveLocalRecord('dayTemplates', item, activeDb);
        } else {
          const prev = beforeById.get(item.id);
          if (prev && prev !== item) {
            await saveLocalRecord('dayTemplates', item, activeDb);
          }
        }
      }

      templates.value = sortTemplates(reconciled);

      const syncStore = useSyncStore();
      await syncStore.refreshMeta();
      syncStore.scheduleBackgroundSync();

      return updatedTarget;
    }

    await saveLocalRecord('dayTemplates', candidate, activeDb);
    const hasInMemory = templates.value.some((t) => t.id === id);
    templates.value = sortTemplates(
      hasInMemory
        ? templates.value.map((item) => (item.id === id ? candidate : item))
        : [...templates.value, candidate],
    );

    const syncStore = useSyncStore();
    await syncStore.refreshMeta();
    syncStore.scheduleBackgroundSync();

    return candidate;
  }

  async function duplicateTemplate(
    id: string,
    nowIso: string = new Date().toISOString(),
  ): Promise<DayTemplate | null> {
    const existing = await activeDb.dayTemplates.get(id);
    if (!existing || existing.deletedAt !== null) {
      return null;
    }

    const copy: DayTemplate = {
      id: generateUuid(),
      name: `${existing.name} (Copy)`,
      weekdays: [],
      slots: existing.slots.map((slot) => ({
        ...slot,
        id: generateUuid(),
        taskId: normalizeOptionalId(slot.taskId),
        projectId: normalizeOptionalId(slot.projectId),
        statProfile: { ...slot.statProfile },
      })),
      updatedAt: nowIso,
      deletedAt: null,
    };

    await saveLocalRecord('dayTemplates', copy, activeDb);
    templates.value = sortTemplates([...templates.value, copy]);

    const syncStore = useSyncStore();
    await syncStore.refreshMeta();
    syncStore.scheduleBackgroundSync();

    return copy;
  }

  async function deleteTemplate(
    id: string,
    nowIso: string = new Date().toISOString(),
  ): Promise<void> {
    await tombstoneLocalRecord('dayTemplates', id, nowIso, activeDb);
    templates.value = templates.value.filter((item) => item.id !== id);

    const syncStore = useSyncStore();
    await syncStore.refreshMeta();
    syncStore.scheduleBackgroundSync();
  }

  async function createStarterSet(
    nowIso: string = new Date().toISOString(),
  ): Promise<DayTemplate[]> {
    const starters = createStarterTemplates(nowIso, generateUuid);
    const existingLive = (await activeDb.dayTemplates.toArray()).filter(
      (t) => t.deletedAt === null,
    );
    const originalById = new Map(existingLive.map((t) => [t.id, t]));

    let currentList: DayTemplate[] = [...existingLive, ...starters];
    for (const starter of starters) {
      if (starter.weekdays.length > 0) {
        currentList = reconcileWeekdayAssignments(
          currentList,
          starter.id,
          starter.weekdays,
          nowIso,
        );
      }
    }

    const starterIds = new Set(starters.map((s) => s.id));
    for (const item of currentList) {
      if (starterIds.has(item.id)) {
        continue;
      }
      const prev = originalById.get(item.id);
      if (prev && prev !== item) {
        await saveLocalRecord('dayTemplates', item, activeDb);
      }
    }

    const createdStarters: DayTemplate[] = [];
    for (const item of currentList) {
      if (starterIds.has(item.id)) {
        await saveLocalRecord('dayTemplates', item, activeDb);
        createdStarters.push(item);
      }
    }

    templates.value = sortTemplates(currentList);

    const syncStore = useSyncStore();
    await syncStore.refreshMeta();
    syncStore.scheduleBackgroundSync();

    return createdStarters;
  }

  return {
    templates,
    hydrated,
    visibleTemplates,
    configure,
    hydrate,
    createTemplate,
    updateTemplate,
    duplicateTemplate,
    deleteTemplate,
    createStarterSet,
  };
});
