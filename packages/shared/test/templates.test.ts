import { describe, expect, it } from 'vitest';
import {
  type DailyLog,
  type DayTemplate,
  type TemplateSlot,
  createStarterTemplates,
  createStatLevels,
  createStatVector,
  getWeekdayForIsoDate,
  reconcileWeekdayAssignments,
  resolveTemplateForDate,
  stampTemplateToBlocks,
  validateTemplateSlots,
} from '../src/index';

const NOW = '2026-12-06T09:00:00.000Z';

function makeSlot(overrides: Partial<TemplateSlot> & { id: string }): TemplateSlot {
  return {
    label: overrides.id,
    role: 'routine',
    strictness: 'fixed',
    startMinute: 540,
    endMinute: 600,
    taskId: null,
    projectId: null,
    statProfile: createStatVector({ physical: -1 }),
    ...overrides,
  };
}

function makeTemplate(overrides: Partial<DayTemplate> & { id: string }): DayTemplate {
  return {
    name: overrides.id,
    weekdays: [],
    slots: [],
    updatedAt: '2026-12-01T00:00:00.000Z',
    deletedAt: null,
    ...overrides,
  };
}

function makeDailyLog(overrides: Partial<DailyLog> & { id: string; date: string }): DailyLog {
  return {
    templateId: null,
    isTemplateOverride: false,
    morningStats: createStatLevels(100),
    morningCheckedIn: false,
    eveningReconciled: false,
    endingStats: null,
    morningPlanSnapshot: null,
    updatedAt: NOW,
    deletedAt: null,
    ...overrides,
  };
}

describe('templates/resolve', () => {
  describe('getWeekdayForIsoDate', () => {
    it('returns UTC weekday 0..6 for valid YYYY-MM-DD dates', () => {
      expect(getWeekdayForIsoDate('2026-12-06')).toBe(0); // Sunday
      expect(getWeekdayForIsoDate('2026-12-07')).toBe(1); // Monday
      expect(getWeekdayForIsoDate('2026-12-12')).toBe(6); // Saturday
      expect(getWeekdayForIsoDate('2024-02-29')).toBe(4); // Leap year Thursday
    });

    it('rejects malformed strings and invalid calendar dates', () => {
      expect(() => getWeekdayForIsoDate('')).toThrow();
      expect(() => getWeekdayForIsoDate('2026/12/06')).toThrow();
      expect(() => getWeekdayForIsoDate('2026-2-6')).toThrow();
      expect(() => getWeekdayForIsoDate('2026-02-30')).toThrow();
      expect(() => getWeekdayForIsoDate('2026-02-29')).toThrow();
      expect(() => getWeekdayForIsoDate('2026-04-31')).toThrow();
      expect(() => getWeekdayForIsoDate('2026-13-01')).toThrow();
    });
  });

  describe('validateTemplateSlots', () => {
    it('accepts valid non-overlapping slots and adjacent touching boundaries', () => {
      const slots: TemplateSlot[] = [
        makeSlot({ id: 'sleep', startMinute: 1380, endMinute: 420 }), // 23:00 -> 07:00
        makeSlot({ id: 'morning', startMinute: 420, endMinute: 540 }), // 07:00 -> 09:00 (touches sleep end)
        makeSlot({ id: 'work', startMinute: 540, endMinute: 1020 }), // 09:00 -> 17:00 (touches morning end)
        makeSlot({ id: 'wind-down', startMinute: 1320, endMinute: 1380 }), // 22:00 -> 23:00 (touches sleep start)
      ];

      expect(validateTemplateSlots(slots)).toEqual([]);
    });

    it('catches overnight 23:00->07:00 collisions with early-morning 06:30->08:00 and late-evening 22:00->23:30', () => {
      const overnight = makeSlot({ id: 'sleep', startMinute: 1380, endMinute: 420 });
      const earlyMorning = makeSlot({ id: 'early', startMinute: 390, endMinute: 480 });
      const lateEvening = makeSlot({ id: 'late', startMinute: 1320, endMinute: 1410 });

      const issues = validateTemplateSlots([overnight, earlyMorning, lateEvening]);
      expect(issues).toHaveLength(2);
      expect(issues.every((i) => i.code === 'overlap')).toBe(true);
      expect(issues.map((i) => i.slotIds)).toEqual([
        ['sleep', 'early'],
        ['sleep', 'late'],
      ]);
    });

    it('catches multiple overnight slots colliding with each other at most once per pair', () => {
      const a = makeSlot({ id: 'a', startMinute: 1320, endMinute: 120 }); // 22:00 -> 02:00
      const b = makeSlot({ id: 'b', startMinute: 1380, endMinute: 240 }); // 23:00 -> 04:00 (overlaps both evening & morning segments)
      const c = makeSlot({ id: 'c', startMinute: 60, endMinute: 300 }); // 01:00 -> 05:00 (overlaps morning segments of both)

      const issues = validateTemplateSlots([a, b, c]);
      expect(issues).toHaveLength(3);
      expect(issues.map((i) => i.slotIds)).toEqual([
        ['a', 'b'],
        ['a', 'c'],
        ['b', 'c'],
      ]);
    });

    it('emits zero-duration and invalid-range issues and excludes those slots from overlap checks', () => {
      const slots: TemplateSlot[] = [
        makeSlot({ id: 'zero', startMinute: 540, endMinute: 540 }),
        makeSlot({ id: 'neg-start', startMinute: -1, endMinute: 600 }),
        makeSlot({ id: 'high-start', startMinute: 1440, endMinute: 600 }),
        makeSlot({ id: 'high-end', startMinute: 500, endMinute: 1441 }),
        makeSlot({ id: 'float', startMinute: 500.5, endMinute: 600 }),
        makeSlot({ id: 'valid', startMinute: 500, endMinute: 600 }),
      ];

      const issues = validateTemplateSlots(slots);
      expect(issues.map((i) => ({ code: i.code, slotIds: i.slotIds }))).toEqual([
        { code: 'zero-duration', slotIds: ['zero'] },
        { code: 'invalid-range', slotIds: ['neg-start'] },
        { code: 'invalid-range', slotIds: ['high-start'] },
        { code: 'invalid-range', slotIds: ['high-end'] },
        { code: 'invalid-range', slotIds: ['float'] },
      ]);
    });
  });

  describe('reconcileWeekdayAssignments', () => {
    it('normalizes weekdays, displaces conflicts, and preserves original references for unchanged templates', () => {
      const workday = makeTemplate({ id: 'work', weekdays: [1, 2, 3, 4, 5] });
      const weekend = makeTemplate({ id: 'weekend', weekdays: [0, 6] });
      const deleted = makeTemplate({ id: 'deleted', weekdays: [1, 5], deletedAt: NOW });
      const dayOff = makeTemplate({ id: 'day-off', weekdays: [] });

      const input = [workday, weekend, deleted, dayOff];
      const result = reconcileWeekdayAssignments(input, 'day-off', [5, 1, 5], NOW);

      // Does not mutate input templates
      expect(workday.weekdays).toEqual([1, 2, 3, 4, 5]);
      expect(dayOff.weekdays).toEqual([]);

      // Target gets deduplicated sorted weekdays + updatedAt
      expect(result[3]).toEqual({
        ...dayOff,
        weekdays: [1, 5],
        updatedAt: NOW,
      });

      // Conflicting template loses displaced weekdays + gets updatedAt
      expect(result[0]).toEqual({
        ...workday,
        weekdays: [2, 3, 4],
        updatedAt: NOW,
      });

      // Unrelated and soft-deleted templates keep exact original object references
      expect(result[1]).toBe(weekend);
      expect(result[2]).toBe(deleted);
    });

    it('rejects invalid weekday numbers', () => {
      const templates = [makeTemplate({ id: 't1', weekdays: [1] })];
      expect(() => reconcileWeekdayAssignments(templates, 't1', [-1], NOW)).toThrow();
      expect(() => reconcileWeekdayAssignments(templates, 't1', [7], NOW)).toThrow();
      expect(() => reconcileWeekdayAssignments(templates, 't1', [1.5], NOW)).toThrow();
    });
  });

  describe('resolveTemplateForDate', () => {
    const workday = makeTemplate({ id: 'work', weekdays: [1, 2, 3, 4, 5] });
    const weekend = makeTemplate({ id: 'weekend', weekdays: [0, 6] });
    const dayOff = makeTemplate({ id: 'day-off', weekdays: [] });
    const deletedOverride = makeTemplate({ id: 'del', weekdays: [1], deletedAt: NOW });
    const templates = [deletedOverride, workday, weekend, dayOff];

    it('prioritizes an active per-date override over weekday defaults', () => {
      // 2026-12-07 is Monday (weekday 1 -> normally workday)
      const log = makeDailyLog({
        id: 'daily-2026-12-07',
        date: '2026-12-07',
        templateId: 'day-off',
        isTemplateOverride: true,
      });

      expect(resolveTemplateForDate(templates, log, '2026-12-07')).toEqual({
        template: dayOff,
        source: 'override',
        weekday: 1,
      });
    });

    it('preserves source="override" with template=null when override templateId is null or deleted', () => {
      const nullLog = makeDailyLog({
        id: 'daily-2026-12-07',
        date: '2026-12-07',
        templateId: null,
        isTemplateOverride: true,
      });
      expect(resolveTemplateForDate(templates, nullLog, '2026-12-07')).toEqual({
        template: null,
        source: 'override',
        weekday: 1,
      });

      const deletedTargetLog = makeDailyLog({
        id: 'daily-2026-12-07',
        date: '2026-12-07',
        templateId: 'del',
        isTemplateOverride: true,
      });
      expect(resolveTemplateForDate(templates, deletedTargetLog, '2026-12-07')).toEqual({
        template: null,
        source: 'override',
        weekday: 1,
      });
    });

    it('falls back to weekday default when no active override exists, or none if unassigned', () => {
      const nonOverrideLog = makeDailyLog({
        id: 'daily-2026-12-07',
        date: '2026-12-07',
        templateId: 'day-off',
        isTemplateOverride: false,
      });
      expect(resolveTemplateForDate(templates, nonOverrideLog, '2026-12-07')).toEqual({
        template: workday,
        source: 'weekday-default',
        weekday: 1,
      });

      // 2026-12-06 is Sunday (weekday 0 -> weekend)
      expect(resolveTemplateForDate(templates, null, '2026-12-06')).toEqual({
        template: weekend,
        source: 'weekday-default',
        weekday: 0,
      });

      // Only Day Off (no weekdays) -> none
      expect(resolveTemplateForDate([dayOff], null, '2026-12-07')).toEqual({
        template: null,
        source: 'none',
        weekday: 1,
      });
    });
  });

  describe('stampTemplateToBlocks', () => {
    it('stamps template slots 1-to-1 into planned TimeBlocks with cloned statProfiles', () => {
      const sourceProfile = createStatVector({ analytical: -2, executive: -1 });
      const template = makeTemplate({
        id: 't1',
        slots: [
          makeSlot({
            id: 's1',
            label: 'Morning Focus',
            role: 'project',
            strictness: 'flexible',
            startMinute: 540,
            endMinute: 660,
            taskId: 'task-1',
            projectId: 'proj-1',
            statProfile: sourceProfile,
          }),
          makeSlot({
            id: 's2',
            label: 'Sleep',
            role: 'rest',
            strictness: 'fixed',
            startMinute: 1380,
            endMinute: 420,
            taskId: null,
            projectId: null,
          }),
        ],
      });

      let seq = 0;
      const blocks = stampTemplateToBlocks(template, '2026-12-07', NOW, () => `blk-${++seq}`);

      expect(blocks).toHaveLength(2);
      expect(blocks[0]).toEqual({
        id: 'blk-1',
        date: '2026-12-07',
        label: 'Morning Focus',
        role: 'project',
        strictness: 'flexible',
        startMinute: 540,
        endMinute: 660,
        status: 'planned',
        taskId: 'task-1',
        projectId: 'proj-1',
        statProfile: { analytical: -2, creative: 0, executive: -1, physical: 0, social: 0 },
        updatedAt: NOW,
        deletedAt: null,
      });
      expect(blocks[0]?.statProfile).not.toBe(sourceProfile);
      expect(blocks[1]?.id).toBe('blk-2');
      expect(blocks[1]?.status).toBe('planned');
    });

    it('rejects invalid calendar dates', () => {
      const template = makeTemplate({ id: 't1' });
      expect(() => stampTemplateToBlocks(template, '2026-02-30', NOW, () => 'id')).toThrow();
    });
  });

  describe('createStarterTemplates', () => {
    it('creates 3 valid starter templates with non-overlapping slots and expected weekdays', () => {
      let seq = 0;
      const templates = createStarterTemplates(NOW, () => `id-${++seq}`);

      expect(templates.map((t) => t.name)).toEqual(['Standard Workday', 'Weekend', 'Day Off']);
      expect(templates.map((t) => t.weekdays)).toEqual([[1, 2, 3, 4, 5], [0, 6], []]);

      for (const template of templates) {
        expect(template.updatedAt).toBe(NOW);
        expect(template.deletedAt).toBeNull();
        expect(validateTemplateSlots(template.slots)).toEqual([]);
        for (const slot of template.slots) {
          expect(slot.taskId).toBeNull();
          expect(slot.projectId).toBeNull();
        }
      }

      // Standard Workday has 4 slots, Weekend has 3, Day Off has 2 -> 3 + 9 = 12 unique IDs
      const allIds = new Set(templates.flatMap((t) => [t.id, ...t.slots.map((s) => s.id)]));
      expect(allIds.size).toBe(12);
    });
  });
});
