import { type BlockStatus } from '../models/types';

export const MINUTES_PER_DAY = 1440;

export interface TimeInterval {
  startMinute: number;
  endMinute: number;
}

export interface TimeSpanLike extends TimeInterval {
  status?: BlockStatus;
  deletedAt?: string | null;
}

export interface FindGapsOptions {
  minGapMinutes?: number;
  /** Blocks from the previous calendar day; only their post-midnight spillover [0, endMinute] occupies today. */
  previousDayBlocks?: readonly TimeSpanLike[];
  /** When true, blocks with status === 'skipped' still count as occupying time (default: false). */
  includeSkipped?: boolean;
}

/**
 * Computes duration in minutes for a time span, handling midnight-crossing
 * spans where endMinute < startMinute (e.g. 1380 -> 420 = 480 minutes).
 */
export function durationMinutes(startMinute: number, endMinute: number): number {
  if (startMinute === endMinute) {
    return 0;
  }
  if (endMinute > startMinute) {
    return endMinute - startMinute;
  }
  return MINUTES_PER_DAY - startMinute + endMinute;
}

/**
 * Splits a time span into 1 or 2 normalized [startMinute, endMinute] segments
 * strictly within [0, 1440]. Zero-duration spans return [].
 */
export function splitOvernightSpan(startMinute: number, endMinute: number): TimeInterval[] {
  if (startMinute === endMinute) {
    return [];
  }
  if (endMinute > startMinute) {
    return [{ startMinute, endMinute }];
  }
  const segments: TimeInterval[] = [{ startMinute, endMinute: MINUTES_PER_DAY }];
  if (endMinute > 0) {
    segments.push({ startMinute: 0, endMinute });
  }
  return segments;
}

/** Alias for splitOvernightSpan. */
export const normalizeTimeSpan = splitOvernightSpan;

function isBlockOccupying(block: TimeSpanLike, includeSkipped: boolean): boolean {
  if (block.deletedAt != null) {
    return false;
  }
  if (!includeSkipped && block.status === 'skipped') {
    return false;
  }
  return block.startMinute !== block.endMinute;
}

/**
 * Finds sorted open gaps of at least `minGapMinutes` within [0, 1440].
 * Supports overnight blocks on the 24h clock and optional previous-day spillover.
 */
export function findOpenGaps(
  blocks: readonly TimeSpanLike[],
  minGapMinutesOrOptions: number | FindGapsOptions = 15,
): TimeInterval[] {
  const options: FindGapsOptions =
    typeof minGapMinutesOrOptions === 'number'
      ? { minGapMinutes: minGapMinutesOrOptions }
      : minGapMinutesOrOptions;

  const minGapMinutes = options.minGapMinutes ?? 15;
  const includeSkipped = options.includeSkipped ?? false;
  const occupied: TimeInterval[] = [];

  if (options.previousDayBlocks !== undefined) {
    for (const prev of options.previousDayBlocks) {
      if (!isBlockOccupying(prev, includeSkipped)) {
        continue;
      }
      if (prev.endMinute < prev.startMinute && prev.endMinute > 0) {
        occupied.push({ startMinute: 0, endMinute: prev.endMinute });
      }
    }
    for (const block of blocks) {
      if (!isBlockOccupying(block, includeSkipped)) {
        continue;
      }
      if (block.endMinute < block.startMinute) {
        occupied.push({ startMinute: block.startMinute, endMinute: MINUTES_PER_DAY });
      } else {
        occupied.push({ startMinute: block.startMinute, endMinute: block.endMinute });
      }
    }
  } else {
    for (const block of blocks) {
      if (!isBlockOccupying(block, includeSkipped)) {
        continue;
      }
      occupied.push(...splitOvernightSpan(block.startMinute, block.endMinute));
    }
  }

  if (occupied.length === 0) {
    return minGapMinutes <= MINUTES_PER_DAY ? [{ startMinute: 0, endMinute: MINUTES_PER_DAY }] : [];
  }

  occupied.sort((a, b) => a.startMinute - b.startMinute || a.endMinute - b.endMinute);

  const merged: TimeInterval[] = [];
  for (const seg of occupied) {
    const clampedStart = Math.max(0, Math.min(MINUTES_PER_DAY, seg.startMinute));
    const clampedEnd = Math.max(0, Math.min(MINUTES_PER_DAY, seg.endMinute));
    if (clampedEnd <= clampedStart) {
      continue;
    }
    const last = merged[merged.length - 1];
    if (!last || clampedStart > last.endMinute) {
      merged.push({ startMinute: clampedStart, endMinute: clampedEnd });
    } else if (clampedEnd > last.endMinute) {
      last.endMinute = clampedEnd;
    }
  }

  const gaps: TimeInterval[] = [];
  let cursor = 0;

  for (const seg of merged) {
    if (seg.startMinute > cursor && seg.startMinute - cursor >= minGapMinutes) {
      gaps.push({ startMinute: cursor, endMinute: seg.startMinute });
    }
    if (seg.endMinute > cursor) {
      cursor = seg.endMinute;
    }
  }

  if (MINUTES_PER_DAY > cursor && MINUTES_PER_DAY - cursor >= minGapMinutes) {
    gaps.push({ startMinute: cursor, endMinute: MINUTES_PER_DAY });
  }

  return gaps;
}

/** Alias for findOpenGaps. */
export const findDayGaps = findOpenGaps;

/**
 * Snaps a minute value to the nearest multiple of `step` (default 15 minutes).
 * Values within [0, 1440] stay clamped in [0, 1440]; out-of-range values wrap around 1440.
 */
export function snapMinute(minute: number, step = 15): number {
  const safeStep = step > 0 ? step : 15;
  if (minute >= 0 && minute <= MINUTES_PER_DAY) {
    const snapped = Math.round(minute / safeStep) * safeStep;
    return Math.min(MINUTES_PER_DAY, Math.max(0, snapped));
  }
  const wrapped = ((minute % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const snapped = Math.round(wrapped / safeStep) * safeStep;
  return snapped >= MINUTES_PER_DAY ? 0 : snapped;
}

/**
 * Converts a minute of day [0..1440] to a clock angle clockwise from 12 o'clock (00:00).
 * Defaults to degrees [0..360]; pass 'rad' for radians [0..2π].
 */
export function minuteToAngle(minute: number, unit: 'deg' | 'rad' = 'deg'): number {
  const fullCircle = unit === 'rad' ? Math.PI * 2 : 360;
  if (minute === MINUTES_PER_DAY) {
    return fullCircle;
  }
  const normalized = ((minute % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  return (normalized / MINUTES_PER_DAY) * fullCircle;
}

export function minuteToRadians(minute: number): number {
  return minuteToAngle(minute, 'rad');
}
