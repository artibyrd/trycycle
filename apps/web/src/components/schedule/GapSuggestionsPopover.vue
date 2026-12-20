<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  DEFAULT_FATIGUE_CONFIG,
  MUSCLE_GROUPS,
  MUSCLE_LABELS,
  MUSCLE_SHORT_LABELS,
  createStatLevels,
  durationMinutes,
  getEligibleTasks,
  rankTasksForGap,
  type RankedTaskSuggestion,
  type StatLevels,
  type TimeBlock,
  type TimeInterval,
} from '@trycycle/shared';
import { AlertTriangle, Plus, Sparkles } from 'lucide-vue-next';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { useProjectsStore } from '@/stores/projects';
import { useScheduleStore } from '@/stores/schedule';
import { useSettingsStore } from '@/stores/settings';
import { formatClockMinute } from '@/utils/timeFormat';

const props = defineProps<{
  open: boolean;
  date: string;
  gap: TimeInterval | null;
}>();

const emit = defineEmits<{
  'update:open': [value: boolean];
  scheduled: [block: TimeBlock];
  'create-custom': [gap: TimeInterval];
  'preview-stats': [stats: StatLevels | null];
}>();

const projectsStore = useProjectsStore();
const scheduleStore = useScheduleStore();
const settingsStore = useSettingsStore();

const hoveredTaskId = ref<string | null>(null);
const schedulingId = ref<string | null>(null);
const scheduleError = ref<string | null>(null);

watch(
  () => [props.open, props.gap?.startMinute, props.gap?.endMinute] as const,
  ([isOpen]) => {
    if (!isOpen) {
      hoveredTaskId.value = null;
      scheduleError.value = null;
      emit('preview-stats', null);
    }
  },
);

function formatClock(minute: number): string {
  return formatClockMinute(minute, settingsStore.use24HourClock);
}

function formatDuration(start: number, end: number): string {
  const mins = durationMinutes(start, end);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

const baselineEndStats = computed<StatLevels>(() => {
  return scheduleStore.daySimulationForDate(props.date).endingStats;
});

const suggestions = computed<RankedTaskSuggestion[]>(() => {
  if (!props.open || !props.gap) return [];
  const eligible = getEligibleTasks(
    projectsStore.visibleProjects,
    projectsStore.visibleTasks,
    scheduleStore.visibleTimeBlocks,
    props.date,
  );
  const log = scheduleStore.getDailyLog(props.date);
  return rankTasksForGap({
    tasks: eligible,
    projects: projectsStore.visibleProjects,
    todayBlocks: scheduleStore.blocksForDate(props.date),
    blocksHistory: scheduleStore.visibleTimeBlocks,
    morningStats: log?.morningStats ?? createStatLevels(100),
    gapStartMinute: props.gap.startMinute,
    gapEndMinute: props.gap.endMinute,
    nowIso: new Date().toISOString(),
    todayDate: props.date,
  });
});

const activePreviewSuggestion = computed<RankedTaskSuggestion | null>(() => {
  if (suggestions.value.length === 0) return null;
  if (hoveredTaskId.value) {
    return (
      suggestions.value.find((s) => s.task.id === hoveredTaskId.value) ??
      suggestions.value[0] ??
      null
    );
  }
  return suggestions.value[0] ?? null;
});

watch(activePreviewSuggestion, (suggestion) => {
  emit('preview-stats', props.open && suggestion ? suggestion.projectedEndStats : null);
});

function setHoverCandidate(taskId: string | null): void {
  hoveredTaskId.value = taskId;
}

async function handleSchedule(suggestion: RankedTaskSuggestion): Promise<void> {
  if (!props.gap) return;
  scheduleError.value = null;
  schedulingId.value = suggestion.task.id;
  try {
    const created = await scheduleStore.createBlock({
      date: props.date,
      label: suggestion.task.title,
      role: suggestion.project.kind === 'recurring' ? 'routine' : 'project',
      strictness: 'flexible',
      startMinute: props.gap.startMinute,
      endMinute: props.gap.endMinute,
      taskId: suggestion.task.id,
      projectId: suggestion.project.id,
      statProfile: suggestion.task.statProfile,
    });
    emit('preview-stats', null);
    emit('scheduled', created);
    emit('update:open', false);
  } catch (err) {
    scheduleError.value = err instanceof Error ? err.message : 'Failed to schedule task.';
  } finally {
    schedulingId.value = null;
  }
}

function handleCustomBlock(): void {
  if (!props.gap) return;
  emit('preview-stats', null);
  emit('create-custom', props.gap);
  emit('update:open', false);
}
</script>

<template>
  <Dialog
    :open="props.open && props.gap !== null"
    title="Fill Open Window"
    :description="
      props.gap
        ? `${formatClock(props.gap.startMinute)} – ${formatClock(props.gap.endMinute)} (${formatDuration(props.gap.startMinute, props.gap.endMinute)}) on ${props.date}`
        : undefined
    "
    content-class="max-w-xl"
    @update:open="emit('update:open', $event)"
  >
    <div v-if="props.gap" class="space-y-4" data-testid="gap-suggestions-popover">
      <!-- Live Projected Health-Bar Preview -->
      <div
        class="rounded-lg border border-border bg-background/60 p-3 space-y-2"
        data-testid="gap-health-preview"
      >
        <div class="flex items-center justify-between text-xs">
          <span class="font-medium text-foreground">
            Projected End-of-Day Reserves
            <span v-if="activePreviewSuggestion" class="text-muted-foreground font-normal">
              · previewing “{{ activePreviewSuggestion.task.title }}”
            </span>
          </span>
        </div>

        <div class="grid gap-1.5 sm:grid-cols-5">
          <div v-for="muscle in MUSCLE_GROUPS" :key="muscle" class="space-y-1">
            <div class="flex items-center justify-between text-[11px]">
              <span :title="MUSCLE_LABELS[muscle]" class="text-muted-foreground">{{
                MUSCLE_SHORT_LABELS[muscle]
              }}</span>
              <span
                class="font-medium tabular-nums"
                :style="{ color: settingsStore.activePalette.muscles[muscle].stroke }"
              >
                {{
                  Math.round(
                    activePreviewSuggestion
                      ? activePreviewSuggestion.projectedEndStats[muscle]
                      : baselineEndStats[muscle],
                  )
                }}%
              </span>
            </div>
            <div class="h-2 w-full rounded-full bg-secondary overflow-hidden">
              <div
                class="h-full rounded-full transition-all"
                :style="{
                  width: `${Math.round(activePreviewSuggestion ? activePreviewSuggestion.projectedEndStats[muscle] : baselineEndStats[muscle])}%`,
                  backgroundColor: settingsStore.activePalette.muscles[muscle].fill,
                }"
              />
            </div>
            <div
              v-if="activePreviewSuggestion"
              class="text-[10px] tabular-nums"
              :class="
                activePreviewSuggestion.projectedEndStats[muscle] <
                DEFAULT_FATIGUE_CONFIG.redZoneThreshold
                  ? 'text-status-danger font-medium'
                  : 'text-muted-foreground'
              "
            >
              <template
                v-if="
                  Math.round(
                    activePreviewSuggestion.projectedEndStats[muscle] - baselineEndStats[muscle],
                  ) !== 0
                "
              >
                {{
                  Math.round(
                    activePreviewSuggestion.projectedEndStats[muscle] - baselineEndStats[muscle],
                  ) > 0
                    ? '+'
                    : ''
                }}{{
                  Math.round(
                    activePreviewSuggestion.projectedEndStats[muscle] - baselineEndStats[muscle],
                  )
                }}
              </template>
              <template v-else>±0</template>
            </div>
          </div>
        </div>
      </div>

      <!-- Ranked Suggestions List -->
      <div v-if="suggestions.length > 0" class="space-y-2 max-h-72 overflow-y-auto pr-1">
        <div
          v-for="(item, idx) in suggestions"
          :key="item.task.id"
          :data-testid="`gap-suggestion-row-${item.task.id}`"
          class="rounded-lg border p-3 transition-colors"
          :class="
            activePreviewSuggestion?.task.id === item.task.id
              ? 'border-primary/70 bg-primary/5'
              : 'border-border bg-card hover:bg-accent/40'
          "
          @mouseenter="setHoverCandidate(item.task.id)"
          @focusin="setHoverCandidate(item.task.id)"
        >
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0 space-y-1">
              <div class="flex flex-wrap items-center gap-1.5">
                <span class="text-xs font-semibold text-primary">#{{ idx + 1 }}</span>
                <span class="text-sm font-medium text-foreground truncate">
                  {{ item.task.title }}
                </span>
                <Badge variant="outline" class="text-[10px]">{{ item.task.size }}</Badge>
                <Badge variant="secondary" class="text-[10px]">{{ item.project.title }}</Badge>
              </div>

              <div class="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span class="text-muted-foreground">Score {{ Math.round(item.score) }}</span>
                <span
                  v-if="item.breakdown.contextSavingBonus > 0"
                  class="inline-flex items-center gap-1 text-status-success"
                >
                  <Sparkles class="h-3 w-3" />
                  Warm +{{ Math.round(item.breakdown.contextSavingBonus) }}
                </span>
                <span
                  v-if="item.contextSwitchedMuscles.length > 0"
                  class="inline-flex items-center gap-1 text-status-warning"
                >
                  <AlertTriangle class="h-3 w-3" />
                  Switch: {{ item.contextSwitchedMuscles.join(', ') }}
                </span>
              </div>
            </div>

            <Button
              type="button"
              size="sm"
              class="shrink-0"
              :data-testid="`schedule-suggestion-btn-${item.task.id}`"
              :disabled="schedulingId !== null"
              @click="handleSchedule(item)"
            >
              Schedule
            </Button>
          </div>
        </div>
      </div>

      <div
        v-else
        data-testid="gap-suggestions-empty"
        class="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground"
      >
        No unblocked tasks available in active projects yet. Add tasks in Projects or schedule a
        custom block below.
      </div>

      <p v-if="scheduleError" class="text-xs text-destructive" role="alert">
        {{ scheduleError }}
      </p>

      <!-- Footer -->
      <div class="flex items-center justify-between pt-2 border-t border-border">
        <Button
          type="button"
          size="sm"
          variant="secondary"
          data-testid="gap-create-custom-btn"
          @click="handleCustomBlock"
        >
          <Plus class="h-3.5 w-3.5" />
          Custom Block
        </Button>
        <Button type="button" size="sm" variant="outline" @click="emit('update:open', false)">
          Close
        </Button>
      </div>
    </div>
  </Dialog>
</template>
