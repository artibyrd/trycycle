// @vitest-environment happy-dom
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { createPinia, setActivePinia } from 'pinia';
import { createStatLevels, createStatVector } from '@trycycle/shared';
import { TrycycleWebDB } from '@/db/dexie';
import {
  createEmptyDeltaPayload,
  type SyncDeltaPayload,
  type SyncTransport,
} from '@/services/syncClient';
import { useDailyLoopStore } from '@/stores/dailyLoop';
import { useProjectsStore } from '@/stores/projects';
import { useScheduleStore } from '@/stores/schedule';
import { useSyncStore } from '@/stores/sync';
import { useTemplatesStore } from '@/stores/templates';

describe('dailyLoopStore (Slice 4.2)', () => {
  let database: TrycycleWebDB;
  let pushedPayloads: SyncDeltaPayload[];

  beforeEach(() => {
    setActivePinia(createPinia());
    pushedPayloads = [];
    database = new TrycycleWebDB(`trycycle-daily-loop-${Math.random().toString(36).slice(2)}`, {
      indexedDB: new IDBFactory(),
      IDBKeyRange,
    });

    const captureTransport: SyncTransport = {
      async pull() {
        return {
          ...createEmptyDeltaPayload(),
          serverTime: '2026-06-11T08:00:00.000Z',
        };
      },
      async push(payload) {
        pushedPayloads.push(payload);
        return { applied: 1, serverTime: '2026-06-11T08:00:01.000Z' };
      },
    };

    useSyncStore().configure(database, captureTransport);
    useProjectsStore().configure(database);
    useTemplatesStore().configure(database);
    useScheduleStore().configure(database);
  });

  it('connects Day 1 Evening Wrap-Up (leftOffNote + red-zone exhaustion) to Day 2 Morning Carryover & Warm Momentum', async () => {
    const projects = useProjectsStore();
    const schedule = useScheduleStore();
    const dailyLoop = useDailyLoopStore();

    const proj = await projects.createProject(
      { title: 'Trycycle v2', kind: 'project', status: 'active' },
      '2026-06-01T08:00:00.000Z',
    );
    const task = await projects.createTask(
      {
        projectId: proj.id,
        title: 'Build Replanner',
        size: 'M',
        statProfile: createStatVector({ analytical: -3 }),
      },
      '2026-06-01T08:05:00.000Z',
    );

    // Day 1: intense 4h analytical marathon -> drops analytical from 100 to 4 (deep red zone < 25)
    const marathon = await schedule.createBlock(
      {
        date: '2026-06-10',
        label: 'Build Replanner',
        role: 'project',
        strictness: 'flexible',
        startMinute: 600,
        endMinute: 840, // 4h * (-3 * 8) = -96 -> analytical = 4
        taskId: task.id,
        projectId: proj.id,
        statProfile: createStatVector({ analytical: -3 }),
      },
      '2026-06-10T08:00:00.000Z',
    );
    await schedule.createBlock(
      {
        date: '2026-06-10',
        label: 'Sleep',
        role: 'rest',
        strictness: 'fixed',
        startMinute: 1410, // 23:30 -> 05:30 (6h sleep)
        endMinute: 330,
        statProfile: createStatVector({}),
      },
      '2026-06-10T08:05:00.000Z',
    );

    const wrapLog = await dailyLoop.completeEveningWrapUp(
      {
        dateStr: '2026-06-10',
        blockUpdates: [{ blockId: marathon.id, status: 'done' }],
        completedTaskIds: [],
        leftOffNotes: { [task.id]: 'Unit tests done; wire dialog next' },
      },
      '2026-06-10T22:00:00.000Z',
    );

    expect(wrapLog.eveningReconciled).toBe(true);
    expect(wrapLog.endingStats?.analytical).toBe(4);
    expect(projects.visibleTasks.find((t) => t.id === task.id)?.leftOffNote).toBe(
      'Unit tests done; wire dialog next',
    );

    // Day 2 morning carryover reflects Day 1 red-zone fatigue + 6h sleep
    const carryover = dailyLoop.getMorningCarryover('2026-06-11');
    expect(carryover.source).toBe('yesterday-reconciled');
    expect(carryover.sleepMinutes).toBe(360);
    expect(carryover.redZoneCarriedMuscles).toEqual(['analytical']);
    expect(carryover.suggestedStats.analytical).toBeLessThan(70);

    // Complete Day 2 morning check-in
    const templates = useTemplatesStore();
    await templates.createStarterSet('2026-06-01T00:00:00.000Z');
    const morningLog = await dailyLoop.completeMorningCheckIn(
      {
        dateStr: '2026-06-11',
        morningStats: carryover.suggestedStats,
        stampTemplate: true,
        saveSnapshot: true,
      },
      '2026-06-11T07:00:00.000Z',
    );
    expect(morningLog.morningCheckedIn).toBe(true);
    expect(morningLog.morningPlanSnapshot?.length).toBeGreaterThanOrEqual(4);

    // Warm task surfaces in Project Momentum with leftOffNote
    const momentum = dailyLoop.momentumSummary('2026-06-11', '2026-06-11T08:00:00.000Z');
    expect(momentum.warmTasks).toHaveLength(1);
    expect(momentum.warmTasks[0]?.task.id).toBe(task.id);
    expect(momentum.warmTasks[0]?.leftOffNote).toBe('Unit tests done; wire dialog next');
  });

  it('commits Auto-Fill drafts and tombstones replaced flexible blocks during Mid-Day Replan across sync', async () => {
    const projects = useProjectsStore();
    const schedule = useScheduleStore();
    const dailyLoop = useDailyLoopStore();
    const sync = useSyncStore();

    const proj = await projects.createProject(
      { title: 'Home Lab', kind: 'project', status: 'active' },
      '2026-06-01T08:00:00.000Z',
    );
    const taskA = await projects.createTask(
      {
        projectId: proj.id,
        title: 'WireGuard Setup',
        size: 'M',
        statProfile: createStatVector({ analytical: -2 }),
      },
      '2026-06-01T08:01:00.000Z',
    );
    const taskB = await projects.createTask(
      {
        projectId: proj.id,
        title: 'Label Patch Panel',
        size: 'S',
        statProfile: createStatVector({ physical: -1 }),
      },
      '2026-06-01T08:02:00.000Z',
    );

    await schedule.createBlock(
      {
        date: '2026-06-11',
        label: 'Sleep',
        role: 'rest',
        strictness: 'fixed',
        startMinute: 1380,
        endMinute: 420,
      },
      '2026-06-11T07:00:00.000Z',
    );
    await schedule.createBlock(
      {
        date: '2026-06-11',
        label: 'Day Job',
        role: 'blocked',
        strictness: 'fixed',
        startMinute: 540,
        endMinute: 1020,
      },
      '2026-06-11T07:01:00.000Z',
    );
    const oldFlex = await schedule.createBlock(
      {
        date: '2026-06-11',
        label: 'Optional Cleanup',
        role: 'routine',
        strictness: 'flexible',
        startMinute: 1080,
        endMinute: 1140,
      },
      '2026-06-11T07:02:00.000Z',
    );

    // Auto-Fill previews both tasks into open windows without mutating Dexie
    const draft = dailyLoop.previewAutoFill('2026-06-11', '2026-06-11T07:30:00.000Z');
    expect(draft.proposals.map((p) => p.taskId).sort()).toEqual([taskA.id, taskB.id].sort());
    expect(schedule.blocksForDate('2026-06-11')).toHaveLength(3);

    // Mid-Day Re-Suggest at 17:00 (1020) with includeFlexible=true replaces oldFlex
    const replan = dailyLoop.previewReplanRestOfDay(
      '2026-06-11',
      1020,
      true,
      '2026-06-11T17:00:00.000Z',
    );
    expect(replan.replacedBlockIds).toEqual([oldFlex.id]);
    expect(replan.proposals.length).toBeGreaterThanOrEqual(2);

    await dailyLoop.applyDraftPlan(
      {
        dateStr: '2026-06-11',
        proposals: replan.proposals,
        replacedBlockIds: replan.replacedBlockIds,
      },
      '2026-06-11T17:01:00.000Z',
    );

    // oldFlex is gone from visible blocks and tombstoned in sync push
    expect(schedule.blocksForDate('2026-06-11').some((b) => b.id === oldFlex.id)).toBe(false);
    await sync.syncNow();
    const tombstoned = pushedPayloads.flatMap((p) => p.timeBlocks).find((b) => b.id === oldFlex.id);
    expect(tombstoned?.deletedAt).toBe('2026-06-11T17:01:00.000Z');

    // Adherence counts fixed vs flexible cleanly
    const adherence = dailyLoop.adherenceForDate('2026-06-11');
    expect(adherence.fixedTotal).toBe(2);
    expect(adherence.flexibleTotal).toBe(replan.proposals.length);

    // Current stats helper returns valid stat levels
    expect(dailyLoop.currentStatsForDate('2026-06-11', 720)).toEqual(
      expect.objectContaining({ analytical: expect.any(Number) }),
    );
    expect(createStatLevels(100).analytical).toBe(100);

    // applyBlockBatch validates all create inputs before writing tombstones (no orphan deletes)
    const keeper = await schedule.createBlock(
      {
        date: '2026-06-12',
        label: 'Keep Me',
        role: 'routine',
        strictness: 'flexible',
        startMinute: 540,
        endMinute: 600,
      },
      '2026-06-12T08:00:00.000Z',
    );
    await expect(
      schedule.applyBlockBatch({
        deleteIds: [keeper.id],
        create: [
          {
            date: '2026-06-12',
            label: '   ', // invalid blank label
            role: 'project',
            strictness: 'flexible',
            startMinute: 600,
            endMinute: 660,
          },
        ],
      }),
    ).rejects.toThrow();
    const stillAlive = await database.timeBlocks.get(keeper.id);
    expect(stillAlive?.deletedAt).toBeNull();
  });
});
