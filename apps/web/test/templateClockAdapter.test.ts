import { describe, expect, it } from 'vitest';
import {
  MINUTES_PER_DAY,
  createStatVector,
  type DayTemplate,
  type TemplateSlot,
} from '@trycycle/shared';
import {
  defaultRangeForGap,
  defaultRangeForNewSlot,
  summarizeTemplateMinutes,
  templateSlotsToClockBlocks,
  templateToComparisonRing,
} from '@/components/templates/templateClockAdapter';

function makeSlot(
  partial: Partial<TemplateSlot> & Pick<TemplateSlot, 'id' | 'label'>,
): TemplateSlot {
  return {
    role: 'routine',
    strictness: 'fixed',
    startMinute: 540,
    endMinute: 600,
    taskId: null,
    projectId: null,
    statProfile: createStatVector(),
    ...partial,
  };
}

describe('templateClockAdapter (Slice 1)', () => {
  it('maps TemplateSlots 1:1 into planned TimeBlocks preserving ids, overnight spans, and links', () => {
    const sleep = makeSlot({
      id: 'slot-sleep',
      label: 'Sleep',
      role: 'rest',
      strictness: 'fixed',
      startMinute: 1380,
      endMinute: 420,
      statProfile: createStatVector({ analytical: 3, physical: 3 }),
    });
    const chores = makeSlot({
      id: 'slot-chores',
      label: 'Kitchen Reset',
      role: 'routine',
      strictness: 'flexible',
      startMinute: 1140,
      endMinute: 1170,
      taskId: 'task-1',
      projectId: 'proj-1',
      statProfile: createStatVector({ physical: -2 }),
    });

    const blocks = templateSlotsToClockBlocks([sleep, chores], '2026-06-10T08:00:00.000Z');
    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toEqual({
      id: 'slot-sleep',
      date: '',
      label: 'Sleep',
      role: 'rest',
      strictness: 'fixed',
      startMinute: 1380,
      endMinute: 420,
      status: 'planned',
      taskId: null,
      projectId: null,
      statProfile: createStatVector({ analytical: 3, physical: 3 }),
      updatedAt: '2026-06-10T08:00:00.000Z',
      deletedAt: null,
    });
    expect(blocks[1]?.taskId).toBe('task-1');
    expect(blocks[1]?.projectId).toBe('proj-1');
    expect(blocks[1]?.strictness).toBe('flexible');
    // Stat profile is cloned rather than sharing reference
    expect(blocks[1]?.statProfile).not.toBe(chores.statProfile);
  });

  it('converts another DayTemplate into a ResolvedComparisonRing with emptyReason when blank', () => {
    const emptyTemplate: DayTemplate = {
      id: 'tpl-empty',
      name: 'Blank Day',
      weekdays: [],
      slots: [],
      updatedAt: '2026-06-10T08:00:00.000Z',
      deletedAt: null,
    };

    const emptyRing = templateToComparisonRing(emptyTemplate);
    expect(emptyRing.preset).toBe('template-baseline');
    expect(emptyRing.label).toBe('Blank Day');
    expect(emptyRing.subtitle).toBe('Template');
    expect(emptyRing.blocks).toEqual([]);
    expect(emptyRing.emptyReason).toContain('Blank Day');

    const filledTemplate: DayTemplate = {
      ...emptyTemplate,
      id: 'tpl-work',
      name: 'Standard Workday',
      slots: [
        makeSlot({
          id: 's1',
          label: 'Day Job',
          role: 'blocked',
          startMinute: 540,
          endMinute: 1020,
        }),
      ],
    };
    const filledRing = templateToComparisonRing(filledTemplate);
    expect(filledRing.emptyReason).toBeNull();
    expect(filledRing.blocks).toHaveLength(1);
    expect(filledRing.blocks[0]?.id).toBe('s1');
  });

  it('summarizes fixed, flexible, and open minutes accurately including overnight slots and ignores invalid spans', () => {
    const slots: TemplateSlot[] = [
      // Sleep 23:00 -> 07:00 = 8h = 480m fixed
      makeSlot({
        id: 'sleep',
        label: 'Sleep',
        role: 'rest',
        strictness: 'fixed',
        startMinute: 1380,
        endMinute: 420,
      }),
      // Day Job 09:00 -> 17:00 = 8h = 480m fixed
      makeSlot({
        id: 'work',
        label: 'Day Job',
        role: 'blocked',
        strictness: 'fixed',
        startMinute: 540,
        endMinute: 1020,
      }),
      // Chores 19:00 -> 19:30 = 30m flexible
      makeSlot({
        id: 'chores',
        label: 'Chores',
        role: 'routine',
        strictness: 'flexible',
        startMinute: 1140,
        endMinute: 1170,
      }),
      // Invalid zero-duration ignored
      makeSlot({ id: 'bad', label: 'Zero', startMinute: 600, endMinute: 600 }),
    ];

    const summary = summarizeTemplateMinutes(slots);
    expect(summary.fixedMinutes).toBe(960);
    expect(summary.flexibleMinutes).toBe(30);
    expect(summary.openMinutes).toBe(MINUTES_PER_DAY - 990);
  });

  it('returns 09:00-10:00 default range for a full-24h empty gap and preserves concrete open gaps verbatim', () => {
    expect(defaultRangeForGap({ startMinute: 0, endMinute: MINUTES_PER_DAY })).toEqual({
      startMinute: 540,
      endMinute: 600,
    });
    expect(defaultRangeForGap({ startMinute: 420, endMinute: 540 })).toEqual({
      startMinute: 420,
      endMinute: 540,
    });
  });

  it('picks a conflict-free default range for Add Slot when 09:00-10:00 is occupied', () => {
    expect(defaultRangeForNewSlot([])).toEqual({ startMinute: 540, endMinute: 600 });
    const workdaySlots: TemplateSlot[] = [
      makeSlot({ id: 'sleep', label: 'Sleep', startMinute: 1380, endMinute: 420 }),
      makeSlot({ id: 'work', label: 'Day Job', startMinute: 540, endMinute: 1020 }),
    ];
    expect(defaultRangeForNewSlot(workdaySlots)).toEqual({ startMinute: 420, endMinute: 480 });
  });
});
