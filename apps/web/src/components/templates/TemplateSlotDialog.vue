<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  MINUTES_PER_DAY,
  MUSCLE_GROUPS,
  createStatVector,
  durationMinutes,
  getPresetById,
  validateTemplateSlots,
  type BlockRole,
  type SlotValidationIssue,
  type StatVector,
  type Strictness,
  type TemplateSlot,
  type TimeInterval,
} from '@trycycle/shared';
import { AlertTriangle, ArrowLeftRight, Link2, Lock, Trash2, Unlink } from 'lucide-vue-next';
import EnergyPresetPicker from '@/components/shared/EnergyPresetPicker.vue';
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

const ROLE_CARDS: ReadonlyArray<{
  value: BlockRole;
  label: string;
  hint: string;
}> = [
  { value: 'blocked', label: 'Blocked', hint: 'Day job, fixed obligation' },
  { value: 'rest', label: 'Rest & Sleep', hint: 'Sleep, breaks, recharge' },
  { value: 'routine', label: 'Routine', hint: 'Workout, chores, habit' },
  { value: 'project', label: 'Project', hint: 'Side-project focus slot' },
];

const QUICK_DURATIONS = [
  { mins: 30, label: '30m' },
  { mins: 60, label: '1h' },
  { mins: 120, label: '2h' },
  { mins: 480, label: '8h' },
] as const;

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
const statManuallyEdited = ref(false);
const showRecurringLink = ref(false);
const saving = ref(false);
const deleting = ref(false);
const confirmDelete = ref(false);
const submitError = ref<string | null>(null);

const palette = computed(() => settingsStore.activePalette);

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
      statManuallyEdited.value = true;
      showRecurringLink.value = taskId.value !== null || projectId.value !== null;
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
      statManuallyEdited.value = false;
      showRecurringLink.value = false;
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
  statManuallyEdited.value = true;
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
    <form id="template-slot-form" class="space-y-4" @submit.prevent="handleSubmit">
      <!-- Kind-First 4 Visual Arc-Swatch Cards -->
      <div class="space-y-1.5">
        <span class="block text-xs font-semibold text-foreground">Block Type</span>
        <div
          class="grid grid-cols-2 gap-2 sm:grid-cols-4"
          role="group"
          aria-label="Template slot type"
        >
          <button
            v-for="card in ROLE_CARDS"
            :key="card.value"
            type="button"
            :data-testid="`slot-role-${card.value}`"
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

      <!-- Label + Collapsible Recurring Task Link -->
      <div class="space-y-1.5">
        <div class="flex items-center justify-between gap-2">
          <label for="slot-label" class="text-xs font-semibold text-foreground">Slot Label</label>
          <div class="flex items-center gap-2">
            <button
              v-if="taskId !== null || projectId !== null"
              type="button"
              data-testid="unlink-task-btn"
              class="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground cursor-pointer"
              @click="clearLinkedTask"
            >
              <Unlink class="h-3 w-3" aria-hidden="true" />
              Clear link
            </button>
            <button
              type="button"
              data-testid="toggle-recurring-link-btn"
              :aria-expanded="showRecurringLink"
              class="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline cursor-pointer"
              @click="showRecurringLink = !showRecurringLink"
            >
              <Link2 class="h-3 w-3" aria-hidden="true" />
              {{ showRecurringLink ? 'Hide task link' : '+ Link recurring task' }}
            </button>
          </div>
        </div>

        <input
          id="slot-label"
          v-model="label"
          data-testid="slot-label-input"
          type="text"
          placeholder="e.g. Sleep, Day Job, Morning Workout"
          class="h-9 w-full rounded-md border border-border bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          required
        />

        <div v-if="showRecurringLink || linkedTaskMissing" class="space-y-1.5 pt-1">
          <select
            id="slot-recurring-task"
            data-testid="recurring-task-select"
            aria-label="Link recurring task"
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
            class="rounded-md border border-status-warning/40 bg-status-warning/10 px-2.5 py-1.5 text-xs text-status-warning"
          >
            Linked recurring task is missing or deleted. Unlink or choose another task.
          </div>
        </div>
      </div>

      <!-- Time Window + Quick Duration Chips + Inline Fixed/Flexible Toggle -->
      <div class="space-y-2">
        <div class="flex items-center justify-between gap-2">
          <span class="text-xs font-semibold text-foreground">Time Window</span>
          <Badge
            :variant="
              validationIssues.length > 0 ? 'destructive' : isOvernight ? 'warning' : 'outline'
            "
            data-testid="slot-duration-badge"
          >
            {{ durationLabel }}
          </Badge>
        </div>

        <div class="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          <div>
            <label for="slot-start-minute" class="sr-only">Start time</label>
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

          <span class="text-xs text-muted-foreground" aria-hidden="true">→</span>

          <div>
            <label for="slot-end-minute" class="sr-only">End time</label>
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

        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-1" role="group" aria-label="Quick duration">
            <button
              v-for="dur in QUICK_DURATIONS"
              :key="dur.mins"
              type="button"
              :data-testid="`slot-dur-${dur.mins}`"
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
            aria-label="Slot strictness"
          >
            <button
              type="button"
              data-testid="strictness-fixed-btn"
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
              data-testid="strictness-flexible-btn"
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

      <!-- Option 2A Shared Energy Feel Telemetry Cards + Collapsed Fine-Tune -->
      <div class="border-t border-border/70 pt-3">
        <EnergyPresetPicker
          :model-value="statProfile"
          preset-test-id-prefix="slot-preset"
          @update:model-value="handleStatUpdate"
        />
      </div>

      <!-- Live Validation Errors -->
      <div
        v-if="validationIssues.length > 0 || submitError"
        role="alert"
        data-testid="slot-validation-error"
        class="flex items-start gap-2 rounded-lg border border-destructive/50 bg-destructive/15 p-2.5 text-xs text-status-danger"
      >
        <AlertTriangle class="mt-0.5 h-4 w-4 shrink-0 text-status-danger" aria-hidden="true" />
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
        <Trash2 class="h-3.5 w-3.5" aria-hidden="true" />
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
