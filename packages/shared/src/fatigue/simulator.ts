import {
  MUSCLE_GROUPS,
  type MuscleGroup,
  type StatLevels,
  type TimeBlock,
  clampStatLevel,
} from '../models/types';
import { durationMinutes } from '../time/intervals';
import { DEFAULT_FATIGUE_CONFIG, type FatigueConfig } from './config';

export interface SimulationCheckpoint {
  blockId: string;
  label: string;
  startMinute: number;
  endMinute: number;
  durationMinutes: number;
  statsBefore: StatLevels;
  statsAfter: StatLevels;
  contextSwitchedMuscles: MuscleGroup[];
}

export interface DaySimulationResult {
  startingStats: StatLevels;
  endingStats: StatLevels;
  checkpoints: SimulationCheckpoint[];
  contextSwitchCount: number;
}

function getWorkContextKey(block: TimeBlock): string {
  if (block.projectId !== null) {
    return `project:${block.projectId}`;
  }
  return `${block.role}:${block.label}`;
}

function cloneStats(stats: StatLevels): StatLevels {
  return {
    analytical: clampStatLevel(stats.analytical),
    creative: clampStatLevel(stats.creative),
    executive: clampStatLevel(stats.executive),
    physical: clampStatLevel(stats.physical),
    social: clampStatLevel(stats.social),
  };
}

/**
 * Simulates 5-stat progression across a day's TimeBlocks.
 * Ignores soft-deleted and skipped blocks.
 * Applies Context-Switching Tax whenever consecutive non-rest blocks from distinct
 * projects (or blocked -> project) drain the same muscle group.
 */
export function simulateDayStats(
  morningStats: StatLevels,
  blocks: readonly TimeBlock[],
  config: FatigueConfig = DEFAULT_FATIGUE_CONFIG,
): DaySimulationResult {
  const startingStats = cloneStats(morningStats);
  let currentStats = cloneStats(morningStats);

  const activeBlocks = blocks
    .filter((b) => b.deletedAt === null && b.status !== 'skipped')
    .slice()
    .sort((a, b) => a.startMinute - b.startMinute || a.endMinute - b.endMinute);

  const checkpoints: SimulationCheckpoint[] = [];
  let lastWorkBlock: TimeBlock | null = null;
  let contextSwitchCount = 0;

  for (const block of activeBlocks) {
    const mins = durationMinutes(block.startMinute, block.endMinute);
    const hours = mins / 60;
    const statsBefore = cloneStats(currentStats);
    const statsAfter = cloneStats(currentStats);
    const contextSwitchedMuscles: MuscleGroup[] = [];

    const isRest = block.role === 'rest';
    const currentContextKey = getWorkContextKey(block);
    const prevContextKey = lastWorkBlock ? getWorkContextKey(lastWorkBlock) : null;
    const hasDistinctPrevWork =
      !isRest && prevContextKey !== null && currentContextKey !== prevContextKey;

    if (hours > 0) {
      for (const muscle of MUSCLE_GROUPS) {
        const baseRate = block.statProfile[muscle];
        let effectiveRate = baseRate;

        if (
          hasDistinctPrevWork &&
          lastWorkBlock !== null &&
          baseRate < 0 &&
          lastWorkBlock.statProfile[muscle] < 0
        ) {
          effectiveRate = baseRate * config.contextSwitchTaxMultiplier;
          contextSwitchedMuscles.push(muscle);
        }

        const delta = effectiveRate * hours * config.pointsPerHourPerUnit;
        statsAfter[muscle] = clampStatLevel(statsBefore[muscle] + delta);
      }
    }

    if (contextSwitchedMuscles.length > 0) {
      contextSwitchCount += 1;
    }

    if (!isRest) {
      lastWorkBlock = block;
    }

    currentStats = statsAfter;
    checkpoints.push({
      blockId: block.id,
      label: block.label,
      startMinute: block.startMinute,
      endMinute: block.endMinute,
      durationMinutes: mins,
      statsBefore,
      statsAfter,
      contextSwitchedMuscles,
    });
  }

  return {
    startingStats,
    endingStats: cloneStats(currentStats),
    checkpoints,
    contextSwitchCount,
  };
}

/**
 * Computes smart pre-fill stats for the next morning's check-in from yesterday's
 * ending stats and sleep duration. Applies overnight base + sleep recovery while
 * carrying over a fraction of any red-zone burnout deficit.
 */
export function computeMorningCarryover(
  yesterdayEndingStats: StatLevels,
  sleepMinutes: number,
  config: FatigueConfig = DEFAULT_FATIGUE_CONFIG,
): StatLevels {
  const safeSleepHours = Math.max(0, sleepMinutes) / 60;
  const totalRecovery = config.overnightBaseRecovery + safeSleepHours * config.sleepRecoveryPerHour;

  const result = cloneStats(yesterdayEndingStats);
  for (const muscle of MUSCLE_GROUPS) {
    const ending = clampStatLevel(yesterdayEndingStats[muscle]);
    const redZoneDeficit = Math.max(0, config.redZoneThreshold - ending);
    const carryoverPenalty = redZoneDeficit * config.redZoneCarryoverRatio;
    const nextValue = ending + totalRecovery - carryoverPenalty;
    result[muscle] = Math.round(clampStatLevel(nextValue));
  }

  return result;
}
