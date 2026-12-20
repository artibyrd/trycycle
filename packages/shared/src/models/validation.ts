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
} from './types';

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

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value) as unknown;
  return proto === Object.prototype || proto === null;
}

function getOwn(obj: Record<string, unknown>, key: string): unknown {
  return Object.prototype.hasOwnProperty.call(obj, key) ? obj[key] : undefined;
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

export function assertNonEmptyString(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new ValidationError(`${field} must be a non-empty string`);
  }
  return value;
}

export function assertString(value: unknown, field: string): string {
  if (typeof value !== 'string') {
    throw new ValidationError(`${field} must be a string`);
  }
  return value;
}

export function assertNullableId(value: unknown, field: string): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new ValidationError(`${field} must be a non-empty string or null`);
  }
  return value;
}

export function assertBoolean(value: unknown, field: string): boolean {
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

export function normalizeNullableIsoTimestamp(value: unknown, field: string): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  return normalizeIsoTimestamp(value, field);
}

export function assertDateKey(value: unknown, field: string): string {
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

export function assertEnum<T extends string>(value: unknown, allowed: Set<T>, field: string): T {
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
    const stat = getOwn(value, muscle);
    if (typeof stat !== 'number' || !Number.isFinite(stat) || stat < min || stat > max) {
      throw new ValidationError(
        `${field}.${muscle} must be a finite number between ${min} and ${max}`,
      );
    }
    result[muscle] = stat === 0 ? 0 : stat;
  }
  return result;
}

export function assertStatVector(value: unknown, field: string): StatVector {
  return assertBoundedStatRecord(value, field, -3, 3) as StatVector;
}

export function assertStatLevels(value: unknown, field: string): StatLevels {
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

export function validateTemplateSlot(raw: unknown, field: string): TemplateSlot {
  if (!isPlainObject(raw)) {
    throw new ValidationError(`${field} must be an object`);
  }
  return {
    id: assertNonEmptyString(getOwn(raw, 'id'), `${field}.id`),
    label: assertString(getOwn(raw, 'label'), `${field}.label`),
    role: assertEnum(getOwn(raw, 'role'), BLOCK_ROLES, `${field}.role`),
    strictness: assertEnum(getOwn(raw, 'strictness'), STRICTNESS_VALUES, `${field}.strictness`),
    startMinute: assertMinute(getOwn(raw, 'startMinute'), 1439, `${field}.startMinute`),
    endMinute: assertMinute(getOwn(raw, 'endMinute'), 1440, `${field}.endMinute`),
    taskId: assertNullableId(getOwn(raw, 'taskId'), `${field}.taskId`),
    projectId: assertNullableId(getOwn(raw, 'projectId'), `${field}.projectId`),
    statProfile: assertStatVector(getOwn(raw, 'statProfile'), `${field}.statProfile`),
  };
}

export function validateProject(raw: unknown, field: string): Project {
  if (!isPlainObject(raw)) {
    throw new ValidationError(`${field} must be an object`);
  }
  return {
    id: assertNonEmptyString(getOwn(raw, 'id'), `${field}.id`),
    kind: assertEnum(getOwn(raw, 'kind'), PROJECT_KINDS, `${field}.kind`),
    status: assertEnum(getOwn(raw, 'status'), PROJECT_STATUSES, `${field}.status`),
    title: assertString(getOwn(raw, 'title'), `${field}.title`),
    description: assertString(getOwn(raw, 'description'), `${field}.description`),
    createdAt: normalizeIsoTimestamp(getOwn(raw, 'createdAt'), `${field}.createdAt`),
    updatedAt: normalizeIsoTimestamp(getOwn(raw, 'updatedAt'), `${field}.updatedAt`),
    deletedAt: normalizeNullableIsoTimestamp(getOwn(raw, 'deletedAt'), `${field}.deletedAt`),
  };
}

export function validateTask(raw: unknown, field: string): Task {
  if (!isPlainObject(raw)) {
    throw new ValidationError(`${field} must be an object`);
  }
  const rawCadence = getOwn(raw, 'recurrenceCadence');
  const recurrenceCadence =
    rawCadence === null || rawCadence === undefined
      ? null
      : assertEnum(rawCadence, RECURRENCE_CADENCES, `${field}.recurrenceCadence`);

  const rawCustomDays = getOwn(raw, 'customCadenceDays');
  let customCadenceDays: number | null = null;
  if (rawCustomDays !== null && rawCustomDays !== undefined) {
    if (
      typeof rawCustomDays !== 'number' ||
      !Number.isInteger(rawCustomDays) ||
      rawCustomDays < 1
    ) {
      throw new ValidationError(`${field}.customCadenceDays must be a positive integer or null`);
    }
    customCadenceDays = rawCustomDays;
  }

  return {
    id: assertNonEmptyString(getOwn(raw, 'id'), `${field}.id`),
    projectId: assertNonEmptyString(getOwn(raw, 'projectId'), `${field}.projectId`),
    title: assertString(getOwn(raw, 'title'), `${field}.title`),
    notes: assertString(getOwn(raw, 'notes'), `${field}.notes`),
    leftOffNote: assertString(getOwn(raw, 'leftOffNote'), `${field}.leftOffNote`),
    size: assertEnum(getOwn(raw, 'size'), TASK_SIZES, `${field}.size`),
    statProfile: assertStatVector(getOwn(raw, 'statProfile'), `${field}.statProfile`),
    prerequisites: assertStringArray(getOwn(raw, 'prerequisites'), `${field}.prerequisites`),
    done: assertBoolean(getOwn(raw, 'done'), `${field}.done`),
    recurrenceCadence,
    customCadenceDays,
    createdAt: normalizeIsoTimestamp(getOwn(raw, 'createdAt'), `${field}.createdAt`),
    updatedAt: normalizeIsoTimestamp(getOwn(raw, 'updatedAt'), `${field}.updatedAt`),
    deletedAt: normalizeNullableIsoTimestamp(getOwn(raw, 'deletedAt'), `${field}.deletedAt`),
  };
}

export function validateDayTemplate(raw: unknown, field: string): DayTemplate {
  if (!isPlainObject(raw)) {
    throw new ValidationError(`${field} must be an object`);
  }
  const rawSlots = getOwn(raw, 'slots');
  if (!Array.isArray(rawSlots)) {
    throw new ValidationError(`${field}.slots must be an array`);
  }
  return {
    id: assertNonEmptyString(getOwn(raw, 'id'), `${field}.id`),
    name: assertString(getOwn(raw, 'name'), `${field}.name`),
    weekdays: assertWeekdays(getOwn(raw, 'weekdays'), `${field}.weekdays`),
    slots: rawSlots.map((slot, slotIdx) =>
      validateTemplateSlot(slot, `${field}.slots[${slotIdx}]`),
    ),
    updatedAt: normalizeIsoTimestamp(getOwn(raw, 'updatedAt'), `${field}.updatedAt`),
    deletedAt: normalizeNullableIsoTimestamp(getOwn(raw, 'deletedAt'), `${field}.deletedAt`),
  };
}

export function validateTimeBlock(raw: unknown, field: string): TimeBlock {
  if (!isPlainObject(raw)) {
    throw new ValidationError(`${field} must be an object`);
  }
  return {
    id: assertNonEmptyString(getOwn(raw, 'id'), `${field}.id`),
    date: assertDateKey(getOwn(raw, 'date'), `${field}.date`),
    label: assertString(getOwn(raw, 'label'), `${field}.label`),
    role: assertEnum(getOwn(raw, 'role'), BLOCK_ROLES, `${field}.role`),
    strictness: assertEnum(getOwn(raw, 'strictness'), STRICTNESS_VALUES, `${field}.strictness`),
    startMinute: assertMinute(getOwn(raw, 'startMinute'), 1439, `${field}.startMinute`),
    endMinute: assertMinute(getOwn(raw, 'endMinute'), 1440, `${field}.endMinute`),
    status: assertEnum(getOwn(raw, 'status'), BLOCK_STATUSES, `${field}.status`),
    taskId: assertNullableId(getOwn(raw, 'taskId'), `${field}.taskId`),
    projectId: assertNullableId(getOwn(raw, 'projectId'), `${field}.projectId`),
    statProfile: assertStatVector(getOwn(raw, 'statProfile'), `${field}.statProfile`),
    updatedAt: normalizeIsoTimestamp(getOwn(raw, 'updatedAt'), `${field}.updatedAt`),
    deletedAt: normalizeNullableIsoTimestamp(getOwn(raw, 'deletedAt'), `${field}.deletedAt`),
  };
}

export function validateDailyLog(raw: unknown, field: string): DailyLog {
  if (!isPlainObject(raw)) {
    throw new ValidationError(`${field} must be an object`);
  }

  let endingStats: StatLevels | null = null;
  const rawEndingStats = getOwn(raw, 'endingStats');
  if (rawEndingStats !== null && rawEndingStats !== undefined) {
    endingStats = assertStatLevels(rawEndingStats, `${field}.endingStats`);
  }

  let morningPlanSnapshot: TimeBlock[] | null = null;
  const rawSnapshot = getOwn(raw, 'morningPlanSnapshot');
  if (rawSnapshot !== null && rawSnapshot !== undefined) {
    if (!Array.isArray(rawSnapshot)) {
      throw new ValidationError(`${field}.morningPlanSnapshot must be an array or null`);
    }
    morningPlanSnapshot = rawSnapshot.map((block, blockIdx) =>
      validateTimeBlock(block, `${field}.morningPlanSnapshot[${blockIdx}]`),
    );
  }

  return {
    id: assertNonEmptyString(getOwn(raw, 'id'), `${field}.id`),
    date: assertDateKey(getOwn(raw, 'date'), `${field}.date`),
    templateId: assertNullableId(getOwn(raw, 'templateId'), `${field}.templateId`),
    isTemplateOverride: assertBoolean(
      getOwn(raw, 'isTemplateOverride'),
      `${field}.isTemplateOverride`,
    ),
    morningStats: assertStatLevels(getOwn(raw, 'morningStats'), `${field}.morningStats`),
    morningCheckedIn: assertBoolean(getOwn(raw, 'morningCheckedIn'), `${field}.morningCheckedIn`),
    eveningReconciled: assertBoolean(
      getOwn(raw, 'eveningReconciled'),
      `${field}.eveningReconciled`,
    ),
    endingStats,
    morningPlanSnapshot,
    updatedAt: normalizeIsoTimestamp(getOwn(raw, 'updatedAt'), `${field}.updatedAt`),
    deletedAt: normalizeNullableIsoTimestamp(getOwn(raw, 'deletedAt'), `${field}.deletedAt`),
  };
}

function validateOptionalArray<T>(
  raw: unknown,
  field: string,
  itemValidator: (item: unknown, itemField: string) => T,
): T[] {
  if (raw === undefined) {
    return [];
  }
  if (!Array.isArray(raw)) {
    throw new ValidationError(`${field} must be an array`);
  }
  return raw.map((item, idx) => itemValidator(item, `${field}[${idx}]`));
}

export function validateSyncPayload(body: unknown, fieldPrefix = ''): SyncDeltaPayload {
  if (!isPlainObject(body)) {
    throw new ValidationError(
      fieldPrefix
        ? `${fieldPrefix.replace(/\.$/, '')} must be a JSON object`
        : 'Request body must be a JSON object',
    );
  }

  return {
    projects: validateOptionalArray(
      getOwn(body, 'projects'),
      `${fieldPrefix}projects`,
      validateProject,
    ),
    tasks: validateOptionalArray(getOwn(body, 'tasks'), `${fieldPrefix}tasks`, validateTask),
    dayTemplates: validateOptionalArray(
      getOwn(body, 'dayTemplates'),
      `${fieldPrefix}dayTemplates`,
      validateDayTemplate,
    ),
    dailyLogs: validateOptionalArray(
      getOwn(body, 'dailyLogs'),
      `${fieldPrefix}dailyLogs`,
      validateDailyLog,
    ),
    timeBlocks: validateOptionalArray(
      getOwn(body, 'timeBlocks'),
      `${fieldPrefix}timeBlocks`,
      validateTimeBlock,
    ),
  };
}
