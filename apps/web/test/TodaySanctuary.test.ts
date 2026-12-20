// @vitest-environment happy-dom
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { DOMWrapper, flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { createStatLevels, createStatVector } from '@trycycle/shared';
import { TrycycleWebDB } from '@/db/dexie';
import { createEmptyDeltaPayload, type SyncTransport } from '@/services/syncClient';
import { useDailyLoopStore } from '@/stores/dailyLoop';
import { useProjectsStore } from '@/stores/projects';
import { formatLocalIsoDate, useScheduleStore } from '@/stores/schedule';
import { useSyncStore } from '@/stores/sync';
import { useTemplatesStore } from '@/stores/templates';
import { useUiStore } from '@/stores/ui';
import DashboardView from '@/views/DashboardView.vue';

const noopTransport: SyncTransport = {
  async pull() {
    return { ...createEmptyDeltaPayload(), serverTime: '2026-06-11T08:00:00.000Z' };
  },
  async push() {
    return { applied: 0, serverTime: '2026-06-11T08:00:00.000Z' };
  },
};

const routerLinkStub = {
  props: ['to'],
  template: "<a :href=\"typeof to === 'string' ? to : ''\"><slot /></a>",
};

describe('Single-Stage Sanctuary Today View (Option B)', () => {
  let database: TrycycleWebDB;
  let activeWrappers: VueWrapper[] = [];

  function trackMount<T extends VueWrapper>(wrapper: T): T {
    activeWrappers.push(wrapper);
    return wrapper;
  }

  beforeEach(() => {
    setActivePinia(createPinia());
    database = new TrycycleWebDB(`trycycle-sanctuary-${Math.random().toString(36).slice(2)}`, {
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
    for (const wrapper of activeWrappers) wrapper.unmount();
    activeWrappers = [];
    document.body.innerHTML = '';
  });

  it('switches seamlessly between Clock and List modes and filters arcs/rows via EnergyRibbon muscle click', async () => {
    const schedule = useScheduleStore();
    const today = formatLocalIsoDate();
    schedule.setSelectedDate(today);

    const analyticalBlock = await schedule.createBlock(
      {
        date: today,
        label: 'Systems Design',
        role: 'project',
        strictness: 'flexible',
        startMinute: 540,
        endMinute: 660,
        statProfile: createStatVector({ analytical: -2 }),
      },
      '2026-06-11T07:00:00.000Z',
    );
    const physicalBlock = await schedule.createBlock(
      {
        date: today,
        label: 'Kettlebell Session',
        role: 'routine',
        strictness: 'fixed',
        startMinute: 1020,
        endMinute: 1080,
        statProfile: createStatVector({ physical: -2 }),
      },
      '2026-06-11T07:01:00.000Z',
    );

    const wrapper = trackMount(
      mount(DashboardView, {
        attachTo: document.body,
        props: { currentMinute: 600 },
        global: { stubs: { RouterLink: routerLinkStub } },
      }),
    );
    await flushPromises();

    // Default mode is Clock
    expect(wrapper.find('[data-testid="donut-clock-view"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="today-timeline-list"]').exists()).toBe(false);

    // Click analytical on EnergyRibbon -> physical arc dims, analytical stays full
    await wrapper.find('[data-testid="energy-ribbon-cell-analytical"]').trigger('click');
    await flushPromises();
    expect(
      wrapper
        .find(`[data-testid="donut-arc-${analyticalBlock.id}"]`)
        .attributes('data-muscle-dimmed'),
    ).toBe('false');
    expect(
      wrapper
        .find(`[data-testid="donut-arc-${physicalBlock.id}"]`)
        .attributes('data-muscle-dimmed'),
    ).toBe('true');

    // Switch to List mode -> same muscle filter persists on quiet list rows
    await wrapper.find('[data-testid="today-view-list-tab"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-testid="today-timeline-list"]').exists()).toBe(true);
    expect(
      wrapper.find(`[data-block-id="${analyticalBlock.id}"]`).attributes('data-muscle-dimmed'),
    ).toBe('false');
    expect(
      wrapper.find(`[data-block-id="${physicalBlock.id}"]`).attributes('data-muscle-dimmed'),
    ).toBe('true');

    // Click analytical again -> clears filter
    await wrapper.find('[data-testid="energy-ribbon-cell-analytical"]').trigger('click');
    await flushPromises();
    expect(
      wrapper.find(`[data-block-id="${physicalBlock.id}"]`).attributes('data-muscle-dimmed'),
    ).toBe('false');
  });

  it('surfaces active block + leftOffNote in TodayNowPill and marks block Done in 1 click', async () => {
    const projects = useProjectsStore();
    const schedule = useScheduleStore();
    const today = formatLocalIsoDate();
    schedule.setSelectedDate(today);

    const project = await projects.createProject(
      { title: 'Trycycle v2', kind: 'project', status: 'active' },
      '2026-06-11T07:00:00.000Z',
    );
    const task = await projects.createTask(
      {
        projectId: project.id,
        title: 'Refine Clock Layout',
        leftOffNote: 'Check responsive icon rail on mobile',
        statProfile: createStatVector({ creative: -2 }),
      },
      '2026-06-11T07:01:00.000Z',
    );
    const activeBlock = await schedule.createBlock(
      {
        date: today,
        label: 'Refine Clock Layout',
        role: 'project',
        strictness: 'flexible',
        startMinute: 840, // 14:00
        endMinute: 960, // 16:00
        taskId: task.id,
        projectId: project.id,
        statProfile: createStatVector({ creative: -2 }),
      },
      '2026-06-11T07:02:00.000Z',
    );
    // Mark morning checked in so active block takes center stage
    await useDailyLoopStore().completeMorningCheckIn(
      {
        dateStr: today,
        morningStats: createStatLevels(100),
        stampTemplate: false,
        saveSnapshot: false,
      },
      '2026-06-11T07:05:00.000Z',
    );

    const wrapper = trackMount(
      mount(DashboardView, {
        attachTo: document.body,
        props: { currentMinute: 900 }, // 15:00 (halfway through active block)
        global: { stubs: { RouterLink: routerLinkStub } },
      }),
    );
    await flushPromises();

    expect(wrapper.find('[data-testid="today-now-pill"]').attributes('data-focus-kind')).toBe(
      'active-block',
    );
    expect(wrapper.find('[data-testid="today-now-title"]').text()).toBe('Refine Clock Layout');
    expect(wrapper.find('[data-testid="today-now-breadcrumb"]').text()).toContain(
      'Check responsive icon rail on mobile',
    );

    // 1-click Mark Done from TodayNowPill
    await wrapper.find('[data-testid="now-primary-toggle-block-done"]').trigger('click');
    await vi.waitFor(async () => {
      expect((await database.timeBlocks.get(activeBlock.id))?.status).toBe('done');
    });
  });

  it('opens Insights Drawer on demand to reveal Adherence, Momentum, Template Override, and Active Projects', async () => {
    const projects = useProjectsStore();
    const templates = useTemplatesStore();
    const ui = useUiStore();

    await templates.createStarterSet('2026-06-01T08:00:00.000Z');
    await projects.createProject(
      { title: 'Audio Engine', kind: 'project', status: 'active' },
      '2026-06-01T08:00:00.000Z',
    );

    const wrapper = trackMount(
      mount(DashboardView, {
        attachTo: document.body,
        props: { currentMinute: 900 },
        global: { stubs: { RouterLink: routerLinkStub } },
      }),
    );
    const body = new DOMWrapper(document.body);
    await flushPromises();

    // Drawer is closed by default (zero resting clutter)
    expect(body.find('[data-testid="day-insights-drawer"]').exists()).toBe(false);

    // Open Insights Drawer via button
    await wrapper.find('[data-testid="today-insights-btn"]').trigger('click');
    await vi.waitFor(() => {
      expect(body.find('[data-testid="day-insights-drawer"]').exists()).toBe(true);
    });
    expect(ui.insightsDrawerOpen).toBe(true);
    expect(body.find('[data-testid="rpg-adherence-card"]').exists()).toBe(true);
    expect(body.find('[data-testid="rpg-momentum-card"]').exists()).toBe(true);
    expect(body.find('[data-testid="dashboard-today-template-card"]').exists()).toBe(true);
    expect(body.find('[data-testid="dashboard-projects-card"]').exists()).toBe(true);
    expect(body.find('[data-testid="dashboard-active-projects-count"]').text()).toBe('1');
  });

  it('exposes clamped -15m/+15m duration resize controls inside BlockDetailPopover for touch/mobile users', async () => {
    const schedule = useScheduleStore();
    const today = formatLocalIsoDate();
    schedule.setSelectedDate(today);

    const block = await schedule.createBlock(
      {
        date: today,
        label: 'Focus Sprint',
        role: 'project',
        strictness: 'flexible',
        startMinute: 600,
        endMinute: 660,
      },
      '2026-06-11T07:00:00.000Z',
    );

    const wrapper = trackMount(
      mount(DashboardView, {
        attachTo: document.body,
        props: { currentMinute: 900 },
        global: { stubs: { RouterLink: routerLinkStub } },
      }),
    );
    const body = new DOMWrapper(document.body);
    await flushPromises();

    await wrapper.find(`[data-testid="donut-arc-${block.id}"]`).trigger('click');
    await vi.waitFor(() => {
      expect(body.find('[data-testid="block-detail-grow-btn"]').exists()).toBe(true);
    });

    await body.find('[data-testid="block-detail-grow-btn"]').trigger('click');
    await vi.waitFor(async () => {
      expect((await database.timeBlocks.get(block.id))?.endMinute).toBe(675);
    });

    await body.find('[data-testid="block-detail-shrink-btn"]').trigger('click');
    await vi.waitFor(async () => {
      expect((await database.timeBlocks.get(block.id))?.endMinute).toBe(660);
    });
  });
});
