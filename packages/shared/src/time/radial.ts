import {
  MINUTES_PER_DAY,
  durationMinutes,
  minuteToRadians,
  snapMinute,
  splitOvernightSpan,
  type TimeInterval,
  type TimeSpanLike,
} from './intervals';

export interface ContinuousArcGeometry {
  startMinute: number;
  endMinute: number;
  startAngle: number;
  endAngle: number;
  midAngle: number;
  durationMinutes: number;
  crossesMidnight: boolean;
}

export interface IdentifiableTimeSpan extends TimeSpanLike {
  id?: string;
  label?: string;
}

export interface ClampedSpanResult {
  startMinute: number;
  endMinute: number;
  durationMinutes: number;
  clamped: boolean;
}

export interface BlockOverlapConflict {
  conflictingId: string;
  conflictingLabel: string;
  message: string;
}

function wrapMinute(minute: number): number {
  return ((minute % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
}

function normalizeEndMinute(startMinute: number, duration: number): number {
  if (duration <= 0) {
    return startMinute;
  }
  if (startMinute + duration === MINUTES_PER_DAY) {
    return MINUTES_PER_DAY;
  }
  return wrapMinute(startMinute + duration);
}

function cwDist(from: number, to: number): number {
  return wrapMinute(to - from);
}

function ccwDist(from: number, to: number): number {
  return wrapMinute(from - to);
}

function isOccupyingBlock(block: IdentifiableTimeSpan, excludeId?: string): boolean {
  if (block.deletedAt != null) {
    return false;
  }
  if (block.status === 'skipped') {
    return false;
  }
  if (excludeId !== undefined && block.id === excludeId) {
    return false;
  }
  return durationMinutes(block.startMinute, block.endMinute) > 0;
}

/**
 * Converts SVG center-relative (x, y) coordinates into a snapped minute of day [0..1439],
 * where (0, -1) is 00:00 (12 o'clock), (1, 0) is 06:00, (0, 1) is 12:00, and (-1, 0) is 18:00.
 */
export function pointToMinute(x: number, y: number, step = 15): number {
  if (!Number.isFinite(x) || !Number.isFinite(y) || (x === 0 && y === 0)) {
    return 0;
  }
  const rawAngle = Math.atan2(x, -y);
  const angle = rawAngle < 0 ? rawAngle + Math.PI * 2 : rawAngle;
  const rawMinute = (angle / (Math.PI * 2)) * MINUTES_PER_DAY;
  const snapped = snapMinute(rawMinute, step);
  return snapped >= MINUTES_PER_DAY ? 0 : snapped;
}

/**
 * Computes continuous D3-compatible arc angles (clockwise from 12 o'clock in radians)
 * for any time span, including overnight spans where endMinute < startMinute.
 */
export function blockToContinuousArc(
  startMinute: number,
  endMinute: number,
): ContinuousArcGeometry {
  const dur = durationMinutes(startMinute, endMinute);
  const startAngle = minuteToRadians(startMinute);
  const sweepAngle = (dur / MINUTES_PER_DAY) * Math.PI * 2;
  const endAngle = startAngle + sweepAngle;
  const midAngle = startAngle + sweepAngle / 2;

  return {
    startMinute,
    endMinute,
    startAngle,
    endAngle,
    midAngle,
    durationMinutes: dur,
    crossesMidnight: dur > 0 && endMinute < startMinute && endMinute > 0,
  };
}

/**
 * Checks whether two time intervals overlap on the 24-hour clock,
 * accurately handling midnight-crossing spans.
 */
export function blocksOverlap(a: TimeInterval, b: TimeInterval): boolean {
  const segsA = splitOvernightSpan(a.startMinute, a.endMinute);
  const segsB = splitOvernightSpan(b.startMinute, b.endMinute);
  for (const sa of segsA) {
    for (const sb of segsB) {
      if (sa.startMinute < sb.endMinute && sb.startMinute < sa.endMinute) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Computes the maximal counter-clockwise (maxBack) and clockwise (maxForward)
 * collision-free travel room in minutes around `block` on the 24h ring.
 */
function computeFreeCorridor(
  block: IdentifiableTimeSpan,
  occupyingOthers: readonly IdentifiableTimeSpan[],
): { maxBack: number; maxForward: number; alreadyOverlapping: boolean } {
  const dur = durationMinutes(block.startMinute, block.endMinute);
  if (occupyingOthers.length === 0) {
    return {
      maxBack: MINUTES_PER_DAY - dur,
      maxForward: MINUTES_PER_DAY - dur,
      alreadyOverlapping: false,
    };
  }

  for (const other of occupyingOthers) {
    if (blocksOverlap(block, other)) {
      return { maxBack: 0, maxForward: 0, alreadyOverlapping: true };
    }
  }

  const startMod = wrapMinute(block.startMinute);
  const endMod = wrapMinute(block.endMinute);

  let maxBack = MINUTES_PER_DAY - dur;
  let maxForward = MINUTES_PER_DAY - dur;

  for (const other of occupyingOthers) {
    const otherStartMod = wrapMinute(other.startMinute);
    const otherEndMod = wrapMinute(other.endMinute);

    const backRoom = ccwDist(startMod, otherEndMod);
    if (backRoom < maxBack) {
      maxBack = backRoom;
    }

    const forwardRoom = cwDist(endMod, otherStartMod);
    if (forwardRoom < maxForward) {
      maxForward = forwardRoom;
    }
  }

  return { maxBack, maxForward, alreadyOverlapping: false };
}

function chooseCircularDelta(
  originMod: number,
  targetMod: number,
  minDelta: number,
  maxDelta: number,
): { delta: number; clamped: boolean } {
  const deltaCw = cwDist(originMod, targetMod); // [0..1439]
  const deltaCcw = deltaCw === 0 ? 0 : deltaCw - MINUTES_PER_DAY; // [-1439..0]

  const cwValid = deltaCw >= minDelta && deltaCw <= maxDelta;
  const ccwValid = deltaCcw >= minDelta && deltaCcw <= maxDelta;

  if (cwValid && ccwValid) {
    return {
      delta: Math.abs(deltaCw) <= Math.abs(deltaCcw) ? deltaCw : deltaCcw,
      clamped: false,
    };
  }
  if (cwValid) {
    return { delta: deltaCw, clamped: false };
  }
  if (ccwValid) {
    return { delta: deltaCcw, clamped: false };
  }

  // Neither circular direction lands inside [minDelta, maxDelta]; snap to the nearer boundary
  // (breaking ties toward the smaller displacement from origin).
  const minPos = wrapMinute(originMod + minDelta);
  const maxPos = wrapMinute(originMod + maxDelta);
  const distToMin = Math.min(cwDist(targetMod, minPos), ccwDist(targetMod, minPos));
  const distToMax = Math.min(cwDist(targetMod, maxPos), ccwDist(targetMod, maxPos));

  const pickMin =
    distToMin < distToMax || (distToMin === distToMax && Math.abs(minDelta) <= Math.abs(maxDelta));

  return {
    delta: pickMin ? minDelta : maxDelta,
    clamped: true,
  };
}

/**
 * Moves a block radially to `targetStartMinute` (snapped to `step` minutes) while preserving
 * duration and clamping against adjacent occupying blocks so drags never silently overlap.
 */
export function computeClampedMove(
  block: IdentifiableTimeSpan,
  targetStartMinute: number,
  otherBlocks: readonly IdentifiableTimeSpan[],
  step = 15,
): ClampedSpanResult {
  const dur = durationMinutes(block.startMinute, block.endMinute);
  if (dur <= 0 || dur >= MINUTES_PER_DAY) {
    return {
      startMinute: block.startMinute,
      endMinute: block.endMinute,
      durationMinutes: dur,
      clamped: true,
    };
  }

  const safeStep = step > 0 ? step : 15;
  const snappedTarget = wrapMinute(snapMinute(targetStartMinute, safeStep));
  const occupyingOthers = otherBlocks.filter((o) => isOccupyingBlock(o, block.id));

  if (occupyingOthers.length === 0) {
    return {
      startMinute: snappedTarget,
      endMinute: normalizeEndMinute(snappedTarget, dur),
      durationMinutes: dur,
      clamped: false,
    };
  }

  const { maxBack, maxForward, alreadyOverlapping } = computeFreeCorridor(block, occupyingOthers);
  if (alreadyOverlapping) {
    return {
      startMinute: block.startMinute,
      endMinute: block.endMinute,
      durationMinutes: dur,
      clamped: true,
    };
  }

  const startMod = wrapMinute(block.startMinute);
  const { delta, clamped } = chooseCircularDelta(startMod, snappedTarget, -maxBack, maxForward);
  const nextStart = wrapMinute(startMod + delta);
  const nextEnd = normalizeEndMinute(nextStart, dur);

  return {
    startMinute: nextStart,
    endMinute: nextEnd,
    durationMinutes: dur,
    clamped,
  };
}

/**
 * Resizes either the 'start' or 'end' edge of a block to `targetMinute` (snapped to `step`),
 * enforcing `minDuration` and clamping against adjacent occupying blocks.
 */
export function computeClampedResize(
  block: IdentifiableTimeSpan,
  edge: 'start' | 'end',
  targetMinute: number,
  otherBlocks: readonly IdentifiableTimeSpan[],
  step = 15,
  minDuration = 15,
): ClampedSpanResult {
  const dur = durationMinutes(block.startMinute, block.endMinute);
  const safeStep = step > 0 ? step : 15;
  const safeMinDur = Math.max(1, Math.min(MINUTES_PER_DAY, minDuration));

  if (dur <= 0) {
    return {
      startMinute: block.startMinute,
      endMinute: block.endMinute,
      durationMinutes: dur,
      clamped: true,
    };
  }

  const snappedTarget = wrapMinute(snapMinute(targetMinute, safeStep));
  const occupyingOthers = otherBlocks.filter((o) => isOccupyingBlock(o, block.id));
  const { maxBack, maxForward, alreadyOverlapping } = computeFreeCorridor(block, occupyingOthers);

  if (alreadyOverlapping) {
    return {
      startMinute: block.startMinute,
      endMinute: block.endMinute,
      durationMinutes: dur,
      clamped: true,
    };
  }

  const startMod = wrapMinute(block.startMinute);
  const endMod = wrapMinute(block.endMinute);
  const maxRepresentableDur = Math.max(1, MINUTES_PER_DAY - safeStep);

  if (edge === 'end') {
    const maxAllowedDur = Math.min(maxRepresentableDur, dur + maxForward);
    const minAllowedDur = Math.min(safeMinDur, dur, maxAllowedDur);
    const minDelta = -(dur - minAllowedDur);
    const maxDelta = Math.max(0, maxAllowedDur - dur);
    const { delta, clamped } = chooseCircularDelta(endMod, snappedTarget, minDelta, maxDelta);
    const nextDur = Math.max(minAllowedDur, Math.min(maxAllowedDur, dur + delta));
    return {
      startMinute: startMod,
      endMinute: normalizeEndMinute(startMod, nextDur),
      durationMinutes: nextDur,
      clamped,
    };
  }

  const maxAllowedDur = Math.min(maxRepresentableDur, dur + maxBack);
  const minAllowedDur = Math.min(safeMinDur, dur, maxAllowedDur);
  const minDelta = -Math.max(0, maxAllowedDur - dur);
  const maxDelta = dur - minAllowedDur;
  const { delta, clamped } = chooseCircularDelta(startMod, snappedTarget, minDelta, maxDelta);
  const nextStart = wrapMinute(startMod + delta);
  const nextDur = Math.max(minAllowedDur, Math.min(maxAllowedDur, dur - delta));

  return {
    startMinute: nextStart,
    endMinute: normalizeEndMinute(nextStart, nextDur),
    durationMinutes: nextDur,
    clamped,
  };
}

/**
 * Checks whether a candidate block placement overlaps any non-skipped, non-deleted sibling blocks.
 */
export function validateTimeBlockPlacement(
  candidate: IdentifiableTimeSpan,
  otherBlocks: readonly IdentifiableTimeSpan[],
): BlockOverlapConflict[] {
  if (durationMinutes(candidate.startMinute, candidate.endMinute) <= 0) {
    return [];
  }

  const conflicts: BlockOverlapConflict[] = [];
  for (const other of otherBlocks) {
    if (!isOccupyingBlock(other, candidate.id)) {
      continue;
    }
    if (blocksOverlap(candidate, other)) {
      const label = other.label?.trim() || other.id || 'another block';
      conflicts.push({
        conflictingId: other.id ?? '',
        conflictingLabel: label,
        message: `Overlaps with "${label}".`,
      });
    }
  }
  return conflicts;
}
