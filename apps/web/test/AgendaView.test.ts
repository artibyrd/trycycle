// @vitest-environment happy-dom
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { DOMWrapper, flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { createStatVector, resolveBlockVisualStyle } from '@trycycle/shared';
import { TrycycleWebDB } from '@/db/dexie';
import { createEmptyDeltaPayload, type SyncTransport } from '@/services/syncClient';
import { useProjectsStore } from '@/stores/projects';
import { formatLocalIsoDate, useScheduleStore } from '@/stores/schedule';
import { useSettingsStore } from '@/stores/settings';
import { useSyncStore } from '@/stores/sync';
import { useTemplatesStore } from '@/stores/templates';
import AgendaView from '@/views/AgendaView.vue';

const noopTransport: SyncTransport = {
  async pull() {
    return {
      ...createEmptyDeltaPayload(),
      serverTime: '2026-06-10T00:00:00.000Z',
    };
  },
  async push() {
    return { applied: 0, serverTime: '2026-06-10T00:00:00.000Z' };
  },
};

describe('AgendaView & AgendaRowCard (Slice 3.4)', () => {
  let database: TrycycleWebDB;
  let activeWrappers: VueWrapper[] = [];

  function trackMount<T extends VueWrapper>(wrapper: T): T {
    activeWrappers.push(wrapper);
    return wrapper;
  }

  beforeEach(() => {
    setActivePinia(createPinia());
    database = new TrycycleWebDB(`trycycle-agenda-${Math.random().toString(36).slice(2)}`, {
      indexedDB: new IDBFactory(),
      IDBKeyRange,
    });

    useSyncStore().configure(database, noopTransport);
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

  it('renders fail-closed empty-day state with zero silent DB writes, stamps template, and interleaves overnight segments with open gaps', async () => {
    const templates = useTemplatesStore();
    const schedule = useScheduleStore();

    await templates.createStarterSet('2026-06-01T08:00:00.000Z');
    // 2026-06-10 is Wednesday -> Standard Workday
    schedule.setSelectedDate('2026-06-10');

    const wrapper = trackMount(mount(AgendaView, { attachTo: document.body }));
    await flushPromises();

    // Fail-closed: zero silent DB writes on mount
    expect(await database.timeBlocks.count()).toBe(0);
    expect(wrapper.find('[data-testid="agenda-empty-day-banner"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="agenda-stamp-template-btn"]').text()).toContain(
      'Stamp Standard Workday',
    );
    expect(wrapper.find('[data-testid="agenda-summary-scheduled"]').text()).toBe('0m');
    expect(wrapper.find('[data-testid="agenda-summary-done"]').text()).toBe('0m');
    expect(wrapper.find('[data-testid="agenda-summary-open"]').text()).toBe('24h');

    // Click 1-click Stamp CTA
    await wrapper.find('[data-testid="agenda-stamp-template-btn"]').trigger('click');

    await vi.waitFor(() => {
      expect(wrapper.find('[data-testid="agenda-empty-day-banner"]').exists()).toBe(false);
    });

    expect(schedule.blocksForDate('2026-06-10')).toHaveLength(4);
    expect(await database.timeBlocks.count()).toBe(4);

    // Overnight Sleep (23:00 -> 07:00) renders both 00:00-07:00 and 23:00-24:00 with Overnight badge
    const sleepBlock = schedule.blocksForDate('2026-06-10').find((b) => b.label === 'Sleep')!;
    const sleepSegments = wrapper.findAll(`[data-block-id="${sleepBlock.id}"]`);
    expect(sleepSegments).toHaveLength(2);
    expect(sleepSegments[0]?.attributes('data-segment-start')).toBe('0');
    expect(sleepSegments[0]?.attributes('data-segment-end')).toBe('420');
    expect(sleepSegments[0]?.find('[data-testid="agenda-overnight-badge"]').exists()).toBe(true);
    expect(sleepSegments[1]?.attributes('data-segment-start')).toBe('1380');
    expect(sleepSegments[1]?.attributes('data-segment-end')).toBe('1440');
    expect(sleepSegments[1]?.find('[data-testid="agenda-overnight-badge"]').exists()).toBe(true);

    // Full chronological 00:00 -> 24:00 interleaving of 5 block segments + 4 open gaps
    const timeline = wrapper.find('[data-testid="agenda-timeline"]');
    const children = Array.from(timeline.element.children);
    const ranges = children.map((el) => {
      if (el.getAttribute('data-agenda-block-row') === 'true') {
        return `block:${el.getAttribute('data-segment-start')}-${el.getAttribute('data-segment-end')}`;
      }
      return `gap:${el.getAttribute('data-gap-start')}-${el.getAttribute('data-gap-end')}`;
    });

    expect(ranges).toEqual([
      'block:0-420',
      'gap:420-540',
      'block:540-1020',
      'gap:1020-1050',
      'block:1050-1110',
      'gap:1110-1140',
      'block:1140-1170',
      'gap:1170-1380',
      'block:1380-1440',
    ]);

    expect(wrapper.find('[data-testid="agenda-summary-scheduled"]').text()).toBe('17h 30m');
    expect(wrapper.find('[data-testid="agenda-summary-done"]').text()).toBe('0m');
    expect(wrapper.find('[data-testid="agenda-summary-open"]').text()).toBe('6h 30m');
  });

  it('handles inline Done, Skip, clamped -15m/+15m resizes, and tombstone Delete updating Dexie and live fatigue bars', async () => {
    const schedule = useScheduleStore();
    schedule.setSelectedDate('2026-06-10');

    const blockA = await schedule.createBlock(
      {
        date: '2026-06-10',
        label: 'Deep Coding',
        role: 'project',
        strictness: 'flexible',
        startMinute: 540,
        endMinute: 600,
        statProfile: createStatVector({ analytical: -3 }),
      },
      '2026-06-10T08:00:00.000Z',
    );
    await schedule.createBlock(
      {
        date: '2026-06-10',
        label: 'Team Sync',
        role: 'blocked',
        strictness: 'fixed',
        startMinute: 615,
        endMinute: 675,
        statProfile: createStatVector({ social: -2 }),
      },
      '2026-06-10T08:01:00.000Z',
    );

    const wrapper = trackMount(mount(AgendaView, { attachTo: document.body }));
    await flushPromises();

    const getRowA = () => wrapper.find(`[data-block-id="${blockA.id}"]`);
    const initialAnalytical = Number.parseInt(
      wrapper.find('[data-testid="dashboard-reserve-analytical"]').text(),
      10,
    );
    expect(initialAnalytical).toBe(76); // 100 - 3 * 8 * 1h

    // Mark Done
    await getRowA().find('[data-testid="agenda-done-btn"]').trigger('click');
    await vi.waitFor(async () => {
      expect((await database.timeBlocks.get(blockA.id))?.status).toBe('done');
    });
    expect(wrapper.find('[data-testid="agenda-summary-done"]').text()).toBe('1h');

    // +15m nudge extends 600 -> 615 (touching Team Sync) and updates analytical reserve
    await getRowA().find('[data-testid="agenda-grow-btn"]').trigger('click');
    await vi.waitFor(async () => {
      expect((await database.timeBlocks.get(blockA.id))?.endMinute).toBe(615);
    });
    const grownAnalytical = Number.parseInt(
      wrapper.find('[data-testid="dashboard-reserve-analytical"]').text(),
      10,
    );
    expect(grownAnalytical).toBeLessThan(initialAnalytical);

    // Now clamped against Team Sync at 615 -> +15m button is disabled (no silent overlap)
    expect(getRowA().find('[data-testid="agenda-grow-btn"]').attributes('disabled')).toBeDefined();

    // -15m nudge shrinks back 615 -> 600
    await getRowA().find('[data-testid="agenda-shrink-btn"]').trigger('click');
    await vi.waitFor(async () => {
      expect((await database.timeBlocks.get(blockA.id))?.endMinute).toBe(600);
    });

    // Skip toggles status -> skipped block frees analytical drain and Done summary resets
    await getRowA().find('[data-testid="agenda-skip-btn"]').trigger('click');
    await vi.waitFor(async () => {
      expect((await database.timeBlocks.get(blockA.id))?.status).toBe('skipped');
    });
    expect(wrapper.find('[data-testid="agenda-summary-done"]').text()).toBe('0m');
    expect(wrapper.find('[data-testid="dashboard-reserve-analytical"]').text()).toBe('100%');

    // Tombstone Delete persists deletedAt in Dexie and removes card
    await getRowA().find('[data-testid="agenda-delete-btn"]').trigger('click');
    await vi.waitFor(async () => {
      expect((await database.timeBlocks.get(blockA.id))?.deletedAt).not.toBeNull();
    });
    expect(wrapper.find(`[data-block-id="${blockA.id}"]`).exists()).toBe(false);
  });

  it('opens GapSuggestionsPopover when clicking an open gap and schedules a ranked task into the timeline', async () => {
    const projects = useProjectsStore();
    const schedule = useScheduleStore();

    schedule.setSelectedDate('2026-06-10');

    const project = await projects.createProject(
      { title: 'Home Lab', kind: 'project', status: 'active' },
      '2026-06-10T07:00:00.000Z',
    );
    const readyTask = await projects.createTask(
      {
        projectId: project.id,
        title: 'Configure WireGuard',
        size: 'M',
        statProfile: createStatVector({ analytical: -2 }),
      },
      '2026-06-10T07:01:00.000Z',
    );
    await projects.createTask(
      {
        projectId: project.id,
        title: 'Blocked Follow-up',
        size: 'M',
        prerequisites: [readyTask.id],
        statProfile: createStatVector({ analytical: -2 }),
      },
      '2026-06-10T07:02:00.000Z',
    );

    await schedule.createBlock(
      {
        date: '2026-06-10',
        label: 'Morning Standup',
        role: 'blocked',
        strictness: 'fixed',
        startMinute: 480,
        endMinute: 540,
      },
      '2026-06-10T07:05:00.000Z',
    );
    await schedule.createBlock(
      {
        date: '2026-06-10',
        label: 'Lunch',
        role: 'rest',
        strictness: 'fixed',
        startMinute: 720,
        endMinute: 780,
      },
      '2026-06-10T07:06:00.000Z',
    );

    const wrapper = trackMount(mount(AgendaView, { attachTo: document.body }));
    const body = new DOMWrapper(document.body);
    await flushPromises();

    // Click open gap 09:00 - 12:00 (540..720)
    await wrapper.find('[data-testid="agenda-gap-540-720"]').trigger('click');

    await vi.waitFor(() => {
      expect(body.find(`[data-testid="gap-suggestion-row-${readyTask.id}"]`).exists()).toBe(true);
    });
    expect(body.text()).not.toContain('Blocked Follow-up');

    await body.find(`[data-testid="schedule-suggestion-btn-${readyTask.id}"]`).trigger('click');

    await vi.waitFor(() => {
      expect(
        schedule.blocksForDate('2026-06-10').some((b) => b.label === 'Configure WireGuard'),
      ).toBe(true);
    });

    const scheduled = schedule
      .blocksForDate('2026-06-10')
      .find((b) => b.label === 'Configure WireGuard')!;
    expect(scheduled.startMinute).toBe(540);
    expect(scheduled.endMinute).toBe(720);
    expect(wrapper.find(`[data-block-id="${scheduled.id}"]`).exists()).toBe(true);
    expect(wrapper.find('[data-testid="agenda-gap-540-720"]').exists()).toBe(false);
  });

  it('opens BlockDetailPopover for Swap/Inspect, BlockFormDialog for Edit, switches lenses, and syncs selectedDate', async () => {
    const schedule = useScheduleStore();
    const settings = useSettingsStore();

    schedule.setSelectedDate('2026-06-10');
    const block = await schedule.createBlock(
      {
        date: '2026-06-10',
        label: 'Day Job',
        role: 'blocked',
        strictness: 'fixed',
        startMinute: 540,
        endMinute: 660,
        statProfile: createStatVector({ analytical: -3 }),
      },
      '2026-06-10T07:00:00.000Z',
    );

    const wrapper = trackMount(mount(AgendaView, { attachTo: document.body }));
    const body = new DOMWrapper(document.body);
    await flushPromises();

    // Lens switching updates shared store + CVD visual style
    const hybridStyle = resolveBlockVisualStyle(block, settings.activePalette, 'hybrid');
    const muscleStyle = resolveBlockVisualStyle(block, settings.activePalette, 'muscle');
    expect(wrapper.find(`[data-block-id="${block.id}"]`).attributes('data-accent-fill')).toBe(
      hybridStyle.fill,
    );

    await wrapper.find('[data-testid="day-options-trigger-btn"]').trigger('click');
    await vi.waitFor(() => {
      expect(body.find('[data-testid="lens-btn-muscle"]').exists()).toBe(true);
    });
    await body.find('[data-testid="lens-btn-muscle"]').trigger('click');
    await flushPromises();
    expect(schedule.activeLens).toBe('muscle');
    expect(wrapper.find(`[data-block-id="${block.id}"]`).attributes('data-accent-fill')).toBe(
      muscleStyle.fill,
    );

    // Inspect opens BlockDetailPopover -> click Edit -> opens BlockFormDialog
    await wrapper
      .find(`[data-block-id="${block.id}"] [data-testid="agenda-inspect-btn"]`)
      .trigger('click');
    await vi.waitFor(() => {
      expect(body.find('[data-testid="block-detail-popover"]').exists()).toBe(true);
    });

    await body.find('[data-testid="block-edit-btn"]').trigger('click');
    await vi.waitFor(() => {
      expect(body.find('[data-testid="block-form"]').exists()).toBe(true);
    });

    await body.find('[data-testid="block-label-input"]').setValue('Focused Architecture Review');
    await body.find('[data-testid="block-form"]').trigger('submit');

    await vi.waitFor(() => {
      expect(wrapper.text()).toContain('Focused Architecture Review');
    });

    // Shared scheduleStore.selectedDate navigation stays synchronized
    await wrapper.find('[data-testid="agenda-next-day-btn"]').trigger('click');
    await flushPromises();
    expect(schedule.selectedDate).toBe('2026-06-11');
    expect(wrapper.find('[data-testid="agenda-empty-day-banner"]').exists()).toBe(true);

    await wrapper.find('[data-testid="agenda-prev-day-btn"]').trigger('click');
    await flushPromises();
    expect(schedule.selectedDate).toBe('2026-06-10');
    expect(wrapper.text()).toContain('Focused Architecture Review');

    await wrapper.find('[data-testid="agenda-today-btn"]').trigger('click');
    await flushPromises();
    expect(schedule.selectedDate).toBe(formatLocalIsoDate());
  });
});
