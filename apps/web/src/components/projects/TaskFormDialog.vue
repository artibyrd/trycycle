<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  createStatVector,
  detectCycle,
  type ProjectKind,
  type RecurrenceCadence,
  type StatVector,
  type Task,
  type TaskSize,
} from '@trycycle/shared';
import EnergyPresetPicker from '@/components/shared/EnergyPresetPicker.vue';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { CyclicDependencyError, useProjectsStore } from '@/stores/projects';

const props = defineProps<{
  open: boolean;
  projectId: string;
  projectKind: ProjectKind;
  task?: Task | null;
  siblingTasks: readonly Task[];
}>();

const emit = defineEmits<{
  'update:open': [value: boolean];
  saved: [task: Task];
}>();

const projectsStore = useProjectsStore();

const title = ref('');
const size = ref<TaskSize>('M');
const statProfile = ref<StatVector>(createStatVector());
const notes = ref('');
const leftOffNote = ref('');
const selectedPrereqs = ref<string[]>([]);
const recurrenceCadence = ref<RecurrenceCadence>('daily');
const customCadenceDays = ref<number>(3);
const showNotes = ref(false);
const showPrereqs = ref(false);
const showLeftOff = ref(false);
const errorMessage = ref('');
const saving = ref(false);

const isEditMode = computed(() => Boolean(props.task));
const isRecurring = computed(() => props.projectKind === 'recurring');

const dialogTitle = computed(() => {
  if (isEditMode.value) return 'Edit Task';
  return isRecurring.value ? 'New Recurring Task' : 'New Task';
});

const SIZE_OPTIONS: readonly { value: TaskSize; label: string; hint: string }[] = [
  { value: 'S', label: 'S', hint: '30m' },
  { value: 'M', label: 'M', hint: '1h' },
  { value: 'L', label: 'L', hint: '2h+' },
];

const CADENCE_OPTIONS: readonly { value: RecurrenceCadence; label: string }[] = [
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'custom', label: 'Custom' },
];

watch(
  () => [props.open, props.task, props.projectKind] as const,
  ([isOpen, task]) => {
    if (!isOpen) {
      return;
    }
    title.value = task?.title ?? '';
    size.value = task?.size ?? 'M';
    statProfile.value = createStatVector(task?.statProfile);
    notes.value = task?.notes ?? '';
    leftOffNote.value = task?.leftOffNote ?? '';
    selectedPrereqs.value = task ? [...task.prerequisites] : [];
    recurrenceCadence.value = task?.recurrenceCadence ?? 'daily';
    customCadenceDays.value =
      task?.customCadenceDays !== null && task?.customCadenceDays !== undefined
        ? Math.max(1, task.customCadenceDays)
        : 3;
    showNotes.value = Boolean(task?.notes && task.notes.trim().length > 0);
    showLeftOff.value = Boolean(task?.leftOffNote && task.leftOffNote.trim().length > 0);
    showPrereqs.value = Boolean(task && task.prerequisites.length > 0);
    errorMessage.value = '';
  },
  { immediate: true },
);

interface PrereqCandidate {
  task: Task;
  checked: boolean;
  createsCycle: boolean;
}

const prereqCandidates = computed<PrereqCandidate[]>(() => {
  const selfId = props.task?.id ?? '__draft_task__';
  const liveSiblings = props.siblingTasks.filter(
    (item) => item.deletedAt === null && item.id !== props.task?.id,
  );

  return liveSiblings.map((candidate) => {
    const checked = selectedPrereqs.value.includes(candidate.id);
    if (checked) {
      return {
        task: candidate,
        checked: true,
        createsCycle: false,
      };
    }

    const nextPrereqs = [...selectedPrereqs.value, candidate.id];
    const cycle = detectCycle(props.siblingTasks, selfId, nextPrereqs);
    return {
      task: candidate,
      checked: false,
      createsCycle: cycle !== null,
    };
  });
});

function togglePrereq(candidate: PrereqCandidate): void {
  if (candidate.createsCycle && !candidate.checked) {
    return;
  }
  if (selectedPrereqs.value.includes(candidate.task.id)) {
    selectedPrereqs.value = selectedPrereqs.value.filter((id) => id !== candidate.task.id);
  } else {
    selectedPrereqs.value = [...selectedPrereqs.value, candidate.task.id];
  }
}

async function handleSubmit(): Promise<void> {
  const trimmedTitle = title.value.trim();
  if (!trimmedTitle) {
    errorMessage.value = 'Task title is required.';
    return;
  }

  const normalizedCustomDays =
    isRecurring.value && recurrenceCadence.value === 'custom'
      ? Number.isFinite(customCadenceDays.value)
        ? Math.max(1, Math.trunc(customCadenceDays.value))
        : 1
      : null;

  saving.value = true;
  errorMessage.value = '';

  try {
    let saved: Task | null = null;
    if (props.task) {
      saved = await projectsStore.updateTask(props.task.id, {
        title: trimmedTitle,
        size: size.value,
        statProfile: statProfile.value,
        notes: notes.value,
        leftOffNote: leftOffNote.value,
        prerequisites: selectedPrereqs.value,
        recurrenceCadence: isRecurring.value ? recurrenceCadence.value : null,
        customCadenceDays: normalizedCustomDays,
      });
    } else {
      saved = await projectsStore.createTask({
        projectId: props.projectId,
        title: trimmedTitle,
        size: size.value,
        statProfile: statProfile.value,
        notes: notes.value,
        leftOffNote: leftOffNote.value,
        prerequisites: selectedPrereqs.value,
        recurrenceCadence: isRecurring.value ? recurrenceCadence.value : null,
        customCadenceDays: normalizedCustomDays,
      });
    }

    if (saved) {
      emit('saved', saved);
    }
    emit('update:open', false);
  } catch (err) {
    if (err instanceof CyclicDependencyError) {
      errorMessage.value = err.message;
    } else {
      errorMessage.value = err instanceof Error ? err.message : 'Unable to save task.';
    }
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <Dialog
    :open="props.open"
    :title="dialogTitle"
    content-class="max-w-lg p-5"
    @update:open="emit('update:open', $event)"
  >
    <form id="task-form" class="space-y-4" @submit.prevent="handleSubmit">
      <!-- Core: Title + Inline S/M/L Size Pills -->
      <div class="grid items-end gap-3 sm:grid-cols-[1fr_auto]">
        <div class="space-y-1.5">
          <label for="task-title-input" class="text-xs font-semibold text-foreground"> Task </label>
          <input
            id="task-title-input"
            v-model="title"
            type="text"
            placeholder="e.g., Measure & frame closet shelving"
            class="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>

        <div class="space-y-1.5">
          <span class="block text-xs font-semibold text-foreground">Size</span>
          <div
            class="inline-flex h-10 items-center rounded-lg border border-border bg-surface-inset p-0.5"
            role="group"
            aria-label="Task size"
          >
            <button
              v-for="opt in SIZE_OPTIONS"
              :key="opt.value"
              type="button"
              :aria-pressed="size === opt.value"
              :class="
                cn(
                  'rounded-md px-2.5 py-1 text-center leading-tight transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  size === opt.value
                    ? 'bg-primary/15 text-primary'
                    : 'text-muted-foreground hover:text-foreground',
                )
              "
              @click="size = opt.value"
            >
              <span class="block font-mono text-xs font-bold">{{ opt.label }}</span>
              <span class="block text-[9.5px] opacity-80">{{ opt.hint }}</span>
            </button>
          </div>
        </div>
      </div>

      <!-- Compact Single-Line Repeats Bar (only for recurring projects) -->
      <div
        v-if="isRecurring"
        class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface-inset px-3 py-2"
      >
        <span class="text-xs font-semibold text-foreground">Repeats</span>

        <div class="flex flex-wrap items-center gap-2">
          <div class="inline-flex rounded-md border border-border bg-card p-0.5">
            <button
              v-for="opt in CADENCE_OPTIONS"
              :key="opt.value"
              type="button"
              :aria-pressed="recurrenceCadence === opt.value"
              :class="
                cn(
                  'rounded px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
                  recurrenceCadence === opt.value
                    ? 'bg-primary/15 text-primary'
                    : 'text-muted-foreground hover:text-foreground',
                )
              "
              @click="recurrenceCadence = opt.value"
            >
              {{ opt.label }}
            </button>
          </div>

          <div v-if="recurrenceCadence === 'custom'" class="flex items-center gap-1.5">
            <label for="custom-cadence-days" class="text-xs text-muted-foreground">Every</label>
            <input
              id="custom-cadence-days"
              v-model.number="customCadenceDays"
              type="number"
              min="1"
              step="1"
              class="h-7 w-16 rounded-md border border-input bg-background px-2 font-mono text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            />
            <span class="text-xs text-muted-foreground">days</span>
          </div>
        </div>
      </div>

      <!-- Option 2A Shared Energy Feel Presets + Collapsed 5-Muscle Fine-Tune -->
      <EnergyPresetPicker
        v-model="statProfile"
        preset-test-id-prefix="task-preset"
        fine-tune-test-id="task-fine-tune-btn"
        editor-panel-test-id="task-stat-editor-panel"
        summary-test-id="task-stat-summary"
      />

      <!-- Progressive Disclosure Chips for Optional Fields -->
      <div class="space-y-3 border-t border-border/70 pt-3">
        <div class="flex flex-wrap gap-2">
          <button
            type="button"
            data-testid="task-chip-notes"
            :aria-expanded="showNotes"
            class="rounded-md border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer"
            :class="
              showNotes
                ? 'border-primary/50 bg-primary/10 text-primary'
                : 'border-dashed border-border text-muted-foreground hover:border-primary/40 hover:text-foreground'
            "
            @click="showNotes = !showNotes"
          >
            {{ showNotes ? 'Notes' : '+ Notes' }}
          </button>

          <button
            v-if="prereqCandidates.length > 0"
            type="button"
            data-testid="task-chip-prereqs"
            :aria-expanded="showPrereqs"
            class="rounded-md border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer"
            :class="
              showPrereqs || selectedPrereqs.length > 0
                ? 'border-primary/50 bg-primary/10 text-primary'
                : 'border-dashed border-border text-muted-foreground hover:border-primary/40 hover:text-foreground'
            "
            @click="showPrereqs = !showPrereqs"
          >
            {{
              selectedPrereqs.length > 0
                ? `Prerequisites (${selectedPrereqs.length})`
                : `+ Prerequisites (${prereqCandidates.length})`
            }}
          </button>

          <button
            type="button"
            data-testid="task-chip-leftoff"
            :aria-expanded="showLeftOff"
            class="rounded-md border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer"
            :class="
              showLeftOff
                ? 'border-primary/50 bg-primary/10 text-primary'
                : 'border-dashed border-border text-muted-foreground hover:border-primary/40 hover:text-foreground'
            "
            @click="showLeftOff = !showLeftOff"
          >
            {{ showLeftOff ? 'Where I left off' : '+ Where I left off' }}
          </button>
        </div>

        <div v-if="showNotes" class="space-y-1">
          <label for="task-notes-input" class="text-xs font-medium text-foreground">Notes</label>
          <textarea
            id="task-notes-input"
            v-model="notes"
            rows="2"
            placeholder="Optional context, links, or materials..."
            class="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>

        <div v-if="showPrereqs && prereqCandidates.length > 0" class="space-y-1.5">
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-medium text-foreground">Must finish before this task</span>
            <span class="text-[11px] text-muted-foreground">Cycles locked automatically</span>
          </div>

          <div
            data-testid="prereq-selector-list"
            class="max-h-40 space-y-1 overflow-y-auto rounded-lg border border-border bg-surface-inset p-2"
          >
            <label
              v-for="candidate in prereqCandidates"
              :key="candidate.task.id"
              :class="
                cn(
                  'flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-xs transition-colors',
                  candidate.createsCycle
                    ? 'cursor-not-allowed opacity-60'
                    : 'cursor-pointer hover:bg-accent/50',
                )
              "
            >
              <span class="flex min-w-0 items-center gap-2">
                <input
                  type="checkbox"
                  :checked="candidate.checked"
                  :disabled="candidate.createsCycle"
                  :aria-label="candidate.task.title"
                  class="h-3.5 w-3.5 rounded border-border bg-background accent-primary"
                  @change="togglePrereq(candidate)"
                />
                <span class="truncate text-foreground">{{ candidate.task.title }}</span>
              </span>

              <span class="flex shrink-0 items-center gap-1.5">
                <Badge v-if="candidate.createsCycle" variant="warning">Creates cycle</Badge>
                <Badge v-else-if="candidate.task.done" variant="success">Done</Badge>
              </span>
            </label>
          </div>
        </div>

        <div v-if="showLeftOff" class="space-y-1">
          <label for="task-left-off-input" class="text-xs font-medium text-foreground">
            Where I Left Off
          </label>
          <input
            id="task-left-off-input"
            v-model="leftOffNote"
            type="text"
            placeholder="e.g., Cut 2×4 cleats; need pilot holes"
            class="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>
      </div>

      <p v-if="errorMessage" role="alert" class="text-xs font-medium text-status-danger">
        {{ errorMessage }}
      </p>
    </form>

    <template #footer>
      <Button type="button" variant="ghost" :disabled="saving" @click="emit('update:open', false)">
        Cancel
      </Button>
      <Button type="submit" form="task-form" :disabled="saving">
        {{ isEditMode ? 'Save Task' : 'Add Task' }}
      </Button>
    </template>
  </Dialog>
</template>
