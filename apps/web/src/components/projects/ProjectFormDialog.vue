<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { Project, ProjectKind, ProjectStatus } from '@trycycle/shared';
import SafeMarkdown from '@/components/shared/SafeMarkdown.vue';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { useProjectsStore } from '@/stores/projects';

const props = defineProps<{
  open: boolean;
  project?: Project | null;
}>();

const emit = defineEmits<{
  'update:open': [value: boolean];
  saved: [project: Project];
}>();

const projectsStore = useProjectsStore();

const title = ref('');
const kind = ref<ProjectKind>('project');
const status = ref<ProjectStatus>('active');
const description = ref('');
const descriptionTab = ref<'write' | 'preview'>('write');
const errorMessage = ref('');
const saving = ref(false);

const isEditMode = computed(() => Boolean(props.project));

const STATUS_OPTIONS: readonly { value: ProjectStatus; label: string }[] = [
  { value: 'active', label: 'Active' },
  { value: 'paused', label: 'Paused' },
  { value: 'backlog', label: 'Backlog' },
  { value: 'done', label: 'Done' },
];

const KIND_OPTIONS: readonly { value: ProjectKind; label: string; helper: string }[] = [
  {
    value: 'project',
    label: 'Project',
    helper: 'Finite goal broken into stepping-stone tasks that check off permanently.',
  },
  {
    value: 'recurring',
    label: 'Recurring',
    helper: 'Ongoing habit or upkeep loop; tasks stay open and complete per scheduled block.',
  },
];

watch(
  () => [props.open, props.project] as const,
  ([isOpen, project]) => {
    if (!isOpen) {
      return;
    }
    title.value = project?.title ?? '';
    kind.value = project?.kind ?? 'project';
    status.value = project?.status ?? 'active';
    description.value = project?.description ?? '';
    descriptionTab.value = 'write';
    errorMessage.value = '';
  },
  { immediate: true },
);

const selectedKindHelper = computed(
  () => KIND_OPTIONS.find((opt) => opt.value === kind.value)?.helper ?? '',
);

const willResetRecurringTasks = computed(() =>
  Boolean(props.project && props.project.kind === 'project' && kind.value === 'recurring'),
);

async function handleSubmit(): Promise<void> {
  const trimmedTitle = title.value.trim();
  if (!trimmedTitle) {
    errorMessage.value = 'Project title is required.';
    return;
  }

  saving.value = true;
  errorMessage.value = '';
  try {
    let savedProject: Project | null = null;
    if (props.project) {
      savedProject = await projectsStore.updateProject(props.project.id, {
        title: trimmedTitle,
        kind: kind.value,
        status: status.value,
        description: description.value,
      });
    } else {
      savedProject = await projectsStore.createProject({
        title: trimmedTitle,
        kind: kind.value,
        status: status.value,
        description: description.value,
      });
    }

    if (savedProject) {
      emit('saved', savedProject);
    }
    emit('update:open', false);
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <Dialog
    :open="props.open"
    :title="isEditMode ? 'Edit Project' : 'New Project'"
    description="Organize a finite project or ongoing recurring routine with safe Markdown notes."
    content-class="max-w-xl"
    @update:open="emit('update:open', $event)"
  >
    <form id="project-form" class="space-y-4" @submit.prevent="handleSubmit">
      <div class="space-y-1.5">
        <label for="project-title-input" class="text-xs font-medium text-foreground">
          Project Title
        </label>
        <input
          id="project-title-input"
          v-model="title"
          type="text"
          placeholder="e.g., Remodel Home Office"
          class="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        />
      </div>

      <div class="grid gap-4 sm:grid-cols-2">
        <div class="space-y-1.5">
          <span class="block text-xs font-medium text-foreground">Kind</span>
          <div class="grid grid-cols-2 gap-1.5" role="group" aria-label="Project kind">
            <button
              v-for="opt in KIND_OPTIONS"
              :key="opt.value"
              type="button"
              :aria-pressed="kind === opt.value"
              :class="
                cn(
                  'rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  kind === opt.value
                    ? 'border-primary bg-primary/15 text-primary'
                    : 'border-border bg-background/60 text-muted-foreground hover:bg-accent hover:text-accent-foreground',
                )
              "
              @click="kind = opt.value"
            >
              {{ opt.label }}
            </button>
          </div>
          <p class="text-[11px] leading-snug text-muted-foreground">
            {{ selectedKindHelper }}
          </p>
          <p v-if="willResetRecurringTasks" class="text-[11px] text-status-warning">
            Switching to recurring will reset completed tasks in this project back to open.
          </p>
        </div>

        <div class="space-y-1.5">
          <label for="project-status-select" class="block text-xs font-medium text-foreground">
            Status
          </label>
          <select
            id="project-status-select"
            v-model="status"
            class="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          >
            <option v-for="opt in STATUS_OPTIONS" :key="opt.value" :value="opt.value">
              {{ opt.label }}
            </option>
          </select>
        </div>
      </div>

      <div class="space-y-2">
        <div class="flex items-center justify-between gap-2">
          <label for="project-description-input" class="text-xs font-medium text-foreground">
            Description (Markdown)
          </label>
          <div
            class="inline-flex rounded-lg border border-border bg-background/70 p-0.5"
            role="tablist"
            aria-label="Description editor mode"
          >
            <button
              type="button"
              role="tab"
              :aria-selected="descriptionTab === 'write'"
              :class="
                cn(
                  'rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
                  descriptionTab === 'write'
                    ? 'bg-primary/20 text-primary'
                    : 'text-muted-foreground hover:text-foreground',
                )
              "
              @click="descriptionTab = 'write'"
            >
              Write
            </button>
            <button
              type="button"
              role="tab"
              :aria-selected="descriptionTab === 'preview'"
              :class="
                cn(
                  'rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
                  descriptionTab === 'preview'
                    ? 'bg-primary/20 text-primary'
                    : 'text-muted-foreground hover:text-foreground',
                )
              "
              @click="descriptionTab = 'preview'"
            >
              Preview
            </button>
          </div>
        </div>

        <textarea
          v-if="descriptionTab === 'write'"
          id="project-description-input"
          v-model="description"
          rows="5"
          placeholder="Supports # headings, - bullets, - [ ] checklists, **bold**, `code`, and https:// links."
          class="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        />

        <div
          v-else
          data-testid="project-description-preview"
          class="min-h-[120px] rounded-lg border border-border bg-background/50 p-3"
        >
          <SafeMarkdown :source="description" empty-text="Nothing to preview yet." />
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
      <Button type="submit" form="project-form" :disabled="saving">
        {{ isEditMode ? 'Save Changes' : 'Create Project' }}
      </Button>
    </template>
  </Dialog>
</template>
