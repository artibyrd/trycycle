import {
  MUSCLE_GROUPS,
  type BlockRole,
  type BlockStatus,
  type DailyLog,
  type DayTemplate,
  type Project,
  type ProjectKind,
  type ProjectStatus,
  type RecurrenceCadence,
  type StatLevels,
  type StatVector,
  type Strictness,
  type Task,
  type TaskSize,
  type TemplateSlot,
  type TimeBlock,
} from '@trycycle/shared';

export interface SyncDeltaPayload {
  projects: Project[];
  tasks: Task[];
  dayTemplates: DayTemplate[];
  dailyLogs: DailyLog[];
  timeBlocks: TimeBlock[];
}

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

const PROJECT_KINDS = new Set<ProjectKind>(['project', 'recurring']);
const PROJECT_STATUSES = new Set<ProjectStatus>(['active', 'paused', 'backlog', 'done']);
const TASK_SIZES = new Set<TaskSize>(['S', 'M', 'L']);
const RECURRENCE_CADENCES = new Set<RecurrenceCadence>(['daily', 'weekly', 'custom']);
const BLOCK_ROLES = new Set<BlockRole>(['blocked', 'routine', 'project', 'rest']);
const STRICTNESS_VALUES = new Set<Strictness>(['fixed', 'flexible']);
const BLOCK_STATUSES = new Set<BlockStatus>(['planned', 'done', 'skipped']);
const DATE_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const STRICT_ISO_TIMESTAMP_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

function assertNonEmptyString(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new ValidationError(`${field} must be a non-empty string`);
  }
  return value;
}

function assertString(value: unknown, field: string): string {
  if (typeof value !== 'string') {
    throw new ValidationError(`${field} must be a string`);
  }
  return value;
}

function assertNullableId(value: unknown, field: string): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new ValidationError(`${field} must be a non-empty string or null`);
  }
  return value;
}

function assertBoolean(value: unknown, field: string): boolean {
  if (typeof value !== 'boolean') {
    throw new ValidationError(`${field} must be a boolean`);
  }
  return value;
}

export function normalizeIsoTimestamp(value: unknown, field: string): string {
  const str = assertNonEmptyString(value, field);
  const match = STRICT_ISO_TIMESTAMP_PATTERN.exec(str);
  if (!match) {
    throw new ValidationError(`${field} must be a valid ISO-8601 timestamp`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);

  if (!isValidCalendarDate(year, month, day) || hour > 23 || minute > 59 || second > 59) {
    throw new ValidationError(`${field} must be a valid ISO-8601 timestamp`);
  }

  const parsed = Date.parse(str);
  if (Number.isNaN(parsed)) {
    throw new ValidationError(`${field} must be a valid ISO-8601 timestamp`);
  }
  const normalized = new Date(parsed).toISOString();
  if (!/^\d{4}-/.test(normalized)) {
    throw new ValidationError(`${field} must have a 4-digit UTC year`);
  }
  return normalized;
}

function normalizeNullableIsoTimestamp(value: unknown, field: string): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  return normalizeIsoTimestamp(value, field);
}

function assertDateKey(value: unknown, field: string): string {
  const str = assertNonEmptyString(value, field);
  const match = DATE_KEY_PATTERN.exec(str);
  if (!match) {
    throw new ValidationError(`${field} must match YYYY-MM-DD`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!isValidCalendarDate(year, month, day)) {
    throw new ValidationError(`${field} must be a valid calendar date`);
  }
  return str;
}

function assertEnum<T extends string>(value: unknown, allowed: Set<T>, field: string): T {
  if (typeof value !== 'string' || !allowed.has(value as T)) {
    throw new ValidationError(`${field} must be one of: ${Array.from(allowed).join(', ')}`);
  }
  return value as T;
}

function assertBoundedStatRecord(
  value: unknown,
  field: string,
  min: number,
  max: number,
): Record<string, number> {
  if (!isPlainObject(value)) {
    throw new ValidationError(`${field} must be an object`);
  }
  const result: Record<string, number> = {};
  for (const muscle of MUSCLE_GROUPS) {
    const stat = value[muscle];
    if (typeof stat !== 'number' || !Number.isFinite(stat) || stat < min || stat > max) {
      throw new ValidationError(
        `${field}.${muscle} must be a finite number between ${min} and ${max}`,
      );
    }
    result[muscle] = stat;
  }
  return result;
}

function assertStatVector(value: unknown, field: string): StatVector {
  return assertBoundedStatRecord(value, field, -3, 3) as StatVector;
}

function assertStatLevels(value: unknown, field: string): StatLevels {
  return assertBoundedStatRecord(value, field, 0, 100) as StatLevels;
}

function assertStringArray(value: unknown, field: string): string[] {
  if (!Array.isArray(value)) {
    throw new ValidationError(`${field} must be an array`);
  }
  return value.map((item, idx) => assertNonEmptyString(item, `${field}[${idx}]`));
}

function assertWeekdays(value: unknown, field: string): number[] {
  if (!Array.isArray(value)) {
    throw new ValidationError(`${field} must be an array`);
  }
  return value.map((item, idx) => {
    if (typeof item !== 'number' || !Number.isInteger(item) || item < 0 || item > 6) {
      throw new ValidationError(`${field}[${idx}] must be an integer between 0 and 6`);
    }
    return item;
  });
}

function assertMinute(value: unknown, max: number, field: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > max) {
    throw new ValidationError(`${field} must be an integer between 0 and ${max}`);
  }
  return value;
}

function validateTemplateSlot(raw: unknown, field: string): TemplateSlot {
  if (!isPlainObject(raw)) {
    throw new ValidationError(`${field} must be an object`);
  }
  return {
    id: assertNonEmptyString(raw.id, `${field}.id`),
    label: assertString(raw.label, `${field}.label`),
    role: assertEnum(raw.role, BLOCK_ROLES, `${field}.role`),
    strictness: assertEnum(raw.strictness, STRICTNESS_VALUES, `${field}.strictness`),
    startMinute: assertMinute(raw.startMinute, 1439, `${field}.startMinute`),
    endMinute: assertMinute(raw.endMinute, 1440, `${field}.endMinute`),
    taskId: assertNullableId(raw.taskId, `${field}.taskId`),
    projectId: assertNullableId(raw.projectId, `${field}.projectId`),
    statProfile: assertStatVector(raw.statProfile, `${field}.statProfile`),
  };
}

function validateProject(raw: unknown, index: number): Project {
  const field = `projects[${index}]`;
  if (!isPlainObject(raw)) {
    throw new ValidationError(`${field} must be an object`);
  }
  return {
    id: assertNonEmptyString(raw.id, `${field}.id`),
    kind: assertEnum(raw.kind, PROJECT_KINDS, `${field}.kind`),
    status: assertEnum(raw.status, PROJECT_STATUSES, `${field}.status`),
    title: assertString(raw.title, `${field}.title`),
    description: assertString(raw.description, `${field}.description`),
    createdAt: normalizeIsoTimestamp(raw.createdAt, `${field}.createdAt`),
    updatedAt: normalizeIsoTimestamp(raw.updatedAt, `${field}.updatedAt`),
    deletedAt: normalizeNullableIsoTimestamp(raw.deletedAt, `${field}.deletedAt`),
  };
}

function validateTask(raw: unknown, index: number): Task {
  const field = `tasks[${index}]`;
  if (!isPlainObject(raw)) {
    throw new ValidationError(`${field} must be an object`);
  }
  const recurrenceCadence =
    raw.recurrenceCadence === null || raw.recurrenceCadence === undefined
      ? null
      : assertEnum(raw.recurrenceCadence, RECURRENCE_CADENCES, `${field}.recurrenceCadence`);

  let customCadenceDays: number | null = null;
  if (raw.customCadenceDays !== null && raw.customCadenceDays !== undefined) {
    if (
      typeof raw.customCadenceDays !== 'number' ||
      !Number.isInteger(raw.customCadenceDays) ||
      raw.customCadenceDays < 1
    ) {
      throw new ValidationError(`${field}.customCadenceDays must be a positive integer or null`);
    }
    customCadenceDays = raw.customCadenceDays;
  }

  return {
    id: assertNonEmptyString(raw.id, `${field}.id`),
    projectId: assertNonEmptyString(raw.projectId, `${field}.projectId`),
    title: assertString(raw.title, `${field}.title`),
    notes: assertString(raw.notes, `${field}.notes`),
    leftOffNote: assertString(raw.leftOffNote, `${field}.leftOffNote`),
    size: assertEnum(raw.size, TASK_SIZES, `${field}.size`),
    statProfile: assertStatVector(raw.statProfile, `${field}.statProfile`),
    prerequisites: assertStringArray(raw.prerequisites, `${field}.prerequisites`),
    done: assertBoolean(raw.done, `${field}.done`),
    recurrenceCadence,
    customCadenceDays,
    createdAt: normalizeIsoTimestamp(raw.createdAt, `${field}.createdAt`),
    updatedAt: normalizeIsoTimestamp(raw.updatedAt, `${field}.updatedAt`),
    deletedAt: normalizeNullableIsoTimestamp(raw.deletedAt, `${field}.deletedAt`),
  };
}

function validateDayTemplate(raw: unknown, index: number): DayTemplate {
  const field = `dayTemplates[${index}]`;
  if (!isPlainObject(raw)) {
    throw new ValidationError(`${field} must be an object`);
  }
  if (!Array.isArray(raw.slots)) {
    throw new ValidationError(`${field}.slots must be an array`);
  }
  return {
    id: assertNonEmptyString(raw.id, `${field}.id`),
    name: assertString(raw.name, `${field}.name`),
    weekdays: assertWeekdays(raw.weekdays, `${field}.weekdays`),
    slots: raw.slots.map((slot, slotIdx) =>
      validateTemplateSlot(slot, `${field}.slots[${slotIdx}]`),
    ),
    updatedAt: normalizeIsoTimestamp(raw.updatedAt, `${field}.updatedAt`),
    deletedAt: normalizeNullableIsoTimestamp(raw.deletedAt, `${field}.deletedAt`),
  };
}

function validateTimeBlock(raw: unknown, field: string): TimeBlock {
  if (!isPlainObject(raw)) {
    throw new ValidationError(`${field} must be an object`);
  }
  return {
    id: assertNonEmptyString(raw.id, `${field}.id`),
    date: assertDateKey(raw.date, `${field}.date`),
    label: assertString(raw.label, `${field}.label`),
    role: assertEnum(raw.role, BLOCK_ROLES, `${field}.role`),
    strictness: assertEnum(raw.strictness, STRICTNESS_VALUES, `${field}.strictness`),
    startMinute: assertMinute(raw.startMinute, 1439, `${field}.startMinute`),
    endMinute: assertMinute(raw.endMinute, 1440, `${field}.endMinute`),
    status: assertEnum(raw.status, BLOCK_STATUSES, `${field}.status`),
    taskId: assertNullableId(raw.taskId, `${field}.taskId`),
    projectId: assertNullableId(raw.projectId, `${field}.projectId`),
    statProfile: assertStatVector(raw.statProfile, `${field}.statProfile`),
    updatedAt: normalizeIsoTimestamp(raw.updatedAt, `${field}.updatedAt`),
    deletedAt: normalizeNullableIsoTimestamp(raw.deletedAt, `${field}.deletedAt`),
  };
}

function validateDailyLog(raw: unknown, index: number): DailyLog {
  const field = `dailyLogs[${index}]`;
  if (!isPlainObject(raw)) {
    throw new ValidationError(`${field} must be an object`);
  }

  let endingStats: StatLevels | null = null;
  if (raw.endingStats !== null && raw.endingStats !== undefined) {
    endingStats = assertStatLevels(raw.endingStats, `${field}.endingStats`);
  }

  let morningPlanSnapshot: TimeBlock[] | null = null;
  if (raw.morningPlanSnapshot !== null && raw.morningPlanSnapshot !== undefined) {
    if (!Array.isArray(raw.morningPlanSnapshot)) {
      throw new ValidationError(`${field}.morningPlanSnapshot must be an array or null`);
    }
    morningPlanSnapshot = raw.morningPlanSnapshot.map((block, blockIdx) =>
      validateTimeBlock(block, `${field}.morningPlanSnapshot[${blockIdx}]`),
    );
  }

  return {
    id: assertNonEmptyString(raw.id, `${field}.id`),
    date: assertDateKey(raw.date, `${field}.date`),
    templateId: assertNullableId(raw.templateId, `${field}.templateId`),
    isTemplateOverride: assertBoolean(raw.isTemplateOverride, `${field}.isTemplateOverride`),
    morningStats: assertStatLevels(raw.morningStats, `${field}.morningStats`),
    morningCheckedIn: assertBoolean(raw.morningCheckedIn, `${field}.morningCheckedIn`),
    eveningReconciled: assertBoolean(raw.eveningReconciled, `${field}.eveningReconciled`),
    endingStats,
    morningPlanSnapshot,
    updatedAt: normalizeIsoTimestamp(raw.updatedAt, `${field}.updatedAt`),
    deletedAt: normalizeNullableIsoTimestamp(raw.deletedAt, `${field}.deletedAt`),
  };
}

function validateOptionalArray<T>(
  raw: unknown,
  field: string,
  itemValidator: (item: unknown, index: number) => T,
): T[] {
  if (raw === undefined) {
    return [];
  }
  if (!Array.isArray(raw)) {
    throw new ValidationError(`${field} must be an array`);
  }
  return raw.map((item, idx) => itemValidator(item, idx));
}

export function validateSyncPayload(body: unknown): SyncDeltaPayload {
  if (!isPlainObject(body)) {
    throw new ValidationError('Request body must be a JSON object');
  }

  return {
    projects: validateOptionalArray(body.projects, 'projects', validateProject),
    tasks: validateOptionalArray(body.tasks, 'tasks', validateTask),
    dayTemplates: validateOptionalArray(body.dayTemplates, 'dayTemplates', validateDayTemplate),
    dailyLogs: validateOptionalArray(body.dailyLogs, 'dailyLogs', validateDailyLog),
    timeBlocks: validateOptionalArray(body.timeBlocks, 'timeBlocks', (item, idx) =>
      validateTimeBlock(item, `timeBlocks[${idx}]`),
    ),
  };
}
