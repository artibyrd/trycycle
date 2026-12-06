import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import {
  type Project,
  type ProjectKind,
  type ProjectStatus,
  type RecurrenceCadence,
  type StatVector,
  type Task,
  type TaskSize,
  createStatVector,
} from '@trycycle/shared';
import { db, saveLocalRecord, tombstoneLocalRecord } from '@/db/dexie';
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

function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `local-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export const useProjectsStore = defineStore('projects', () => {
  const projects = ref<Project[]>([]);
  const tasks = ref<Task[]>([]);
  const hydrated = ref(false);

  const activeProjects = computed(() =>
    projects.value.filter((project) => project.status === 'active' && project.deletedAt === null),
  );

  const visibleProjects = computed(() =>
    projects.value.filter((project) => project.deletedAt === null),
  );

  const visibleTasks = computed(() => tasks.value.filter((task) => task.deletedAt === null));

  async function hydrate(): Promise<void> {
    const [allProjects, allTasks] = await Promise.all([db.projects.toArray(), db.tasks.toArray()]);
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

    await saveLocalRecord('projects', project, db);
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
    const existing = await db.projects.get(id);
    if (!existing || existing.deletedAt !== null) {
      return null;
    }

    const updated: Project = {
      ...existing,
      ...patch,
      updatedAt: nowIso,
    };

    await saveLocalRecord('projects', updated, db);
    projects.value = projects.value.map((item) => (item.id === id ? updated : item));

    const syncStore = useSyncStore();
    await syncStore.refreshMeta();
    syncStore.scheduleBackgroundSync();

    return updated;
  }

  async function deleteProject(
    id: string,
    nowIso: string = new Date().toISOString(),
  ): Promise<void> {
    await tombstoneLocalRecord('projects', id, nowIso, db);
    projects.value = projects.value.filter((item) => item.id !== id);

    // Also tombstone child tasks belonging to the deleted project.
    const childTasks = await db.tasks.where('projectId').equals(id).toArray();
    for (const child of childTasks) {
      if (child.deletedAt === null) {
        await tombstoneLocalRecord('tasks', child.id, nowIso, db);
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
    const task: Task = {
      id: generateUuid(),
      projectId: input.projectId,
      title: input.title.trim(),
      notes: input.notes?.trim() ?? '',
      leftOffNote: input.leftOffNote?.trim() ?? '',
      size: input.size ?? 'M',
      statProfile: createStatVector(input.statProfile),
      prerequisites: input.prerequisites ?? [],
      done: false,
      recurrenceCadence: input.recurrenceCadence ?? null,
      customCadenceDays: input.customCadenceDays ?? null,
      createdAt: nowIso,
      updatedAt: nowIso,
      deletedAt: null,
    };

    await saveLocalRecord('tasks', task, db);
    tasks.value = [task, ...tasks.value];

    const syncStore = useSyncStore();
    await syncStore.refreshMeta();
    syncStore.scheduleBackgroundSync();

    return task;
  }

  async function toggleTaskDone(
    id: string,
    nowIso: string = new Date().toISOString(),
  ): Promise<Task | null> {
    const existing = await db.tasks.get(id);
    if (!existing || existing.deletedAt !== null) {
      return null;
    }

    const updated: Task = {
      ...existing,
      done: !existing.done,
      updatedAt: nowIso,
    };

    await saveLocalRecord('tasks', updated, db);
    tasks.value = tasks.value.map((item) => (item.id === id ? updated : item));

    const syncStore = useSyncStore();
    await syncStore.refreshMeta();
    syncStore.scheduleBackgroundSync();

    return updated;
  }

  async function deleteTask(id: string, nowIso: string = new Date().toISOString()): Promise<void> {
    await tombstoneLocalRecord('tasks', id, nowIso, db);
    tasks.value = tasks.value.filter((item) => item.id !== id);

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
    hydrate,
    createProject,
    updateProject,
    deleteProject,
    createTask,
    toggleTaskDone,
    deleteTask,
    tasksForProject,
  };
});
