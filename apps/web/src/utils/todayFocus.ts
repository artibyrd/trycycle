import {
  MINUTES_PER_DAY,
  durationMinutes,
  findOpenGaps,
  type DailyLog,
  type Project,
  type ResolvedDayTemplate,
  type Task,
  type TimeBlock,
  type TimeInterval,
} from '@trycycle/shared';
import { formatClockMinute } from './timeFormat';

export type TodayFocusKind =
  | 'morning-checkin'
  | 'empty-day'
  | 'active-block'
  | 'open-gap'
  | 'evening-wrapup'
  | 'non-today'
  | 'calm-idle';

export type TodayFocusActionId =
  | 'morning-checkin'
  | 'evening-wrapup'
  | 'stamp-template'
  | 'add-block'
  | 'toggle-block-done'
  | 'inspect-block'
  | 'fill-gap'
  | 'auto-fill'
  | 'replan'
  | 'dismiss-morning'
  | 'go-today';

export interface TodayFocusAction {
  id: TodayFocusActionId;
  label: string;
}

export interface TodayFocusCue {
  kind: TodayFocusKind;
  eyebrow: string;
  title: string;
  subtitle: string;
  breadcrumbNote: string | null;
  progressPct: number | null;
  primaryAction: TodayFocusAction;
  secondaryAction: TodayFocusAction | null;
  activeBlock: TimeBlock | null;
  activeGap: TimeInterval | null;
}

export interface TopGapSuggestionHint {
  taskTitle: string;
  projectTitle: string;
  bonusPoints: number;
}

export interface TodayFocusInput {
  selectedDate: string;
  todayDate: string;
  nowMinute: number;
  use24HourClock: boolean;
  blocks: readonly TimeBlock[];
  dailyLog: DailyLog | null;
  resolvedTemplate: ResolvedDayTemplate;
  tasksById: ReadonlyMap<string, Task>;
  projectsById: ReadonlyMap<string, Project>;
  topGapSuggestion?: TopGapSuggestionHint | null;
  morningDismissed?: boolean;
}

const MORNING_CUTOFF_MINUTE = 12 * 60;
const EVENING_START_MINUTE = 20 * 60;
const MIN_FOCUS_GAP_MINUTES = 15;

export function isMinuteInsideBlock(block: TimeBlock, minute: number): boolean {
  const m = ((Math.floor(minute) % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  if (block.endMinute > block.startMinute) {
    return m >= block.startMinute && m < block.endMinute;
  }
  if (block.endMinute < block.startMinute) {
    return m >= block.startMinute || m < block.endMinute;
  }
  return false;
}

export function computeBlockProgress(
  block: TimeBlock,
  nowMinute: number,
): { elapsed: number; remaining: number; total: number; pct: number } {
  const total = Math.max(1, durationMinutes(block.startMinute, block.endMinute));
  const m = ((Math.floor(nowMinute) % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const elapsedRaw =
    m >= block.startMinute ? m - block.startMinute : MINUTES_PER_DAY - block.startMinute + m;
  const elapsed = Math.max(0, Math.min(total, elapsedRaw));
  const remaining = Math.max(0, total - elapsed);
  const pct = Math.round((elapsed / total) * 100);
  return { elapsed, remaining, total, pct };
}

function formatDurationShort(mins: number): string {
  const safe = Math.max(0, Math.round(mins));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

function findNextUpcomingBlock(blocks: readonly TimeBlock[], nowMinute: number): TimeBlock | null {
  const candidates = blocks
    .filter((b) => b.status !== 'skipped' && !isMinuteInsideBlock(b, nowMinute))
    .filter((b) => b.startMinute > nowMinute)
    .sort((a, b) => a.startMinute - b.startMinute);
  return candidates[0] ?? null;
}

/**
 * Pure, deterministic resolver for the single contextual "Now" focus pill.
 * Injects clock/date inputs explicitly so every daily-loop phase is unit-testable.
 */
export function resolveTodayFocusCue(input: TodayFocusInput): TodayFocusCue {
  const {
    selectedDate,
    todayDate,
    nowMinute,
    use24HourClock,
    blocks,
    dailyLog,
    resolvedTemplate,
    tasksById,
    projectsById,
    topGapSuggestion = null,
    morningDismissed = false,
  } = input;

  const isToday = selectedDate === todayDate;
  const templateName = resolvedTemplate.template?.name ?? null;
  const fmt = (m: number) => formatClockMinute(m, use24HourClock);

  // 1. Non-today date preview
  if (!isToday) {
    if (blocks.length === 0) {
      return {
        kind: 'empty-day',
        eyebrow: `Viewing ${selectedDate}`,
        title: 'No blocks scheduled yet',
        subtitle: templateName
          ? `Ready to stamp ${templateName} or add custom blocks.`
          : 'Add a custom block or choose a template override from options.',
        breadcrumbNote: null,
        progressPct: null,
        primaryAction: templateName
          ? { id: 'stamp-template', label: `Stamp ${templateName}` }
          : { id: 'add-block', label: 'Add Block' },
        secondaryAction: { id: 'go-today', label: 'Back to Today' },
        activeBlock: null,
        activeGap: null,
      };
    }

    const doneCount = blocks.filter((b) => b.status === 'done').length;
    const openMins = findOpenGaps(blocks, MIN_FOCUS_GAP_MINUTES).reduce(
      (sum, g) => sum + durationMinutes(g.startMinute, g.endMinute),
      0,
    );
    return {
      kind: 'non-today',
      eyebrow: `Viewing ${selectedDate}`,
      title: `${blocks.length} ${blocks.length === 1 ? 'block' : 'blocks'} · ${doneCount} done`,
      subtitle:
        openMins > 0
          ? `${formatDurationShort(openMins)} open${templateName ? ` · ${templateName}` : ''}`
          : `Fully scheduled${templateName ? ` · ${templateName}` : ''}`,
      breadcrumbNote: null,
      progressPct: null,
      primaryAction: { id: 'go-today', label: 'Back to Today' },
      secondaryAction:
        openMins >= MIN_FOCUS_GAP_MINUTES ? { id: 'auto-fill', label: 'Auto-Fill Open' } : null,
      activeBlock: null,
      activeGap: null,
    };
  }

  // 2. Empty today (fail-closed zero silent writes)
  if (blocks.length === 0) {
    if (!dailyLog?.morningCheckedIn && nowMinute < MORNING_CUTOFF_MINUTE && !morningDismissed) {
      return {
        kind: 'morning-checkin',
        eyebrow: 'Morning · Start Your Day',
        title: 'Ready for a quick check-in?',
        subtitle: templateName
          ? `Calibrate your 5 reserves and stamp ${templateName} in one step.`
          : 'Calibrate your 5 energy reserves to guide today’s suggestions.',
        breadcrumbNote: null,
        progressPct: null,
        primaryAction: { id: 'morning-checkin', label: 'Morning Check-In' },
        secondaryAction: templateName
          ? { id: 'stamp-template', label: `Stamp ${templateName}` }
          : { id: 'add-block', label: 'Add Block' },
        activeBlock: null,
        activeGap: null,
      };
    }

    return {
      kind: 'empty-day',
      eyebrow: 'Today · Blank Slate',
      title: 'No blocks scheduled for today',
      subtitle: templateName
        ? `Stamp ${templateName} (${resolvedTemplate.template?.slots.length ?? 0} slots) or add a block.`
        : 'Assign a Day Template or add your first block.',
      breadcrumbNote: null,
      progressPct: null,
      primaryAction: templateName
        ? { id: 'stamp-template', label: `Stamp ${templateName}` }
        : { id: 'add-block', label: 'Add Block' },
      secondaryAction: !dailyLog?.morningCheckedIn
        ? { id: 'morning-checkin', label: 'Morning Check-In' }
        : { id: 'add-block', label: 'Add Block' },
      activeBlock: null,
      activeGap: null,
    };
  }

  // 3. Morning check-in prompt when blocks exist but morning check-in is not yet done
  if (!dailyLog?.morningCheckedIn && nowMinute < MORNING_CUTOFF_MINUTE && !morningDismissed) {
    return {
      kind: 'morning-checkin',
      eyebrow: 'Morning · Check-In',
      title: 'How rested are your 5 reserves?',
      subtitle: 'Take 10 seconds to calibrate today’s starting energy before diving in.',
      breadcrumbNote: null,
      progressPct: null,
      primaryAction: { id: 'morning-checkin', label: 'Morning Check-In' },
      secondaryAction: { id: 'dismiss-morning', label: 'Skip for now' },
      activeBlock: null,
      activeGap: null,
    };
  }

  // Locate active block or open gap at nowMinute
  const activeBlock =
    blocks.find((b) => b.status !== 'skipped' && isMinuteInsideBlock(b, nowMinute)) ?? null;
  const openGaps = findOpenGaps(blocks, MIN_FOCUS_GAP_MINUTES);
  const activeGap =
    openGaps.find((g) => nowMinute >= g.startMinute && nowMinute < g.endMinute) ?? null;

  // 4. Evening Wrap-Up (do not interrupt an active planned project/routine work block)
  const inActiveWorkBlock =
    activeBlock !== null &&
    activeBlock.status === 'planned' &&
    (activeBlock.role === 'project' || activeBlock.role === 'routine');

  if (nowMinute >= EVENING_START_MINUTE && !dailyLog?.eveningReconciled && !inActiveWorkBlock) {
    const doneCount = blocks.filter((b) => b.status === 'done').length;
    const plannedRemaining = blocks.filter((b) => b.status === 'planned').length;
    return {
      kind: 'evening-wrapup',
      eyebrow: `Evening · ${fmt(nowMinute)}`,
      title: 'Wrap up today',
      subtitle:
        plannedRemaining > 0
          ? `${doneCount} of ${blocks.length} completed · ${plannedRemaining} still to reconcile.`
          : `${doneCount} of ${blocks.length} blocks completed. Leave breadcrumbs for tomorrow.`,
      breadcrumbNote: null,
      progressPct: null,
      primaryAction: { id: 'evening-wrapup', label: 'Evening Wrap-Up' },
      secondaryAction: activeBlock ? { id: 'inspect-block', label: 'Inspect Current' } : null,
      activeBlock,
      activeGap: null,
    };
  }

  // 5. Active Block right now
  if (activeBlock) {
    const prog = computeBlockProgress(activeBlock, nowMinute);
    const linkedTask = activeBlock.taskId ? (tasksById.get(activeBlock.taskId) ?? null) : null;
    const linkedProject = activeBlock.projectId
      ? (projectsById.get(activeBlock.projectId) ?? null)
      : null;
    const nextBlock = findNextUpcomingBlock(blocks, nowMinute);
    const isDone = activeBlock.status === 'done';

    const subtitleParts: string[] = [];
    if (linkedProject) subtitleParts.push(linkedProject.title);
    if (isDone) {
      subtitleParts.push(
        nextBlock ? `Up next: ${nextBlock.label} at ${fmt(nextBlock.startMinute)}` : 'Block done',
      );
    } else {
      subtitleParts.push(`${formatDurationShort(prog.remaining)} remaining`);
    }

    return {
      kind: 'active-block',
      eyebrow: isDone
        ? `Completed · ${fmt(activeBlock.startMinute)} – ${fmt(activeBlock.endMinute)}`
        : `Right Now · ${fmt(activeBlock.startMinute)} – ${fmt(activeBlock.endMinute)}`,
      title: activeBlock.label,
      subtitle: subtitleParts.join(' · '),
      breadcrumbNote: linkedTask?.leftOffNote?.trim() ? linkedTask.leftOffNote.trim() : null,
      progressPct: isDone ? 100 : prog.pct,
      primaryAction: {
        id: 'toggle-block-done',
        label: isDone ? 'Undo Done' : 'Mark Done',
      },
      secondaryAction: { id: 'replan', label: 'Re-Suggest' },
      activeBlock,
      activeGap: null,
    };
  }

  // 6. Currently inside an Open Gap (>= 15m)
  if (activeGap) {
    const gapDur = durationMinutes(activeGap.startMinute, activeGap.endMinute);
    const remainingGap = Math.max(0, activeGap.endMinute - nowMinute);
    return {
      kind: 'open-gap',
      eyebrow: `Open Window · ${fmt(activeGap.startMinute)} – ${fmt(activeGap.endMinute)}`,
      title: `${formatDurationShort(remainingGap)} free right now`,
      subtitle: topGapSuggestion
        ? `Top fit: “${topGapSuggestion.taskTitle}” (${topGapSuggestion.projectTitle})`
        : `${formatDurationShort(gapDur)} open slot — pick a balanced task or take a breather.`,
      breadcrumbNote:
        topGapSuggestion && topGapSuggestion.bonusPoints > 0
          ? `Warm context-saving bonus (+${Math.round(topGapSuggestion.bonusPoints)}) ready to continue.`
          : null,
      progressPct: null,
      primaryAction: { id: 'fill-gap', label: 'Fill Window' },
      secondaryAction: { id: 'auto-fill', label: 'Auto-Fill Day' },
      activeBlock: null,
      activeGap,
    };
  }

  // 7. Calm idle fallback (e.g., skipped current block or evening already reconciled)
  const nextBlock = findNextUpcomingBlock(blocks, nowMinute);
  return {
    kind: 'calm-idle',
    eyebrow: `Today · ${fmt(nowMinute)}`,
    title: nextBlock ? `Up next: ${nextBlock.label}` : 'All caught up for today',
    subtitle: nextBlock
      ? `Starts at ${fmt(nextBlock.startMinute)} (${formatDurationShort(durationMinutes(nextBlock.startMinute, nextBlock.endMinute))}).`
      : dailyLog?.eveningReconciled
        ? 'Evening wrap-up complete. Rest well.'
        : 'All scheduled blocks are done.',
    breadcrumbNote: null,
    progressPct: null,
    primaryAction: !dailyLog?.eveningReconciled
      ? { id: 'evening-wrapup', label: 'Evening Wrap-Up' }
      : { id: 'add-block', label: 'Add Block' },
    secondaryAction: openGaps.length > 0 ? { id: 'auto-fill', label: 'Auto-Fill Open' } : null,
    activeBlock: null,
    activeGap: null,
  };
}
