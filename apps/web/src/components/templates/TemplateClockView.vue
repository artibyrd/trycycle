<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  durationMinutes,
  type DayTemplate,
  type ResolvedComparisonRing,
  type TemplateSlot,
  type TimeInterval,
} from '@trycycle/shared';
import { AlertTriangle, Sun, Sunset, X } from 'lucide-vue-next';
import { formatClockMinute } from '@/components/clock/clockFace';
import { useDonutClock } from '@/components/clock/useDonutClock';
import ClockKeyPopover from '@/components/shared/ClockKeyPopover.vue';
import {
  summarizeTemplateMinutes,
  templateSlotsToClockBlocks,
  templateToComparisonRing,
} from '@/components/templates/templateClockAdapter';
import { Badge } from '@/components/ui/badge';
import { useProjectsStore } from '@/stores/projects';
import { useScheduleStore } from '@/stores/schedule';
import { useSettingsStore } from '@/stores/settings';
import { useSunTimes } from '@/utils/sunTimes';

const props = withDefaults(
  defineProps<{
    template: DayTemplate;
    comparisonTemplate?: DayTemplate | null;
    selectedSlotId?: string | null;
  }>(),
  {
    comparisonTemplate: null,
    selectedSlotId: null,
  },
);

const emit = defineEmits<{
  'select-slot': [slot: TemplateSlot];
  'select-gap': [gap: TimeInterval];
  'commit-move-resize': [payload: { slotId: string; startMinute: number; endMinute: number }];
  'clear-comparison': [];
}>();

const projectsStore = useProjectsStore();
const scheduleStore = useScheduleStore();
const settingsStore = useSettingsStore();

const chartContainerRef = ref<HTMLElement | null>(null);
const todayRef = ref<Date>(new Date());

const { sunriseHour, sunsetHour } = useSunTimes(
  computed(() => settingsStore.location),
  todayRef,
);

const clockBlocks = computed(() =>
  templateSlotsToClockBlocks(props.template.slots, props.template.updatedAt),
);

const comparisonRings = computed<ResolvedComparisonRing[]>(() => {
  if (!props.comparisonTemplate || props.comparisonTemplate.id === props.template.id) {
    return [];
  }
  return [templateToComparisonRing(props.comparisonTemplate)];
});

const totals = computed(() => summarizeTemplateMinutes(props.template.slots));

const missingLinkSlots = computed(() =>
  props.template.slots.filter((slot) => {
    if (slot.taskId === null && slot.projectId === null) {
      return false;
    }
    const missingTask =
      slot.taskId !== null && !projectsStore.visibleTasks.some((t) => t.id === slot.taskId);
    const missingProject =
      slot.projectId !== null &&
      !projectsStore.visibleProjects.some((p) => p.id === slot.projectId);
    return missingTask || missingProject;
  }),
);

const showTimeIndicator = ref(false);

const { hoveredItem, dragPreview } = useDonutClock({
  containerRef: chartContainerRef,
  blocks: clockBlocks,
  comparisonRings,
  palette: computed(() => settingsStore.activePalette),
  theme: computed(() => settingsStore.resolvedTheme),
  lens: computed(() => scheduleStore.activeLens),
  use24HourClock: computed(() => settingsStore.use24HourClock),
  sunriseHour,
  sunsetHour,
  showTimeIndicator,
  selectedBlockId: computed(() => props.selectedSlotId ?? null),
  ringLabel: computed(() => props.template.name),
  gapActionHint: 'Activate to add a slot in this window.',
  includeStatusInAria: false,
  clockAriaLabel: `Interactive 24-hour template clock for ${props.template.name}`,
  onSelectBlock: (block) => {
    const slot = props.template.slots.find((s) => s.id === block.id);
    if (slot) {
      emit('select-slot', slot);
    }
  },
  onSelectGap: (gap) => {
    emit('select-gap', gap);
  },
  onCommitMoveOrResize: (slotId, startMinute, endMinute) => {
    emit('commit-move-resize', { slotId, startMinute, endMinute });
  },
});

const fmtMinute = (m: number) => formatClockMinute(m, settingsStore.use24HourClock);

function fmtDuration(mins: number): string {
  const safe = Math.max(0, Math.round(mins));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

function fmtSpan(start: number, end: number): string {
  return `${fmtMinute(start)} – ${fmtMinute(end)} (${fmtDuration(durationMinutes(start, end))})`;
}

function hoveredLinkLabel(taskId: string | null, projectId: string | null): string | null {
  if (taskId === null && projectId === null) {
    return null;
  }
  const task = taskId ? projectsStore.visibleTasks.find((t) => t.id === taskId) : undefined;
  const project = projectId
    ? projectsStore.visibleProjects.find((p) => p.id === projectId)
    : undefined;
  if ((taskId && !task) || (projectId && !project)) {
    return 'Unlinked / deleted task';
  }
  if (project && task) {
    return `${project.title} · ${task.title}`;
  }
  return task?.title ?? project?.title ?? null;
}
</script>

<template>
  <div data-testid="template-clock-view" class="mx-auto w-full max-w-[680px] space-y-3">
    <!-- Hero 24-Hour Solar Donut SVG -->
    <div class="relative mx-auto w-full max-w-[492px] aspect-square select-none">
      <div
        ref="chartContainerRef"
        data-testid="template-donut-svg-container"
        class="h-full w-full"
      />
      <div
        v-if="dragPreview"
        data-testid="template-clock-drag-readout"
        class="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 flex items-center gap-2 rounded-full border border-primary/60 bg-popover/95 px-3 py-1 text-xs shadow-lg"
      >
        <span class="font-medium text-foreground">{{ dragPreview.label }}</span>
        <span class="tabular-nums text-primary">
          {{ fmtMinute(dragPreview.startMinute) }} – {{ fmtMinute(dragPreview.endMinute) }}
        </span>
        <Badge v-if="dragPreview.clamped" variant="warning" class="text-[10px] py-0">
          Clamped
        </Badge>
      </div>
    </div>

    <!-- Quiet 1-Line Whisper Strip -->
    <div
      data-testid="template-clock-status-strip"
      class="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-muted-foreground min-h-[24px] px-2 text-center"
    >
      <template v-if="hoveredItem?.kind === 'block'">
        <span class="font-semibold text-foreground">{{ hoveredItem.block.label }}</span>
        <span class="tabular-nums">
          {{ fmtSpan(hoveredItem.block.startMinute, hoveredItem.block.endMinute) }}
        </span>
        <span class="capitalize text-[11px]">· {{ hoveredItem.block.role }}</span>
        <span class="capitalize text-[11px]">· {{ hoveredItem.block.strictness }}</span>
        <span v-if="hoveredItem.isComparison" class="text-[11px] text-primary">
          · {{ hoveredItem.ringLabel }}
        </span>
        <span
          v-else-if="hoveredLinkLabel(hoveredItem.block.taskId, hoveredItem.block.projectId)"
          class="text-[11px] text-primary"
        >
          · {{ hoveredLinkLabel(hoveredItem.block.taskId, hoveredItem.block.projectId) }}
        </span>
      </template>

      <template v-else-if="hoveredItem?.kind === 'gap'">
        <span class="font-semibold text-primary">Open Window</span>
        <span class="tabular-nums">
          {{ fmtSpan(hoveredItem.gap.startMinute, hoveredItem.gap.endMinute) }}
        </span>
        <span class="text-[11px]">· Click or press Enter to add slot</span>
      </template>

      <template v-else-if="props.template.slots.length === 0">
        <span>No slots yet — click any open window on the clock or Add Slot to start.</span>
        <span class="tabular-nums text-status-success font-medium">Open 24h</span>
      </template>

      <template v-else>
        <span class="inline-flex items-center gap-1 text-solar-sun font-mono tabular-nums">
          <Sun class="h-3.5 w-3.5" aria-hidden="true" />
          {{ fmtMinute(Math.round(sunriseHour * 60)) }}
        </span>
        <span class="inline-flex items-center gap-1 text-solar-moon font-mono tabular-nums">
          <Sunset class="h-3.5 w-3.5" aria-hidden="true" />
          {{ fmtMinute(Math.round(sunsetHour * 60)) }}
        </span>
        <span class="tabular-nums">
          Fixed
          <strong class="font-medium text-foreground">{{
            fmtDuration(totals.fixedMinutes)
          }}</strong>
          · Flexible
          <strong class="font-medium text-foreground">{{
            fmtDuration(totals.flexibleMinutes)
          }}</strong>
          · Open
          <strong class="font-medium text-status-success">{{
            fmtDuration(totals.openMinutes)
          }}</strong>
        </span>
      </template>
      <ClockKeyPopover />
    </div>

    <!-- Active Comparison Ring Pill -->
    <div
      v-if="comparisonRings.length > 0"
      class="flex flex-wrap items-center justify-center gap-1.5 text-[11px]"
      data-testid="template-comparison-ring-summary"
    >
      <div
        v-for="ring in comparisonRings"
        :key="ring.label"
        class="inline-flex items-center gap-1.5 rounded-full border border-border bg-card/70 px-2.5 py-0.5"
      >
        <span class="font-semibold text-primary">Ring 2</span>
        <span class="font-medium text-foreground">{{ ring.label }}</span>
        <span class="text-muted-foreground">({{ ring.subtitle }})</span>
        <span v-if="ring.emptyReason" class="text-status-warning">· {{ ring.emptyReason }}</span>
        <button
          type="button"
          class="ml-0.5 rounded-full p-0.5 text-muted-foreground hover:text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label="Clear comparison ring"
          data-testid="clear-template-comparison-btn"
          @click="emit('clear-comparison')"
        >
          <X class="h-3 w-3" aria-hidden="true" />
        </button>
      </div>
    </div>

    <!-- Missing Recurring Task Link Warning (clickable to repair directly from Clock view) -->
    <div
      v-if="missingLinkSlots.length > 0"
      class="flex flex-wrap items-center justify-center gap-1.5"
      data-testid="clock-missing-links-strip"
    >
      <button
        v-for="slot in missingLinkSlots"
        :key="slot.id"
        type="button"
        data-testid="clock-missing-link-chip"
        class="inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-medium text-amber-200 hover:bg-amber-500/25 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        @click="emit('select-slot', slot)"
      >
        <AlertTriangle class="h-3 w-3 text-status-warning" aria-hidden="true" />
        <span>{{ slot.label }}: Unlinked / deleted task</span>
      </button>
    </div>
  </div>
</template>
