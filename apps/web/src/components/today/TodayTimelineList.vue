<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  durationMinutes,
  findOpenGaps,
  splitOvernightSpan,
  type MuscleGroup,
  type StatLevels,
  type TimeBlock,
  type TimeInterval,
} from '@trycycle/shared';
import { Plus, Sparkles, Wand2 } from 'lucide-vue-next';
import AgendaRowCard from '@/components/agenda/AgendaRowCard.vue';
import BlockDetailPopover from '@/components/schedule/BlockDetailPopover.vue';
import BlockFormDialog from '@/components/schedule/BlockFormDialog.vue';
import GapSuggestionsPopover from '@/components/schedule/GapSuggestionsPopover.vue';
import { Button } from '@/components/ui/button';
import { useScheduleStore } from '@/stores/schedule';
import { useSettingsStore } from '@/stores/settings';
import { formatClockMinute } from '@/utils/timeFormat';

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

const props = withDefaults(
  defineProps<{
    date: string;
    highlightedMuscle?: MuscleGroup | null;
    activeBlockId?: string | null;
    showEmptyBanner?: boolean;
  }>(),
  {
    highlightedMuscle: null,
    activeBlockId: null,
    showEmptyBanner: true,
  },
);

const emit = defineEmits<{
  'preview-stats': [stats: StatLevels | null];
}>();

const scheduleStore = useScheduleStore();
const settingsStore = useSettingsStore();

const stamping = ref(false);
const selectedBlockId = ref<string | null>(null);
const detailOpen = ref(false);
const gapPopoverOpen = ref(false);
const activeGap = ref<TimeInterval | null>(null);
const blockForm = ref<{
  open: boolean;
  mode: 'create' | 'edit';
  block: TimeBlock | null;
  range: TimeInterval | null;
}>({ open: false, mode: 'create', block: null, range: null });

const dayBlocks = computed(() => scheduleStore.blocksForDate(props.date));
const resolvedTemplate = computed(() => scheduleStore.resolvedTemplateForDate(props.date));
const selectedBlock = computed<TimeBlock | null>(
  () => dayBlocks.value.find((block) => block.id === selectedBlockId.value) ?? null,
);

const summaryMetrics = computed(() => {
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
  return { scheduled, done, open };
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

async function handleStampTemplate(): Promise<void> {
  if (!resolvedTemplate.value.template) return;
  stamping.value = true;
  try {
    await scheduleStore.stampTemplateForDate(props.date);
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

async function handleDeleteBlock(blockId: string): Promise<void> {
  if (selectedBlockId.value === blockId) {
    detailOpen.value = false;
    selectedBlockId.value = null;
  }
  await scheduleStore.deleteBlock(blockId);
}
</script>

<template>
  <div class="w-full max-w-[680px] mx-auto space-y-3" data-testid="today-timeline-list">
    <!-- Quiet 1-line Day Totals Strip -->
    <div
      class="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-muted-foreground tabular-nums"
    >
      <div class="flex items-center gap-3">
        <span>
          Scheduled
          <strong class="text-foreground" data-testid="agenda-summary-scheduled">{{
            formatHoursMinutes(summaryMetrics.scheduled)
          }}</strong>
        </span>
        <span>
          Done
          <strong class="text-status-success" data-testid="agenda-summary-done">{{
            formatHoursMinutes(summaryMetrics.done)
          }}</strong>
        </span>
        <span>
          Open
          <strong class="text-primary" data-testid="agenda-summary-open">{{
            formatHoursMinutes(summaryMetrics.open)
          }}</strong>
        </span>
      </div>
      <span class="hidden sm:inline text-[11px]">Hover or tap any row for quick actions</span>
    </div>

    <!-- Fail-Closed Empty Banner -->
    <div
      v-if="props.showEmptyBanner && dayBlocks.length === 0"
      data-testid="agenda-empty-day-banner"
      class="flex flex-col gap-3 rounded-xl border border-dashed border-primary/40 bg-primary/[0.06] p-4 sm:flex-row sm:items-center sm:justify-between"
    >
      <div class="space-y-0.5">
        <div class="flex items-center gap-2 text-sm font-semibold text-foreground">
          <Wand2 class="h-4 w-4 text-primary" />
          No blocks scheduled for {{ props.date }}
        </div>
        <p class="text-xs text-muted-foreground">
          <template v-if="resolvedTemplate.template">
            Stamp <strong>{{ resolvedTemplate.template.name }}</strong> ({{
              resolvedTemplate.template.slots.length
            }}
            slots) or pick an open window below.
          </template>
          <template v-else>
            No Day Template assigned. Add a custom block or fill the open day below.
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
        >
          <Wand2 class="h-3.5 w-3.5" />
          Stamp {{ resolvedTemplate.template.name }}
        </Button>
        <Button
          size="sm"
          variant="outline"
          data-testid="agenda-empty-add-block-btn"
          @click="openCreateBlock()"
        >
          <Plus class="h-3.5 w-3.5" />
          Add Block
        </Button>
      </div>
    </div>

    <!-- Chronological 24-Hour Quiet List -->
    <section
      class="space-y-1.5"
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
          :highlighted-muscle="props.highlightedMuscle"
          :is-active-now="props.activeBlockId === entry.block.id"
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
          class="group flex w-full items-center justify-between gap-3 rounded-xl border border-dashed border-border/70 bg-background/35 px-3.5 py-2 text-left text-xs transition-colors hover:border-primary/55 hover:bg-primary/[0.06] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          @click="openGapSuggestions(entry.gap)"
        >
          <span class="font-mono text-muted-foreground tabular-nums">
            {{ formatClockMinute(entry.startMinute, settingsStore.use24HourClock) }} –
            {{ formatClockMinute(entry.endMinute, settingsStore.use24HourClock) }} · Open ({{
              formatHoursMinutes(entry.endMinute - entry.startMinute)
            }})
          </span>
          <span
            class="inline-flex shrink-0 items-center gap-1 font-medium text-primary/90 group-hover:text-primary"
          >
            <Sparkles class="h-3 w-3" />
            Fill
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
      :date="props.date"
      :gap="activeGap"
      @create-custom="openCreateBlock"
      @preview-stats="emit('preview-stats', $event)"
    />
    <BlockFormDialog
      v-model:open="blockForm.open"
      :mode="blockForm.mode"
      :date="props.date"
      :initial-block="blockForm.block"
      :initial-range="blockForm.range"
      :existing-blocks="dayBlocks"
    />
  </div>
</template>
