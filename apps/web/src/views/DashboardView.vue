<script setup lang="ts">
import { computed, ref } from 'vue';
import { RouterLink } from 'vue-router';
import { MUSCLE_GROUPS, DEFAULT_FATIGUE_CONFIG } from '@trycycle/shared';
import { Clock, FolderKanban, Sun, Sunset } from 'lucide-vue-next';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useProjectsStore } from '@/stores/projects';
import { useSettingsStore } from '@/stores/settings';
import { useSyncStore } from '@/stores/sync';
import { useSunTimes } from '@/utils/sunTimes';

const projectsStore = useProjectsStore();
const settingsStore = useSettingsStore();
const syncStore = useSyncStore();

const today = ref(new Date());
const locationRef = computed(() => settingsStore.location);
const { sunriseHour, sunsetHour } = useSunTimes(locationRef, today);

function formatFractionalHour(hour: number): string {
  const h = Math.floor(hour) % 24;
  const m = Math.round((hour - Math.floor(hour)) * 60) % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}
</script>

<template>
  <div class="space-y-6">
    <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
      <div>
        <h1 class="text-2xl font-bold tracking-tight">Cockpit Dashboard</h1>
        <p class="text-sm text-muted-foreground">
          Local-first 24-hour energy cockpit &amp; 5-muscle fatigue engine.
        </p>
      </div>
      <div class="flex items-center gap-2">
        <Badge variant="outline"> Milestone 1 Shell </Badge>
        <Button as-child size="sm" variant="secondary">
          <RouterLink to="/projects">Manage Projects</RouterLink>
        </Button>
      </div>
    </div>

    <div class="grid gap-4 md:grid-cols-3">
      <Card>
        <CardHeader>
          <CardTitle class="flex items-center gap-2">
            <Clock class="h-4 w-4 text-primary" />
            24h Donut Clock
          </CardTitle>
          <CardDescription>Interactive D3 SVG clock arrives in Milestone 3</CardDescription>
        </CardHeader>
        <CardContent class="space-y-3">
          <div
            class="h-32 rounded-lg border border-dashed border-border bg-background/50 flex flex-col items-center justify-center text-center px-4"
          >
            <span class="text-xs font-medium text-muted-foreground">
              Solar Sky Reference ({{ settingsStore.location?.name ?? 'Default 6h / 18h' }})
            </span>
            <div class="mt-2 flex items-center gap-4 text-xs">
              <span class="inline-flex items-center gap-1 text-amber-300">
                <Sun class="h-3.5 w-3.5" />
                {{ formatFractionalHour(sunriseHour) }}
              </span>
              <span class="inline-flex items-center gap-1 text-indigo-300">
                <Sunset class="h-3.5 w-3.5" />
                {{ formatFractionalHour(sunsetHour) }}
              </span>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle class="flex items-center gap-2">
            <FolderKanban class="h-4 w-4 text-primary" />
            Active Projects
          </CardTitle>
          <CardDescription>Stored locally in IndexedDB &amp; delta-synced</CardDescription>
        </CardHeader>
        <CardContent class="space-y-2">
          <div class="text-3xl font-bold">
            {{ projectsStore.activeProjects.length }}
          </div>
          <p class="text-xs text-muted-foreground">
            {{ projectsStore.visibleTasks.length }} stepping-stone tasks ·
            {{ syncStore.pendingCount }} pending sync changes
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>5-Muscle RPG Reserves</CardTitle>
          <CardDescription>
            Active palette: {{ settingsStore.activePalette.label }}
          </CardDescription>
        </CardHeader>
        <CardContent class="space-y-2">
          <div
            v-for="muscle in MUSCLE_GROUPS"
            :key="muscle"
            class="flex items-center justify-between text-xs"
          >
            <span class="capitalize text-muted-foreground">{{ muscle }}</span>
            <span
              class="inline-flex items-center gap-1.5 font-medium"
              :style="{ color: settingsStore.activePalette.muscles[muscle].stroke }"
            >
              <span
                class="h-2.5 w-2.5 rounded-full"
                :style="{ backgroundColor: settingsStore.activePalette.muscles[muscle].fill }"
              />
              100%
            </span>
          </div>
          <p class="pt-1 text-[11px] text-muted-foreground">
            Red-zone threshold: {{ DEFAULT_FATIGUE_CONFIG.redZoneThreshold }}%
          </p>
        </CardContent>
      </Card>
    </div>
  </div>
</template>
