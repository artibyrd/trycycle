<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  MINUTES_PER_DAY,
  computeClampedResize,
  createStatLevels,
  durationMinutes,
  getEligibleTasks,
  getPrimaryMuscle,
  rankTasksForGap,
  type BlockStatus,
  type RankedTaskSuggestion,
  type TimeBlock,
} from '@trycycle/shared';
import {
  ArrowLeftRight,
  Check,
  CheckCircle2,
  Lock,
  Minus,
  Pencil,
  Plus,
  RotateCcw,
  SkipForward,
  Trash2,
} from 'lucide-vue-next';
import MuscleAccentBar from '@/components/shared/MuscleAccentBar.vue';
import MuscleBipolarGauge from '@/components/shared/MuscleBipolarGauge.vue';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { useProjectsStore } from '@/stores/projects';
import { useScheduleStore } from '@/stores/schedule';
import { useSettingsStore } from '@/stores/settings';
import { formatClockMinute } from '@/utils/timeFormat';

const props = defineProps<{
  open: boolean;
  block: TimeBlock | null;
}>();

const emit = defineEmits<{
  'update:open': [value: boolean];
  edit: [block: TimeBlock];
  deleted: [blockId: string];
}>();

const projectsStore = useProjectsStore();
const scheduleStore = useScheduleStore();
const settingsStore = useSettingsStore();

const showSwapPicker = ref(false);
const confirmDelete = ref(false);

watch(
  () => [props.open, props.block?.id] as const,
  () => {
    showSwapPicker.value = false;
    confirmDelete.value = false;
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

const linkedProject = computed(() => {
  if (!props.block?.projectId) return null;
  return projectsStore.visibleProjects.find((p) => p.id === props.block?.projectId) ?? null;
});

const linkedTask = computed(() => {
  if (!props.block?.taskId) return null;
  return projectsStore.visibleTasks.find((t) => t.id === props.block?.taskId) ?? null;
});

const canCompleteLinkedTask = computed(
  () =>
    linkedProject.value !== null &&
    linkedProject.value.kind === 'project' &&
    linkedTask.value !== null &&
    !linkedTask.value.done,
);

const roleAccentDot = computed(() => {
  if (!props.block) return settingsStore.activePalette.blocked.fill;
  const palette = settingsStore.activePalette;
  if (props.block.role === 'blocked') return palette.blocked.fill;
  if (props.block.role === 'rest') return palette.rest.fill;
  return palette.muscles[getPrimaryMuscle(props.block.statProfile)].fill;
});

const isOvernight = computed(
  () =>
    props.block !== null &&
    props.block.endMinute < props.block.startMinute &&
    props.block.endMinute > 0,
);

const swapCandidates = computed<RankedTaskSuggestion[]>(() => {
  if (!props.block || !showSwapPicker.value) return [];
  const eligible = getEligibleTasks(
    projectsStore.visibleProjects,
    projectsStore.visibleTasks,
    scheduleStore.visibleTimeBlocks,
    props.block.date,
  );
  const todayBlocks = scheduleStore
    .blocksForDate(props.block.date)
    .filter((b) => b.id !== props.block!.id);
  const log = scheduleStore.getDailyLog(props.block.date);
  return rankTasksForGap({
    tasks: eligible.filter((t) => t.id !== props.block!.taskId),
    projects: projectsStore.visibleProjects,
    todayBlocks,
    blocksHistory: scheduleStore.visibleTimeBlocks,
    morningStats: log?.morningStats ?? createStatLevels(100),
    gapStartMinute: props.block.startMinute,
    gapEndMinute: props.block.endMinute,
    nowIso: new Date().toISOString(),
    todayDate: props.block.date,
  }).slice(0, 6);
});

async function handleStatus(status: BlockStatus): Promise<void> {
  if (!props.block) return;
  await scheduleStore.setBlockStatus(props.block.id, status);
}

const dayBlocks = computed(() =>
  props.block ? scheduleStore.blocksForDate(props.block.date) : [],
);

const totalBlockMinutes = computed(() =>
  props.block ? durationMinutes(props.block.startMinute, props.block.endMinute) : 0,
);

const shrinkPreview = computed(() => {
  if (!props.block || totalBlockMinutes.value <= 15) return null;
  const targetEnd = (props.block.endMinute - 15 + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const res = computeClampedResize(props.block, 'end', targetEnd, dayBlocks.value, 15, 15);
  return res.durationMinutes < totalBlockMinutes.value ? res : null;
});

const growPreview = computed(() => {
  if (!props.block || totalBlockMinutes.value >= MINUTES_PER_DAY) return null;
  const targetEnd = (props.block.endMinute + 15) % MINUTES_PER_DAY;
  const res = computeClampedResize(props.block, 'end', targetEnd, dayBlocks.value, 15, 15);
  return res.durationMinutes > totalBlockMinutes.value ? res : null;
});

async function handleResize(delta: 'shrink' | 'grow'): Promise<void> {
  if (!props.block) return;
  const preview = delta === 'shrink' ? shrinkPreview.value : growPreview.value;
  if (!preview) return;
  await scheduleStore.moveOrResizeBlock(props.block.id, preview.startMinute, preview.endMinute);
}

async function handleCompleteTask(): Promise<void> {
  if (!linkedTask.value || linkedTask.value.done) return;
  await projectsStore.toggleTaskDone(linkedTask.value.id);
}

async function handleSwap(suggestion: RankedTaskSuggestion): Promise<void> {
  if (!props.block) return;
  await scheduleStore.swapBlockWithTask(props.block.id, suggestion.task, suggestion.project);
  showSwapPicker.value = false;
}

async function handleDelete(): Promise<void> {
  if (!props.block) return;
  if (!confirmDelete.value) {
    confirmDelete.value = true;
    return;
  }
  const id = props.block.id;
  await scheduleStore.deleteBlock(id);
  emit('deleted', id);
  emit('update:open', false);
}
</script>

<template>
  <Dialog
    :open="props.open && props.block !== null"
    :title="props.block?.label ?? 'Block Details'"
    content-class="max-w-md pt-6"
    @update:open="emit('update:open', $event)"
  >
    <template v-if="props.block" #accent>
      <MuscleAccentBar
        :stat-profile="props.block.statProfile"
        :role="props.block.role"
        height-class="h-[3.5px]"
      />
    </template>

    <div v-if="props.block" class="space-y-3.5" data-testid="block-detail-popover">
      <!-- Quiet Meta Eyebrow (no duplicate Planned pill) -->
      <div
        class="-mt-2 flex flex-wrap items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground"
      >
        <span
          class="h-2 w-2 rounded-full"
          :style="{ backgroundColor: roleAccentDot }"
          aria-hidden="true"
        />
        <span>{{ props.block.role }}</span>
        <span aria-hidden="true">·</span>
        <span class="inline-flex items-center gap-1">
          <Lock v-if="props.block.strictness === 'fixed'" class="h-3 w-3" aria-hidden="true" />
          <ArrowLeftRight v-else class="h-3 w-3" aria-hidden="true" />
          {{ props.block.strictness }}
        </span>
        <template v-if="isOvernight">
          <span aria-hidden="true">·</span>
          <span>Overnight</span>
        </template>
      </div>

      <!-- Merged Time Window + Inline +/- 15m Duration Stepper -->
      <div
        class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface-inset px-3 py-2.5"
      >
        <div>
          <div class="font-mono text-sm font-semibold text-foreground tabular-nums">
            {{ formatClock(props.block.startMinute) }} – {{ formatClock(props.block.endMinute) }}
          </div>
          <div class="text-[11px] text-muted-foreground">
            Duration · {{ formatDuration(props.block.startMinute, props.block.endMinute) }}
          </div>
        </div>

        <div
          class="inline-flex items-center rounded-md border border-border bg-card p-0.5"
          role="group"
          aria-label="Adjust duration"
        >
          <Button
            type="button"
            size="sm"
            variant="ghost"
            class="h-7 px-2 text-xs tabular-nums"
            :disabled="!shrinkPreview"
            data-testid="block-detail-shrink-btn"
            @click="handleResize('shrink')"
          >
            <Minus class="h-3 w-3" aria-hidden="true" />
            15m
          </Button>
          <span class="h-4 w-px bg-border" aria-hidden="true" />
          <Button
            type="button"
            size="sm"
            variant="ghost"
            class="h-7 px-2 text-xs tabular-nums"
            :disabled="!growPreview"
            data-testid="block-detail-grow-btn"
            @click="handleResize('grow')"
          >
            <Plus class="h-3 w-3" aria-hidden="true" />
            15m
          </Button>
        </div>
      </div>

      <!-- Linked Project / Task -->
      <div
        v-if="linkedProject || linkedTask"
        class="space-y-1.5 rounded-lg border border-border bg-surface-inset p-3 text-xs"
      >
        <div class="flex items-center justify-between gap-2">
          <span class="font-medium text-foreground">
            {{ linkedProject?.title ?? 'Linked Task' }}
          </span>
          <Badge v-if="linkedTask" variant="outline">{{ linkedTask.size }}</Badge>
        </div>
        <p v-if="linkedTask" class="text-muted-foreground">{{ linkedTask.title }}</p>
        <Button
          v-if="canCompleteLinkedTask"
          type="button"
          size="sm"
          variant="secondary"
          class="h-7 text-xs"
          data-testid="mark-linked-task-done-btn"
          @click="handleCompleteTask"
        >
          <CheckCircle2 class="h-3.5 w-3.5" aria-hidden="true" />
          Also mark task Done
        </Button>
      </div>

      <!-- Option 1A: Zero-Wrap Bipolar 3-Pip Muscle Gauge -->
      <div class="rounded-lg border border-border bg-surface-inset p-3">
        <MuscleBipolarGauge :stat-profile="props.block.statProfile" />
      </div>

      <!-- Smart Status Action Bar (Primary CTA = Mark Done when planned; Undo banner when resolved) -->
      <div>
        <div v-if="props.block.status === 'planned'" class="grid grid-cols-[1fr_auto] gap-2">
          <Button
            type="button"
            size="sm"
            variant="default"
            data-testid="block-status-done"
            @click="handleStatus('done')"
          >
            <Check class="h-3.5 w-3.5" aria-hidden="true" />
            Mark Done
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            data-testid="block-status-skipped"
            @click="handleStatus('skipped')"
          >
            <SkipForward class="h-3.5 w-3.5" aria-hidden="true" />
            Skip
          </Button>
          <span class="sr-only" data-testid="block-detail-status">planned</span>
        </div>

        <div
          v-else-if="props.block.status === 'done'"
          class="flex items-center justify-between rounded-lg border border-status-success/35 bg-status-success/10 px-3 py-2 text-xs font-semibold text-status-success"
        >
          <span class="inline-flex items-center gap-1.5" data-testid="block-detail-status">
            <Check class="h-3.5 w-3.5" aria-hidden="true" />
            Done
          </span>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            class="h-6 px-2 text-xs text-current hover:bg-status-success/15"
            data-testid="block-status-planned"
            @click="handleStatus('planned')"
          >
            <RotateCcw class="h-3 w-3" aria-hidden="true" />
            Undo
          </Button>
        </div>

        <div
          v-else
          class="flex items-center justify-between rounded-lg border border-status-warning/35 bg-status-warning/10 px-3 py-2 text-xs font-semibold text-status-warning"
        >
          <span class="inline-flex items-center gap-1.5" data-testid="block-detail-status">
            <SkipForward class="h-3.5 w-3.5" aria-hidden="true" />
            Skipped
          </span>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            class="h-6 px-2 text-xs text-current hover:bg-status-warning/15"
            data-testid="block-status-planned"
            @click="handleStatus('planned')"
          >
            <RotateCcw class="h-3 w-3" aria-hidden="true" />
            Undo
          </Button>
        </div>
      </div>

      <!-- Inline Swap Picker for Flexible Blocks -->
      <div v-if="showSwapPicker" class="space-y-2 rounded-lg border border-border p-3">
        <div class="flex items-center justify-between">
          <span class="text-xs font-medium text-foreground">Swap with Eligible Task</span>
          <button
            type="button"
            class="text-xs text-muted-foreground hover:text-foreground cursor-pointer"
            @click="showSwapPicker = false"
          >
            Close
          </button>
        </div>
        <div v-if="swapCandidates.length > 0" class="max-h-44 space-y-1.5 overflow-y-auto">
          <button
            v-for="cand in swapCandidates"
            :key="cand.task.id"
            type="button"
            :data-testid="`swap-candidate-${cand.task.id}`"
            class="flex w-full items-center justify-between rounded-md border border-border px-2.5 py-2 text-left text-xs hover:bg-accent cursor-pointer"
            @click="handleSwap(cand)"
          >
            <div class="min-w-0">
              <div class="truncate font-medium text-foreground">{{ cand.task.title }}</div>
              <div class="truncate text-[11px] text-muted-foreground">{{ cand.project.title }}</div>
            </div>
            <Badge variant="outline" class="ml-2 shrink-0">
              Score {{ Math.round(cand.score) }}
            </Badge>
          </button>
        </div>
        <p v-else class="text-xs text-muted-foreground">No other unblocked tasks available.</p>
      </div>

      <!-- Quiet Footer Actions -->
      <div class="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5">
        <div class="flex items-center gap-2">
          <Button
            v-if="props.block.strictness === 'flexible'"
            type="button"
            size="sm"
            variant="secondary"
            data-testid="block-swap-btn"
            @click="showSwapPicker = !showSwapPicker"
          >
            <ArrowLeftRight class="h-3.5 w-3.5" aria-hidden="true" />
            Swap
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            data-testid="block-edit-btn"
            @click="emit('edit', props.block)"
          >
            <Pencil class="h-3.5 w-3.5" aria-hidden="true" />
            Edit
          </Button>
        </div>

        <Button
          type="button"
          size="sm"
          :variant="confirmDelete ? 'destructive' : 'ghost'"
          :class="
            confirmDelete
              ? ''
              : 'text-muted-foreground hover:bg-destructive/15 hover:text-status-danger'
          "
          data-testid="block-delete-btn"
          @click="handleDelete"
        >
          <Trash2 class="h-3.5 w-3.5" aria-hidden="true" />
          {{ confirmDelete ? 'Confirm Delete' : 'Delete' }}
        </Button>
      </div>
    </div>
  </Dialog>
</template>
