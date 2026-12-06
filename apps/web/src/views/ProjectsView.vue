<script setup lang="ts">
import { ref } from 'vue';
import { FolderPlus, Trash2 } from 'lucide-vue-next';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useProjectsStore } from '@/stores/projects';

const projectsStore = useProjectsStore();
const newTitle = ref('');
const newDescription = ref('');

async function handleCreateProject(): Promise<void> {
  const title = newTitle.value.trim();
  if (!title) {
    return;
  }
  await projectsStore.createProject({
    title,
    description: newDescription.value,
    kind: 'project',
    status: 'active',
  });
  newTitle.value = '';
  newDescription.value = '';
}
</script>

<template>
  <div class="space-y-6">
    <div>
      <h1 class="text-2xl font-bold tracking-tight">Projects &amp; Stepping Stones</h1>
      <p class="text-sm text-muted-foreground">
        Full prerequisite DAG editor arrives in Milestone 2. Offline Dexie persistence is active
        now.
      </p>
    </div>

    <Card>
      <CardHeader>
        <CardTitle>Quick Create Project (Local-First)</CardTitle>
        <CardDescription>
          Writes directly to IndexedDB and queues a delta push when online.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form class="flex flex-col sm:flex-row gap-3" @submit.prevent="handleCreateProject">
          <input
            v-model="newTitle"
            type="text"
            placeholder="Project title (e.g., Ship Trycycle v2)"
            class="flex-1 rounded-lg border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
          />
          <input
            v-model="newDescription"
            type="text"
            placeholder="Short description (optional)"
            class="flex-1 rounded-lg border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
          />
          <Button type="submit">
            <FolderPlus class="h-4 w-4" />
            Add Project
          </Button>
        </form>
      </CardContent>
    </Card>

    <div class="grid gap-3 md:grid-cols-2">
      <Card v-for="project in projectsStore.visibleProjects" :key="project.id">
        <CardHeader class="pb-3">
          <div class="flex items-start justify-between gap-2">
            <div>
              <CardTitle>{{ project.title }}</CardTitle>
              <CardDescription v-if="project.description">
                {{ project.description }}
              </CardDescription>
            </div>
            <div class="flex items-center gap-2">
              <Badge variant="outline">
                {{ project.status }}
              </Badge>
              <Button
                variant="ghost"
                size="icon"
                class="h-8 w-8 text-muted-foreground hover:text-destructive"
                title="Tombstone delete project"
                @click="projectsStore.deleteProject(project.id)"
              >
                <Trash2 class="h-4 w-4" />
              </Button>
            </div>
          </div>
        </CardHeader>
      </Card>
    </div>
  </div>
</template>
