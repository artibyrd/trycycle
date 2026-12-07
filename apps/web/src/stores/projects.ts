import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import {
  MUSCLE_GROUPS,
  type Project,
  type ProjectKind,
  type ProjectStatus,
  type RecurrenceCadence,
  type StatVector,
  type Task,
  type TaskSize,
  createStatVector,
  detectCycle,
} from '@trycycle/shared';
import { db, saveLocalRecord, tombstoneLocalRecord, type TrycycleWebDB } from '@/db/dexie';
import { useSyncStore } from '@/stores/sync';

export interface CreateProjectInput {
  title: string;
  description?: string;
  kind?: ProjectKind;
  status?: ProjectStatus;
}

export interface CreateTaskInput {
  projectId: string;
  title: string;
  notes?: string;
  leftOffNote?: string;
  size?: TaskSize;
  statProfile?: Partial<StatVector>;
  prerequisites?: string[];
  recurrenceCadence?: RecurrenceCadence | null;
  customCadenceDays?: number | null;
}

export type UpdateTaskInput = Partial<
  Pick<
    Task,
    | 'title'
    | 'notes'
    | 'leftOffNote'
    | 'size'
    | 'prerequisites'
    | 'recurrenceCadence'
    | 'customCadenceDays'
  >
> & {
  statProfile?: Partial<StatVector>;
};

export class CyclicDependencyError extends Error {
  readonly cycle: string[];

  constructor(cycle: string[]) {
    super(`Prerequisite cycle detected: ${cycle.join(' -> ')}`);
    this.name = 'CyclicDependencyError';
    this.cycle = cycle;
  }
}

function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `local-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function sanitizeStatProfile(profile: Partial<StatVector> | undefined): StatVector {
  const base = createStatVector(profile);
  const clamped = createStatVector();
  for (const muscle of MUSCLE_GROUPS) {
    const raw = base[muscle];
    if (!Number.isFinite(raw)) {
      clamped[muscle] = 0;
    } else {
      const value = Math.max(-3, Math.min(3, raw));
      clamped[muscle] = value === 0 ? 0 : value;
    }
  }
  return clamped;
}

function sanitizeCadence(
  recurrenceCadence: RecurrenceCadence | null | undefined,
  customCadenceDays: number | null | undefined,
): { recurrenceCadence: RecurrenceCadence | null; customCadenceDays: number | null } {
  const cadence = recurrenceCadence ?? null;
  if (cadence !== 'custom') {
    return {
      recurrenceCadence: cadence,
      customCadenceDays: null,
    };
  }
  const days =
    typeof customCadenceDays === 'number' && Number.isFinite(customCadenceDays)
      ? Math.max(1, Math.trunc(customCadenceDays))
      : 1;
  return {
    recurrenceCadence: 'custom',
    customCadenceDays: days,
  };
}

export const useProjectsStore = defineStore('projects', () => {
  const projects = ref<Project[]>([]);
  const tasks = ref<Task[]>([]);
  const hydrated = ref(false);

  let activeDb: TrycycleWebDB = db;

  function configure(database: TrycycleWebDB): void {
    activeDb = database;
  }

  const activeProjects = computed(() =>
    projects.value.filter((project) => project.status === 'active' && project.deletedAt === null),
  );

  const visibleProjects = computed(() =>
    projects.value.filter((project) => project.deletedAt === null),
  );

  const visibleTasks = computed(() => tasks.value.filter((task) => task.deletedAt === null));

  async function sanitizePrerequisitesAndVerifyAcyclic(
    projectId: string,
    taskId: string,
    rawPrerequisites: readonly string[],
  ): Promise<string[]> {
    const projectTasks = (
      await activeDb.tasks.where('projectId').equals(projectId).toArray()
    ).filter((t) => t.deletedAt === null);
    const sameProjectTaskIds = new Set(projectTasks.map((t) => t.id));
    const seen = new Set<string>();
    const sanitized: string[] = [];

    for (const prereqId of rawPrerequisites) {
      if (!sameProjectTaskIds.has(prereqId) || seen.has(prereqId)) {
        continue;
      }
      seen.add(prereqId);
      sanitized.push(prereqId);
    }

    const cycle = detectCycle(projectTasks, taskId, sanitized);
    if (cycle !== null) {
      throw new CyclicDependencyError(cycle);
    }

    return sanitized;
  }

  async function hydrate(): Promise<void> {
    const [allProjects, allTasks] = await Promise.all([
      activeDb.projects.toArray(),
      activeDb.tasks.toArray(),
    ]);
    projects.value = allProjects
      .filter((p) => p.deletedAt === null)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    tasks.value = allTasks
      .filter((t) => t.deletedAt === null)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    hydrated.value = true;
  }

  async function createProject(
    input: CreateProjectInput,
    nowIso: string = new Date().toISOString(),
  ): Promise<Project> {
    const project: Project = {
      id: generateUuid(),
      kind: input.kind ?? 'project',
      status: input.status ?? 'active',
      title: input.title.trim(),
      description: input.description?.trim() ?? '',
      createdAt: nowIso,
      updatedAt: nowIso,
      deletedAt: null,
    };

    await saveLocalRecord('projects', project, activeDb);
    projects.value = [project, ...projects.value];

    const syncStore = useSyncStore();
    await syncStore.refreshMeta();
    syncStore.scheduleBackgroundSync();

    return project;
  }

  async function updateProject(
    id: string,
    patch: Partial<Pick<Project, 'title' | 'description' | 'kind' | 'status'>>,
    nowIso: string = new Date().toISOString(),
  ): Promise<Project | null> {
    const existing = await activeDb.projects.get(id);
    if (!existing || existing.deletedAt !== null) {
      return null;
    }

    const updated: Project = {
      ...existing,
      ...patch,
      title: patch.title !== undefined ? patch.title.trim() : existing.title,
      description:
        patch.description !== undefined ? patch.description.trim() : existing.description,
      updatedAt: nowIso,
    };

    await saveLocalRecord('projects', updated, activeDb);
    projects.value = projects.value.map((item) => (item.id === id ? updated : item));

    if (patch.kind === 'recurring') {
      const childTasks = await activeDb.tasks.where('projectId').equals(id).toArray();
      const resetMap = new Map<string, Task>();
      for (const child of childTasks) {
        if (child.deletedAt === null && child.done) {
          const resetChild: Task = {
            ...child,
            done: false,
            updatedAt: nowIso,
          };
          await saveLocalRecord('tasks', resetChild, activeDb);
          resetMap.set(resetChild.id, resetChild);
        }
      }
      if (resetMap.size > 0) {
        tasks.value = tasks.value.map((item) => resetMap.get(item.id) ?? item);
      }
    }

    const syncStore = useSyncStore();
    await syncStore.refreshMeta();
    syncStore.scheduleBackgroundSync();

    return updated;
  }

  async function deleteProject(
    id: string,
    nowIso: string = new Date().toISOString(),
  ): Promise<void> {
    await tombstoneLocalRecord('projects', id, nowIso, activeDb);
    projects.value = projects.value.filter((item) => item.id !== id);

    // Also tombstone child tasks belonging to the deleted project.
    const childTasks = await activeDb.tasks.where('projectId').equals(id).toArray();
    for (const child of childTasks) {
      if (child.deletedAt === null) {
        await tombstoneLocalRecord('tasks', child.id, nowIso, activeDb);
      }
    }
    tasks.value = tasks.value.filter((t) => t.projectId !== id);

    const syncStore = useSyncStore();
    await syncStore.refreshMeta();
    syncStore.scheduleBackgroundSync();
  }

  async function createTask(
    input: CreateTaskInput,
    nowIso: string = new Date().toISOString(),
  ): Promise<Task> {
    const taskId = generateUuid();
    const prerequisites = await sanitizePrerequisitesAndVerifyAcyclic(
      input.projectId,
      taskId,
      input.prerequisites ?? [],
    );
    const cadence = sanitizeCadence(input.recurrenceCadence, input.customCadenceDays);

    const task: Task = {
      id: taskId,
      projectId: input.projectId,
      title: input.title.trim(),
      notes: input.notes?.trim() ?? '',
      leftOffNote: input.leftOffNote?.trim() ?? '',
      size: input.size ?? 'M',
      statProfile: sanitizeStatProfile(input.statProfile),
      prerequisites,
      done: false,
      recurrenceCadence: cadence.recurrenceCadence,
      customCadenceDays: cadence.customCadenceDays,
      createdAt: nowIso,
      updatedAt: nowIso,
      deletedAt: null,
    };

    await saveLocalRecord('tasks', task, activeDb);
    tasks.value = [task, ...tasks.value];

    const syncStore = useSyncStore();
    await syncStore.refreshMeta();
    syncStore.scheduleBackgroundSync();

    return task;
  }

  async function updateTask(
    id: string,
    patch: UpdateTaskInput,
    nowIso: string = new Date().toISOString(),
  ): Promise<Task | null> {
    const existing = await activeDb.tasks.get(id);
    if (!existing || existing.deletedAt !== null) {
      return null;
    }

    const nextStatProfile =
      patch.statProfile !== undefined
        ? sanitizeStatProfile({ ...existing.statProfile, ...patch.statProfile })
        : sanitizeStatProfile(existing.statProfile);

    const nextPrerequisites = await sanitizePrerequisitesAndVerifyAcyclic(
      existing.projectId,
      id,
      patch.prerequisites ?? existing.prerequisites,
    );

    const nextCadence = sanitizeCadence(
      patch.recurrenceCadence !== undefined ? patch.recurrenceCadence : existing.recurrenceCadence,
      patch.customCadenceDays !== undefined ? patch.customCadenceDays : existing.customCadenceDays,
    );

    const updated: Task = {
      ...existing,
      title: patch.title !== undefined ? patch.title.trim() : existing.title,
      notes: patch.notes !== undefined ? patch.notes.trim() : existing.notes,
      leftOffNote:
        patch.leftOffNote !== undefined ? patch.leftOffNote.trim() : existing.leftOffNote,
      size: patch.size ?? existing.size,
      statProfile: nextStatProfile,
      prerequisites: nextPrerequisites,
      recurrenceCadence: nextCadence.recurrenceCadence,
      customCadenceDays: nextCadence.customCadenceDays,
      updatedAt: nowIso,
    };

    await saveLocalRecord('tasks', updated, activeDb);
    tasks.value = tasks.value.map((item) => (item.id === id ? updated : item));

    const syncStore = useSyncStore();
    await syncStore.refreshMeta();
    syncStore.scheduleBackgroundSync();

    return updated;
  }

  async function toggleTaskDone(
    id: string,
    nowIso: string = new Date().toISOString(),
  ): Promise<Task | null> {
    const existing = await activeDb.tasks.get(id);
    if (!existing || existing.deletedAt !== null) {
      return null;
    }

    const parentProject = await activeDb.projects.get(existing.projectId);
    if (parentProject?.kind === 'recurring') {
      return existing;
    }

    const updated: Task = {
      ...existing,
      done: !existing.done,
      updatedAt: nowIso,
    };

    await saveLocalRecord('tasks', updated, activeDb);
    tasks.value = tasks.value.map((item) => (item.id === id ? updated : item));

    const syncStore = useSyncStore();
    await syncStore.refreshMeta();
    syncStore.scheduleBackgroundSync();

    return updated;
  }

  async function setTaskLeftOffNote(
    id: string,
    leftOffNote: string,
    nowIso: string = new Date().toISOString(),
  ): Promise<Task | null> {
    return updateTask(id, { leftOffNote }, nowIso);
  }

  async function deleteTask(id: string, nowIso: string = new Date().toISOString()): Promise<void> {
    await tombstoneLocalRecord('tasks', id, nowIso, activeDb);

    const allTasks = await activeDb.tasks.toArray();
    const updatedSiblings = new Map<string, Task>();
    for (const sibling of allTasks) {
      if (sibling.deletedAt === null && sibling.prerequisites.includes(id)) {
        const cleaned: Task = {
          ...sibling,
          prerequisites: sibling.prerequisites.filter((prereqId) => prereqId !== id),
          updatedAt: nowIso,
        };
        await saveLocalRecord('tasks', cleaned, activeDb);
        updatedSiblings.set(cleaned.id, cleaned);
      }
    }

    tasks.value = tasks.value
      .filter((item) => item.id !== id)
      .map((item) => updatedSiblings.get(item.id) ?? item);

    const syncStore = useSyncStore();
    await syncStore.refreshMeta();
    syncStore.scheduleBackgroundSync();
  }

  function tasksForProject(projectId: string): Task[] {
    return visibleTasks.value.filter((t) => t.projectId === projectId);
  }

  return {
    projects,
    tasks,
    hydrated,
    activeProjects,
    visibleProjects,
    visibleTasks,
    configure,
    hydrate,
    createProject,
    updateProject,
    deleteProject,
    createTask,
    updateTask,
    toggleTaskDone,
    setTaskLeftOffNote,
    deleteTask,
    tasksForProject,
  };
});
