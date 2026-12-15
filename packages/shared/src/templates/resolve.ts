import { getPresetById } from '../models/presets';
import type { DailyLog, DayTemplate, TemplateSlot, TimeBlock } from '../models/types';
import { MINUTES_PER_DAY, splitOvernightSpan, type TimeInterval } from '../time/intervals';

export interface SlotValidationIssue {
  code: 'zero-duration' | 'overlap' | 'invalid-range';
  slotIds: readonly string[];
  message: string;
}

export interface ResolvedDayTemplate {
  template: DayTemplate | null;
  source: 'override' | 'weekday-default' | 'none';
  weekday: number; // 0=Sun..6=Sat
}

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

function normalizeOptionalId(id: string | null | undefined): string | null {
  if (typeof id !== 'string') {
    return null;
  }
  return id.trim().length > 0 ? id : null;
}

export function getWeekdayForIsoDate(dateStr: string): number {
  const match = ISO_DATE_PATTERN.exec(dateStr);
  if (!match) {
    throw new Error(`Invalid YYYY-MM-DD date string: ${dateStr}`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    throw new Error(`Invalid calendar date: ${dateStr}`);
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    throw new Error(`Invalid calendar date: ${dateStr}`);
  }
  return date.getUTCDay();
}

export function resolveTemplateForDate(
  templates: readonly DayTemplate[],
  dailyLog: DailyLog | null,
  dateStr: string,
): ResolvedDayTemplate {
  const weekday = getWeekdayForIsoDate(dateStr);
  const liveTemplates = templates.filter((t) => t.deletedAt === null);

  if (
    dailyLog !== null &&
    dailyLog.deletedAt === null &&
    dailyLog.date === dateStr &&
    dailyLog.isTemplateOverride
  ) {
    const found =
      dailyLog.templateId !== null
        ? (liveTemplates.find((t) => t.id === dailyLog.templateId) ?? null)
        : null;
    return {
      template: found,
      source: 'override',
      weekday,
    };
  }

  const weekdayDefault = liveTemplates.find((t) => t.weekdays.includes(weekday)) ?? null;
  if (weekdayDefault !== null) {
    return {
      template: weekdayDefault,
      source: 'weekday-default',
      weekday,
    };
  }

  return {
    template: null,
    source: 'none',
    weekday,
  };
}

export function reconcileWeekdayAssignments(
  templates: readonly DayTemplate[],
  targetTemplateId: string,
  newWeekdays: readonly number[],
  nowIso: string,
): DayTemplate[] {
  for (const weekday of newWeekdays) {
    if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) {
      throw new Error(`Invalid weekday: ${String(weekday)} (expected integer 0..6)`);
    }
  }

  const normalizedNewWeekdays = [...new Set(newWeekdays)].sort((a, b) => a - b);
  const displaced = new Set(normalizedNewWeekdays);

  return templates.map((template) => {
    if (template.deletedAt !== null) {
      return template;
    }

    if (template.id === targetTemplateId) {
      return {
        ...template,
        weekdays: normalizedNewWeekdays,
        updatedAt: nowIso,
      };
    }

    const remainingWeekdays = template.weekdays.filter((w) => !displaced.has(w));
    const changed =
      remainingWeekdays.length !== template.weekdays.length ||
      remainingWeekdays.some((w, idx) => w !== template.weekdays[idx]);

    if (!changed) {
      return template;
    }

    return {
      ...template,
      weekdays: remainingWeekdays,
      updatedAt: nowIso,
    };
  });
}

function segmentsOverlap(a: TimeInterval, b: TimeInterval): boolean {
  return a.startMinute < b.endMinute && b.startMinute < a.endMinute;
}

export function validateTemplateSlots(slots: readonly TemplateSlot[]): SlotValidationIssue[] {
  const issues: SlotValidationIssue[] = [];
  const validSlots: Array<{ slot: TemplateSlot; segments: TimeInterval[] }> = [];

  for (const slot of slots) {
    const startValid =
      Number.isInteger(slot.startMinute) &&
      slot.startMinute >= 0 &&
      slot.startMinute <= MINUTES_PER_DAY - 1;
    const endValid =
      Number.isInteger(slot.endMinute) && slot.endMinute >= 0 && slot.endMinute <= MINUTES_PER_DAY;

    if (!startValid || !endValid) {
      issues.push({
        code: 'invalid-range',
        slotIds: [slot.id],
        message: `Slot "${slot.label || slot.id}" has out-of-range minutes (${slot.startMinute}..${slot.endMinute}).`,
      });
      continue;
    }

    if (slot.startMinute === slot.endMinute) {
      issues.push({
        code: 'zero-duration',
        slotIds: [slot.id],
        message: `Slot "${slot.label || slot.id}" has zero duration.`,
      });
      continue;
    }

    validSlots.push({
      slot,
      segments: splitOvernightSpan(slot.startMinute, slot.endMinute),
    });
  }

  for (let i = 0; i < validSlots.length; i++) {
    const entryA = validSlots[i];
    if (!entryA) continue;
    for (let j = i + 1; j < validSlots.length; j++) {
      const entryB = validSlots[j];
      if (!entryB) continue;

      let overlaps = false;
      for (const segA of entryA.segments) {
        for (const segB of entryB.segments) {
          if (segmentsOverlap(segA, segB)) {
            overlaps = true;
            break;
          }
        }
        if (overlaps) break;
      }

      if (overlaps) {
        issues.push({
          code: 'overlap',
          slotIds: [entryA.slot.id, entryB.slot.id],
          message: `Slot "${entryA.slot.label || entryA.slot.id}" overlaps with "${entryB.slot.label || entryB.slot.id}".`,
        });
      }
    }
  }

  return issues;
}

export function stampTemplateToBlocks(
  template: DayTemplate,
  dateStr: string,
  nowIso: string,
  createId: () => string,
): TimeBlock[] {
  getWeekdayForIsoDate(dateStr);

  return template.slots.map((slot) => ({
    id: createId(),
    date: dateStr,
    label: slot.label,
    role: slot.role,
    strictness: slot.strictness,
    startMinute: slot.startMinute,
    endMinute: slot.endMinute,
    status: 'planned',
    taskId: normalizeOptionalId(slot.taskId),
    projectId: normalizeOptionalId(slot.projectId),
    statProfile: { ...slot.statProfile },
    updatedAt: nowIso,
    deletedAt: null,
  }));
}

export function createStarterTemplates(nowIso: string, createId: () => string): DayTemplate[] {
  const sleepPreset = getPresetById('sleep-rest');
  const dayJobPreset = getPresetById('day-job');
  const workoutPreset = getPresetById('workout');
  const choresPreset = getPresetById('house-chores');

  return [
    {
      id: createId(),
      name: 'Standard Workday',
      weekdays: [1, 2, 3, 4, 5],
      slots: [
        {
          id: createId(),
          label: 'Sleep',
          role: 'rest',
          strictness: 'fixed',
          startMinute: 1380,
          endMinute: 420,
          taskId: null,
          projectId: null,
          statProfile: { ...sleepPreset.statProfile },
        },
        {
          id: createId(),
          label: 'Day Job',
          role: 'blocked',
          strictness: 'fixed',
          startMinute: 540,
          endMinute: 1020,
          taskId: null,
          projectId: null,
          statProfile: { ...dayJobPreset.statProfile },
        },
        {
          id: createId(),
          label: 'Exercise',
          role: 'routine',
          strictness: 'fixed',
          startMinute: 1050,
          endMinute: 1110,
          taskId: null,
          projectId: null,
          statProfile: { ...workoutPreset.statProfile },
        },
        {
          id: createId(),
          label: 'House Chores',
          role: 'routine',
          strictness: 'flexible',
          startMinute: 1140,
          endMinute: 1170,
          taskId: null,
          projectId: null,
          statProfile: { ...choresPreset.statProfile },
        },
      ],
      updatedAt: nowIso,
      deletedAt: null,
    },
    {
      id: createId(),
      name: 'Weekend',
      weekdays: [0, 6],
      slots: [
        {
          id: createId(),
          label: 'Sleep',
          role: 'rest',
          strictness: 'fixed',
          startMinute: 1410,
          endMinute: 480,
          taskId: null,
          projectId: null,
          statProfile: { ...sleepPreset.statProfile },
        },
        {
          id: createId(),
          label: 'House Chores',
          role: 'routine',
          strictness: 'flexible',
          startMinute: 600,
          endMinute: 660,
          taskId: null,
          projectId: null,
          statProfile: { ...choresPreset.statProfile },
        },
        {
          id: createId(),
          label: 'Workout',
          role: 'routine',
          strictness: 'fixed',
          startMinute: 960,
          endMinute: 1020,
          taskId: null,
          projectId: null,
          statProfile: { ...workoutPreset.statProfile },
        },
      ],
      updatedAt: nowIso,
      deletedAt: null,
    },
    {
      id: createId(),
      name: 'Day Off',
      weekdays: [],
      slots: [
        {
          id: createId(),
          label: 'Sleep',
          role: 'rest',
          strictness: 'fixed',
          startMinute: 1380,
          endMinute: 450,
          taskId: null,
          projectId: null,
          statProfile: { ...sleepPreset.statProfile },
        },
        {
          id: createId(),
          label: 'Workout',
          role: 'routine',
          strictness: 'fixed',
          startMinute: 540,
          endMinute: 600,
          taskId: null,
          projectId: null,
          statProfile: { ...workoutPreset.statProfile },
        },
      ],
      updatedAt: nowIso,
      deletedAt: null,
    },
  ];
}
