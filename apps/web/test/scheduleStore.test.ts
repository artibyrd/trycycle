// @vitest-environment happy-dom
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { DOMWrapper, flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { createStatVector } from '@trycycle/shared';
import GapSuggestionsPopover from '@/components/schedule/GapSuggestionsPopover.vue';
import { TrycycleWebDB } from '@/db/dexie';
import {
  createEmptyDeltaPayload,
  type SyncDeltaPayload,
  type SyncTransport,
} from '@/services/syncClient';
import { useProjectsStore } from '@/stores/projects';
import { useScheduleStore } from '@/stores/schedule';
import { useSettingsStore } from '@/stores/settings';
import { useSyncStore } from '@/stores/sync';
import { useTemplatesStore } from '@/stores/templates';
import SettingsView from '@/views/SettingsView.vue';

describe('Schedule Store CRUD, GapSuggestionsPopover & Settings Coordinates (Slice 3.2)', () => {
  let database: TrycycleWebDB;
  let pushedPayloads: SyncDeltaPayload[];
  let activeWrappers: VueWrapper[] = [];

  function trackMount<T extends VueWrapper>(wrapper: T): T {
    activeWrappers.push(wrapper);
    return wrapper;
  }

  beforeEach(() => {
    setActivePinia(createPinia());
    pushedPayloads = [];
    database = new TrycycleWebDB(`trycycle-schedule-${Math.random().toString(36).slice(2)}`, {
      indexedDB: new IDBFactory(),
      IDBKeyRange,
    });

    const captureTransport: SyncTransport = {
      async pull() {
        return {
          ...createEmptyDeltaPayload(),
          serverTime: '2026-06-10T10:00:00.000Z',
        };
      },
      async push(payload) {
        pushedPayloads.push(payload);
        return { applied: 1, serverTime: '2026-06-10T10:00:01.000Z' };
      },
    };

    useSyncStore().configure(database, captureTransport);
    useProjectsStore().configure(database);
    useTemplatesStore().configure(database);
    useScheduleStore().configure(database);
  });

  afterEach(async () => {
    await flushPromises();
    for (const wrapper of activeWrappers) {
      wrapper.unmount();
    }
    activeWrappers = [];
    document.body.innerHTML = '';
  });

  it('performs full TimeBlock CRUD, move/resize, status toggle, swap, snapshot, and tombstone sync', async () => {
    const schedule = useScheduleStore();
    const projects = useProjectsStore();
    const sync = useSyncStore();

    schedule.setSelectedDate('2026-06-10');
    expect(schedule.selectedDate).toBe('2026-06-10');
    schedule.shiftSelectedDate(1);
    expect(schedule.selectedDate).toBe('2026-06-11');
    schedule.shiftSelectedDate(-1);
    expect(schedule.selectedDate).toBe('2026-06-10');

    const created = await schedule.createBlock(
      {
        date: '2026-06-10',
        label: 'Morning Focus',
        role: 'project',
        strictness: 'flexible',
        startMinute: 480,
        endMinute: 540,
        statProfile: createStatVector({ analytical: -2 }),
      },
      '2026-06-10T07:00:00.000Z',
    );

    expect(schedule.blocksForDate('2026-06-10')).toHaveLength(1);
    expect(schedule.daySimulationForDate('2026-06-10').endingStats.analytical).toBeLessThan(100);

    const moved = await schedule.moveOrResizeBlock(
      created.id,
      540,
      630,
      '2026-06-10T07:05:00.000Z',
    );
    expect(moved.startMinute).toBe(540);
    expect(moved.endMinute).toBe(630);

    await schedule.setBlockStatus(created.id, 'done', '2026-06-10T07:10:00.000Z');
    expect(schedule.blocksForDate('2026-06-10')[0]?.status).toBe('done');

    const snapshotLog = await schedule.saveMorningPlanSnapshot(
      '2026-06-10',
      '2026-06-10T07:15:00.000Z',
    );
    expect(snapshotLog.morningPlanSnapshot).toHaveLength(1);
    const morningRing = schedule.comparisonRingForDate('morning-plan', '2026-06-10');
    expect(morningRing.blocks).toHaveLength(1);
    expect(morningRing.emptyReason).toBeNull();

    // Swap flexible block with a project task
    const project = await projects.createProject(
      { title: 'Side Project', kind: 'project', status: 'active' },
      '2026-06-10T07:16:00.000Z',
    );
    const task = await projects.createTask(
      {
        projectId: project.id,
        title: 'Write API Client',
        size: 'M',
        statProfile: createStatVector({ creative: -2 }),
      },
      '2026-06-10T07:17:00.000Z',
    );

    const swapped = await schedule.swapBlockWithTask(
      created.id,
      task,
      project,
      '2026-06-10T07:20:00.000Z',
    );
    expect(swapped.label).toBe('Write API Client');
    expect(swapped.taskId).toBe(task.id);
    expect(swapped.startMinute).toBe(540);
    expect(swapped.endMinute).toBe(630);

    // Tombstone delete propagates deletedAt via sync push
    await schedule.deleteBlock(created.id, '2026-06-10T07:25:00.000Z');
    expect(schedule.blocksForDate('2026-06-10')).toHaveLength(0);

    await sync.syncNow();
    const pushedBlock = pushedPayloads
      .flatMap((p) => p.timeBlocks)
      .find((b) => b.id === created.id);
    expect(pushedBlock?.deletedAt).toBe('2026-06-10T07:25:00.000Z');
  });

  it('ranks eligible tasks in GapSuggestionsPopover with live preview and schedules on click', async () => {
    const projects = useProjectsStore();
    const schedule = useScheduleStore();

    const project = await projects.createProject(
      { title: 'Home Lab', kind: 'project', status: 'active' },
      '2026-06-10T08:00:00.000Z',
    );
    const readyTask = await projects.createTask(
      {
        projectId: project.id,
        title: 'Configure WireGuard',
        size: 'M',
        statProfile: createStatVector({ analytical: -2 }),
      },
      '2026-06-10T08:01:00.000Z',
    );
    await projects.createTask(
      {
        projectId: project.id,
        title: 'Blocked Follow-up',
        size: 'M',
        prerequisites: [readyTask.id],
        statProfile: createStatVector({ analytical: -2 }),
      },
      '2026-06-10T08:02:00.000Z',
    );

    const wrapper = trackMount(
      mount(GapSuggestionsPopover, {
        attachTo: document.body,
        props: {
          open: true,
          date: '2026-06-10',
          gap: { startMinute: 600, endMinute: 660 },
        },
      }),
    );

    const body = new DOMWrapper(document.body);
    await vi.waitFor(() => {
      expect(body.find(`[data-testid="gap-suggestion-row-${readyTask.id}"]`).exists()).toBe(true);
    });

    // Blocked follow-up must not be suggested
    expect(body.text()).not.toContain('Blocked Follow-up');
    expect(body.find('[data-testid="gap-health-preview"]').exists()).toBe(true);

    // Schedule into gap
    await body.find(`[data-testid="schedule-suggestion-btn-${readyTask.id}"]`).trigger('click');

    await vi.waitFor(() => {
      expect(schedule.blocksForDate('2026-06-10')).toHaveLength(1);
    });

    const blocks = schedule.blocksForDate('2026-06-10');
    expect(blocks[0]?.label).toBe('Configure WireGuard');
    expect(blocks[0]?.startMinute).toBe(600);
    expect(blocks[0]?.endMinute).toBe(660);
    expect(blocks[0]?.taskId).toBe(readyTask.id);
    expect(wrapper.emitted('scheduled')).toHaveLength(1);
  });

  it('saves validated custom lat/lon coordinates in SettingsView', async () => {
    const settings = useSettingsStore();
    const wrapper = trackMount(mount(SettingsView, { attachTo: document.body }));

    await wrapper.find('[data-testid="custom-coord-label"]').setValue('Boulder');
    await wrapper.find('[data-testid="custom-coord-lat"]').setValue('40.015');
    await wrapper.find('[data-testid="custom-coord-lng"]').setValue('-105.2705');
    await wrapper.find('[data-testid="custom-coords-form"]').trigger('submit');
    await flushPromises();

    expect(settings.location).toEqual({
      name: 'Boulder',
      latitude: 40.015,
      longitude: -105.2705,
    });
    expect(wrapper.text()).toContain('Boulder');
  });

  it('toggles 24-hour (military) vs 12-hour (AM/PM) time display in SettingsView', async () => {
    const settings = useSettingsStore();
    const wrapper = trackMount(mount(SettingsView, { attachTo: document.body }));

    expect(settings.use24HourClock).toBe(true);
    expect(wrapper.text()).toContain('Sunrise 06:00');
    expect(wrapper.text()).toContain('Sunset 18:00');

    await wrapper.find('[data-testid="time-format-12h"]').trigger('click');
    await flushPromises();

    expect(settings.use24HourClock).toBe(false);
    expect(wrapper.text()).toContain('Sunrise 6:00 AM');
    expect(wrapper.text()).toContain('Sunset 6:00 PM');

    await wrapper.find('[data-testid="time-format-24h"]').trigger('click');
    await flushPromises();

    expect(settings.use24HourClock).toBe(true);
    expect(wrapper.text()).toContain('Sunrise 06:00');
  });

  it('clears all blocks and resets daily log status for a single date via clearDay with tombstones', async () => {
    const schedule = useScheduleStore();
    const sync = useSyncStore();

    const b1 = await schedule.createBlock(
      {
        date: '2026-06-10',
        label: 'Wrong Template Job',
        role: 'blocked',
        strictness: 'fixed',
        startMinute: 540,
        endMinute: 1020,
      },
      '2026-06-10T07:00:00.000Z',
    );
    const otherDay = await schedule.createBlock(
      {
        date: '2026-06-11',
        label: 'Keep Tomorrow',
        role: 'routine',
        strictness: 'fixed',
        startMinute: 540,
        endMinute: 600,
      },
      '2026-06-10T07:01:00.000Z',
    );
    await schedule.upsertDailyLogPatch(
      '2026-06-10',
      { morningCheckedIn: true, morningPlanSnapshot: [b1] },
      '2026-06-10T07:02:00.000Z',
    );

    const clearedCount = await schedule.clearDay('2026-06-10', '2026-06-10T07:10:00.000Z');
    expect(clearedCount).toBe(1);
    expect(schedule.blocksForDate('2026-06-10')).toHaveLength(0);
    expect(schedule.blocksForDate('2026-06-11').map((b) => b.id)).toEqual([otherDay.id]);

    const log = schedule.getDailyLog('2026-06-10');
    expect(log?.morningCheckedIn).toBe(false);
    expect(log?.morningPlanSnapshot).toBeNull();

    await sync.syncNow();
    const pushedDeleted = pushedPayloads.flatMap((p) => p.timeBlocks).find((b) => b.id === b1.id);
    expect(pushedDeleted?.deletedAt).toBe('2026-06-10T07:10:00.000Z');
  });
});
