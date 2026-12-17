<script setup lang="ts">
import { computed, ref } from 'vue';
import { RouterLink } from 'vue-router';
import { getTaskBlockingStatus, type StatLevels } from '@trycycle/shared';
import {
  CalendarDays,
  Check,
  FolderKanban,
  ListTodo,
  Moon,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Sun,
  Wand2,
} from 'lucide-vue-next';
import DonutClockView from '@/components/clock/DonutClockView.vue';
import EveningWrapUpDialog from '@/components/daily/EveningWrapUpDialog.vue';
import MorningCheckInDialog from '@/components/daily/MorningCheckInDialog.vue';
import PlanDraftDialog from '@/components/daily/PlanDraftDialog.vue';
import RpgSidebar from '@/components/dashboard/RpgSidebar.vue';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useProjectsStore } from '@/stores/projects';
import { formatLocalIsoDate, useScheduleStore } from '@/stores/schedule';
import { useSyncStore } from '@/stores/sync';
import { useTemplatesStore } from '@/stores/templates';

const projectsStore = useProjectsStore();
const templatesStore = useTemplatesStore();
const scheduleStore = useScheduleStore();
const syncStore = useSyncStore();

const previewStats = ref<StatLevels | null>(null);
const stampingFromCard = ref(false);
const morningDialogOpen = ref(false);
const eveningDialogOpen = ref(false);
const planDialogOpen = ref(false);
const planDialogMode = ref<'auto-fill' | 'replan'>('auto-fill');

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

const selectedDateStr = computed(() => scheduleStore.selectedDate);
const isTodaySelected = computed(() => selectedDateStr.value === formatLocalIsoDate());
const selectedDailyLog = computed(() => scheduleStore.getDailyLog(selectedDateStr.value));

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

function handlePreviewStats(stats: StatLevels | null): void {
  previewStats.value = stats;
}

function openPlanDialog(mode: 'auto-fill' | 'replan'): void {
  planDialogMode.value = mode;
  planDialogOpen.value = true;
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
  <div class="space-y-5">
    <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
      <div>
        <h1 class="text-2xl font-bold tracking-tight">Cockpit Dashboard</h1>
        <p class="text-sm text-muted-foreground">
          Local-first 24-hour energy cockpit &amp; 5-muscle fatigue engine.
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <Badge variant="outline">Milestone 4</Badge>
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

    <!-- Daily Loop Action Toolbar -->
    <div
      data-testid="dashboard-daily-loop-toolbar"
      class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card/70 px-3.5 py-2.5"
    >
      <div class="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          :variant="selectedDailyLog?.morningCheckedIn ? 'outline' : 'default'"
          data-testid="dashboard-morning-checkin-btn"
          @click="morningDialogOpen = true"
        >
          <Check v-if="selectedDailyLog?.morningCheckedIn" class="h-3.5 w-3.5 text-emerald-400" />
          <Sun v-else class="h-3.5 w-3.5" />
          Morning Check-In
        </Button>

        <Button
          type="button"
          size="sm"
          variant="secondary"
          data-testid="dashboard-autofill-btn"
          @click="openPlanDialog('auto-fill')"
        >
          <Wand2 class="h-3.5 w-3.5" />
          Auto-Fill Open Slots
        </Button>

        <Button
          type="button"
          size="sm"
          variant="outline"
          data-testid="dashboard-resuggest-btn"
          @click="openPlanDialog('replan')"
        >
          <RefreshCw class="h-3.5 w-3.5" />
          Re-Suggest Rest of Day
        </Button>

        <Button
          type="button"
          size="sm"
          :variant="selectedDailyLog?.eveningReconciled ? 'outline' : 'secondary'"
          data-testid="dashboard-evening-wrapup-btn"
          @click="eveningDialogOpen = true"
        >
          <Check v-if="selectedDailyLog?.eveningReconciled" class="h-3.5 w-3.5 text-emerald-400" />
          <Moon v-else class="h-3.5 w-3.5" />
          Evening Wrap-Up
        </Button>
      </div>

      <span class="text-xs text-muted-foreground tabular-nums">
        Daily Loop · {{ selectedDateStr }}
      </span>
    </div>

    <div class="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px] items-start">
      <!-- Hero Interactive 24-Hour Concentric Donut Clock -->
      <DonutClockView @preview-stats="handlePreviewStats" />

      <!-- Cockpit Sidebar -->
      <div class="space-y-4">
        <RpgSidebar
          :date="selectedDateStr"
          :preview-stats="previewStats"
          @open-morning="morningDialogOpen = true"
          @open-evening="eveningDialogOpen = true"
        />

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

    <MorningCheckInDialog v-model:open="morningDialogOpen" :date="selectedDateStr" />
    <PlanDraftDialog v-model:open="planDialogOpen" :date="selectedDateStr" :mode="planDialogMode" />
    <EveningWrapUpDialog v-model:open="eveningDialogOpen" :date="selectedDateStr" />
  </div>
</template>
