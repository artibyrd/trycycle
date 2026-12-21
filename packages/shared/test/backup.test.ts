import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BACKUP_FORMAT,
  BACKUP_SCHEMA_VERSION,
  ValidationError,
  createBackupSnapshot,
  createStatLevels,
  createStatVector,
  parseBackupJson,
  serializeBackupJson,
  summarizeBackup,
  validateBackupPayload,
  type BackupDataPayload,
  type BackupPreferences,
  type DailyLog,
  type DayTemplate,
  type Project,
  type Task,
  type TimeBlock,
} from '../src';

const T1 = '2026-12-10T08:00:00.000Z';
const T2 = '2026-12-12T09:30:00.000Z';
const EXPORTED_AT = '2026-12-19T20:15:00.000Z';

function makeProject(overrides: Partial<Project> = {}): Project {
  return {
    id: 'proj-1',
    kind: 'project',
    status: 'active',
    title: 'Ship Backup Feature',
    description: 'Portable JSON export and restore',
    createdAt: T1,
    updatedAt: T2,
    deletedAt: null,
    ...overrides,
  };
}

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 'task-1',
    projectId: 'proj-1',
    title: 'Write schema validator',
    notes: 'Cover edge cases',
    leftOffNote: 'Starting tests',
    size: 'M',
    statProfile: createStatVector({ analytical: -2, executive: -1 }),
    prerequisites: [],
    done: false,
    recurrenceCadence: null,
    customCadenceDays: null,
    createdAt: T1,
    updatedAt: T2,
    deletedAt: null,
    ...overrides,
  };
}

function makeTemplate(overrides: Partial<DayTemplate> = {}): DayTemplate {
  return {
    id: 'tpl-1',
    name: 'Workday',
    weekdays: [1, 2, 3, 4, 5],
    slots: [
      {
        id: 'slot-sleep',
        label: 'Sleep',
        role: 'rest',
        strictness: 'fixed',
        startMinute: 1380,
        endMinute: 420,
        taskId: null,
        projectId: null,
        statProfile: createStatVector({
          analytical: 2,
          creative: 2,
          executive: 2,
          physical: 2,
          social: 2,
        }),
      },
    ],
    updatedAt: T2,
    deletedAt: null,
    ...overrides,
  };
}

function makeDailyLog(overrides: Partial<DailyLog> = {}): DailyLog {
  return {
    id: 'log-2026-12-19',
    date: '2026-12-19',
    templateId: 'tpl-1',
    isTemplateOverride: false,
    morningStats: createStatLevels(95),
    morningCheckedIn: true,
    eveningReconciled: false,
    endingStats: null,
    morningPlanSnapshot: null,
    updatedAt: T2,
    deletedAt: null,
    ...overrides,
  };
}

function makeTimeBlock(overrides: Partial<TimeBlock> = {}): TimeBlock {
  return {
    id: 'block-1',
    date: '2026-12-19',
    label: 'Deep Work',
    role: 'project',
    strictness: 'flexible',
    startMinute: 540,
    endMinute: 660,
    status: 'planned',
    taskId: 'task-1',
    projectId: 'proj-1',
    statProfile: createStatVector({ analytical: -3 }),
    updatedAt: T2,
    deletedAt: null,
    ...overrides,
  };
}

function makeFullData(): BackupDataPayload {
  return {
    projects: [makeProject()],
    tasks: [makeTask()],
    dayTemplates: [makeTemplate()],
    dailyLogs: [makeDailyLog()],
    timeBlocks: [makeTimeBlock()],
  };
}

const SAMPLE_PREFS: BackupPreferences = {
  paletteId: 'deuteranopia',
  location: {
    name: 'Denver',
    country: 'US',
    latitude: 39.7392,
    longitude: -104.9903,
  },
  use24HourClock: false,
};

describe('Portable JSON Backup Schema & Validator (@trycycle/shared)', () => {
  it('round-trips a full backup snapshot cleanly and deterministically sorts records', () => {
    const data: BackupDataPayload = {
      projects: [
        makeProject({ id: 'proj-b', createdAt: T2 }),
        makeProject({ id: 'proj-a', createdAt: T1 }),
        makeProject({ id: 'proj-deleted', deletedAt: T2 }),
      ],
      tasks: [
        makeTask({ id: 'task-b', projectId: 'proj-b', createdAt: T2 }),
        makeTask({ id: 'task-a', projectId: 'proj-a', createdAt: T1 }),
        makeTask({ id: 'task-deleted', projectId: 'proj-a', deletedAt: T2 }),
      ],
      dayTemplates: [
        makeTemplate({ id: 'tpl-z', name: 'Weekend' }),
        makeTemplate({ id: 'tpl-a', name: 'Day Off' }),
        makeTemplate({ id: 'tpl-deleted', deletedAt: T2 }),
      ],
      dailyLogs: [
        makeDailyLog({ id: 'log-2', date: '2026-12-19', templateId: 'tpl-z' }),
        makeDailyLog({ id: 'log-1', date: '2026-12-18', templateId: 'tpl-a' }),
        makeDailyLog({ id: 'log-deleted', date: '2026-12-17', deletedAt: T2 }),
      ],
      timeBlocks: [
        makeTimeBlock({
          id: 'blk-late',
          date: '2026-12-19',
          startMinute: 720,
          endMinute: 780,
          projectId: 'proj-a',
          taskId: 'task-a',
        }),
        makeTimeBlock({
          id: 'blk-early',
          date: '2026-12-19',
          startMinute: 480,
          endMinute: 540,
          projectId: 'proj-a',
          taskId: 'task-a',
        }),
        makeTimeBlock({ id: 'blk-deleted', deletedAt: T2 }),
      ],
    };

    const snapshot = createBackupSnapshot(data, {
      exportedAt: EXPORTED_AT,
      preferences: SAMPLE_PREFS,
    });

    expect(snapshot.format).toBe(BACKUP_FORMAT);
    expect(snapshot.schemaVersion).toBe(BACKUP_SCHEMA_VERSION);
    expect(snapshot.exportedAt).toBe(EXPORTED_AT);
    // Tombstones excluded on export
    expect(snapshot.data.projects.map((p) => p.id)).toEqual(['proj-a', 'proj-b']);
    expect(snapshot.data.tasks.map((t) => t.id)).toEqual(['task-a', 'task-b']);
    expect(snapshot.data.dayTemplates.map((t) => t.id)).toEqual(['tpl-a', 'tpl-z']);
    expect(snapshot.data.dailyLogs.map((l) => l.id)).toEqual(['log-1', 'log-2']);
    expect(snapshot.data.timeBlocks.map((b) => b.id)).toEqual(['blk-early', 'blk-late']);
    expect(snapshot.preferences).toEqual(SAMPLE_PREFS);

    const json = serializeBackupJson(snapshot);
    expect(json.endsWith('\n')).toBe(true);

    const parsed = parseBackupJson(json);
    expect(parsed.backup).toEqual(snapshot);
    expect(parsed.warnings).toEqual([]);
    expect(parsed.summary).toEqual({
      projects: 2,
      tasks: 2,
      dayTemplates: 2,
      dailyLogs: 2,
      timeBlocks: 2,
      totalRecords: 10,
      hasPreferences: true,
    });
  });

  it('accepts minimal external-app JSON payloads with omitted optional arrays, deletedAt, and preferences', () => {
    const externalJson = JSON.stringify({
      format: 'trycycle-backup',
      schemaVersion: 1,
      exportedAt: EXPORTED_AT,
      data: {
        projects: [
          {
            id: 'ext-proj-1',
            kind: 'project',
            status: 'active',
            title: 'Imported From External Tool',
            description: 'Generated by Python script',
            createdAt: T1,
            updatedAt: T1,
          },
        ],
      },
    });

    const parsed = parseBackupJson(externalJson);
    expect(parsed.backup.data.projects).toHaveLength(1);
    expect(parsed.backup.data.projects[0]?.deletedAt).toBeNull();
    expect(parsed.backup.data.tasks).toEqual([]);
    expect(parsed.backup.data.dayTemplates).toEqual([]);
    expect(parsed.backup.data.dailyLogs).toEqual([]);
    expect(parsed.backup.data.timeBlocks).toEqual([]);
    expect(parsed.backup.preferences).toBeUndefined();
    expect(parsed.warnings).toEqual([]);
    expect(summarizeBackup(parsed.backup)).toEqual({
      projects: 1,
      tasks: 0,
      dayTemplates: 0,
      dailyLogs: 0,
      timeBlocks: 0,
      totalRecords: 1,
      hasPreferences: false,
    });
  });

  it('rejects invalid JSON, wrong format, unsupported schema versions, and malformed fields', () => {
    expect(() => parseBackupJson('{not valid json')).toThrow(ValidationError);

    expect(() =>
      validateBackupPayload({
        format: 'some-other-app',
        schemaVersion: 1,
        exportedAt: EXPORTED_AT,
        data: {},
      }),
    ).toThrow(/format/i);

    expect(() =>
      validateBackupPayload({
        format: BACKUP_FORMAT,
        schemaVersion: 2,
        exportedAt: EXPORTED_AT,
        data: {},
      }),
    ).toThrow(/schemaVersion.*2/i);

    expect(() =>
      validateBackupPayload({
        format: BACKUP_FORMAT,
        schemaVersion: 1,
        exportedAt: 'yesterday',
        data: {},
      }),
    ).toThrow(/exportedAt/i);

    expect(() =>
      validateBackupPayload({
        format: BACKUP_FORMAT,
        schemaVersion: 1,
        exportedAt: EXPORTED_AT,
        data: {
          tasks: [makeTask({ statProfile: createStatVector({ analytical: -9 }) })],
        },
      }),
    ).toThrow(/data\.tasks\[0\]\.statProfile\.analytical/);

    // Invalid preferences
    expect(() =>
      validateBackupPayload({
        format: BACKUP_FORMAT,
        schemaVersion: 1,
        exportedAt: EXPORTED_AT,
        data: {},
        preferences: {
          paletteId: 'neon-invalid',
          location: null,
          use24HourClock: true,
        },
      }),
    ).toThrow(/preferences\.paletteId/);

    expect(() =>
      validateBackupPayload({
        format: BACKUP_FORMAT,
        schemaVersion: 1,
        exportedAt: EXPORTED_AT,
        data: {},
        preferences: {
          paletteId: 'default',
          location: { name: 'Mars', latitude: 120, longitude: 0 },
          use24HourClock: true,
        },
      }),
    ).toThrow(/preferences\.location\.latitude/);
  });

  it('rejects duplicate IDs, duplicate dailyLog dates, zero-duration spans, and cyclic task prerequisites', () => {
    // Duplicate project IDs
    expect(() =>
      validateBackupPayload({
        format: BACKUP_FORMAT,
        schemaVersion: 1,
        exportedAt: EXPORTED_AT,
        data: {
          projects: [makeProject({ id: 'dup-1' }), makeProject({ id: 'dup-1' })],
        },
      }),
    ).toThrow(/Duplicate id "dup-1" in data\.projects/);

    // Duplicate dailyLog date
    expect(() =>
      validateBackupPayload({
        format: BACKUP_FORMAT,
        schemaVersion: 1,
        exportedAt: EXPORTED_AT,
        data: {
          dailyLogs: [
            makeDailyLog({ id: 'log-a', date: '2026-12-19' }),
            makeDailyLog({ id: 'log-b', date: '2026-12-19' }),
          ],
        },
      }),
    ).toThrow(/Duplicate dailyLogs entry for date "2026-12-19"/);

    // Zero-duration TimeBlock
    expect(() =>
      validateBackupPayload({
        format: BACKUP_FORMAT,
        schemaVersion: 1,
        exportedAt: EXPORTED_AT,
        data: {
          timeBlocks: [makeTimeBlock({ startMinute: 600, endMinute: 600 })],
        },
      }),
    ).toThrow(/non-zero duration/i);

    // Zero-duration TemplateSlot
    expect(() =>
      validateBackupPayload({
        format: BACKUP_FORMAT,
        schemaVersion: 1,
        exportedAt: EXPORTED_AT,
        data: {
          dayTemplates: [
            makeTemplate({
              slots: [
                {
                  id: 's1',
                  label: 'Zero',
                  role: 'routine',
                  strictness: 'fixed',
                  startMinute: 300,
                  endMinute: 300,
                  taskId: null,
                  projectId: null,
                  statProfile: createStatVector(),
                },
              ],
            }),
          ],
        },
      }),
    ).toThrow(/non-zero duration/i);

    // Cyclic task prerequisites (A -> B -> A)
    expect(() =>
      validateBackupPayload({
        format: BACKUP_FORMAT,
        schemaVersion: 1,
        exportedAt: EXPORTED_AT,
        data: {
          projects: [makeProject()],
          tasks: [
            makeTask({ id: 't-a', prerequisites: ['t-b'] }),
            makeTask({ id: 't-b', prerequisites: ['t-a'] }),
          ],
        },
      }),
    ).toThrow(/Cyclic task prerequisite/i);
  });

  it('strips prototype-polluting keys and surfaces non-fatal warnings for tombstones and dangling references', () => {
    const rawJson = JSON.stringify({
      format: BACKUP_FORMAT,
      schemaVersion: 1,
      exportedAt: EXPORTED_AT,
      __proto__: { polluted: true },
      data: {
        projects: [
          makeProject({ id: 'proj-live' }),
          makeProject({ id: 'proj-gone', deletedAt: T2 }),
        ],
        tasks: [
          makeTask({ id: 't-orphan', projectId: 'proj-missing', prerequisites: ['task-missing'] }),
        ],
        dailyLogs: [makeDailyLog({ templateId: 'tpl-missing' })],
        timeBlocks: [makeTimeBlock({ projectId: 'proj-missing', taskId: 'task-missing' })],
      },
    });

    const parsed = parseBackupJson(rawJson);
    expect(parsed.backup.data.projects.map((p) => p.id)).toEqual(['proj-live']);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(parsed.backup, '__proto__')).toBe(false);
    expect(parsed.warnings.length).toBeGreaterThanOrEqual(4);
    expect(parsed.warnings.some((w) => /tombstoned/i.test(w))).toBe(true);
    expect(parsed.warnings.some((w) => /project ID/i.test(w))).toBe(true);
    expect(parsed.warnings.some((w) => /day template ID/i.test(w))).toBe(true);
  });

  it('ships a valid JSON Schema document matching TrycycleBackupV1 at docs/schemas/trycycle-backup-v1.schema.json', () => {
    const schemaPath = resolve(__dirname, '../../../docs/schemas/trycycle-backup-v1.schema.json');
    const schema = JSON.parse(readFileSync(schemaPath, 'utf-8')) as Record<string, unknown>;
    expect(schema.$schema).toContain('json-schema.org');
    expect(schema.type).toBe('object');
    const props = schema.properties as Record<string, Record<string, unknown>>;
    expect(props.format?.const).toBe(BACKUP_FORMAT);
    expect(props.schemaVersion?.const).toBe(BACKUP_SCHEMA_VERSION);
    expect(props.data).toBeDefined();
    expect(props.preferences).toBeDefined();
  });

  it('does not mutate caller data when creating snapshots', () => {
    const data = makeFullData();
    const snapshot = createBackupSnapshot(data, { exportedAt: EXPORTED_AT });
    snapshot.data.projects[0]!.title = 'Mutated';
    snapshot.data.tasks[0]!.statProfile.analytical = 3;
    expect(data.projects[0]?.title).toBe('Ship Backup Feature');
    expect(data.tasks[0]?.statProfile.analytical).toBe(-2);
  });

  it('round-trips optional preferences.themeMode and accepts legacy backups without themeMode', () => {
    const data = makeFullData();
    const withTheme = createBackupSnapshot(data, {
      exportedAt: EXPORTED_AT,
      preferences: {
        paletteId: 'default',
        location: null,
        use24HourClock: true,
        themeMode: 'solar',
      },
    });
    const parsedWithTheme = parseBackupJson(serializeBackupJson(withTheme));
    expect(parsedWithTheme.backup.preferences?.themeMode).toBe('solar');

    const legacy = createBackupSnapshot(data, {
      exportedAt: EXPORTED_AT,
      preferences: {
        paletteId: 'deuteranopia',
        location: null,
        use24HourClock: false,
      },
    });
    const parsedLegacy = parseBackupJson(serializeBackupJson(legacy));
    expect(parsedLegacy.backup.preferences?.themeMode).toBeUndefined();
    expect(parsedLegacy.backup.preferences?.paletteId).toBe('deuteranopia');

    const badTheme = JSON.stringify({
      ...withTheme,
      preferences: { ...withTheme.preferences, themeMode: 'neon-disco' },
    });
    expect(() => parseBackupJson(badTheme)).toThrow(ValidationError);
  });

  it('round-trips optional preferences.customPaletteColors and rejects malformed custom hex values', () => {
    const data = makeFullData();
    const withCustom = createBackupSnapshot(data, {
      exportedAt: EXPORTED_AT,
      preferences: {
        paletteId: 'default',
        location: null,
        use24HourClock: true,
        themeMode: 'solar',
        customPaletteColors: {
          analytical: '#ff551a',
          physical: '#009E73',
        },
        savedCustomPalettes: [
          {
            id: 'preset-sunset',
            name: 'Sunset Contrast',
            colors: {
              analytical: '#3b82f6',
              executive: '#c084fc',
              social: '#fb7185',
              creative: '#fbbf24',
              physical: '#009e73',
            },
          },
        ],
        activeCustomPaletteId: 'preset-sunset',
      },
    });
    const parsed = parseBackupJson(serializeBackupJson(withCustom));
    expect(parsed.backup.preferences?.customPaletteColors).toEqual({
      analytical: '#FF551A',
      physical: '#009E73',
    });
    expect(parsed.backup.preferences?.savedCustomPalettes).toEqual([
      {
        id: 'preset-sunset',
        name: 'Sunset Contrast',
        colors: {
          analytical: '#3B82F6',
          executive: '#C084FC',
          social: '#FB7185',
          creative: '#FBBF24',
          physical: '#009E73',
        },
      },
    ]);
    expect(parsed.backup.preferences?.activeCustomPaletteId).toBe('preset-sunset');

    const badHex = JSON.stringify({
      ...withCustom,
      preferences: {
        ...withCustom.preferences,
        customPaletteColors: { analytical: 'orange' },
      },
    });
    expect(() => parseBackupJson(badHex)).toThrow(ValidationError);

    const unknownMuscle = JSON.stringify({
      ...withCustom,
      preferences: {
        ...withCustom.preferences,
        customPaletteColors: { luck: '#FF551A' },
      },
    });
    expect(() => parseBackupJson(unknownMuscle)).toThrow(ValidationError);
  });
});
