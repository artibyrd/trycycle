<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  MINUTES_PER_DAY,
  MUSCLE_GROUPS,
  createStatVector,
  durationMinutes,
  getPresetById,
  validateTimeBlockPlacement,
  type BlockRole,
  type StatVector,
  type Strictness,
  type TimeBlock,
} from '@trycycle/shared';
import { AlertTriangle, ArrowLeftRight, Link2, Lock, Unlink } from 'lucide-vue-next';
import EnergyPresetPicker from '@/components/shared/EnergyPresetPicker.vue';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { useProjectsStore } from '@/stores/projects';
import { useScheduleStore } from '@/stores/schedule';
import { useSettingsStore } from '@/stores/settings';
import { formatClockMinute } from '@/utils/timeFormat';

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
const settingsStore = useSettingsStore();

const palette = computed(() => settingsStore.activePalette);

const ROLE_CARDS: ReadonlyArray<{ value: BlockRole; label: string; hint: string }> = [
  { value: 'blocked', label: 'Blocked', hint: 'Day job, fixed obligation' },
  { value: 'rest', label: 'Rest & Sleep', hint: 'Sleep, breaks, recharge' },
  { value: 'routine', label: 'Routine', hint: 'Workout, chores, habit' },
  { value: 'project', label: 'Project', hint: 'Focused project work' },
];

const QUICK_DURATIONS = [
  { mins: 30, label: '30m' },
  { mins: 60, label: '1h' },
  { mins: 120, label: '2h' },
  { mins: 480, label: '8h' },
] as const;

const MINUTE_STEPS = Array.from({ length: 96 }, (_, i) => i * 15);

const startOptions = computed(() =>
  MINUTE_STEPS.map((mins) => ({
    value: mins,
    label: formatClockMinute(mins, settingsStore.use24HourClock),
  })),
);

const endOptions = computed(() => [
  ...startOptions.value,
  {
    value: MINUTES_PER_DAY,
    label: settingsStore.use24HourClock ? '24:00' : '12:00 AM (End of day)',
  },
]);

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
const statManuallyEdited = ref(false);
const showTaskLink = ref(false);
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
      statManuallyEdited.value = true;
      showTaskLink.value = props.initialBlock.taskId !== null;
    } else {
      label.value = '';
      role.value = 'project';
      strictness.value = 'flexible';
      startMinute.value = props.initialRange?.startMinute ?? 540;
      endMinute.value = props.initialRange?.endMinute ?? 600;
      taskId.value = null;
      projectId.value = null;
      statProfile.value = createStatVector();
      statManuallyEdited.value = false;
      showTaskLink.value = false;
    }
  },
  { immediate: true },
);

function selectRole(nextRole: BlockRole): void {
  role.value = nextRole;
  if (props.mode === 'create') {
    strictness.value = nextRole === 'blocked' || nextRole === 'rest' ? 'fixed' : 'flexible';
    if (!statManuallyEdited.value) {
      if (nextRole === 'rest') {
        const preset = getPresetById('sleep-rest');
        if (preset) statProfile.value = { ...preset.statProfile };
      } else if (nextRole === 'blocked') {
        const preset = getPresetById('day-job');
        if (preset) statProfile.value = { ...preset.statProfile };
      }
    }
  }
}

function handleStatUpdate(next: StatVector): void {
  statProfile.value = next;
  statManuallyEdited.value = true;
}

const currentDurationMins = computed(() => durationMinutes(startMinute.value, endMinute.value));

function applyQuickDuration(mins: number): void {
  const rawEnd = startMinute.value + mins;
  if (rawEnd === MINUTES_PER_DAY) {
    endMinute.value = MINUTES_PER_DAY;
    return;
  }
  endMinute.value = rawEnd % MINUTES_PER_DAY;
}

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
const isOvernight = computed(() => endMinute.value < startMinute.value && endMinute.value > 0);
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
  statManuallyEdited.value = true;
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
    :description="props.date"
    content-class="max-w-lg p-5"
    @update:open="emit('update:open', $event)"
  >
    <form class="space-y-4" data-testid="block-form" @submit.prevent="handleSubmit">
      <!-- Kind-First 4 Visual Swatch Cards -->
      <div class="space-y-1.5">
        <span class="block text-xs font-semibold text-foreground">Block Type</span>
        <div class="grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label="Block type">
          <button
            v-for="card in ROLE_CARDS"
            :key="card.value"
            type="button"
            :data-testid="`block-role-${card.value}`"
            :aria-pressed="role === card.value"
            class="flex flex-col items-start gap-1.5 rounded-lg border p-2.5 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            :class="
              role === card.value
                ? 'border-primary bg-primary/10 text-foreground'
                : 'border-border bg-surface-inset text-foreground hover:border-border/90 hover:bg-accent/50'
            "
            @click="selectRole(card.value)"
          >
            <span
              v-if="card.value === 'blocked'"
              aria-hidden="true"
              class="h-3.5 w-5 rounded-[4px] border"
              :style="{
                backgroundColor: palette.blocked.fill,
                borderColor: palette.blocked.stroke,
                backgroundImage:
                  'repeating-linear-gradient(-45deg, transparent 0 2px, rgba(255,255,255,0.4) 2px 3.5px)',
              }"
            />
            <span
              v-else-if="card.value === 'rest'"
              aria-hidden="true"
              class="h-3.5 w-5 rounded-[4px] border"
              :style="{
                backgroundColor: palette.rest.fill,
                borderColor: palette.rest.stroke,
              }"
            />
            <span
              v-else-if="card.value === 'routine'"
              aria-hidden="true"
              class="inline-flex h-3.5 w-5 overflow-hidden rounded-[4px] border border-border"
            >
              <span
                v-for="m in MUSCLE_GROUPS"
                :key="m"
                class="flex-1 h-full"
                :style="{ backgroundColor: palette.muscles[m].fill }"
              />
            </span>
            <span
              v-else
              aria-hidden="true"
              class="h-3.5 w-5 rounded-[4px] border border-dashed border-muted-foreground/80 bg-background/60"
            />
            <span class="text-xs font-semibold leading-tight">{{ card.label }}</span>
            <span class="text-[10px] leading-snug text-muted-foreground">{{ card.hint }}</span>
          </button>
        </div>
      </div>

      <!-- Label + Collapsible Active Task Link -->
      <div class="space-y-1.5">
        <div class="flex items-center justify-between gap-2">
          <label for="block-label-input" class="text-xs font-semibold text-foreground">Label</label>
          <div class="flex items-center gap-2">
            <button
              v-if="taskId"
              type="button"
              class="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground cursor-pointer"
              @click="unlinkTask"
            >
              <Unlink class="h-3 w-3" aria-hidden="true" />
              Unlink
            </button>
            <button
              type="button"
              data-testid="toggle-block-task-link-btn"
              :aria-expanded="showTaskLink"
              class="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline cursor-pointer"
              @click="showTaskLink = !showTaskLink"
            >
              <Link2 class="h-3 w-3" aria-hidden="true" />
              {{ showTaskLink ? 'Hide task link' : '+ Link active task' }}
            </button>
          </div>
        </div>

        <input
          id="block-label-input"
          v-model="label"
          data-testid="block-label-input"
          type="text"
          placeholder="e.g., Deep Coding, Morning Run, Dinner"
          class="h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          required
        />

        <div v-if="showTaskLink || taskId" class="space-y-1 pt-1">
          <select
            id="block-task-select"
            data-testid="block-task-select"
            aria-label="Link active task"
            :value="taskId ?? ''"
            class="h-8 w-full rounded-md border border-input bg-background px-2.5 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            @change="handleTaskSelect"
          >
            <option value="">— Standalone custom block —</option>
            <option v-for="entry in linkableTasks" :key="entry.task.id" :value="entry.task.id">
              {{ entry.project.title }} · {{ entry.task.title }} ({{ entry.task.size }})
            </option>
          </select>
        </div>
      </div>

      <!-- Start & End Time + Quick Duration + Strictness -->
      <div class="space-y-2">
        <div class="flex items-center justify-between gap-2">
          <span class="text-xs font-semibold text-foreground">Time Window</span>
          <Badge
            :variant="
              overlapConflicts.length > 0 ? 'destructive' : isOvernight ? 'warning' : 'outline'
            "
            data-testid="block-duration-badge"
          >
            {{ durationLabel }}
          </Badge>
        </div>

        <div class="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          <div>
            <label for="block-start-select" class="sr-only">Start time</label>
            <select
              id="block-start-select"
              v-model.number="startMinute"
              data-testid="block-start-select"
              class="h-9 w-full rounded-md border border-input bg-background px-2.5 font-mono text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option v-for="opt in startOptions" :key="opt.value" :value="opt.value">
                {{ opt.label }}
              </option>
            </select>
          </div>
          <span class="text-xs text-muted-foreground" aria-hidden="true">→</span>
          <div>
            <label for="block-end-select" class="sr-only">End time</label>
            <select
              id="block-end-select"
              v-model.number="endMinute"
              data-testid="block-end-select"
              class="h-9 w-full rounded-md border border-input bg-background px-2.5 font-mono text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option v-for="opt in endOptions" :key="opt.value" :value="opt.value">
                {{ opt.label }}
              </option>
            </select>
          </div>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-1" role="group" aria-label="Quick duration">
            <button
              v-for="dur in QUICK_DURATIONS"
              :key="dur.mins"
              type="button"
              class="rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-medium transition-colors cursor-pointer"
              :class="
                currentDurationMins === dur.mins
                  ? 'border-primary bg-primary/15 text-primary'
                  : 'border-border bg-surface-inset text-muted-foreground hover:text-foreground'
              "
              @click="applyQuickDuration(dur.mins)"
            >
              {{ dur.label }}
            </button>
          </div>

          <div
            class="inline-flex rounded-lg border border-border bg-surface-inset p-0.5"
            role="group"
            aria-label="Block strictness"
          >
            <button
              type="button"
              data-testid="block-strictness-fixed"
              :aria-pressed="strictness === 'fixed'"
              class="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer"
              :class="
                strictness === 'fixed'
                  ? 'bg-primary/15 text-primary'
                  : 'text-muted-foreground hover:text-foreground'
              "
              @click="strictness = 'fixed'"
            >
              <Lock class="h-3 w-3" aria-hidden="true" />
              Fixed
            </button>
            <button
              type="button"
              data-testid="block-strictness-flexible"
              :aria-pressed="strictness === 'flexible'"
              class="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer"
              :class="
                strictness === 'flexible'
                  ? 'bg-primary/15 text-primary'
                  : 'text-muted-foreground hover:text-foreground'
              "
              @click="strictness = 'flexible'"
            >
              <ArrowLeftRight class="h-3 w-3" aria-hidden="true" />
              Flexible
            </button>
          </div>
        </div>
      </div>

      <!-- Overlap / Validation Alert -->
      <div
        v-if="overlapConflicts.length > 0"
        data-testid="block-overlap-warning"
        class="flex items-start gap-2 rounded-lg border border-status-warning/40 bg-status-warning/10 px-3 py-2 text-xs text-status-warning"
      >
        <AlertTriangle class="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <div>
          <p class="font-medium">Schedule overlap detected</p>
          <p class="opacity-90">
            {{ overlapConflicts.map((c) => c.message).join(' ') }}
          </p>
        </div>
      </div>

      <!-- Option 2A Shared Energy Feel Telemetry Cards + Collapsed Fine-Tune -->
      <div class="border-t border-border/70 pt-3">
        <EnergyPresetPicker
          :model-value="statProfile"
          preset-test-id-prefix="block-preset"
          @update:model-value="handleStatUpdate"
        />
      </div>

      <p v-if="submitError" class="text-xs text-status-danger" role="alert">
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
