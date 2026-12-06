import { describe, expect, it } from 'vitest';
import {
  ACTIVITY_PRESETS,
  DEFAULT_FATIGUE_CONFIG,
  MUSCLE_GROUPS,
  PALETTE_IDS,
  type Project,
  type Task,
  type TimeBlock,
  computeMorningCarryover,
  createStatLevels,
  createStatVector,
  getPalette,
  getPresetById,
  rankTasksForGap,
  simulateDayStats,
} from '../src/index';

function makeProject(overrides: Partial<Project> & { id: string }): Project {
  return {
    kind: 'project',
    status: 'active',
    title: overrides.id,
    description: '',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    deletedAt: null,
    ...overrides,
  };
}

function makeTask(overrides: Partial<Task> & { id: string; projectId: string }): Task {
  return {
    title: overrides.id,
    notes: '',
    leftOffNote: '',
    size: 'M',
    statProfile: createStatVector({ analytical: -3 }),
    prerequisites: [],
    done: false,
    recurrenceCadence: null,
    customCadenceDays: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    deletedAt: null,
    ...overrides,
  };
}

function makeBlock(overrides: Partial<TimeBlock> & { id: string; date: string }): TimeBlock {
  return {
    label: overrides.id,
    role: 'project',
    strictness: 'flexible',
    startMinute: 540,
    endMinute: 600,
    status: 'done',
    taskId: null,
    projectId: null,
    statProfile: createStatVector(),
    updatedAt: '2026-12-06T00:00:00.000Z',
    deletedAt: null,
    ...overrides,
  };
}

describe('models/presets & palettes', () => {
  it('provides all 8 activity presets and returns fresh cloned vectors', () => {
    expect(ACTIVITY_PRESETS).toHaveLength(8);
    const coding = getPresetById('deep-coding');
    coding.statProfile.analytical = 0;
    expect(getPresetById('deep-coding').statProfile.analytical).toBe(-3);
  });

  it('provides 4 CVD palettes covering all 5 muscle groups plus blocked & rest', () => {
    expect(PALETTE_IDS).toEqual(['default', 'deuteranopia', 'protanopia', 'tritanopia']);
    for (const id of PALETTE_IDS) {
      const palette = getPalette(id);
      for (const muscle of MUSCLE_GROUPS) {
        expect(palette.muscles[muscle].fill).toMatch(/^#/);
        expect(palette.muscles[muscle].stroke).toMatch(/^#/);
      }
      expect(palette.blocked.fill).toMatch(/^#/);
      expect(palette.rest.fill).toMatch(/^#/);
    }
  });
});

describe('fatigue/simulator', () => {
  it('simulates drain and refresh clamped within [0, 100]', () => {
    const morning = createStatLevels(100);
    const blocks: TimeBlock[] = [
      makeBlock({
        id: 'coding-2h',
        date: '2026-12-06',
        role: 'project',
        projectId: 'p1',
        startMinute: 540,
        endMinute: 660, // 2h * (-3 * 8) = -48 analytical
        statProfile: createStatVector({ analytical: -3 }),
      }),
      makeBlock({
        id: 'nap-1h',
        date: '2026-12-06',
        role: 'rest',
        startMinute: 720,
        endMinute: 780, // 1h * (+2 * 8) = +16 all stats
        statProfile: getPresetById('sleep-rest').statProfile,
      }),
    ];

    const sim = simulateDayStats(morning, blocks);
    expect(sim.endingStats.analytical).toBe(68);
    expect(sim.endingStats.physical).toBe(100); // clamped at 100
    expect(sim.contextSwitchCount).toBe(0);
  });

  it('applies Context-Switching Tax across distinct projects and blocked->project even across a rest break', () => {
    const morning = createStatLevels(100);

    const sameProjectBlocks: TimeBlock[] = [
      makeBlock({
        id: 'b1',
        date: '2026-12-06',
        role: 'project',
        projectId: 'p1',
        startMinute: 540,
        endMinute: 600,
        statProfile: createStatVector({ analytical: -2 }),
      }),
      makeBlock({
        id: 'b2',
        date: '2026-12-06',
        role: 'project',
        projectId: 'p1',
        startMinute: 600,
        endMinute: 660,
        statProfile: createStatVector({ analytical: -2 }),
      }),
    ];
    const sameProjectSim = simulateDayStats(morning, sameProjectBlocks);
    // 2h total * -16/hr = -32 => 68
    expect(sameProjectSim.endingStats.analytical).toBe(68);
    expect(sameProjectSim.contextSwitchCount).toBe(0);

    const switchedBlocks: TimeBlock[] = [
      makeBlock({
        id: 'job',
        date: '2026-12-06',
        role: 'blocked',
        label: 'Day Job',
        projectId: null,
        startMinute: 540,
        endMinute: 600,
        statProfile: createStatVector({ analytical: -2 }), // -16 -> 84
      }),
      makeBlock({
        id: 'dinner',
        date: '2026-12-06',
        role: 'rest',
        label: 'Dinner',
        startMinute: 600,
        endMinute: 660,
        statProfile: createStatVector({ analytical: 0 }),
      }),
      makeBlock({
        id: 'side',
        date: '2026-12-06',
        role: 'project',
        projectId: 'side-proj',
        startMinute: 660,
        endMinute: 720,
        statProfile: createStatVector({ analytical: -2 }), // -16 * 1.35 = -21.6
      }),
    ];
    const switchedSim = simulateDayStats(morning, switchedBlocks);
    expect(switchedSim.contextSwitchCount).toBe(1);
    expect(switchedSim.checkpoints[2]?.contextSwitchedMuscles).toEqual(['analytical']);
    expect(switchedSim.endingStats.analytical).toBeCloseTo(100 - 16 - 16 * 1.35, 5);
  });

  it('ignores skipped and soft-deleted blocks', () => {
    const morning = createStatLevels(80);
    const blocks: TimeBlock[] = [
      makeBlock({
        id: 'skip-me',
        date: '2026-12-06',
        status: 'skipped',
        startMinute: 540,
        endMinute: 660,
        statProfile: createStatVector({ analytical: -3 }),
      }),
      makeBlock({
        id: 'del-me',
        date: '2026-12-06',
        deletedAt: '2026-12-06T12:00:00Z',
        startMinute: 660,
        endMinute: 720,
        statProfile: createStatVector({ physical: -3 }),
      }),
    ];

    const sim = simulateDayStats(morning, blocks);
    expect(sim.endingStats).toEqual(morning);
  });

  it('restores stats via overnight recovery while mildly carrying over severe red-zone burnout', () => {
    const burnedOutEnding = createStatLevels({
      analytical: 5,
      creative: 80,
      executive: 25,
      physical: 70,
      social: 75,
    });

    const nextMorning = computeMorningCarryover(burnedOutEnding, 480, DEFAULT_FATIGUE_CONFIG);
    // Analytical ended in deep red zone (5 < 25), so it recovers strongly but carries a penalty (< 100)
    expect(nextMorning.analytical).toBeGreaterThan(70);
    expect(nextMorning.analytical).toBeLessThan(90);
    // Healthy/threshold muscles recover fully to 100
    expect(nextMorning.creative).toBe(100);
    expect(nextMorning.executive).toBe(100);

    // Shorter sleep yields less recovery
    const shortSleepMorning = computeMorningCarryover(burnedOutEnding, 240, DEFAULT_FATIGUE_CONFIG);
    expect(shortSleepMorning.analytical).toBeLessThan(nextMorning.analytical);
  });
});

describe('fatigue/ranker', () => {
  it('suppresses heavy coding side projects after a coding day job and surfaces physical/creative tasks', () => {
    const projects: Project[] = [
      makeProject({ id: 'coding-proj', title: 'Side App' }),
      makeProject({ id: 'fitness-proj', kind: 'recurring', title: 'Fitness' }),
      makeProject({ id: 'music-proj', title: 'Guitar' }),
    ];

    const codingTask = makeTask({
      id: 't-code',
      projectId: 'coding-proj',
      title: 'Implement auth',
      size: 'M',
      statProfile: getPresetById('deep-coding').statProfile,
    });
    const workoutTask = makeTask({
      id: 't-workout',
      projectId: 'fitness-proj',
      title: 'Evening kettlebells',
      size: 'M',
      statProfile: getPresetById('workout').statProfile,
    });
    const musicTask = makeTask({
      id: 't-music',
      projectId: 'music-proj',
      title: 'Practice scales',
      size: 'M',
      statProfile: getPresetById('music').statProfile,
    });

    const todayBlocks: TimeBlock[] = [
      makeBlock({
        id: 'day-job',
        date: '2026-12-06',
        role: 'blocked',
        strictness: 'fixed',
        label: 'Day Job',
        startMinute: 540, // 09:00
        endMinute: 1020, // 17:00 (8h * -24 analytical => 0 analytical!)
        statProfile: getPresetById('day-job').statProfile,
      }),
    ];

    const ranked = rankTasksForGap({
      tasks: [codingTask, workoutTask, musicTask],
      projects,
      todayBlocks,
      blocksHistory: [],
      morningStats: createStatLevels(100),
      gapStartMinute: 1080, // 18:00
      gapEndMinute: 1140, // 19:00
      nowIso: '2026-12-06T17:30:00.000Z',
    });

    expect(ranked).toHaveLength(3);
    // Physical & creative tasks must beat coding task by a wide margin
    expect(ranked[2]?.task.id).toBe('t-code');
    expect(ranked[2]?.contextSwitchedMuscles).toContain('analytical');
    expect(ranked[2]?.breakdown.contextSwitchPenalty).toBeLessThan(0);
    expect(ranked[2]?.breakdown.statHeadroomFit).toBeLessThan(0);

    // Top suggestion should be workout or music, restoring analytical slightly
    expect(['t-workout', 't-music']).toContain(ranked[0]?.task.id);
    expect(ranked[0]?.projectedEndStats.analytical).toBeGreaterThan(0);
  });

  it('boosts yesterday unfinished warm tasks over brand-new projects via Context-Saving Bonus once recovered, and decays after 72h+', () => {
    const projects: Project[] = [
      makeProject({
        id: 'warm-proj',
        title: 'Warm Project',
        createdAt: '2026-12-05T00:00:00.000Z',
      }),
      makeProject({
        id: 'new-proj',
        title: 'Brand New Project',
        createdAt: '2026-12-06T08:00:00.000Z',
      }),
    ];

    const warmTask = makeTask({
      id: 'warm-task',
      projectId: 'warm-proj',
      title: 'Finish sync client',
      size: 'M',
      done: false,
      statProfile: getPresetById('deep-coding').statProfile,
      createdAt: '2026-12-05T00:00:00.000Z',
    });

    const newTask = makeTask({
      id: 'new-task',
      projectId: 'new-proj',
      title: 'Scaffold shiny new app',
      size: 'M',
      done: false,
      statProfile: getPresetById('deep-coding').statProfile,
      createdAt: '2026-12-06T08:00:00.000Z',
    });

    // Worked on warm-task yesterday evening 18:00-19:00 (14h before 2026-12-06T09:00Z)
    const yesterdayHistory: TimeBlock[] = [
      makeBlock({
        id: 'hist-1',
        date: '2026-12-05',
        projectId: 'warm-proj',
        taskId: 'warm-task',
        startMinute: 1080,
        endMinute: 1140,
        status: 'done',
        statProfile: warmTask.statProfile,
      }),
    ];

    // Morning recovery brought analytical back up to 85 (> 50 threshold)
    const recoveredMorning = createStatLevels({ analytical: 85 });

    const nextMorningRanked = rankTasksForGap({
      tasks: [newTask, warmTask],
      projects,
      todayBlocks: [],
      blocksHistory: yesterdayHistory,
      morningStats: recoveredMorning,
      gapStartMinute: 540,
      gapEndMinute: 600,
      nowIso: '2026-12-06T09:00:00.000Z',
    });

    expect(nextMorningRanked[0]?.task.id).toBe('warm-task');
    expect(nextMorningRanked[0]?.breakdown.contextSavingBonus).toBeGreaterThan(15);
    expect(nextMorningRanked[1]?.breakdown.contextSavingBonus).toBe(0);

    // Gate check: if analytical has NOT recovered above 50, Context-Saving Bonus stays 0
    const fatiguedMorning = createStatLevels({ analytical: 45 });
    const gatedRanked = rankTasksForGap({
      tasks: [warmTask],
      projects,
      todayBlocks: [],
      blocksHistory: yesterdayHistory,
      morningStats: fatiguedMorning,
      gapStartMinute: 540,
      gapEndMinute: 600,
      nowIso: '2026-12-06T09:00:00.000Z',
    });
    expect(gatedRanked[0]?.breakdown.contextSavingBonus).toBe(0);

    // Decay check after 72h+ (2026-12-09T09:00Z = 86h after 2026-12-05T19:00Z)
    const decayedRanked = rankTasksForGap({
      tasks: [warmTask],
      projects,
      todayBlocks: [],
      blocksHistory: yesterdayHistory,
      morningStats: recoveredMorning,
      gapStartMinute: 540,
      gapEndMinute: 600,
      nowIso: '2026-12-09T09:00:00.000Z',
    });

    const bonusAt14h = nextMorningRanked[0]?.breakdown.contextSavingBonus ?? 0;
    const bonusAt86h = decayedRanked[0]?.breakdown.contextSavingBonus ?? 0;
    expect(bonusAt86h).toBeLessThan(bonusAt14h * 0.45);
    expect(bonusAt86h).toBeLessThan(10);
  });

  it('matches S/M/L task sizing to gap duration', () => {
    const projects = [makeProject({ id: 'p1' })];
    const smallTask = makeTask({ id: 'small', projectId: 'p1', size: 'S' });
    const largeTask = makeTask({ id: 'large', projectId: 'p1', size: 'L' });

    const ranked = rankTasksForGap({
      tasks: [largeTask, smallTask],
      projects,
      todayBlocks: [],
      blocksHistory: [],
      morningStats: createStatLevels(100),
      gapStartMinute: 540,
      gapEndMinute: 570, // 30m window fits S [15, 45], misfits L [90, 180]
      nowIso: '2026-12-06T08:00:00.000Z',
    });

    expect(ranked[0]?.task.id).toBe('small');
    expect(ranked[0]?.breakdown.sizeFit).toBeGreaterThan(ranked[1]?.breakdown.sizeFit ?? 0);
  });
});
