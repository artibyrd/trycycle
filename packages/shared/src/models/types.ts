export type MuscleGroup = 'analytical' | 'creative' | 'executive' | 'physical' | 'social';

export const MUSCLE_GROUPS: readonly MuscleGroup[] = [
  'analytical',
  'creative',
  'executive',
  'physical',
  'social',
] as const;

/** Full display labels for the 5 cognitive/physical muscle groups. */
export const MUSCLE_LABELS: Record<MuscleGroup, string> = {
  analytical: 'Analytical',
  creative: 'Creative',
  executive: 'Executive',
  physical: 'Physical',
  social: 'Social',
};

/** Compact labels for tight spaces (dialogs, stat chips), avoiding awkward truncation. */
export const MUSCLE_SHORT_LABELS: Record<MuscleGroup, string> = {
  analytical: 'Anlyt',
  creative: 'Creat',
  executive: 'Exec',
  physical: 'Phys',
  social: 'Soc',
};

/** Per-hour drain (-3..0) or refresh (0..+3) vector across all 5 muscle groups. */
export type StatVector = Record<MuscleGroup, number>;

/** Current stat health levels, clamped to [0, 100]. */
export type StatLevels = Record<MuscleGroup, number>;

export type ProjectKind = 'project' | 'recurring';
export type ProjectStatus = 'active' | 'paused' | 'backlog' | 'done';
export type TaskSize = 'S' | 'M' | 'L';
export type RecurrenceCadence = 'daily' | 'weekly' | 'custom';
export type BlockRole = 'blocked' | 'routine' | 'project' | 'rest';
export type Strictness = 'fixed' | 'flexible';
export type BlockStatus = 'planned' | 'done' | 'skipped';

export interface SyncableRecord {
  id: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface Project extends SyncableRecord {
  kind: ProjectKind;
  status: ProjectStatus;
  title: string;
  description: string;
  createdAt: string;
}

export interface Task extends SyncableRecord {
  projectId: string;
  title: string;
  notes: string;
  leftOffNote: string;
  size: TaskSize;
  statProfile: StatVector;
  prerequisites: string[];
  /**
   * For kind === 'project': permanent completion.
   * For kind === 'recurring': stays false unless retired; per-day completion lives on TimeBlock.status.
   */
  done: boolean;
  recurrenceCadence: RecurrenceCadence | null;
  customCadenceDays: number | null;
  createdAt: string;
}

export interface TemplateSlot {
  id: string;
  label: string;
  role: BlockRole;
  strictness: Strictness;
  /** Minute of day [0..1439]. When endMinute < startMinute, block crosses midnight. */
  startMinute: number;
  endMinute: number;
  taskId: string | null;
  projectId: string | null;
  statProfile: StatVector;
}

export interface DayTemplate extends SyncableRecord {
  name: string;
  /** Default assigned weekdays (0=Sun..6=Sat). */
  weekdays: number[];
  slots: TemplateSlot[];
}

export interface DailyLog extends SyncableRecord {
  /** Calendar date YYYY-MM-DD (also unique per user). */
  date: string;
  templateId: string | null;
  isTemplateOverride: boolean;
  morningStats: StatLevels;
  morningCheckedIn: boolean;
  eveningReconciled: boolean;
  endingStats: StatLevels | null;
  morningPlanSnapshot: TimeBlock[] | null;
}

export interface TimeBlock extends SyncableRecord {
  date: string; // YYYY-MM-DD
  label: string;
  role: BlockRole;
  strictness: Strictness;
  startMinute: number; // 0..1439
  endMinute: number; // 0..1440 (endMinute < startMinute means overnight wrap)
  status: BlockStatus;
  taskId: string | null;
  projectId: string | null;
  statProfile: StatVector;
}

export function createStatVector(partial: Partial<StatVector> = {}): StatVector {
  return {
    analytical: partial.analytical ?? 0,
    creative: partial.creative ?? 0,
    executive: partial.executive ?? 0,
    physical: partial.physical ?? 0,
    social: partial.social ?? 0,
  };
}

export function clampStatLevel(value: number): number {
  if (Number.isNaN(value)) {
    return 0;
  }
  return Math.max(0, Math.min(100, value));
}

export function createStatLevels(defaultOrPartial: number | Partial<StatLevels> = 100): StatLevels {
  if (typeof defaultOrPartial === 'number') {
    const level = clampStatLevel(defaultOrPartial);
    return {
      analytical: level,
      creative: level,
      executive: level,
      physical: level,
      social: level,
    };
  }
  return {
    analytical: clampStatLevel(defaultOrPartial.analytical ?? 100),
    creative: clampStatLevel(defaultOrPartial.creative ?? 100),
    executive: clampStatLevel(defaultOrPartial.executive ?? 100),
    physical: clampStatLevel(defaultOrPartial.physical ?? 100),
    social: clampStatLevel(defaultOrPartial.social ?? 100),
  };
}

/**
 * Returns the primary muscle group for an activity's StatVector:
 * favors the most draining muscle (most negative), or if non-draining,
 * the most restorative muscle (most positive). Ties break in MUSCLE_GROUPS order.
 */
export function getPrimaryMuscle(statProfile: StatVector): MuscleGroup {
  let minMuscle: MuscleGroup = MUSCLE_GROUPS[0] ?? 'analytical';
  let minValue = statProfile[minMuscle];

  for (const muscle of MUSCLE_GROUPS) {
    if (statProfile[muscle] < minValue) {
      minValue = statProfile[muscle];
      minMuscle = muscle;
    }
  }

  if (minValue < 0) {
    return minMuscle;
  }

  let maxMuscle: MuscleGroup = MUSCLE_GROUPS[0] ?? 'analytical';
  let maxValue = statProfile[maxMuscle];
  for (const muscle of MUSCLE_GROUPS) {
    if (statProfile[muscle] > maxValue) {
      maxValue = statProfile[muscle];
      maxMuscle = muscle;
    }
  }
  return maxMuscle;
}
