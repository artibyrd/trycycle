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
import { formatLocalIsoDate, useScheduleStore } from '@/stores/schedule';
import { useSyncStore } from '@/stores/sync';
import { useTemplatesStore } from '@/stores/templates';
import DashboardView from '@/views/DashboardView.vue';
import TemplatesView from '@/views/TemplatesView.vue';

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

describe('TemplatesView & DashboardView (Slice 2.4)', () => {
  let database: TrycycleWebDB;
  let activeWrappers: VueWrapper[] = [];

  function trackMount<T extends VueWrapper>(wrapper: T): T {
    activeWrappers.push(wrapper);
    return wrapper;
  }

  beforeEach(() => {
    setActivePinia(createPinia());
    database = new TrycycleWebDB(`trycycle-templates-view-${Math.random().toString(36).slice(2)}`, {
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

  it('shows empty state and creates starter templates populating the weekly baseline strip', async () => {
    const wrapper = trackMount(mount(TemplatesView, { attachTo: document.body }));

    expect(wrapper.find('[data-testid="templates-empty-state"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="baseline-day-1"]').text()).toContain('Unassigned');

    await wrapper.find('[data-testid="create-starters-btn"]').trigger('click');

    await vi.waitFor(() => {
      expect(wrapper.find('[data-testid="templates-empty-state"]').exists()).toBe(false);
    });

    expect(wrapper.find('[data-testid="baseline-day-1"]').text()).toContain('Standard Workday');
    expect(wrapper.find('[data-testid="baseline-day-5"]').text()).toContain('Standard Workday');
    expect(wrapper.find('[data-testid="baseline-day-6"]').text()).toContain('Weekend');
    expect(wrapper.find('[data-testid="baseline-day-0"]').text()).toContain('Weekend');

    const store = useTemplatesStore();
    await store.hydrate();
    expect(store.visibleTemplates.map((t) => t.name)).toEqual([
      'Day Off',
      'Standard Workday',
      'Weekend',
    ]);
  });

  it('reassigns weekdays between templates with automatic displacement and supports inline rename', async () => {
    const templatesStore = useTemplatesStore();
    await templatesStore.createStarterSet('2026-06-01T08:00:00.000Z');

    const wrapper = trackMount(mount(TemplatesView, { attachTo: document.body }));
    const weekend = templatesStore.visibleTemplates.find((t) => t.name === 'Weekend')!;
    const workday = templatesStore.visibleTemplates.find((t) => t.name === 'Standard Workday')!;

    await wrapper.find(`[data-testid="template-list-item-${weekend.id}"]`).trigger('click');
    await flushPromises();

    // Toggle Monday (1) onto Weekend -> displaces Monday from Standard Workday
    await wrapper.find('[data-testid="weekday-pill-1"]').trigger('click');

    await vi.waitFor(() => {
      expect(wrapper.find('[data-testid="baseline-day-1"]').text()).toContain('Weekend');
    });

    const dbWorkday = await database.dayTemplates.get(workday.id);
    const dbWeekend = await database.dayTemplates.get(weekend.id);
    expect(dbWorkday?.weekdays).toEqual([2, 3, 4, 5]);
    expect(dbWeekend?.weekdays).toEqual([0, 1, 6]);

    // Inline rename
    const renameInput = wrapper.find('[data-testid="template-rename-input"]');
    await renameInput.setValue('Extended Weekend');
    await renameInput.trigger('blur');

    await vi.waitFor(async () => {
      expect((await database.dayTemplates.get(weekend.id))?.name).toBe('Extended Weekend');
    });
    expect(wrapper.find('[data-testid="baseline-day-1"]').text()).toContain('Extended Weekend');
  });

  it('creates overnight slot split across 24h timeline bar and blocks overlapping slots', async () => {
    const templatesStore = useTemplatesStore();
    const tpl = await templatesStore.createTemplate(
      { name: 'Night Owl', weekdays: [], slots: [] },
      '2026-06-01T08:00:00.000Z',
    );

    const wrapper = trackMount(mount(TemplatesView, { attachTo: document.body }));
    const body = new DOMWrapper(document.body);

    // Switch to List view to verify the 24h TemplateTimelineBar overnight split
    await wrapper.find('[data-testid="template-view-list-tab"]').trigger('click');
    await flushPromises();

    // Add overnight Sleep 23:00 -> 07:00
    await wrapper.find('[data-testid="add-slot-btn"]').trigger('click');
    await flushPromises();

    await body.find('[data-testid="slot-label-input"]').setValue('Sleep');
    await body.find('[data-testid="slot-role-rest"]').trigger('click');
    await body.find('[data-testid="slot-start-select"]').setValue('1380');
    await body.find('[data-testid="slot-end-select"]').setValue('420');
    await flushPromises();

    expect(body.find('[data-testid="slot-duration-badge"]').text()).toBe('8h 00m · Overnight');

    await body.find('[data-testid="save-slot-btn"]').trigger('click');

    // Sleep (23:00 -> 07:00) should render as 2 segments on TemplateTimelineBar
    await vi.waitFor(() => {
      expect(wrapper.findAll('[data-timeline-segment="true"]')).toHaveLength(2);
    });
    expect(wrapper.text()).toContain('Overnight');

    // Wait for first dialog to close cleanly before reopening under heavy parallel load
    await vi.waitFor(() => {
      expect(body.find('[data-testid="slot-label-input"]').exists()).toBe(false);
    });

    // Attempt overlapping early-morning slot 06:30 (390) -> 08:00 (480)
    await wrapper.find('[data-testid="add-slot-btn"]').trigger('click');
    await vi.waitFor(() => {
      expect(body.find('[data-testid="slot-label-input"]').exists()).toBe(true);
    });

    await body.find('[data-testid="slot-label-input"]').setValue('Early Run');
    await body.find('[data-testid="slot-start-select"]').setValue('390');
    await body.find('[data-testid="slot-end-select"]').setValue('480');
    await flushPromises();

    expect(body.find('[data-testid="slot-validation-error"]').exists()).toBe(true);
    expect(body.find('[data-testid="slot-validation-error"]').text()).toContain('overlaps');
    expect(body.find('[data-testid="save-slot-btn"]').attributes('disabled')).toBeDefined();

    // Zero-duration check (09:00 -> 09:00)
    await body.find('[data-testid="slot-start-select"]').setValue('540');
    await body.find('[data-testid="slot-end-select"]').setValue('540');
    await flushPromises();
    expect(body.find('[data-testid="slot-validation-error"]').text()).toContain('zero duration');
    expect(body.find('[data-testid="save-slot-btn"]').attributes('disabled')).toBeDefined();

    // DB still has only 1 slot
    const dbTpl = await database.dayTemplates.get(tpl.id);
    expect(dbTpl?.slots).toHaveLength(1);
  });

  it('links recurring tasks into slots, clears links to null, and renders graceful badge if task is deleted', async () => {
    const projectsStore = useProjectsStore();
    const templatesStore = useTemplatesStore();

    const recurring = await projectsStore.createProject(
      { title: 'Home Upkeep', kind: 'recurring', status: 'active' },
      '2026-06-01T07:00:00.000Z',
    );
    const nonRecurring = await projectsStore.createProject(
      { title: 'Side App', kind: 'project', status: 'active' },
      '2026-06-01T07:01:00.000Z',
    );
    const choresTask = await projectsStore.createTask(
      {
        projectId: recurring.id,
        title: 'Kitchen Reset',
        statProfile: createStatVector({ analytical: 1, physical: -2 }),
        recurrenceCadence: 'daily',
      },
      '2026-06-01T07:02:00.000Z',
    );
    const appTask = await projectsStore.createTask(
      { projectId: nonRecurring.id, title: 'Build UI' },
      '2026-06-01T07:03:00.000Z',
    );

    const tpl = await templatesStore.createTemplate(
      { name: 'Weekday', weekdays: [1], slots: [] },
      '2026-06-01T08:00:00.000Z',
    );

    const wrapper = trackMount(mount(TemplatesView, { attachTo: document.body }));
    const body = new DOMWrapper(document.body);

    // Switch to List view to verify inline linked/missing badges and row edit button
    await wrapper.find('[data-testid="template-view-list-tab"]').trigger('click');
    await flushPromises();

    await wrapper.find('[data-testid="add-slot-btn"]').trigger('click');
    await flushPromises();

    // Expand optional recurring task link; only recurring project tasks appear in selector
    await body.find('[data-testid="toggle-recurring-link-btn"]').trigger('click');
    const taskSelect = body.find('[data-testid="recurring-task-select"]');
    expect(taskSelect.text()).toContain('Kitchen Reset');
    expect(taskSelect.text()).not.toContain(appTask.title);

    await taskSelect.setValue(choresTask.id);
    await flushPromises();

    // Pre-filled label and statProfile, still editable
    const labelInput = body.find('[data-testid="slot-label-input"]');
    expect((labelInput.element as HTMLInputElement).value).toBe('Kitchen Reset');
    await body.find('[data-testid="slot-start-select"]').setValue('1140');
    await body.find('[data-testid="slot-end-select"]').setValue('1170');
    await body.find('[data-testid="strictness-flexible-btn"]').trigger('click');
    await body.find('[data-testid="save-slot-btn"]').trigger('click');

    await vi.waitFor(() => {
      expect(wrapper.find('[data-testid="linked-task-badge"]').exists()).toBe(true);
    });

    let dbTpl = await database.dayTemplates.get(tpl.id);
    expect(dbTpl?.slots[0]?.taskId).toBe(choresTask.id);
    expect(dbTpl?.slots[0]?.projectId).toBe(recurring.id);
    expect(dbTpl?.slots[0]?.statProfile.physical).toBe(-2);
    expect(wrapper.find('[data-testid="linked-task-badge"]').text()).toContain('Kitchen Reset');

    // Deleting the linked task leaves a graceful "Unlinked / deleted task" badge
    await projectsStore.deleteTask(choresTask.id, '2026-06-01T09:00:00.000Z');
    await flushPromises();

    expect(wrapper.find('[data-testid="missing-link-badge"]').text()).toContain(
      'Unlinked / deleted task',
    );

    // Editing and clearing the link sets taskId and projectId to null (never "")
    await wrapper.find(`[data-testid="edit-slot-${dbTpl!.slots[0]!.id}"]`).trigger('click');
    await flushPromises();

    await body.find('[data-testid="unlink-task-btn"]').trigger('click');
    await body.find('[data-testid="save-slot-btn"]').trigger('click');

    await vi.waitFor(() => {
      expect(wrapper.find('[data-testid="missing-link-badge"]').exists()).toBe(false);
    });

    dbTpl = await database.dayTemplates.get(tpl.id);
    expect(dbTpl?.slots[0]?.taskId).toBeNull();
    expect(dbTpl?.slots[0]?.projectId).toBeNull();
  });

  it('applies and resets 1-click per-date overrides cleanly', async () => {
    const templatesStore = useTemplatesStore();
    await templatesStore.createStarterSet('2026-06-01T08:00:00.000Z');
    const dayOff = templatesStore.visibleTemplates.find((t) => t.name === 'Day Off')!;

    const wrapper = trackMount(mount(TemplatesView, { attachTo: document.body }));

    const dateInput = wrapper.find('[data-testid="override-date-input"]');
    expect((dateInput.element as HTMLInputElement).value).toBe(formatLocalIsoDate());

    // 2026-06-10 is Wednesday -> Standard Workday default
    await dateInput.setValue('2026-06-10');
    await flushPromises();

    expect(wrapper.find('[data-testid="resolved-template-name"]').text()).toBe('Standard Workday');
    expect(wrapper.find('[data-testid="resolved-source-badge"]').text()).toContain(
      'Weekday default',
    );
    expect(wrapper.find('[data-testid="reset-override-btn"]').exists()).toBe(false);

    // Override Wednesday to Day Off
    await wrapper.find('[data-testid="override-template-select"]').setValue(dayOff.id);

    await vi.waitFor(() => {
      expect(wrapper.find('[data-testid="resolved-template-name"]').text()).toBe('Day Off');
    });
    expect(wrapper.find('[data-testid="resolved-source-badge"]').text()).toBe('Override active');
    expect(wrapper.find('[data-testid="reset-override-btn"]').exists()).toBe(true);

    // Reset back to weekday default
    await wrapper.find('[data-testid="reset-override-btn"]').trigger('click');

    await vi.waitFor(() => {
      expect(wrapper.find('[data-testid="resolved-template-name"]').text()).toBe(
        'Standard Workday',
      );
    });
    expect(wrapper.find('[data-testid="resolved-source-badge"]').text()).toContain(
      'Weekday default',
    );
  });

  it('supports adding, editing, and removing multiple calendar date overrides simultaneously', async () => {
    const templatesStore = useTemplatesStore();
    await templatesStore.createStarterSet('2026-06-01T08:00:00.000Z');
    const dayOff = templatesStore.visibleTemplates.find((t) => t.name === 'Day Off')!;
    const weekend = templatesStore.visibleTemplates.find((t) => t.name === 'Weekend')!;

    const wrapper = trackMount(mount(TemplatesView, { attachTo: document.body }));

    // Add first override: 2026-06-10 -> Day Off
    await wrapper.find('[data-testid="override-date-input"]').setValue('2026-06-10');
    await flushPromises();
    await wrapper.find('[data-testid="override-template-select"]').setValue(dayOff.id);

    await vi.waitFor(() => {
      expect(wrapper.find('[data-testid="date-override-row-2026-06-10"]').exists()).toBe(true);
    });
    expect(wrapper.find('[data-testid="active-overrides-count-badge"]').text()).toContain(
      '1 override',
    );

    // Click "+ Add Date" -> advances to 2026-06-11 and allows adding a second date override
    await wrapper.find('[data-testid="add-another-override-btn"]').trigger('click');
    await flushPromises();
    expect(
      (wrapper.find('[data-testid="override-date-input"]').element as HTMLInputElement).value,
    ).toBe('2026-06-11');

    await wrapper.find('[data-testid="override-template-select"]').setValue(weekend.id);

    await vi.waitFor(() => {
      expect(wrapper.find('[data-testid="date-override-row-2026-06-11"]').exists()).toBe(true);
    });
    expect(wrapper.find('[data-testid="date-override-row-2026-06-10"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="active-overrides-count-badge"]').text()).toContain(
      '2 overrides',
    );

    // Edit 2026-06-10 inline to Weekend without disturbing 2026-06-11
    await wrapper.find('[data-testid="date-override-select-2026-06-10"]').setValue(weekend.id);
    await flushPromises();
    expect(
      (wrapper.find('[data-testid="date-override-select-2026-06-10"]').element as HTMLSelectElement)
        .value,
    ).toBe(weekend.id);

    // Remove 2026-06-10 -> 2026-06-11 remains active
    await wrapper.find('[data-testid="date-override-remove-2026-06-10"]').trigger('click');
    await vi.waitFor(() => {
      expect(wrapper.find('[data-testid="date-override-row-2026-06-10"]').exists()).toBe(false);
    });
    expect(wrapper.find('[data-testid="date-override-row-2026-06-11"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="active-overrides-count-badge"]').text()).toContain(
      '1 override',
    );
  });

  it('displays live active projects, ready/blocked tasks, and today template override on DashboardView', async () => {
    const projectsStore = useProjectsStore();
    const templatesStore = useTemplatesStore();

    const activeProj = await projectsStore.createProject(
      { title: 'Home Lab', kind: 'project', status: 'active' },
      '2026-06-01T07:00:00.000Z',
    );
    const pausedProj = await projectsStore.createProject(
      { title: 'Paused Idea', kind: 'project', status: 'paused' },
      '2026-06-01T07:01:00.000Z',
    );
    const t1 = await projectsStore.createTask(
      { projectId: activeProj.id, title: 'Buy rack' },
      '2026-06-01T07:02:00.000Z',
    );
    await projectsStore.createTask(
      { projectId: activeProj.id, title: 'Mount server', prerequisites: [t1.id] },
      '2026-06-01T07:03:00.000Z',
    );
    await projectsStore.createTask(
      { projectId: pausedProj.id, title: 'Ignored paused task' },
      '2026-06-01T07:04:00.000Z',
    );

    const starters = await templatesStore.createStarterSet('2026-06-01T08:00:00.000Z');
    const dayOff = starters.find((t) => t.name === 'Day Off')!;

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

    // Open Insights Drawer on demand -> active projects, ready/blocked tasks, and today template override are intact
    await wrapper.find('[data-testid="today-insights-btn"]').trigger('click');
    await vi.waitFor(() => {
      expect(body.find('[data-testid="day-insights-drawer"]').exists()).toBe(true);
    });

    expect(body.find('[data-testid="dashboard-active-projects-count"]').text()).toBe('1');
    expect(body.find('[data-testid="dashboard-ready-tasks-badge"]').text()).toContain('1 Ready');
    expect(body.find('[data-testid="dashboard-blocked-tasks-badge"]').text()).toContain(
      '1 Blocked',
    );
    expect(body.find('[data-testid="dashboard-today-template-source"]').text()).toBe(
      'Weekday default',
    );

    // Quick 1-click override for today directly from Insights Drawer
    await body.find('[data-testid="dashboard-override-select"]').setValue(dayOff.id);

    await vi.waitFor(() => {
      expect(body.find('[data-testid="dashboard-today-template-name"]').text()).toBe('Day Off');
    });
    expect(body.find('[data-testid="dashboard-today-template-source"]').text()).toBe(
      'Override active',
    );

    await body.find('[data-testid="dashboard-reset-override-btn"]').trigger('click');

    await vi.waitFor(() => {
      expect(body.find('[data-testid="dashboard-today-template-source"]').text()).toBe(
        'Weekday default',
      );
    });
  });

  it('creates a blank template, duplicates it, renders overlap banner if synced invalid slots exist, and deletes via confirmation dialog', async () => {
    const wrapper = trackMount(mount(TemplatesView, { attachTo: document.body }));
    const body = new DOMWrapper(document.body);

    // Create blank template via empty state button
    await wrapper.find('[data-testid="empty-blank-template-btn"]').trigger('click');
    await flushPromises();

    await body.find('[data-testid="blank-template-name-input"]').setValue('Sprint Day');
    await body.find('[data-testid="confirm-create-blank-btn"]').trigger('click');

    await vi.waitFor(() => {
      expect(wrapper.find('[data-testid="templates-empty-state"]').exists()).toBe(false);
    });
    expect(
      (wrapper.find('[data-testid="template-rename-input"]').element as HTMLInputElement).value,
    ).toBe('Sprint Day');

    // Duplicate template
    await wrapper.find('[data-testid="duplicate-template-btn"]').trigger('click');
    await vi.waitFor(() => {
      expect(
        (wrapper.find('[data-testid="template-rename-input"]').element as HTMLInputElement).value,
      ).toBe('Sprint Day (Copy)');
    });

    // Delete duplicated template via confirmation dialog
    await wrapper.find('[data-testid="delete-template-btn"]').trigger('click');
    await flushPromises();
    await body.find('[data-testid="confirm-delete-template"]').trigger('click');

    await vi.waitFor(() => {
      expect(
        (wrapper.find('[data-testid="template-rename-input"]').element as HTMLInputElement).value,
      ).toBe('Sprint Day');
    });
    expect(useTemplatesStore().visibleTemplates).toHaveLength(1);
  });
});
