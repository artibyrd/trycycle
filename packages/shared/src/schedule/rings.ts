import type { ColorSwatch, MusclePalette } from '../models/palettes';
import {
  getPrimaryMuscle,
  type BlockRole,
  type DailyLog,
  type DayTemplate,
  type MuscleGroup,
  type TimeBlock,
} from '../models/types';
import {
  getWeekdayForIsoDate,
  resolveTemplateForDate,
  stampTemplateToBlocks,
} from '../templates/resolve';

export type DonutLens = 'hybrid' | 'role' | 'muscle';

export interface DonutLensOption {
  id: DonutLens;
  label: string;
  description: string;
}

export const DONUT_LENSES: readonly DonutLensOption[] = [
  {
    id: 'hybrid',
    label: 'Hybrid',
    description:
      'Hatched blocked commitments, soft rest, and primary muscle colors on active work.',
  },
  {
    id: 'role',
    label: 'Block Role',
    description: 'Color-codes blocks strictly by Blocked, Routine, Project, and Rest role.',
  },
  {
    id: 'muscle',
    label: 'Muscle / Fatigue',
    description: 'Shows primary cognitive/physical muscle group across every block on the clock.',
  },
] as const;

export interface BlockVisualStyle {
  fill: string;
  stroke: string;
  text: string;
  mutedBg: string;
  hatched: boolean;
  dashed: boolean;
  opacity: number;
  primaryMuscle: MuscleGroup;
  roleLabel: string;
}

const ROLE_LABELS: Record<BlockRole, string> = {
  blocked: 'Blocked',
  routine: 'Routine',
  project: 'Project',
  rest: 'Rest',
};

function swatchForRoleLens(role: BlockRole, palette: MusclePalette): ColorSwatch {
  switch (role) {
    case 'blocked':
      return palette.blocked;
    case 'project':
      return palette.muscles.analytical;
    case 'routine':
      return palette.muscles.executive;
    case 'rest':
      return palette.rest;
  }
}

/**
 * Resolves deterministic CVD-calibrated visual styling for a TimeBlock under
 * the active DonutLens ('hybrid' | 'role' | 'muscle') and MusclePalette.
 */
export function resolveBlockVisualStyle(
  block: Pick<TimeBlock, 'role' | 'strictness' | 'status' | 'statProfile'>,
  palette: MusclePalette,
  lens: DonutLens,
): BlockVisualStyle {
  const primaryMuscle = getPrimaryMuscle(block.statProfile);
  let swatch: ColorSwatch;
  let hatched = false;

  if (lens === 'role') {
    swatch = swatchForRoleLens(block.role, palette);
  } else if (lens === 'muscle') {
    swatch = palette.muscles[primaryMuscle];
  } else {
    // Hybrid lens
    if (block.role === 'blocked') {
      swatch = palette.blocked;
      hatched = true;
    } else if (block.role === 'rest') {
      swatch = palette.rest;
    } else {
      swatch = palette.muscles[primaryMuscle];
    }
  }

  let opacity = 0.88;
  if (block.status === 'skipped') {
    opacity = 0.28;
  } else if (block.status === 'done') {
    opacity = 0.96;
  } else if (lens === 'hybrid' && block.role === 'blocked') {
    opacity = 0.78;
  } else if (lens === 'hybrid' && block.role === 'rest') {
    opacity = 0.82;
  }

  return {
    fill: swatch.fill,
    stroke: swatch.stroke,
    text: swatch.text,
    mutedBg: swatch.mutedBg,
    hatched,
    dashed: block.strictness === 'flexible',
    opacity,
    primaryMuscle,
    roleLabel: ROLE_LABELS[block.role],
  };
}

export type ComparisonRingPreset =
  'yesterday' | 'last-same-weekday' | 'morning-plan' | 'template-baseline';

export interface ComparisonRingPresetMeta {
  id: ComparisonRingPreset;
  label: string;
  shortLabel: string;
}

export const COMPARISON_RING_PRESETS: readonly ComparisonRingPresetMeta[] = [
  { id: 'yesterday', label: 'Yesterday', shortLabel: 'Yesterday' },
  { id: 'last-same-weekday', label: 'Last Same Weekday', shortLabel: 'Last Week' },
  { id: 'morning-plan', label: 'Morning Plan', shortLabel: 'Morning Plan' },
  { id: 'template-baseline', label: 'Template Baseline', shortLabel: 'Template' },
] as const;

export interface ComparisonRingContext {
  timeBlocks: readonly TimeBlock[];
  dailyLogs: readonly DailyLog[];
  templates: readonly DayTemplate[];
}

export interface ResolvedComparisonRing {
  preset: ComparisonRingPreset;
  label: string;
  subtitle: string;
  blocks: TimeBlock[];
  emptyReason: string | null;
}

/**
 * Pure UTC calendar date shift for YYYY-MM-DD strings (leap-year & month-boundary safe).
 */
export function addDaysToIsoDate(dateStr: string, deltaDays: number): string {
  getWeekdayForIsoDate(dateStr); // validates strict YYYY-MM-DD
  const parts = dateStr.split('-');
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  const date = new Date(Date.UTC(year, month - 1, day + deltaDays));
  const y = String(date.getUTCFullYear()).padStart(4, '0');
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function findLatestDailyLogForDate(logs: readonly DailyLog[], dateStr: string): DailyLog | null {
  let best: DailyLog | null = null;
  for (const log of logs) {
    if (log.deletedAt !== null || log.date !== dateStr) {
      continue;
    }
    if (
      best === null ||
      log.updatedAt > best.updatedAt ||
      (log.updatedAt === best.updatedAt && log.id > best.id)
    ) {
      best = log;
    }
  }
  return best;
}

function activeBlocksForIsoDate(blocks: readonly TimeBlock[], dateStr: string): TimeBlock[] {
  return blocks
    .filter((b) => b.deletedAt === null && b.date === dateStr)
    .slice()
    .sort((a, b) => a.startMinute - b.startMinute || a.id.localeCompare(b.id));
}

/**
 * Resolves the TimeBlock dataset for an outer concentric comparison ring preset
 * relative to `selectedDate` (YYYY-MM-DD).
 */
export function resolveComparisonRing(
  preset: ComparisonRingPreset,
  selectedDate: string,
  context: ComparisonRingContext,
): ResolvedComparisonRing {
  getWeekdayForIsoDate(selectedDate);

  if (preset === 'yesterday') {
    const targetDate = addDaysToIsoDate(selectedDate, -1);
    const blocks = activeBlocksForIsoDate(context.timeBlocks, targetDate);
    return {
      preset,
      label: 'Yesterday',
      subtitle: targetDate,
      blocks,
      emptyReason: blocks.length === 0 ? `No blocks logged on ${targetDate}.` : null,
    };
  }

  if (preset === 'last-same-weekday') {
    const targetDate = addDaysToIsoDate(selectedDate, -7);
    const blocks = activeBlocksForIsoDate(context.timeBlocks, targetDate);
    return {
      preset,
      label: 'Last Same Weekday',
      subtitle: targetDate,
      blocks,
      emptyReason: blocks.length === 0 ? `No blocks logged on ${targetDate}.` : null,
    };
  }

  const dailyLog = findLatestDailyLogForDate(context.dailyLogs, selectedDate);

  if (preset === 'morning-plan') {
    const snapshot = (dailyLog?.morningPlanSnapshot ?? []).filter((b) => b.deletedAt === null);
    return {
      preset,
      label: 'Morning Plan',
      subtitle: selectedDate,
      blocks: snapshot
        .slice()
        .sort((a, b) => a.startMinute - b.startMinute || a.id.localeCompare(b.id)),
      emptyReason:
        snapshot.length === 0 ? 'No morning plan snapshot saved for this date yet.' : null,
    };
  }

  // template-baseline
  const resolved = resolveTemplateForDate(context.templates, dailyLog, selectedDate);
  if (resolved.template === null) {
    return {
      preset,
      label: 'Template Baseline',
      subtitle: 'Unassigned',
      blocks: [],
      emptyReason: 'No Day Template is assigned to this date.',
    };
  }

  let idx = 0;
  const virtualBlocks = stampTemplateToBlocks(
    resolved.template,
    selectedDate,
    resolved.template.updatedAt,
    () => `tpl-ring-${selectedDate}-${idx++}`,
  );

  return {
    preset,
    label: 'Template Baseline',
    subtitle: resolved.template.name,
    blocks: virtualBlocks,
    emptyReason:
      virtualBlocks.length === 0 ? `Template "${resolved.template.name}" has no slots.` : null,
  };
}
