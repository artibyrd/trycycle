import { describe, expect, it } from 'vitest';
import {
  computeCurrentStatsAtMinute,
  computeProjectMomentum,
  computeRoutineAdherence,
  createStatLevels,
  createStatVector,
  type Project,
  type Task,
  type TimeBlock,
} from '../src/index';

function makeBlock(overrides: Partial<TimeBlock> = {}): TimeBlock {
  return {
    id: overrides.id ?? 'b1',
    date: overrides.date ?? '2026-06-10',
    label: overrides.label ?? 'Block',
    role: overrides.role ?? 'blocked',
    strictness: overrides.strictness ?? 'fixed',
    startMinute: overrides.startMinute ?? 540,
    endMinute: overrides.endMinute ?? 1020,
    status: overrides.status ?? 'planned',
    taskId: overrides.taskId ?? null,
    projectId: overrides.projectId ?? null,
    statProfile: overrides.statProfile ?? createStatVector({ analytical: -2 }),
    updatedAt: '2026-06-10T08:00:00.000Z',
    deletedAt: overrides.deletedAt ?? null,
  };
}

describe('fatigue/analytics', () => {
  it('prorates planned in-progress blocks up to currentMinute in computeCurrentStatsAtMinute', () => {
    const job = makeBlock({
      id: 'job',
      startMinute: 540, // 09:00
      endMinute: 1020, // 17:00 (8h)
      status: 'planned',
      statProfile: createStatVector({ analytical: -2 }), // -16 pts/hr
    });

    // At 09:00: 0h elapsed -> 100
    expect(computeCurrentStatsAtMinute(createStatLevels(100), [job], 540).analytical).toBe(100);
    // At 11:00 (660): 2h elapsed -> 100 - 32 = 68
    expect(computeCurrentStatsAtMinute(createStatLevels(100), [job], 660).analytical).toBe(68);

    // Tonight's planned overnight sleep (23:00 -> 07:00) must NOT count [0..420] as elapsed at 11:00
    const tonightSleep = makeBlock({
      id: 'tonight-sleep',
      role: 'rest',
      startMinute: 1380,
      endMinute: 420,
      status: 'planned',
      statProfile: createStatVector({ analytical: 3 }),
    });
    expect(
      computeCurrentStatsAtMinute(createStatLevels(60), [job, tonightSleep], 660).analytical,
    ).toBe(28);
  });

  it('computes Routine Adherence fail-closed (null when empty) and aggregates 7-day rolling fixed rate', () => {
    const empty = computeRoutineAdherence([], [], '2026-06-10');
    expect(empty.fixedTotal).toBe(0);
    expect(empty.fixedRatePct).toBeNull();
    expect(empty.rolling7DayFixedPct).toBeNull();

    const todayBlocks: TimeBlock[] = [
      makeBlock({ id: 'f1', date: '2026-06-10', strictness: 'fixed', status: 'done' }),
      makeBlock({ id: 'f2', date: '2026-06-10', strictness: 'fixed', status: 'planned' }),
      makeBlock({ id: 'x1', date: '2026-06-10', strictness: 'flexible', status: 'done' }),
      makeBlock({ id: 'x2', date: '2026-06-10', strictness: 'flexible', status: 'skipped' }),
    ];
    const history: TimeBlock[] = [
      ...todayBlocks,
      makeBlock({ id: 'old-in', date: '2026-06-05', strictness: 'fixed', status: 'done' }),
      makeBlock({ id: 'old-out', date: '2026-06-01', strictness: 'fixed', status: 'skipped' }), // > 7 days ago
    ];

    const summary = computeRoutineAdherence(todayBlocks, history, '2026-06-10');
    expect(summary.fixedDone).toBe(1);
    expect(summary.fixedTotal).toBe(2);
    expect(summary.fixedRatePct).toBe(50);
    expect(summary.flexibleDone).toBe(1);
    expect(summary.flexibleSkipped).toBe(1);
    expect(summary.rolling7DayFixedDone).toBe(2);
    expect(summary.rolling7DayFixedTotal).toBe(3);
    expect(summary.rolling7DayFixedPct).toBe(67);
  });

  it('surfaces warm tasks with active Context-Saving Bonus and neglected active projects', () => {
    const warmProj: Project = {
      id: 'p-warm',
      kind: 'project',
      status: 'active',
      title: 'Trycycle',
      description: '',
      createdAt: '2026-06-01T00:00:00.000Z',
      updatedAt: '2026-06-09T12:00:00.000Z',
      deletedAt: null,
    };
    const neglectedProj: Project = {
      id: 'p-stale',
      kind: 'project',
      status: 'active',
      title: 'Woodworking Bench',
      description: '',
      createdAt: '2026-06-01T00:00:00.000Z',
      updatedAt: '2026-06-01T00:00:00.000Z',
      deletedAt: null,
    };
    const recurringProj: Project = {
      id: 'p-rec',
      kind: 'recurring',
      status: 'active',
      title: 'Chores',
      description: '',
      createdAt: '2026-05-01T00:00:00.000Z',
      updatedAt: '2026-05-01T00:00:00.000Z',
      deletedAt: null,
    };

    const warmTask: Task = {
      id: 't-warm',
      projectId: warmProj.id,
      title: 'Finish Planner',
      notes: '',
      leftOffNote: 'Tests green; wire up UI dialog next',
      size: 'M',
      statProfile: createStatVector({ analytical: -2 }),
      prerequisites: [],
      done: false,
      recurrenceCadence: null,
      customCadenceDays: null,
      createdAt: '2026-06-01T00:00:00.000Z',
      updatedAt: '2026-06-09T12:00:00.000Z',
      deletedAt: null,
    };
    const staleTask: Task = {
      id: 't-stale',
      projectId: neglectedProj.id,
      title: 'Cut mortises',
      notes: '',
      leftOffNote: '',
      size: 'L',
      statProfile: createStatVector({ physical: -2 }),
      prerequisites: [],
      done: false,
      recurrenceCadence: null,
      customCadenceDays: null,
      createdAt: '2026-06-01T00:00:00.000Z',
      updatedAt: '2026-06-01T00:00:00.000Z',
      deletedAt: null,
    };

    const yesterdayDone = makeBlock({
      id: 'done-y',
      date: '2026-06-09',
      role: 'project',
      status: 'done',
      startMinute: 1080,
      endMinute: 1140,
      taskId: warmTask.id,
      projectId: warmProj.id,
    });

    const momentum = computeProjectMomentum(
      [warmProj, neglectedProj, recurringProj],
      [warmTask, staleTask],
      [yesterdayDone],
      createStatLevels(90),
      '2026-06-10T10:00:00.000Z',
    );

    expect(momentum.warmTasks).toHaveLength(1);
    expect(momentum.warmTasks[0]?.task.id).toBe('t-warm');
    expect(momentum.warmTasks[0]?.bonusPoints).toBeGreaterThan(15);
    expect(momentum.warmTasks[0]?.leftOffNote).toContain('wire up UI dialog');

    // Recurring projects are excluded from neglectedProjects; Woodworking Bench is 9 days untouched
    expect(momentum.neglectedProjects).toHaveLength(1);
    expect(momentum.neglectedProjects[0]?.project.id).toBe('p-stale');
    expect(momentum.neglectedProjects[0]?.daysSinceTouched).toBe(9);
    expect(momentum.neglectedProjects[0]?.readyTaskCount).toBe(1);
  });
});
