<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  getProjectLastTouchedAt,
  getTaskBlockingStatus,
  type Project,
  type ProjectStatus,
  type Task,
} from '@trycycle/shared';
import { CalendarClock, Pencil, Plus, Repeat, Trash2 } from 'lucide-vue-next';
import SafeMarkdown from '@/components/shared/SafeMarkdown.vue';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { useProjectsStore } from '@/stores/projects';
import { useScheduleStore } from '@/stores/schedule';
import TaskFormDialog from './TaskFormDialog.vue';
import TaskRowCard from './TaskRowCard.vue';

type TaskFilter = 'all' | 'ready' | 'blocked' | 'done';

const props = defineProps<{
  project: Project;
}>();

const emit = defineEmits<{
  'edit-project': [project: Project];
  'deleted-project': [projectId: string];
}>();

const projectsStore = useProjectsStore();
const scheduleStore = useScheduleStore();

const taskFilter = ref<TaskFilter>('all');
const taskDialogOpen = ref(false);
const editingTask = ref<Task | null>(null);
const deleteConfirmOpen = ref(false);
const deletingProject = ref(false);

watch(
  () => props.project.id,
  () => {
    taskFilter.value = 'all';
    taskDialogOpen.value = false;
    editingTask.value = null;
    deleteConfirmOpen.value = false;
  },
);

const projectTasks = computed(() => projectsStore.tasksForProject(props.project.id));

const lastTouchedAt = computed(() =>
  getProjectLastTouchedAt(props.project, scheduleStore.visibleTimeBlocks),
);

const statusBadgeVariant = computed(() => {
  const map: Record<ProjectStatus, 'success' | 'warning' | 'secondary' | 'outline'> = {
    active: 'success',
    paused: 'warning',
    backlog: 'secondary',
    done: 'outline',
  };
  return map[props.project.status];
});

const taskCounts = computed(() => {
  let ready = 0;
  let blocked = 0;
  let done = 0;
  const tasks = projectTasks.value;

  for (const task of tasks) {
    if (props.project.kind !== 'recurring' && task.done) {
      done++;
      continue;
    }
    const status = getTaskBlockingStatus(tasks, task.id);
    if (status.isBlocked) {
      blocked++;
    } else {
      ready++;
    }
  }

  return {
    all: tasks.length,
    ready,
    blocked,
    done,
  };
});

const filteredTasks = computed(() => {
  const tasks = projectTasks.value;
  if (taskFilter.value === 'all') {
    return tasks;
  }
  return tasks.filter((task) => {
    const isDone = props.project.kind !== 'recurring' && task.done;
    if (taskFilter.value === 'done') {
      return isDone;
    }
    if (isDone) {
      return false;
    }
    const status = getTaskBlockingStatus(tasks, task.id);
    return taskFilter.value === 'blocked' ? status.isBlocked : !status.isBlocked;
  });
});

const FILTER_TABS: readonly { value: TaskFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'ready', label: 'Ready' },
  { value: 'blocked', label: 'Blocked' },
  { value: 'done', label: 'Done' },
];

function openCreateTask(): void {
  editingTask.value = null;
  taskDialogOpen.value = true;
}

function openEditTask(task: Task): void {
  editingTask.value = task;
  taskDialogOpen.value = true;
}

async function handleToggleTaskDone(taskId: string): Promise<void> {
  await projectsStore.toggleTaskDone(taskId);
}

async function handleDeleteTask(task: Task): Promise<void> {
  await projectsStore.deleteTask(task.id);
}

async function confirmDeleteProject(): Promise<void> {
  deletingProject.value = true;
  try {
    const id = props.project.id;
    await projectsStore.deleteProject(id);
    deleteConfirmOpen.value = false;
    emit('deleted-project', id);
  } finally {
    deletingProject.value = false;
  }
}
</script>

<template>
  <div data-testid="project-detail-panel" class="space-y-4">
    <Card>
      <CardHeader class="pb-4">
        <div class="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div class="space-y-2 min-w-0">
            <div class="flex flex-wrap items-center gap-2">
              <CardTitle class="text-xl break-words">{{ props.project.title }}</CardTitle>
              <Badge variant="outline" class="capitalize">
                <Repeat v-if="props.project.kind === 'recurring'" class="h-3 w-3" />
                {{ props.project.kind }}
              </Badge>
              <Badge :variant="statusBadgeVariant" class="capitalize">
                {{ props.project.status }}
              </Badge>
            </div>

            <div
              data-testid="project-last-touched"
              class="inline-flex items-center gap-1.5 text-xs text-muted-foreground"
            >
              <CalendarClock class="h-3.5 w-3.5" />
              <span>
                Last touched:
                <strong class="font-medium text-foreground">
                  {{ lastTouchedAt ?? 'Never' }}
                </strong>
              </span>
            </div>
          </div>

          <div class="flex shrink-0 items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              @click="emit('edit-project', props.project)"
            >
              <Pencil class="h-3.5 w-3.5" />
              Edit
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              class="text-rose-300 hover:bg-destructive/15 hover:text-rose-200"
              @click="deleteConfirmOpen = true"
            >
              <Trash2 class="h-3.5 w-3.5" />
              Delete
            </Button>
          </div>
        </div>
      </CardHeader>

      <CardContent class="border-t border-border/60 pt-4">
        <SafeMarkdown
          :source="props.project.description"
          empty-text="No description yet. Edit this project to add Markdown notes or checklists."
        />
      </CardContent>
    </Card>

    <Card>
      <CardHeader class="pb-3">
        <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle class="text-base">Stepping-Stone Tasks</CardTitle>
            <p class="text-xs text-muted-foreground mt-0.5">
              <template v-if="props.project.kind === 'recurring'">
                Recurring tasks stay open here and complete per scheduled block.
              </template>
              <template v-else>
                Break the work into S/M/L steps and chain prerequisites to unlock downstream tasks.
              </template>
            </p>
          </div>

          <Button type="button" size="sm" @click="openCreateTask">
            <Plus class="h-4 w-4" />
            Add Task
          </Button>
        </div>

        <div class="flex flex-wrap gap-1.5 pt-2" role="tablist" aria-label="Filter project tasks">
          <button
            v-for="tab in FILTER_TABS"
            :key="tab.value"
            type="button"
            role="tab"
            :aria-selected="taskFilter === tab.value"
            :class="
              cn(
                'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                taskFilter === tab.value
                  ? 'border-primary bg-primary/15 text-primary'
                  : 'border-border bg-background/60 text-muted-foreground hover:bg-accent hover:text-accent-foreground',
              )
            "
            @click="taskFilter = tab.value"
          >
            <span>{{ tab.label }}</span>
            <span class="font-mono text-[11px] opacity-80">{{ taskCounts[tab.value] }}</span>
          </button>
        </div>
      </CardHeader>

      <CardContent class="space-y-2.5">
        <div
          v-if="projectTasks.length === 0"
          class="rounded-xl border border-dashed border-border bg-background/30 p-6 text-center text-sm text-muted-foreground"
        >
          No stepping-stone tasks yet. Add your first small step to start tracking momentum.
        </div>

        <div
          v-else-if="filteredTasks.length === 0"
          class="rounded-xl border border-dashed border-border bg-background/30 p-6 text-center text-sm text-muted-foreground"
        >
          No tasks match the "{{ taskFilter }}" filter.
        </div>

        <TaskRowCard
          v-for="task in filteredTasks"
          v-else
          :key="task.id"
          :task="task"
          :project-kind="props.project.kind"
          :all-project-tasks="projectTasks"
          @toggle-done="handleToggleTaskDone"
          @edit="openEditTask"
          @delete="handleDeleteTask"
        />
      </CardContent>
    </Card>

    <TaskFormDialog
      v-model:open="taskDialogOpen"
      :project-id="props.project.id"
      :project-kind="props.project.kind"
      :task="editingTask"
      :sibling-tasks="projectTasks"
    />

    <Dialog
      v-model:open="deleteConfirmOpen"
      title="Delete Project"
      :description="`Are you sure you want to delete “${props.project.title}”?`"
    >
      <p class="text-sm text-muted-foreground">
        This will tombstone the project and all {{ projectTasks.length }} stepping-stone
        {{ projectTasks.length === 1 ? 'task' : 'tasks' }} inside it across synced devices.
      </p>

      <template #footer>
        <Button
          type="button"
          variant="ghost"
          :disabled="deletingProject"
          @click="deleteConfirmOpen = false"
        >
          Cancel
        </Button>
        <Button
          type="button"
          variant="destructive"
          data-testid="confirm-delete-project"
          :disabled="deletingProject"
          @click="confirmDeleteProject"
        >
          Confirm Delete
        </Button>
      </template>
    </Dialog>
  </div>
</template>
