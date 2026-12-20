<script setup lang="ts">
import { computed, ref } from 'vue';
import { RouterLink } from 'vue-router';
import { getTaskBlockingStatus, type StatLevels } from '@trycycle/shared';
import { CalendarDays, FolderKanban, RotateCcw, Sparkles } from 'lucide-vue-next';
import RpgSidebar from '@/components/dashboard/RpgSidebar.vue';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Drawer } from '@/components/ui/drawer';
import { useProjectsStore } from '@/stores/projects';
import { formatLocalIsoDate, useScheduleStore } from '@/stores/schedule';
import { useSyncStore } from '@/stores/sync';
import { useTemplatesStore } from '@/stores/templates';

const props = withDefaults(
  defineProps<{
    open: boolean;
    date: string;
    previewStats?: StatLevels | null;
  }>(),
  {
    previewStats: null,
  },
);

const emit = defineEmits<{
  'update:open': [value: boolean];
  'open-morning': [];
  'open-evening': [];
}>();

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

const projectsStore = useProjectsStore();
const templatesStore = useTemplatesStore();
const scheduleStore = useScheduleStore();
const syncStore = useSyncStore();

const stampingFromDrawer = ref(false);

const isTodaySelected = computed(() => props.date === formatLocalIsoDate());
const selectedResolved = computed(() => scheduleStore.resolvedTemplateForDate(props.date));

const overrideSelectValue = computed(() => {
  if (selectedResolved.value.source !== 'override') {
    return '__default__';
  }
  return selectedResolved.value.template?.id ?? '__none__';
});

const taskReadinessSummary = computed(() => {
  const activeProjectIds = new Set(projectsStore.activeProjects.map((p) => p.id));
  const allVisibleTasks = projectsStore.visibleTasks;
  let ready = 0;
  let blocked = 0;
  let done = 0;

  for (const task of allVisibleTasks) {
    if (!activeProjectIds.has(task.projectId)) continue;
    if (task.done) {
      done++;
      continue;
    }
    const status = getTaskBlockingStatus(allVisibleTasks, task.id);
    if (status.isBlocked) blocked++;
    else ready++;
  }

  return { ready, blocked, done };
});

async function handleSelectedOverrideChange(event: Event): Promise<void> {
  const val = (event.target as HTMLSelectElement).value;
  if (val === '__default__') {
    await scheduleStore.clearDateTemplateOverride(props.date);
    return;
  }
  if (val === '__none__' || val === '') {
    await scheduleStore.setDateTemplateOverride(props.date, null);
    return;
  }
  await scheduleStore.setDateTemplateOverride(props.date, val);
}

async function handleResetSelectedOverride(): Promise<void> {
  await scheduleStore.clearDateTemplateOverride(props.date);
}

async function handleQuickStamp(): Promise<void> {
  if (!selectedResolved.value.template) return;
  stampingFromDrawer.value = true;
  try {
    await scheduleStore.stampTemplateForDate(props.date);
  } finally {
    stampingFromDrawer.value = false;
  }
}
</script>

<template>
  <Drawer
    :open="props.open"
    title="Day Insights"
    :description="`Energy reserves, adherence, momentum & template for ${props.date}`"
    @update:open="emit('update:open', $event)"
  >
    <div class="space-y-4" data-testid="day-insights-drawer">
      <RpgSidebar
        :date="props.date"
        :preview-stats="props.previewStats"
        @open-morning="emit('open-morning')"
        @open-evening="emit('open-evening')"
      />

      <!-- Selected Day's Resolved Template & Override -->
      <Card data-testid="dashboard-today-template-card">
        <CardHeader class="pb-3">
          <CardTitle class="flex items-center gap-2 text-base">
            <CalendarDays class="h-4 w-4 text-primary" />
            {{ isTodaySelected ? "Today's Template" : "Selected Day's Template" }}
          </CardTitle>
          <CardDescription>
            {{ props.date }} ({{ WEEKDAY_SHORT[selectedResolved.weekday] }})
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
              <option v-for="tpl in templatesStore.visibleTemplates" :key="tpl.id" :value="tpl.id">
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
            :disabled="stampingFromDrawer"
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
          <div class="flex items-center justify-between gap-2">
            <CardTitle class="flex items-center gap-2 text-base">
              <FolderKanban class="h-4 w-4 text-primary" />
              Active Projects
            </CardTitle>
            <RouterLink
              to="/projects"
              class="text-xs font-medium text-primary hover:underline"
              @click="emit('update:open', false)"
            >
              Open →
            </RouterLink>
          </div>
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
  </Drawer>
</template>
