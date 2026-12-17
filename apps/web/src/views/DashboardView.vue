<script setup lang="ts">
import { computed, ref } from 'vue';
import { RouterLink } from 'vue-router';
import {
  DEFAULT_FATIGUE_CONFIG,
  MUSCLE_GROUPS,
  getTaskBlockingStatus,
  type MuscleGroup,
  type StatLevels,
} from '@trycycle/shared';
import {
  Activity,
  AlertTriangle,
  CalendarDays,
  FolderKanban,
  ListTodo,
  RotateCcw,
  Sparkles,
} from 'lucide-vue-next';
import DonutClockView from '@/components/clock/DonutClockView.vue';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useProjectsStore } from '@/stores/projects';
import { formatLocalIsoDate, useScheduleStore } from '@/stores/schedule';
import { useSettingsStore } from '@/stores/settings';
import { useSyncStore } from '@/stores/sync';
import { useTemplatesStore } from '@/stores/templates';

const projectsStore = useProjectsStore();
const templatesStore = useTemplatesStore();
const scheduleStore = useScheduleStore();
const settingsStore = useSettingsStore();
const syncStore = useSyncStore();

const previewStats = ref<StatLevels | null>(null);
const stampingFromCard = ref(false);

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const RED_ZONE_WARN_PCT = 30;

const selectedDateStr = computed(() => scheduleStore.selectedDate);
const isTodaySelected = computed(() => selectedDateStr.value === formatLocalIsoDate());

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

const selectedResolved = computed(() =>
  scheduleStore.resolvedTemplateForDate(selectedDateStr.value),
);

const overrideSelectValue = computed(() => {
  if (selectedResolved.value.source !== 'override') {
    return '__default__';
  }
  return selectedResolved.value.template?.id ?? '__none__';
});

const daySimulation = computed(() => scheduleStore.daySimulationForDate(selectedDateStr.value));

const reserveRows = computed(() =>
  MUSCLE_GROUPS.map((muscle: MuscleGroup) => {
    const baseline = Math.round(daySimulation.value.endingStats[muscle]);
    const effective =
      previewStats.value !== null ? Math.round(previewStats.value[muscle]) : baseline;
    const delta = previewStats.value !== null ? effective - baseline : 0;
    const swatch = settingsStore.activePalette.muscles[muscle];
    const inRedZone = effective < RED_ZONE_WARN_PCT;

    return {
      muscle,
      baseline,
      effective,
      delta,
      swatch,
      inRedZone,
    };
  }),
);

function handlePreviewStats(stats: StatLevels | null): void {
  previewStats.value = stats;
}

async function handleSelectedOverrideChange(event: Event): Promise<void> {
  const select = event.target as HTMLSelectElement;
  const val = select.value;
  if (val === '__default__') {
    await scheduleStore.clearDateTemplateOverride(selectedDateStr.value);
    return;
  }
  if (val === '__none__' || val === '') {
    await scheduleStore.setDateTemplateOverride(selectedDateStr.value, null);
    return;
  }
  await scheduleStore.setDateTemplateOverride(selectedDateStr.value, val);
}

async function handleResetSelectedOverride(): Promise<void> {
  await scheduleStore.clearDateTemplateOverride(selectedDateStr.value);
}

async function handleQuickStamp(): Promise<void> {
  if (!selectedResolved.value.template) return;
  stampingFromCard.value = true;
  try {
    await scheduleStore.stampTemplateForDate(selectedDateStr.value);
  } finally {
    stampingFromCard.value = false;
  }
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
        <Badge variant="outline">Milestone 3</Badge>
        <Button as-child size="sm" variant="secondary">
          <RouterLink to="/agenda" class="inline-flex items-center gap-1.5">
            <ListTodo class="h-3.5 w-3.5" />
            Time Scroll
          </RouterLink>
        </Button>
        <Button as-child size="sm" variant="outline">
          <RouterLink to="/projects">Projects</RouterLink>
        </Button>
        <Button as-child size="sm" variant="outline">
          <RouterLink to="/templates">Day Templates</RouterLink>
        </Button>
      </div>
    </div>

    <div class="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px] items-start">
      <!-- Hero Interactive 24-Hour Concentric Donut Clock -->
      <DonutClockView @preview-stats="handlePreviewStats" />

      <!-- Cockpit Sidebar -->
      <div class="space-y-4">
        <!-- Live 5-Muscle RPG Reserves -->
        <Card data-testid="dashboard-rpg-reserves-card">
          <CardHeader class="pb-3">
            <div class="flex items-center justify-between gap-2">
              <CardTitle class="flex items-center gap-2 text-base">
                <Activity class="h-4 w-4 text-primary" />
                5-Muscle RPG Reserves
              </CardTitle>
              <Badge v-if="previewStats !== null" variant="secondary" class="text-[10px]">
                Live preview
              </Badge>
            </div>
            <CardDescription>
              Projected end-of-day ({{ selectedDateStr }}) ·
              {{ settingsStore.activePalette.label }}
            </CardDescription>
          </CardHeader>
          <CardContent class="space-y-3">
            <div
              v-for="row in reserveRows"
              :key="row.muscle"
              class="space-y-1 rounded-md px-2 py-1.5 transition-colors"
              :class="row.inRedZone ? 'bg-rose-500/10 ring-1 ring-rose-500/40' : ''"
            >
              <div class="flex items-center justify-between text-xs">
                <span class="capitalize font-medium text-foreground flex items-center gap-1.5">
                  <span
                    class="h-2 w-2 rounded-full"
                    :style="{ backgroundColor: row.swatch.fill }"
                  />
                  {{ row.muscle }}
                  <AlertTriangle
                    v-if="row.inRedZone"
                    class="h-3 w-3 text-rose-400"
                    :aria-label="`${row.muscle} red-zone warning`"
                  />
                </span>
                <div class="flex items-center gap-1.5 tabular-nums">
                  <span
                    v-if="row.delta !== 0"
                    :data-testid="`dashboard-reserve-delta-${row.muscle}`"
                    class="rounded px-1 text-[10px] font-semibold"
                    :class="
                      row.delta > 0
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : 'bg-rose-500/15 text-rose-300'
                    "
                  >
                    {{ row.delta > 0 ? `+${row.delta}` : row.delta }}%
                  </span>
                  <span
                    :data-testid="`dashboard-reserve-${row.muscle}`"
                    class="font-semibold"
                    :class="row.inRedZone ? 'text-rose-300' : ''"
                    :style="row.inRedZone ? undefined : { color: row.swatch.stroke }"
                  >
                    {{ row.effective }}%
                  </span>
                </div>
              </div>
              <div class="h-2 w-full rounded-full bg-secondary overflow-hidden">
                <div
                  class="h-full rounded-full transition-all duration-200"
                  :style="{
                    width: `${Math.max(0, Math.min(100, row.effective))}%`,
                    backgroundColor: row.inRedZone ? '#FB7185' : row.swatch.fill,
                  }"
                />
              </div>
            </div>
            <p class="pt-1 text-[11px] text-muted-foreground">
              Warning below {{ RED_ZONE_WARN_PCT }}% · Burnout red-zone:
              {{ DEFAULT_FATIGUE_CONFIG.redZoneThreshold }}%
            </p>
          </CardContent>
        </Card>

        <!-- Selected Day's Resolved Template -->
        <Card data-testid="dashboard-today-template-card">
          <CardHeader class="pb-3">
            <CardTitle class="flex items-center gap-2 text-base">
              <CalendarDays class="h-4 w-4 text-primary" />
              {{ isTodaySelected ? "Today's Template" : "Selected Day's Template" }}
            </CardTitle>
            <CardDescription>
              {{ selectedDateStr }} ({{ WEEKDAY_SHORT[selectedResolved.weekday] }})
            </CardDescription>
          </CardHeader>
          <CardContent class="space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span
                class="text-base font-semibold text-foreground truncate"
                data-testid="dashboard-today-template-name"
              >
                {{ selectedResolved.template?.name ?? 'No template' }}
              </span>

              <Badge
                v-if="selectedResolved.source === 'override'"
                variant="warning"
                data-testid="dashboard-today-template-source"
              >
                Override active
              </Badge>
              <Badge
                v-else-if="selectedResolved.source === 'weekday-default'"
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
              <template v-if="selectedResolved.template">
                {{ selectedResolved.template.slots.length }}
                {{ selectedResolved.template.slots.length === 1 ? 'slot' : 'slots' }} configured
              </template>
              <template v-else> Assign a weekday default or pick a quick override below. </template>
            </p>

            <div class="flex items-center gap-2">
              <label for="dashboard-override-select" class="sr-only">
                Quick override for selected day
              </label>
              <select
                id="dashboard-override-select"
                data-testid="dashboard-override-select"
                :value="overrideSelectValue"
                class="h-8 w-full rounded-md border border-border bg-card px-2.5 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                @change="handleSelectedOverrideChange"
              >
                <option value="__default__" :disabled="selectedResolved.source !== 'override'">
                  {{
                    selectedResolved.source === 'override'
                      ? 'Revert to weekday default'
                      : 'Quick override...'
                  }}
                </option>
                <option value="__none__">No template (override empty)</option>
                <option
                  v-for="tpl in templatesStore.visibleTemplates"
                  :key="tpl.id"
                  :value="tpl.id"
                >
                  {{ tpl.name }}
                </option>
              </select>

              <Button
                v-if="selectedResolved.source === 'override'"
                variant="outline"
                size="sm"
                class="h-8 px-2 shrink-0"
                title="Reset day to weekday default"
                data-testid="dashboard-reset-override-btn"
                @click="handleResetSelectedOverride"
              >
                <RotateCcw class="h-3.5 w-3.5" />
              </Button>
            </div>

            <Button
              v-if="selectedResolved.template"
              type="button"
              size="sm"
              variant="secondary"
              class="w-full h-8 text-xs"
              data-testid="dashboard-stamp-template-btn"
              :disabled="stampingFromCard"
              @click="handleQuickStamp"
            >
              <Sparkles class="h-3.5 w-3.5" />
              Stamp {{ selectedResolved.template.name }}
            </Button>
          </CardContent>
        </Card>

        <!-- Active Projects & Ready/Blocked Tasks -->
        <Card data-testid="dashboard-projects-card">
          <CardHeader class="pb-3">
            <CardTitle class="flex items-center gap-2 text-base">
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
      </div>
    </div>
  </div>
</template>
