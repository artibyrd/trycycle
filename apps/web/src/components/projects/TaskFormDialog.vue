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
import StatProfileEditor from '@/components/shared/StatProfileEditor.vue';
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
const errorMessage = ref('');
const saving = ref(false);

const isEditMode = computed(() => Boolean(props.task));
const isRecurring = computed(() => props.projectKind === 'recurring');

const SIZE_OPTIONS: readonly { value: TaskSize; label: string; hint: string }[] = [
  { value: 'S', label: 'S', hint: '15-45m' },
  { value: 'M', label: 'M', hint: '45-90m' },
  { value: 'L', label: 'L', hint: '90-180m' },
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
    :title="isEditMode ? 'Edit Stepping-Stone Task' : 'New Stepping-Stone Task'"
    description="Define task size, 5-muscle energy profile, breadcrumbs, and prerequisites."
    content-class="max-w-2xl"
    @update:open="emit('update:open', $event)"
  >
    <form id="task-form" class="space-y-4" @submit.prevent="handleSubmit">
      <div class="grid gap-4 sm:grid-cols-[1fr_auto]">
        <div class="space-y-1.5">
          <label for="task-title-input" class="text-xs font-medium text-foreground">
            Task Title
          </label>
          <input
            id="task-title-input"
            v-model="title"
            type="text"
            placeholder="e.g., Measure & frame closet shelving"
            class="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>

        <div class="space-y-1.5">
          <span class="block text-xs font-medium text-foreground">Size</span>
          <div class="grid grid-cols-3 gap-1.5" role="group" aria-label="Task size">
            <button
              v-for="opt in SIZE_OPTIONS"
              :key="opt.value"
              type="button"
              :aria-pressed="size === opt.value"
              :class="
                cn(
                  'rounded-lg border px-2.5 py-1.5 text-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  size === opt.value
                    ? 'border-primary bg-primary/15 text-primary'
                    : 'border-border bg-background/60 text-muted-foreground hover:bg-accent hover:text-accent-foreground',
                )
              "
              @click="size = opt.value"
            >
              <div class="font-mono text-xs font-semibold">{{ opt.label }}</div>
              <div class="text-[10px] opacity-80">{{ opt.hint }}</div>
            </button>
          </div>
        </div>
      </div>

      <div
        v-if="isRecurring"
        class="space-y-2 rounded-lg border border-border bg-background/40 p-3"
      >
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span class="text-xs font-medium text-foreground">Recurrence Cadence</span>
          <span class="text-[11px] text-muted-foreground">
            Recurring tasks stay open and complete per scheduled block
          </span>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <div class="inline-flex rounded-lg border border-border bg-background/70 p-0.5">
            <button
              v-for="opt in CADENCE_OPTIONS"
              :key="opt.value"
              type="button"
              :aria-pressed="recurrenceCadence === opt.value"
              :class="
                cn(
                  'rounded-md px-3 py-1 text-xs font-medium transition-colors cursor-pointer',
                  recurrenceCadence === opt.value
                    ? 'bg-primary/20 text-primary'
                    : 'text-muted-foreground hover:text-foreground',
                )
              "
              @click="recurrenceCadence = opt.value"
            >
              {{ opt.label }}
            </button>
          </div>

          <div v-if="recurrenceCadence === 'custom'" class="flex items-center gap-2">
            <label for="custom-cadence-days" class="text-xs text-muted-foreground"> Every </label>
            <input
              id="custom-cadence-days"
              v-model.number="customCadenceDays"
              type="number"
              min="1"
              step="1"
              class="w-20 rounded-lg border border-input bg-background px-2.5 py-1 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            />
            <span class="text-xs text-muted-foreground">days</span>
          </div>
        </div>
      </div>

      <div class="space-y-1.5">
        <span class="block text-xs font-medium text-foreground">
          5-Muscle Stat Modifier Profile
        </span>
        <StatProfileEditor v-model="statProfile" compact />
      </div>

      <div class="grid gap-4 sm:grid-cols-2">
        <div class="space-y-1.5">
          <label for="task-left-off-input" class="text-xs font-medium text-foreground">
            Where I Left Off
          </label>
          <input
            id="task-left-off-input"
            v-model="leftOffNote"
            type="text"
            placeholder="e.g., Cut 2x4 cleats; need pilot holes"
            class="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>

        <div class="space-y-1.5">
          <label for="task-notes-input" class="text-xs font-medium text-foreground"> Notes </label>
          <textarea
            id="task-notes-input"
            v-model="notes"
            rows="2"
            placeholder="Optional context, links, or materials..."
            class="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>
      </div>

      <div class="space-y-2">
        <div class="flex items-center justify-between gap-2">
          <span class="text-xs font-medium text-foreground">Prerequisites (Same Project)</span>
          <span class="text-[11px] text-muted-foreground">
            Cycle-creating candidates are locked automatically
          </span>
        </div>

        <div
          v-if="prereqCandidates.length === 0"
          class="rounded-lg border border-dashed border-border px-3 py-2.5 text-xs text-muted-foreground"
        >
          No other tasks in this project yet. Add more tasks to chain prerequisites.
        </div>

        <div
          v-else
          data-testid="prereq-selector-list"
          class="max-h-44 space-y-1.5 overflow-y-auto rounded-lg border border-border bg-background/40 p-2.5"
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
