import { describe, expect, it } from 'vitest';
import {
  autoFillOpenGaps,
  computeSmartMorningBaseline,
  createStatLevels,
  createStatVector,
  estimateSleepMinutesForMorning,
  replanRestOfDay,
  type DailyLog,
  type Project,
  type Task,
  type TimeBlock,
} from '../src/index';

function makeProject(overrides: Partial<Project> = {}): Project {
  return {
    id: overrides.id ?? 'proj-1',
    kind: overrides.kind ?? 'project',
    status: overrides.status ?? 'active',
    title: overrides.title ?? 'Side Project',
    description: overrides.description ?? '',
    createdAt: overrides.createdAt ?? '2026-06-01T00:00:00.000Z',
    updatedAt: overrides.updatedAt ?? '2026-06-01T00:00:00.000Z',
    deletedAt: overrides.deletedAt ?? null,
  };
}

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: overrides.id ?? 'task-1',
    projectId: overrides.projectId ?? 'proj-1',
    title: overrides.title ?? 'Build Feature',
    notes: '',
    leftOffNote: overrides.leftOffNote ?? '',
    size: overrides.size ?? 'M',
    statProfile: overrides.statProfile ?? createStatVector({ analytical: -2 }),
    prerequisites: overrides.prerequisites ?? [],
    done: overrides.done ?? false,
    recurrenceCadence: overrides.recurrenceCadence ?? null,
    customCadenceDays: overrides.customCadenceDays ?? null,
    createdAt: '2026-06-01T00:00:00.000Z',
    updatedAt: '2026-06-01T00:00:00.000Z',
    deletedAt: null,
  };
}

function makeBlock(overrides: Partial<TimeBlock> = {}): TimeBlock {
  return {
    id: overrides.id ?? 'blk-1',
    date: overrides.date ?? '2026-06-10',
    label: overrides.label ?? 'Day Job',
    role: overrides.role ?? 'blocked',
    strictness: overrides.strictness ?? 'fixed',
    startMinute: overrides.startMinute ?? 540,
    endMinute: overrides.endMinute ?? 1020,
    status: overrides.status ?? 'planned',
    taskId: overrides.taskId ?? null,
    projectId: overrides.projectId ?? null,
    statProfile: overrides.statProfile ?? createStatVector({ analytical: -2 }),
    updatedAt: '2026-06-10T07:00:00.000Z',
    deletedAt: overrides.deletedAt ?? null,
  };
}

describe('fatigue/planner', () => {
  describe('estimateSleepMinutesForMorning & computeSmartMorningBaseline', () => {
    it('extracts overnight sleep from yesterday blocks and falls back to 480m when none logged', () => {
      const yesterdaySleep = makeBlock({
        id: 'y-sleep',
        date: '2026-06-09',
        label: 'Sleep',
        role: 'rest',
        startMinute: 1380, // 23:00 -> 07:00 (480m)
        endMinute: 420,
      });
      expect(estimateSleepMinutesForMorning([yesterdaySleep], [])).toBe(480);

      const shortSleep = makeBlock({
        id: 'y-short',
        date: '2026-06-09',
        label: 'Sleep',
        role: 'rest',
        startMinute: 1410, // 23:30 -> 05:30 (360m)
        endMinute: 330,
      });
      expect(estimateSleepMinutesForMorning([shortSleep], [])).toBe(360);
      expect(estimateSleepMinutesForMorning([], [])).toBe(480);

      // Yesterday 23:00 -> 00:00 (endMinute=0) + today 00:00 -> 07:00 combines to 480m
      const preMidnight = makeBlock({
        id: 'y-pre',
        date: '2026-06-09',
        role: 'rest',
        startMinute: 1380,
        endMinute: 0,
      });
      const postMidnight = makeBlock({
        id: 't-post',
        date: '2026-06-10',
        role: 'rest',
        startMinute: 0,
        endMinute: 420,
      });
      expect(estimateSleepMinutesForMorning([preMidnight], [postMidnight])).toBe(480);
    });

    it('computes smart carryover from reconciled yesterday log and flags red-zone muscles', () => {
      const yesterdayLog: DailyLog = {
        id: 'daily-2026-06-09',
        date: '2026-06-09',
        templateId: null,
        isTemplateOverride: false,
        morningStats: createStatLevels(100),
        morningCheckedIn: true,
        eveningReconciled: true,
        endingStats: createStatLevels({ analytical: 10, physical: 80 }),
        morningPlanSnapshot: null,
        updatedAt: '2026-06-09T22:00:00.000Z',
        deletedAt: null,
      };
      const shortSleep = makeBlock({
        id: 'y-sleep',
        date: '2026-06-09',
        role: 'rest',
        startMinute: 1410,
        endMinute: 330, // 6h sleep -> 45 + 24 = 69 recovery; analytical red-zone penalty = (25-10)*0.35 = 5.25 -> 10 + 69 - 5.25 = 74
      });

      const baseline = computeSmartMorningBaseline(yesterdayLog, [shortSleep], []);
      expect(baseline.source).toBe('yesterday-reconciled');
      expect(baseline.sleepMinutes).toBe(360);
      expect(baseline.redZoneCarriedMuscles).toEqual(['analytical']);
      expect(baseline.suggestedStats.analytical).toBe(74);
      expect(baseline.suggestedStats.physical).toBe(100);
    });

    it('falls back to fresh-default 100% when no prior day data exists', () => {
      const baseline = computeSmartMorningBaseline(null, [], []);
      expect(baseline.source).toBe('fresh-default');
      expect(baseline.suggestedStats).toEqual(createStatLevels(100));
      expect(baseline.redZoneCarriedMuscles).toEqual([]);
    });
  });

  describe('autoFillOpenGaps', () => {
    it('chunks wide open gaps using S/M/L targets without duplicating one-off tasks', () => {
      const projA = makeProject({ id: 'p-code', title: 'Code Project' });
      const projB = makeProject({ id: 'p-art', title: 'Music Project' });
      const taskM = makeTask({
        id: 't-m',
        projectId: projA.id,
        title: 'API Refactor',
        size: 'M',
        statProfile: createStatVector({ analytical: -2 }),
      });
      const taskS = makeTask({
        id: 't-s',
        projectId: projB.id,
        title: 'Sketch Melody',
        size: 'S',
        statProfile: createStatVector({ creative: -1 }),
      });
      const taskL = makeTask({
        id: 't-l',
        projectId: projB.id,
        title: 'Compose Track',
        size: 'L',
        statProfile: createStatVector({ creative: -2 }),
      });

      // Fixed blocks leave a single 3.5-hour evening window [1080..1290] (18:00..21:30)
      const todayBlocks: TimeBlock[] = [
        makeBlock({ id: 'sleep', role: 'rest', startMinute: 1290, endMinute: 540 }),
        makeBlock({ id: 'job', role: 'blocked', startMinute: 540, endMinute: 1080 }),
      ];

      const result = autoFillOpenGaps({
        tasks: [taskM, taskS, taskL],
        projects: [projA, projB],
        todayBlocks,
        blocksHistory: [],
        morningStats: createStatLevels(100),
        todayDate: '2026-06-10',
        nowIso: '2026-06-10T08:00:00.000Z',
      });

      // All 3 distinct tasks should fit cleanly into 210m (120 + 60 + 30 = 210m!)
      expect(result.proposals).toHaveLength(3);
      expect(new Set(result.proposals.map((p) => p.taskId)).size).toBe(3);
      expect(result.proposals[0]?.startMinute).toBe(1080);
      expect(result.proposals[2]?.endMinute).toBe(1290);
      expect(result.unfilledGaps).toEqual([]);
      // Every proposal respects its S/M/L duration target
      for (const p of result.proposals) {
        const dur = p.endMinute - p.startMinute;
        if (p.taskSize === 'S') expect(dur).toBe(30);
        if (p.taskSize === 'M') expect(dur).toBe(60);
        if (p.taskSize === 'L') expect(dur).toBe(120);
      }
    });

    it('absorbs sub-15m tail slivers cleanly instead of leaving unusable 5-10m gaps', () => {
      const proj = makeProject({ id: 'p1' });
      const small = makeTask({ id: 't-s', projectId: proj.id, size: 'S' });
      // Open gap is 40m [600..640]; S target is 30m -> remaining 10m < 15m -> absorbed into 40m
      const todayBlocks: TimeBlock[] = [
        makeBlock({ id: 'before', startMinute: 0, endMinute: 600 }),
        makeBlock({ id: 'after', startMinute: 640, endMinute: 1440 }),
      ];

      const result = autoFillOpenGaps({
        tasks: [small],
        projects: [proj],
        todayBlocks,
        blocksHistory: [],
        morningStats: createStatLevels(100),
        todayDate: '2026-06-10',
        nowIso: '2026-06-10T08:00:00.000Z',
      });

      expect(result.proposals).toHaveLength(1);
      expect(result.proposals[0]?.startMinute).toBe(600);
      expect(result.proposals[0]?.endMinute).toBe(640);
      expect(result.unfilledGaps).toEqual([]);
    });
  });

  describe('replanRestOfDay', () => {
    it('locks done, fixed, and already-started blocks and replaces future flexible blocks only when includeFlexible is true', () => {
      const proj = makeProject({ id: 'p1', title: 'App' });
      const freshTask = makeTask({
        id: 't-fresh',
        projectId: proj.id,
        title: 'Fresh Creative Task',
        size: 'M',
        statProfile: createStatVector({ creative: -1, physical: 1 }),
      });

      const todayBlocks: TimeBlock[] = [
        makeBlock({
          id: 'sleep',
          label: 'Sleep',
          role: 'rest',
          strictness: 'fixed',
          startMinute: 1380,
          endMinute: 420,
        }),
        makeBlock({
          id: 'morning-done',
          label: 'Morning Task',
          role: 'project',
          strictness: 'flexible',
          status: 'done',
          startMinute: 480,
          endMinute: 540,
        }),
        makeBlock({
          id: 'day-job',
          label: 'Day Job',
          role: 'blocked',
          strictness: 'fixed',
          startMinute: 540,
          endMinute: 1020,
        }),
        makeBlock({
          id: 'future-flex',
          label: 'Old Chore',
          role: 'routine',
          strictness: 'flexible',
          status: 'planned',
          startMinute: 1080,
          endMinute: 1140,
        }),
      ];

      // Replan at 17:00 (1020): includeFlexible = false keeps future-flex
      const keepFlex = replanRestOfDay({
        tasks: [freshTask],
        projects: [proj],
        todayBlocks,
        blocksHistory: [],
        morningStats: createStatLevels(100),
        todayDate: '2026-06-10',
        nowIso: '2026-06-10T17:00:00.000Z',
        currentMinute: 1020,
        includeFlexible: false,
      });
      expect(keepFlex.replacedBlockIds).toEqual([]);
      expect(keepFlex.keptBlocks.map((b) => b.id)).toContain('future-flex');
      // Places freshTask in the open gap [1020..1080]
      expect(keepFlex.proposals).toHaveLength(1);
      expect(keepFlex.proposals[0]?.startMinute).toBe(1020);
      expect(keepFlex.proposals[0]?.endMinute).toBe(1080);

      // Replan at 17:00 (1020): includeFlexible = true replaces future-flex while keeping fixed/done
      const swapFlex = replanRestOfDay({
        tasks: [freshTask],
        projects: [proj],
        todayBlocks,
        blocksHistory: [],
        morningStats: createStatLevels(100),
        todayDate: '2026-06-10',
        nowIso: '2026-06-10T17:00:00.000Z',
        currentMinute: 1020,
        includeFlexible: true,
      });
      expect(swapFlex.replacedBlockIds).toEqual(['future-flex']);
      expect(swapFlex.keptBlocks.map((b) => b.id)).toEqual(['sleep', 'morning-done', 'day-job']);
    });

    it('rounds replan anchor UP to next 15m boundary and locks already-started flexible blocks', () => {
      const proj = makeProject({ id: 'p1', title: 'App' });
      const task = makeTask({ id: 't-next', projectId: proj.id, title: 'Next Task', size: 'M' });
      const startedFlex = makeBlock({
        id: 'started',
        label: 'In-Progress Flex',
        role: 'project',
        strictness: 'flexible',
        status: 'planned',
        startMinute: 600, // 10:00 -> 11:00
        endMinute: 660,
      });

      // At 10:07 (607), anchor rounds UP to 10:15 (615), started block at 10:00 stays locked,
      // and first proposal cannot start before 11:00 (660).
      const res = replanRestOfDay({
        tasks: [task],
        projects: [proj],
        todayBlocks: [startedFlex],
        blocksHistory: [],
        morningStats: createStatLevels(100),
        todayDate: '2026-06-10',
        nowIso: '2026-06-10T10:07:00.000Z',
        currentMinute: 607,
        includeFlexible: true,
      });

      expect(res.anchorMinute).toBe(615);
      expect(res.replacedBlockIds).toEqual([]);
      expect(res.keptBlocks.map((b) => b.id)).toContain('started');
      expect(res.proposals[0]?.startMinute).toBe(660);
    });
  });
});
