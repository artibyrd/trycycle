<script setup lang="ts">
import { computed, ref } from 'vue';
import { RouterLink } from 'vue-router';
import { DEFAULT_FATIGUE_CONFIG, MUSCLE_GROUPS, getTaskBlockingStatus } from '@trycycle/shared';
import { CalendarDays, Clock, FolderKanban, RotateCcw, Sun, Sunset } from 'lucide-vue-next';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useProjectsStore } from '@/stores/projects';
import { formatLocalIsoDate, useScheduleStore } from '@/stores/schedule';
import { useSettingsStore } from '@/stores/settings';
import { useSyncStore } from '@/stores/sync';
import { useTemplatesStore } from '@/stores/templates';
import { useSunTimes } from '@/utils/sunTimes';

const projectsStore = useProjectsStore();
const templatesStore = useTemplatesStore();
const scheduleStore = useScheduleStore();
const settingsStore = useSettingsStore();
const syncStore = useSyncStore();

const today = ref(new Date());
const todayStr = computed(() => formatLocalIsoDate(today.value));
const locationRef = computed(() => settingsStore.location);
const { sunriseHour, sunsetHour } = useSunTimes(locationRef, today);

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

const taskReadinessSummary = computed(() => {
  const activeProjectIds = new Set(projectsStore.activeProjects.map((p) => p.id));
  const allVisibleTasks = projectsStore.visibleTasks;
  let ready = 0;
  let blocked = 0;
  let done = 0;

  for (const task of allVisibleTasks) {
    if (!activeProjectIds.has(task.projectId)) {
      continue;
    }
    if (task.done) {
      done++;
      continue;
    }
    const status = getTaskBlockingStatus(allVisibleTasks, task.id);
    if (status.isBlocked) {
      blocked++;
    } else {
      ready++;
    }
  }

  return { ready, blocked, done };
});

const todayResolved = computed(() => scheduleStore.resolvedTemplateForDate(todayStr.value));

const overrideSelectValue = computed(() => {
  if (todayResolved.value.source !== 'override') {
    return '__default__';
  }
  return todayResolved.value.template?.id ?? '__none__';
});

async function handleTodayOverrideChange(event: Event): Promise<void> {
  const select = event.target as HTMLSelectElement;
  const val = select.value;
  if (val === '__default__') {
    await scheduleStore.clearDateTemplateOverride(todayStr.value);
    return;
  }
  if (val === '__none__' || val === '') {
    await scheduleStore.setDateTemplateOverride(todayStr.value, null);
    return;
  }
  await scheduleStore.setDateTemplateOverride(todayStr.value, val);
}

async function handleResetTodayOverride(): Promise<void> {
  await scheduleStore.clearDateTemplateOverride(todayStr.value);
}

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
      <div class="flex flex-wrap items-center gap-2">
        <Badge variant="outline">Milestone 2</Badge>
        <Button as-child size="sm" variant="secondary">
          <RouterLink to="/projects">Manage Projects</RouterLink>
        </Button>
        <Button as-child size="sm" variant="outline">
          <RouterLink to="/templates">Day Templates</RouterLink>
        </Button>
      </div>
    </div>

    <div class="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
      <!-- Solar Sky Reference -->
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

      <!-- Active Projects & Ready/Blocked Tasks -->
      <Card data-testid="dashboard-projects-card">
        <CardHeader>
          <CardTitle class="flex items-center gap-2">
            <FolderKanban class="h-4 w-4 text-primary" />
            Active Projects
          </CardTitle>
          <CardDescription>Stepping-stone readiness across active projects</CardDescription>
        </CardHeader>
        <CardContent class="space-y-3">
          <div class="flex items-baseline justify-between">
            <span class="text-3xl font-bold" data-testid="dashboard-active-projects-count">
              {{ projectsStore.activeProjects.length }}
            </span>
            <span class="text-xs text-muted-foreground">
              {{ projectsStore.visibleProjects.length }} total
            </span>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <Badge variant="success" data-testid="dashboard-ready-tasks-badge">
              {{ taskReadinessSummary.ready }} Ready
            </Badge>
            <Badge variant="warning" data-testid="dashboard-blocked-tasks-badge">
              {{ taskReadinessSummary.blocked }} Blocked
            </Badge>
          </div>

          <p class="text-xs text-muted-foreground">
            {{ taskReadinessSummary.done }} completed · {{ syncStore.pendingCount }} pending sync
          </p>
        </CardContent>
      </Card>

      <!-- Today's Resolved Template -->
      <Card data-testid="dashboard-today-template-card">
        <CardHeader>
          <CardTitle class="flex items-center gap-2">
            <CalendarDays class="h-4 w-4 text-primary" />
            Today's Template
          </CardTitle>
          <CardDescription>
            {{ todayStr }} ({{ WEEKDAY_SHORT[todayResolved.weekday] }})
          </CardDescription>
        </CardHeader>
        <CardContent class="space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span
              class="text-lg font-semibold text-foreground truncate"
              data-testid="dashboard-today-template-name"
            >
              {{ todayResolved.template?.name ?? 'No template' }}
            </span>

            <Badge
              v-if="todayResolved.source === 'override'"
              variant="warning"
              data-testid="dashboard-today-template-source"
            >
              Override active
            </Badge>
            <Badge
              v-else-if="todayResolved.source === 'weekday-default'"
              variant="success"
              data-testid="dashboard-today-template-source"
            >
              Weekday default
            </Badge>
            <Badge v-else variant="outline" data-testid="dashboard-today-template-source">
              No template
            </Badge>
          </div>

          <p class="text-xs text-muted-foreground">
            <template v-if="todayResolved.template">
              {{ todayResolved.template.slots.length }}
              {{ todayResolved.template.slots.length === 1 ? 'slot' : 'slots' }} scheduled
            </template>
            <template v-else> Assign a weekday default or pick a quick override below. </template>
          </p>

          <div class="flex items-center gap-2">
            <label for="dashboard-override-select" class="sr-only">
              Quick override for today
            </label>
            <select
              id="dashboard-override-select"
              data-testid="dashboard-override-select"
              :value="overrideSelectValue"
              class="h-8 w-full rounded-md border border-border bg-card px-2.5 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              @change="handleTodayOverrideChange"
            >
              <option value="__default__" :disabled="todayResolved.source !== 'override'">
                {{
                  todayResolved.source === 'override'
                    ? 'Revert to weekday default'
                    : 'Quick override...'
                }}
              </option>
              <option value="__none__">No template (override empty)</option>
              <option v-for="tpl in templatesStore.visibleTemplates" :key="tpl.id" :value="tpl.id">
                {{ tpl.name }}
              </option>
            </select>

            <Button
              v-if="todayResolved.source === 'override'"
              variant="outline"
              size="sm"
              class="h-8 px-2 shrink-0"
              title="Reset today to weekday default"
              data-testid="dashboard-reset-override-btn"
              @click="handleResetTodayOverride"
            >
              <RotateCcw class="h-3.5 w-3.5" />
            </Button>
          </div>
        </CardContent>
      </Card>

      <!-- 5-Muscle RPG Reserves -->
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
