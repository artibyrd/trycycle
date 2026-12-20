<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  ACTIVITY_PRESETS,
  MINUTES_PER_DAY,
  MUSCLE_GROUPS,
  MUSCLE_LABELS,
  MUSCLE_SHORT_LABELS,
  createStatVector,
  durationMinutes,
  validateTemplateSlots,
  type ActivityPreset,
  type BlockRole,
  type SlotValidationIssue,
  type StatVector,
  type Strictness,
  type TemplateSlot,
  type TimeInterval,
} from '@trycycle/shared';
import {
  AlertTriangle,
  ArrowLeftRight,
  ChevronDown,
  Link2,
  Lock,
  SlidersHorizontal,
  Trash2,
  Unlink,
} from 'lucide-vue-next';
import StatProfileEditor from '@/components/shared/StatProfileEditor.vue';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { useProjectsStore } from '@/stores/projects';
import { useSettingsStore } from '@/stores/settings';
import { TemplateValidationError } from '@/stores/templates';
import { formatClockMinute } from '@/utils/timeFormat';

const props = withDefaults(
  defineProps<{
    open: boolean;
    mode: 'create' | 'edit';
    initialSlot?: TemplateSlot | null;
    initialRange?: TimeInterval | null;
    existingSlots: readonly TemplateSlot[];
    onSaveSlot?: (slot: TemplateSlot) => Promise<void>;
    onDeleteSlot?: (slotId: string) => Promise<void>;
  }>(),
  {
    initialSlot: null,
    initialRange: null,
    onSaveSlot: undefined,
    onDeleteSlot: undefined,
  },
);

const emit = defineEmits<{
  'update:open': [value: boolean];
  save: [slot: TemplateSlot];
}>();

const projectsStore = useProjectsStore();
const settingsStore = useSettingsStore();

const ROLE_OPTIONS: ReadonlyArray<{ value: BlockRole; label: string }> = [
  { value: 'blocked', label: 'Blocked' },
  { value: 'routine', label: 'Routine' },
  { value: 'project', label: 'Project' },
  { value: 'rest', label: 'Rest' },
];

function createSlotId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `slot-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function normalizeOptionalId(id: string | null | undefined): string | null {
  if (typeof id !== 'string') {
    return null;
  }
  const trimmed = id.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function formatClockTime(minute: number): string {
  return formatClockMinute(minute, settingsStore.use24HourClock);
}

function formatDurationBadge(start: number, end: number): string {
  if (
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start < 0 ||
    start >= MINUTES_PER_DAY ||
    end < 0 ||
    end > MINUTES_PER_DAY
  ) {
    return 'Invalid range';
  }
  const mins = durationMinutes(start, end);
  if (mins === 0) {
    return '0h 00m (Zero duration)';
  }
  const hours = Math.floor(mins / 60);
  const rem = mins % 60;
  const base = `${hours}h ${String(rem).padStart(2, '0')}m`;
  return end < start ? `${base} · Overnight` : base;
}

const slotId = ref<string>(createSlotId());
const label = ref('');
const role = ref<BlockRole>('routine');
const strictness = ref<Strictness>('fixed');
const startMinute = ref<number>(540);
const endMinute = ref<number>(600);
const taskId = ref<string | null>(null);
const projectId = ref<string | null>(null);
const statProfile = ref<StatVector>(createStatVector());
const showFineTune = ref(false);
const saving = ref(false);
const deleting = ref(false);
const confirmDelete = ref(false);
const submitError = ref<string | null>(null);

watch(
  () => [props.open, props.mode, props.initialSlot, props.initialRange] as const,
  ([isOpen]) => {
    if (!isOpen) {
      return;
    }
    submitError.value = null;
    saving.value = false;
    deleting.value = false;
    confirmDelete.value = false;
    showFineTune.value = false;
    const slot = props.initialSlot;
    if (props.mode === 'edit' && slot) {
      slotId.value = slot.id;
      label.value = slot.label;
      role.value = slot.role;
      strictness.value = slot.strictness;
      startMinute.value = slot.startMinute;
      endMinute.value = slot.endMinute;
      taskId.value = normalizeOptionalId(slot.taskId);
      projectId.value = normalizeOptionalId(slot.projectId);
      statProfile.value = { ...slot.statProfile };
    } else {
      slotId.value = createSlotId();
      label.value = '';
      role.value = 'routine';
      strictness.value = 'fixed';
      startMinute.value = props.initialRange?.startMinute ?? 540;
      endMinute.value = props.initialRange?.endMinute ?? 600;
      taskId.value = null;
      projectId.value = null;
      statProfile.value = createStatVector();
    }
  },
  { immediate: true },
);

const recurringGroups = computed(() => {
  const recurringProjects = projectsStore.visibleProjects.filter((p) => p.kind === 'recurring');
  return recurringProjects.map((project) => ({
    project,
    tasks: projectsStore.visibleTasks.filter((t) => t.projectId === project.id),
  }));
});

const linkedTaskMissing = computed(() => {
  if (taskId.value === null && projectId.value === null) {
    return false;
  }
  if (taskId.value !== null) {
    const taskExists = projectsStore.visibleTasks.some((t) => t.id === taskId.value);
    if (!taskExists) {
      return true;
    }
  }
  if (projectId.value !== null) {
    const projectExists = projectsStore.visibleProjects.some((p) => p.id === projectId.value);
    if (!projectExists) {
      return true;
    }
  }
  return false;
});

function buildMinuteOptions(maxMinute: number, currentVal: number): number[] {
  const values = new Set<number>();
  for (let m = 0; m <= maxMinute; m += 15) {
    values.add(m);
  }
  if (Number.isInteger(currentVal) && currentVal >= 0 && currentVal <= maxMinute) {
    values.add(currentVal);
  }
  return [...values].sort((a, b) => a - b);
}

const startMinuteOptions = computed(() =>
  buildMinuteOptions(MINUTES_PER_DAY - 15, startMinute.value),
);
const endMinuteOptions = computed(() => buildMinuteOptions(MINUTES_PER_DAY, endMinute.value));

const candidateSlot = computed<TemplateSlot>(() => ({
  id: slotId.value,
  label: label.value.trim(),
  role: role.value,
  strictness: strictness.value,
  startMinute: startMinute.value,
  endMinute: endMinute.value,
  taskId: normalizeOptionalId(taskId.value),
  projectId: normalizeOptionalId(projectId.value),
  statProfile: { ...statProfile.value },
}));

const validationIssues = computed<SlotValidationIssue[]>(() => {
  const others = props.existingSlots.filter((s) => s.id !== slotId.value);
  const forValidation: TemplateSlot = {
    ...candidateSlot.value,
    label: candidateSlot.value.label || 'New slot',
  };
  return validateTemplateSlots([...others, forValidation]);
});

const durationLabel = computed(() => formatDurationBadge(startMinute.value, endMinute.value));

const isOvernight = computed(() => endMinute.value < startMinute.value);

const canSave = computed(
  () => !saving.value && label.value.trim().length > 0 && validationIssues.value.length === 0,
);

const activeStatChips = computed(() =>
  MUSCLE_GROUPS.filter((m) => statProfile.value[m] !== 0).map((muscle) => ({
    muscle,
    value: statProfile.value[muscle],
    swatch: settingsStore.activePalette.muscles[muscle],
  })),
);

function isPresetActive(preset: ActivityPreset): boolean {
  return MUSCLE_GROUPS.every((muscle) => statProfile.value[muscle] === preset.statProfile[muscle]);
}

function applyPreset(preset: ActivityPreset): void {
  statProfile.value = { ...preset.statProfile };
}

function handleTaskSelectChange(event: Event): void {
  const select = event.target as HTMLSelectElement;
  const selectedTaskId = select.value.trim();
  if (!selectedTaskId) {
    taskId.value = null;
    projectId.value = null;
    return;
  }

  const foundTask = projectsStore.visibleTasks.find((t) => t.id === selectedTaskId);
  if (!foundTask) {
    taskId.value = null;
    projectId.value = null;
    return;
  }

  taskId.value = foundTask.id;
  projectId.value = foundTask.projectId;
  label.value = foundTask.title;
  statProfile.value = { ...foundTask.statProfile };
}

function clearLinkedTask(): void {
  taskId.value = null;
  projectId.value = null;
}

async function handleDelete(): Promise<void> {
  if (!props.onDeleteSlot || !props.initialSlot) {
    return;
  }
  if (!confirmDelete.value) {
    confirmDelete.value = true;
    return;
  }
  deleting.value = true;
  submitError.value = null;
  try {
    await props.onDeleteSlot(props.initialSlot.id);
    emit('update:open', false);
  } catch (err) {
    submitError.value = err instanceof Error ? err.message : 'Failed to delete slot.';
  } finally {
    deleting.value = false;
  }
}

async function handleSubmit(): Promise<void> {
  submitError.value = null;
  if (label.value.trim().length === 0) {
    submitError.value = 'Slot label is required.';
    return;
  }
  if (validationIssues.value.length > 0) {
    submitError.value = validationIssues.value.map((issue) => issue.message).join(' ');
    return;
  }

  const finalSlot: TemplateSlot = {
    ...candidateSlot.value,
    taskId: normalizeOptionalId(taskId.value),
    projectId: normalizeOptionalId(projectId.value),
  };

  if (props.onSaveSlot) {
    saving.value = true;
    try {
      await props.onSaveSlot(finalSlot);
      emit('update:open', false);
    } catch (err) {
      if (err instanceof TemplateValidationError) {
        submitError.value = err.issues.map((issue) => issue.message).join(' ');
      } else {
        submitError.value = err instanceof Error ? err.message : 'Failed to save slot.';
      }
    } finally {
      saving.value = false;
    }
    return;
  }

  emit('save', finalSlot);
  emit('update:open', false);
}
</script>

<template>
  <Dialog
    :open="props.open"
    :title="props.mode === 'edit' ? 'Edit Template Slot' : 'Add Template Slot'"
    content-class="max-w-lg p-5"
    @update:open="emit('update:open', $event)"
  >
    <form id="template-slot-form" class="space-y-3.5" @submit.prevent="handleSubmit">
      <!-- Label -->
      <div class="space-y-1">
        <label for="slot-label" class="text-xs font-medium text-foreground">Slot Label</label>
        <input
          id="slot-label"
          v-model="label"
          data-testid="slot-label-input"
          type="text"
          placeholder="e.g. Sleep, Day Job, Morning Workout"
          class="h-9 w-full rounded-md border border-border bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          required
        />
      </div>

      <!-- Time Window (15-min steps, supports overnight) -->
      <div class="space-y-1.5">
        <div class="flex items-center justify-between gap-2">
          <span class="text-xs font-medium text-foreground">Time Window</span>
          <Badge
            :variant="
              validationIssues.length > 0 ? 'destructive' : isOvernight ? 'warning' : 'outline'
            "
            data-testid="slot-duration-badge"
          >
            {{ durationLabel }}
          </Badge>
        </div>

        <div class="grid grid-cols-2 gap-3">
          <div class="space-y-1">
            <label for="slot-start-minute" class="text-[11px] text-muted-foreground"> Start </label>
            <select
              id="slot-start-minute"
              v-model.number="startMinute"
              data-testid="slot-start-select"
              class="h-9 w-full rounded-md border border-border bg-background px-2.5 font-mono text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option v-for="m in startMinuteOptions" :key="`start-${m}`" :value="m">
                {{ formatClockTime(m) }}
              </option>
            </select>
          </div>

          <div class="space-y-1">
            <label for="slot-end-minute" class="text-[11px] text-muted-foreground">
              End <span class="text-muted-foreground/70">(earlier = overnight)</span>
            </label>
            <select
              id="slot-end-minute"
              v-model.number="endMinute"
              data-testid="slot-end-select"
              class="h-9 w-full rounded-md border border-border bg-background px-2.5 font-mono text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option v-for="m in endMinuteOptions" :key="`end-${m}`" :value="m">
                {{ formatClockTime(m) }}
              </option>
            </select>
          </div>
        </div>
      </div>

      <!-- Role & Strictness -->
      <div class="grid gap-3 sm:grid-cols-2">
        <div class="space-y-1">
          <label for="slot-role" class="text-xs font-medium text-foreground">Role</label>
          <select
            id="slot-role"
            v-model="role"
            data-testid="slot-role-select"
            class="h-9 w-full rounded-md border border-border bg-background px-2.5 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option v-for="opt in ROLE_OPTIONS" :key="opt.value" :value="opt.value">
              {{ opt.label }}
            </option>
          </select>
        </div>

        <div class="space-y-1">
          <span class="text-xs font-medium text-foreground block">Strictness</span>
          <div class="grid grid-cols-2 gap-1.5" role="group" aria-label="Slot strictness">
            <button
              type="button"
              data-testid="strictness-fixed-btn"
              :aria-pressed="strictness === 'fixed'"
              class="inline-flex h-9 items-center justify-center gap-1.5 rounded-md border text-xs font-medium transition-colors cursor-pointer"
              :class="
                strictness === 'fixed'
                  ? 'border-primary bg-primary/15 text-primary'
                  : 'border-border bg-background/60 text-muted-foreground hover:bg-accent hover:text-accent-foreground'
              "
              @click="strictness = 'fixed'"
            >
              <Lock class="h-3.5 w-3.5" />
              Fixed
            </button>
            <button
              type="button"
              data-testid="strictness-flexible-btn"
              :aria-pressed="strictness === 'flexible'"
              class="inline-flex h-9 items-center justify-center gap-1.5 rounded-md border text-xs font-medium transition-colors cursor-pointer"
              :class="
                strictness === 'flexible'
                  ? 'border-primary bg-primary/15 text-primary'
                  : 'border-border bg-background/60 text-muted-foreground hover:bg-accent hover:text-accent-foreground'
              "
              @click="strictness = 'flexible'"
            >
              <ArrowLeftRight class="h-3.5 w-3.5" />
              Flexible
            </button>
          </div>
        </div>
      </div>

      <!-- Energy Profile: 1-Click Presets + Progressive Disclosure for 5-Muscle Matrix -->
      <div class="space-y-2 border-t border-border/60 pt-3">
        <div class="flex items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-1.5 min-w-0">
            <span class="text-xs font-medium text-foreground">Energy Profile</span>
            <span
              v-if="activeStatChips.length === 0"
              class="text-[11px] text-muted-foreground"
              data-testid="slot-stat-summary"
            >
              · Neutral
            </span>
            <div v-else class="flex flex-wrap items-center gap-1" data-testid="slot-stat-summary">
              <span
                v-for="chip in activeStatChips"
                :key="chip.muscle"
                :title="MUSCLE_LABELS[chip.muscle]"
                class="inline-flex items-center gap-1 rounded-full border px-1.5 py-0 text-[10px] font-medium tabular-nums"
                :style="{
                  backgroundColor: chip.swatch.mutedBg,
                  borderColor: chip.swatch.fill,
                  color: chip.swatch.text,
                }"
              >
                {{ MUSCLE_SHORT_LABELS[chip.muscle] }}
                {{ chip.value > 0 ? `+${chip.value}` : chip.value }}
              </span>
            </div>
          </div>

          <button
            type="button"
            data-testid="toggle-stat-editor-btn"
            :aria-expanded="showFineTune"
            class="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            @click="showFineTune = !showFineTune"
          >
            <SlidersHorizontal class="h-3 w-3" aria-hidden="true" />
            <span>Fine-tune</span>
            <ChevronDown
              class="h-3 w-3 transition-transform"
              :class="showFineTune ? 'rotate-180' : ''"
              aria-hidden="true"
            />
          </button>
        </div>

        <div class="flex flex-wrap gap-1.5" role="group" aria-label="Activity presets">
          <button
            v-for="preset in ACTIVITY_PRESETS"
            :key="preset.id"
            type="button"
            :data-testid="`slot-preset-${preset.id}`"
            :aria-pressed="isPresetActive(preset)"
            :title="preset.description"
            class="rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            :class="
              isPresetActive(preset)
                ? 'border-primary bg-primary/15 text-primary'
                : 'border-border bg-background/60 text-muted-foreground hover:bg-accent hover:text-accent-foreground'
            "
            @click="applyPreset(preset)"
          >
            {{ preset.label }}
          </button>
        </div>

        <div v-if="showFineTune" class="pt-1" data-testid="slot-stat-editor-panel">
          <StatProfileEditor v-model="statProfile" compact hide-presets />
        </div>
      </div>

      <!-- Optional Recurring Task Link (compact single row) -->
      <div class="space-y-1 border-t border-border/60 pt-3">
        <div class="flex items-center justify-between gap-2">
          <label
            for="slot-recurring-task"
            class="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground"
          >
            <Link2 class="h-3.5 w-3.5 text-primary/80" aria-hidden="true" />
            Link Recurring Task (optional)
          </label>
          <Button
            v-if="taskId !== null || projectId !== null"
            type="button"
            variant="ghost"
            size="sm"
            class="h-6 px-2 text-xs text-muted-foreground"
            data-testid="unlink-task-btn"
            @click="clearLinkedTask"
          >
            <Unlink class="h-3 w-3" />
            Clear link
          </Button>
        </div>

        <select
          id="slot-recurring-task"
          data-testid="recurring-task-select"
          :value="linkedTaskMissing ? '' : (taskId ?? '')"
          class="h-8 w-full rounded-md border border-border bg-background px-2.5 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          @change="handleTaskSelectChange"
        >
          <option value="">None (standalone routine or block)</option>
          <optgroup
            v-for="group in recurringGroups"
            :key="group.project.id"
            :label="group.project.title"
          >
            <option v-if="group.tasks.length === 0" disabled value="">
              (No tasks in {{ group.project.title }})
            </option>
            <option v-for="task in group.tasks" :key="task.id" :value="task.id">
              {{ task.title }}
            </option>
          </optgroup>
        </select>

        <div
          v-if="linkedTaskMissing"
          class="rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-xs text-amber-200"
        >
          Linked recurring task is missing or deleted. Unlink or choose another task.
        </div>
      </div>

      <!-- Live Validation Errors -->
      <div
        v-if="validationIssues.length > 0 || submitError"
        role="alert"
        data-testid="slot-validation-error"
        class="flex items-start gap-2 rounded-lg border border-destructive/50 bg-destructive/15 p-2.5 text-xs text-status-danger"
      >
        <AlertTriangle class="h-4 w-4 shrink-0 text-status-danger mt-0.5" />
        <div class="space-y-1">
          <p v-for="(issue, idx) in validationIssues" :key="`${issue.code}-${idx}`">
            {{ issue.message }}
          </p>
          <p v-if="submitError && validationIssues.length === 0">{{ submitError }}</p>
        </div>
      </div>
    </form>

    <template #footer>
      <Button
        v-if="props.mode === 'edit' && props.initialSlot && props.onDeleteSlot"
        type="button"
        size="sm"
        :variant="confirmDelete ? 'destructive' : 'ghost'"
        class="mr-auto"
        :class="
          confirmDelete ? '' : 'text-status-danger hover:bg-destructive/15 hover:text-status-danger'
        "
        :disabled="saving || deleting"
        data-testid="dialog-delete-slot-btn"
        @click="handleDelete"
      >
        <Trash2 class="h-3.5 w-3.5" />
        {{ deleting ? 'Deleting...' : confirmDelete ? 'Confirm Delete' : 'Delete' }}
      </Button>
      <Button type="button" variant="outline" size="sm" @click="emit('update:open', false)">
        Cancel
      </Button>
      <Button
        type="submit"
        form="template-slot-form"
        size="sm"
        data-testid="save-slot-btn"
        :disabled="!canSave || deleting"
      >
        {{ saving ? 'Saving...' : props.mode === 'edit' ? 'Save Slot' : 'Add Slot' }}
      </Button>
    </template>
  </Dialog>
</template>
