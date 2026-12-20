import {
  PALETTE_IDS,
  THEME_MODES,
  isValidHexColor,
  type CustomMuscleColors,
  type PaletteId,
  type SavedCustomPalette,
  type ThemeMode,
} from './palettes';
import {
  MUSCLE_GROUPS,
  type DailyLog,
  type DayTemplate,
  type MuscleGroup,
  type Project,
  type Task,
  type TemplateSlot,
  type TimeBlock,
} from './types';
import {
  ValidationError,
  assertBoolean,
  assertEnum,
  assertNonEmptyString,
  isPlainObject,
  normalizeIsoTimestamp,
  validateSyncPayload,
  type SyncDeltaPayload,
} from './validation';
import { detectCycle } from '../tasks/dag';
import { durationMinutes } from '../time/intervals';

export const BACKUP_FORMAT = 'trycycle-backup' as const;
export const BACKUP_SCHEMA_VERSION = 1 as const;

export interface BackupUserLocation {
  name: string;
  country?: string;
  latitude: number;
  longitude: number;
}

export interface BackupPreferences {
  paletteId: PaletteId;
  location: BackupUserLocation | null;
  use24HourClock: boolean;
  themeMode?: ThemeMode;
  customPaletteColors?: CustomMuscleColors | null;
  savedCustomPalettes?: SavedCustomPalette[];
  activeCustomPaletteId?: string | null;
}

export type BackupDataPayload = SyncDeltaPayload;

export interface TrycycleBackupV1 {
  format: typeof BACKUP_FORMAT;
  schemaVersion: typeof BACKUP_SCHEMA_VERSION;
  exportedAt: string;
  data: BackupDataPayload;
  preferences?: BackupPreferences;
}

export interface CreateBackupOptions {
  exportedAt: string;
  preferences?: BackupPreferences;
}

export interface BackupSummary {
  projects: number;
  tasks: number;
  dayTemplates: number;
  dailyLogs: number;
  timeBlocks: number;
  totalRecords: number;
  hasPreferences: boolean;
}

export interface ParsedBackupResult {
  backup: TrycycleBackupV1;
  summary: BackupSummary;
  warnings: string[];
}

const VALID_PALETTE_IDS = new Set<PaletteId>(PALETTE_IDS);
const VALID_THEME_MODES = new Set<ThemeMode>(THEME_MODES);
const VALID_MUSCLE_GROUPS = new Set<string>(MUSCLE_GROUPS);

function getOwn(obj: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(obj, key) ? obj[key] : undefined;
}

function cloneLocation(location: BackupUserLocation): BackupUserLocation {
  const cloned: BackupUserLocation = {
    name: location.name,
    latitude: location.latitude,
    longitude: location.longitude,
  };
  if (location.country !== undefined) {
    cloned.country = location.country;
  }
  return cloned;
}

function cloneCustomPaletteColors(colors: CustomMuscleColors): CustomMuscleColors | undefined {
  const cloned: CustomMuscleColors = {};
  let hasAny = false;
  for (const muscle of MUSCLE_GROUPS) {
    const val = colors[muscle];
    if (val !== undefined) {
      cloned[muscle] = val;
      hasAny = true;
    }
  }
  return hasAny ? cloned : undefined;
}

function cloneSavedCustomPalette(preset: SavedCustomPalette): SavedCustomPalette {
  return {
    id: preset.id,
    name: preset.name,
    colors: { ...preset.colors },
  };
}

function clonePreferences(prefs: BackupPreferences): BackupPreferences {
  const cloned: BackupPreferences = {
    paletteId: prefs.paletteId,
    location: prefs.location ? cloneLocation(prefs.location) : null,
    use24HourClock: prefs.use24HourClock,
  };
  if (prefs.themeMode !== undefined) {
    cloned.themeMode = prefs.themeMode;
  }
  if (prefs.customPaletteColors) {
    const customColors = cloneCustomPaletteColors(prefs.customPaletteColors);
    if (customColors) {
      cloned.customPaletteColors = customColors;
    }
  }
  if (prefs.savedCustomPalettes && prefs.savedCustomPalettes.length > 0) {
    cloned.savedCustomPalettes = prefs.savedCustomPalettes.map(cloneSavedCustomPalette);
  }
  if (prefs.activeCustomPaletteId !== undefined && prefs.activeCustomPaletteId !== null) {
    cloned.activeCustomPaletteId = prefs.activeCustomPaletteId;
  }
  return cloned;
}

function cloneProject(project: Project): Project {
  return { ...project };
}

function cloneTask(task: Task): Task {
  return {
    ...task,
    statProfile: { ...task.statProfile },
    prerequisites: [...task.prerequisites],
  };
}

function cloneTemplateSlot(slot: TemplateSlot): TemplateSlot {
  return {
    ...slot,
    statProfile: { ...slot.statProfile },
  };
}

function cloneDayTemplate(template: DayTemplate): DayTemplate {
  return {
    ...template,
    weekdays: [...template.weekdays],
    slots: template.slots.map(cloneTemplateSlot),
  };
}

function cloneTimeBlock(block: TimeBlock): TimeBlock {
  return {
    ...block,
    statProfile: { ...block.statProfile },
  };
}

function cloneDailyLog(log: DailyLog): DailyLog {
  return {
    ...log,
    morningStats: { ...log.morningStats },
    endingStats: log.endingStats ? { ...log.endingStats } : null,
    morningPlanSnapshot: log.morningPlanSnapshot
      ? log.morningPlanSnapshot.map(cloneTimeBlock)
      : null,
  };
}

function sortBackupData(data: BackupDataPayload): BackupDataPayload {
  return {
    projects: data.projects
      .filter((p) => p.deletedAt === null)
      .map(cloneProject)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)),
    tasks: data.tasks
      .filter((t) => t.deletedAt === null)
      .map(cloneTask)
      .sort(
        (a, b) =>
          a.projectId.localeCompare(b.projectId) ||
          a.createdAt.localeCompare(b.createdAt) ||
          a.id.localeCompare(b.id),
      ),
    dayTemplates: data.dayTemplates
      .filter((t) => t.deletedAt === null)
      .map(cloneDayTemplate)
      .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)),
    dailyLogs: data.dailyLogs
      .filter((l) => l.deletedAt === null)
      .map(cloneDailyLog)
      .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id)),
    timeBlocks: data.timeBlocks
      .filter((b) => b.deletedAt === null)
      .map(cloneTimeBlock)
      .sort(
        (a, b) =>
          a.date.localeCompare(b.date) || a.startMinute - b.startMinute || a.id.localeCompare(b.id),
      ),
  };
}

/**
 * Creates a clean, deterministic, tombstone-free TrycycleBackupV1 snapshot.
 */
export function createBackupSnapshot(
  data: BackupDataPayload,
  options: CreateBackupOptions,
): TrycycleBackupV1 {
  const exportedAt = normalizeIsoTimestamp(options.exportedAt, 'exportedAt');
  const snapshot: TrycycleBackupV1 = {
    format: BACKUP_FORMAT,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt,
    data: sortBackupData(data),
  };

  if (options.preferences !== undefined) {
    snapshot.preferences = validateBackupPreferences(
      clonePreferences(options.preferences),
      'preferences',
    );
  }

  return snapshot;
}

/**
 * Serializes a TrycycleBackupV1 object to pretty-printed UTF-8 JSON with a trailing newline.
 */
export function serializeBackupJson(backup: TrycycleBackupV1): string {
  return `${JSON.stringify(backup, null, 2)}\n`;
}

/**
 * Summarizes record counts and preference presence for UI previews and notices.
 */
export function summarizeBackup(
  backup: Pick<TrycycleBackupV1, 'data' | 'preferences'>,
): BackupSummary {
  const projects = backup.data.projects.length;
  const tasks = backup.data.tasks.length;
  const dayTemplates = backup.data.dayTemplates.length;
  const dailyLogs = backup.data.dailyLogs.length;
  const timeBlocks = backup.data.timeBlocks.length;
  return {
    projects,
    tasks,
    dayTemplates,
    dailyLogs,
    timeBlocks,
    totalRecords: projects + tasks + dayTemplates + dailyLogs + timeBlocks,
    hasPreferences: backup.preferences !== undefined,
  };
}

function validateBackupLocation(raw: unknown, field: string): BackupUserLocation {
  if (!isPlainObject(raw)) {
    throw new ValidationError(`${field} must be an object or null`);
  }

  const name = assertNonEmptyString(getOwn(raw, 'name'), `${field}.name`).trim();

  const rawLat = getOwn(raw, 'latitude');
  if (typeof rawLat !== 'number' || !Number.isFinite(rawLat) || rawLat < -90 || rawLat > 90) {
    throw new ValidationError(`${field}.latitude must be a finite number between -90 and 90`);
  }

  const rawLng = getOwn(raw, 'longitude');
  if (typeof rawLng !== 'number' || !Number.isFinite(rawLng) || rawLng < -180 || rawLng > 180) {
    throw new ValidationError(`${field}.longitude must be a finite number between -180 and 180`);
  }

  const location: BackupUserLocation = {
    name,
    latitude: rawLat === 0 ? 0 : rawLat,
    longitude: rawLng === 0 ? 0 : rawLng,
  };

  const rawCountry = getOwn(raw, 'country');
  if (rawCountry !== undefined && rawCountry !== null) {
    const country = assertNonEmptyString(rawCountry, `${field}.country`).trim();
    location.country = country;
  }

  return location;
}

function validateCustomPaletteColors(raw: unknown, field: string): CustomMuscleColors | undefined {
  if (!isPlainObject(raw)) {
    throw new ValidationError(`${field} must be an object or null`);
  }

  const validated: CustomMuscleColors = {};
  let hasAny = false;
  for (const key of Object.keys(raw)) {
    if (!VALID_MUSCLE_GROUPS.has(key)) {
      throw new ValidationError(`${field}.${key} is not a recognized muscle group`);
    }
    const rawHex = getOwn(raw, key);
    if (rawHex === undefined || rawHex === null) {
      continue;
    }
    if (!isValidHexColor(rawHex)) {
      throw new ValidationError(`${field}.${key} must be a 6-digit hex color (e.g., #38BDF8)`);
    }
    validated[key as MuscleGroup] = rawHex.toUpperCase();
    hasAny = true;
  }

  return hasAny ? validated : undefined;
}

function validateSavedCustomPalettes(raw: unknown, field: string): SavedCustomPalette[] {
  if (!Array.isArray(raw)) {
    throw new ValidationError(`${field} must be an array`);
  }
  const seen = new Set<string>();
  const validated: SavedCustomPalette[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const entry = raw[i];
    const itemField = `${field}[${i}]`;
    if (!isPlainObject(entry)) {
      throw new ValidationError(`${itemField} must be an object`);
    }
    const id = assertNonEmptyString(getOwn(entry, 'id'), `${itemField}.id`).trim();
    if (seen.has(id)) {
      throw new ValidationError(`Duplicate id "${id}" in ${field}`);
    }
    seen.add(id);
    const name = assertNonEmptyString(getOwn(entry, 'name'), `${itemField}.name`).trim();
    const rawColors = getOwn(entry, 'colors');
    if (!isPlainObject(rawColors)) {
      throw new ValidationError(`${itemField}.colors must be an object`);
    }
    const colors = {} as Record<MuscleGroup, string>;
    for (const muscle of MUSCLE_GROUPS) {
      const hex = getOwn(rawColors, muscle);
      if (!isValidHexColor(hex)) {
        throw new ValidationError(
          `${itemField}.colors.${muscle} must be a 6-digit hex color (e.g., #38BDF8)`,
        );
      }
      colors[muscle] = hex.toUpperCase();
    }
    validated.push({ id, name, colors });
  }
  return validated;
}

function validateBackupPreferences(raw: unknown, field: string): BackupPreferences {
  if (!isPlainObject(raw)) {
    throw new ValidationError(`${field} must be an object`);
  }

  const paletteId = assertEnum(getOwn(raw, 'paletteId'), VALID_PALETTE_IDS, `${field}.paletteId`);
  const use24HourClock = assertBoolean(getOwn(raw, 'use24HourClock'), `${field}.use24HourClock`);

  const rawLocation = getOwn(raw, 'location');
  const location =
    rawLocation === null || rawLocation === undefined
      ? null
      : validateBackupLocation(rawLocation, `${field}.location`);

  const rawThemeMode = getOwn(raw, 'themeMode');
  const prefs: BackupPreferences = {
    paletteId,
    location,
    use24HourClock,
  };
  if (rawThemeMode !== undefined && rawThemeMode !== null) {
    prefs.themeMode = assertEnum(rawThemeMode, VALID_THEME_MODES, `${field}.themeMode`);
  }

  const rawCustomColors = getOwn(raw, 'customPaletteColors');
  if (rawCustomColors !== undefined && rawCustomColors !== null) {
    const customColors = validateCustomPaletteColors(
      rawCustomColors,
      `${field}.customPaletteColors`,
    );
    if (customColors) {
      prefs.customPaletteColors = customColors;
    }
  }

  const rawSavedPalettes = getOwn(raw, 'savedCustomPalettes');
  if (rawSavedPalettes !== undefined && rawSavedPalettes !== null) {
    const saved = validateSavedCustomPalettes(rawSavedPalettes, `${field}.savedCustomPalettes`);
    if (saved.length > 0) {
      prefs.savedCustomPalettes = saved;
    }
  }

  const rawActiveCustomId = getOwn(raw, 'activeCustomPaletteId');
  if (rawActiveCustomId !== undefined && rawActiveCustomId !== null) {
    prefs.activeCustomPaletteId = assertNonEmptyString(
      rawActiveCustomId,
      `${field}.activeCustomPaletteId`,
    ).trim();
  }

  return prefs;
}

function assertUniqueIds<T extends { id: string }>(records: readonly T[], field: string): void {
  const seen = new Set<string>();
  for (const record of records) {
    if (seen.has(record.id)) {
      throw new ValidationError(`Duplicate id "${record.id}" in ${field}`);
    }
    seen.add(record.id);
  }
}

function assertUniqueDailyLogDates(logs: readonly DailyLog[]): void {
  const seen = new Set<string>();
  for (const log of logs) {
    if (seen.has(log.date)) {
      throw new ValidationError(`Duplicate dailyLogs entry for date "${log.date}"`);
    }
    seen.add(log.date);
  }
}

function assertNonZeroDurations(
  templates: readonly DayTemplate[],
  blocks: readonly TimeBlock[],
  logs: readonly DailyLog[],
): void {
  for (let i = 0; i < templates.length; i++) {
    const template = templates[i]!;
    const slotIds = new Set<string>();
    for (let j = 0; j < template.slots.length; j++) {
      const slot = template.slots[j]!;
      if (slotIds.has(slot.id)) {
        throw new ValidationError(
          `Duplicate slot id "${slot.id}" in data.dayTemplates[${i}].slots`,
        );
      }
      slotIds.add(slot.id);
      if (durationMinutes(slot.startMinute, slot.endMinute) <= 0) {
        throw new ValidationError(
          `data.dayTemplates[${i}].slots[${j}] must have non-zero duration (startMinute !== endMinute)`,
        );
      }
    }
  }

  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i]!;
    if (durationMinutes(block.startMinute, block.endMinute) <= 0) {
      throw new ValidationError(
        `data.timeBlocks[${i}] must have non-zero duration (startMinute !== endMinute)`,
      );
    }
  }

  for (let i = 0; i < logs.length; i++) {
    const snapshot = logs[i]!.morningPlanSnapshot;
    if (!snapshot) {
      continue;
    }
    for (let j = 0; j < snapshot.length; j++) {
      const block = snapshot[j]!;
      if (durationMinutes(block.startMinute, block.endMinute) <= 0) {
        throw new ValidationError(
          `data.dailyLogs[${i}].morningPlanSnapshot[${j}] must have non-zero duration (startMinute !== endMinute)`,
        );
      }
    }
  }
}

function collectReferentialWarnings(data: BackupDataPayload, tombstonedCount: number): string[] {
  const warnings: string[] = [];

  if (tombstonedCount > 0) {
    warnings.push(
      `Skipped ${tombstonedCount} deleted (tombstoned) record${tombstonedCount === 1 ? '' : 's'} present in the backup file.`,
    );
  }

  const projectIds = new Set(data.projects.map((p) => p.id));
  const taskById = new Map(data.tasks.map((t) => [t.id, t]));
  const templateIds = new Set(data.dayTemplates.map((t) => t.id));

  let orphanTaskProjects = 0;
  let danglingPrereqs = 0;
  for (const task of data.tasks) {
    if (!projectIds.has(task.projectId)) {
      orphanTaskProjects += 1;
    }
    for (const prereqId of task.prerequisites) {
      const prereqTask = taskById.get(prereqId);
      if (!prereqTask || prereqTask.projectId !== task.projectId) {
        danglingPrereqs += 1;
      }
    }
  }
  if (orphanTaskProjects > 0) {
    warnings.push(
      `${orphanTaskProjects} task${orphanTaskProjects === 1 ? ' references' : 's reference'} a project ID not included in this backup.`,
    );
  }
  if (danglingPrereqs > 0) {
    warnings.push(
      `${danglingPrereqs} task prerequisite${danglingPrereqs === 1 ? ' references' : 's reference'} a task ID not included in the same project in this backup.`,
    );
  }

  let danglingLogTemplates = 0;
  for (const log of data.dailyLogs) {
    if (log.templateId !== null && !templateIds.has(log.templateId)) {
      danglingLogTemplates += 1;
    }
  }
  if (danglingLogTemplates > 0) {
    warnings.push(
      `${danglingLogTemplates} daily log${danglingLogTemplates === 1 ? ' references' : 's reference'} a day template ID not included in this backup.`,
    );
  }

  let danglingBlockRefs = 0;
  for (const block of data.timeBlocks) {
    const missingProject = block.projectId !== null && !projectIds.has(block.projectId);
    const missingTask = block.taskId !== null && !taskById.has(block.taskId);
    if (missingProject || missingTask) {
      danglingBlockRefs += 1;
    }
  }
  if (danglingBlockRefs > 0) {
    warnings.push(
      `${danglingBlockRefs} time block${danglingBlockRefs === 1 ? ' references' : 's reference'} a project or task ID not included in this backup.`,
    );
  }

  let danglingSlotRefs = 0;
  for (const template of data.dayTemplates) {
    for (const slot of template.slots) {
      const missingProject = slot.projectId !== null && !projectIds.has(slot.projectId);
      const missingTask = slot.taskId !== null && !taskById.has(slot.taskId);
      if (missingProject || missingTask) {
        danglingSlotRefs += 1;
      }
    }
  }
  if (danglingSlotRefs > 0) {
    warnings.push(
      `${danglingSlotRefs} template slot${danglingSlotRefs === 1 ? ' references' : 's reference'} a project or task ID not included in this backup.`,
    );
  }

  return warnings;
}

/**
 * Validates an untrusted parsed JSON value against the TrycycleBackupV1 contract.
 * Throws ValidationError on structural, type, version, uniqueness, or DAG-cycle violations.
 */
export function validateBackupPayload(raw: unknown): ParsedBackupResult {
  if (!isPlainObject(raw)) {
    throw new ValidationError('Backup root must be a JSON object');
  }

  const format = getOwn(raw, 'format');
  if (format !== BACKUP_FORMAT) {
    throw new ValidationError(`Unsupported backup format: expected "${BACKUP_FORMAT}"`);
  }

  const schemaVersion = getOwn(raw, 'schemaVersion');
  if (typeof schemaVersion !== 'number' || !Number.isInteger(schemaVersion)) {
    throw new ValidationError('schemaVersion must be an integer');
  }
  if (schemaVersion !== BACKUP_SCHEMA_VERSION) {
    throw new ValidationError(
      `Unsupported backup schemaVersion ${schemaVersion}; this version of Trycycle supports version ${BACKUP_SCHEMA_VERSION}.`,
    );
  }

  const exportedAt = normalizeIsoTimestamp(getOwn(raw, 'exportedAt'), 'exportedAt');

  const rawData = getOwn(raw, 'data');
  if (!isPlainObject(rawData)) {
    throw new ValidationError('data must be a JSON object');
  }

  const validatedAll = validateSyncPayload(rawData, 'data.');

  // Check duplicate IDs across all records in the raw file first (including tombstones).
  assertUniqueIds(validatedAll.projects, 'data.projects');
  assertUniqueIds(validatedAll.tasks, 'data.tasks');
  assertUniqueIds(validatedAll.dayTemplates, 'data.dayTemplates');
  assertUniqueIds(validatedAll.dailyLogs, 'data.dailyLogs');
  assertUniqueIds(validatedAll.timeBlocks, 'data.timeBlocks');

  const activeData: BackupDataPayload = {
    projects: validatedAll.projects.filter((p) => p.deletedAt === null),
    tasks: validatedAll.tasks.filter((t) => t.deletedAt === null),
    dayTemplates: validatedAll.dayTemplates.filter((t) => t.deletedAt === null),
    dailyLogs: validatedAll.dailyLogs.filter((l) => l.deletedAt === null),
    timeBlocks: validatedAll.timeBlocks.filter((b) => b.deletedAt === null),
  };

  const totalRawCount =
    validatedAll.projects.length +
    validatedAll.tasks.length +
    validatedAll.dayTemplates.length +
    validatedAll.dailyLogs.length +
    validatedAll.timeBlocks.length;
  const totalActiveCount =
    activeData.projects.length +
    activeData.tasks.length +
    activeData.dayTemplates.length +
    activeData.dailyLogs.length +
    activeData.timeBlocks.length;
  const tombstonedCount = totalRawCount - totalActiveCount;

  assertUniqueDailyLogDates(activeData.dailyLogs);
  assertNonZeroDurations(activeData.dayTemplates, activeData.timeBlocks, activeData.dailyLogs);

  const cycle = detectCycle(activeData.tasks);
  if (cycle !== null) {
    throw new ValidationError(
      `Cyclic task prerequisite detected in data.tasks: ${cycle.join(' -> ')}`,
    );
  }

  const rawPrefs = getOwn(raw, 'preferences');
  let preferences: BackupPreferences | undefined;
  if (rawPrefs !== undefined && rawPrefs !== null) {
    preferences = validateBackupPreferences(rawPrefs, 'preferences');
  }

  const backup: TrycycleBackupV1 = {
    format: BACKUP_FORMAT,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt,
    data: sortBackupData(activeData),
  };
  if (preferences !== undefined) {
    backup.preferences = preferences;
  }

  return {
    backup,
    summary: summarizeBackup(backup),
    warnings: collectReferentialWarnings(backup.data, tombstonedCount),
  };
}

/**
 * Parses a JSON string and validates it as a TrycycleBackupV1 payload.
 */
export function parseBackupJson(jsonText: string): ParsedBackupResult {
  if (typeof jsonText !== 'string' || jsonText.trim().length === 0) {
    throw new ValidationError('Backup file is empty');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Syntax error';
    throw new ValidationError(`Backup file is not valid JSON: ${detail}`);
  }

  return validateBackupPayload(parsed);
}
