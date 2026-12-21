// @vitest-environment happy-dom
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { DOMWrapper, flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import {
  BACKUP_FORMAT,
  BACKUP_SCHEMA_VERSION,
  createStatVector,
  parseBackupJson,
  serializeBackupJson,
  type TrycycleBackupV1,
} from '@trycycle/shared';
import { TrycycleWebDB, getMetaValue } from '@/db/dexie';
import { createEmptyDeltaPayload, type SyncTransport } from '@/services/syncClient';
import { useProjectsStore } from '@/stores/projects';
import { useScheduleStore } from '@/stores/schedule';
import { USER_PREFERENCES_KEY, useSettingsStore } from '@/stores/settings';
import { useSyncStore } from '@/stores/sync';
import { useTemplatesStore } from '@/stores/templates';
import SettingsView from '@/views/SettingsView.vue';

const noopTransport: SyncTransport = {
  async pull() {
    return { ...createEmptyDeltaPayload(), serverTime: '2026-12-19T20:00:00.000Z' };
  },
  async push() {
    return { applied: 0, serverTime: '2026-12-19T20:00:00.000Z' };
  },
};

function makeFileList(file: File): FileList {
  return {
    0: file,
    length: 1,
    item: (index: number) => (index === 0 ? file : null),
    [Symbol.iterator]: function* () {
      yield file;
    },
  } as unknown as FileList;
}

async function selectFileOnInput(
  inputEl: HTMLInputElement,
  filename: string,
  content: string,
): Promise<void> {
  const file = new File([content], filename, { type: 'application/json' });
  Object.defineProperty(inputEl, 'files', {
    value: makeFileList(file),
    configurable: true,
  });
  inputEl.dispatchEvent(new Event('change', { bubbles: true }));
  await flushPromises();
}

describe('SettingsView Reorganization & Backup/Restore Flow', () => {
  let database: TrycycleWebDB;
  let activeWrappers: VueWrapper[] = [];
  let stopDataSync: (() => void) | null = null;
  let capturedBlobs: Blob[] = [];
  let capturedDownloads: string[] = [];

  function trackMount<T extends VueWrapper>(wrapper: T): T {
    activeWrappers.push(wrapper);
    return wrapper;
  }

  beforeEach(() => {
    setActivePinia(createPinia());
    capturedBlobs = [];
    capturedDownloads = [];

    database = new TrycycleWebDB(`trycycle-settings-ui-${Math.random().toString(36).slice(2)}`, {
      indexedDB: new IDBFactory(),
      IDBKeyRange,
    });

    const syncStore = useSyncStore();
    const settingsStore = useSettingsStore();
    const projectsStore = useProjectsStore();
    const templatesStore = useTemplatesStore();
    const scheduleStore = useScheduleStore();

    syncStore.configure(database, noopTransport);
    settingsStore.configure(database);
    projectsStore.configure(database);
    templatesStore.configure(database);
    scheduleStore.configure(database);

    stopDataSync = syncStore.onDataChanged(async () => {
      await Promise.all([
        projectsStore.hydrate(),
        templatesStore.hydrate(),
        scheduleStore.hydrate(),
      ]);
    });

    vi.spyOn(URL, 'createObjectURL').mockImplementation((obj) => {
      if (obj instanceof Blob) {
        capturedBlobs.push(obj);
      }
      return 'blob:trycycle-test-download';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      capturedDownloads.push(this.download);
    });
  });

  afterEach(async () => {
    useSyncStore().cancelBackgroundSync();
    stopDataSync?.();
    stopDataSync = null;
    await flushPromises();
    for (const wrapper of activeWrappers) {
      wrapper.unmount();
    }
    activeWrappers = [];
    document.body.replaceChildren();
    vi.restoreAllMocks();
    await database.delete();
  });

  it('renders the balanced 3-card layout and live local snapshot summary', async () => {
    const projectsStore = useProjectsStore();
    const templatesStore = useTemplatesStore();
    const project = await projectsStore.createProject({ title: 'Existing Project' });
    await projectsStore.createTask({ projectId: project.id, title: 'Existing Task' });
    await templatesStore.createTemplate({ name: 'Weekday', weekdays: [1, 2, 3, 4, 5], slots: [] });

    const wrapper = trackMount(mount(SettingsView, { attachTo: document.body }));
    await flushPromises();

    expect(wrapper.find('[data-testid="settings-theme-card"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="settings-palette-card"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="settings-clock-solar-card"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="settings-sync-card"]').exists()).toBe(true);

    // Verify card order: Appearance -> Clock & Solar Sky -> Color Vision Palette -> Sync & Backups
    const orderedTestIds = wrapper
      .findAll('[data-testid]')
      .map((el) => el.attributes('data-testid'))
      .filter((id) =>
        [
          'settings-theme-card',
          'settings-clock-solar-card',
          'settings-palette-card',
          'settings-sync-card',
        ].includes(id ?? ''),
      );
    expect(orderedTestIds).toEqual([
      'settings-theme-card',
      'settings-clock-solar-card',
      'settings-palette-card',
      'settings-sync-card',
    ]);

    const countsText = wrapper.find('[data-testid="backup-local-counts"]').text();
    expect(countsText).toContain('1 project');
    expect(countsText).toContain('1 task');
    expect(countsText).toContain('1 template');
  });

  it('exports a valid TrycycleBackupV1 JSON download and shows a status notice', async () => {
    const projectsStore = useProjectsStore();
    const settingsStore = useSettingsStore();
    await settingsStore.setPalette('deuteranopia');
    await projectsStore.createProject({ title: 'Exportable Project' });

    const wrapper = trackMount(mount(SettingsView, { attachTo: document.body }));
    await flushPromises();

    await wrapper.find('[data-testid="export-backup-btn"]').trigger('click');
    await vi.waitFor(() => {
      expect(capturedDownloads).toHaveLength(1);
    });
    await flushPromises();

    expect(capturedDownloads[0]).toMatch(/^trycycle-backup-\d{4}-\d{2}-\d{2}\.json$/);
    expect(capturedBlobs).toHaveLength(1);

    const exportedJson = await capturedBlobs[0]!.text();
    const parsed = parseBackupJson(exportedJson);
    expect(parsed.backup.data.projects.map((p) => p.title)).toEqual(['Exportable Project']);
    expect(parsed.backup.preferences?.paletteId).toBe('deuteranopia');

    expect(wrapper.find('[data-testid="backup-notice"]').text()).toContain(capturedDownloads[0]!);
  });

  it('displays an accessible error alert when uploading malformed or unsupported JSON without opening the restore dialog', async () => {
    const wrapper = trackMount(mount(SettingsView, { attachTo: document.body }));
    await flushPromises();

    const fileInput = wrapper.find('[data-testid="restore-file-input"]')
      .element as HTMLInputElement;
    await selectFileOnInput(fileInput, 'broken.json', '{"format":"wrong","schemaVersion":1}');

    const errorEl = wrapper.find('[data-testid="backup-error"]');
    expect(errorEl.exists()).toBe(true);
    expect(errorEl.attributes('role')).toBe('alert');
    expect(errorEl.text()).toMatch(/Unsupported backup format/i);

    const body = new DOMWrapper(document.body);
    expect(body.find('[data-testid="restore-confirm-btn"]').exists()).toBe(false);
  });

  it('previews a valid backup in RestoreBackupDialog, supports download-before-restore, and restores in Replace and Merge modes', async () => {
    const projectsStore = useProjectsStore();
    const settingsStore = useSettingsStore();
    const existing = await projectsStore.createProject(
      { title: 'Current Local Project' },
      '2026-12-18T10:00:00.000Z',
    );
    expect(existing.title).toBe('Current Local Project');

    const incomingBackup: TrycycleBackupV1 = {
      format: BACKUP_FORMAT,
      schemaVersion: BACKUP_SCHEMA_VERSION,
      exportedAt: '2026-12-19T18:00:00.000Z',
      data: {
        projects: [
          {
            id: 'backup-proj-1',
            kind: 'project',
            status: 'active',
            title: 'Restored From File',
            description: 'Clean backup',
            createdAt: '2026-12-10T08:00:00.000Z',
            updatedAt: '2026-12-19T18:00:00.000Z',
            deletedAt: null,
          },
        ],
        tasks: [
          {
            id: 'backup-task-1',
            projectId: 'missing-proj-warning',
            title: 'Orphan Task For Warning Preview',
            notes: '',
            leftOffNote: '',
            size: 'S',
            statProfile: createStatVector({ creative: -1 }),
            prerequisites: [],
            done: false,
            recurrenceCadence: null,
            customCadenceDays: null,
            createdAt: '2026-12-10T08:00:00.000Z',
            updatedAt: '2026-12-19T18:00:00.000Z',
            deletedAt: null,
          },
        ],
        dayTemplates: [],
        dailyLogs: [],
        timeBlocks: [],
      },
      preferences: {
        paletteId: 'tritanopia',
        location: { name: 'Denver', country: 'US', latitude: 39.7392, longitude: -104.9903 },
        use24HourClock: false,
      },
    };

    const wrapper = trackMount(mount(SettingsView, { attachTo: document.body }));
    await flushPromises();

    const fileInput = wrapper.find('[data-testid="restore-file-input"]')
      .element as HTMLInputElement;
    await selectFileOnInput(
      fileInput,
      'trycycle-backup-2026-12-19.json',
      serializeBackupJson(incomingBackup),
    );

    const body = new DOMWrapper(document.body);
    expect(body.find('[data-testid="restore-confirm-btn"]').exists()).toBe(true);
    expect(body.text()).toContain('trycycle-backup-2026-12-19.json');
    expect(body.text()).toMatch(/project ID not included/i);

    // Download current backup safeguard works right inside dialog
    await body.find('[data-testid="download-before-restore-btn"]').trigger('click');
    await vi.waitFor(() => {
      expect(capturedDownloads).toHaveLength(1);
    });

    // Switch to Merge mode and uncheck preferences restore
    const mergeRadio = body.find('[data-testid="restore-mode-merge"]');
    await mergeRadio.setValue(true);
    const prefsCheckbox = body.find('[data-testid="restore-prefs-checkbox"]');
    await prefsCheckbox.setValue(false);

    await body.find('[data-testid="restore-confirm-btn"]').trigger('click');
    await vi.waitFor(() => {
      expect(projectsStore.visibleProjects.map((p) => p.title).sort()).toEqual([
        'Current Local Project',
        'Restored From File',
      ]);
    });
    expect(settingsStore.paletteId).toBe('default');
    expect(wrapper.find('[data-testid="backup-notice"]').text()).toMatch(/merged/i);

    // Now upload again and confirm in Replace mode WITH preferences enabled
    await selectFileOnInput(
      fileInput,
      'trycycle-backup-2026-12-19.json',
      serializeBackupJson(incomingBackup),
    );
    await vi.waitFor(() => {
      expect(body.find('[data-testid="restore-confirm-btn"]').exists()).toBe(true);
    });
    await body.find('[data-testid="restore-confirm-btn"]').trigger('click');
    await vi.waitFor(() => {
      expect(projectsStore.visibleProjects.map((p) => p.title)).toEqual(['Restored From File']);
      expect(wrapper.find('[data-testid="backup-notice"]').exists()).toBe(true);
    });
    expect(settingsStore.paletteId).toBe('tritanopia');
    expect(settingsStore.use24HourClock).toBe(false);
    expect(settingsStore.location?.name).toBe('Denver');
    expect(wrapper.find('[data-testid="backup-notice"]').text()).toMatch(/restored/i);
  });

  it('canceling the restore dialog leaves local data and preferences untouched', async () => {
    const projectsStore = useProjectsStore();
    await projectsStore.createProject({ title: 'Untouched Project' });

    const wrapper = trackMount(mount(SettingsView, { attachTo: document.body }));
    await flushPromises();

    const fileInput = wrapper.find('[data-testid="restore-file-input"]')
      .element as HTMLInputElement;
    const emptyBackup: TrycycleBackupV1 = {
      format: BACKUP_FORMAT,
      schemaVersion: BACKUP_SCHEMA_VERSION,
      exportedAt: '2026-12-19T18:00:00.000Z',
      data: { projects: [], tasks: [], dayTemplates: [], dailyLogs: [], timeBlocks: [] },
    };

    await selectFileOnInput(fileInput, 'empty.json', serializeBackupJson(emptyBackup));
    const body = new DOMWrapper(document.body);
    await vi.waitFor(() => {
      expect(body.find('[data-testid="restore-cancel-btn"]').exists()).toBe(true);
    });

    await body.find('[data-testid="restore-cancel-btn"]').trigger('click');
    await flushPromises();

    expect(projectsStore.visibleProjects.map((p) => p.title)).toEqual(['Untouched Project']);
    expect(body.find('[data-testid="restore-confirm-btn"]').exists()).toBe(false);
  });

  it('switches Appearance & Solar Theme modes and updates active surface + palettes', async () => {
    const settingsStore = useSettingsStore();
    await settingsStore.hydrate();

    const wrapper = trackMount(mount(SettingsView, { attachTo: document.body }));
    await flushPromises();

    expect(wrapper.find('[data-testid="settings-theme-card"]').exists()).toBe(true);
    expect(settingsStore.themeMode).toBe('solar');

    await wrapper.find('[data-testid="theme-mode-light"]').trigger('click');
    await vi.waitFor(async () => {
      const saved = await getMetaValue<{ themeMode?: string }>(USER_PREFERENCES_KEY, {}, database);
      expect(saved.themeMode).toBe('light');
    });
    expect(settingsStore.themeMode).toBe('light');
    expect(settingsStore.resolvedTheme).toBe('light');

    await wrapper.find('[data-testid="theme-mode-dark"]').trigger('click');
    await vi.waitFor(async () => {
      const saved = await getMetaValue<{ themeMode?: string }>(USER_PREFERENCES_KEY, {}, database);
      expect(saved.themeMode).toBe('dark');
    });
    expect(settingsStore.themeMode).toBe('dark');
    expect(settingsStore.resolvedTheme).toBe('dark');

    await wrapper.find('[data-testid="theme-mode-solar"]').trigger('click');
    await vi.waitFor(async () => {
      const saved = await getMetaValue<{ themeMode?: string }>(USER_PREFERENCES_KEY, {}, database);
      expect(saved.themeMode).toBe('solar');
    });
    expect(settingsStore.themeMode).toBe('solar');
  });

  it('switches built-in presets via dropdown, customizes muscle colors, saves & deletes custom presets, and resets cleanly', async () => {
    const settingsStore = useSettingsStore();
    await settingsStore.hydrate();

    const wrapper = trackMount(mount(SettingsView, { attachTo: document.body }));
    await flushPromises();

    const presetSelect = wrapper.find('[data-testid="palette-preset-select"]');
    expect(presetSelect.exists()).toBe(true);
    expect((presetSelect.element as HTMLSelectElement).value).toBe('preset:default');
    expect(wrapper.find('[data-testid="custom-palette-section"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="reset-custom-palette-btn"]').exists()).toBe(false);

    // Pick a custom color -> enters unsaved custom state
    const analyticalInput = wrapper.find('[data-testid="custom-color-analytical"]');
    await analyticalInput.setValue('#ff551a');
    await analyticalInput.trigger('input');

    await vi.waitFor(async () => {
      const saved = await getMetaValue<{ customPaletteColors?: Record<string, string> | null }>(
        USER_PREFERENCES_KEY,
        {},
        database,
      );
      expect(saved.customPaletteColors?.analytical).toBe('#FF551A');
    });

    expect(settingsStore.isUnsavedCustomPalette).toBe(true);
    expect(settingsStore.activePalette.muscles.analytical.fill).toBe('#FF551A');
    expect((presetSelect.element as HTMLSelectElement).value).toBe('custom:unsaved');
    expect(wrapper.find('[data-testid="open-save-preset-btn"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="reset-custom-palette-btn"]').exists()).toBe(true);

    // Save current colors as a named custom preset
    await wrapper.find('[data-testid="open-save-preset-btn"]').trigger('click');
    await wrapper.find('[data-testid="custom-preset-name-input"]').setValue('Velodrome Custom');
    await wrapper.find('[data-testid="save-custom-preset-form"]').trigger('submit');

    await vi.waitFor(() => {
      expect(settingsStore.savedCustomPalettes).toHaveLength(1);
      expect(settingsStore.activeCustomPaletteId).toBe(settingsStore.savedCustomPalettes[0]?.id);
    });
    expect(settingsStore.isUnsavedCustomPalette).toBe(false);
    expect(wrapper.find('[data-testid="delete-saved-preset-btn"]').exists()).toBe(true);

    // Switch to built-in Tritanopia-Safe via dropdown -> clears custom override
    await presetSelect.setValue('preset:tritanopia');
    await presetSelect.trigger('change');
    await vi.waitFor(() => {
      expect(settingsStore.paletteId).toBe('tritanopia');
      expect(settingsStore.hasCustomPaletteColors).toBe(false);
    });

    // Switch back to saved custom preset via dropdown -> restores saved hexes
    const savedId = settingsStore.savedCustomPalettes[0]!.id;
    await presetSelect.setValue(`saved:${savedId}`);
    await presetSelect.trigger('change');
    await vi.waitFor(() => {
      expect(settingsStore.activeCustomPaletteId).toBe(savedId);
      expect(settingsStore.activePalette.muscles.analytical.fill).toBe('#FF551A');
    });

    // Delete saved preset -> removes it and restores base preset
    await wrapper.find('[data-testid="delete-saved-preset-btn"]').trigger('click');
    await vi.waitFor(() => {
      expect(settingsStore.savedCustomPalettes).toHaveLength(0);
      expect(settingsStore.activeCustomPaletteId).toBeNull();
      expect(settingsStore.hasCustomPaletteColors).toBe(false);
    });
  });
});
