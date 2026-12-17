import { defineStore } from 'pinia';
import {
  addDaysToIsoDate,
  autoFillOpenGaps,
  computeCurrentStatsAtMinute,
  computeProjectMomentum,
  computeRoutineAdherence,
  computeSmartMorningBaseline,
  createStatLevels,
  replanRestOfDay,
  simulateDayStats,
  type AutoFillResult,
  type BlockStatus,
  type DailyLog,
  type ProjectMomentumSummary,
  type ProposedBlock,
  type ReplanResult,
  type RoutineAdherenceSummary,
  type SmartMorningBaseline,
  type StatLevels,
  type TimeBlock,
} from '@trycycle/shared';
import { useProjectsStore } from '@/stores/projects';
import { useScheduleStore, type CreateTimeBlockInput } from '@/stores/schedule';

export interface MorningCheckInSubmission {
  dateStr: string;
  morningStats: StatLevels;
  /** Undefined = leave override unchanged; null = override to no template; string = override to template ID. */
  templateOverrideId?: string | null;
  clearTemplateOverride?: boolean;
  stampTemplate: boolean;
  saveSnapshot: boolean;
}

export interface ApplyDraftPlanInput {
  dateStr: string;
  proposals: readonly ProposedBlock[];
  replacedBlockIds?: readonly string[];
}

export interface EveningBlockReconciliation {
  blockId: string;
  status: BlockStatus;
  startMinute?: number;
  endMinute?: number;
}

export interface EveningWrapUpSubmission {
  dateStr: string;
  blockUpdates: readonly EveningBlockReconciliation[];
  completedTaskIds: readonly string[];
  leftOffNotes: Readonly<Record<string, string>>;
}

export const useDailyLoopStore = defineStore('dailyLoop', () => {
  function getMorningCarryover(dateStr: string): SmartMorningBaseline {
    const schedule = useScheduleStore();
    const yesterdayStr = addDaysToIsoDate(dateStr, -1);
    const yesterdayLog = schedule.getDailyLog(yesterdayStr);
    const yesterdayBlocks = schedule.blocksForDate(yesterdayStr);
    const todayBlocks = schedule.blocksForDate(dateStr);
    return computeSmartMorningBaseline(yesterdayLog, yesterdayBlocks, todayBlocks);
  }

  async function completeMorningCheckIn(
    input: MorningCheckInSubmission,
    nowIso: string = new Date().toISOString(),
  ): Promise<DailyLog> {
    const schedule = useScheduleStore();

    if (input.clearTemplateOverride) {
      await schedule.clearDateTemplateOverride(input.dateStr, nowIso);
    } else if (input.templateOverrideId !== undefined) {
      await schedule.setDateTemplateOverride(input.dateStr, input.templateOverrideId, nowIso);
    }

    if (input.stampTemplate) {
      await schedule.stampTemplateForDate(input.dateStr, nowIso);
    }

    const patch: Parameters<typeof schedule.upsertDailyLogPatch>[1] = {
      morningStats: createStatLevels(input.morningStats),
      morningCheckedIn: true,
    };

    if (input.saveSnapshot) {
      patch.morningPlanSnapshot = schedule.blocksForDate(input.dateStr);
    }

    return schedule.upsertDailyLogPatch(input.dateStr, patch, nowIso);
  }

  function previewAutoFill(
    dateStr: string,
    nowIso: string = new Date().toISOString(),
  ): AutoFillResult {
    const schedule = useScheduleStore();
    const projects = useProjectsStore();
    const log = schedule.getDailyLog(dateStr);
    const yesterdayStr = addDaysToIsoDate(dateStr, -1);

    return autoFillOpenGaps({
      tasks: projects.visibleTasks,
      projects: projects.visibleProjects,
      todayBlocks: schedule.blocksForDate(dateStr),
      previousDayBlocks: schedule.blocksForDate(yesterdayStr),
      blocksHistory: schedule.visibleTimeBlocks,
      morningStats: log?.morningStats ?? createStatLevels(100),
      todayDate: dateStr,
      nowIso,
    });
  }

  function previewReplanRestOfDay(
    dateStr: string,
    currentMinute: number,
    includeFlexible: boolean,
    nowIso: string = new Date().toISOString(),
  ): ReplanResult {
    const schedule = useScheduleStore();
    const projects = useProjectsStore();
    const log = schedule.getDailyLog(dateStr);
    const yesterdayStr = addDaysToIsoDate(dateStr, -1);

    return replanRestOfDay({
      tasks: projects.visibleTasks,
      projects: projects.visibleProjects,
      todayBlocks: schedule.blocksForDate(dateStr),
      previousDayBlocks: schedule.blocksForDate(yesterdayStr),
      blocksHistory: schedule.visibleTimeBlocks,
      morningStats: log?.morningStats ?? createStatLevels(100),
      todayDate: dateStr,
      nowIso,
      currentMinute,
      includeFlexible,
    });
  }

  async function applyDraftPlan(
    input: ApplyDraftPlanInput,
    nowIso: string = new Date().toISOString(),
  ): Promise<TimeBlock[]> {
    const schedule = useScheduleStore();
    const create: CreateTimeBlockInput[] = input.proposals.map((p) => ({
      date: input.dateStr,
      label: p.label,
      role: p.role,
      strictness: 'flexible',
      startMinute: p.startMinute,
      endMinute: p.endMinute,
      status: 'planned',
      taskId: p.taskId,
      projectId: p.projectId,
      statProfile: { ...p.statProfile },
    }));

    return schedule.applyBlockBatch(
      {
        create,
        deleteIds: input.replacedBlockIds ?? [],
      },
      nowIso,
    );
  }

  async function completeEveningWrapUp(
    input: EveningWrapUpSubmission,
    nowIso: string = new Date().toISOString(),
  ): Promise<DailyLog> {
    const schedule = useScheduleStore();
    const projects = useProjectsStore();

    for (const upd of input.blockUpdates) {
      const existing = schedule.blocksForDate(input.dateStr).find((b) => b.id === upd.blockId);
      if (!existing) continue;
      const changed =
        existing.status !== upd.status ||
        (upd.startMinute !== undefined && existing.startMinute !== upd.startMinute) ||
        (upd.endMinute !== undefined && existing.endMinute !== upd.endMinute);
      if (!changed) continue;
      await schedule.updateBlock(
        upd.blockId,
        {
          status: upd.status,
          startMinute: upd.startMinute ?? existing.startMinute,
          endMinute: upd.endMinute ?? existing.endMinute,
        },
        nowIso,
      );
    }

    const completedSet = new Set(input.completedTaskIds);
    for (const taskId of completedSet) {
      const task = projects.visibleTasks.find((t) => t.id === taskId);
      if (task && !task.done) {
        await projects.toggleTaskDone(taskId, nowIso);
      }
    }

    for (const [taskId, rawNote] of Object.entries(input.leftOffNotes)) {
      if (completedSet.has(taskId)) continue;
      const task = projects.visibleTasks.find((t) => t.id === taskId);
      if (!task) continue;
      const trimmed = rawNote.trim();
      if (trimmed !== task.leftOffNote) {
        await projects.setTaskLeftOffNote(taskId, trimmed, nowIso);
      }
    }

    const log = schedule.getDailyLog(input.dateStr);
    const morningStats = log?.morningStats ?? createStatLevels(100);
    const endingStats = simulateDayStats(
      morningStats,
      schedule.blocksForDate(input.dateStr),
    ).endingStats;

    return schedule.upsertDailyLogPatch(
      input.dateStr,
      {
        eveningReconciled: true,
        endingStats,
      },
      nowIso,
    );
  }

  function currentStatsForDate(dateStr: string, currentMinute: number): StatLevels {
    const schedule = useScheduleStore();
    const log = schedule.getDailyLog(dateStr);
    const morningStats = log?.morningStats ?? createStatLevels(100);
    return computeCurrentStatsAtMinute(
      morningStats,
      schedule.blocksForDate(dateStr),
      currentMinute,
    );
  }

  function adherenceForDate(dateStr: string): RoutineAdherenceSummary {
    const schedule = useScheduleStore();
    return computeRoutineAdherence(
      schedule.blocksForDate(dateStr),
      schedule.visibleTimeBlocks,
      dateStr,
    );
  }

  function momentumSummary(
    dateStr: string,
    nowIso: string = new Date().toISOString(),
  ): ProjectMomentumSummary {
    const schedule = useScheduleStore();
    const projects = useProjectsStore();
    const log = schedule.getDailyLog(dateStr);
    const currentStats = log?.morningStats ?? createStatLevels(100);
    return computeProjectMomentum(
      projects.visibleProjects,
      projects.visibleTasks,
      schedule.visibleTimeBlocks,
      currentStats,
      nowIso,
    );
  }

  return {
    getMorningCarryover,
    completeMorningCheckIn,
    previewAutoFill,
    previewReplanRestOfDay,
    applyDraftPlan,
    completeEveningWrapUp,
    currentStatsForDate,
    adherenceForDate,
    momentumSummary,
  };
});
