import {
  MUSCLE_GROUPS,
  type MuscleGroup,
  type Project,
  type StatLevels,
  type Task,
  type TimeBlock,
  getPrimaryMuscle,
} from '../models/types';
import { durationMinutes } from '../time/intervals';
import { DEFAULT_FATIGUE_CONFIG, type FatigueConfig } from './config';
import { simulateDayStats } from './simulator';

export interface RankTasksContext {
  /** Candidate tasks (typically from getEligibleTasks). */
  tasks: readonly Task[];
  projects: readonly Project[];
  /** Today's planned/done/skipped TimeBlocks. */
  todayBlocks: readonly TimeBlock[];
  /** Historical TimeBlocks across past days for Context-Saving Bonus & project staleness. */
  blocksHistory: readonly TimeBlock[];
  /** Morning baseline stats for today. */
  morningStats: StatLevels;
  gapStartMinute: number;
  gapEndMinute: number;
  /** Explicit current timestamp (ISO-8601 UTC) for deterministic decay and staleness calculations. */
  nowIso: string;
  /** Optional YYYY-MM-DD override for candidate block date (defaults to nowIso.slice(0, 10)). */
  todayDate?: string;
  config?: FatigueConfig;
}

export interface TaskScoreBreakdown {
  statHeadroomFit: number;
  contextSwitchPenalty: number;
  contextSavingBonus: number;
  sizeFit: number;
  stalenessBoost: number;
  total: number;
}

export interface RankedTaskSuggestion {
  task: Task;
  project: Project;
  score: number;
  breakdown: TaskScoreBreakdown;
  projectedStatsAfterTask: StatLevels;
  projectedEndStats: StatLevels;
  contextSwitchedMuscles: MuscleGroup[];
}

function getBlockEndUtcMs(block: TimeBlock): number {
  const dayStartMs = Date.parse(`${block.date}T00:00:00.000Z`);
  if (Number.isNaN(dayStartMs)) {
    return NaN;
  }
  const endOffsetMinutes =
    block.endMinute < block.startMinute ? 1440 + block.endMinute : block.endMinute;
  return dayStartMs + endOffsetMinutes * 60_000;
}

function computeStatHeadroomFit(
  task: Task,
  statsBefore: StatLevels,
  statsAfter: StatLevels,
  config: FatigueConfig,
): number {
  let score = 0;

  for (const muscle of MUSCLE_GROUPS) {
    const rate = task.statProfile[muscle];
    const before = statsBefore[muscle];
    const after = statsAfter[muscle];

    if (rate < 0) {
      const intensity = Math.abs(rate);

      if (before >= 50) {
        score += ((before - 50) / 50) * intensity * 8;
      } else {
        score += ((before - 50) / 50) * intensity * 12;
      }

      if (before < config.redZoneThreshold) {
        score -= 25 * intensity;
      }

      if (after < config.redZoneThreshold) {
        score -= (config.redZoneThreshold - after) * 2 * intensity;
      }
    } else if (rate > 0) {
      if (before < 75) {
        score += ((75 - before) / 75) * rate * 18;
      }
    }
  }

  return score;
}

function computeSizeFit(task: Task, gapMinutes: number, config: FatigueConfig): number {
  const [minPref, maxPref] = config.sizePreferredMinutes[task.size];
  if (gapMinutes >= minPref && gapMinutes <= maxPref) {
    return 10;
  }
  const distance = gapMinutes < minPref ? minPref - gapMinutes : gapMinutes - maxPref;
  return Math.max(-15, 10 - distance / 10);
}

function computeContextSavingBonus(
  task: Task,
  statsBefore: StatLevels,
  blocksHistory: readonly TimeBlock[],
  nowMs: number,
  config: FatigueConfig,
): number {
  if (task.done) {
    return 0;
  }

  const primaryMuscle = getPrimaryMuscle(task.statProfile);
  if (statsBefore[primaryMuscle] <= config.contextSavingRecoveryThreshold) {
    return 0;
  }

  let latestEndMs = -Infinity;
  for (const block of blocksHistory) {
    if (block.deletedAt !== null || block.status !== 'done' || block.taskId !== task.id) {
      continue;
    }
    const endMs = getBlockEndUtcMs(block);
    if (!Number.isNaN(endMs) && endMs <= nowMs && endMs > latestEndMs) {
      latestEndMs = endMs;
    }
  }

  if (!Number.isFinite(latestEndMs)) {
    return 0;
  }

  const hoursSinceWorked = Math.max(0, (nowMs - latestEndMs) / 3_600_000);
  const decayFactor = Math.pow(0.5, hoursSinceWorked / config.contextSavingHalfLifeHours);
  return config.contextSavingBonusMax * decayFactor;
}

function computeStalenessBoost(
  project: Project,
  blocksHistory: readonly TimeBlock[],
  nowMs: number,
): number {
  let latestTouchedMs = Date.parse(project.createdAt);
  if (Number.isNaN(latestTouchedMs)) {
    latestTouchedMs = nowMs;
  }

  for (const block of blocksHistory) {
    if (block.deletedAt !== null || block.status !== 'done' || block.projectId !== project.id) {
      continue;
    }
    const endMs = getBlockEndUtcMs(block);
    if (!Number.isNaN(endMs) && endMs <= nowMs && endMs > latestTouchedMs) {
      latestTouchedMs = endMs;
    }
  }

  const daysNeglected = Math.max(0, (nowMs - latestTouchedMs) / 86_400_000);
  return Math.min(8, daysNeglected * 1.2);
}

/**
 * Ranks candidate tasks for a specific open time gap [gapStartMinute, gapEndMinute]
 * using the dual-force RPG fatigue model:
 *  1. Stat Headroom Fit
 *  2. Context-Switching Tax penalty
 *  3. Decaying Context-Saving Bonus
 *  4. Size Fit & gentle Project Staleness boost
 */
export function rankTasksForGap(context: RankTasksContext): RankedTaskSuggestion[] {
  const config = context.config ?? DEFAULT_FATIGUE_CONFIG;
  const gapMinutes = durationMinutes(context.gapStartMinute, context.gapEndMinute);
  if (gapMinutes <= 0) {
    return [];
  }

  const nowMs = Date.parse(context.nowIso);
  if (Number.isNaN(nowMs)) {
    throw new Error(`Invalid nowIso timestamp: ${context.nowIso}`);
  }
  const todayDate = context.todayDate ?? context.nowIso.slice(0, 10);

  const activeProjects = new Map<string, Project>();
  for (const project of context.projects) {
    if (project.deletedAt === null && project.status === 'active') {
      activeProjects.set(project.id, project);
    }
  }

  const activeTodayBlocks = context.todayBlocks.filter(
    (b) => b.deletedAt === null && b.status !== 'skipped',
  );
  const blocksBeforeGap = activeTodayBlocks.filter((b) => b.startMinute < context.gapStartMinute);

  const simBeforeGap = simulateDayStats(context.morningStats, blocksBeforeGap, config);
  const statsBeforeGap = simBeforeGap.endingStats;

  const suggestions: RankedTaskSuggestion[] = [];

  for (const task of context.tasks) {
    if (task.deletedAt !== null || task.done) {
      continue;
    }
    const project = activeProjects.get(task.projectId);
    if (!project) {
      continue;
    }

    const candidateId = `__candidate_${task.id}`;
    const candidateBlock: TimeBlock = {
      id: candidateId,
      date: todayDate,
      label: task.title,
      role: project.kind === 'recurring' ? 'routine' : 'project',
      strictness: 'flexible',
      startMinute: context.gapStartMinute,
      endMinute: context.gapEndMinute,
      status: 'planned',
      taskId: task.id,
      projectId: project.id,
      statProfile: task.statProfile,
      updatedAt: context.nowIso,
      deletedAt: null,
    };

    const simUpToGapEnd = simulateDayStats(
      context.morningStats,
      [...blocksBeforeGap, candidateBlock],
      config,
    );
    const candidateCheckpoint = simUpToGapEnd.checkpoints.find((cp) => cp.blockId === candidateId);
    const contextSwitchedMuscles = candidateCheckpoint?.contextSwitchedMuscles ?? [];
    const projectedStatsAfterTask = simUpToGapEnd.endingStats;

    const simFullDay = simulateDayStats(
      context.morningStats,
      [...activeTodayBlocks, candidateBlock],
      config,
    );
    const projectedEndStats = simFullDay.endingStats;

    const statHeadroomFit = computeStatHeadroomFit(
      task,
      statsBeforeGap,
      projectedStatsAfterTask,
      config,
    );

    let contextSwitchPenalty = 0;
    for (const muscle of contextSwitchedMuscles) {
      contextSwitchPenalty -= 20 * Math.abs(task.statProfile[muscle]);
    }

    const contextSavingBonus = computeContextSavingBonus(
      task,
      statsBeforeGap,
      context.blocksHistory,
      nowMs,
      config,
    );

    const sizeFit = computeSizeFit(task, gapMinutes, config);
    const stalenessBoost = computeStalenessBoost(project, context.blocksHistory, nowMs);

    const total =
      statHeadroomFit + contextSwitchPenalty + contextSavingBonus + sizeFit + stalenessBoost;

    suggestions.push({
      task,
      project,
      score: Number(total.toFixed(4)),
      breakdown: {
        statHeadroomFit: Number(statHeadroomFit.toFixed(4)),
        contextSwitchPenalty: Number(contextSwitchPenalty.toFixed(4)),
        contextSavingBonus: Number(contextSavingBonus.toFixed(4)),
        sizeFit: Number(sizeFit.toFixed(4)),
        stalenessBoost: Number(stalenessBoost.toFixed(4)),
        total: Number(total.toFixed(4)),
      },
      projectedStatsAfterTask,
      projectedEndStats,
      contextSwitchedMuscles,
    });
  }

  suggestions.sort((a, b) => b.score - a.score || a.task.id.localeCompare(b.task.id));
  return suggestions;
}
