// @vitest-environment happy-dom
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { DOMWrapper, flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { createStatVector } from '@trycycle/shared';
import { TrycycleWebDB } from '@/db/dexie';
import { createEmptyDeltaPayload, type SyncTransport } from '@/services/syncClient';
import { useProjectsStore } from '@/stores/projects';
import { useScheduleStore } from '@/stores/schedule';
import { useSyncStore } from '@/stores/sync';
import { useTemplatesStore } from '@/stores/templates';
import TemplatesView from '@/views/TemplatesView.vue';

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

describe('TemplatesView Clock View & Switcher', () => {
  let database: TrycycleWebDB;
  let activeWrappers: VueWrapper[] = [];

  function trackMount<T extends VueWrapper>(wrapper: T): T {
    activeWrappers.push(wrapper);
    return wrapper;
  }

  beforeEach(() => {
    setActivePinia(createPinia());
    database = new TrycycleWebDB(`trycycle-tpl-clock-${Math.random().toString(36).slice(2)}`, {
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

  it('defaults to the interactive 24h template clock with continuous overnight arcs, no live time hand, and preserves view mode across template switches', async () => {
    const templatesStore = useTemplatesStore();
    await templatesStore.createStarterSet('2026-06-10T08:00:00.000Z');
    const workday = templatesStore.visibleTemplates.find((t) => t.name === 'Standard Workday')!;
    const weekend = templatesStore.visibleTemplates.find((t) => t.name === 'Weekend')!;

    const wrapper = trackMount(mount(TemplatesView, { attachTo: document.body }));
    await wrapper.find(`[data-testid="template-list-item-${workday.id}"]`).trigger('click');
    await flushPromises();

    // Default view is Clock
    const clockTab = wrapper.find('[data-testid="template-view-clock-tab"]');
    const listTab = wrapper.find('[data-testid="template-view-list-tab"]');
    expect(clockTab.exists()).toBe(true);
    expect(clockTab.attributes('aria-selected')).toBe('true');
    expect(listTab.attributes('aria-selected')).toBe('false');

    expect(wrapper.find('[data-testid="template-clock-view"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="donut-clock-svg"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="clock-time-hand"]').exists()).toBe(false);

    // Renders all Standard Workday slots including overnight Sleep arc
    expect(wrapper.findAll('.donut-block-arc')).toHaveLength(workday.slots.length);
    const sleepSlot = workday.slots.find((s) => s.label === 'Sleep')!;
    const sleepArc = wrapper.find(`[data-testid="donut-arc-${sleepSlot.id}"]`);
    expect(sleepArc.exists()).toBe(true);
    expect(sleepArc.attributes('data-crosses-midnight')).toBe('true');
    expect(sleepArc.attributes('aria-label')).toContain('Sleep');
    expect(sleepArc.attributes('aria-label')).not.toContain('planned');

    // Open gap wedges advertise adding a template slot
    const gapWedges = wrapper.findAll('.donut-gap-wedge');
    expect(gapWedges.length).toBeGreaterThan(0);
    expect(gapWedges[0]?.attributes('aria-label')).toContain('add a slot');

    // Resting whisper strip shows Fixed / Flexible / Open summary
    const statusStrip = wrapper.find('[data-testid="template-clock-status-strip"]');
    expect(statusStrip.text()).toContain('Fixed');
    expect(statusStrip.text()).toContain('Open');

    // ArrowRight on Clock tab switches to List tabpanel
    await clockTab.trigger('keydown', { key: 'ArrowRight' });
    await flushPromises();
    expect(listTab.attributes('aria-selected')).toBe('true');
    expect(wrapper.find('[data-testid="template-clock-view"]').exists()).toBe(false);
    expect(wrapper.findAll('[data-timeline-segment="true"]').length).toBeGreaterThan(0);

    // Switching to Weekend preserves List mode
    await wrapper.find(`[data-testid="template-list-item-${weekend.id}"]`).trigger('click');
    await flushPromises();
    expect(listTab.attributes('aria-selected')).toBe('true');

    // Click back to Clock -> renders Weekend's slots on the clock
    await clockTab.trigger('click');
    await flushPromises();
    expect(clockTab.attributes('aria-selected')).toBe('true');
    expect(wrapper.findAll('.donut-block-arc')).toHaveLength(weekend.slots.length);
  });

  it('creates a pre-filled slot by clicking an open gap wedge and defaults blank 24h ring clicks to 09:00-10:00', async () => {
    const templatesStore = useTemplatesStore();
    await templatesStore.createStarterSet('2026-06-10T08:00:00.000Z');
    const workday = templatesStore.visibleTemplates.find((t) => t.name === 'Standard Workday')!;
    const blank = await templatesStore.createTemplate(
      { name: 'Blank Blueprint', weekdays: [], slots: [] },
      '2026-06-10T08:01:00.000Z',
    );

    const wrapper = trackMount(mount(TemplatesView, { attachTo: document.body }));
    const body = new DOMWrapper(document.body);

    // Select Standard Workday (has 07:00-09:00 open gap: 420..540)
    await wrapper.find(`[data-testid="template-list-item-${workday.id}"]`).trigger('click');
    await flushPromises();

    const morningGap = wrapper.find('[data-testid="donut-gap-420-540"]');
    expect(morningGap.exists()).toBe(true);
    await morningGap.trigger('click');
    await flushPromises();

    // Dialog opens pre-filled to 420..540 with 5-muscle fine-tune matrix collapsed by default
    expect(
      (body.find('[data-testid="slot-start-select"]').element as HTMLSelectElement).value,
    ).toBe('420');
    expect((body.find('[data-testid="slot-end-select"]').element as HTMLSelectElement).value).toBe(
      '540',
    );
    expect(body.find('[data-testid="slot-stat-editor-panel"]').exists()).toBe(false);

    // 1-click preset updates energy summary; Fine-tune expands the 5-muscle matrix on demand
    await body.find('[data-testid="slot-preset-workout"]').trigger('click');
    await flushPromises();
    const statSummaryText = body.find('[data-testid="slot-stat-summary"]').text();
    expect(statSummaryText).toContain('Phys');
    expect(statSummaryText.toLowerCase()).not.toContain('anal');

    await body.find('[data-testid="toggle-stat-editor-btn"]').trigger('click');
    await flushPromises();
    expect(body.find('[data-testid="slot-stat-editor-panel"]').exists()).toBe(true);

    await body.find('[data-testid="slot-label-input"]').setValue('Morning Routine');
    await body.find('[data-testid="save-slot-btn"]').trigger('click');

    await vi.waitFor(async () => {
      const dbTpl = await database.dayTemplates.get(workday.id);
      expect(dbTpl?.slots.some((s) => s.label === 'Morning Routine')).toBe(true);
    });
    expect(wrapper.findAll('.donut-block-arc')).toHaveLength(workday.slots.length + 1);

    // Wait for dialog to close cleanly before clicking blank template's full-24h open ring
    await vi.waitFor(() => {
      expect(body.find('[data-testid="slot-label-input"]').exists()).toBe(false);
    });

    await wrapper.find(`[data-testid="template-list-item-${blank.id}"]`).trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-testid="template-clock-status-strip"]').text()).toContain(
      'No slots yet',
    );

    const fullDayGap = wrapper.find('[data-testid="donut-gap-0-1440"]');
    expect(fullDayGap.exists()).toBe(true);
    await fullDayGap.trigger('click');
    await flushPromises();

    expect(
      (body.find('[data-testid="slot-start-select"]').element as HTMLSelectElement).value,
    ).toBe('540');
    expect((body.find('[data-testid="slot-end-select"]').element as HTMLSelectElement).value).toBe(
      '600',
    );
  });

  it('edits and two-step deletes a slot directly by clicking its arc on the template clock', async () => {
    const templatesStore = useTemplatesStore();
    await templatesStore.createStarterSet('2026-06-10T08:00:00.000Z');
    const workday = templatesStore.visibleTemplates.find((t) => t.name === 'Standard Workday')!;
    const choresSlot = workday.slots.find((s) => s.label === 'House Chores')!;

    const wrapper = trackMount(mount(TemplatesView, { attachTo: document.body }));
    const body = new DOMWrapper(document.body);

    await wrapper.find(`[data-testid="template-list-item-${workday.id}"]`).trigger('click');
    await flushPromises();

    // 1-click on arc opens Edit dialog directly
    await wrapper.find(`[data-testid="donut-arc-${choresSlot.id}"]`).trigger('click');
    await flushPromises();

    const labelInput = body.find('[data-testid="slot-label-input"]');
    expect((labelInput.element as HTMLInputElement).value).toBe('House Chores');
    await labelInput.setValue('Evening Tidy');
    await body.find('[data-testid="save-slot-btn"]').trigger('click');

    await vi.waitFor(async () => {
      const dbTpl = await database.dayTemplates.get(workday.id);
      expect(dbTpl?.slots.find((s) => s.id === choresSlot.id)?.label).toBe('Evening Tidy');
    });
    expect(
      wrapper.find(`[data-testid="donut-arc-${choresSlot.id}"]`).attributes('aria-label'),
    ).toContain('Evening Tidy');

    await vi.waitFor(() => {
      expect(body.find('[data-testid="slot-label-input"]').exists()).toBe(false);
    });

    // Reopen and two-step delete from the dialog footer
    await wrapper.find(`[data-testid="donut-arc-${choresSlot.id}"]`).trigger('click');
    await flushPromises();

    const deleteBtn = body.find('[data-testid="dialog-delete-slot-btn"]');
    expect(deleteBtn.exists()).toBe(true);
    expect(deleteBtn.text()).toContain('Delete');

    // First click arms confirmation without deleting yet
    await deleteBtn.trigger('click');
    await flushPromises();
    expect(deleteBtn.text()).toContain('Confirm Delete');
    expect((await database.dayTemplates.get(workday.id))?.slots).toHaveLength(workday.slots.length);

    // Second click deletes slot and removes arc
    await deleteBtn.trigger('click');
    await vi.waitFor(async () => {
      const dbTpl = await database.dayTemplates.get(workday.id);
      expect(dbTpl?.slots.some((s) => s.id === choresSlot.id)).toBe(false);
    });
    expect(wrapper.find(`[data-testid="donut-arc-${choresSlot.id}"]`).exists()).toBe(false);
  });

  it('drags and resizes a template slot radially with neighbor clamping and persists to Dexie', async () => {
    const templatesStore = useTemplatesStore();
    const tpl = await templatesStore.createTemplate(
      {
        name: 'Drag Test Day',
        weekdays: [],
        slots: [
          {
            id: 'slot-focus',
            label: 'Morning Focus',
            role: 'project',
            strictness: 'flexible',
            startMinute: 360, // 06:00
            endMinute: 420, // 07:00
            taskId: null,
            projectId: null,
            statProfile: createStatVector({ analytical: -2 }),
          },
          {
            id: 'slot-work',
            label: 'Day Job',
            role: 'blocked',
            strictness: 'fixed',
            startMinute: 540, // 09:00
            endMinute: 1020, // 17:00
            taskId: null,
            projectId: null,
            statProfile: createStatVector({ executive: -2 }),
          },
        ],
      },
      '2026-06-10T08:00:00.000Z',
    );

    const wrapper = trackMount(mount(TemplatesView, { attachTo: document.body }));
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

    // Drag Morning Focus (06:00-07:00) clockwise toward 09:00 -> clamps against Day Job at 08:00-09:00 (480..540)
    const focusArc = wrapper.find('[data-testid="donut-arc-slot-focus"]').element;
    focusArc.dispatchEvent(
      new PointerEvent('pointerdown', {
        bubbles: true,
        button: 0,
        pointerId: 10,
        clientX: 120,
        clientY: 240,
      }),
    );
    window.dispatchEvent(
      new PointerEvent('pointermove', { pointerId: 10, clientX: 155, clientY: 155 }),
    );
    await flushPromises();
    expect(wrapper.find('[data-testid="template-clock-drag-readout"]').text()).toContain('Clamped');

    window.dispatchEvent(
      new PointerEvent('pointerup', { pointerId: 10, clientX: 155, clientY: 155 }),
    );

    await vi.waitFor(async () => {
      const dbTpl = await database.dayTemplates.get(tpl.id);
      const moved = dbTpl?.slots.find((s) => s.id === 'slot-focus');
      expect(moved?.startMinute).toBe(480);
      expect(moved?.endMinute).toBe(540);
    });

    // Hover to show resize handles, then resize start edge counter-clockwise back to 06:00 (360)
    await wrapper.find('[data-testid="donut-arc-slot-focus"]').trigger('mouseenter');
    await flushPromises();

    const svgAfterMove = wrapper.find('[data-testid="donut-clock-svg"]').element as SVGSVGElement;
    vi.spyOn(svgAfterMove, 'getBoundingClientRect').mockImplementation(mockRect);

    const startHandle = wrapper.find('[data-testid="resize-handle-start-slot-focus"]');
    expect(startHandle.exists()).toBe(true);
    startHandle.element.dispatchEvent(
      new PointerEvent('pointerdown', {
        bubbles: true,
        button: 0,
        pointerId: 11,
        clientX: 140,
        clientY: 170,
      }),
    );
    window.dispatchEvent(
      new PointerEvent('pointermove', { pointerId: 11, clientX: 120, clientY: 240 }),
    );
    window.dispatchEvent(
      new PointerEvent('pointerup', { pointerId: 11, clientX: 120, clientY: 240 }),
    );

    await vi.waitFor(async () => {
      const dbTpl = await database.dayTemplates.get(tpl.id);
      const resized = dbTpl?.slots.find((s) => s.id === 'slot-focus');
      expect(resized?.startMinute).toBe(360);
      expect(resized?.endMinute).toBe(540);
    });
  });

  it('switches visual lenses and overlays another template as Ring 2 via Display Options popover', async () => {
    const templatesStore = useTemplatesStore();
    await templatesStore.createStarterSet('2026-06-10T08:00:00.000Z');
    const workday = templatesStore.visibleTemplates.find((t) => t.name === 'Standard Workday')!;
    const weekend = templatesStore.visibleTemplates.find((t) => t.name === 'Weekend')!;
    const dayJob = workday.slots.find((s) => s.label === 'Day Job')!;

    const wrapper = trackMount(mount(TemplatesView, { attachTo: document.body }));
    const body = new DOMWrapper(document.body);

    await wrapper.find(`[data-testid="template-list-item-${workday.id}"]`).trigger('click');
    await flushPromises();

    // Open Display Options popover
    await wrapper.find('[data-testid="template-options-trigger-btn"]').trigger('click');
    await vi.waitFor(() => {
      expect(body.find('[data-testid="template-lens-btn-role"]').exists()).toBe(true);
    });

    // Switch lens Hybrid -> Role -> Muscle
    let dayJobArc = wrapper.find(`[data-testid="donut-arc-${dayJob.id}"]`);
    expect(dayJobArc.attributes('data-lens')).toBe('hybrid');
    expect(dayJobArc.attributes('data-hatched')).toBe('true');

    await body.find('[data-testid="template-lens-btn-role"]').trigger('click');
    await flushPromises();
    dayJobArc = wrapper.find(`[data-testid="donut-arc-${dayJob.id}"]`);
    expect(dayJobArc.attributes('data-lens')).toBe('role');
    expect(dayJobArc.attributes('data-hatched')).toBe('false');

    await body.find('[data-testid="template-lens-btn-muscle"]').trigger('click');
    await flushPromises();
    dayJobArc = wrapper.find(`[data-testid="donut-arc-${dayJob.id}"]`);
    expect(dayJobArc.attributes('data-lens')).toBe('muscle');
    expect(useScheduleStore().activeLens).toBe('muscle');

    // Overlay Weekend as Ring 2 comparison ring
    await body.find('[data-testid="template-compare-select"]').setValue(weekend.id);
    await flushPromises();

    expect(wrapper.find('[data-testid="comparison-ring-template-baseline"]').exists()).toBe(true);
    expect(wrapper.findAll('.comparison-ring-arc')).toHaveLength(weekend.slots.length);
    expect(wrapper.find('[data-testid="template-comparison-ring-summary"]').text()).toContain(
      'Weekend',
    );

    // Switching primary selection to Weekend auto-clears the comparison ring (no self-comparison)
    await wrapper.find(`[data-testid="template-list-item-${weekend.id}"]`).trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-testid="comparison-ring-template-baseline"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="template-comparison-ring-summary"]').exists()).toBe(false);

    // Re-enable comparison with Standard Workday, then clear via pill X button
    await wrapper.find('[data-testid="template-options-trigger-btn"]').trigger('click');
    await vi.waitFor(() => {
      expect(body.find('[data-testid="template-compare-select"]').exists()).toBe(true);
    });
    await body.find('[data-testid="template-compare-select"]').setValue(workday.id);
    await flushPromises();
    expect(wrapper.find('[data-testid="comparison-ring-template-baseline"]').exists()).toBe(true);

    await wrapper.find('[data-testid="clear-template-comparison-btn"]').trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-testid="comparison-ring-template-baseline"]').exists()).toBe(false);
  });
});
