// @vitest-environment happy-dom
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { DOMWrapper, flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { createStatVector } from '@trycycle/shared';
import DonutClockView from '@/components/clock/DonutClockView.vue';
import { computeRingLayout } from '@/components/clock/clockFace';
import { TrycycleWebDB } from '@/db/dexie';
import { createEmptyDeltaPayload, type SyncTransport } from '@/services/syncClient';
import { useProjectsStore } from '@/stores/projects';
import { useScheduleStore } from '@/stores/schedule';
import { useSettingsStore } from '@/stores/settings';
import { useSyncStore } from '@/stores/sync';
import { useTemplatesStore } from '@/stores/templates';
import DashboardView from '@/views/DashboardView.vue';

const noopTransport: SyncTransport = {
  async pull() {
    return {
      ...createEmptyDeltaPayload(),
      serverTime: '2026-06-10T08:00:00.000Z',
    };
  },
  async push() {
    return { applied: 0, serverTime: '2026-06-10T08:00:00.000Z' };
  },
};

describe('DonutClockView & DashboardView (Slice 3.3)', () => {
  let database: TrycycleWebDB;
  let activeWrappers: VueWrapper[] = [];

  function trackMount<T extends VueWrapper>(wrapper: T): T {
    activeWrappers.push(wrapper);
    return wrapper;
  }

  beforeEach(() => {
    setActivePinia(createPinia());
    database = new TrycycleWebDB(`trycycle-donut-${Math.random().toString(36).slice(2)}`, {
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

  it('mounts fail-closed on an empty day with zero silent writes and stamps Standard Workday with continuous overnight Sleep arc', async () => {
    const templatesStore = useTemplatesStore();
    const scheduleStore = useScheduleStore();

    await templatesStore.createStarterSet('2026-06-10T07:00:00.000Z');
    // 2026-06-10 is Wednesday -> Standard Workday (includes overnight Sleep 23:00 -> 07:00)
    scheduleStore.setSelectedDate('2026-06-10');

    const wrapper = trackMount(mount(DonutClockView, { attachTo: document.body }));
    await flushPromises();

    // Fail-closed: zero silent DB writes on mount
    expect(await database.timeBlocks.count()).toBe(0);
    expect(wrapper.find('[data-testid="empty-day-banner"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="stamp-template-btn"]').text()).toContain(
      'Stamp Standard Workday',
    );
    expect(wrapper.find('[data-testid="donut-clock-svg"]').exists()).toBe(true);
    expect(wrapper.findAll('.donut-block-arc')).toHaveLength(0);

    // Click 1-click Stamp button
    await wrapper.find('[data-testid="stamp-template-btn"]').trigger('click');

    await vi.waitFor(() => {
      expect(wrapper.find('[data-testid="empty-day-banner"]').exists()).toBe(false);
    });

    const blocks = scheduleStore.blocksForDate('2026-06-10');
    expect(blocks.length).toBeGreaterThanOrEqual(4);
    expect(await database.timeBlocks.count()).toBe(blocks.length);

    const arcs = wrapper.findAll('.donut-block-arc');
    expect(arcs).toHaveLength(blocks.length);

    // Verify continuous overnight Sleep arc (23:00 -> 07:00) + keyboard accessibility
    const sleepBlock = blocks.find((b) => b.label === 'Sleep')!;
    expect(sleepBlock).toBeDefined();
    const sleepArc = wrapper.find(`[data-testid="donut-arc-${sleepBlock.id}"]`);
    expect(sleepArc.exists()).toBe(true);
    expect(sleepArc.attributes('data-crosses-midnight')).toBe('true');
    expect(sleepArc.attributes('d')).toBeTruthy();
    expect(sleepArc.attributes('tabindex')).toBe('0');
    expect(sleepArc.attributes('role')).toBe('button');
    expect(sleepArc.attributes('aria-label')).toContain('Sleep');

    // Open-gap wedges are keyboard accessible too
    const gapWedges = wrapper.findAll('.donut-gap-wedge');
    expect(gapWedges.length).toBeGreaterThan(0);
    expect(gapWedges[0]?.attributes('tabindex')).toBe('0');
    expect(gapWedges[0]?.attributes('role')).toBe('button');
    expect(gapWedges[0]?.attributes('aria-label')).toContain('Open window');
  });

  it('switches visual lenses (Hybrid -> Block Role -> Muscle / Fatigue) and updates arc styling attributes', async () => {
    const scheduleStore = useScheduleStore();
    scheduleStore.setSelectedDate('2026-06-10');

    const dayJob = await scheduleStore.createBlock(
      {
        date: '2026-06-10',
        label: 'Day Job',
        role: 'blocked',
        strictness: 'fixed',
        startMinute: 540,
        endMinute: 1020,
        statProfile: createStatVector({ analytical: -3 }),
      },
      '2026-06-10T07:00:00.000Z',
    );

    const wrapper = trackMount(mount(DonutClockView, { attachTo: document.body }));
    const body = new DOMWrapper(document.body);
    await flushPromises();

    // Default Hybrid lens: blocked arc is hatched with SVG pattern url
    let arc = wrapper.find(`[data-testid="donut-arc-${dayJob.id}"]`);
    expect(arc.attributes('data-lens')).toBe('hybrid');
    expect(arc.attributes('data-hatched')).toBe('true');
    expect(arc.attributes('fill')).toContain('url(#');

    // Open Day Options popover -> switch to Block Role lens
    await wrapper.find('[data-testid="day-options-trigger-btn"]').trigger('click');
    await vi.waitFor(() => {
      expect(body.find('[data-testid="lens-btn-role"]').exists()).toBe(true);
    });
    await body.find('[data-testid="lens-btn-role"]').trigger('click');
    await flushPromises();
    arc = wrapper.find(`[data-testid="donut-arc-${dayJob.id}"]`);
    expect(arc.attributes('data-lens')).toBe('role');
    expect(arc.attributes('data-hatched')).toBe('false');
    expect(arc.attributes('fill')).not.toContain('url(#');

    // Switch to Muscle / Fatigue lens (uses analytical swatch on active dark/light palette)
    await body.find('[data-testid="lens-btn-muscle"]').trigger('click');
    await flushPromises();
    arc = wrapper.find(`[data-testid="donut-arc-${dayJob.id}"]`);
    expect(arc.attributes('data-lens')).toBe('muscle');
    expect(arc.attributes('data-hatched')).toBe('false');
    expect(arc.attributes('fill')).toBe(useSettingsStore().activePalette.muscles.analytical.fill);
  });

  it('toggles up to 3 outer concentric comparison rings (Template Baseline, Yesterday, Morning Plan)', async () => {
    const templatesStore = useTemplatesStore();
    const scheduleStore = useScheduleStore();

    await templatesStore.createStarterSet('2026-06-10T07:00:00.000Z');
    scheduleStore.setSelectedDate('2026-06-10');
    await scheduleStore.stampTemplateForDate('2026-06-10', '2026-06-10T07:05:00.000Z');
    await scheduleStore.createBlock(
      {
        date: '2026-06-09',
        label: 'Yesterday Deep Work',
        role: 'project',
        strictness: 'flexible',
        startMinute: 600,
        endMinute: 720,
        statProfile: createStatVector({ creative: -2 }),
      },
      '2026-06-09T09:00:00.000Z',
    );

    const wrapper = trackMount(mount(DonutClockView, { attachTo: document.body }));
    const body = new DOMWrapper(document.body);
    await flushPromises();

    expect(wrapper.findAll('.comparison-ring')).toHaveLength(0);

    // Open Day Options popover
    await wrapper.find('[data-testid="day-options-trigger-btn"]').trigger('click');
    await vi.waitFor(() => {
      expect(body.find('[data-testid="save-morning-plan-btn"]').exists()).toBe(true);
    });

    // Save morning plan snapshot
    await body.find('[data-testid="save-morning-plan-btn"]').trigger('click');
    await flushPromises();

    // Toggle Template Baseline, Yesterday, and Morning Plan (3 outer rings)
    await body.find('[data-testid="ring-toggle-template-baseline"]').trigger('click');
    await body.find('[data-testid="ring-toggle-yesterday"]').trigger('click');
    await body.find('[data-testid="ring-toggle-morning-plan"]').trigger('click');
    await flushPromises();

    expect(wrapper.find('[data-testid="comparison-ring-template-baseline"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="comparison-ring-yesterday"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="comparison-ring-morning-plan"]').exists()).toBe(true);
    expect(wrapper.findAll('.comparison-ring')).toHaveLength(3);

    // 4th preset is disabled while 3 rings are active
    expect(
      body.find('[data-testid="ring-toggle-last-same-weekday"]').attributes('disabled'),
    ).toBeDefined();

    // Un-toggle Yesterday removes that outer ring group cleanly
    await body.find('[data-testid="ring-toggle-yesterday"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-testid="comparison-ring-yesterday"]').exists()).toBe(false);
    expect(wrapper.findAll('.comparison-ring')).toHaveLength(2);
    expect(
      body.find('[data-testid="ring-toggle-last-same-weekday"]').attributes('disabled'),
    ).toBeUndefined();
  });

  it('opens BlockDetailPopover on arc click to mark Done and opens GapSuggestionsPopover on gap click to schedule a task', async () => {
    const projectsStore = useProjectsStore();
    const scheduleStore = useScheduleStore();
    scheduleStore.setSelectedDate('2026-06-10');

    const project = await projectsStore.createProject(
      { title: 'Synth Build', kind: 'project', status: 'active' },
      '2026-06-10T07:00:00.000Z',
    );
    const task = await projectsStore.createTask(
      {
        projectId: project.id,
        title: 'Solder Oscillator PCB',
        size: 'M',
        statProfile: createStatVector({ creative: -2, physical: -1 }),
      },
      '2026-06-10T07:01:00.000Z',
    );

    const morningBlock = await scheduleStore.createBlock(
      {
        date: '2026-06-10',
        label: 'Morning Standup',
        role: 'routine',
        strictness: 'fixed',
        startMinute: 540,
        endMinute: 600,
        statProfile: createStatVector({ social: -1 }),
      },
      '2026-06-10T07:02:00.000Z',
    );

    const wrapper = trackMount(mount(DonutClockView, { attachTo: document.body }));
    const body = new DOMWrapper(document.body);
    await flushPromises();

    // 1. Click arc -> BlockDetailPopover opens -> click Done
    await wrapper.find(`[data-testid="donut-arc-${morningBlock.id}"]`).trigger('click');
    await vi.waitFor(() => {
      expect(body.find('[data-testid="block-detail-popover"]').exists()).toBe(true);
    });

    await body.find('[data-testid="block-status-done"]').trigger('click');
    await vi.waitFor(async () => {
      expect((await database.timeBlocks.get(morningBlock.id))?.status).toBe('done');
    });

    // Close detail popover via Escape key / close button before opening gap popover
    const closeBtn = body.find('button[aria-label="Close"]');
    if (closeBtn.exists()) {
      await closeBtn.trigger('click');
    }

    // 2. Click open gap (600..1440) -> GapSuggestionsPopover opens -> schedule ranked task
    const afternoonGap = wrapper.find('[data-testid="donut-gap-600-1440"]');
    expect(afternoonGap.exists()).toBe(true);
    await afternoonGap.trigger('click');

    await vi.waitFor(() => {
      expect(body.find(`[data-testid="schedule-suggestion-btn-${task.id}"]`).exists()).toBe(true);
    });

    await body.find(`[data-testid="schedule-suggestion-btn-${task.id}"]`).trigger('click');

    await vi.waitFor(() => {
      expect(scheduleStore.blocksForDate('2026-06-10')).toHaveLength(2);
    });

    const scheduled = scheduleStore.blocksForDate('2026-06-10').find((b) => b.taskId === task.id)!;
    expect(scheduled.label).toBe('Solder Oscillator PCB');
    expect(scheduled.startMinute).toBe(600);
    expect(scheduled.endMinute).toBe(1440);
    expect(wrapper.find(`[data-testid="donut-arc-${scheduled.id}"]`).exists()).toBe(true);
  });

  it('renders live simulated 5-muscle reserves and red-zone warning on DashboardView', async () => {
    const scheduleStore = useScheduleStore();
    scheduleStore.setSelectedDate('2026-06-10');

    // 4 hours of intense analytical drain (-3 * 8 * 4 = -96 -> drops to 4%, inside red-zone)
    await scheduleStore.createBlock(
      {
        date: '2026-06-10',
        label: 'Marathon Debugging',
        role: 'project',
        strictness: 'flexible',
        startMinute: 540,
        endMinute: 780,
        statProfile: createStatVector({ analytical: -3 }),
      },
      '2026-06-10T08:00:00.000Z',
    );

    const wrapper = trackMount(
      mount(DashboardView, {
        attachTo: document.body,
        global: {
          stubs: {
            RouterLink: {
              template: '<a><slot /></a>',
            },
          },
        },
      }),
    );
    await flushPromises();

    expect(wrapper.find('[data-testid="donut-clock-view"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="dashboard-rpg-reserves-card"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="dashboard-reserve-analytical"]').text()).toBe('4%');
    expect(wrapper.find('[data-testid="dashboard-reserve-physical"]').text()).toBe('100%');
    expect(wrapper.find('[aria-label="analytical red-zone warning"]').exists()).toBe(true);
  });

  it('activates open gap via keyboard Enter and propagates live hover preview deltas to DashboardView', async () => {
    const projectsStore = useProjectsStore();
    const scheduleStore = useScheduleStore();
    scheduleStore.setSelectedDate('2026-06-10');

    const project = await projectsStore.createProject(
      { title: 'Fitness', kind: 'project', status: 'active' },
      '2026-06-10T07:00:00.000Z',
    );
    await projectsStore.createTask(
      {
        projectId: project.id,
        title: 'Trail Run',
        size: 'M',
        statProfile: createStatVector({ physical: -3 }),
      },
      '2026-06-10T07:01:00.000Z',
    );
    await scheduleStore.createBlock(
      {
        date: '2026-06-10',
        label: 'Morning Prep',
        role: 'routine',
        strictness: 'fixed',
        startMinute: 480,
        endMinute: 540,
        statProfile: createStatVector(),
      },
      '2026-06-10T07:02:00.000Z',
    );

    const wrapper = trackMount(
      mount(DashboardView, {
        attachTo: document.body,
        global: {
          stubs: {
            RouterLink: {
              template: '<a><slot /></a>',
            },
          },
        },
      }),
    );
    const body = new DOMWrapper(document.body);
    await flushPromises();

    // Activate gap wedge 540..1440 via keyboard Enter
    const gap = wrapper.find('[data-testid="donut-gap-540-1440"]');
    expect(gap.exists()).toBe(true);
    await gap.trigger('keydown', { key: 'Enter' });

    await vi.waitFor(() => {
      expect(body.find('[data-testid="gap-suggestions-popover"]').exists()).toBe(true);
    });

    // Live hover preview delta from GapSuggestionsPopover updates DashboardView physical reserve
    await vi.waitFor(() => {
      expect(wrapper.find('[data-testid="dashboard-reserve-delta-physical"]').exists()).toBe(true);
    });
    expect(wrapper.find('[data-testid="dashboard-reserve-delta-physical"]').text()).toContain('-');
  });

  it('preserves arc DOM node on pointer tap (<5px) to open popover, and commits 15-min clamped pointer drag & resize', async () => {
    const scheduleStore = useScheduleStore();
    scheduleStore.setSelectedDate('2026-06-10');

    const focusBlock = await scheduleStore.createBlock(
      {
        date: '2026-06-10',
        label: 'Focus Block',
        role: 'project',
        strictness: 'flexible',
        startMinute: 360,
        endMinute: 420,
        statProfile: createStatVector({ analytical: -2 }),
      },
      '2026-06-10T06:00:00.000Z',
    );
    await scheduleStore.createBlock(
      {
        date: '2026-06-10',
        label: 'Neighbor Meeting',
        role: 'blocked',
        strictness: 'fixed',
        startMinute: 540,
        endMinute: 600,
        statProfile: createStatVector({ social: -1 }),
      },
      '2026-06-10T06:01:00.000Z',
    );

    const wrapper = trackMount(mount(DonutClockView, { attachTo: document.body }));
    const body = new DOMWrapper(document.body);
    await flushPromises();

    // Hybrid legend inside Day Options popover includes Rest swatch
    await wrapper.find('[data-testid="day-options-trigger-btn"]').trigger('click');
    await vi.waitFor(() => {
      expect(body.find('[data-testid="donut-lens-legend"]').exists()).toBe(true);
    });
    expect(body.find('[data-testid="donut-lens-legend"]').text()).toContain('Rest');
    await wrapper.find('[data-testid="day-options-trigger-btn"]').trigger('click');
    await flushPromises();

    const mockRect = () =>
      ({
        left: 0,
        top: 0,
        width: 480,
        height: 480,
        right: 480,
        bottom: 480,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }) as DOMRect;
    const svgNode = wrapper.find('[data-testid="donut-clock-svg"]').element as SVGSVGElement;
    vi.spyOn(svgNode, 'getBoundingClientRect').mockImplementation(mockRect);

    // 1. Tap (<5px): pointerdown -> tiny pointermove -> pointerup keeps same <path> node alive so click opens popover
    const arcBefore = wrapper.find(`[data-testid="donut-arc-${focusBlock.id}"]`).element;
    arcBefore.dispatchEvent(
      new PointerEvent('pointerdown', {
        bubbles: true,
        button: 0,
        pointerId: 1,
        clientX: 360,
        clientY: 240,
      }),
    );
    window.dispatchEvent(
      new PointerEvent('pointermove', { pointerId: 1, clientX: 362, clientY: 241 }),
    );
    window.dispatchEvent(
      new PointerEvent('pointerup', { pointerId: 1, clientX: 362, clientY: 241 }),
    );
    await flushPromises();

    const arcAfter = wrapper.find(`[data-testid="donut-arc-${focusBlock.id}"]`).element;
    expect(arcAfter).toBe(arcBefore);

    await wrapper.find(`[data-testid="donut-arc-${focusBlock.id}"]`).trigger('click');
    await vi.waitFor(() => {
      expect(body.find('[data-testid="block-detail-popover"]').exists()).toBe(true);
    });
    const closeBtn = body.find('button[aria-label="Close"]');
    if (closeBtn.exists()) await closeBtn.trigger('click');
    await flushPromises();

    // 2. Clamped pointer drag (>5px) under Noon-at-Top solar orientation:
    // 06:00 sits on the left (clientX:120, clientY:240); dragging clockwise toward 09:00 upper-left
    // (clientX:155, clientY:155 -> 315 deg from top = 09:00) clamps against the 09:00 neighbor at 08:00..09:00.
    const svgForDrag = wrapper.find('[data-testid="donut-clock-svg"]').element as SVGSVGElement;
    vi.spyOn(svgForDrag, 'getBoundingClientRect').mockImplementation(mockRect);

    const dragArc = wrapper.find(`[data-testid="donut-arc-${focusBlock.id}"]`).element;
    dragArc.dispatchEvent(
      new PointerEvent('pointerdown', {
        bubbles: true,
        button: 0,
        pointerId: 2,
        clientX: 120,
        clientY: 240,
      }),
    );
    window.dispatchEvent(
      new PointerEvent('pointermove', { pointerId: 2, clientX: 155, clientY: 155 }),
    );
    await flushPromises();
    expect(wrapper.find('[data-testid="clock-drag-readout"]').text()).toContain('Clamped');

    window.dispatchEvent(
      new PointerEvent('pointerup', { pointerId: 2, clientX: 155, clientY: 155 }),
    );
    await vi.waitFor(async () => {
      const updated = await database.timeBlocks.get(focusBlock.id);
      expect(updated?.startMinute).toBe(480);
      expect(updated?.endMinute).toBe(540);
    });
  });

  it('fills the SVG canvas radius proportionally across 0..3 rings and switches 24h vs 12h clock labels', async () => {
    for (const outerCount of [0, 1, 2, 3]) {
      const layout = computeRingLayout(600, outerCount);
      const outermost =
        outerCount === 0
          ? layout.innerRingEnd
          : layout.innerRingEnd + outerCount * (layout.ringGap + layout.outerRingWidth);
      expect(outermost).toBeGreaterThanOrEqual(252);
      expect(outermost).toBeLessThanOrEqual(260);
    }

    const settings = useSettingsStore();
    const wrapper = trackMount(mount(DonutClockView, { attachTo: document.body }));

    const labels24 = wrapper.findAll('.clock-hour-label').map((el) => el.text());
    expect(labels24).toContain('0');
    expect(labels24).toContain('18');
    expect(wrapper.find('[data-testid="clock-telemetry-bezel"]').text()).toContain('12:00 · NOON');

    await settings.setUse24HourClock(false);
    await flushPromises();

    const labels12 = wrapper.findAll('.clock-hour-label').map((el) => el.text());
    expect(labels12).toContain('12a');
    expect(labels12).toContain('6p');
    expect(labels12).toContain('2p');
    expect(wrapper.find('[data-testid="clock-telemetry-bezel"]').text()).toContain('12P · NOON');

    // Verify solar orientation: Noon (12p) & Sun sit at top (y < 0), Midnight (12a) & Moon at bottom (y > 0),
    // Sunrise (6a) on left (x < 0), and Sunset (6p) on right (x > 0).
    const labelPos = new Map(
      wrapper
        .findAll('.clock-hour-label')
        .map((el) => [el.text(), { x: Number(el.attributes('x')), y: Number(el.attributes('y')) }]),
    );
    expect(labelPos.get('12p')!.y).toBeLessThan(0);
    expect(labelPos.get('12a')!.y).toBeGreaterThan(0);
    expect(labelPos.get('6a')!.x).toBeLessThan(0);
    expect(labelPos.get('6p')!.x).toBeGreaterThan(0);
    expect(Number(wrapper.find('.sun-disc').attributes('cy'))).toBeLessThan(0);
    expect(Number(wrapper.find('.moon').attributes('cy'))).toBeGreaterThan(0);
  });

  it('clears the selected day with 2-click confirm and restores the empty-day Stamp banner', async () => {
    const templates = useTemplatesStore();
    const schedule = useScheduleStore();
    await templates.createStarterSet('2026-06-01T00:00:00.000Z');
    schedule.setSelectedDate('2026-06-10'); // Wednesday -> Standard Workday
    await schedule.stampTemplateForDate('2026-06-10', '2026-06-10T07:00:00.000Z');

    const wrapper = trackMount(mount(DonutClockView, { attachTo: document.body }));
    const body = new DOMWrapper(document.body);
    expect(wrapper.find('[data-testid="empty-day-banner"]').exists()).toBe(false);

    // Open Day Options popover -> Clear Day with 2-click confirm
    await wrapper.find('[data-testid="day-options-trigger-btn"]').trigger('click');
    await vi.waitFor(() => {
      expect(body.find('[data-testid="clock-clear-day-btn"]').exists()).toBe(true);
    });
    expect(body.find('[data-testid="clock-clear-day-btn"]').text()).toContain('Clear Day');

    // First click arms confirmation; blocks remain intact
    await body.find('[data-testid="clock-clear-day-btn"]').trigger('click');
    expect(body.find('[data-testid="clock-clear-day-btn"]').text()).toContain('Confirm Clear');
    expect(schedule.blocksForDate('2026-06-10').length).toBeGreaterThan(0);

    // Second click clears all blocks and restores the empty-day banner
    await body.find('[data-testid="clock-clear-day-btn"]').trigger('click');
    await vi.waitFor(() => {
      expect(wrapper.find('[data-testid="empty-day-banner"]').exists()).toBe(true);
    });
    expect(schedule.blocksForDate('2026-06-10')).toHaveLength(0);
    expect(wrapper.find('[data-testid="stamp-template-btn"]').exists()).toBe(true);
  });
});
