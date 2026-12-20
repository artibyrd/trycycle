<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  MINUTES_PER_DAY,
  MUSCLE_GROUPS,
  computeClampedResize,
  createStatLevels,
  durationMinutes,
  getEligibleTasks,
  rankTasksForGap,
  type BlockStatus,
  type RankedTaskSuggestion,
  type TimeBlock,
} from '@trycycle/shared';
import {
  ArrowLeftRight,
  Check,
  CheckCircle2,
  Clock,
  Lock,
  Minus,
  Pencil,
  Plus,
  SkipForward,
  Trash2,
} from 'lucide-vue-next';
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

const nonZeroMuscles = computed(() => {
  if (!props.block) return [];
  return MUSCLE_GROUPS.filter((m) => props.block!.statProfile[m] !== 0).map((muscle) => ({
    muscle,
    value: props.block!.statProfile[muscle],
    swatch: settingsStore.activePalette.muscles[muscle],
  }));
});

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
    :description="
      props.block
        ? `${formatClock(props.block.startMinute)} – ${formatClock(props.block.endMinute)} (${formatDuration(props.block.startMinute, props.block.endMinute)})`
        : undefined
    "
    content-class="max-w-md"
    @update:open="emit('update:open', $event)"
  >
    <div v-if="props.block" class="space-y-4" data-testid="block-detail-popover">
      <!-- Meta Badges -->
      <div class="flex flex-wrap items-center gap-1.5">
        <Badge variant="outline" class="capitalize">{{ props.block.role }}</Badge>
        <Badge variant="secondary" class="inline-flex items-center gap-1 capitalize">
          <Lock v-if="props.block.strictness === 'fixed'" class="h-3 w-3" />
          <ArrowLeftRight v-else class="h-3 w-3" />
          {{ props.block.strictness }}
        </Badge>
        <Badge
          :variant="
            props.block.status === 'done'
              ? 'success'
              : props.block.status === 'skipped'
                ? 'warning'
                : 'outline'
          "
          class="capitalize"
          data-testid="block-detail-status"
        >
          {{ props.block.status }}
        </Badge>
        <Badge
          v-if="props.block.endMinute < props.block.startMinute && props.block.endMinute > 0"
          variant="outline"
        >
          Overnight
        </Badge>
      </div>

      <!-- Linked Project / Task -->
      <div
        v-if="linkedProject || linkedTask"
        class="rounded-lg border border-border bg-background/60 p-3 text-xs space-y-1.5"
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
          <CheckCircle2 class="h-3.5 w-3.5" />
          Also mark task Done
        </Button>
      </div>

      <!-- 5-Stat Impact Chips -->
      <div class="space-y-1.5">
        <span class="text-xs font-medium text-muted-foreground">5-Muscle Impact (per hour)</span>
        <div v-if="nonZeroMuscles.length > 0" class="flex flex-wrap gap-1.5">
          <span
            v-for="item in nonZeroMuscles"
            :key="item.muscle"
            class="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize"
            :style="{
              backgroundColor: item.swatch.mutedBg,
              borderColor: item.swatch.fill,
              color: item.swatch.text,
            }"
          >
            <span class="h-2 w-2 rounded-full" :style="{ backgroundColor: item.swatch.fill }" />
            {{ item.muscle }} {{ item.value > 0 ? `+${item.value}` : item.value }}
          </span>
        </div>
        <p v-else class="text-xs text-muted-foreground">Neutral fatigue impact (all 0).</p>
      </div>

      <!-- Status Actions -->
      <div class="space-y-1.5">
        <span class="text-xs font-medium text-muted-foreground">Block Status</span>
        <div class="grid grid-cols-3 gap-2">
          <Button
            type="button"
            size="sm"
            :variant="props.block.status === 'done' ? 'default' : 'outline'"
            data-testid="block-status-done"
            @click="handleStatus('done')"
          >
            <Check class="h-3.5 w-3.5" />
            Done
          </Button>
          <Button
            type="button"
            size="sm"
            :variant="props.block.status === 'planned' ? 'default' : 'outline'"
            data-testid="block-status-planned"
            @click="handleStatus('planned')"
          >
            <Clock class="h-3.5 w-3.5" />
            Planned
          </Button>
          <Button
            type="button"
            size="sm"
            :variant="props.block.status === 'skipped' ? 'default' : 'outline'"
            data-testid="block-status-skipped"
            @click="handleStatus('skipped')"
          >
            <SkipForward class="h-3.5 w-3.5" />
            Skip
          </Button>
        </div>
      </div>

      <!-- Quick Duration Nudge (Touch & Mobile friendly) -->
      <div class="flex items-center justify-between gap-2">
        <span class="text-xs font-medium text-muted-foreground">Adjust Duration</span>
        <div
          class="inline-flex items-center rounded-md border border-border bg-background/60 p-0.5"
        >
          <Button
            type="button"
            size="sm"
            variant="ghost"
            class="h-7 px-2.5 text-xs tabular-nums"
            :disabled="!shrinkPreview"
            data-testid="block-detail-shrink-btn"
            @click="handleResize('shrink')"
          >
            <Minus class="h-3 w-3" />
            15m
          </Button>
          <span class="h-4 w-px bg-border" aria-hidden="true" />
          <Button
            type="button"
            size="sm"
            variant="ghost"
            class="h-7 px-2.5 text-xs tabular-nums"
            :disabled="!growPreview"
            data-testid="block-detail-grow-btn"
            @click="handleResize('grow')"
          >
            <Plus class="h-3 w-3" />
            15m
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
        <div v-if="swapCandidates.length > 0" class="space-y-1.5 max-h-44 overflow-y-auto">
          <button
            v-for="cand in swapCandidates"
            :key="cand.task.id"
            type="button"
            :data-testid="`swap-candidate-${cand.task.id}`"
            class="w-full flex items-center justify-between rounded-md border border-border px-2.5 py-2 text-left text-xs hover:bg-accent cursor-pointer"
            @click="handleSwap(cand)"
          >
            <div class="min-w-0">
              <div class="font-medium truncate text-foreground">{{ cand.task.title }}</div>
              <div class="text-[11px] text-muted-foreground truncate">{{ cand.project.title }}</div>
            </div>
            <Badge variant="outline" class="shrink-0 ml-2"
              >Score {{ Math.round(cand.score) }}</Badge
            >
          </button>
        </div>
        <p v-else class="text-xs text-muted-foreground">No other unblocked tasks available.</p>
      </div>

      <!-- Footer Actions -->
      <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border">
        <div class="flex items-center gap-2">
          <Button
            v-if="props.block.strictness === 'flexible'"
            type="button"
            size="sm"
            variant="secondary"
            data-testid="block-swap-btn"
            @click="showSwapPicker = !showSwapPicker"
          >
            <ArrowLeftRight class="h-3.5 w-3.5" />
            Swap
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            data-testid="block-edit-btn"
            @click="emit('edit', props.block)"
          >
            <Pencil class="h-3.5 w-3.5" />
            Edit
          </Button>
        </div>

        <Button
          type="button"
          size="sm"
          :variant="confirmDelete ? 'destructive' : 'ghost'"
          data-testid="block-delete-btn"
          @click="handleDelete"
        >
          <Trash2 class="h-3.5 w-3.5" />
          {{ confirmDelete ? 'Confirm Delete' : 'Delete' }}
        </Button>
      </div>
    </div>
  </Dialog>
</template>
