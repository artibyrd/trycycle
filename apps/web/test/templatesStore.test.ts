import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { createPinia, setActivePinia } from 'pinia';
import { createStatVector, type TemplateSlot } from '@trycycle/shared';
import { TrycycleWebDB, getDirtyKeys } from '@/db/dexie';
import { createEmptyDeltaPayload, type SyncTransport } from '@/services/syncClient';
import { useSyncStore } from '@/stores/sync';
import { TemplateValidationError, useTemplatesStore } from '@/stores/templates';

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

function makeSlot(id: string, label: string, startMinute: number, endMinute: number): TemplateSlot {
  return {
    id,
    label,
    role: 'routine',
    strictness: 'fixed',
    startMinute,
    endMinute,
    taskId: null,
    projectId: null,
    statProfile: createStatVector(),
  };
}

describe('useTemplatesStore', () => {
  let database: TrycycleWebDB;

  beforeEach(() => {
    setActivePinia(createPinia());
    database = new TrycycleWebDB(`trycycle-templates-test-${Math.random().toString(36).slice(2)}`, {
      indexedDB: new IDBFactory(),
      IDBKeyRange,
    });
    useSyncStore().configure(database, noopTransport);
    useTemplatesStore().configure(database);
  });

  it('rejects overlapping (including overnight), zero-duration, and invalid-range slots with TemplateValidationError', async () => {
    const store = useTemplatesStore();

    await expect(
      store.createTemplate({
        name: 'Overnight Collision',
        slots: [makeSlot('s1', 'Sleep', 1380, 420), makeSlot('s2', 'Early Run', 390, 480)],
      }),
    ).rejects.toBeInstanceOf(TemplateValidationError);

    await expect(
      store.createTemplate({
        name: 'Zero Duration',
        slots: [makeSlot('s1', 'Zero', 540, 540)],
      }),
    ).rejects.toBeInstanceOf(TemplateValidationError);

    await expect(
      store.createTemplate({
        name: 'Bad Range',
        slots: [makeSlot('s1', 'Out of bounds', 1440, 60)],
      }),
    ).rejects.toBeInstanceOf(TemplateValidationError);

    expect(await database.dayTemplates.count()).toBe(0);
  });

  it('reconciles weekday assignments across templates and saves BOTH target and displaced templates in dirtyKeys', async () => {
    const store = useTemplatesStore();
    const tA = await store.createTemplate(
      { name: 'Template A', weekdays: [1, 2, 3], slots: [makeSlot('s1', 'Work', 540, 1020)] },
      '2026-06-01T08:00:00.000Z',
    );
    const tB = await store.createTemplate(
      { name: 'Template B', weekdays: [4, 5], slots: [makeSlot('s2', 'Focus', 600, 900)] },
      '2026-06-01T08:01:00.000Z',
    );
    const tC = await store.createTemplate(
      { name: 'Template C', weekdays: [0, 6] },
      '2026-06-01T08:02:00.000Z',
    );

    const updatedB = await store.updateTemplate(
      tB.id,
      { weekdays: [3, 4, 5] },
      '2026-06-01T09:00:00.000Z',
    );
    expect(updatedB?.weekdays).toEqual([3, 4, 5]);

    const dbA = await database.dayTemplates.get(tA.id);
    const dbB = await database.dayTemplates.get(tB.id);
    const dbC = await database.dayTemplates.get(tC.id);
    expect(dbA?.weekdays).toEqual([1, 2]);
    expect(dbB?.weekdays).toEqual([3, 4, 5]);
    expect(dbC?.weekdays).toEqual([0, 6]);

    // Dirty keys must track BOTH target tB and displaced tA, while leaving untouched tC at its earlier timestamp
    const dirty = await getDirtyKeys(database);
    expect(dirty[`dayTemplates:${tA.id}`]).toBe('2026-06-01T09:00:00.000Z');
    expect(dirty[`dayTemplates:${tB.id}`]).toBe('2026-06-01T09:00:00.000Z');
    expect(dirty[`dayTemplates:${tC.id}`]).toBe('2026-06-01T08:02:00.000Z');
  });

  it('validates slots on updateTemplate before persisting anything', async () => {
    const store = useTemplatesStore();
    const t = await store.createTemplate(
      { name: 'Valid', weekdays: [1], slots: [makeSlot('s1', 'Work', 540, 1020)] },
      '2026-06-01T08:00:00.000Z',
    );

    await expect(
      store.updateTemplate(
        t.id,
        {
          slots: [makeSlot('s1', 'A', 540, 600), makeSlot('s2', 'B', 570, 630)],
        },
        '2026-06-01T08:30:00.000Z',
      ),
    ).rejects.toBeInstanceOf(TemplateValidationError);

    const dbT = await database.dayTemplates.get(t.id);
    expect(dbT?.slots).toHaveLength(1);
    expect(dbT?.updatedAt).toBe('2026-06-01T08:00:00.000Z');
  });

  it('duplicates with empty weekdays and fresh slot IDs, deletes via tombstone, and creates starter set', async () => {
    const store = useTemplatesStore();
    const original = await store.createTemplate(
      {
        name: 'Base',
        weekdays: [1, 2],
        slots: [makeSlot('orig-slot', 'Sleep', 1380, 420)],
      },
      '2026-06-01T08:00:00.000Z',
    );

    const copy = await store.duplicateTemplate(original.id, '2026-06-01T08:05:00.000Z');
    expect(copy).not.toBeNull();
    expect(copy?.id).not.toBe(original.id);
    expect(copy?.name).toBe('Base (Copy)');
    expect(copy?.weekdays).toEqual([]);
    expect(copy?.slots[0]?.id).not.toBe('orig-slot');

    await store.deleteTemplate(copy!.id, '2026-06-01T08:10:00.000Z');
    expect(store.visibleTemplates.map((t) => t.id)).toEqual([original.id]);

    const starters = await store.createStarterSet('2026-06-01T09:00:00.000Z');
    expect(starters).toHaveLength(3);
    expect(starters.map((s) => s.name)).toEqual(['Standard Workday', 'Weekend', 'Day Off']);

    // Original had weekdays [1, 2], which should now be displaced by Standard Workday [1..5]
    const displacedOriginal = await database.dayTemplates.get(original.id);
    expect(displacedOriginal?.weekdays).toEqual([]);
    const dirty = await getDirtyKeys(database);
    expect(dirty[`dayTemplates:${original.id}`]).toBe('2026-06-01T09:00:00.000Z');
  });
});
