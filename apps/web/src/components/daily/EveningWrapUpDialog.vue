<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  DEFAULT_FATIGUE_CONFIG,
  MINUTES_PER_DAY,
  MUSCLE_GROUPS,
  MUSCLE_LABELS,
  MUSCLE_SHORT_LABELS,
  computeClampedResize,
  createStatLevels,
  durationMinutes,
  simulateDayStats,
  type BlockStatus,
  type DailyLog,
  type MuscleGroup,
  type StatLevels,
  type TimeBlock,
} from '@trycycle/shared';
import {
  AlertTriangle,
  BookmarkCheck,
  Check,
  Clock,
  Minus,
  Moon,
  Plus,
  SkipForward,
} from 'lucide-vue-next';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { useDailyLoopStore, type EveningBlockReconciliation } from '@/stores/dailyLoop';
import { useProjectsStore } from '@/stores/projects';
import { useScheduleStore } from '@/stores/schedule';
import { useSettingsStore } from '@/stores/settings';
import { formatClockMinute } from '@/utils/timeFormat';

const props = defineProps<{ open: boolean; date: string }>();
const emit = defineEmits<{ 'update:open': [value: boolean]; completed: [log: DailyLog] }>();

const dailyLoopStore = useDailyLoopStore();
const projectsStore = useProjectsStore();
const scheduleStore = useScheduleStore();
const settingsStore = useSettingsStore();

interface LinkedTaskEntry {
  taskId: string;
  taskTitle: string;
  projectTitle: string;
}

const STATUS_OPTIONS: ReadonlyArray<{ value: BlockStatus; label: string; activeClass: string }> = [
  {
    value: 'done',
    label: 'Done',
    activeClass: 'border-emerald-500/60 bg-emerald-500/20 text-emerald-200',
  },
  {
    value: 'skipped',
    label: 'Skipped',
    activeClass: 'border-amber-500/60 bg-amber-500/20 text-amber-200',
  },
  {
    value: 'planned',
    label: 'Planned',
    activeClass: 'border-primary/60 bg-primary/15 text-foreground',
  },
];

const blockDrafts = ref<TimeBlock[]>([]);
const completedTaskIds = ref<Set<string>>(new Set());
const leftOffNotes = ref<Record<string, string>>({});
const saving = ref(false);
const submitError = ref<string | null>(null);

const formatClock = (minute: number) => formatClockMinute(minute, settingsStore.use24HourClock);

function formatDuration(start: number, end: number): string {
  const mins = durationMinutes(start, end);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h === 0 ? `${m}m` : m === 0 ? `${h}h` : `${h}h ${m}m`;
}

const isOvernight = (start: number, end: number) => end < start && end > 0;

function initializeDrafts(): void {
  submitError.value = null;
  const blocks = scheduleStore.blocksForDate(props.date);
  blockDrafts.value = blocks.map((b) => ({ ...b, statProfile: { ...b.statProfile } }));

  completedTaskIds.value = new Set();
  const nextNotes: Record<string, string> = {};
  for (const block of blocks) {
    if (!block.taskId) continue;
    const task = projectsStore.visibleTasks.find((t) => t.id === block.taskId);
    if (!task || task.done) continue;
    const project = projectsStore.visibleProjects.find((p) => p.id === task.projectId);
    if (!project || project.kind === 'recurring') continue;
    if (!(task.id in nextNotes)) {
      nextNotes[task.id] = task.leftOffNote;
    }
  }
  leftOffNotes.value = nextNotes;
}

watch(
  () => [props.open, props.date] as const,
  ([isOpen]) => {
    if (isOpen) initializeDrafts();
  },
  { immediate: true },
);

const linkedUnfinishedTasks = computed<LinkedTaskEntry[]>(() => {
  const seen = new Set<string>();
  const entries: LinkedTaskEntry[] = [];
  for (const draft of blockDrafts.value) {
    if (!draft.taskId || seen.has(draft.taskId)) continue;
    const task = projectsStore.visibleTasks.find((t) => t.id === draft.taskId);
    if (!task || task.done) continue;
    const project = projectsStore.visibleProjects.find((p) => p.id === task.projectId);
    if (!project || project.kind === 'recurring') continue;
    seen.add(task.id);
    entries.push({ taskId: task.id, taskTitle: task.title, projectTitle: project.title });
  }
  return entries;
});

const liveEndingStats = computed<StatLevels>(() => {
  const morningStats = scheduleStore.getDailyLog(props.date)?.morningStats ?? createStatLevels(100);
  return simulateDayStats(morningStats, blockDrafts.value).endingStats;
});

const redZoneMuscles = computed<MuscleGroup[]>(() =>
  MUSCLE_GROUPS.filter((m) => liveEndingStats.value[m] < DEFAULT_FATIGUE_CONFIG.redZoneThreshold),
);

function setBlockStatus(blockId: string, status: BlockStatus): void {
  blockDrafts.value = blockDrafts.value.map((d) => (d.id === blockId ? { ...d, status } : d));
}

function getResizePreview(draft: TimeBlock, deltaMinutes: -15 | 15) {
  const dur = durationMinutes(draft.startMinute, draft.endMinute);
  if ((deltaMinutes < 0 && dur <= 15) || (deltaMinutes > 0 && dur >= MINUTES_PER_DAY)) return null;
  const targetEnd = (draft.endMinute + deltaMinutes + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const others = blockDrafts.value.filter((b) => b.id !== draft.id);
  const res = computeClampedResize(draft, 'end', targetEnd, others, 15, 15);
  if (
    (deltaMinutes < 0 && res.durationMinutes >= dur) ||
    (deltaMinutes > 0 && res.durationMinutes <= dur)
  ) {
    return null;
  }
  return res;
}

function nudgeDuration(draft: TimeBlock, deltaMinutes: -15 | 15): void {
  const preview = getResizePreview(draft, deltaMinutes);
  if (!preview) return;
  blockDrafts.value = blockDrafts.value.map((d) =>
    d.id === draft.id
      ? { ...d, startMinute: preview.startMinute, endMinute: preview.endMinute }
      : d,
  );
}

function toggleCompleteTask(taskId: string): void {
  const next = new Set(completedTaskIds.value);
  if (next.has(taskId)) next.delete(taskId);
  else next.add(taskId);
  completedTaskIds.value = next;
}

function setLeftOffNote(taskId: string, value: string): void {
  leftOffNotes.value = { ...leftOffNotes.value, [taskId]: value };
}

async function handleSubmit(): Promise<void> {
  submitError.value = null;
  saving.value = true;
  try {
    const blockUpdates: EveningBlockReconciliation[] = blockDrafts.value.map((d) => ({
      blockId: d.id,
      status: d.status,
      startMinute: d.startMinute,
      endMinute: d.endMinute,
    }));

    const saved = await dailyLoopStore.completeEveningWrapUp({
      dateStr: props.date,
      blockUpdates,
      completedTaskIds: Array.from(completedTaskIds.value),
      leftOffNotes: { ...leftOffNotes.value },
    });

    emit('completed', saved);
    emit('update:open', false);
  } catch (err) {
    submitError.value = err instanceof Error ? err.message : 'Failed to save evening wrap-up.';
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <Dialog
    :open="props.open"
    title="Evening Wrap-Up"
    :description="`How did ${props.date} go? Reconcile blocks and leave breadcrumbs for tomorrow.`"
    content-class="max-w-2xl"
    @update:open="emit('update:open', $event)"
  >
    <form class="space-y-4" data-testid="evening-wrapup-dialog" @submit.prevent="handleSubmit">
      <!-- Live Ending 5-Stat Summary -->
      <div
        class="rounded-lg border p-3 space-y-2"
        :class="
          redZoneMuscles.length > 0
            ? 'border-rose-500/40 bg-rose-500/5'
            : 'border-border bg-background/60'
        "
        data-testid="wrapup-ending-stats"
      >
        <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span class="font-medium text-foreground">Projected Ending Reserves</span>
          <span
            v-if="redZoneMuscles.length > 0"
            data-testid="wrapup-redzone-warning"
            class="inline-flex items-center gap-1 text-status-danger font-medium"
          >
            <AlertTriangle class="h-3.5 w-3.5 text-status-danger" />
            Carryover fatigue (&lt;{{ DEFAULT_FATIGUE_CONFIG.redZoneThreshold }}%):
            <span class="capitalize">{{ redZoneMuscles.join(', ') }}</span>
          </span>
        </div>

        <div class="grid gap-2 sm:grid-cols-5">
          <div v-for="muscle in MUSCLE_GROUPS" :key="muscle" class="space-y-1">
            <div class="flex items-center justify-between text-[11px]">
              <span :title="MUSCLE_LABELS[muscle]" class="text-muted-foreground">{{
                MUSCLE_SHORT_LABELS[muscle]
              }}</span>
              <span
                :data-testid="`wrapup-ending-stat-${muscle}`"
                class="font-semibold tabular-nums"
                :class="
                  liveEndingStats[muscle] < DEFAULT_FATIGUE_CONFIG.redZoneThreshold
                    ? 'text-status-danger'
                    : ''
                "
                :style="
                  liveEndingStats[muscle] >= DEFAULT_FATIGUE_CONFIG.redZoneThreshold
                    ? { color: settingsStore.activePalette.muscles[muscle].stroke }
                    : undefined
                "
              >
                {{ Math.round(liveEndingStats[muscle]) }}%
              </span>
            </div>
            <div class="h-2 w-full rounded-full bg-secondary overflow-hidden">
              <div
                class="h-full rounded-full transition-all"
                :style="{
                  width: `${Math.round(liveEndingStats[muscle])}%`,
                  backgroundColor:
                    liveEndingStats[muscle] < DEFAULT_FATIGUE_CONFIG.redZoneThreshold
                      ? '#F43F5E'
                      : settingsStore.activePalette.muscles[muscle].fill,
                }"
              />
            </div>
          </div>
        </div>
      </div>

      <!-- Scheduled Blocks Reconciliation List -->
      <div class="space-y-2">
        <span class="text-xs font-medium text-foreground">
          Blocks on {{ props.date }} ({{ blockDrafts.length }})
        </span>

        <div v-if="blockDrafts.length > 0" class="space-y-2 max-h-64 overflow-y-auto pr-1">
          <div
            v-for="draft in blockDrafts"
            :key="draft.id"
            class="rounded-lg border border-border bg-card/80 p-3 space-y-2"
            :class="draft.status === 'skipped' ? 'opacity-65' : ''"
          >
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="min-w-0 flex flex-wrap items-center gap-1.5">
                <span
                  class="inline-flex items-center gap-1 font-mono text-xs text-foreground tabular-nums"
                >
                  <Clock class="h-3 w-3 text-muted-foreground" />
                  {{ formatClock(draft.startMinute) }} – {{ formatClock(draft.endMinute) }}
                </span>
                <span class="text-[11px] text-muted-foreground tabular-nums">
                  ({{ formatDuration(draft.startMinute, draft.endMinute) }})
                </span>
                <Badge
                  v-if="isOvernight(draft.startMinute, draft.endMinute)"
                  variant="warning"
                  class="text-[10px]"
                >
                  <Moon class="h-2.5 w-2.5" />
                  Overnight
                </Badge>
                <span class="text-sm font-medium text-foreground truncate">{{ draft.label }}</span>
              </div>

              <div
                class="inline-flex items-center rounded-md border border-border bg-background/60 p-0.5"
              >
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  class="h-6 px-1.5 text-[11px] tabular-nums"
                  :data-testid="`wrapup-shrink-${draft.id}`"
                  :disabled="getResizePreview(draft, -15) === null"
                  @click="nudgeDuration(draft, -15)"
                >
                  <Minus class="h-3 w-3" />
                  15m
                </Button>
                <span class="h-3.5 w-px bg-border" aria-hidden="true" />
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  class="h-6 px-1.5 text-[11px] tabular-nums"
                  :data-testid="`wrapup-grow-${draft.id}`"
                  :disabled="getResizePreview(draft, 15) === null"
                  @click="nudgeDuration(draft, 15)"
                >
                  <Plus class="h-3 w-3" />
                  15m
                </Button>
              </div>
            </div>

            <div class="flex flex-wrap items-center gap-1.5">
              <button
                v-for="opt in STATUS_OPTIONS"
                :key="opt.value"
                type="button"
                :data-testid="`wrapup-status-${draft.id}-${opt.value}`"
                :aria-pressed="draft.status === opt.value"
                class="inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer"
                :class="
                  draft.status === opt.value
                    ? opt.activeClass
                    : 'border-border bg-background/60 text-muted-foreground hover:text-foreground'
                "
                @click="setBlockStatus(draft.id, opt.value)"
              >
                <Check v-if="opt.value === 'done'" class="h-3 w-3" />
                <SkipForward v-else-if="opt.value === 'skipped'" class="h-3 w-3" />
                {{ opt.label }}
              </button>
            </div>
          </div>
        </div>

        <div
          v-else
          data-testid="wrapup-empty-blocks"
          class="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground"
        >
          No blocks scheduled on {{ props.date }}. You can still complete wrap-up to record your
          ending baseline for tomorrow.
        </div>
      </div>

      <!-- Linked Unfinished One-Off Project Tasks -->
      <div
        v-if="linkedUnfinishedTasks.length > 0"
        class="space-y-2 rounded-lg border border-border bg-background/50 p-3"
      >
        <div class="inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
          <BookmarkCheck class="h-3.5 w-3.5 text-primary" />
          Unfinished Project Tasks — Breadcrumbs for Tomorrow
        </div>

        <div class="space-y-2.5">
          <div
            v-for="entry in linkedUnfinishedTasks"
            :key="entry.taskId"
            class="rounded-md border border-border bg-card/60 p-2.5 space-y-2"
          >
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="flex flex-wrap items-center gap-1.5 min-w-0">
                <span class="text-xs font-medium text-foreground truncate">
                  {{ entry.taskTitle }}
                </span>
                <Badge variant="secondary" class="text-[10px]">{{ entry.projectTitle }}</Badge>
              </div>

              <label
                class="inline-flex items-center gap-1.5 text-xs text-foreground cursor-pointer"
              >
                <input
                  type="checkbox"
                  :data-testid="`wrapup-complete-task-${entry.taskId}`"
                  :checked="completedTaskIds.has(entry.taskId)"
                  class="h-3.5 w-3.5 rounded border-input accent-primary cursor-pointer"
                  @change="toggleCompleteTask(entry.taskId)"
                />
                <span>Mark task Done</span>
              </label>
            </div>

            <input
              type="text"
              :data-testid="`wrapup-leftoff-${entry.taskId}`"
              :value="leftOffNotes[entry.taskId] ?? ''"
              :disabled="completedTaskIds.has(entry.taskId)"
              :aria-label="`Where I left off on ${entry.taskTitle}`"
              placeholder="Where I left off (helps Context-Saving Bonus tomorrow)..."
              class="h-8 w-full rounded-md border border-input bg-background px-2.5 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
              @input="setLeftOffNote(entry.taskId, ($event.target as HTMLInputElement).value)"
            />
          </div>
        </div>
      </div>

      <p v-if="submitError" class="text-xs text-destructive" role="alert">
        {{ submitError }}
      </p>

      <div class="flex items-center justify-end gap-2 pt-2 border-t border-border">
        <Button
          type="button"
          variant="outline"
          size="sm"
          data-testid="wrapup-cancel-btn"
          @click="emit('update:open', false)"
        >
          Cancel
        </Button>
        <Button type="submit" size="sm" data-testid="wrapup-submit-btn" :disabled="saving">
          Complete Wrap-Up
        </Button>
      </div>
    </form>
  </Dialog>
</template>
