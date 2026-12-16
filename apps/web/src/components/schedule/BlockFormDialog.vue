<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  MINUTES_PER_DAY,
  createStatVector,
  durationMinutes,
  validateTimeBlockPlacement,
  type BlockRole,
  type StatVector,
  type Strictness,
  type TimeBlock,
} from '@trycycle/shared';
import { AlertTriangle, ArrowLeftRight, Link2, Lock, Unlink } from 'lucide-vue-next';
import StatProfileEditor from '@/components/shared/StatProfileEditor.vue';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { useProjectsStore } from '@/stores/projects';
import { useScheduleStore } from '@/stores/schedule';

const props = withDefaults(
  defineProps<{
    open: boolean;
    mode: 'create' | 'edit';
    date: string;
    initialBlock?: TimeBlock | null;
    initialRange?: { startMinute: number; endMinute: number } | null;
    existingBlocks: readonly TimeBlock[];
  }>(),
  {
    initialBlock: null,
    initialRange: null,
  },
);

const emit = defineEmits<{
  'update:open': [value: boolean];
  saved: [block: TimeBlock];
}>();

const projectsStore = useProjectsStore();
const scheduleStore = useScheduleStore();

const ROLE_OPTIONS: ReadonlyArray<{ value: BlockRole; label: string; hint: string }> = [
  { value: 'blocked', label: 'Blocked', hint: 'Fixed obligation (work, appointments)' },
  { value: 'routine', label: 'Routine', hint: 'Recurring habit or upkeep' },
  { value: 'project', label: 'Project', hint: 'Focused project work window' },
  { value: 'rest', label: 'Rest', hint: 'Sleep, recovery, or downtime' },
];

const START_OPTIONS: ReadonlyArray<{ value: number; label: string }> = Array.from(
  { length: 96 },
  (_, i) => {
    const mins = i * 15;
    return { value: mins, label: formatClockTime(mins) };
  },
);

const END_OPTIONS: ReadonlyArray<{ value: number; label: string }> = [
  ...START_OPTIONS,
  { value: MINUTES_PER_DAY, label: '24:00' },
];

function formatClockTime(minute: number): string {
  const clamped = Math.max(0, Math.min(MINUTES_PER_DAY, Math.round(minute)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function formatDurationBadge(start: number, end: number): string {
  const mins = durationMinutes(start, end);
  if (mins === 0) {
    return '0h 00m (Zero duration)';
  }
  const hours = Math.floor(mins / 60);
  const rem = mins % 60;
  const base = `${hours}h ${String(rem).padStart(2, '0')}m`;
  return end < start && end > 0 ? `${base} · Overnight` : base;
}

const label = ref('');
const role = ref<BlockRole>('project');
const strictness = ref<Strictness>('flexible');
const startMinute = ref<number>(540);
const endMinute = ref<number>(600);
const taskId = ref<string | null>(null);
const projectId = ref<string | null>(null);
const statProfile = ref<StatVector>(createStatVector());
const submitError = ref<string | null>(null);
const saving = ref(false);

const linkableTasks = computed(() => {
  const activeProjects = new Map(projectsStore.activeProjects.map((p) => [p.id, p]));
  return projectsStore.visibleTasks
    .filter((t) => !t.done && activeProjects.has(t.projectId))
    .map((t) => ({
      task: t,
      project: activeProjects.get(t.projectId)!,
    }))
    .sort(
      (a, b) =>
        a.project.title.localeCompare(b.project.title) || a.task.title.localeCompare(b.task.title),
    );
});

watch(
  () => [props.open, props.mode, props.initialBlock, props.initialRange] as const,
  ([isOpen]) => {
    if (!isOpen) return;
    submitError.value = null;
    if (props.mode === 'edit' && props.initialBlock) {
      label.value = props.initialBlock.label;
      role.value = props.initialBlock.role;
      strictness.value = props.initialBlock.strictness;
      startMinute.value = props.initialBlock.startMinute;
      endMinute.value = props.initialBlock.endMinute;
      taskId.value = props.initialBlock.taskId;
      projectId.value = props.initialBlock.projectId;
      statProfile.value = createStatVector(props.initialBlock.statProfile);
    } else {
      label.value = '';
      role.value = 'project';
      strictness.value = 'flexible';
      startMinute.value = props.initialRange?.startMinute ?? 540;
      endMinute.value = props.initialRange?.endMinute ?? 600;
      taskId.value = null;
      projectId.value = null;
      statProfile.value = createStatVector();
    }
  },
  { immediate: true },
);

const overlapConflicts = computed(() => {
  return validateTimeBlockPlacement(
    {
      id: props.mode === 'edit' ? props.initialBlock?.id : '__draft__',
      label: label.value,
      startMinute: startMinute.value,
      endMinute: endMinute.value,
    },
    props.existingBlocks,
  );
});

const durationLabel = computed(() => formatDurationBadge(startMinute.value, endMinute.value));
const hasZeroDuration = computed(() => durationMinutes(startMinute.value, endMinute.value) <= 0);

function handleTaskSelect(event: Event): void {
  const value = (event.target as HTMLSelectElement).value;
  if (!value) {
    taskId.value = null;
    projectId.value = null;
    return;
  }
  const match = linkableTasks.value.find((entry) => entry.task.id === value);
  if (!match) return;
  taskId.value = match.task.id;
  projectId.value = match.project.id;
  label.value = match.task.title;
  role.value = match.project.kind === 'recurring' ? 'routine' : 'project';
  statProfile.value = createStatVector(match.task.statProfile);
}

function unlinkTask(): void {
  taskId.value = null;
  projectId.value = null;
}

async function handleSubmit(): Promise<void> {
  submitError.value = null;
  if (!label.value.trim()) {
    submitError.value = 'Please enter a block label.';
    return;
  }
  if (hasZeroDuration.value) {
    submitError.value = 'Start and end times must form a positive duration.';
    return;
  }
  if (overlapConflicts.value.length > 0) {
    submitError.value = overlapConflicts.value.map((c) => c.message).join(' ');
    return;
  }

  saving.value = true;
  try {
    let saved: TimeBlock;
    if (props.mode === 'edit' && props.initialBlock) {
      saved = await scheduleStore.updateBlock(props.initialBlock.id, {
        label: label.value.trim(),
        role: role.value,
        strictness: strictness.value,
        startMinute: startMinute.value,
        endMinute: endMinute.value,
        taskId: taskId.value,
        projectId: projectId.value,
        statProfile: createStatVector(statProfile.value),
      });
    } else {
      saved = await scheduleStore.createBlock({
        date: props.date,
        label: label.value.trim(),
        role: role.value,
        strictness: strictness.value,
        startMinute: startMinute.value,
        endMinute: endMinute.value,
        taskId: taskId.value,
        projectId: projectId.value,
        statProfile: createStatVector(statProfile.value),
      });
    }
    emit('saved', saved);
    emit('update:open', false);
  } catch (err) {
    submitError.value = err instanceof Error ? err.message : 'Failed to save block.';
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <Dialog
    :open="props.open"
    :title="props.mode === 'edit' ? 'Edit Time Block' : 'Add Time Block'"
    :description="`Schedule a block on ${props.date} (supports overnight spans).`"
    content-class="max-w-xl"
    @update:open="emit('update:open', $event)"
  >
    <form class="space-y-4" data-testid="block-form" @submit.prevent="handleSubmit">
      <!-- Optional Task Link -->
      <div class="space-y-1.5">
        <div class="flex items-center justify-between">
          <label for="block-task-select" class="text-xs font-medium text-foreground">
            Link Active Task (optional)
          </label>
          <button
            v-if="taskId"
            type="button"
            class="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
            @click="unlinkTask"
          >
            <Unlink class="h-3 w-3" />
            Unlink
          </button>
        </div>
        <div class="relative">
          <select
            id="block-task-select"
            data-testid="block-task-select"
            :value="taskId ?? ''"
            class="h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            @change="handleTaskSelect"
          >
            <option value="">— Standalone custom block —</option>
            <option v-for="entry in linkableTasks" :key="entry.task.id" :value="entry.task.id">
              {{ entry.project.title }} · {{ entry.task.title }} ({{ entry.task.size }})
            </option>
          </select>
        </div>
        <p v-if="taskId" class="inline-flex items-center gap-1 text-[11px] text-primary">
          <Link2 class="h-3 w-3" />
          Linked to task — label and 5-stat profile remain editable below.
        </p>
      </div>

      <!-- Label -->
      <div class="space-y-1.5">
        <label for="block-label-input" class="text-xs font-medium text-foreground">Label</label>
        <input
          id="block-label-input"
          v-model="label"
          data-testid="block-label-input"
          type="text"
          placeholder="e.g., Deep Coding, Morning Run, Dinner"
          class="h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          required
        />
      </div>

      <!-- Role & Strictness -->
      <div class="grid gap-3 sm:grid-cols-2">
        <div class="space-y-1.5">
          <span class="text-xs font-medium text-foreground">Block Role</span>
          <div class="grid grid-cols-2 gap-1.5">
            <button
              v-for="opt in ROLE_OPTIONS"
              :key="opt.value"
              type="button"
              :data-testid="`block-role-${opt.value}`"
              class="rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer"
              :class="
                role === opt.value
                  ? 'border-primary bg-primary/15 text-foreground'
                  : 'border-border bg-background/60 text-muted-foreground hover:text-foreground'
              "
              :title="opt.hint"
              @click="role = opt.value"
            >
              {{ opt.label }}
            </button>
          </div>
        </div>

        <div class="space-y-1.5">
          <span class="text-xs font-medium text-foreground">Strictness</span>
          <div class="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              data-testid="block-strictness-fixed"
              class="inline-flex items-center justify-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer"
              :class="
                strictness === 'fixed'
                  ? 'border-primary bg-primary/15 text-foreground'
                  : 'border-border bg-background/60 text-muted-foreground hover:text-foreground'
              "
              @click="strictness = 'fixed'"
            >
              <Lock class="h-3.5 w-3.5" />
              Fixed
            </button>
            <button
              type="button"
              data-testid="block-strictness-flexible"
              class="inline-flex items-center justify-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer"
              :class="
                strictness === 'flexible'
                  ? 'border-primary bg-primary/15 text-foreground'
                  : 'border-border bg-background/60 text-muted-foreground hover:text-foreground'
              "
              @click="strictness = 'flexible'"
            >
              <ArrowLeftRight class="h-3.5 w-3.5" />
              Flexible
            </button>
          </div>
        </div>
      </div>

      <!-- Start & End Time -->
      <div class="space-y-1.5">
        <div class="flex items-center justify-between">
          <span class="text-xs font-medium text-foreground">Time Window (15-min steps)</span>
          <Badge variant="outline" data-testid="block-duration-badge">{{ durationLabel }}</Badge>
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label for="block-start-select" class="sr-only">Start time</label>
            <select
              id="block-start-select"
              v-model.number="startMinute"
              data-testid="block-start-select"
              class="h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option v-for="opt in START_OPTIONS" :key="opt.value" :value="opt.value">
                Start {{ opt.label }}
              </option>
            </select>
          </div>
          <div>
            <label for="block-end-select" class="sr-only">End time</label>
            <select
              id="block-end-select"
              v-model.number="endMinute"
              data-testid="block-end-select"
              class="h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option v-for="opt in END_OPTIONS" :key="opt.value" :value="opt.value">
                End {{ opt.label }}
              </option>
            </select>
          </div>
        </div>
      </div>

      <!-- Overlap / Validation Alert -->
      <div
        v-if="overlapConflicts.length > 0"
        data-testid="block-overlap-warning"
        class="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200"
      >
        <AlertTriangle class="h-4 w-4 shrink-0 mt-0.5 text-amber-400" />
        <div>
          <p class="font-medium">Schedule overlap detected</p>
          <p class="text-amber-200/80">
            {{ overlapConflicts.map((c) => c.message).join(' ') }}
          </p>
        </div>
      </div>

      <!-- 5-Stat Profile -->
      <div class="space-y-1.5">
        <span class="text-xs font-medium text-foreground">5-Muscle Impact Profile</span>
        <StatProfileEditor v-model="statProfile" compact />
      </div>

      <p v-if="submitError" class="text-xs text-destructive" role="alert">
        {{ submitError }}
      </p>

      <div class="flex items-center justify-end gap-2 pt-2">
        <Button type="button" variant="outline" size="sm" @click="emit('update:open', false)">
          Cancel
        </Button>
        <Button
          type="submit"
          size="sm"
          data-testid="block-save-btn"
          :disabled="saving || hasZeroDuration || overlapConflicts.length > 0"
        >
          {{ props.mode === 'edit' ? 'Save Changes' : 'Add Block' }}
        </Button>
      </div>
    </form>
  </Dialog>
</template>
