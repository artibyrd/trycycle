<script setup lang="ts">
import { computed, inject, onMounted, onUnmounted, ref, watch } from 'vue';
import { routeLocationKey, routerKey } from 'vue-router';
import {
  createStatLevels,
  findOpenGaps,
  getEligibleTasks,
  rankTasksForGap,
  type ComparisonRingPreset,
  type MuscleGroup,
  type StatLevels,
  type TimeBlock,
  type TimeInterval,
} from '@trycycle/shared';
import { ChevronLeft, ChevronRight, PanelRight, Plus } from 'lucide-vue-next';
import DonutClockView from '@/components/clock/DonutClockView.vue';
import EveningWrapUpDialog from '@/components/daily/EveningWrapUpDialog.vue';
import MorningCheckInDialog from '@/components/daily/MorningCheckInDialog.vue';
import PlanDraftDialog from '@/components/daily/PlanDraftDialog.vue';
import BlockDetailPopover from '@/components/schedule/BlockDetailPopover.vue';
import BlockFormDialog from '@/components/schedule/BlockFormDialog.vue';
import GapSuggestionsPopover from '@/components/schedule/GapSuggestionsPopover.vue';
import DayInsightsDrawer from '@/components/today/DayInsightsDrawer.vue';
import EnergyRibbon from '@/components/today/EnergyRibbon.vue';
import TodayNowPill from '@/components/today/TodayNowPill.vue';
import TodayOptionsPopover from '@/components/today/TodayOptionsPopover.vue';
import TodayTimelineList from '@/components/today/TodayTimelineList.vue';
import { Button } from '@/components/ui/button';
import { useProjectsStore } from '@/stores/projects';
import { formatLocalIsoDate, useScheduleStore } from '@/stores/schedule';
import { useSettingsStore } from '@/stores/settings';
import { useUiStore } from '@/stores/ui';
import { resolveTodayFocusCue, type TodayFocusActionId } from '@/utils/todayFocus';

const props = withDefaults(
  defineProps<{
    currentMinute?: number;
  }>(),
  {
    currentMinute: undefined,
  },
);

const route = inject(routeLocationKey, null);
const router = inject(routerKey, null);

const projectsStore = useProjectsStore();
const scheduleStore = useScheduleStore();
const settingsStore = useSettingsStore();
const uiStore = useUiStore();

const todayView = ref<'clock' | 'list'>(route?.query?.view === 'list' ? 'list' : 'clock');
const activeComparisonPresets = ref<ComparisonRingPreset[]>([]);
const highlightedMuscle = ref<MuscleGroup | null>(null);
const previewStats = ref<StatLevels | null>(null);
const morningDismissed = ref(false);
const nowActionBusy = ref(false);

const morningDialogOpen = ref(false);
const eveningDialogOpen = ref(false);
const planDialogOpen = ref(false);
const planDialogMode = ref<'auto-fill' | 'replan'>('auto-fill');
const addBlockDialogOpen = ref(false);
const addBlockRange = ref<TimeInterval | null>(null);
const editingBlock = ref<TimeBlock | null>(null);
const blockFormMode = ref<'create' | 'edit'>('create');
const inspectBlockId = ref<string | null>(null);
const inspectOpen = ref(false);
const focusGap = ref<TimeInterval | null>(null);
const focusGapOpen = ref(false);

const liveNowMs = ref(Date.now());
let clockTimer: ReturnType<typeof setInterval> | null = null;
onMounted(() => {
  clockTimer = setInterval(() => {
    liveNowMs.value = Date.now();
  }, 60_000);
});
onUnmounted(() => {
  if (clockTimer !== null) clearInterval(clockTimer);
});

watch(
  () => route?.query?.view,
  (q) => {
    if (q === 'list' || q === 'clock') {
      todayView.value = q;
    }
  },
);

const selectedDateStr = computed(() => scheduleStore.selectedDate);
const todayDateStr = computed(() => formatLocalIsoDate(new Date(liveNowMs.value)));
const isTodaySelected = computed(() => selectedDateStr.value === todayDateStr.value);
const resolvedNowMinute = computed(() => {
  if (props.currentMinute !== undefined) return props.currentMinute;
  const d = new Date(liveNowMs.value);
  return d.getHours() * 60 + d.getMinutes();
});

const dayBlocks = computed(() => scheduleStore.blocksForDate(selectedDateStr.value));
const selectedDailyLog = computed(() => scheduleStore.getDailyLog(selectedDateStr.value));
const selectedResolved = computed(() =>
  scheduleStore.resolvedTemplateForDate(selectedDateStr.value),
);

const tasksById = computed(() => new Map(projectsStore.visibleTasks.map((t) => [t.id, t])));
const projectsById = computed(() => new Map(projectsStore.visibleProjects.map((p) => [p.id, p])));

const topGapSuggestion = computed(() => {
  if (!isTodaySelected.value || dayBlocks.value.length === 0) return null;
  const openGaps = findOpenGaps(dayBlocks.value, 15);
  const gap = openGaps.find(
    (g) => resolvedNowMinute.value >= g.startMinute && resolvedNowMinute.value < g.endMinute,
  );
  if (!gap) return null;

  const eligible = getEligibleTasks(
    projectsStore.visibleProjects,
    projectsStore.visibleTasks,
    scheduleStore.visibleTimeBlocks,
    selectedDateStr.value,
  );
  if (eligible.length === 0) return null;

  const ranked = rankTasksForGap({
    tasks: eligible,
    projects: projectsStore.visibleProjects,
    todayBlocks: dayBlocks.value,
    blocksHistory: scheduleStore.visibleTimeBlocks,
    morningStats: selectedDailyLog.value?.morningStats ?? createStatLevels(100),
    gapStartMinute: gap.startMinute,
    gapEndMinute: gap.endMinute,
    nowIso: new Date(liveNowMs.value).toISOString(),
    todayDate: selectedDateStr.value,
  });
  const top = ranked[0];
  if (!top) return null;
  return {
    taskTitle: top.task.title,
    projectTitle: top.project.title,
    bonusPoints: top.breakdown.contextSavingBonus,
  };
});

const focusCue = computed(() =>
  resolveTodayFocusCue({
    selectedDate: selectedDateStr.value,
    todayDate: todayDateStr.value,
    nowMinute: resolvedNowMinute.value,
    use24HourClock: settingsStore.use24HourClock,
    blocks: dayBlocks.value,
    dailyLog: selectedDailyLog.value,
    resolvedTemplate: selectedResolved.value,
    tasksById: tasksById.value,
    projectsById: projectsById.value,
    topGapSuggestion: topGapSuggestion.value,
    morningDismissed: morningDismissed.value,
  }),
);

const inspectedBlock = computed<TimeBlock | null>(
  () => dayBlocks.value.find((b) => b.id === inspectBlockId.value) ?? null,
);

function setTodayView(mode: 'clock' | 'list'): void {
  todayView.value = mode;
  if (router && route && route.path === '/') {
    const nextQuery = { ...route.query };
    if (mode === 'list') nextQuery.view = 'list';
    else delete nextQuery.view;
    void router.replace({ query: nextQuery });
  }
}

function handleDateInput(event: Event): void {
  const val = (event.target as HTMLInputElement).value;
  if (/^\d{4}-\d{2}-\d{2}$/.test(val)) {
    scheduleStore.setSelectedDate(val);
  }
}

function toggleComparisonPreset(preset: ComparisonRingPreset): void {
  if (activeComparisonPresets.value.includes(preset)) {
    activeComparisonPresets.value = activeComparisonPresets.value.filter((p) => p !== preset);
  } else if (activeComparisonPresets.value.length < 3) {
    activeComparisonPresets.value = [...activeComparisonPresets.value, preset];
  }
}

function openPlanDialog(mode: 'auto-fill' | 'replan'): void {
  planDialogMode.value = mode;
  planDialogOpen.value = true;
}

function openCreateBlock(range: TimeInterval | null = null): void {
  blockFormMode.value = 'create';
  editingBlock.value = null;
  addBlockRange.value = range;
  addBlockDialogOpen.value = true;
}

function openEditBlock(block: TimeBlock): void {
  inspectOpen.value = false;
  blockFormMode.value = 'edit';
  editingBlock.value = block;
  addBlockRange.value = null;
  addBlockDialogOpen.value = true;
}

async function handleFocusAction(actionId: TodayFocusActionId): Promise<void> {
  switch (actionId) {
    case 'morning-checkin':
      morningDialogOpen.value = true;
      return;
    case 'evening-wrapup':
      eveningDialogOpen.value = true;
      return;
    case 'dismiss-morning':
      morningDismissed.value = true;
      return;
    case 'go-today':
      scheduleStore.setSelectedDate(todayDateStr.value);
      return;
    case 'add-block':
      openCreateBlock();
      return;
    case 'auto-fill':
      openPlanDialog('auto-fill');
      return;
    case 'replan':
      openPlanDialog('replan');
      return;
    case 'stamp-template':
      if (!selectedResolved.value.template) return;
      nowActionBusy.value = true;
      try {
        await scheduleStore.stampTemplateForDate(selectedDateStr.value);
      } finally {
        nowActionBusy.value = false;
      }
      return;
    case 'toggle-block-done':
      if (!focusCue.value.activeBlock) return;
      nowActionBusy.value = true;
      try {
        const nextStatus = focusCue.value.activeBlock.status === 'done' ? 'planned' : 'done';
        await scheduleStore.setBlockStatus(focusCue.value.activeBlock.id, nextStatus);
      } finally {
        nowActionBusy.value = false;
      }
      return;
    case 'inspect-block':
      if (!focusCue.value.activeBlock) return;
      inspectBlockId.value = focusCue.value.activeBlock.id;
      inspectOpen.value = true;
      return;
    case 'fill-gap':
      if (!focusCue.value.activeGap) return;
      focusGap.value = focusCue.value.activeGap;
      focusGapOpen.value = true;
      return;
  }
}
</script>

<template>
  <div class="mx-auto w-full max-w-[760px] space-y-3.5" data-testid="today-sanctuary-view">
    <!-- Single-Row Quiet Day Bar -->
    <header class="flex flex-wrap items-center justify-between gap-2.5">
      <div class="flex flex-wrap items-center gap-2">
        <div
          class="hidden sm:inline-flex items-baseline gap-1 pr-2.5 border-r border-border select-none"
          data-testid="brand-wordmark"
        >
          <span class="font-display text-sm font-bold uppercase tracking-[0.07em] text-foreground">
            Trycycle
          </span>
          <span class="font-mono text-[11px] font-semibold text-primary">.today</span>
        </div>

        <div
          class="inline-flex items-center gap-0.5 rounded-lg border border-border bg-card/85 p-0.5 shadow-2xs"
        >
          <Button
            type="button"
            variant="ghost"
            size="icon"
            class="h-7 w-7"
            aria-label="Previous day"
            data-testid="clock-prev-day-btn"
            @click="scheduleStore.shiftSelectedDate(-1)"
          >
            <ChevronLeft class="h-4 w-4" />
          </Button>
          <input
            type="date"
            :value="selectedDateStr"
            aria-label="Selected schedule date"
            data-testid="clock-date-input"
            class="h-7 bg-transparent px-1.5 text-xs font-semibold text-foreground focus:outline-none tabular-nums"
            @change="handleDateInput"
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            class="h-7 w-7"
            aria-label="Next day"
            data-testid="clock-next-day-btn"
            @click="scheduleStore.shiftSelectedDate(1)"
          >
            <ChevronRight class="h-4 w-4" />
          </Button>
        </div>

        <Button
          v-if="!isTodaySelected"
          type="button"
          variant="outline"
          size="sm"
          class="h-7 px-2 text-xs"
          data-testid="clock-today-btn"
          @click="scheduleStore.setSelectedDate(todayDateStr)"
        >
          Today
        </Button>

        <span
          v-if="selectedResolved.template"
          class="hidden sm:inline-flex items-center gap-1.5 pl-1 text-xs text-muted-foreground"
          data-testid="today-bar-template-label"
        >
          <span
            v-if="selectedResolved.source === 'override'"
            class="h-1.5 w-1.5 rounded-full bg-amber-400"
            title="Template override active"
          />
          <span>{{ selectedResolved.template.name }}</span>
        </span>
      </div>

      <div class="flex items-center gap-1.5">
        <!-- Clock | List Segmented Switch (WCAG 1.4.1 shape + contrast) -->
        <div
          class="inline-flex items-center rounded-lg border border-border bg-card/80 p-0.5"
          role="tablist"
          aria-label="Today view mode"
        >
          <button
            type="button"
            role="tab"
            :aria-selected="todayView === 'clock'"
            data-testid="today-view-clock-tab"
            class="relative rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            :class="
              todayView === 'clock'
                ? 'bg-accent text-foreground after:absolute after:inset-x-2 after:bottom-0 after:h-[2px] after:rounded-full after:bg-primary'
                : 'text-muted-foreground hover:text-foreground'
            "
            @click="setTodayView('clock')"
          >
            Clock
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="todayView === 'list'"
            data-testid="today-view-list-tab"
            class="relative rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            :class="
              todayView === 'list'
                ? 'bg-accent text-foreground after:absolute after:inset-x-2 after:bottom-0 after:h-[2px] after:rounded-full after:bg-primary'
                : 'text-muted-foreground hover:text-foreground'
            "
            @click="setTodayView('list')"
          >
            List
          </button>
        </div>

        <Button
          type="button"
          size="sm"
          variant="secondary"
          class="h-8 px-2.5 text-xs"
          data-testid="clock-add-block-btn"
          @click="openCreateBlock()"
        >
          <Plus class="h-3.5 w-3.5" />
          Add
        </Button>

        <TodayOptionsPopover
          :date="selectedDateStr"
          :active-comparison-presets="activeComparisonPresets"
          @toggle-ring="toggleComparisonPreset"
          @open-morning="morningDialogOpen = true"
          @open-evening="eveningDialogOpen = true"
          @open-plan="openPlanDialog"
        />

        <Button
          type="button"
          size="icon"
          variant="ghost"
          class="h-8 w-8"
          title="Day Insights & Telemetry"
          aria-label="Open day insights drawer"
          :aria-expanded="uiStore.insightsDrawerOpen"
          data-testid="today-insights-btn"
          @click="uiStore.toggleInsightsDrawer()"
        >
          <PanelRight class="h-4 w-4" />
        </Button>
      </div>
    </header>

    <!-- Single Contextual "Now" Focus Pill -->
    <TodayNowPill :cue="focusCue" :busy="nowActionBusy" @action="handleFocusAction" />

    <!-- Primary Centered Stage (Clock or Quiet List) -->
    <div v-if="todayView === 'clock'">
      <DonutClockView
        embedded
        :active-comparison-presets="activeComparisonPresets"
        :highlighted-muscle="highlightedMuscle"
        @update:active-comparison-presets="activeComparisonPresets = $event"
        @preview-stats="previewStats = $event"
      />
    </div>
    <div v-else>
      <TodayTimelineList
        :date="selectedDateStr"
        :highlighted-muscle="highlightedMuscle"
        :active-block-id="focusCue.activeBlock?.id ?? null"
        :show-empty-banner="false"
        @preview-stats="previewStats = $event"
      />
    </div>

    <!-- Horizontal 5-Muscle Energy Ribbon (Single-Track Now + EOD Tick) -->
    <EnergyRibbon
      v-model:highlighted-muscle="highlightedMuscle"
      :date="selectedDateStr"
      :preview-stats="previewStats"
      :current-minute="props.currentMinute"
    />

    <!-- On-Demand Slide-Over Insights Drawer (Zero-Loss Secondary Telemetry) -->
    <DayInsightsDrawer
      v-model:open="uiStore.insightsDrawerOpen"
      :date="selectedDateStr"
      :preview-stats="previewStats"
      @open-morning="morningDialogOpen = true"
      @open-evening="eveningDialogOpen = true"
    />

    <!-- Existing Daily Loop & Schedule Dialogs -->
    <MorningCheckInDialog v-model:open="morningDialogOpen" :date="selectedDateStr" />
    <PlanDraftDialog v-model:open="planDialogOpen" :date="selectedDateStr" :mode="planDialogMode" />
    <EveningWrapUpDialog v-model:open="eveningDialogOpen" :date="selectedDateStr" />
    <BlockFormDialog
      v-model:open="addBlockDialogOpen"
      :mode="blockFormMode"
      :date="selectedDateStr"
      :initial-block="editingBlock"
      :initial-range="addBlockRange"
      :existing-blocks="dayBlocks"
    />
    <BlockDetailPopover
      v-model:open="inspectOpen"
      :block="inspectedBlock"
      @edit="openEditBlock"
      @deleted="inspectBlockId = null"
    />
    <GapSuggestionsPopover
      v-model:open="focusGapOpen"
      :date="selectedDateStr"
      :gap="focusGap"
      @update:open="(v) => !v && (previewStats = null)"
      @create-custom="openCreateBlock"
      @preview-stats="previewStats = $event"
    />
  </div>
</template>
