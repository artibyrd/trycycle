// @vitest-environment happy-dom
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DOMWrapper, flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { createPinia, setActivePinia } from 'pinia';
import { TrycycleWebDB, getDirtyKeys, saveLocalRecord } from '@/db/dexie';
import { createEmptyDeltaPayload, type SyncTransport } from '@/services/syncClient';
import { useProjectsStore } from '@/stores/projects';
import { useScheduleStore } from '@/stores/schedule';
import { useSettingsStore } from '@/stores/settings';
import { useSyncStore } from '@/stores/sync';
import ProjectsView from '@/views/ProjectsView.vue';

const noopTransport: SyncTransport = {
  async pull() {
    return {
      ...createEmptyDeltaPayload(),
      serverTime: '2026-06-01T00:00:00.000Z',
    };
  },
  async push() {
    return { applied: 0, serverTime: '2026-06-01T00:00:00.000Z' };
  },
};

function bodyWrapper(): DOMWrapper<HTMLElement> {
  return new DOMWrapper(document.body);
}

describe('ProjectsView', () => {
  let database: TrycycleWebDB;
  let activeWrapper: VueWrapper | null = null;

  beforeEach(() => {
    setActivePinia(createPinia());
    database = new TrycycleWebDB(`trycycle-projects-view-${Math.random().toString(36).slice(2)}`, {
      indexedDB: new IDBFactory(),
      IDBKeyRange,
    });
    useSyncStore().configure(database, noopTransport);
    useProjectsStore().configure(database);
    useScheduleStore().configure(database);
  });

  afterEach(() => {
    activeWrapper?.unmount();
    activeWrapper = null;
    document.body.innerHTML = '';
  });

  function mountProjectsView(): VueWrapper {
    activeWrapper = mount(ProjectsView, {
      attachTo: document.body,
    });
    return activeWrapper;
  }

  it('shows explicit empty state, creates a project with safe Markdown preview/rendering, and filters unsafe links', async () => {
    const wrapper = mountProjectsView();
    expect(wrapper.find('[data-testid="projects-empty-state"]').exists()).toBe(true);

    await wrapper.find('[data-testid="new-project-btn"]').trigger('click');
    await flushPromises();

    const body = bodyWrapper();
    await body.find('#project-title-input').setValue('Remodel Home Office');
    await body
      .find('#project-description-input')
      .setValue(
        '# Office Plan\n- [x] Clear desk\n[Docs](https://example.com) and [Bad](javascript:alert(1))',
      );

    // Switch to Preview tab in ProjectFormDialog
    const previewTab = body.findAll('[role="tab"]').find((tab) => tab.text().trim() === 'Preview');
    expect(previewTab).toBeDefined();
    await previewTab!.trigger('click');

    const preview = body.find('[data-testid="project-description-preview"]');
    expect(preview.exists()).toBe(true);
    expect(preview.find('h1').text()).toBe('Office Plan');
    expect(preview.findAll('a')).toHaveLength(1);
    expect(preview.find('a').attributes('href')).toBe('https://example.com/');

    await body.find('#project-form').trigger('submit');
    await vi.waitFor(() => {
      expect(wrapper.find('[data-testid="projects-empty-state"]').exists()).toBe(false);
    });
    await flushPromises();
    const detailPanel = wrapper.find('[data-testid="project-detail-panel"]');
    expect(detailPanel.exists()).toBe(true);
    expect(detailPanel.text()).toContain('Remodel Home Office');
    expect(detailPanel.find('h1').text()).toBe('Office Plan');
    expect(detailPanel.find('input[type="checkbox"][disabled]').exists()).toBe(true);
    const links = detailPanel.findAll('a');
    expect(links).toHaveLength(1);
    expect(links[0]!.attributes('href')).toBe('https://example.com/');
    expect(detailPanel.text()).toContain('Bad');
  });

  it('filters projects by status, kind, and search query, and shows derived lastTouchedAt', async () => {
    const projectsStore = useProjectsStore();
    const scheduleStore = useScheduleStore();

    const activeProj = await projectsStore.createProject(
      { title: 'Build Synth', kind: 'project', status: 'active', description: 'Modular DSP' },
      '2026-06-01T10:00:00.000Z',
    );
    await projectsStore.createProject(
      { title: 'House Chores', kind: 'recurring', status: 'paused', description: 'Weekly upkeep' },
      '2026-06-01T10:01:00.000Z',
    );

    await saveLocalRecord(
      'timeBlocks',
      {
        id: 'tb-1',
        date: '2026-06-03',
        label: 'Solder PCB',
        role: 'project',
        strictness: 'flexible',
        startMinute: 600,
        endMinute: 660,
        status: 'done',
        taskId: null,
        projectId: activeProj.id,
        statProfile: { analytical: -2, creative: -1, executive: 0, physical: -1, social: 0 },
        updatedAt: '2026-06-03T11:00:00.000Z',
        deletedAt: null,
      },
      database,
    );
    await scheduleStore.hydrate();

    const wrapper = mountProjectsView();
    const listItems = wrapper.findAll('[data-testid="project-list-item"]');
    expect(listItems).toHaveLength(2);
    const buildSynthItem = listItems.find((item) => item.text().includes('Build Synth'));
    expect(buildSynthItem).toBeDefined();
    await buildSynthItem!.trigger('click');
    await flushPromises();
    expect(wrapper.find('[data-testid="project-last-touched"]').text()).toContain('2026-06-03');

    // Filter by Recurring kind
    const recurringBtn = wrapper
      .findAll('[aria-label="Filter by project kind"] button')
      .find((btn) => btn.text().trim() === 'Recurring');
    await recurringBtn!.trigger('click');
    expect(wrapper.findAll('[data-testid="project-list-item"]')).toHaveLength(1);
    expect(wrapper.find('[data-testid="project-list-item"]').text()).toContain('House Chores');
    expect(wrapper.find('[data-testid="project-last-touched"]').text()).toContain('Never');

    // Reset kind to All and filter by status + search
    const allKindBtn = wrapper
      .findAll('[aria-label="Filter by project kind"] button')
      .find((btn) => btn.text().trim() === 'All');
    await allKindBtn!.trigger('click');

    const pausedBtn = wrapper
      .findAll('[aria-label="Filter by project status"] button')
      .find((btn) => btn.text().trim() === 'Paused');
    await pausedBtn!.trigger('click');
    expect(wrapper.findAll('[data-testid="project-list-item"]')).toHaveLength(1);

    await wrapper.find('input[type="search"]').setValue('synth');
    expect(wrapper.find('[data-testid="projects-filter-empty-state"]').exists()).toBe(true);
  });

  it('adds tasks with presets, blocks cyclic prerequisites in TaskFormDialog, and updates Ready/Blocked state on completion and deletion', async () => {
    const projectsStore = useProjectsStore();
    const project = await projectsStore.createProject(
      { title: 'Trycycle DAG', kind: 'project', status: 'active' },
      '2026-06-01T09:00:00.000Z',
    );
    const t1 = await projectsStore.createTask(
      { projectId: project.id, title: 'Step 1: Schema', size: 'S' },
      '2026-06-01T09:01:00.000Z',
    );

    const wrapper = mountProjectsView();
    const body = bodyWrapper();

    // Open Add Task modal and create Step 2 depending on Step 1 using Deep Coding preset
    const addTaskBtn = wrapper.findAll('button').find((btn) => btn.text().includes('Add Task'));
    await addTaskBtn!.trigger('click');
    await flushPromises();

    // Fine-tune 5-muscle matrix and optional fields start collapsed on New Task
    expect(body.find('[data-testid="task-stat-editor-panel"]').exists()).toBe(false);
    expect(body.find('#task-left-off-input').exists()).toBe(false);

    await body.find('#task-title-input').setValue('Step 2: API');
    await body.find('[data-testid="task-chip-leftoff"]').trigger('click');
    await body.find('#task-left-off-input').setValue('Check validation routes');
    const sizeLBtn = body
      .findAll('[aria-label="Task size"] button')
      .find((btn) => btn.text().includes('L'));
    await sizeLBtn!.trigger('click');

    await body.find('[data-testid="task-preset-deep-coding"]').trigger('click');

    await body.find('[data-testid="task-chip-prereqs"]').trigger('click');
    const prereqCheck = body.find(`input[type="checkbox"][aria-label="Step 1: Schema"]`);
    await prereqCheck.setValue(true);

    await body.find('#task-form').trigger('submit');
    await vi.waitFor(() => {
      expect(
        projectsStore.tasksForProject(project.id).find((t) => t.title === 'Step 2: API'),
      ).toBeDefined();
    });
    await flushPromises();

    // Add Step 3 depending on Step 2
    const t2 = projectsStore.tasksForProject(project.id).find((t) => t.title === 'Step 2: API');
    expect(t2).toBeDefined();
    expect(t2!.size).toBe('L');
    expect(t2!.statProfile.analytical).toBe(-3);
    expect(t2!.leftOffNote).toBe('Check validation routes');

    const t3 = await projectsStore.createTask(
      { projectId: project.id, title: 'Step 3: UI', prerequisites: [t2!.id] },
      '2026-06-01T09:05:00.000Z',
    );
    await flushPromises();

    function findTaskRow(titleText: string) {
      const found = wrapper
        .findAll('[data-testid="task-row-card"]')
        .find((r) => r.find('[data-testid="task-title"]').text().trim() === titleText);
      expect(found).toBeDefined();
      return found!;
    }

    // Step 2 & Step 3 should show Blocked; Step 1 should show Ready
    const rows = wrapper.findAll('[data-testid="task-row-card"]');
    expect(rows).toHaveLength(3);
    const row2 = findTaskRow('Step 2: API');
    expect(row2.text()).toContain('Blocked by Step 1: Schema');
    expect(row2.text()).toContain('Left off: Check validation routes');
    expect(row2.find('[data-testid="task-primary-muscle-badge"]').text().toLowerCase()).toContain(
      'analytical -3',
    );

    // Edit Step 1: expand Prerequisites chip; Step 2 and Step 3 must be disabled with "Creates cycle" badge
    await findTaskRow('Step 1: Schema')
      .find('button[aria-label="Edit Step 1: Schema"]')
      .trigger('click');
    await flushPromises();

    await body.find('[data-testid="task-chip-prereqs"]').trigger('click');
    const step2Checkbox = body.find('input[type="checkbox"][aria-label="Step 2: API"]');
    const step3Checkbox = body.find('input[type="checkbox"][aria-label="Step 3: UI"]');
    expect(step2Checkbox.attributes('disabled')).toBeDefined();
    expect(step3Checkbox.attributes('disabled')).toBeDefined();
    expect(body.find('[data-testid="prereq-selector-list"]').text()).toContain('Creates cycle');

    // Close dialog via Cancel
    const cancelBtn = body
      .findAll('button[type="button"]')
      .find((btn) => btn.text().trim() === 'Cancel');
    await cancelBtn!.trigger('click');
    await flushPromises();

    // Toggle Step 1 Done -> Step 2 becomes Ready!
    const step1Row = findTaskRow('Step 1: Schema');
    await step1Row.find('[data-testid="task-done-toggle"]').trigger('click');
    await vi.waitFor(() => {
      expect(findTaskRow('Step 2: API').text()).toContain('Ready');
    });

    // Filter by Blocked -> only Step 3 remains
    const blockedTab = wrapper
      .findAll('[role="tab"]')
      .find((tab) => tab.text().includes('Blocked'));
    await blockedTab!.trigger('click');
    expect(wrapper.findAll('[data-testid="task-row-card"]')).toHaveLength(1);
    expect(wrapper.find('[data-testid="task-row-card"]').text()).toContain('Step 3: UI');

    // Reset filter to All, then delete Step 2 -> Step 3 loses prereq and becomes Ready with dirtyKey
    const allTab = wrapper.findAll('[role="tab"]').find((tab) => tab.text().includes('All'));
    await allTab!.trigger('click');

    await findTaskRow('Step 2: API')
      .find('button[aria-label="Delete Step 2: API"]')
      .trigger('click');
    await vi.waitFor(() => {
      const rowsAfter = wrapper.findAll('[data-testid="task-row-card"]');
      expect(rowsAfter).toHaveLength(2);
    });
    await flushPromises();

    const step3RowAfterDelete = findTaskRow('Step 3: UI');
    expect(step3RowAfterDelete.text()).toContain('Ready');

    const dirty = await getDirtyKeys(database);
    expect(dirty[`tasks:${t2!.id}`]).toBeTruthy();
    expect(dirty[`tasks:${t3.id}`]).toBeTruthy();
    expect(dirty[`tasks:${t1.id}`]).toBeTruthy();
  });

  it('supports recurring project cadence without permanent Done toggle and confirms project deletion', async () => {
    const projectsStore = useProjectsStore();
    const settingsStore = useSettingsStore();
    await settingsStore.setPalette('deuteranopia');

    const recurring = await projectsStore.createProject(
      { title: 'House Chores', kind: 'recurring', status: 'active' },
      '2026-06-01T08:00:00.000Z',
    );
    await projectsStore.createTask(
      {
        projectId: recurring.id,
        title: 'Vacuum Living Room',
        recurrenceCadence: 'custom',
        customCadenceDays: 4,
        statProfile: { physical: -2, analytical: 1 },
      },
      '2026-06-01T08:01:00.000Z',
    );

    const wrapper = mountProjectsView();
    const body = bodyWrapper();

    const row = wrapper.find('[data-testid="task-row-card"]');
    expect(row.find('[data-testid="task-done-toggle"]').exists()).toBe(false);
    expect(row.find('[data-testid="task-cadence-badge"]').text()).toContain('Every 4 days');

    // Confirm CVD palette swatch color is applied dynamically
    const badgeEl = row.find('[data-testid="task-primary-muscle-badge"]').element as HTMLElement;
    expect(badgeEl.style.borderColor).toBeTruthy();

    // Open Add Task on recurring project -> recurrence cadence selector is visible
    const addTaskBtn = wrapper.findAll('button').find((btn) => btn.text().includes('Add Task'));
    await addTaskBtn!.trigger('click');
    await flushPromises();
    expect(body.text()).toContain('Repeats');

    const cancelBtn = body
      .findAll('button[type="button"]')
      .find((btn) => btn.text().trim() === 'Cancel');
    await cancelBtn!.trigger('click');
    await flushPromises();

    // Delete project with confirmation dialog
    const deleteProjectBtn = wrapper
      .find('[data-testid="project-detail-panel"]')
      .findAll('button')
      .find((btn) => btn.text().trim() === 'Delete');
    await deleteProjectBtn!.trigger('click');
    await flushPromises();

    await body.find('[data-testid="confirm-delete-project"]').trigger('click');
    await vi.waitFor(() => {
      expect(projectsStore.visibleProjects).toHaveLength(0);
    });
    await flushPromises();

    expect(wrapper.find('[data-testid="projects-empty-state"]').exists()).toBe(true);
  });
});
