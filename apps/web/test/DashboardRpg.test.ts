// @vitest-environment happy-dom
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { DOMWrapper, flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { createStatLevels, createStatVector } from '@trycycle/shared';
import RpgSidebar from '@/components/dashboard/RpgSidebar.vue';
import { TrycycleWebDB } from '@/db/dexie';
import { createEmptyDeltaPayload, type SyncTransport } from '@/services/syncClient';
import { useDailyLoopStore } from '@/stores/dailyLoop';
import { useProjectsStore } from '@/stores/projects';
import { useScheduleStore, type CreateTimeBlockInput } from '@/stores/schedule';
import { useSyncStore } from '@/stores/sync';
import { useTemplatesStore } from '@/stores/templates';
import AgendaView from '@/views/AgendaView.vue';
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

describe('RpgSidebar, DashboardView & AgendaView Daily Loop (Slice 4.4)', () => {
  let database: TrycycleWebDB;
  let activeWrappers: VueWrapper[] = [];

  function trackMount<T extends VueWrapper>(wrapper: T): T {
    activeWrappers.push(wrapper);
    return wrapper;
  }

  async function seedBlocks(
    blocks: readonly CreateTimeBlockInput[],
    ts = '2026-06-11T07:00:00.000Z',
  ) {
    const schedule = useScheduleStore();
    for (const block of blocks) {
      await schedule.createBlock(block, ts);
    }
  }

  beforeEach(() => {
    setActivePinia(createPinia());
    database = new TrycycleWebDB(`trycycle-rpg-${Math.random().toString(36).slice(2)}`, {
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

  it('renders Current vs. Projected 5 RPG health bars, live hover deltas, red-zone warnings, and check-in/wrap-up status triggers', async () => {
    const schedule = useScheduleStore();
    const dailyLoop = useDailyLoopStore();
    schedule.setSelectedDate('2026-06-11');

    // Morning: 2h * -2 * 8 = -32 (68% at noon); Afternoon on same project: 2.5h * -3 * 8 = -60 (8% EOD red zone)
    await seedBlocks([
      {
        date: '2026-06-11',
        label: 'Morning Architecture',
        role: 'project',
        strictness: 'fixed',
        startMinute: 540,
        endMinute: 660,
        status: 'done',
        projectId: 'proj-arch',
        statProfile: createStatVector({ analytical: -2 }),
      },
      {
        date: '2026-06-11',
        label: 'Deep Debugging',
        role: 'project',
        strictness: 'flexible',
        startMinute: 840,
        endMinute: 990,
        status: 'planned',
        projectId: 'proj-arch',
        statProfile: createStatVector({ analytical: -3 }),
      },
    ]);

    const wrapper = trackMount(
      mount(RpgSidebar, {
        props: {
          date: '2026-06-11',
          currentMinute: 720,
          nowIso: '2026-06-11T12:00:00.000Z',
          previewStats: null,
        },
        global: { stubs: { RouterLink: routerLinkStub } },
      }),
    );
    await flushPromises();

    expect(wrapper.find('[data-testid="rpg-current-analytical"]').text()).toBe('68%');
    expect(wrapper.find('[data-testid="dashboard-reserve-analytical"]').text()).toBe('8%');
    expect(wrapper.find('[aria-label="analytical red-zone warning"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="dashboard-reserve-physical"]').text()).toBe('100%');

    expect(wrapper.find('[data-testid="rpg-morning-status-badge"]').text()).toBe('Check-in');
    expect(wrapper.find('[data-testid="rpg-evening-status-badge"]').text()).toBe('Wrap-up');

    await wrapper.find('[data-testid="rpg-morning-status-btn"]').trigger('click');
    await wrapper.find('[data-testid="rpg-evening-status-btn"]').trigger('click');
    expect(wrapper.emitted('open-morning')).toHaveLength(1);
    expect(wrapper.emitted('open-evening')).toHaveLength(1);

    await wrapper.setProps({
      previewStats: createStatLevels({
        analytical: 8,
        creative: 100,
        executive: 100,
        physical: 84,
        social: 100,
      }),
    });
    expect(wrapper.find('[data-testid="dashboard-reserve-delta-physical"]').text()).toBe('-16%');
    expect(wrapper.find('[data-testid="dashboard-reserve-physical"]').text()).toBe('84%');

    await dailyLoop.completeMorningCheckIn(
      {
        dateStr: '2026-06-11',
        morningStats: createStatLevels(100),
        stampTemplate: false,
        saveSnapshot: false,
      },
      '2026-06-11T08:00:00.000Z',
    );
    await dailyLoop.completeEveningWrapUp(
      { dateStr: '2026-06-11', blockUpdates: [], completedTaskIds: [], leftOffNotes: {} },
      '2026-06-11T21:00:00.000Z',
    );
    await flushPromises();

    expect(wrapper.find('[data-testid="rpg-morning-status-badge"]').text()).toBe('Done');
    expect(wrapper.find('[data-testid="rpg-evening-status-badge"]').text()).toBe('Done');
  });

  it('displays fail-closed Routine Adherence when empty and accurate Fixed/Flexible/7d metrics when populated', async () => {
    const schedule = useScheduleStore();
    schedule.setSelectedDate('2026-06-11');

    const wrapper = trackMount(
      mount(RpgSidebar, {
        props: { date: '2026-06-11', nowIso: '2026-06-11T12:00:00.000Z' },
        global: { stubs: { RouterLink: routerLinkStub } },
      }),
    );
    await flushPromises();

    expect(wrapper.find('[data-testid="adherence-fixed-empty"]').text()).toContain(
      'No fixed anchors',
    );
    expect(wrapper.find('[data-testid="adherence-7day-badge"]').text()).toBe('7d: —');
    expect(wrapper.find('[data-testid="adherence-flexible-empty"]').text()).toContain(
      'No flexible slots',
    );

    // 1/2 fixed done on selectedDate + 2 prior fixed done in 7d window -> 3/4 = 75%
    await seedBlocks([
      {
        date: '2026-06-11',
        label: 'Sleep',
        role: 'rest',
        strictness: 'fixed',
        startMinute: 1380,
        endMinute: 420,
        status: 'done',
      },
      {
        date: '2026-06-11',
        label: 'Workout',
        role: 'routine',
        strictness: 'fixed',
        startMinute: 1050,
        endMinute: 1110,
        status: 'planned',
      },
      {
        date: '2026-06-11',
        label: 'Flex Done',
        role: 'project',
        strictness: 'flexible',
        startMinute: 540,
        endMinute: 600,
        status: 'done',
      },
      {
        date: '2026-06-11',
        label: 'Flex Planned',
        role: 'project',
        strictness: 'flexible',
        startMinute: 660,
        endMinute: 720,
        status: 'planned',
      },
      {
        date: '2026-06-11',
        label: 'Flex Skipped',
        role: 'routine',
        strictness: 'flexible',
        startMinute: 780,
        endMinute: 810,
        status: 'skipped',
      },
      {
        date: '2026-06-09',
        label: 'Prev Fixed 1',
        role: 'routine',
        strictness: 'fixed',
        startMinute: 540,
        endMinute: 600,
        status: 'done',
      },
      {
        date: '2026-06-10',
        label: 'Prev Fixed 2',
        role: 'routine',
        strictness: 'fixed',
        startMinute: 540,
        endMinute: 600,
        status: 'done',
      },
    ]);
    await flushPromises();

    expect(wrapper.find('[data-testid="adherence-fixed-summary"]').text()).toContain(
      '1 / 2 hit (50%)',
    );
    expect(wrapper.find('[data-testid="adherence-flexible-done"]').text()).toContain('1 done');
    expect(wrapper.find('[data-testid="adherence-flexible-planned"]').text()).toContain(
      '1 planned',
    );
    expect(wrapper.find('[data-testid="adherence-flexible-skipped"]').text()).toContain(
      '1 skipped',
    );
    expect(wrapper.find('[data-testid="adherence-7day-badge"]').text()).toContain('7d Fixed: 75%');
  });

  it('surfaces Active Project Momentum: Warm Tasks with leftOffNote & Context-Saving Bonus plus Neglected Projects linking to /projects', async () => {
    const projects = useProjectsStore();
    useScheduleStore().setSelectedDate('2026-06-11');

    const activeProj = await projects.createProject(
      { title: 'Synth Build', kind: 'project', status: 'active' },
      '2026-06-10T08:00:00.000Z',
    );
    const warmTask = await projects.createTask(
      {
        projectId: activeProj.id,
        title: 'Calibrate Oscillator',
        size: 'M',
        leftOffNote: 'Tuned VCO 1; calibrate VCO 2 next',
        statProfile: createStatVector({ creative: -2 }),
      },
      '2026-06-10T08:05:00.000Z',
    );
    await seedBlocks(
      [
        {
          date: '2026-06-10',
          label: 'Calibrate Oscillator',
          role: 'project',
          strictness: 'flexible',
          startMinute: 960,
          endMinute: 1020,
          status: 'done',
          taskId: warmTask.id,
          projectId: activeProj.id,
          statProfile: createStatVector({ creative: -2 }),
        },
      ],
      '2026-06-10T17:00:00.000Z',
    );

    const neglectedProj = await projects.createProject(
      { title: 'Desk Rebuild', kind: 'project', status: 'active' },
      '2026-06-06T08:00:00.000Z',
    );
    await projects.createTask(
      { projectId: neglectedProj.id, title: 'Sand tabletop', size: 'L' },
      '2026-06-06T08:10:00.000Z',
    );
    const recurringProj = await projects.createProject(
      { title: 'House Chores', kind: 'recurring', status: 'active' },
      '2026-06-01T08:00:00.000Z',
    );
    const pausedProj = await projects.createProject(
      { title: 'Old Idea', kind: 'project', status: 'paused' },
      '2026-06-01T08:00:00.000Z',
    );

    const wrapper = trackMount(
      mount(RpgSidebar, {
        props: { date: '2026-06-11', nowIso: '2026-06-11T12:00:00.000Z' },
        global: { stubs: { RouterLink: routerLinkStub } },
      }),
    );
    await flushPromises();

    const warmEl = wrapper.find(`[data-testid="momentum-warm-task-${warmTask.id}"]`);
    expect(warmEl.exists()).toBe(true);
    expect(warmEl.text()).toContain('Calibrate Oscillator');
    expect(wrapper.find(`[data-testid="momentum-warm-bonus-${warmTask.id}"]`).text()).toMatch(
      /Warm \+\d+/,
    );
    expect(wrapper.find(`[data-testid="momentum-warm-note-${warmTask.id}"]`).text()).toContain(
      'Tuned VCO 1; calibrate VCO 2 next',
    );

    const neglectedEl = wrapper.find(
      `[data-testid="momentum-neglected-project-${neglectedProj.id}"]`,
    );
    expect(neglectedEl.exists()).toBe(true);
    expect(neglectedEl.text()).toContain('Desk Rebuild');
    expect(neglectedEl.text()).toContain('5d ago');
    expect(neglectedEl.text()).toContain('1 ready');
    expect(neglectedEl.find('a').attributes('href')).toBe('/projects');
    expect(
      wrapper.find(`[data-testid="momentum-neglected-project-${recurringProj.id}"]`).exists(),
    ).toBe(false);
    expect(
      wrapper.find(`[data-testid="momentum-neglected-project-${pausedProj.id}"]`).exists(),
    ).toBe(false);
  });

  it('launches and commits Morning Check-In, Auto-Fill, Re-Suggest, and Evening Wrap-Up from the DashboardView Daily Loop toolbar', async () => {
    const projects = useProjectsStore();
    const templates = useTemplatesStore();
    const schedule = useScheduleStore();

    await templates.createStarterSet('2026-06-01T08:00:00.000Z');
    schedule.setSelectedDate('2026-06-10');

    const proj = await projects.createProject(
      { title: 'Trycycle v2', kind: 'project', status: 'active' },
      '2026-06-01T08:00:00.000Z',
    );
    const taskA = await projects.createTask(
      {
        projectId: proj.id,
        title: 'Write Cockpit Tests',
        size: 'M',
        statProfile: createStatVector({ analytical: -2 }),
      },
      '2026-06-01T08:05:00.000Z',
    );
    await projects.createTask(
      {
        projectId: proj.id,
        title: 'Sketch Icon Set',
        size: 'S',
        statProfile: createStatVector({ creative: -1 }),
      },
      '2026-06-01T08:06:00.000Z',
    );

    const wrapper = trackMount(
      mount(DashboardView, {
        attachTo: document.body,
        global: { stubs: { RouterLink: routerLinkStub } },
      }),
    );
    const body = new DOMWrapper(document.body);
    await flushPromises();

    const openDayOptions = async () => {
      await wrapper.find('[data-testid="day-options-trigger-btn"]').trigger('click');
      await vi.waitFor(() =>
        expect(body.find('[data-testid="day-options-popover"]').exists()).toBe(true),
      );
    };

    // 1. Morning Check-In via Day Options popover
    await openDayOptions();
    await body.find('[data-testid="dashboard-morning-checkin-btn"]').trigger('click');
    await vi.waitFor(() =>
      expect(body.find('[data-testid="morning-checkin-dialog"]').exists()).toBe(true),
    );
    await body.find('[data-testid="morning-submit-btn"]').trigger('click');
    await vi.waitFor(() => expect(schedule.getDailyLog('2026-06-10')?.morningCheckedIn).toBe(true));
    expect(schedule.blocksForDate('2026-06-10').length).toBeGreaterThanOrEqual(4);
    await vi.waitFor(() =>
      expect(body.find('[data-testid="morning-checkin-dialog"]').exists()).toBe(false),
    );

    // 2. Auto-Fill Open Slots via Day Options popover
    const beforeFill = schedule.blocksForDate('2026-06-10').length;
    await openDayOptions();
    await body.find('[data-testid="dashboard-autofill-btn"]').trigger('click');
    await vi.waitFor(() =>
      expect(body.find('[data-testid="plan-draft-dialog"]').exists()).toBe(true),
    );
    await body.find('[data-testid="plan-apply-btn"]').trigger('click');
    await vi.waitFor(() =>
      expect(schedule.blocksForDate('2026-06-10').length).toBeGreaterThan(beforeFill),
    );
    expect(schedule.blocksForDate('2026-06-10').some((b) => b.taskId === taskA.id)).toBe(true);
    await vi.waitFor(() =>
      expect(body.find('[data-testid="plan-draft-dialog"]').exists()).toBe(false),
    );

    // 3. Re-Suggest Rest of Day (Cancel -> zero writes)
    const beforeReplan = schedule.blocksForDate('2026-06-10').length;
    await openDayOptions();
    await body.find('[data-testid="dashboard-resuggest-btn"]').trigger('click');
    await vi.waitFor(() =>
      expect(body.find('[data-testid="replan-include-flexible-toggle"]').exists()).toBe(true),
    );
    await body.find('[data-testid="plan-cancel-btn"]').trigger('click');
    await vi.waitFor(() =>
      expect(body.find('[data-testid="plan-draft-dialog"]').exists()).toBe(false),
    );
    expect(schedule.blocksForDate('2026-06-10')).toHaveLength(beforeReplan);

    // 4. Evening Wrap-Up via Day Options popover -> verify completion badges inside Insights Drawer
    await openDayOptions();
    await body.find('[data-testid="dashboard-evening-wrapup-btn"]').trigger('click');
    await vi.waitFor(() =>
      expect(body.find('[data-testid="evening-wrapup-dialog"]').exists()).toBe(true),
    );
    const noteInput = body.find(`[data-testid="wrapup-leftoff-${taskA.id}"]`);
    expect(noteInput.exists()).toBe(true);
    await noteInput.setValue('All sidebar specs verified');
    await body.find('[data-testid="wrapup-submit-btn"]').trigger('click');
    await vi.waitFor(() =>
      expect(schedule.getDailyLog('2026-06-10')?.eveningReconciled).toBe(true),
    );
    await vi.waitFor(() =>
      expect(body.find('[data-testid="evening-wrapup-dialog"]').exists()).toBe(false),
    );
    expect(projects.visibleTasks.find((t) => t.id === taskA.id)?.leftOffNote).toBe(
      'All sidebar specs verified',
    );

    await wrapper.find('[data-testid="today-insights-btn"]').trigger('click');
    await vi.waitFor(() =>
      expect(body.find('[data-testid="day-insights-drawer"]').exists()).toBe(true),
    );
    expect(body.find('[data-testid="rpg-morning-status-badge"]').text()).toBe('Done');
    expect(body.find('[data-testid="rpg-evening-status-badge"]').text()).toBe('Done');
  });

  it('wires Auto-Fill and Re-Suggest buttons in AgendaView header toolbar to PlanDraftDialog', async () => {
    const projects = useProjectsStore();
    const schedule = useScheduleStore();
    schedule.setSelectedDate('2026-06-10');

    const proj = await projects.createProject(
      { title: 'Audio Lab', kind: 'project', status: 'active' },
      '2026-06-01T08:00:00.000Z',
    );
    const task = await projects.createTask(
      {
        projectId: proj.id,
        title: 'Mix Drum Bus',
        size: 'M',
        statProfile: createStatVector({ creative: -2 }),
      },
      '2026-06-01T08:05:00.000Z',
    );
    await seedBlocks(
      [
        {
          date: '2026-06-10',
          label: 'Day Job',
          role: 'blocked',
          strictness: 'fixed',
          startMinute: 540,
          endMinute: 1020,
        },
      ],
      '2026-06-10T07:00:00.000Z',
    );

    const wrapper = trackMount(mount(AgendaView, { attachTo: document.body }));
    const body = new DOMWrapper(document.body);
    await flushPromises();

    await wrapper.find('[data-testid="day-options-trigger-btn"]').trigger('click');
    await vi.waitFor(() =>
      expect(body.find('[data-testid="dashboard-autofill-btn"]').exists()).toBe(true),
    );
    await body.find('[data-testid="dashboard-autofill-btn"]').trigger('click');
    await vi.waitFor(() =>
      expect(body.find('[data-testid="plan-draft-dialog"]').exists()).toBe(true),
    );
    await body.find('[data-testid="plan-apply-btn"]').trigger('click');
    await vi.waitFor(() =>
      expect(schedule.blocksForDate('2026-06-10').some((b) => b.taskId === task.id)).toBe(true),
    );
    await vi.waitFor(() =>
      expect(body.find('[data-testid="plan-draft-dialog"]').exists()).toBe(false),
    );

    await wrapper.find('[data-testid="day-options-trigger-btn"]').trigger('click');
    await vi.waitFor(() =>
      expect(body.find('[data-testid="dashboard-resuggest-btn"]').exists()).toBe(true),
    );
    await body.find('[data-testid="dashboard-resuggest-btn"]').trigger('click');
    await vi.waitFor(() =>
      expect(body.find('[data-testid="replan-include-flexible-toggle"]').exists()).toBe(true),
    );
  });
});
