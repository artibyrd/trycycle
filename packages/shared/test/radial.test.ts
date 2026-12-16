import { describe, expect, it } from 'vitest';
import {
  blockToContinuousArc,
  blocksOverlap,
  computeClampedMove,
  computeClampedResize,
  pointToMinute,
  validateTimeBlockPlacement,
} from '../src/index';

describe('time/radial', () => {
  describe('pointToMinute', () => {
    it('maps the 4 cardinal clock positions accurately', () => {
      expect(pointToMinute(0, -100)).toBe(0); // 12 o'clock -> 00:00
      expect(pointToMinute(100, 0)).toBe(360); // 3 o'clock -> 06:00
      expect(pointToMinute(0, 100)).toBe(720); // 6 o'clock -> 12:00
      expect(pointToMinute(-100, 0)).toBe(1080); // 9 o'clock -> 18:00
    });

    it('snaps intermediate coordinates to 15-minute steps and wraps midnight seam to 0', () => {
      expect(pointToMinute(100, -100)).toBe(180); // 03:00
      expect(pointToMinute(-100, -100)).toBe(1260); // 21:00
      expect(pointToMinute(-1, -100)).toBe(0); // 23:58 snaps to 00:00
      expect(pointToMinute(0, 0)).toBe(0);
    });
  });

  describe('blockToContinuousArc', () => {
    it('computes standard daytime arcs', () => {
      const arc = blockToContinuousArc(360, 720); // 06:00 -> 12:00
      expect(arc.durationMinutes).toBe(360);
      expect(arc.crossesMidnight).toBe(false);
      expect(arc.startAngle).toBeCloseTo(Math.PI / 2, 6);
      expect(arc.endAngle).toBeCloseTo(Math.PI, 6);
      expect(arc.midAngle).toBeCloseTo((3 * Math.PI) / 4, 6);
    });

    it('computes continuous midnight-crossing arcs past 2*PI without splitting', () => {
      const sleep = blockToContinuousArc(1380, 420); // 23:00 -> 07:00 (8h)
      expect(sleep.durationMinutes).toBe(480);
      expect(sleep.crossesMidnight).toBe(true);
      expect(sleep.startAngle).toBeCloseTo((23 / 24) * Math.PI * 2, 6);
      expect(sleep.endAngle - sleep.startAngle).toBeCloseTo((8 / 24) * Math.PI * 2, 6);
      expect(sleep.endAngle).toBeGreaterThan(Math.PI * 2);
    });
  });

  describe('blocksOverlap', () => {
    it('detects overlaps for daytime and midnight-crossing blocks', () => {
      expect(
        blocksOverlap({ startMinute: 540, endMinute: 600 }, { startMinute: 600, endMinute: 660 }),
      ).toBe(false);
      expect(
        blocksOverlap({ startMinute: 540, endMinute: 615 }, { startMinute: 600, endMinute: 660 }),
      ).toBe(true);
      expect(
        blocksOverlap({ startMinute: 1380, endMinute: 420 }, { startMinute: 360, endMinute: 480 }),
      ).toBe(true);
      expect(
        blocksOverlap({ startMinute: 1380, endMinute: 420 }, { startMinute: 420, endMinute: 540 }),
      ).toBe(false);
    });
  });

  describe('computeClampedMove', () => {
    const sleep = { id: 'sleep', label: 'Sleep', startMinute: 1380, endMinute: 420 };
    const dayJob = { id: 'job', label: 'Day Job', startMinute: 540, endMinute: 1020 };
    const exercise = { id: 'ex', label: 'Exercise', startMinute: 1050, endMinute: 1110 };

    it('moves freely within open corridor in 15-min steps', () => {
      const moved = computeClampedMove(exercise, 1142, [sleep, dayJob, exercise]);
      expect(moved).toEqual({
        startMinute: 1140,
        endMinute: 1200,
        durationMinutes: 60,
        clamped: false,
      });
    });

    it('clamps cleanly against adjacent block boundaries without overlapping', () => {
      // Trying to drag Exercise (17:30-18:30) backward into Day Job (09:00-17:00)
      const hitLeft = computeClampedMove(exercise, 960, [sleep, dayJob, exercise]);
      expect(hitLeft).toEqual({
        startMinute: 1020,
        endMinute: 1080,
        durationMinutes: 60,
        clamped: true,
      });

      // Trying to drag Exercise forward into Sleep (23:00-07:00)
      const hitRight = computeClampedMove(exercise, 1365, [sleep, dayJob, exercise]);
      expect(hitRight).toEqual({
        startMinute: 1320,
        endMinute: 1380,
        durationMinutes: 60,
        clamped: true,
      });
    });

    it('allows overnight block movement within its circular corridor and clamps against neighbors', () => {
      // Sleep (23:00-07:00) can slide forward up to 01:00-09:00 (hitting Day Job at 09:00)
      const forward = computeClampedMove(sleep, 120, [sleep, dayJob, exercise]);
      expect(forward).toEqual({
        startMinute: 60,
        endMinute: 540,
        durationMinutes: 480,
        clamped: true,
      });

      // Sleep can slide backward up to 18:30-02:30 (hitting Exercise end at 18:30)
      const backward = computeClampedMove(sleep, 1080, [sleep, dayJob, exercise]);
      expect(backward).toEqual({
        startMinute: 1110,
        endMinute: 150,
        durationMinutes: 480,
        clamped: true,
      });
    });

    it('ignores skipped and soft-deleted blocks when clamping', () => {
      const skipped = {
        id: 'skip',
        startMinute: 1110,
        endMinute: 1200,
        status: 'skipped' as const,
      };
      const deleted = {
        id: 'del',
        startMinute: 1200,
        endMinute: 1260,
        deletedAt: '2026-06-01T00:00:00.000Z',
      };
      const moved = computeClampedMove(exercise, 1170, [sleep, dayJob, exercise, skipped, deleted]);
      expect(moved.startMinute).toBe(1170);
      expect(moved.endMinute).toBe(1230);
      expect(moved.clamped).toBe(false);
    });

    it('wraps across midnight cleanly when the circle has no other blocks', () => {
      const block = { id: 'solo', startMinute: 1320, endMinute: 1410 }; // 90m
      const moved = computeClampedMove(block, 1395, [block]); // 23:15 -> 00:45
      expect(moved).toEqual({
        startMinute: 1395,
        endMinute: 45,
        durationMinutes: 90,
        clamped: false,
      });
    });
  });

  describe('computeClampedResize', () => {
    const sleep = { id: 'sleep', startMinute: 1380, endMinute: 420 };
    const dayJob = { id: 'job', startMinute: 540, endMinute: 1020 };
    const exercise = { id: 'ex', startMinute: 1050, endMinute: 1110 };

    it('resizes end edge forward up to adjacent block and enforces minDuration when shrinking', () => {
      const grown = computeClampedResize(exercise, 'end', 1410, [sleep, dayJob, exercise]);
      expect(grown).toEqual({
        startMinute: 1050,
        endMinute: 1380,
        durationMinutes: 330,
        clamped: true,
      });

      const shrunk = computeClampedResize(exercise, 'end', 1050, [sleep, dayJob, exercise]);
      expect(shrunk).toEqual({
        startMinute: 1050,
        endMinute: 1065,
        durationMinutes: 15,
        clamped: true,
      });
    });

    it('resizes start edge backward up to adjacent block and handles overnight start crossing midnight', () => {
      const grownBack = computeClampedResize(exercise, 'start', 990, [sleep, dayJob, exercise]);
      expect(grownBack).toEqual({
        startMinute: 1020,
        endMinute: 1110,
        durationMinutes: 90,
        clamped: true,
      });

      // Shorten overnight Sleep start from 23:00 forward to 01:00 (01:00 -> 07:00)
      const trimmedSleep = computeClampedResize(sleep, 'start', 60, [sleep, dayJob, exercise]);
      expect(trimmedSleep).toEqual({
        startMinute: 60,
        endMinute: 420,
        durationMinutes: 360,
        clamped: false,
      });
    });

    it('normalizes late-night block ending right at midnight to endMinute 1440', () => {
      const late = { id: 'late', startMinute: 1320, endMinute: 1380 }; // 22:00 -> 23:00
      const extended = computeClampedResize(late, 'end', 0, [late]); // 22:00 -> 24:00
      expect(extended).toEqual({
        startMinute: 1320,
        endMinute: 1440,
        durationMinutes: 120,
        clamped: false,
      });
    });

    it('caps lone-block resize at MINUTES_PER_DAY - step so startMinute never collides with endMinute', () => {
      // Full-wrap attempt on a 60m lone block clamps instead of emitting {600, 600, dur: 1440}
      const wrapped = computeClampedResize(
        { id: 'solo', startMinute: 600, endMinute: 660 },
        'end',
        600,
        [],
      );
      expect(wrapped.clamped).toBe(true);
      expect(wrapped.startMinute).not.toBe(wrapped.endMinute);
      expect(wrapped.durationMinutes).toBeLessThanOrEqual(1425);

      // A 1425m lone block (600 -> 585) nudged +15m stays clamped at 1425m rather than wrapping
      const maxLone = computeClampedResize(
        { id: 'max', startMinute: 600, endMinute: 585 },
        'end',
        600,
        [],
      );
      expect(maxLone).toEqual({
        startMinute: 600,
        endMinute: 585,
        durationMinutes: 1425,
        clamped: true,
      });
    });

    it('never overlaps a close neighbor when resizing a sub-minDuration block', () => {
      const tiny = { id: 'tiny', startMinute: 600, endMinute: 610 }; // 10m < 15m default minDuration
      const neighbor = { id: 'next', startMinute: 612, endMinute: 700 };
      const resized = computeClampedResize(tiny, 'end', 615, [tiny, neighbor]);
      expect(resized).toEqual({
        startMinute: 600,
        endMinute: 612,
        durationMinutes: 12,
        clamped: true,
      });
      expect(blocksOverlap(resized, neighbor)).toBe(false);
    });
  });

  describe('validateTimeBlockPlacement', () => {
    it('reports conflicts with non-skipped live siblings and ignores self/skipped/deleted', () => {
      const siblings = [
        { id: 'b1', label: 'Day Job', startMinute: 540, endMinute: 1020 },
        {
          id: 'b2',
          label: 'Skipped',
          startMinute: 1020,
          endMinute: 1080,
          status: 'skipped' as const,
        },
        {
          id: 'b3',
          label: 'Deleted',
          startMinute: 1080,
          endMinute: 1140,
          deletedAt: '2026-06-01T00:00:00.000Z',
        },
      ];

      const conflicts = validateTimeBlockPlacement(
        { id: 'new', startMinute: 990, endMinute: 1110 },
        siblings,
      );
      expect(conflicts).toHaveLength(1);
      expect(conflicts[0]?.conflictingId).toBe('b1');
      expect(conflicts[0]?.message).toContain('Day Job');
    });
  });
});
