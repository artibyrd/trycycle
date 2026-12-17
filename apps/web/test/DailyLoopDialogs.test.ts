// @vitest-environment happy-dom
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { DOMWrapper, flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { createStatVector, type DailyLog, type TimeBlock } from '@trycycle/shared';
import MorningCheckInDialog from '@/components/daily/MorningCheckInDialog.vue';
import PlanDraftDialog from '@/components/daily/PlanDraftDialog.vue';
import EveningWrapUpDialog from '@/components/daily/EveningWrapUpDialog.vue';
import { TrycycleWebDB } from '@/db/dexie';
import { createEmptyDeltaPayload, type SyncTransport } from '@/services/syncClient';
import { useDailyLoopStore } from '@/stores/dailyLoop';
import { useProjectsStore } from '@/stores/projects';
import { useScheduleStore } from '@/stores/schedule';
import { useSettingsStore } from '@/stores/settings';
import { useSyncStore } from '@/stores/sync';
import { useTemplatesStore } from '@/stores/templates';

const noopTransport: SyncTransport = {
  async pull() {
    return { ...createEmptyDeltaPayload(), serverTime: '2026-06-11T08:00:00.000Z' };
  },
  async push() {
    return { applied: 0, serverTime: '2026-06-11T08:00:00.000Z' };
  },
};

describe('DailyLoopDialogs (Slice 4.3)', () => {
  let database: TrycycleWebDB;
  let activeWrappers: VueWrapper[] = [];

  function trackMount<T extends VueWrapper>(wrapper: T): T {
    activeWrappers.push(wrapper);
    return wrapper;
  }

  beforeEach(() => {
    setActivePinia(createPinia());
    database = new TrycycleWebDB(`trycycle-daily-dialogs-${Math.random().toString(36).slice(2)}`, {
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

  it('pre-fills MorningCheckInDialog from yesterday red-zone carryover, overrides template, stamps blocks & saves snapshot', async () => {
    const schedule = useScheduleStore();
    const templates = useTemplatesStore();
    const dailyLoop = useDailyLoopStore();

    const starters = await templates.createStarterSet('2026-06-01T00:00:00.000Z');
    const dayOffTemplate = starters.find((t) => t.name === 'Day Off')!;

    const marathon = await schedule.createBlock(
      {
        date: '2026-06-10',
        label: 'Deep Debug Marathon',
        role: 'project',
        strictness: 'flexible',
        startMinute: 600,
        endMinute: 840,
        statProfile: createStatVector({ analytical: -3 }),
      },
      '2026-06-10T08:00:00.000Z',
    );
    await schedule.createBlock(
      {
        date: '2026-06-10',
        label: 'Sleep',
        role: 'rest',
        strictness: 'fixed',
        startMinute: 1410,
        endMinute: 330,
      },
      '2026-06-10T08:05:00.000Z',
    );
    await dailyLoop.completeEveningWrapUp(
      {
        dateStr: '2026-06-10',
        blockUpdates: [{ blockId: marathon.id, status: 'done' }],
        completedTaskIds: [],
        leftOffNotes: {},
      },
      '2026-06-10T22:00:00.000Z',
    );

    const wrapper = trackMount(
      mount(MorningCheckInDialog, {
        props: { open: true, date: '2026-06-11' },
        attachTo: document.body,
      }),
    );
    const body = new DOMWrapper(document.body);
    await flushPromises();

    const banner = body.find('[data-testid="morning-carryover-banner"]');
    expect(banner.text()).toContain('Sleep 6h');
    expect(banner.text().toLowerCase()).toContain('analytical');

    const analyticalSlider = body.find('[data-testid="morning-slider-analytical"]');
    expect(Number((analyticalSlider.element as HTMLInputElement).value)).toBeLessThan(70);

    await analyticalSlider.setValue('80');
    await body.find('[data-testid="morning-template-override-select"]').setValue(dayOffTemplate.id);
    expect(
      (body.find('[data-testid="morning-stamp-checkbox"]').element as HTMLInputElement).checked,
    ).toBe(true);
    expect(
      (body.find('[data-testid="morning-snapshot-checkbox"]').element as HTMLInputElement).checked,
    ).toBe(true);

    await body.find('[data-testid="morning-checkin-dialog"]').trigger('submit');

    await vi.waitFor(() => {
      expect(wrapper.emitted('completed')).toHaveLength(1);
      expect(wrapper.emitted('update:open')?.[0]).toEqual([false]);
    });
    await flushPromises();

    const savedLog = schedule.getDailyLog('2026-06-11')!;
    expect(savedLog.morningCheckedIn).toBe(true);
    expect(savedLog.morningStats.analytical).toBe(80);
    expect(savedLog.isTemplateOverride).toBe(true);
    expect(savedLog.templateId).toBe(dayOffTemplate.id);
    expect(savedLog.morningPlanSnapshot?.length).toBe(dayOffTemplate.slots.length);
    expect(schedule.blocksForDate('2026-06-11')).toHaveLength(dayOffTemplate.slots.length);
    expect((wrapper.emitted('completed')?.[0]?.[0] as DailyLog).date).toBe('2026-06-11');
  });

  it('previews Auto-Fill in PlanDraftDialog with live 5-stat recalculation, zero writes on Cancel, and selective Apply', async () => {
    const projects = useProjectsStore();
    const schedule = useScheduleStore();
    await useSettingsStore().setUse24HourClock(false);

    const proj = await projects.createProject(
      { title: 'Side App', kind: 'project', status: 'active' },
      '2026-06-01T08:00:00.000Z',
    );
    const analyticalTask = await projects.createTask(
      {
        projectId: proj.id,
        title: 'Write Compiler Pass',
        size: 'L',
        statProfile: createStatVector({ analytical: -3 }),
      },
      '2026-06-01T08:01:00.000Z',
    );
    const physicalTask = await projects.createTask(
      {
        projectId: proj.id,
        title: 'Organize Workbench',
        size: 'S',
        statProfile: createStatVector({ physical: -1 }),
      },
      '2026-06-01T08:02:00.000Z',
    );

    // Fixed blocks leave a single open gap 17:00 - 20:00 (1020..1200)
    for (const [label, role, startMinute, endMinute] of [
      ['Morning Rest', 'rest', 0, 540],
      ['Day Job', 'blocked', 540, 1020],
      ['Wind Down', 'rest', 1200, 1440],
    ] as const) {
      await schedule.createBlock(
        { date: '2026-06-11', label, role, strictness: 'fixed', startMinute, endMinute },
        '2026-06-11T06:00:00.000Z',
      );
    }

    const wrapper = trackMount(
      mount(PlanDraftDialog, {
        props: { open: true, date: '2026-06-11', mode: 'auto-fill' },
        attachTo: document.body,
      }),
    );
    const body = new DOMWrapper(document.body);
    await flushPromises();

    expect(body.find('[data-testid="plan-draft-dialog"]').text()).toContain('5:00 PM');

    const findCb = (taskId: string) =>
      body
        .findAll('[data-testid^="plan-proposal-checkbox-"]')
        .find((el) => el.attributes('data-testid')?.includes(taskId))!;
    expect(findCb(physicalTask.id)).toBeDefined();

    const beforeStat = Number.parseInt(
      body.find('[data-testid="plan-projected-stat-analytical"]').text(),
      10,
    );
    expect(beforeStat).toBeLessThan(100);

    await findCb(analyticalTask.id).setValue(false);
    await flushPromises();
    expect(
      Number.parseInt(body.find('[data-testid="plan-projected-stat-analytical"]').text(), 10),
    ).toBe(100);

    // Cancel makes ZERO writes to Dexie
    await body.find('[data-testid="plan-cancel-btn"]').trigger('click');
    await flushPromises();
    expect(await database.timeBlocks.count()).toBe(3);
    expect(wrapper.emitted('applied')).toBeUndefined();
    expect(wrapper.emitted('update:open')?.[0]).toEqual([false]);

    // Re-open, uncheck analyticalTask, Apply -> persists ONLY physicalTask
    await wrapper.setProps({ open: false });
    await flushPromises();
    await wrapper.setProps({ open: true });
    await flushPromises();

    await findCb(analyticalTask.id).setValue(false);
    await flushPromises();
    await body.find('[data-testid="plan-apply-btn"]').trigger('click');

    await vi.waitFor(() => {
      expect(wrapper.emitted('applied')).toHaveLength(1);
    });
    await flushPromises();

    const labels = schedule.blocksForDate('2026-06-11').map((b) => b.label);
    expect(labels).toContain('Organize Workbench');
    expect(labels).not.toContain('Write Compiler Pass');
    expect((wrapper.emitted('applied')?.[0]?.[0] as TimeBlock[]).map((b) => b.label)).toEqual([
      'Organize Workbench',
    ]);
  });

  it('re-suggests rest of day in replan mode, rounding anchor UP and only tombstoning flexible blocks overlapping checked proposals', async () => {
    const projects = useProjectsStore();
    const schedule = useScheduleStore();

    const proj = await projects.createProject(
      { title: 'Home Lab', kind: 'project', status: 'active' },
      '2026-06-01T08:00:00.000Z',
    );
    const task = await projects.createTask(
      {
        projectId: proj.id,
        title: 'WireGuard Tunnel',
        size: 'M',
        statProfile: createStatVector({ analytical: -2 }),
      },
      '2026-06-01T08:01:00.000Z',
    );

    const fixedJob = await schedule.createBlock(
      {
        date: '2026-06-11',
        label: 'Day Job',
        role: 'blocked',
        strictness: 'fixed',
        startMinute: 540,
        endMinute: 1020,
      },
      '2026-06-11T06:00:00.000Z',
    );
    const earlyFlex = await schedule.createBlock(
      {
        date: '2026-06-11',
        label: 'Old Flexible Chore',
        role: 'routine',
        strictness: 'flexible',
        startMinute: 1020,
        endMinute: 1200,
      },
      '2026-06-11T06:01:00.000Z',
    );
    const lateFlex = await schedule.createBlock(
      {
        date: '2026-06-11',
        label: 'Late Evening Reading',
        role: 'routine',
        strictness: 'flexible',
        startMinute: 1200,
        endMinute: 1440,
      },
      '2026-06-11T06:02:00.000Z',
    );

    // initialCurrentMinute=1010 (16:50) rounds UP to 1020 (17:00) and hides earlier options
    const wrapper = trackMount(
      mount(PlanDraftDialog, {
        props: { open: true, date: '2026-06-11', mode: 'replan', initialCurrentMinute: 1010 },
        attachTo: document.body,
      }),
    );
    const body = new DOMWrapper(document.body);
    await flushPromises();

    const anchorSelect = body.find('[data-testid="replan-anchor-select"]');
    expect((anchorSelect.element as HTMLSelectElement).value).toBe('1020');
    const optionValues = anchorSelect
      .findAll('option')
      .map((opt) => Number((opt.element as HTMLOptionElement).value));
    expect(Math.min(...optionValues)).toBe(1020);

    // With includeFlexible=false, 17:00-24:00 is occupied -> no proposals
    expect(body.find('[data-testid="plan-draft-empty"]').exists()).toBe(true);

    // Enable includeFlexible -> WireGuard Tunnel (17:00-18:00) overlaps only earlyFlex, NOT lateFlex
    await body.find('[data-testid="replan-include-flexible-toggle"]').setValue(true);
    await flushPromises();

    const replacedBanner = body.find('[data-testid="plan-replaced-blocks-banner"]');
    expect(replacedBanner.text()).toContain('Old Flexible Chore');
    expect(replacedBanner.text()).not.toContain('Late Evening Reading');

    // Unchecking the proposal disables Apply (0) and clears replaced banner (no surprise deletes!)
    const proposalCb = body
      .findAll('[data-testid^="plan-proposal-checkbox-"]')
      .find((el) => el.attributes('data-testid')?.includes(task.id))!;
    await proposalCb.setValue(false);
    await flushPromises();
    expect(body.find('[data-testid="plan-apply-btn"]').attributes('disabled')).toBeDefined();
    expect(body.find('[data-testid="plan-replaced-blocks-banner"]').exists()).toBe(false);

    // Re-check and Apply -> earlyFlex tombstoned, fixedJob & lateFlex preserved
    await proposalCb.setValue(true);
    await flushPromises();
    await body.find('[data-testid="plan-apply-btn"]').trigger('click');

    await vi.waitFor(() => {
      expect(wrapper.emitted('applied')).toHaveLength(1);
    });
    await flushPromises();

    const visibleAfter = schedule.blocksForDate('2026-06-11');
    expect(visibleAfter.some((b) => b.id === fixedJob.id)).toBe(true);
    expect(visibleAfter.some((b) => b.id === lateFlex.id)).toBe(true);
    expect(visibleAfter.some((b) => b.id === earlyFlex.id)).toBe(false);
    expect(visibleAfter.some((b) => b.label === 'WireGuard Tunnel')).toBe(true);
    expect((await database.timeBlocks.get(earlyFlex.id))?.deletedAt).not.toBeNull();
  });

  it('reconciles blocks, nudges duration, saves leftOffNote & task completion, and records endingStats in EveningWrapUpDialog', async () => {
    const projects = useProjectsStore();
    const schedule = useScheduleStore();

    const oneOffProj = await projects.createProject(
      { title: 'Trycycle v2', kind: 'project', status: 'active' },
      '2026-06-01T08:00:00.000Z',
    );
    const unfinishedTask = await projects.createTask(
      {
        projectId: oneOffProj.id,
        title: 'Build Dialogs',
        size: 'M',
        statProfile: createStatVector({ analytical: -3 }),
      },
      '2026-06-01T08:01:00.000Z',
    );
    const finishableTask = await projects.createTask(
      {
        projectId: oneOffProj.id,
        title: 'Write Spec Doc',
        size: 'S',
        statProfile: createStatVector({ executive: -1 }),
      },
      '2026-06-01T08:02:00.000Z',
    );
    const recurringProj = await projects.createProject(
      { title: 'Chores', kind: 'recurring', status: 'active' },
      '2026-06-01T08:03:00.000Z',
    );
    const recurringTask = await projects.createTask(
      {
        projectId: recurringProj.id,
        title: 'Dishes',
        size: 'S',
        recurrenceCadence: 'daily',
        statProfile: createStatVector({ physical: -1 }),
      },
      '2026-06-01T08:04:00.000Z',
    );

    const heavyBlock = await schedule.createBlock(
      {
        date: '2026-06-11',
        label: 'Build Dialogs',
        role: 'project',
        strictness: 'flexible',
        startMinute: 540,
        endMinute: 780,
        taskId: unfinishedTask.id,
        projectId: oneOffProj.id,
        statProfile: createStatVector({ analytical: -3 }),
      },
      '2026-06-11T08:00:00.000Z',
    );
    const docBlock = await schedule.createBlock(
      {
        date: '2026-06-11',
        label: 'Write Spec Doc',
        role: 'project',
        strictness: 'flexible',
        startMinute: 840,
        endMinute: 900,
        taskId: finishableTask.id,
        projectId: oneOffProj.id,
        statProfile: createStatVector({ executive: -1 }),
      },
      '2026-06-11T08:01:00.000Z',
    );
    const choreBlock = await schedule.createBlock(
      {
        date: '2026-06-11',
        label: 'Dishes',
        role: 'routine',
        strictness: 'flexible',
        startMinute: 1140,
        endMinute: 1170,
        taskId: recurringTask.id,
        projectId: recurringProj.id,
        statProfile: createStatVector({ physical: -1 }),
      },
      '2026-06-11T08:02:00.000Z',
    );

    const wrapper = trackMount(
      mount(EveningWrapUpDialog, {
        props: { open: true, date: '2026-06-11' },
        attachTo: document.body,
      }),
    );
    const body = new DOMWrapper(document.body);
    await flushPromises();

    expect(body.find('[data-testid="wrapup-redzone-warning"]').exists()).toBe(true);
    expect(body.find('[data-testid="wrapup-ending-stat-analytical"]').text()).toBe('4%');
    expect(body.find(`[data-testid="wrapup-complete-task-${recurringTask.id}"]`).exists()).toBe(
      false,
    );

    await body.find(`[data-testid="wrapup-status-${heavyBlock.id}-skipped"]`).trigger('click');
    await flushPromises();
    expect(body.find('[data-testid="wrapup-ending-stat-analytical"]').text()).toBe('100%');
    expect(body.find('[data-testid="wrapup-redzone-warning"]').exists()).toBe(false);

    await body.find(`[data-testid="wrapup-status-${heavyBlock.id}-done"]`).trigger('click');
    await body.find(`[data-testid="wrapup-status-${docBlock.id}-done"]`).trigger('click');
    await body.find(`[data-testid="wrapup-grow-${docBlock.id}"]`).trigger('click');
    await body.find(`[data-testid="wrapup-status-${choreBlock.id}-skipped"]`).trigger('click');
    await body
      .find(`[data-testid="wrapup-leftoff-${unfinishedTask.id}"]`)
      .setValue('Finished 3 dialogs; run QA next');
    await body.find(`[data-testid="wrapup-complete-task-${finishableTask.id}"]`).setValue(true);

    await body.find('[data-testid="evening-wrapup-dialog"]').trigger('submit');

    await vi.waitFor(() => {
      expect(wrapper.emitted('completed')).toHaveLength(1);
      expect(wrapper.emitted('update:open')?.[0]).toEqual([false]);
    });
    await flushPromises();

    const log = schedule.getDailyLog('2026-06-11')!;
    expect(log.eveningReconciled).toBe(true);
    expect(log.endingStats?.analytical).toBe(4);
    expect((await database.timeBlocks.get(heavyBlock.id))?.status).toBe('done');
    expect((await database.timeBlocks.get(docBlock.id))?.endMinute).toBe(915);
    expect((await database.timeBlocks.get(choreBlock.id))?.status).toBe('skipped');
    expect(projects.visibleTasks.find((t) => t.id === unfinishedTask.id)?.leftOffNote).toBe(
      'Finished 3 dialogs; run QA next',
    );
    expect(projects.visibleTasks.find((t) => t.id === unfinishedTask.id)?.done).toBe(false);
    expect(projects.visibleTasks.find((t) => t.id === finishableTask.id)?.done).toBe(true);
  });
});
