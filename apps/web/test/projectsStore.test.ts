import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { createPinia, setActivePinia } from 'pinia';
import { TrycycleWebDB, getDirtyKeys } from '@/db/dexie';
import { createEmptyDeltaPayload, type SyncTransport } from '@/services/syncClient';
import { CyclicDependencyError, useProjectsStore } from '@/stores/projects';
import { useSyncStore } from '@/stores/sync';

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

describe('useProjectsStore', () => {
  let database: TrycycleWebDB;

  beforeEach(() => {
    setActivePinia(createPinia());
    database = new TrycycleWebDB(`trycycle-projects-test-${Math.random().toString(36).slice(2)}`, {
      indexedDB: new IDBFactory(),
      IDBKeyRange,
    });
    const syncStore = useSyncStore();
    syncStore.configure(database, noopTransport);
    const projectsStore = useProjectsStore();
    projectsStore.configure(database);
  });

  it('hydrates, creates, updates, and tombstones projects and child tasks using activeDb', async () => {
    const store = useProjectsStore();
    const project = await store.createProject(
      { title: '  Ship Trycycle  ', description: '  M2 work  ', kind: 'project', status: 'active' },
      '2026-06-01T10:00:00.000Z',
    );
    expect(project.title).toBe('Ship Trycycle');
    expect(project.description).toBe('M2 work');

    const task = await store.createTask(
      { projectId: project.id, title: 'Step 1', size: 'S' },
      '2026-06-01T10:01:00.000Z',
    );

    // Re-hydrate in fresh pinia instance against the same isolated database
    setActivePinia(createPinia());
    useSyncStore().configure(database, noopTransport);
    const rehydrated = useProjectsStore();
    rehydrated.configure(database);
    await rehydrated.hydrate();

    expect(rehydrated.visibleProjects).toHaveLength(1);
    expect(rehydrated.visibleTasks).toHaveLength(1);
    expect(rehydrated.tasksForProject(project.id).map((t) => t.id)).toEqual([task.id]);

    await rehydrated.deleteProject(project.id, '2026-06-01T10:05:00.000Z');
    expect(rehydrated.visibleProjects).toHaveLength(0);
    expect(rehydrated.visibleTasks).toHaveLength(0);

    const dirty = await getDirtyKeys(database);
    expect(dirty[`projects:${project.id}`]).toBe('2026-06-01T10:05:00.000Z');
    expect(dirty[`tasks:${task.id}`]).toBe('2026-06-01T10:05:00.000Z');
  });

  it('sanitizes statProfile bounds, customCadenceDays, and same-project prerequisites on create and update', async () => {
    const store = useProjectsStore();
    const p1 = await store.createProject(
      { title: 'P1', kind: 'recurring' },
      '2026-06-01T08:00:00.000Z',
    );
    const p2 = await store.createProject(
      { title: 'P2', kind: 'project' },
      '2026-06-01T08:00:00.000Z',
    );

    const prereqSame = await store.createTask(
      { projectId: p1.id, title: 'Prereq Same' },
      '2026-06-01T08:01:00.000Z',
    );
    const prereqOther = await store.createTask(
      { projectId: p2.id, title: 'Prereq Other' },
      '2026-06-01T08:01:00.000Z',
    );

    const created = await store.createTask(
      {
        projectId: p1.id,
        title: 'Sanitized Task',
        statProfile: {
          analytical: -9,
          creative: 7,
          executive: Number.NaN,
          physical: Infinity,
          social: -0,
        },
        recurrenceCadence: 'weekly',
        customCadenceDays: 5,
        prerequisites: [prereqSame.id, prereqSame.id, prereqOther.id, 'missing-id'],
      },
      '2026-06-01T08:02:00.000Z',
    );

    expect(created.statProfile).toEqual({
      analytical: -3,
      creative: 3,
      executive: 0,
      physical: 0,
      social: 0,
    });
    expect(created.recurrenceCadence).toBe('weekly');
    expect(created.customCadenceDays).toBeNull();
    expect(created.prerequisites).toEqual([prereqSame.id]);

    const updatedCustomZero = await store.updateTask(
      created.id,
      {
        recurrenceCadence: 'custom',
        customCadenceDays: 0,
        statProfile: { social: 10 },
      },
      '2026-06-01T08:03:00.000Z',
    );
    expect(updatedCustomZero?.customCadenceDays).toBe(1);
    expect(updatedCustomZero?.statProfile.social).toBe(3);

    const updatedValidCustom = await store.updateTask(
      created.id,
      {
        recurrenceCadence: 'custom',
        customCadenceDays: 3,
      },
      '2026-06-01T08:04:00.000Z',
    );
    expect(updatedValidCustom?.customCadenceDays).toBe(3);

    const updatedBackToDaily = await store.updateTask(
      created.id,
      { recurrenceCadence: 'daily' },
      '2026-06-01T08:05:00.000Z',
    );
    expect(updatedBackToDaily?.customCadenceDays).toBeNull();
  });

  it('throws CyclicDependencyError before persisting when creating a self-loop or multi-node cycle', async () => {
    const store = useProjectsStore();
    const project = await store.createProject({ title: 'DAG Project' }, '2026-06-01T09:00:00.000Z');
    const a = await store.createTask(
      { projectId: project.id, title: 'Task A' },
      '2026-06-01T09:01:00.000Z',
    );
    const b = await store.createTask(
      { projectId: project.id, title: 'Task B', prerequisites: [a.id] },
      '2026-06-01T09:02:00.000Z',
    );
    const c = await store.createTask(
      { projectId: project.id, title: 'Task C', prerequisites: [b.id] },
      '2026-06-01T09:03:00.000Z',
    );

    await expect(
      store.updateTask(a.id, { prerequisites: [a.id] }, '2026-06-01T09:04:00.000Z'),
    ).rejects.toBeInstanceOf(CyclicDependencyError);

    await expect(
      store.updateTask(a.id, { prerequisites: [c.id] }, '2026-06-01T09:05:00.000Z'),
    ).rejects.toBeInstanceOf(CyclicDependencyError);

    const persistedA = await database.tasks.get(a.id);
    expect(persistedA?.prerequisites).toEqual([]);
  });

  it('resets done child tasks to false when project kind transitions to recurring and refuses toggleTaskDone', async () => {
    const store = useProjectsStore();
    const project = await store.createProject(
      { title: 'Convertible', kind: 'project' },
      '2026-06-01T10:00:00.000Z',
    );
    const tDone = await store.createTask(
      { projectId: project.id, title: 'Done One' },
      '2026-06-01T10:01:00.000Z',
    );
    const tOpen = await store.createTask(
      { projectId: project.id, title: 'Open One' },
      '2026-06-01T10:02:00.000Z',
    );

    const toggled = await store.toggleTaskDone(tDone.id, '2026-06-01T10:03:00.000Z');
    expect(toggled?.done).toBe(true);

    await store.updateProject(project.id, { kind: 'recurring' }, '2026-06-01T10:04:00.000Z');

    const dbDoneChild = await database.tasks.get(tDone.id);
    expect(dbDoneChild?.done).toBe(false);
    expect(dbDoneChild?.updatedAt).toBe('2026-06-01T10:04:00.000Z');

    const dirty = await getDirtyKeys(database);
    expect(dirty[`projects:${project.id}`]).toBe('2026-06-01T10:04:00.000Z');
    expect(dirty[`tasks:${tDone.id}`]).toBe('2026-06-01T10:04:00.000Z');
    expect(dirty[`tasks:${tOpen.id}`]).toBe('2026-06-01T10:02:00.000Z');

    // Refuses permanent completion on recurring project tasks
    const refused = await store.toggleTaskDone(tOpen.id, '2026-06-01T10:05:00.000Z');
    expect(refused?.done).toBe(false);
    expect(refused?.updatedAt).toBe('2026-06-01T10:02:00.000Z');
  });

  it('strips deleted task ID from sibling prerequisites and marks dirtyKeys for each modified sibling', async () => {
    const store = useProjectsStore();
    const project = await store.createProject({ title: 'Chain' }, '2026-06-01T11:00:00.000Z');
    const a = await store.createTask(
      { projectId: project.id, title: 'A' },
      '2026-06-01T11:01:00.000Z',
    );
    const b = await store.createTask(
      { projectId: project.id, title: 'B' },
      '2026-06-01T11:02:00.000Z',
    );
    const c = await store.createTask(
      { projectId: project.id, title: 'C', prerequisites: [a.id, b.id] },
      '2026-06-01T11:03:00.000Z',
    );

    await store.deleteTask(a.id, '2026-06-01T11:05:00.000Z');

    const siblingInStore = store.visibleTasks.find((t) => t.id === c.id);
    expect(siblingInStore?.prerequisites).toEqual([b.id]);

    const siblingInDb = await database.tasks.get(c.id);
    expect(siblingInDb?.prerequisites).toEqual([b.id]);

    const dirty = await getDirtyKeys(database);
    expect(dirty[`tasks:${a.id}`]).toBe('2026-06-01T11:05:00.000Z');
    expect(dirty[`tasks:${c.id}`]).toBe('2026-06-01T11:05:00.000Z');
    expect(dirty[`tasks:${b.id}`]).toBe('2026-06-01T11:02:00.000Z');
  });

  it('updates leftOffNote via setTaskLeftOffNote', async () => {
    const store = useProjectsStore();
    const project = await store.createProject({ title: 'Notes' }, '2026-06-01T12:00:00.000Z');
    const task = await store.createTask(
      { projectId: project.id, title: 'T1' },
      '2026-06-01T12:01:00.000Z',
    );

    const updated = await store.setTaskLeftOffNote(
      task.id,
      '  Paused at line 42  ',
      '2026-06-01T12:02:00.000Z',
    );
    expect(updated?.leftOffNote).toBe('Paused at line 42');
    expect((await database.tasks.get(task.id))?.leftOffNote).toBe('Paused at line 42');
  });
});
