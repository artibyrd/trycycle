import { describe, expect, it } from 'vitest';
import {
  PALETTE_IDS,
  addDaysToIsoDate,
  createStarterTemplates,
  createStatLevels,
  createStatVector,
  getPalette,
  resolveBlockVisualStyle,
  resolveComparisonRing,
  type DailyLog,
  type TimeBlock,
} from '../src/index';

function makeBlock(overrides: Partial<TimeBlock> = {}): TimeBlock {
  return {
    id: overrides.id ?? 'blk-1',
    date: overrides.date ?? '2026-06-10',
    label: overrides.label ?? 'Deep Coding',
    role: overrides.role ?? 'project',
    strictness: overrides.strictness ?? 'flexible',
    startMinute: overrides.startMinute ?? 1080,
    endMinute: overrides.endMinute ?? 1170,
    status: overrides.status ?? 'planned',
    taskId: overrides.taskId ?? null,
    projectId: overrides.projectId ?? null,
    statProfile: overrides.statProfile ?? createStatVector({ analytical: -3, creative: -1 }),
    updatedAt: overrides.updatedAt ?? '2026-06-10T08:00:00.000Z',
    deletedAt: overrides.deletedAt ?? null,
  };
}

describe('schedule/rings', () => {
  describe('resolveBlockVisualStyle', () => {
    it('applies hybrid, role, and muscle lenses cleanly across all 4 CVD palettes', () => {
      const blockedBlock = makeBlock({
        role: 'blocked',
        strictness: 'fixed',
        statProfile: createStatVector({ executive: -3 }),
      });
      const projectBlock = makeBlock({
        role: 'project',
        strictness: 'flexible',
        statProfile: createStatVector({ creative: -2 }),
      });

      for (const paletteId of PALETTE_IDS) {
        const palette = getPalette(paletteId);

        const hybridBlocked = resolveBlockVisualStyle(blockedBlock, palette, 'hybrid');
        expect(hybridBlocked.hatched).toBe(true);
        expect(hybridBlocked.dashed).toBe(false);
        expect(hybridBlocked.fill).toBe(palette.blocked.fill);

        const muscleBlocked = resolveBlockVisualStyle(blockedBlock, palette, 'muscle');
        expect(muscleBlocked.hatched).toBe(false);
        expect(muscleBlocked.fill).toBe(palette.muscles.executive.fill);

        const hybridProject = resolveBlockVisualStyle(projectBlock, palette, 'hybrid');
        expect(hybridProject.fill).toBe(palette.muscles.creative.fill);
        expect(hybridProject.dashed).toBe(true);

        // Role lens must assign 4 distinct fills across blocked/project/routine/rest
        // and use palette.rest (Deep Twilight Indigo) rather than Physical green for rest blocks
        const roleRest = resolveBlockVisualStyle(makeBlock({ role: 'rest' }), palette, 'role');
        expect(roleRest.fill).toBe(palette.rest.fill);
        const roleFills = new Set([
          resolveBlockVisualStyle(makeBlock({ role: 'blocked' }), palette, 'role').fill,
          resolveBlockVisualStyle(makeBlock({ role: 'project' }), palette, 'role').fill,
          resolveBlockVisualStyle(makeBlock({ role: 'routine' }), palette, 'role').fill,
          roleRest.fill,
        ]);
        expect(roleFills.size).toBe(4);
      }
    });

    it('dims skipped blocks and brightens completed blocks', () => {
      const palette = getPalette('default');
      const skipped = resolveBlockVisualStyle(makeBlock({ status: 'skipped' }), palette, 'hybrid');
      const done = resolveBlockVisualStyle(makeBlock({ status: 'done' }), palette, 'hybrid');
      expect(skipped.opacity).toBeLessThan(0.4);
      expect(done.opacity).toBeGreaterThan(0.9);
    });
  });

  describe('addDaysToIsoDate', () => {
    it('handles month boundaries and leap years safely in UTC', () => {
      expect(addDaysToIsoDate('2024-03-01', -1)).toBe('2024-02-29');
      expect(addDaysToIsoDate('2026-03-01', -1)).toBe('2026-02-28');
      expect(addDaysToIsoDate('2026-06-10', -7)).toBe('2026-06-03');
      expect(addDaysToIsoDate('2026-12-31', 1)).toBe('2027-01-01');
    });
  });

  describe('resolveComparisonRing', () => {
    let idSeq = 0;
    const templates = createStarterTemplates('2026-06-01T00:00:00.000Z', () => `tpl-${idSeq++}`);
    const yesterdayBlock = makeBlock({ id: 'y-1', date: '2026-06-09', label: 'Yesterday Run' });
    const lastWeekBlock = makeBlock({ id: 'lw-1', date: '2026-06-03', label: 'Last Wed Work' });
    const deletedBlock = makeBlock({
      id: 'y-del',
      date: '2026-06-09',
      deletedAt: '2026-06-09T12:00:00.000Z',
    });
    const snapshotBlock = makeBlock({
      id: 'snap-1',
      date: '2026-06-10',
      label: 'Morning Plan Task',
    });

    const dailyLogs: DailyLog[] = [
      {
        id: 'daily-2026-06-10',
        date: '2026-06-10', // Wednesday
        templateId: null,
        isTemplateOverride: false,
        morningStats: createStatLevels(100),
        morningCheckedIn: false,
        eveningReconciled: false,
        endingStats: null,
        morningPlanSnapshot: [snapshotBlock],
        updatedAt: '2026-06-10T07:00:00.000Z',
        deletedAt: null,
      },
    ];

    const ctx = {
      timeBlocks: [yesterdayBlock, lastWeekBlock, deletedBlock],
      dailyLogs,
      templates,
    };

    it('resolves yesterday and last-same-weekday excluding soft-deleted blocks', () => {
      const yesterday = resolveComparisonRing('yesterday', '2026-06-10', ctx);
      expect(yesterday.subtitle).toBe('2026-06-09');
      expect(yesterday.blocks.map((b) => b.id)).toEqual(['y-1']);
      expect(yesterday.emptyReason).toBeNull();

      const lastWeek = resolveComparisonRing('last-same-weekday', '2026-06-10', ctx);
      expect(lastWeek.subtitle).toBe('2026-06-03');
      expect(lastWeek.blocks.map((b) => b.id)).toEqual(['lw-1']);
      expect(lastWeek.emptyReason).toBeNull();
    });

    it('resolves morning-plan snapshot and reports emptyReason when missing', () => {
      const withSnap = resolveComparisonRing('morning-plan', '2026-06-10', ctx);
      expect(withSnap.blocks.map((b) => b.id)).toEqual(['snap-1']);
      expect(withSnap.emptyReason).toBeNull();

      const withoutSnap = resolveComparisonRing('morning-plan', '2026-06-11', ctx);
      expect(withoutSnap.blocks).toEqual([]);
      expect(withoutSnap.emptyReason).toContain('No morning plan snapshot');
    });

    it('resolves template-baseline using weekday assignment and respects date overrides', () => {
      const wed = resolveComparisonRing('template-baseline', '2026-06-10', ctx);
      expect(wed.subtitle).toBe('Standard Workday');
      expect(wed.blocks.length).toBeGreaterThanOrEqual(4);
      expect(wed.emptyReason).toBeNull();

      const dayOff = templates.find((t) => t.name === 'Day Off')!;
      const overrideLogs: DailyLog[] = [
        {
          ...dailyLogs[0]!,
          templateId: dayOff.id,
          isTemplateOverride: true,
        },
      ];
      const overridden = resolveComparisonRing('template-baseline', '2026-06-10', {
        ...ctx,
        dailyLogs: overrideLogs,
      });
      expect(overridden.subtitle).toBe('Day Off');
      expect(overridden.blocks.length).toBe(dayOff.slots.length);
    });
  });
});
