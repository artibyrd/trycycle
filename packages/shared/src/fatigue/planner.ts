import {
  MUSCLE_GROUPS,
  createStatLevels,
  type BlockRole,
  type DailyLog,
  type MuscleGroup,
  type Project,
  type StatLevels,
  type StatVector,
  type Task,
  type TaskSize,
  type TimeBlock,
} from '../models/types';
import { getEligibleTasks } from '../tasks/dag';
import {
  MINUTES_PER_DAY,
  durationMinutes,
  findOpenGaps,
  type TimeInterval,
} from '../time/intervals';
import { DEFAULT_FATIGUE_CONFIG, type FatigueConfig } from './config';
import { computeCurrentStatsAtMinute } from './analytics';
import { rankTasksForGap, type RankedTaskSuggestion, type TaskScoreBreakdown } from './ranker';
import { computeMorningCarryover, simulateDayStats } from './simulator';

export const TASK_SIZE_TARGET_MINUTES: Record<TaskSize, number> = {
  S: 30,
  M: 60,
  L: 120,
};

export interface SmartMorningBaseline {
  suggestedStats: StatLevels;
  sleepMinutes: number;
  source: 'yesterday-reconciled' | 'yesterday-simulated' | 'fresh-default';
  redZoneCarriedMuscles: MuscleGroup[];
  yesterdayEndingStats: StatLevels | null;
}

export interface ProposedBlock {
  draftId: string;
  date: string;
  label: string;
  role: BlockRole;
  strictness: 'flexible';
  startMinute: number;
  endMinute: number;
  taskId: string;
  projectId: string;
  projectTitle: string;
  taskSize: TaskSize;
  statProfile: StatVector;
  score: number;
  breakdown: TaskScoreBreakdown;
  contextSwitchedMuscles: MuscleGroup[];
}

export interface AutoFillContext {
  tasks: readonly Task[];
  projects: readonly Project[];
  todayBlocks: readonly TimeBlock[];
  blocksHistory: readonly TimeBlock[];
  morningStats: StatLevels;
  todayDate: string;
  nowIso: string;
  previousDayBlocks?: readonly TimeBlock[];
  config?: FatigueConfig;
}

export interface AutoFillResult {
  proposals: ProposedBlock[];
  baselineEndStats: StatLevels;
  projectedEndStats: StatLevels;
  unfilledGaps: TimeInterval[];
}

export interface ReplanContext extends AutoFillContext {
  currentMinute: number;
  includeFlexible: boolean;
}

export interface ReplanResult extends AutoFillResult {
  anchorMinute: number;
  currentStats: StatLevels;
  keptBlocks: TimeBlock[];
  replacedBlockIds: string[];
}

function isLiveNonSkipped(block: TimeBlock): boolean {
  return block.deletedAt === null && block.status !== 'skipped';
}

/**
 * Estimates last night's sleep duration in minutes from yesterday's overnight/late-night
 * `rest` blocks and today's early-morning non-overnight `rest` blocks.
 * Falls back to `fallbackMinutes` (default 480 = 8h) when no sleep block is logged.
 */
export function estimateSleepMinutesForMorning(
  yesterdayBlocks: readonly TimeBlock[],
  todayBlocks: readonly TimeBlock[],
  fallbackMinutes = 480,
): number {
  let overnightMinutes = 0;
  let hasYesterdayOvernight = false;

  for (const block of yesterdayBlocks) {
    if (!isLiveNonSkipped(block) || block.role !== 'rest') {
      continue;
    }
    const dur = durationMinutes(block.startMinute, block.endMinute);
    if (dur <= 0) continue;
    if (block.endMinute < block.startMinute && block.endMinute > 0) {
      hasYesterdayOvernight = true;
      overnightMinutes += dur;
    } else if (block.startMinute >= 1200) {
      overnightMinutes += dur;
    }
  }

  let earlyMorningMinutes = 0;
  if (!hasYesterdayOvernight) {
    for (const block of todayBlocks) {
      if (!isLiveNonSkipped(block) || block.role !== 'rest') {
        continue;
      }
      if (block.startMinute < 720 && block.endMinute > block.startMinute) {
        earlyMorningMinutes += durationMinutes(block.startMinute, block.endMinute);
      }
    }
  }

  const total = overnightMinutes + earlyMorningMinutes;
  if (total <= 0) {
    return Math.max(0, Math.min(MINUTES_PER_DAY, fallbackMinutes));
  }
  return Math.max(0, Math.min(MINUTES_PER_DAY, total));
}

/**
 * Computes smart pre-fill stats for Morning Check-In from yesterday's reconciled or simulated
 * ending state plus overnight sleep recovery and red-zone burnout carryover.
 */
export function computeSmartMorningBaseline(
  yesterdayLog: DailyLog | null,
  yesterdayBlocks: readonly TimeBlock[],
  todayBlocks: readonly TimeBlock[],
  config: FatigueConfig = DEFAULT_FATIGUE_CONFIG,
): SmartMorningBaseline {
  const sleepMinutes = estimateSleepMinutesForMorning(yesterdayBlocks, todayBlocks);

  let source: SmartMorningBaseline['source'] = 'fresh-default';
  let yesterdayEndingStats: StatLevels | null = null;

  if (
    yesterdayLog !== null &&
    yesterdayLog.deletedAt === null &&
    yesterdayLog.eveningReconciled &&
    yesterdayLog.endingStats !== null
  ) {
    source = 'yesterday-reconciled';
    yesterdayEndingStats = createStatLevels(yesterdayLog.endingStats);
  } else {
    const activeYesterday = yesterdayBlocks.filter(isLiveNonSkipped);
    if (activeYesterday.length > 0) {
      source = 'yesterday-simulated';
      const baseMorning =
        yesterdayLog !== null && yesterdayLog.deletedAt === null
          ? yesterdayLog.morningStats
          : createStatLevels(100);
      yesterdayEndingStats = simulateDayStats(baseMorning, activeYesterday, config).endingStats;
    }
  }

  if (yesterdayEndingStats === null) {
    return {
      suggestedStats: createStatLevels(100),
      sleepMinutes,
      source: 'fresh-default',
      redZoneCarriedMuscles: [],
      yesterdayEndingStats: null,
    };
  }

  const suggestedStats = computeMorningCarryover(yesterdayEndingStats, sleepMinutes, config);
  const redZoneCarriedMuscles = MUSCLE_GROUPS.filter(
    (muscle) => yesterdayEndingStats[muscle] < config.redZoneThreshold,
  );

  return {
    suggestedStats,
    sleepMinutes,
    source,
    redZoneCarriedMuscles,
    yesterdayEndingStats,
  };
}

function computeChunkDuration(remainingMinutes: number, size: TaskSize): number {
  const target = TASK_SIZE_TARGET_MINUTES[size];
  const bounded = Math.min(remainingMinutes, target);
  let chunk = Math.max(15, Math.floor(bounded / 15) * 15);
  if (chunk > remainingMinutes) {
    chunk = remainingMinutes;
  }
  if (remainingMinutes - chunk < 15) {
    chunk = remainingMinutes;
  }
  return chunk;
}

function pickBestChunkedSuggestion(
  remainingTasks: readonly Task[],
  projects: readonly Project[],
  accumulatedBlocks: readonly TimeBlock[],
  blocksHistory: readonly TimeBlock[],
  morningStats: StatLevels,
  cursor: number,
  windowEnd: number,
  todayDate: string,
  nowIso: string,
  config: FatigueConfig,
): { suggestion: RankedTaskSuggestion; chunkMinutes: number } | null {
  const remainingWindow = windowEnd - cursor;
  if (remainingWindow < 15 || remainingTasks.length === 0) {
    return null;
  }

  // Group candidates by their actual chunk duration (at most 3 size buckets) so each task
  // is scored against its true S/M/L duration rather than an oversized multi-hour gap.
  const tasksByDuration = new Map<number, Task[]>();
  for (const task of remainingTasks) {
    const chunk = computeChunkDuration(remainingWindow, task.size);
    const bucket = tasksByDuration.get(chunk);
    if (bucket) {
      bucket.push(task);
    } else {
      tasksByDuration.set(chunk, [task]);
    }
  }

  let best: { suggestion: RankedTaskSuggestion; chunkMinutes: number } | null = null;
  for (const [chunkMinutes, bucketTasks] of tasksByDuration.entries()) {
    const ranked = rankTasksForGap({
      tasks: bucketTasks,
      projects,
      todayBlocks: accumulatedBlocks,
      blocksHistory,
      morningStats,
      gapStartMinute: cursor,
      gapEndMinute: cursor + chunkMinutes,
      nowIso,
      todayDate,
      config,
    });
    const top = ranked[0];
    if (!top) continue;
    if (
      best === null ||
      top.score > best.suggestion.score ||
      (top.score === best.suggestion.score &&
        top.task.id.localeCompare(best.suggestion.task.id) < 0)
    ) {
      best = { suggestion: top, chunkMinutes };
    }
  }

  return best;
}

function planTasksIntoWindows(
  windows: readonly TimeInterval[],
  baseBlocks: readonly TimeBlock[],
  originalBlocks: readonly TimeBlock[],
  context: AutoFillContext,
  config: FatigueConfig,
): AutoFillResult {
  const eligibleTasks = getEligibleTasks(
    context.projects,
    context.tasks,
    context.blocksHistory,
    context.todayDate,
  );

  // Never schedule a task twice on the same day if already present in a kept block.
  const usedTaskIds = new Set<string>();
  for (const block of baseBlocks) {
    if (isLiveNonSkipped(block) && block.taskId !== null) {
      usedTaskIds.add(block.taskId);
    }
  }

  const accumulatedBlocks: TimeBlock[] = baseBlocks.filter(isLiveNonSkipped);
  const proposals: ProposedBlock[] = [];
  const unfilledGaps: TimeInterval[] = [];
  let draftSeq = 1;

  for (const win of windows) {
    let cursor = win.startMinute;
    while (win.endMinute - cursor >= 15) {
      const remainingTasks = eligibleTasks.filter((t) => !usedTaskIds.has(t.id));
      const picked = pickBestChunkedSuggestion(
        remainingTasks,
        context.projects,
        accumulatedBlocks,
        context.blocksHistory,
        context.morningStats,
        cursor,
        win.endMinute,
        context.todayDate,
        context.nowIso,
        config,
      );
      if (!picked) {
        break;
      }

      const { suggestion, chunkMinutes } = picked;
      const endMinute = cursor + chunkMinutes;
      const role: BlockRole = suggestion.project.kind === 'recurring' ? 'routine' : 'project';
      const draftId = `draft-${context.todayDate}-${draftSeq++}-${suggestion.task.id}`;

      const proposal: ProposedBlock = {
        draftId,
        date: context.todayDate,
        label: suggestion.task.title,
        role,
        strictness: 'flexible',
        startMinute: cursor,
        endMinute,
        taskId: suggestion.task.id,
        projectId: suggestion.project.id,
        projectTitle: suggestion.project.title,
        taskSize: suggestion.task.size,
        statProfile: { ...suggestion.task.statProfile },
        score: suggestion.score,
        breakdown: { ...suggestion.breakdown },
        contextSwitchedMuscles: [...suggestion.contextSwitchedMuscles],
      };

      proposals.push(proposal);
      accumulatedBlocks.push({
        id: draftId,
        date: proposal.date,
        label: proposal.label,
        role: proposal.role,
        strictness: proposal.strictness,
        startMinute: proposal.startMinute,
        endMinute: proposal.endMinute,
        status: 'planned',
        taskId: proposal.taskId,
        projectId: proposal.projectId,
        statProfile: { ...proposal.statProfile },
        updatedAt: context.nowIso,
        deletedAt: null,
      });
      usedTaskIds.add(suggestion.task.id);
      cursor = endMinute;
    }

    if (win.endMinute - cursor >= 15) {
      unfilledGaps.push({ startMinute: cursor, endMinute: win.endMinute });
    }
  }

  const baselineEndStats = simulateDayStats(
    context.morningStats,
    originalBlocks.filter(isLiveNonSkipped),
    config,
  ).endingStats;

  const projectedEndStats = simulateDayStats(
    context.morningStats,
    accumulatedBlocks,
    config,
  ).endingStats;

  return {
    proposals,
    baselineEndStats,
    projectedEndStats,
    unfilledGaps,
  };
}

/**
 * Sequentially ranks and chunks eligible tasks (S=30m, M=60m, L=120m) across all open
 * windows of `todayDate`, evolving fatigue and context-switching state after each placement.
 */
export function autoFillOpenGaps(context: AutoFillContext): AutoFillResult {
  const config = context.config ?? DEFAULT_FATIGUE_CONFIG;
  const openGaps = findOpenGaps(context.todayBlocks, {
    minGapMinutes: 15,
    previousDayBlocks: context.previousDayBlocks,
  });

  return planTasksIntoWindows(openGaps, context.todayBlocks, context.todayBlocks, context, config);
}

function isBlockLockedForReplan(block: TimeBlock, currentMinute: number): boolean {
  if (block.status === 'done') {
    return true;
  }
  if (block.strictness === 'fixed') {
    return true;
  }
  // Today's blocks (including overnight blocks starting tonight) are locked once currentMinute
  // has passed their start time.
  return block.startMinute < currentMinute;
}

/**
 * Mid-day on-the-fly replanner anchored at `currentMinute`.
 * Rounds the replanning anchor UP to the next 15-minute boundary (never into the past),
 * and strictly locks all completed (`done`), `fixed`, and already-started (`startMinute < currentMinute`) blocks.
 * When `includeFlexible` is true, opens future `planned` + `flexible` slots for re-ranking.
 */
export function replanRestOfDay(context: ReplanContext): ReplanResult {
  const config = context.config ?? DEFAULT_FATIGUE_CONFIG;
  const clampedMinute = Math.max(0, Math.min(MINUTES_PER_DAY, Math.round(context.currentMinute)));
  const anchorMinute = Math.min(MINUTES_PER_DAY, Math.ceil(clampedMinute / 15) * 15);
  const currentStats = computeCurrentStatsAtMinute(
    context.morningStats,
    context.todayBlocks,
    clampedMinute,
    config,
  );

  const liveActiveBlocks = context.todayBlocks.filter(isLiveNonSkipped);
  const keptBlocks: TimeBlock[] = [];
  const replacedBlockIds: string[] = [];

  for (const block of liveActiveBlocks) {
    const locked = isBlockLockedForReplan(block, clampedMinute);
    if (!locked && context.includeFlexible) {
      replacedBlockIds.push(block.id);
    } else {
      keptBlocks.push(block);
    }
  }

  if (anchorMinute >= MINUTES_PER_DAY - 14) {
    const baselineEndStats = simulateDayStats(
      context.morningStats,
      liveActiveBlocks,
      config,
    ).endingStats;
    return {
      anchorMinute,
      currentStats,
      baselineEndStats,
      projectedEndStats: baselineEndStats,
      keptBlocks,
      replacedBlockIds: [],
      proposals: [],
      unfilledGaps: [],
    };
  }

  const rawGaps = findOpenGaps(keptBlocks, {
    minGapMinutes: 15,
    previousDayBlocks: context.previousDayBlocks,
  });

  const futureWindows: TimeInterval[] = [];
  for (const gap of rawGaps) {
    const startMinute = Math.max(anchorMinute, gap.startMinute);
    if (gap.endMinute - startMinute >= 15) {
      futureWindows.push({ startMinute, endMinute: gap.endMinute });
    }
  }

  const planned = planTasksIntoWindows(
    futureWindows,
    keptBlocks,
    liveActiveBlocks,
    context,
    config,
  );

  return {
    ...planned,
    anchorMinute,
    currentStats,
    keptBlocks,
    replacedBlockIds,
  };
}
