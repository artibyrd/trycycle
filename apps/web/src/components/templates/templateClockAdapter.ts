import {
  MINUTES_PER_DAY,
  findOpenGaps,
  splitOvernightSpan,
  type DayTemplate,
  type ResolvedComparisonRing,
  type TemplateSlot,
  type TimeBlock,
  type TimeInterval,
} from '@trycycle/shared';

export interface TemplateMinutesSummary {
  fixedMinutes: number;
  flexibleMinutes: number;
  openMinutes: number;
}

const DEFAULT_EMPTY_GAP_RANGE: TimeInterval = {
  startMinute: 540,
  endMinute: 600,
};

function isValidSlotSpan(slot: Pick<TemplateSlot, 'startMinute' | 'endMinute'>): boolean {
  return (
    Number.isInteger(slot.startMinute) &&
    Number.isInteger(slot.endMinute) &&
    slot.startMinute >= 0 &&
    slot.startMinute < MINUTES_PER_DAY &&
    slot.endMinute >= 0 &&
    slot.endMinute <= MINUTES_PER_DAY &&
    slot.startMinute !== slot.endMinute
  );
}

function sumMergedMinutes(intervals: readonly TimeInterval[]): number {
  if (intervals.length === 0) {
    return 0;
  }
  const sorted = [...intervals].sort(
    (a, b) => a.startMinute - b.startMinute || a.endMinute - b.endMinute,
  );
  let total = 0;
  let curStart = sorted[0]!.startMinute;
  let curEnd = sorted[0]!.endMinute;

  for (let i = 1; i < sorted.length; i++) {
    const seg = sorted[i]!;
    if (seg.startMinute <= curEnd) {
      curEnd = Math.max(curEnd, seg.endMinute);
    } else {
      total += curEnd - curStart;
      curStart = seg.startMinute;
      curEnd = seg.endMinute;
    }
  }
  total += curEnd - curStart;
  return total;
}

/**
 * Maps TemplateSlots 1:1 into planned TimeBlocks for rendering and direct manipulation
 * on the interactive 24-hour donut clock, preserving slot IDs and overnight spans.
 */
export function templateSlotsToClockBlocks(
  slots: readonly TemplateSlot[],
  updatedAt: string,
): TimeBlock[] {
  return slots.map((slot) => ({
    id: slot.id,
    date: '',
    label: slot.label,
    role: slot.role,
    strictness: slot.strictness,
    startMinute: slot.startMinute,
    endMinute: slot.endMinute,
    status: 'planned',
    taskId: slot.taskId,
    projectId: slot.projectId,
    statProfile: { ...slot.statProfile },
    updatedAt,
    deletedAt: null,
  }));
}

/**
 * Converts a DayTemplate into an outer concentric comparison ring dataset.
 */
export function templateToComparisonRing(template: DayTemplate): ResolvedComparisonRing {
  const blocks = templateSlotsToClockBlocks(template.slots, template.updatedAt);
  return {
    preset: 'template-baseline',
    label: template.name,
    subtitle: 'Template',
    blocks,
    emptyReason: blocks.length === 0 ? `Template "${template.name}" has no slots.` : null,
  };
}

/**
 * Computes merged fixed, flexible, and open minutes across a 24-hour template,
 * handling overnight spans and ignoring out-of-range or zero-duration slots.
 */
export function summarizeTemplateMinutes(slots: readonly TemplateSlot[]): TemplateMinutesSummary {
  const fixedIntervals: TimeInterval[] = [];
  const flexibleIntervals: TimeInterval[] = [];
  const allIntervals: TimeInterval[] = [];

  for (const slot of slots) {
    if (!isValidSlotSpan(slot)) {
      continue;
    }
    const parts = splitOvernightSpan(slot.startMinute, slot.endMinute);
    for (const part of parts) {
      allIntervals.push(part);
      if (slot.strictness === 'fixed') {
        fixedIntervals.push(part);
      } else {
        flexibleIntervals.push(part);
      }
    }
  }

  const fixedMinutes = sumMergedMinutes(fixedIntervals);
  const flexibleMinutes = sumMergedMinutes(flexibleIntervals);
  const occupiedMinutes = sumMergedMinutes(allIntervals);
  const openMinutes = Math.max(0, MINUTES_PER_DAY - occupiedMinutes);

  return {
    fixedMinutes,
    flexibleMinutes,
    openMinutes,
  };
}

/**
 * Returns the initial slot range when clicking an open gap on the template clock.
 * Falls back to 09:00–10:00 when clicking an empty 24-hour ring so users don't
 * accidentally start with a 24-hour slot.
 */
export function defaultRangeForGap(gap: TimeInterval): TimeInterval {
  if (gap.startMinute === 0 && gap.endMinute === MINUTES_PER_DAY) {
    return { ...DEFAULT_EMPTY_GAP_RANGE };
  }
  return { startMinute: gap.startMinute, endMinute: gap.endMinute };
}

/**
 * Picks a conflict-free default range for "+ Add Slot": prefers 09:00–10:00 when open,
 * otherwise takes the first open gap (>= 15m) capped to 60 minutes.
 */
export function defaultRangeForNewSlot(slots: readonly TemplateSlot[]): TimeInterval {
  const gaps = findOpenGaps(slots, 15);
  const prefersMorning = gaps.some(
    (g) =>
      g.startMinute <= DEFAULT_EMPTY_GAP_RANGE.startMinute &&
      g.endMinute >= DEFAULT_EMPTY_GAP_RANGE.endMinute,
  );
  if (prefersMorning) {
    return { ...DEFAULT_EMPTY_GAP_RANGE };
  }
  const firstGap = gaps[0];
  if (!firstGap) {
    return { ...DEFAULT_EMPTY_GAP_RANGE };
  }
  return {
    startMinute: firstGap.startMinute,
    endMinute: Math.min(firstGap.endMinute, firstGap.startMinute + 60),
  };
}
