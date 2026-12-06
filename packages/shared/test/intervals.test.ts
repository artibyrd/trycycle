import { describe, expect, it } from 'vitest';
import {
  durationMinutes,
  findDayGaps,
  findOpenGaps,
  minuteToAngle,
  minuteToRadians,
  normalizeTimeSpan,
  snapMinute,
  splitOvernightSpan,
} from '../src/index';

describe('time/intervals', () => {
  describe('durationMinutes', () => {
    it('computes standard same-day durations', () => {
      expect(durationMinutes(540, 1020)).toBe(480); // 09:00 -> 17:00
      expect(durationMinutes(0, 1440)).toBe(1440);
      expect(durationMinutes(600, 600)).toBe(0);
    });

    it('handles overnight midnight-crossing spans', () => {
      expect(durationMinutes(1380, 420)).toBe(480); // 23:00 -> 07:00
      expect(durationMinutes(1425, 15)).toBe(30); // 23:45 -> 00:15
    });

    it('handles boundary wrap ending at 0', () => {
      expect(durationMinutes(1380, 0)).toBe(60); // 23:00 -> 00:00
    });
  });

  describe('splitOvernightSpan / normalizeTimeSpan', () => {
    it('returns a single segment for same-day spans', () => {
      expect(splitOvernightSpan(540, 1020)).toEqual([{ startMinute: 540, endMinute: 1020 }]);
      expect(normalizeTimeSpan(0, 1440)).toEqual([{ startMinute: 0, endMinute: 1440 }]);
    });

    it('splits overnight spans into two [0, 1440] segments', () => {
      expect(splitOvernightSpan(1380, 420)).toEqual([
        { startMinute: 1380, endMinute: 1440 },
        { startMinute: 0, endMinute: 420 },
      ]);
    });

    it('omits zero-length second segment when endMinute is 0', () => {
      expect(splitOvernightSpan(1380, 0)).toEqual([{ startMinute: 1380, endMinute: 1440 }]);
    });

    it('returns empty array for zero-duration spans', () => {
      expect(splitOvernightSpan(420, 420)).toEqual([]);
    });
  });

  describe('findOpenGaps / findDayGaps', () => {
    it('returns full day when there are no blocks', () => {
      expect(findOpenGaps([])).toEqual([{ startMinute: 0, endMinute: 1440 }]);
      expect(findDayGaps([])).toEqual([{ startMinute: 0, endMinute: 1440 }]);
    });

    it('accounts for overnight sleep + daytime work blocks on the 24h ring', () => {
      const blocks = [
        { startMinute: 1380, endMinute: 420 }, // 23:00 -> 07:00
        { startMinute: 540, endMinute: 1020 }, // 09:00 -> 17:00
      ];
      expect(findOpenGaps(blocks, 15)).toEqual([
        { startMinute: 420, endMinute: 540 },
        { startMinute: 1020, endMinute: 1380 },
      ]);
    });

    it('filters out gaps smaller than minGapMinutes', () => {
      const blocks = [
        { startMinute: 0, endMinute: 540 },
        { startMinute: 550, endMinute: 1440 }, // 10m gap
      ];
      expect(findOpenGaps(blocks, 15)).toEqual([]);
      expect(findOpenGaps(blocks, 10)).toEqual([{ startMinute: 540, endMinute: 550 }]);
    });

    it('merges overlapping blocks and ignores skipped or deleted blocks by default', () => {
      const blocks = [
        { startMinute: 480, endMinute: 600, status: 'planned' as const, deletedAt: null },
        { startMinute: 540, endMinute: 660, status: 'done' as const, deletedAt: null },
        { startMinute: 700, endMinute: 760, status: 'skipped' as const, deletedAt: null },
        {
          startMinute: 800,
          endMinute: 900,
          status: 'planned' as const,
          deletedAt: '2026-12-06T00:00:00Z',
        },
      ];
      expect(findOpenGaps(blocks, 15)).toEqual([
        { startMinute: 0, endMinute: 480 },
        { startMinute: 660, endMinute: 1440 },
      ]);

      expect(findOpenGaps(blocks, { minGapMinutes: 15, includeSkipped: true })).toEqual([
        { startMinute: 0, endMinute: 480 },
        { startMinute: 660, endMinute: 700 },
        { startMinute: 760, endMinute: 1440 },
      ]);
    });

    it('accounts for overnight spillover from previousDayBlocks without leaking tonight spillover into today morning', () => {
      const yesterday = [{ startMinute: 1380, endMinute: 420 }]; // ended 07:00 today
      const today = [
        { startMinute: 540, endMinute: 1020 }, // 09:00 -> 17:00
        { startMinute: 1410, endMinute: 450 }, // 23:30 -> 07:30 tomorrow
      ];
      expect(
        findOpenGaps(today, {
          minGapMinutes: 15,
          previousDayBlocks: yesterday,
        }),
      ).toEqual([
        { startMinute: 420, endMinute: 540 },
        { startMinute: 1020, endMinute: 1410 },
      ]);
    });
  });

  describe('snapMinute and minuteToAngle', () => {
    it('snaps minutes to 15-minute increments and wraps out-of-range drags', () => {
      expect(snapMinute(0)).toBe(0);
      expect(snapMinute(7)).toBe(0);
      expect(snapMinute(8)).toBe(15);
      expect(snapMinute(1433)).toBe(1440);
      expect(snapMinute(1440)).toBe(1440);
      expect(snapMinute(53, 10)).toBe(50);
      expect(snapMinute(-5, 15)).toBe(0);
      expect(snapMinute(1448, 15)).toBe(15);
    });

    it('converts minutes to clockwise degrees and radians', () => {
      expect(minuteToAngle(0)).toBe(0);
      expect(minuteToAngle(360)).toBe(90);
      expect(minuteToAngle(720)).toBe(180);
      expect(minuteToAngle(1080)).toBe(270);
      expect(minuteToAngle(1440)).toBe(360);

      expect(minuteToAngle(720, 'rad')).toBeCloseTo(Math.PI);
      expect(minuteToRadians(1440)).toBeCloseTo(Math.PI * 2);
    });
  });
});
