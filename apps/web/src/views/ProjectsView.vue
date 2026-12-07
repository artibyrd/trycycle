<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  getTaskBlockingStatus,
  type Project,
  type ProjectKind,
  type ProjectStatus,
} from '@trycycle/shared';
import { FolderKanban, FolderPlus, Repeat, Search } from 'lucide-vue-next';
import ProjectDetailPanel from '@/components/projects/ProjectDetailPanel.vue';
import ProjectFormDialog from '@/components/projects/ProjectFormDialog.vue';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { useProjectsStore } from '@/stores/projects';

type StatusFilter = 'all' | ProjectStatus;
type KindFilter = 'all' | ProjectKind;

const projectsStore = useProjectsStore();

const statusFilter = ref<StatusFilter>('all');
const kindFilter = ref<KindFilter>('all');
const searchQuery = ref('');
const selectedProjectId = ref<string | null>(null);

const projectDialogOpen = ref(false);
const editingProject = ref<Project | null>(null);

const STATUS_FILTERS: readonly { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'paused', label: 'Paused' },
  { value: 'backlog', label: 'Backlog' },
  { value: 'done', label: 'Done' },
];

const KIND_FILTERS: readonly { value: KindFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'project', label: 'Project' },
  { value: 'recurring', label: 'Recurring' },
];

const filteredProjects = computed(() => {
  const query = searchQuery.value.trim().toLowerCase();

  return projectsStore.visibleProjects.filter((project) => {
    if (statusFilter.value !== 'all' && project.status !== statusFilter.value) {
      return false;
    }
    if (kindFilter.value !== 'all' && project.kind !== kindFilter.value) {
      return false;
    }
    if (query) {
      const inTitle = project.title.toLowerCase().includes(query);
      const inDescription = project.description.toLowerCase().includes(query);
      if (!inTitle && !inDescription) {
        return false;
      }
    }
    return true;
  });
});

watch(
  filteredProjects,
  (list) => {
    if (list.length === 0) {
      selectedProjectId.value = null;
      return;
    }
    const stillVisible = list.some((project) => project.id === selectedProjectId.value);
    if (!stillVisible) {
      selectedProjectId.value = list[0]?.id ?? null;
    }
  },
  { immediate: true },
);

const selectedProject = computed(
  () => filteredProjects.value.find((project) => project.id === selectedProjectId.value) ?? null,
);

function projectTaskStats(project: Project): { total: number; ready: number; done: number } {
  const tasks = projectsStore.tasksForProject(project.id);
  let ready = 0;
  let done = 0;

  for (const task of tasks) {
    if (project.kind !== 'recurring' && task.done) {
      done++;
      continue;
    }
    if (!getTaskBlockingStatus(tasks, task.id).isBlocked) {
      ready++;
    }
  }

  return { total: tasks.length, ready, done };
}

function statusVariant(status: ProjectStatus): 'success' | 'warning' | 'secondary' | 'outline' {
  const map: Record<ProjectStatus, 'success' | 'warning' | 'secondary' | 'outline'> = {
    active: 'success',
    paused: 'warning',
    backlog: 'secondary',
    done: 'outline',
  };
  return map[status];
}

function openCreateProject(): void {
  editingProject.value = null;
  projectDialogOpen.value = true;
}

function openEditProject(project: Project): void {
  editingProject.value = project;
  projectDialogOpen.value = true;
}

function handleProjectSaved(project: Project): void {
  selectedProjectId.value = project.id;
}

function handleProjectDeleted(deletedId: string): void {
  if (selectedProjectId.value === deletedId) {
    selectedProjectId.value = filteredProjects.value[0]?.id ?? null;
  }
}

function clearFilters(): void {
  statusFilter.value = 'all';
  kindFilter.value = 'all';
  searchQuery.value = '';
}
</script>

<template>
  <div class="space-y-6">
    <div class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h1 class="text-2xl font-bold tracking-tight">Projects &amp; Stepping Stones</h1>
        <p class="text-sm text-muted-foreground">
          Break finite goals into prerequisite steps and manage recurring routines with 5-muscle
          profiles.
        </p>
      </div>

      <Button type="button" data-testid="new-project-btn" @click="openCreateProject">
        <FolderPlus class="h-4 w-4" />
        New Project
      </Button>
    </div>

    <Card
      v-if="projectsStore.visibleProjects.length === 0"
      data-testid="projects-empty-state"
      class="border-dashed"
    >
      <CardContent class="flex flex-col items-center justify-center py-12 text-center space-y-4">
        <div
          class="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary"
        >
          <FolderKanban class="h-6 w-6" />
        </div>
        <div class="max-w-md space-y-1.5">
          <h2 class="text-lg font-semibold">No projects yet</h2>
          <p class="text-sm text-muted-foreground">
            Create your first project or recurring routine to start organizing stepping-stone tasks
            and cognitive fatigue profiles.
          </p>
        </div>
        <Button type="button" @click="openCreateProject">
          <FolderPlus class="h-4 w-4" />
          Create First Project
        </Button>
      </CardContent>
    </Card>

    <template v-else>
      <div class="flex flex-col gap-3 rounded-xl border border-border bg-card/70 p-3.5">
        <div class="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div
            class="flex flex-wrap items-center gap-1.5"
            role="group"
            aria-label="Filter by project status"
          >
            <button
              v-for="pill in STATUS_FILTERS"
              :key="pill.value"
              type="button"
              :aria-pressed="statusFilter === pill.value"
              :class="
                cn(
                  'rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  statusFilter === pill.value
                    ? 'border-primary bg-primary/15 text-primary'
                    : 'border-border bg-background/60 text-muted-foreground hover:bg-accent hover:text-accent-foreground',
                )
              "
              @click="statusFilter = pill.value"
            >
              {{ pill.label }}
            </button>
          </div>

          <div class="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div
              class="inline-flex rounded-lg border border-border bg-background/60 p-0.5"
              role="group"
              aria-label="Filter by project kind"
            >
              <button
                v-for="opt in KIND_FILTERS"
                :key="opt.value"
                type="button"
                :aria-pressed="kindFilter === opt.value"
                :class="
                  cn(
                    'rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
                    kindFilter === opt.value
                      ? 'bg-primary/20 text-primary'
                      : 'text-muted-foreground hover:text-foreground',
                  )
                "
                @click="kindFilter = opt.value"
              >
                {{ opt.label }}
              </button>
            </div>

            <div class="relative min-w-[220px]">
              <Search
                class="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
              />
              <input
                v-model="searchQuery"
                type="search"
                aria-label="Search projects"
                placeholder="Search projects..."
                class="w-full rounded-lg border border-input bg-background pl-8 pr-3 py-1.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              />
            </div>
          </div>
        </div>
      </div>

      <Card v-if="filteredProjects.length === 0" data-testid="projects-filter-empty-state">
        <CardContent class="flex flex-col items-center justify-center py-10 text-center space-y-3">
          <p class="text-sm text-muted-foreground">
            No projects match your current status, kind, or search filters.
          </p>
          <Button type="button" variant="outline" size="sm" @click="clearFilters">
            Reset Filters
          </Button>
        </CardContent>
      </Card>

      <div v-else class="grid gap-6 lg:grid-cols-[340px_1fr] items-start">
        <div class="space-y-2.5" role="list" aria-label="Projects list">
          <button
            v-for="project in filteredProjects"
            :key="project.id"
            type="button"
            data-testid="project-list-item"
            :aria-current="selectedProject?.id === project.id ? 'true' : undefined"
            :class="
              cn(
                'w-full rounded-xl border p-3.5 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                selectedProject?.id === project.id
                  ? 'border-primary bg-primary/10 shadow-sm'
                  : 'border-border bg-card hover:bg-accent/50',
              )
            "
            @click="selectedProjectId = project.id"
          >
            <div class="flex items-start justify-between gap-2">
              <span class="font-semibold text-sm text-foreground break-words">
                {{ project.title }}
              </span>
              <Badge :variant="statusVariant(project.status)" class="shrink-0 capitalize">
                {{ project.status }}
              </Badge>
            </div>

            <div
              class="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground"
            >
              <span class="inline-flex items-center gap-1 capitalize">
                <Repeat v-if="project.kind === 'recurring'" class="h-3 w-3 text-primary" />
                {{ project.kind }}
              </span>
              <span>
                {{ projectTaskStats(project).ready }} ready ·
                {{ projectTaskStats(project).total }}
                {{ projectTaskStats(project).total === 1 ? 'task' : 'tasks' }}
              </span>
            </div>
          </button>
        </div>

        <ProjectDetailPanel
          v-if="selectedProject"
          :project="selectedProject"
          @edit-project="openEditProject"
          @deleted-project="handleProjectDeleted"
        />
      </div>
    </template>

    <ProjectFormDialog
      v-model:open="projectDialogOpen"
      :project="editingProject"
      @saved="handleProjectSaved"
    />
  </div>
</template>
