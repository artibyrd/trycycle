<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  MINUTES_PER_DAY,
  durationMinutes,
  findOpenGaps,
  type ComparisonRingPreset,
  type MuscleGroup,
  type ResolvedComparisonRing,
  type StatLevels,
  type TimeBlock,
  type TimeInterval,
} from '@trycycle/shared';
import {
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Plus,
  Sparkles,
  Sun,
  Sunset,
} from 'lucide-vue-next';
import BlockDetailPopover from '@/components/schedule/BlockDetailPopover.vue';
import BlockFormDialog from '@/components/schedule/BlockFormDialog.vue';
import GapSuggestionsPopover from '@/components/schedule/GapSuggestionsPopover.vue';
import ClockKeyPopover from '@/components/shared/ClockKeyPopover.vue';
import TodayOptionsPopover from '@/components/today/TodayOptionsPopover.vue';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatLocalIsoDate, useScheduleStore } from '@/stores/schedule';
import { useSettingsStore } from '@/stores/settings';
import { useSunTimes } from '@/utils/sunTimes';
import { formatClockMinute } from './clockFace';
import { useDonutClock } from './useDonutClock';

const props = withDefaults(
  defineProps<{
    embedded?: boolean;
    activeComparisonPresets?: readonly ComparisonRingPreset[];
    highlightedMuscle?: MuscleGroup | null;
  }>(),
  {
    embedded: false,
    activeComparisonPresets: undefined,
    highlightedMuscle: null,
  },
);

const emit = defineEmits<{
  'preview-stats': [stats: StatLevels | null];
  'update:activeComparisonPresets': [presets: ComparisonRingPreset[]];
}>();

const scheduleStore = useScheduleStore();
const settingsStore = useSettingsStore();

const chartContainerRef = ref<HTMLElement | null>(null);
const localComparisonPresets = ref<ComparisonRingPreset[]>([]);
const stamping = ref(false);

const effectiveComparisonPresets = computed<readonly ComparisonRingPreset[]>(() =>
  props.activeComparisonPresets !== undefined
    ? props.activeComparisonPresets
    : localComparisonPresets.value,
);

const selectedBlockId = ref<string | null>(null);
const detailOpen = ref(false);
const activeGap = ref<TimeInterval | null>(null);
const gapPopoverOpen = ref(false);
const formDialogOpen = ref(false);
const formDialogMode = ref<'create' | 'edit'>('create');
const editingBlock = ref<TimeBlock | null>(null);
const createRange = ref<{ startMinute: number; endMinute: number } | null>(null);

watch(
  () => scheduleStore.selectedDate,
  () => {
    selectedBlockId.value = null;
    detailOpen.value = false;
  },
);

const isViewingToday = computed(() => scheduleStore.selectedDate === formatLocalIsoDate());
const selectedDateObj = computed(() => {
  const [y = 2026, m = 1, d = 1] = scheduleStore.selectedDate.split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0, 0);
});
const { sunriseHour, sunsetHour } = useSunTimes(
  computed(() => settingsStore.location),
  selectedDateObj,
);

const dayBlocks = computed(() => scheduleStore.blocksForDate(scheduleStore.selectedDate));
const resolvedTemplate = computed(() =>
  scheduleStore.resolvedTemplateForDate(scheduleStore.selectedDate),
);
const resolvedComparisonRings = computed<ResolvedComparisonRing[]>(() =>
  effectiveComparisonPresets.value
    .slice(0, 3)
    .map((preset) => scheduleStore.comparisonRingForDate(preset, scheduleStore.selectedDate)),
);
const activeDetailBlock = computed<TimeBlock | null>(
  () => dayBlocks.value.find((b) => b.id === selectedBlockId.value) ?? null,
);
const totalOpenMinutes = computed(() =>
  findOpenGaps(dayBlocks.value, 15).reduce(
    (sum, g) => sum + durationMinutes(g.startMinute, g.endMinute),
    0,
  ),
);
const totalScheduledMinutes = computed(() => Math.max(0, MINUTES_PER_DAY - totalOpenMinutes.value));

const { hoveredItem, dragPreview } = useDonutClock({
  containerRef: chartContainerRef,
  blocks: dayBlocks,
  comparisonRings: resolvedComparisonRings,
  palette: computed(() => settingsStore.activePalette),
  theme: computed(() => settingsStore.resolvedTheme),
  lens: computed(() => scheduleStore.activeLens),
  use24HourClock: computed(() => settingsStore.use24HourClock),
  sunriseHour,
  sunsetHour,
  showTimeIndicator: isViewingToday,
  selectedBlockId,
  highlightedMuscle: computed(() => props.highlightedMuscle ?? null),
  onSelectBlock: (b) => ((selectedBlockId.value = b.id), (detailOpen.value = true)),
  onSelectGap: (g) => ((activeGap.value = g), (gapPopoverOpen.value = true)),
  onCommitMoveOrResize: (id, s, e) => {
    void scheduleStore.moveOrResizeBlock(id, s, e).catch(() => {});
  },
});

const fmtMinute = (m: number) => formatClockMinute(m, settingsStore.use24HourClock);
const fmtDuration = (mins: number) => {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h === 0 ? `${m}m` : m === 0 ? `${h}h` : `${h}h ${m}m`;
};
const fmtSpan = (start: number, end: number) =>
  `${fmtMinute(start)} – ${fmtMinute(end)} (${fmtDuration(durationMinutes(start, end))})`;

function handleDateInput(event: Event): void {
  const val = (event.target as HTMLInputElement).value;
  if (/^\d{4}-\d{2}-\d{2}$/.test(val)) {
    scheduleStore.setSelectedDate(val);
  }
}

function toggleComparisonPreset(preset: ComparisonRingPreset): void {
  const current = [...effectiveComparisonPresets.value];
  const next = current.includes(preset)
    ? current.filter((p) => p !== preset)
    : current.length < 3
      ? [...current, preset]
      : current;
  if (props.activeComparisonPresets !== undefined) {
    emit('update:activeComparisonPresets', next);
  } else {
    localComparisonPresets.value = next;
  }
}

async function handleStampTemplate(): Promise<void> {
  stamping.value = true;
  try {
    await scheduleStore.stampTemplateForDate(scheduleStore.selectedDate);
  } finally {
    stamping.value = false;
  }
}

function handleDayCleared(): void {
  selectedBlockId.value = null;
  detailOpen.value = false;
}

function openBlockDialog(
  mode: 'create' | 'edit',
  block: TimeBlock | null = null,
  range: { startMinute: number; endMinute: number } | null = null,
): void {
  detailOpen.value = false;
  formDialogMode.value = mode;
  editingBlock.value = block;
  createRange.value = range;
  formDialogOpen.value = true;
}
</script>

<template>
  <section
    data-testid="donut-clock-view"
    :class="
      props.embedded
        ? 'w-full max-w-[680px] mx-auto space-y-3'
        : 'rounded-2xl border border-border bg-card/70 p-4 sm:p-5 space-y-4'
    "
  >
    <!-- Compact Standalone Header (hidden when embedded in Today's unified Day Bar) -->
    <div v-if="!props.embedded" class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex flex-wrap items-center gap-2">
        <div
          class="inline-flex items-center gap-1 rounded-lg border border-border bg-background/70 p-0.5"
        >
          <Button
            type="button"
            variant="ghost"
            size="sm"
            class="h-7 w-7 p-0"
            aria-label="Previous day"
            data-testid="clock-prev-day-btn"
            @click="scheduleStore.shiftSelectedDate(-1)"
          >
            <ChevronLeft class="h-4 w-4" />
          </Button>
          <input
            type="date"
            :value="scheduleStore.selectedDate"
            aria-label="Selected schedule date"
            data-testid="clock-date-input"
            class="h-7 bg-transparent px-1.5 text-xs font-medium text-foreground focus:outline-none"
            @change="handleDateInput"
          />
          <Button
            type="button"
            variant="ghost"
            size="sm"
            class="h-7 w-7 p-0"
            aria-label="Next day"
            data-testid="clock-next-day-btn"
            @click="scheduleStore.shiftSelectedDate(1)"
          >
            <ChevronRight class="h-4 w-4" />
          </Button>
        </div>
        <Button
          v-if="!isViewingToday"
          type="button"
          variant="outline"
          size="sm"
          class="h-7 px-2 text-xs"
          data-testid="clock-today-btn"
          @click="scheduleStore.setSelectedDate(formatLocalIsoDate())"
        >
          Today
        </Button>
      </div>

      <div class="flex items-center gap-1.5">
        <Button
          type="button"
          size="sm"
          class="h-8 px-2.5 text-xs"
          data-testid="clock-add-block-btn"
          @click="openBlockDialog('create')"
        >
          <Plus class="h-3.5 w-3.5" />
          Add
        </Button>
        <TodayOptionsPopover
          :date="scheduleStore.selectedDate"
          :active-comparison-presets="effectiveComparisonPresets"
          :show-daily-loop-actions="false"
          :show-template-override="false"
          @toggle-ring="toggleComparisonPreset"
          @day-cleared="handleDayCleared"
        />
      </div>
    </div>

    <!-- Fail-closed empty-day banner (standalone mode; in embedded Today mode, TodayNowPill handles it cleanly) -->
    <div
      v-if="!props.embedded && dayBlocks.length === 0"
      data-testid="empty-day-banner"
      class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-xl border border-dashed border-primary/40 bg-primary/5 px-4 py-3"
    >
      <div class="space-y-0.5">
        <p class="text-sm font-medium text-foreground flex items-center gap-1.5">
          <CalendarPlus class="h-4 w-4 text-primary" />
          No blocks scheduled for {{ scheduleStore.selectedDate }}
        </p>
        <p class="text-xs text-muted-foreground">
          <template v-if="resolvedTemplate.template">
            Stamp
            <strong class="text-foreground">{{ resolvedTemplate.template.name }}</strong> ({{
              resolvedTemplate.template.slots.length
            }}
            slots) or add blocks manually.
          </template>
          <template v-else>
            No Day Template is assigned to this date. Add a custom block or assign a template.
          </template>
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-2 shrink-0">
        <Button
          v-if="resolvedTemplate.template"
          type="button"
          size="sm"
          data-testid="stamp-template-btn"
          :disabled="stamping"
          @click="handleStampTemplate"
        >
          <Sparkles class="h-3.5 w-3.5" />
          Stamp {{ resolvedTemplate.template.name }}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          data-testid="empty-add-block-btn"
          @click="openBlockDialog('create')"
        >
          <Plus class="h-3.5 w-3.5" />
          Add Block
        </Button>
      </div>
    </div>

    <!-- Hero 24-Hour Solar Donut SVG -->
    <div
      :class="
        props.embedded
          ? 'relative mx-auto w-full max-w-[468px] aspect-square select-none'
          : 'relative mx-auto w-full max-w-[540px] aspect-square select-none'
      "
    >
      <div ref="chartContainerRef" data-testid="donut-svg-container" class="h-full w-full" />
      <div
        v-if="dragPreview"
        data-testid="clock-drag-readout"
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
      data-testid="clock-status-strip"
      class="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-muted-foreground min-h-[24px] px-2 text-center"
    >
      <template v-if="hoveredItem?.kind === 'block'">
        <span class="font-semibold text-foreground">{{ hoveredItem.block.label }}</span>
        <span class="tabular-nums">
          {{ fmtSpan(hoveredItem.block.startMinute, hoveredItem.block.endMinute) }}
        </span>
        <span class="capitalize text-[11px]">· {{ hoveredItem.block.role }}</span>
        <span v-if="hoveredItem.isComparison" class="text-[11px] text-primary">
          · {{ hoveredItem.ringLabel }}
        </span>
      </template>
      <template v-else-if="hoveredItem?.kind === 'gap'">
        <span class="font-semibold text-primary">Open Window</span>
        <span class="tabular-nums">
          {{ fmtSpan(hoveredItem.gap.startMinute, hoveredItem.gap.endMinute) }}
        </span>
        <span class="text-[11px]">· Click or press Enter to fill</span>
      </template>
      <template v-else>
        <span class="inline-flex items-center gap-1 text-solar-sun font-mono tabular-nums">
          <Sun class="h-3.5 w-3.5" />
          {{ fmtMinute(Math.round(sunriseHour * 60)) }}
        </span>
        <span class="inline-flex items-center gap-1 text-solar-moon font-mono tabular-nums">
          <Sunset class="h-3.5 w-3.5" />
          {{ fmtMinute(Math.round(sunsetHour * 60)) }}
        </span>
        <span class="font-mono tabular-nums">
          {{ fmtDuration(totalScheduledMinutes) }} planned · {{ fmtDuration(totalOpenMinutes) }}
          open
        </span>
      </template>
      <ClockKeyPopover />
    </div>

    <!-- Active Comparison Rings Pills (only shown when > 0 rings enabled) -->
    <div
      v-if="resolvedComparisonRings.length > 0"
      class="flex flex-wrap items-center justify-center gap-1.5 text-[11px]"
      data-testid="active-comparison-rings-summary"
    >
      <div
        v-for="(ring, idx) in resolvedComparisonRings"
        :key="ring.preset"
        class="inline-flex items-center gap-1.5 rounded-full border border-border bg-card/70 px-2.5 py-0.5"
      >
        <span class="font-semibold text-primary">Ring {{ idx + 2 }}</span>
        <span class="font-medium text-foreground">{{ ring.label }}</span>
        <span class="text-muted-foreground">({{ ring.subtitle }})</span>
        <span v-if="ring.emptyReason" class="text-status-warning">· {{ ring.emptyReason }}</span>
      </div>
    </div>

    <BlockDetailPopover
      :open="detailOpen"
      :block="activeDetailBlock"
      @update:open="(v) => ((detailOpen = v), !v && (selectedBlockId = null))"
      @edit="(b) => openBlockDialog('edit', b)"
      @deleted="((detailOpen = false), (selectedBlockId = null))"
    />
    <GapSuggestionsPopover
      :open="gapPopoverOpen"
      :date="scheduleStore.selectedDate"
      :gap="activeGap"
      @update:open="(v) => ((gapPopoverOpen = v), !v && emit('preview-stats', null))"
      @create-custom="(g) => openBlockDialog('create', null, g)"
      @preview-stats="emit('preview-stats', $event)"
    />
    <BlockFormDialog
      :open="formDialogOpen"
      :mode="formDialogMode"
      :date="scheduleStore.selectedDate"
      :initial-block="editingBlock"
      :initial-range="createRange"
      :existing-blocks="dayBlocks"
      @update:open="formDialogOpen = $event"
    />
  </section>
</template>
