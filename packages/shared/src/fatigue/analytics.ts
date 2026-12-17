import {
  getPrimaryMuscle,
  type MuscleGroup,
  type Project,
  type StatLevels,
  type Task,
  type TimeBlock,
} from '../models/types';
import { addDaysToIsoDate } from '../schedule/rings';
import { getEligibleTasks } from '../tasks/dag';
import { MINUTES_PER_DAY } from '../time/intervals';
import { DEFAULT_FATIGUE_CONFIG, type FatigueConfig } from './config';
import { simulateDayStats } from './simulator';

export interface RoutineAdherenceSummary {
  fixedDone: number;
  fixedPlanned: number;
  fixedSkipped: number;
  fixedTotal: number;
  fixedRatePct: number | null;
  flexibleDone: number;
  flexiblePlanned: number;
  flexibleSkipped: number;
  flexibleTotal: number;
  rolling7DayFixedDone: number;
  rolling7DayFixedTotal: number;
  rolling7DayFixedPct: number | null;
}

export interface WarmTaskMomentumItem {
  task: Task;
  project: Project;
  primaryMuscle: MuscleGroup;
  hoursSinceWorked: number;
  bonusPoints: number;
  leftOffNote: string;
}

export interface NeglectedProjectItem {
  project: Project;
  daysSinceTouched: number;
  readyTaskCount: number;
  openTaskCount: number;
}

export interface ProjectMomentumSummary {
  warmTasks: WarmTaskMomentumItem[];
  neglectedProjects: NeglectedProjectItem[];
}

function getBlockEndUtcMs(block: TimeBlock): number {
  const dayStartMs = Date.parse(`${block.date}T00:00:00.000Z`);
  if (Number.isNaN(dayStartMs)) {
    return NaN;
  }
  const endOffsetMinutes =
    block.endMinute < block.startMinute ? MINUTES_PER_DAY + block.endMinute : block.endMinute;
  return dayStartMs + endOffsetMinutes * 60_000;
}

/**
 * Simulates current 5-stat health levels at `currentMinute` of the day:
 * includes every `done` block in full and prorates `planned` blocks up to `currentMinute`.
 */
export function computeCurrentStatsAtMinute(
  morningStats: StatLevels,
  blocks: readonly TimeBlock[],
  currentMinute: number,
  config: FatigueConfig = DEFAULT_FATIGUE_CONFIG,
): StatLevels {
  const clampedNow = Math.max(0, Math.min(MINUTES_PER_DAY, Math.round(currentMinute)));
  const elapsedBlocks: TimeBlock[] = [];

  for (const block of blocks) {
    if (block.deletedAt !== null || block.status === 'skipped') {
      continue;
    }
    if (block.status === 'done') {
      elapsedBlocks.push(block);
      continue;
    }

    // For an overnight block on today (e.g. tonight's sleep 23:00 -> 07:00), only [startMinute, 1440]
    // belongs to today; the post-midnight [0, endMinute] portion occurs tomorrow morning.
    const todayStart = block.startMinute;
    const todayEnd = block.endMinute < block.startMinute ? MINUTES_PER_DAY : block.endMinute;
    if (todayStart >= clampedNow || todayEnd <= todayStart) {
      continue;
    }
    const clippedEnd = Math.min(todayEnd, clampedNow);
    if (clippedEnd > todayStart) {
      elapsedBlocks.push({
        ...block,
        startMinute: todayStart,
        endMinute: clippedEnd,
      });
    }
  }

  return simulateDayStats(morningStats, elapsedBlocks, config).endingStats;
}

/**
 * Computes Routine Adherence metrics (`Fixed` anchors hit vs. `Flexible` slot statuses)
 * for `selectedDate` plus a rolling 7-day `Fixed` adherence ratio.
 * Returns `null` percentages when denominators are zero (fail-closed, never synthetic 100%).
 */
export function computeRoutineAdherence(
  todayBlocks: readonly TimeBlock[],
  blocksHistory: readonly TimeBlock[],
  selectedDate: string,
): RoutineAdherenceSummary {
  let fixedDone = 0;
  let fixedPlanned = 0;
  let fixedSkipped = 0;
  let flexibleDone = 0;
  let flexiblePlanned = 0;
  let flexibleSkipped = 0;

  for (const block of todayBlocks) {
    if (block.deletedAt !== null) {
      continue;
    }
    if (block.strictness === 'fixed') {
      if (block.status === 'done') fixedDone++;
      else if (block.status === 'skipped') fixedSkipped++;
      else fixedPlanned++;
    } else {
      if (block.status === 'done') flexibleDone++;
      else if (block.status === 'skipped') flexibleSkipped++;
      else flexiblePlanned++;
    }
  }

  const fixedTotal = fixedDone + fixedPlanned + fixedSkipped;
  const flexibleTotal = flexibleDone + flexiblePlanned + flexibleSkipped;
  const fixedRatePct = fixedTotal > 0 ? Math.round((fixedDone / fixedTotal) * 100) : null;

  const windowStart = addDaysToIsoDate(selectedDate, -6);
  let rolling7DayFixedDone = 0;
  let rolling7DayFixedTotal = 0;

  for (const block of blocksHistory) {
    if (
      block.deletedAt !== null ||
      block.strictness !== 'fixed' ||
      block.date < windowStart ||
      block.date > selectedDate
    ) {
      continue;
    }
    rolling7DayFixedTotal++;
    if (block.status === 'done') {
      rolling7DayFixedDone++;
    }
  }

  const rolling7DayFixedPct =
    rolling7DayFixedTotal > 0
      ? Math.round((rolling7DayFixedDone / rolling7DayFixedTotal) * 100)
      : null;

  return {
    fixedDone,
    fixedPlanned,
    fixedSkipped,
    fixedTotal,
    fixedRatePct,
    flexibleDone,
    flexiblePlanned,
    flexibleSkipped,
    flexibleTotal,
    rolling7DayFixedDone,
    rolling7DayFixedTotal,
    rolling7DayFixedPct,
  };
}

/**
 * Surfaces Active Project Momentum for the cockpit sidebar:
 * 1. Warm Tasks: unfinished eligible tasks with active decaying Context-Saving Bonus
 * 2. Neglected Active Projects: active one-off projects untouched for >= `neglectDays` (default 3)
 */
export function computeProjectMomentum(
  projects: readonly Project[],
  tasks: readonly Task[],
  blocksHistory: readonly TimeBlock[],
  currentStats: StatLevels,
  nowIso: string,
  config: FatigueConfig = DEFAULT_FATIGUE_CONFIG,
  neglectDays = 3,
): ProjectMomentumSummary {
  const nowMs = Date.parse(nowIso);
  if (Number.isNaN(nowMs)) {
    throw new Error(`Invalid nowIso timestamp: ${nowIso}`);
  }
  const todayDate = nowIso.slice(0, 10);

  const activeProjectsById = new Map<string, Project>();
  for (const project of projects) {
    if (project.deletedAt === null && project.status === 'active') {
      activeProjectsById.set(project.id, project);
    }
  }

  const eligibleTasks = getEligibleTasks(projects, tasks, blocksHistory, todayDate);
  const eligibleIds = new Set(eligibleTasks.map((t) => t.id));

  // Track latest done block timestamp per taskId and per projectId
  const latestTaskDoneMs = new Map<string, number>();
  const latestProjectDoneMs = new Map<string, number>();

  for (const block of blocksHistory) {
    if (block.deletedAt !== null || block.status !== 'done') {
      continue;
    }
    const endMs = getBlockEndUtcMs(block);
    if (Number.isNaN(endMs) || endMs > nowMs) {
      continue;
    }
    if (block.taskId !== null) {
      const prev = latestTaskDoneMs.get(block.taskId);
      if (prev === undefined || endMs > prev) {
        latestTaskDoneMs.set(block.taskId, endMs);
      }
    }
    if (block.projectId !== null) {
      const prevProj = latestProjectDoneMs.get(block.projectId);
      if (prevProj === undefined || endMs > prevProj) {
        latestProjectDoneMs.set(block.projectId, endMs);
      }
    }
  }

  const warmTasks: WarmTaskMomentumItem[] = [];
  for (const task of eligibleTasks) {
    if (task.done) continue;
    const project = activeProjectsById.get(task.projectId);
    if (!project) continue;

    const primaryMuscle = getPrimaryMuscle(task.statProfile);
    if (currentStats[primaryMuscle] <= config.contextSavingRecoveryThreshold) {
      continue;
    }

    const lastEndMs = latestTaskDoneMs.get(task.id);
    if (lastEndMs === undefined) continue;

    const hoursSinceWorked = Math.max(0, (nowMs - lastEndMs) / 3_600_000);
    const decay = Math.pow(0.5, hoursSinceWorked / config.contextSavingHalfLifeHours);
    const bonusPoints = Number((config.contextSavingBonusMax * decay).toFixed(1));
    if (bonusPoints < 1) continue;

    warmTasks.push({
      task,
      project,
      primaryMuscle,
      hoursSinceWorked: Number(hoursSinceWorked.toFixed(1)),
      bonusPoints,
      leftOffNote: task.leftOffNote,
    });
  }

  warmTasks.sort((a, b) => b.bonusPoints - a.bonusPoints || a.task.id.localeCompare(b.task.id));

  const neglectedProjects: NeglectedProjectItem[] = [];
  for (const project of activeProjectsById.values()) {
    if (project.kind !== 'project') continue;

    const createdMs = Date.parse(project.createdAt);
    let lastTouchedMs = Number.isNaN(createdMs) ? nowMs : createdMs;
    const doneMs = latestProjectDoneMs.get(project.id);
    if (doneMs !== undefined && doneMs > lastTouchedMs) {
      lastTouchedMs = doneMs;
    }

    const daysSinceTouched = Math.floor(Math.max(0, (nowMs - lastTouchedMs) / 86_400_000));
    if (daysSinceTouched < neglectDays) continue;

    let openTaskCount = 0;
    let readyTaskCount = 0;
    for (const task of tasks) {
      if (task.deletedAt !== null || task.projectId !== project.id || task.done) {
        continue;
      }
      openTaskCount++;
      if (eligibleIds.has(task.id)) {
        readyTaskCount++;
      }
    }

    neglectedProjects.push({
      project,
      daysSinceTouched,
      readyTaskCount,
      openTaskCount,
    });
  }

  neglectedProjects.sort(
    (a, b) =>
      b.daysSinceTouched - a.daysSinceTouched || a.project.title.localeCompare(b.project.title),
  );

  return {
    warmTasks,
    neglectedProjects,
  };
}
