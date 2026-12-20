import { describe, expect, it } from 'vitest';
import {
  createStatVector,
  type DailyLog,
  type DayTemplate,
  type Project,
  type ResolvedDayTemplate,
  type Task,
  type TimeBlock,
} from '@trycycle/shared';
import {
  computeBlockProgress,
  isMinuteInsideBlock,
  resolveTodayFocusCue,
} from '@/utils/todayFocus';

const NOW_ISO = '2026-06-11T12:00:00.000Z';

function makeBlock(overrides: Partial<TimeBlock> = {}): TimeBlock {
  return {
    id: overrides.id ?? 'b-1',
    date: overrides.date ?? '2026-06-11',
    label: overrides.label ?? 'Deep Work',
    role: overrides.role ?? 'project',
    strictness: overrides.strictness ?? 'flexible',
    startMinute: overrides.startMinute ?? 540,
    endMinute: overrides.endMinute ?? 660,
    status: overrides.status ?? 'planned',
    taskId: overrides.taskId ?? null,
    projectId: overrides.projectId ?? null,
    statProfile: overrides.statProfile ?? createStatVector({ analytical: -2 }),
    updatedAt: NOW_ISO,
    deletedAt: null,
  };
}

const sampleTemplate: DayTemplate = {
  id: 'tpl-workday',
  name: 'Standard Workday',
  weekdays: [1, 2, 3, 4, 5],
  slots: [],
  updatedAt: NOW_ISO,
  deletedAt: null,
};

const resolvedWorkday: ResolvedDayTemplate = {
  weekday: 4,
  source: 'weekday-default',
  template: sampleTemplate,
};

function makeDailyLog(overrides: Partial<DailyLog> = {}): DailyLog {
  return {
    id: '2026-06-11',
    date: '2026-06-11',
    templateId: 'tpl-workday',
    isTemplateOverride: false,
    morningStats: { analytical: 100, creative: 100, executive: 100, physical: 100, social: 100 },
    morningCheckedIn: false,
    eveningReconciled: false,
    endingStats: null,
    morningPlanSnapshot: null,
    updatedAt: NOW_ISO,
    deletedAt: null,
    ...overrides,
  };
}

describe('todayFocus deterministic resolver', () => {
  it('detects minutes inside normal and midnight-crossing blocks and computes progress accurately', () => {
    const sleep = makeBlock({
      id: 'sleep',
      label: 'Sleep',
      startMinute: 23 * 60,
      endMinute: 7 * 60,
    });
    expect(isMinuteInsideBlock(sleep, 23 * 60 + 30)).toBe(true);
    expect(isMinuteInsideBlock(sleep, 2 * 60)).toBe(true);
    expect(isMinuteInsideBlock(sleep, 7 * 60)).toBe(false);
    expect(isMinuteInsideBlock(sleep, 14 * 60)).toBe(false);

    const prog = computeBlockProgress(sleep, 3 * 60); // 4h into 8h sleep -> 50%
    expect(prog.elapsed).toBe(240);
    expect(prog.remaining).toBe(240);
    expect(prog.pct).toBe(50);
  });

  it('prompts Morning Check-In on an unchecked morning before noon', () => {
    const cue = resolveTodayFocusCue({
      selectedDate: '2026-06-11',
      todayDate: '2026-06-11',
      nowMinute: 8 * 60 + 15,
      use24HourClock: false,
      blocks: [],
      dailyLog: null,
      resolvedTemplate: resolvedWorkday,
      tasksById: new Map(),
      projectsById: new Map(),
    });

    expect(cue.kind).toBe('morning-checkin');
    expect(cue.primaryAction.id).toBe('morning-checkin');
    expect(cue.secondaryAction?.id).toBe('stamp-template');
  });

  it('shows active block with elapsed progress, project subtitle, and linked task leftOffNote', () => {
    const project: Project = {
      id: 'p-1',
      title: 'Trycycle v2',
      description: '',
      kind: 'project',
      status: 'active',
      createdAt: NOW_ISO,
      updatedAt: NOW_ISO,
      deletedAt: null,
    };
    const task: Task = {
      id: 't-1',
      projectId: 'p-1',
      title: 'Polish Sanctuary UX',
      size: 'M',
      statProfile: createStatVector({ creative: -2 }),
      prerequisites: [],
      done: false,
      recurrenceCadence: null,
      customCadenceDays: null,
      leftOffNote: 'Compare hover actions on mobile',
      notes: '',
      createdAt: NOW_ISO,
      updatedAt: NOW_ISO,
      deletedAt: null,
    };
    const active = makeBlock({
      id: 'b-active',
      label: 'Polish Sanctuary UX',
      startMinute: 18 * 60,
      endMinute: 20 * 60,
      taskId: task.id,
      projectId: project.id,
    });

    const cue = resolveTodayFocusCue({
      selectedDate: '2026-06-11',
      todayDate: '2026-06-11',
      nowMinute: 19 * 60,
      use24HourClock: false,
      blocks: [active],
      dailyLog: makeDailyLog({ morningCheckedIn: true }),
      resolvedTemplate: resolvedWorkday,
      tasksById: new Map([[task.id, task]]),
      projectsById: new Map([[project.id, project]]),
    });

    expect(cue.kind).toBe('active-block');
    expect(cue.title).toBe('Polish Sanctuary UX');
    expect(cue.progressPct).toBe(50);
    expect(cue.subtitle).toContain('Trycycle v2');
    expect(cue.subtitle).toContain('1h remaining');
    expect(cue.breadcrumbNote).toBe('Compare hover actions on mobile');
    expect(cue.primaryAction.id).toBe('toggle-block-done');
    expect(cue.secondaryAction?.id).toBe('replan');
  });

  it('surfaces open-gap fill prompt with top warm suggestion when now falls in an open window', () => {
    const morning = makeBlock({ id: 'b-m', startMinute: 9 * 60, endMinute: 12 * 60 });
    const evening = makeBlock({ id: 'b-e', startMinute: 18 * 60, endMinute: 19 * 60 });

    const cue = resolveTodayFocusCue({
      selectedDate: '2026-06-11',
      todayDate: '2026-06-11',
      nowMinute: 14 * 60,
      use24HourClock: false,
      blocks: [morning, evening],
      dailyLog: makeDailyLog({ morningCheckedIn: true }),
      resolvedTemplate: resolvedWorkday,
      tasksById: new Map(),
      projectsById: new Map(),
      topGapSuggestion: {
        taskTitle: 'Calibrate Synth VCO',
        projectTitle: 'Synth Build',
        bonusPoints: 14,
      },
    });

    expect(cue.kind).toBe('open-gap');
    expect(cue.activeGap).toEqual({ startMinute: 12 * 60, endMinute: 18 * 60 });
    expect(cue.subtitle).toContain('Calibrate Synth VCO');
    expect(cue.breadcrumbNote).toContain('+14');
    expect(cue.primaryAction.id).toBe('fill-gap');
  });

  it('prompts Evening Wrap-Up after 20:00 unless the user is mid-block in an active planned project', () => {
    const activeEveningWork = makeBlock({
      id: 'b-work',
      label: 'Evening Coding',
      role: 'project',
      startMinute: 19 * 60 + 30,
      endMinute: 21 * 60,
      status: 'planned',
    });

    // Mid-work at 20:15 -> stay focused on active block
    const midWorkCue = resolveTodayFocusCue({
      selectedDate: '2026-06-11',
      todayDate: '2026-06-11',
      nowMinute: 20 * 60 + 15,
      use24HourClock: true,
      blocks: [activeEveningWork],
      dailyLog: makeDailyLog({ morningCheckedIn: true }),
      resolvedTemplate: resolvedWorkday,
      tasksById: new Map(),
      projectsById: new Map(),
    });
    expect(midWorkCue.kind).toBe('active-block');

    // After work ends at 21:15 -> show Evening Wrap-Up
    const wrapCue = resolveTodayFocusCue({
      selectedDate: '2026-06-11',
      todayDate: '2026-06-11',
      nowMinute: 21 * 60 + 15,
      use24HourClock: true,
      blocks: [activeEveningWork],
      dailyLog: makeDailyLog({ morningCheckedIn: true }),
      resolvedTemplate: resolvedWorkday,
      tasksById: new Map(),
      projectsById: new Map(),
    });
    expect(wrapCue.kind).toBe('evening-wrapup');
    expect(wrapCue.primaryAction.id).toBe('evening-wrapup');
  });

  it('shows non-today summary with Back to Today CTA when viewing another date', () => {
    const cue = resolveTodayFocusCue({
      selectedDate: '2026-06-10',
      todayDate: '2026-06-11',
      nowMinute: 10 * 60,
      use24HourClock: true,
      blocks: [makeBlock({ date: '2026-06-10', status: 'done' })],
      dailyLog: null,
      resolvedTemplate: resolvedWorkday,
      tasksById: new Map(),
      projectsById: new Map(),
    });

    expect(cue.kind).toBe('non-today');
    expect(cue.primaryAction.id).toBe('go-today');
    expect(cue.title).toContain('1 block');
  });
});
