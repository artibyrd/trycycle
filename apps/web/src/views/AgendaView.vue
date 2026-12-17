<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  DEFAULT_FATIGUE_CONFIG,
  DONUT_LENSES,
  MUSCLE_GROUPS,
  durationMinutes,
  findOpenGaps,
  splitOvernightSpan,
  type StatLevels,
  type TimeBlock,
  type TimeInterval,
} from '@trycycle/shared';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Layers,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-vue-next';
import AgendaRowCard from '@/components/agenda/AgendaRowCard.vue';
import PlanDraftDialog from '@/components/daily/PlanDraftDialog.vue';
import BlockDetailPopover from '@/components/schedule/BlockDetailPopover.vue';
import BlockFormDialog from '@/components/schedule/BlockFormDialog.vue';
import GapSuggestionsPopover from '@/components/schedule/GapSuggestionsPopover.vue';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { formatLocalIsoDate, useScheduleStore } from '@/stores/schedule';
import { useSettingsStore } from '@/stores/settings';
import { formatClockMinute } from '@/utils/timeFormat';

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

type BlockEntry = {
  kind: 'block';
  key: string;
  startMinute: number;
  endMinute: number;
  block: TimeBlock;
  isOvernight: boolean;
  segmentPosition: 'morning' | 'night' | null;
};
type TimelineEntry =
  | BlockEntry
  | { kind: 'gap'; key: string; startMinute: number; endMinute: number; gap: TimeInterval };

const scheduleStore = useScheduleStore();
const settingsStore = useSettingsStore();
const stamping = ref(false);
const selectedBlockId = ref<string | null>(null);
const detailOpen = ref(false);
const gapPopoverOpen = ref(false);
const activeGap = ref<TimeInterval | null>(null);
const previewStats = ref<StatLevels | null>(null);
const planDialog = ref<{ open: boolean; mode: 'auto-fill' | 'replan' }>({
  open: false,
  mode: 'auto-fill',
});
const blockForm = ref<{
  open: boolean;
  mode: 'create' | 'edit';
  block: TimeBlock | null;
  range: TimeInterval | null;
}>({ open: false, mode: 'create', block: null, range: null });

const selectedDate = computed(() => scheduleStore.selectedDate);
const dayBlocks = computed(() => scheduleStore.blocksForDate(selectedDate.value));
const resolvedTemplate = computed(() => scheduleStore.resolvedTemplateForDate(selectedDate.value));
const selectedBlock = computed<TimeBlock | null>(
  () => dayBlocks.value.find((block) => block.id === selectedBlockId.value) ?? null,
);
const baselineStats = computed<StatLevels>(
  () => scheduleStore.daySimulationForDate(selectedDate.value).endingStats,
);
const statItems = computed(() => {
  const active = previewStats.value ?? baselineStats.value;
  return MUSCLE_GROUPS.map((muscle) => {
    const val = active[muscle];
    const { fill, stroke } = settingsStore.activePalette.muscles[muscle];
    const diff = previewStats.value ? Math.round(val - baselineStats.value[muscle]) : null;
    const delta = diff === null ? null : diff === 0 ? '±0' : diff > 0 ? `+${diff}` : `${diff}`;
    return {
      muscle,
      pct: Math.round(val),
      isRedZone: val < DEFAULT_FATIGUE_CONFIG.redZoneThreshold,
      fill,
      stroke,
      delta,
    };
  });
});

const summaryCards = computed(() => {
  let scheduled = 0;
  let done = 0;
  for (const block of dayBlocks.value) {
    if (block.status === 'skipped') continue;
    const dur = durationMinutes(block.startMinute, block.endMinute);
    scheduled += dur;
    if (block.status === 'done') done += dur;
  }
  const open = findOpenGaps(dayBlocks.value, 1).reduce(
    (s, g) => s + (g.endMinute - g.startMinute),
    0,
  );
  return [
    { key: 'scheduled', label: 'Scheduled', minutes: scheduled, tone: 'text-foreground' },
    { key: 'done', label: 'Done', minutes: done, tone: 'text-emerald-300' },
    { key: 'open', label: 'Open', minutes: open, tone: 'text-primary' },
  ] as const;
});

const timelineEntries = computed<TimelineEntry[]>(() => {
  const blockEntries: TimelineEntry[] = dayBlocks.value.flatMap((block) => {
    const isOvernight = block.endMinute < block.startMinute && block.endMinute > 0;
    return splitOvernightSpan(block.startMinute, block.endMinute).map((seg) => ({
      kind: 'block' as const,
      key: `block-${block.id}-${seg.startMinute}-${seg.endMinute}`,
      startMinute: seg.startMinute,
      endMinute: seg.endMinute,
      block,
      isOvernight,
      segmentPosition: !isOvernight ? null : seg.startMinute === 0 ? 'morning' : 'night',
    }));
  });
  const gapEntries: TimelineEntry[] = findOpenGaps(dayBlocks.value, 15).map((gap) => ({
    kind: 'gap' as const,
    key: `gap-${gap.startMinute}-${gap.endMinute}`,
    startMinute: gap.startMinute,
    endMinute: gap.endMinute,
    gap,
  }));
  return [...blockEntries, ...gapEntries].sort(
    (a, b) =>
      a.startMinute - b.startMinute ||
      (a.kind === b.kind ? a.endMinute - b.endMinute : a.kind === 'block' ? -1 : 1),
  );
});

const formatHoursMinutes = (mins: number): string => {
  const safe = Math.max(0, Math.round(mins));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return h === 0 ? `${m}m` : m === 0 ? `${h}h` : `${h}h ${m}m`;
};

function handleDateChange(event: Event): void {
  const value = (event.target as HTMLInputElement).value;
  if (!value) return;
  try {
    scheduleStore.setSelectedDate(value);
  } catch {
    // Ignore incomplete date input
  }
}

async function handleStampTemplate(): Promise<void> {
  if (!resolvedTemplate.value.template) return;
  stamping.value = true;
  try {
    await scheduleStore.stampTemplateForDate(selectedDate.value);
  } finally {
    stamping.value = false;
  }
}

const openCreateBlock = (range: TimeInterval | null = null) =>
  (blockForm.value = { open: true, mode: 'create', block: null, range });
const openEditBlock = (block: TimeBlock) => {
  detailOpen.value = false;
  blockForm.value = { open: true, mode: 'edit', block, range: null };
};
const openInspectBlock = (block: TimeBlock) => {
  selectedBlockId.value = block.id;
  detailOpen.value = true;
};
const openGapSuggestions = (gap: TimeInterval) => {
  activeGap.value = gap;
  gapPopoverOpen.value = true;
};
const confirmClearDay = ref(false);
const clearingDay = ref(false);
watch(selectedDate, () => (confirmClearDay.value = false));

async function handleClearDay(): Promise<void> {
  if (!confirmClearDay.value) {
    confirmClearDay.value = true;
    return;
  }
  clearingDay.value = true;
  try {
    await scheduleStore.clearDay(selectedDate.value);
    detailOpen.value = false;
    selectedBlockId.value = null;
  } finally {
    clearingDay.value = false;
    confirmClearDay.value = false;
  }
}

async function handleDeleteBlock(blockId: string): Promise<void> {
  if (selectedBlockId.value === blockId) {
    detailOpen.value = false;
    selectedBlockId.value = null;
  }
  await scheduleStore.deleteBlock(blockId);
}
</script>

<template>
  <div class="space-y-5">
    <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h1 class="text-2xl font-bold tracking-tight">Time Scroll</h1>
        <p class="text-sm text-muted-foreground">
          Chronological 24-hour agenda synchronized with the donut clock.
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="secondary"
          data-testid="agenda-autofill-btn"
          @click="planDialog = { open: true, mode: 'auto-fill' }"
          ><Wand2 class="h-3.5 w-3.5" /> Auto-Fill</Button
        >
        <Button
          size="sm"
          variant="outline"
          data-testid="agenda-resuggest-btn"
          @click="planDialog = { open: true, mode: 'replan' }"
          ><RefreshCw class="h-3.5 w-3.5" /> Re-Suggest</Button
        >
        <Button
          v-if="dayBlocks.length > 0"
          size="sm"
          :variant="confirmClearDay ? 'destructive' : 'ghost'"
          data-testid="agenda-clear-day-btn"
          :disabled="clearingDay"
          @click="handleClearDay"
          @blur="confirmClearDay = false"
          ><Trash2 class="h-3.5 w-3.5" />
          {{ confirmClearDay ? 'Confirm Clear' : 'Clear Day' }}</Button
        >
        <Button size="sm" data-testid="agenda-add-block-btn" @click="openCreateBlock()"
          ><Plus class="h-4 w-4" /> Add Block</Button
        >
      </div>
    </div>

    <!-- Date Navigator & Lens Toggle -->
    <Card>
      <CardContent class="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between">
        <div class="flex flex-wrap items-center gap-2">
          <div class="inline-flex items-center gap-1">
            <Button
              type="button"
              size="icon"
              variant="outline"
              class="h-8 w-8"
              aria-label="Previous day"
              data-testid="agenda-prev-day-btn"
              @click="scheduleStore.shiftSelectedDate(-1)"
            >
              <ChevronLeft class="h-4 w-4" />
            </Button>
            <input
              id="agenda-date-input"
              type="date"
              aria-label="Selected date"
              :value="selectedDate"
              data-testid="agenda-date-input"
              class="h-8 rounded-md border border-border bg-background px-2.5 text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              @input="handleDateChange"
            />
            <Button
              type="button"
              size="icon"
              variant="outline"
              class="h-8 w-8"
              aria-label="Next day"
              data-testid="agenda-next-day-btn"
              @click="scheduleStore.shiftSelectedDate(1)"
            >
              <ChevronRight class="h-4 w-4" />
            </Button>
          </div>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            class="h-8 text-xs"
            data-testid="agenda-today-btn"
            @click="scheduleStore.setSelectedDate(formatLocalIsoDate())"
          >
            Today
          </Button>
          <Badge variant="outline" class="text-xs">
            <CalendarDays class="h-3 w-3" />
            {{ WEEKDAY_SHORT[resolvedTemplate.weekday] }}
            <template v-if="resolvedTemplate.template">
              · {{ resolvedTemplate.template.name }}
            </template>
          </Badge>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <span class="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
            <Layers class="h-3.5 w-3.5" />
            Lens
          </span>
          <div
            class="inline-flex flex-wrap items-center rounded-lg border border-border bg-background/60 p-0.5"
            role="group"
            aria-label="Visual lens"
          >
            <button
              v-for="lens in DONUT_LENSES"
              :key="lens.id"
              type="button"
              :aria-pressed="scheduleStore.activeLens === lens.id"
              :data-testid="`agenda-lens-${lens.id}`"
              :title="lens.description"
              class="rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              :class="
                scheduleStore.activeLens === lens.id
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              "
              @click="scheduleStore.setActiveLens(lens.id)"
            >
              {{ lens.label }}
            </button>
          </div>
        </div>
      </CardContent>
    </Card>

    <!-- Day Summary + Compact Projected 5-Stat Health Bars -->
    <div class="grid gap-4 lg:grid-cols-12">
      <Card class="lg:col-span-4">
        <CardContent class="grid grid-cols-3 gap-2 p-4">
          <div
            v-for="m in summaryCards"
            :key="m.key"
            class="rounded-lg border border-border/70 bg-background/50 p-2.5"
          >
            <div class="text-[11px] text-muted-foreground">{{ m.label }}</div>
            <div
              class="mt-0.5 text-base font-bold tabular-nums"
              :class="m.tone"
              :data-testid="`agenda-summary-${m.key}`"
            >
              {{ formatHoursMinutes(m.minutes) }}
            </div>
          </div>
        </CardContent>
      </Card>

      <Card class="lg:col-span-8" data-testid="agenda-fatigue-card">
        <CardContent class="space-y-2.5 p-4">
          <div class="flex items-center justify-between text-xs">
            <span class="font-medium text-foreground">
              Projected End-of-Day Reserves
              <span v-if="previewStats" class="font-normal text-primary"> · hover preview</span>
            </span>
            <span class="text-[11px] text-muted-foreground">
              Red zone &lt; {{ DEFAULT_FATIGUE_CONFIG.redZoneThreshold }}%
            </span>
          </div>
          <div class="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
            <div v-for="stat in statItems" :key="stat.muscle" class="space-y-1">
              <div class="flex items-center justify-between text-[11px]">
                <span class="capitalize text-muted-foreground">{{ stat.muscle.slice(0, 4) }}</span>
                <span
                  :data-testid="`agenda-stat-${stat.muscle}`"
                  class="font-semibold tabular-nums"
                  :class="stat.isRedZone ? 'text-rose-400' : ''"
                  :style="!stat.isRedZone ? { color: stat.stroke } : undefined"
                >
                  {{ stat.pct }}%
                </span>
              </div>
              <div class="h-2 w-full overflow-hidden rounded-full bg-secondary">
                <div
                  class="h-full rounded-full transition-all"
                  :style="{ width: `${stat.pct}%`, backgroundColor: stat.fill }"
                />
              </div>
              <div
                v-if="stat.delta !== null"
                class="text-[10px] tabular-nums text-muted-foreground"
                :data-testid="`agenda-stat-delta-${stat.muscle}`"
              >
                {{ stat.delta }}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>

    <div
      v-if="dayBlocks.length === 0"
      data-testid="agenda-empty-day-banner"
      class="flex flex-col gap-3 rounded-xl border border-dashed border-primary/40 bg-primary/[0.06] p-4 sm:flex-row sm:items-center sm:justify-between"
    >
      <div class="space-y-1">
        <div class="flex items-center gap-2 text-sm font-semibold text-foreground">
          <Wand2 class="h-4 w-4 text-primary" />
          No blocks scheduled for {{ selectedDate }}
        </div>
        <p class="text-xs text-muted-foreground">
          <template v-if="resolvedTemplate.template">
            Ready to stamp <strong>{{ resolvedTemplate.template.name }}</strong> ({{
              resolvedTemplate.template.slots.length
            }}
            {{ resolvedTemplate.template.slots.length === 1 ? 'slot' : 'slots' }}) or add blocks
            manually.
          </template>
          <template v-else>
            No Day Template is assigned to this date. Add a custom block or pick an open gap below.
          </template>
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-2 shrink-0">
        <Button
          v-if="resolvedTemplate.template"
          size="sm"
          :disabled="stamping"
          data-testid="agenda-stamp-template-btn"
          @click="handleStampTemplate"
          ><Wand2 class="h-3.5 w-3.5" /> Stamp {{ resolvedTemplate.template.name }}</Button
        >
        <Button
          size="sm"
          variant="outline"
          data-testid="agenda-empty-add-block-btn"
          @click="openCreateBlock()"
          ><Plus class="h-3.5 w-3.5" /> Add Block</Button
        >
      </div>
    </div>

    <!-- Chronological 24-Hour Timeline (00:00 -> 24:00) -->
    <section
      class="space-y-2.5"
      aria-label="24-hour chronological schedule"
      data-testid="agenda-timeline"
    >
      <template v-for="entry in timelineEntries" :key="entry.key">
        <AgendaRowCard
          v-if="entry.kind === 'block'"
          :block="entry.block"
          :segment-start-minute="entry.startMinute"
          :segment-end-minute="entry.endMinute"
          :is-overnight="entry.isOvernight"
          :segment-position="entry.segmentPosition"
          :other-blocks="dayBlocks"
          :lens="scheduleStore.activeLens"
          :use24-hour-clock="settingsStore.use24HourClock"
          @inspect="openInspectBlock"
          @edit="openEditBlock"
          @status-change="scheduleStore.setBlockStatus($event.blockId, $event.status)"
          @resize="
            scheduleStore.moveOrResizeBlock($event.blockId, $event.startMinute, $event.endMinute)
          "
          @delete="handleDeleteBlock"
        />
        <button
          v-else
          type="button"
          data-agenda-gap-row="true"
          :data-testid="`agenda-gap-${entry.startMinute}-${entry.endMinute}`"
          :data-gap-start="entry.startMinute"
          :data-gap-end="entry.endMinute"
          class="group flex w-full items-center justify-between gap-3 rounded-xl border border-dashed border-border/80 bg-background/40 px-4 py-3 text-left transition-colors hover:border-primary/60 hover:bg-primary/[0.06] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          @click="openGapSuggestions(entry.gap)"
        >
          <div class="flex flex-wrap items-center gap-2 min-w-0">
            <span class="font-mono text-xs font-medium text-muted-foreground tabular-nums">
              {{ formatClockMinute(entry.startMinute, settingsStore.use24HourClock) }} –
              {{ formatClockMinute(entry.endMinute, settingsStore.use24HourClock) }}
            </span>
            <Badge variant="outline" class="text-[11px] tabular-nums">
              Open · {{ formatHoursMinutes(entry.endMinute - entry.startMinute) }}
            </Badge>
          </div>
          <span
            class="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-primary group-hover:underline"
          >
            <Sparkles class="h-3.5 w-3.5" />
            Suggest Tasks
          </span>
        </button>
      </template>
    </section>

    <BlockDetailPopover
      v-model:open="detailOpen"
      :block="selectedBlock"
      @edit="openEditBlock"
      @deleted="selectedBlockId = null"
    />
    <GapSuggestionsPopover
      v-model:open="gapPopoverOpen"
      :date="selectedDate"
      :gap="activeGap"
      @create-custom="openCreateBlock"
      @preview-stats="previewStats = $event"
    />
    <BlockFormDialog
      v-model:open="blockForm.open"
      :mode="blockForm.mode"
      :date="selectedDate"
      :initial-block="blockForm.block"
      :initial-range="blockForm.range"
      :existing-blocks="dayBlocks"
    />
    <PlanDraftDialog v-model:open="planDialog.open" :date="selectedDate" :mode="planDialog.mode" />
  </div>
</template>
