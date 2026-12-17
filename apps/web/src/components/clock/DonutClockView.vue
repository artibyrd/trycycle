<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  COMPARISON_RING_PRESETS,
  DONUT_LENSES,
  MINUTES_PER_DAY,
  MUSCLE_GROUPS,
  durationMinutes,
  findOpenGaps,
  type ComparisonRingPreset,
  type ResolvedComparisonRing,
  type StatLevels,
  type TimeBlock,
  type TimeInterval,
} from '@trycycle/shared';
import {
  BookmarkCheck,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Layers,
  Plus,
  Sparkles,
  Sun,
  Sunset,
  Trash2,
} from 'lucide-vue-next';
import BlockDetailPopover from '@/components/schedule/BlockDetailPopover.vue';
import BlockFormDialog from '@/components/schedule/BlockFormDialog.vue';
import GapSuggestionsPopover from '@/components/schedule/GapSuggestionsPopover.vue';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { formatLocalIsoDate, useScheduleStore } from '@/stores/schedule';
import { useSettingsStore } from '@/stores/settings';
import { useSunTimes } from '@/utils/sunTimes';
import { formatClockMinute } from './clockFace';
import { useDonutClock } from './useDonutClock';

const emit = defineEmits<{ 'preview-stats': [stats: StatLevels | null] }>();

const scheduleStore = useScheduleStore();
const settingsStore = useSettingsStore();

const chartContainerRef = ref<HTMLElement | null>(null);
const activeComparisonPresets = ref<ComparisonRingPreset[]>([]);
const snapshotSavedAt = ref<string | null>(null);
const stamping = ref(false);
const confirmClearDay = ref(false);
const clearingDay = ref(false);

watch(
  () => scheduleStore.selectedDate,
  () => (confirmClearDay.value = false),
);

const selectedBlockId = ref<string | null>(null);
const detailOpen = ref(false);
const activeGap = ref<TimeInterval | null>(null);
const gapPopoverOpen = ref(false);
const formDialogOpen = ref(false);
const formDialogMode = ref<'create' | 'edit'>('create');
const editingBlock = ref<TimeBlock | null>(null);
const createRange = ref<{ startMinute: number; endMinute: number } | null>(null);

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
  activeComparisonPresets.value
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

const legendItems = computed<Array<{ label: string; fill: string; round: boolean }>>(() => {
  const pal = settingsStore.activePalette;
  if (scheduleStore.activeLens === 'role') {
    return [
      { label: 'Blocked', fill: pal.blocked.fill, round: false },
      { label: 'Routine', fill: pal.muscles.executive.fill, round: false },
      { label: 'Project', fill: pal.muscles.analytical.fill, round: false },
      { label: 'Rest', fill: pal.muscles.physical.fill, round: false },
    ];
  }
  const items: Array<{ label: string; fill: string; round: boolean }> = MUSCLE_GROUPS.map((m) => ({
    label: m,
    fill: pal.muscles[m].fill,
    round: true,
  }));
  if (scheduleStore.activeLens === 'hybrid') {
    items.push(
      { label: 'Rest', fill: pal.rest.fill, round: false },
      { label: 'Blocked (hatched)', fill: pal.blocked.fill, round: false },
    );
  }
  return items;
});

const { hoveredItem, dragPreview } = useDonutClock({
  containerRef: chartContainerRef,
  blocks: dayBlocks,
  comparisonRings: resolvedComparisonRings,
  palette: computed(() => settingsStore.activePalette),
  lens: computed(() => scheduleStore.activeLens),
  use24HourClock: computed(() => settingsStore.use24HourClock),
  sunriseHour,
  sunsetHour,
  showTimeIndicator: isViewingToday,
  selectedBlockId,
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
    snapshotSavedAt.value = null;
  }
}

function toggleComparisonPreset(preset: ComparisonRingPreset): void {
  if (activeComparisonPresets.value.includes(preset)) {
    activeComparisonPresets.value = activeComparisonPresets.value.filter((p) => p !== preset);
  } else if (activeComparisonPresets.value.length < 3) {
    activeComparisonPresets.value = [...activeComparisonPresets.value, preset];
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

async function handleSaveMorningPlan(): Promise<void> {
  await scheduleStore.saveMorningPlanSnapshot(scheduleStore.selectedDate);
  snapshotSavedAt.value = scheduleStore.selectedDate;
}

async function handleClearDay(): Promise<void> {
  if (!confirmClearDay.value) {
    confirmClearDay.value = true;
    return;
  }
  clearingDay.value = true;
  try {
    await scheduleStore.clearDay(scheduleStore.selectedDate);
    snapshotSavedAt.value = null;
    selectedBlockId.value = null;
    detailOpen.value = false;
  } finally {
    clearingDay.value = false;
    confirmClearDay.value = false;
  }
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
  <Card class="overflow-hidden" data-testid="donut-clock-view">
    <CardHeader class="space-y-3 pb-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex flex-wrap items-center gap-2">
          <CardTitle class="text-base font-semibold">24-Hour Donut Clock</CardTitle>
          <div
            class="inline-flex items-center gap-1 rounded-md border border-border bg-background/70 p-0.5"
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

        <div class="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            class="h-7 px-2.5 text-xs"
            data-testid="save-morning-plan-btn"
            :disabled="dayBlocks.length === 0"
            @click="handleSaveMorningPlan"
          >
            <BookmarkCheck class="h-3.5 w-3.5" />
            {{
              snapshotSavedAt === scheduleStore.selectedDate
                ? 'Morning Plan Saved'
                : 'Save Morning Plan'
            }}
          </Button>
          <Button
            v-if="dayBlocks.length > 0"
            type="button"
            :variant="confirmClearDay ? 'destructive' : 'ghost'"
            size="sm"
            class="h-7 px-2.5 text-xs"
            data-testid="clock-clear-day-btn"
            :disabled="clearingDay"
            @click="handleClearDay"
            @blur="confirmClearDay = false"
          >
            <Trash2 class="h-3.5 w-3.5" />
            {{ confirmClearDay ? 'Confirm Clear' : 'Clear Day' }}
          </Button>
          <Button
            type="button"
            size="sm"
            class="h-7 px-2.5 text-xs"
            data-testid="clock-add-block-btn"
            @click="openBlockDialog('create')"
          >
            <Plus class="h-3.5 w-3.5" />
            Add Block
          </Button>
        </div>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-border/60">
        <div
          class="inline-flex items-center gap-1 rounded-md border border-border bg-background/60 p-0.5"
          role="group"
          aria-label="Visual lens"
        >
          <button
            v-for="lens in DONUT_LENSES"
            :key="lens.id"
            type="button"
            :data-testid="`lens-btn-${lens.id}`"
            :aria-pressed="scheduleStore.activeLens === lens.id"
            :title="lens.description"
            class="rounded px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer"
            :class="
              scheduleStore.activeLens === lens.id
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:text-foreground'
            "
            @click="scheduleStore.setActiveLens(lens.id)"
          >
            {{ lens.label }}
          </button>
        </div>

        <div class="flex flex-wrap items-center gap-1" role="group" aria-label="Comparison rings">
          <span class="inline-flex items-center gap-1 text-[11px] text-muted-foreground mr-1">
            <Layers class="h-3 w-3" />
            Rings ({{ activeComparisonPresets.length }}/3):
          </span>
          <button
            v-for="preset in COMPARISON_RING_PRESETS"
            :key="preset.id"
            type="button"
            :data-testid="`ring-toggle-${preset.id}`"
            :aria-pressed="activeComparisonPresets.includes(preset.id)"
            :disabled="
              !activeComparisonPresets.includes(preset.id) && activeComparisonPresets.length >= 3
            "
            class="rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            :class="
              activeComparisonPresets.includes(preset.id)
                ? 'border-primary bg-primary/15 text-foreground'
                : 'border-border bg-background/50 text-muted-foreground hover:text-foreground'
            "
            @click="toggleComparisonPreset(preset.id)"
          >
            {{ preset.shortLabel }}
          </button>
        </div>
      </div>
    </CardHeader>

    <CardContent class="space-y-4">
      <div
        v-if="dayBlocks.length === 0"
        data-testid="empty-day-banner"
        class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-lg border border-dashed border-primary/40 bg-primary/5 px-4 py-3"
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

      <div class="relative mx-auto w-full max-w-[640px] aspect-square select-none">
        <div ref="chartContainerRef" data-testid="donut-svg-container" class="h-full w-full" />
        <div
          v-if="dragPreview"
          data-testid="clock-drag-readout"
          class="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 flex items-center gap-2 rounded-full border border-primary/60 bg-slate-950/90 px-3 py-1 text-xs shadow-lg"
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

      <div
        data-testid="clock-status-strip"
        class="rounded-lg border border-border bg-background/60 px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2 min-h-[38px]"
      >
        <template v-if="hoveredItem?.kind === 'block'">
          <div class="flex flex-wrap items-center gap-2">
            <span class="font-semibold text-foreground">{{ hoveredItem.block.label }}</span>
            <span class="tabular-nums text-muted-foreground">
              {{ fmtSpan(hoveredItem.block.startMinute, hoveredItem.block.endMinute) }}
            </span>
          </div>
          <div class="flex items-center gap-1.5">
            <Badge variant="outline" class="text-[10px] capitalize">{{
              hoveredItem.block.role
            }}</Badge>
            <Badge variant="secondary" class="text-[10px]">{{ hoveredItem.ringLabel }}</Badge>
          </div>
        </template>
        <template v-else-if="hoveredItem?.kind === 'gap'">
          <div class="flex flex-wrap items-center gap-2">
            <span class="font-semibold text-primary">Open Window</span>
            <span class="tabular-nums text-muted-foreground">
              {{ fmtSpan(hoveredItem.gap.startMinute, hoveredItem.gap.endMinute) }}
            </span>
          </div>
          <span class="text-muted-foreground">Click or press Enter for task suggestions</span>
        </template>
        <template v-else>
          <div class="flex flex-wrap items-center gap-3 text-muted-foreground">
            <span class="inline-flex items-center gap-1 text-amber-300">
              <Sun class="h-3.5 w-3.5" />
              {{ fmtMinute(Math.round(sunriseHour * 60)) }}
            </span>
            <span class="inline-flex items-center gap-1 text-indigo-300">
              <Sunset class="h-3.5 w-3.5" />
              {{ fmtMinute(Math.round(sunsetHour * 60)) }}
            </span>
            <span>
              {{ fmtDuration(totalScheduledMinutes) }} planned ·
              {{ fmtDuration(totalOpenMinutes) }} open
            </span>
          </div>
          <span class="text-[11px] text-muted-foreground">
            Click arc to inspect · Drag to shift/resize (15m) · Click gap to fill
          </span>
        </template>
      </div>

      <div
        v-if="resolvedComparisonRings.length > 0"
        class="flex flex-wrap items-center gap-2 text-[11px]"
        data-testid="active-comparison-rings-summary"
      >
        <div
          v-for="(ring, idx) in resolvedComparisonRings"
          :key="ring.preset"
          class="inline-flex items-center gap-1.5 rounded-md border border-border bg-background/50 px-2 py-1"
        >
          <span class="font-semibold text-primary">Ring {{ idx + 2 }}:</span>
          <span class="font-medium text-foreground">{{ ring.label }}</span>
          <span class="text-muted-foreground">({{ ring.subtitle }})</span>
          <span v-if="ring.emptyReason" class="text-amber-300">· {{ ring.emptyReason }}</span>
        </div>
      </div>

      <div
        class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/60 text-[11px] text-muted-foreground"
        data-testid="donut-lens-legend"
      >
        <div class="flex flex-wrap items-center gap-2.5">
          <span
            v-for="item in legendItems"
            :key="item.label"
            class="inline-flex items-center gap-1 capitalize"
          >
            <span
              class="h-2.5 w-2.5"
              :class="item.round ? 'rounded-full' : 'rounded-sm'"
              :style="{ backgroundColor: item.fill }"
            />
            {{ item.label }}
          </span>
        </div>
        <span>Solid = Fixed · Dashed = Flexible</span>
      </div>
    </CardContent>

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
  </Card>
</template>
