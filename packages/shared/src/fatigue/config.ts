import { type TaskSize } from '../models/types';

export interface FatigueConfig {
  /** Stat points changed per hour per 1 unit of StatVector rate (e.g. -3 * 8 = -24 pts/hr). */
  pointsPerHourPerUnit: number;
  /** Stat level below which a muscle enters the red zone (burnout penalty & carryover). */
  redZoneThreshold: number;
  /** Unconditional overnight base recovery points applied to each muscle group. */
  overnightBaseRecovery: number;
  /** Additional overnight recovery points per hour of logged sleep. */
  sleepRecoveryPerHour: number;
  /** Fraction [0..1] of red-zone deficit carried over as a next-morning penalty. */
  redZoneCarryoverRatio: number;
  /** Drain multiplier on overlapping negative muscles when switching projects/blocked->project. */
  contextSwitchTaxMultiplier: number;
  /** Maximum Context-Saving Bonus score points for returning to a warm unfinished task. */
  contextSavingBonusMax: number;
  /** Half-life in hours for exponential decay of the Context-Saving Bonus. */
  contextSavingHalfLifeHours: number;
  /** Minimum primary-muscle level required before Context-Saving Bonus activates. */
  contextSavingRecoveryThreshold: number;
  /** Preferred duration ranges [min, max] in minutes for S / M / L tasks. */
  sizePreferredMinutes: Record<TaskSize, readonly [number, number]>;
}

export const DEFAULT_FATIGUE_CONFIG: FatigueConfig = {
  pointsPerHourPerUnit: 8,
  redZoneThreshold: 25,
  overnightBaseRecovery: 45,
  sleepRecoveryPerHour: 4,
  redZoneCarryoverRatio: 0.35,
  contextSwitchTaxMultiplier: 1.35,
  contextSavingBonusMax: 25,
  contextSavingHalfLifeHours: 48,
  contextSavingRecoveryThreshold: 50,
  sizePreferredMinutes: {
    S: [15, 45],
    M: [45, 90],
    L: [90, 180],
  },
};
