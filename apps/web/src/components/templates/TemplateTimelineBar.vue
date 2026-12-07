<script setup lang="ts">
import { computed } from 'vue';
import {
  MINUTES_PER_DAY,
  getPrimaryMuscle,
  splitOvernightSpan,
  type ColorSwatch,
  type TemplateSlot,
  type TimeInterval,
} from '@trycycle/shared';
import { useSettingsStore } from '@/stores/settings';

const props = withDefaults(
  defineProps<{
    slots: readonly TemplateSlot[];
    compact?: boolean;
  }>(),
  {
    compact: false,
  },
);

const settingsStore = useSettingsStore();

interface RenderedSegment {
  key: string;
  slot: TemplateSlot;
  startMinute: number;
  endMinute: number;
  swatch: ColorSwatch;
  label: string;
}

function formatClockTime(minute: number): string {
  const clamped = Math.max(0, Math.min(MINUTES_PER_DAY, Math.round(minute)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function formatHoursSummary(totalMinutes: number): string {
  const rounded = Math.max(0, Math.round(totalMinutes));
  const hours = Math.floor(rounded / 60);
  const mins = rounded % 60;
  if (mins === 0) {
    return `${hours}h`;
  }
  return `${hours}h ${String(mins).padStart(2, '0')}m`;
}

function getSlotSwatch(slot: TemplateSlot): ColorSwatch {
  const palette = settingsStore.activePalette;
  if (slot.role === 'rest') {
    return palette.rest;
  }
  if (slot.role === 'blocked') {
    return palette.blocked;
  }
  return palette.muscles[getPrimaryMuscle(slot.statProfile)];
}

function sumMergedMinutes(intervals: readonly TimeInterval[]): number {
  if (intervals.length === 0) {
    return 0;
  }
  const sorted = [...intervals].sort(
    (a, b) => a.startMinute - b.startMinute || a.endMinute - b.endMinute,
  );
  let total = 0;
  let curStart = sorted[0]!.startMinute;
  let curEnd = sorted[0]!.endMinute;

  for (let i = 1; i < sorted.length; i++) {
    const seg = sorted[i]!;
    if (seg.startMinute <= curEnd) {
      curEnd = Math.max(curEnd, seg.endMinute);
    } else {
      total += curEnd - curStart;
      curStart = seg.startMinute;
      curEnd = seg.endMinute;
    }
  }
  total += curEnd - curStart;
  return total;
}

const segments = computed<RenderedSegment[]>(() => {
  const result: RenderedSegment[] = [];
  for (const slot of props.slots) {
    if (
      !Number.isInteger(slot.startMinute) ||
      !Number.isInteger(slot.endMinute) ||
      slot.startMinute < 0 ||
      slot.startMinute >= MINUTES_PER_DAY ||
      slot.endMinute < 0 ||
      slot.endMinute > MINUTES_PER_DAY ||
      slot.startMinute === slot.endMinute
    ) {
      continue;
    }

    const swatch = getSlotSwatch(slot);
    const parts = splitOvernightSpan(slot.startMinute, slot.endMinute);
    parts.forEach((part, idx) => {
      result.push({
        key: `${slot.id}-${idx}`,
        slot,
        startMinute: part.startMinute,
        endMinute: part.endMinute,
        swatch,
        label: `${slot.label || 'Untitled'} (${formatClockTime(part.startMinute)}–${formatClockTime(part.endMinute)}, ${slot.strictness})`,
      });
    });
  }
  return result;
});

const totals = computed(() => {
  const fixedIntervals: TimeInterval[] = [];
  const flexibleIntervals: TimeInterval[] = [];
  const allIntervals: TimeInterval[] = [];

  for (const seg of segments.value) {
    const interval = { startMinute: seg.startMinute, endMinute: seg.endMinute };
    allIntervals.push(interval);
    if (seg.slot.strictness === 'fixed') {
      fixedIntervals.push(interval);
    } else {
      flexibleIntervals.push(interval);
    }
  }

  const fixedMinutes = sumMergedMinutes(fixedIntervals);
  const flexibleMinutes = sumMergedMinutes(flexibleIntervals);
  const occupiedMinutes = sumMergedMinutes(allIntervals);
  const openMinutes = Math.max(0, MINUTES_PER_DAY - occupiedMinutes);

  return {
    fixedMinutes,
    flexibleMinutes,
    openMinutes,
  };
});

const HOUR_MARKS = [0, 6, 12, 18, 24] as const;
</script>

<template>
  <div class="space-y-2">
    <div
      class="relative w-full overflow-hidden rounded-lg border border-border bg-background/70"
      :class="props.compact ? 'h-5' : 'h-7'"
      role="img"
      aria-label="24-hour template timeline"
    >
      <!-- Subtle 6-hour grid guides -->
      <div
        v-for="hour in [6, 12, 18]"
        :key="`guide-${hour}`"
        class="pointer-events-none absolute top-0 bottom-0 w-px bg-border/60"
        :style="{ left: `${(hour / 24) * 100}%` }"
      />

      <!-- Slot segments -->
      <div
        v-for="seg in segments"
        :key="seg.key"
        data-timeline-segment="true"
        :data-slot-id="seg.slot.id"
        :data-strictness="seg.slot.strictness"
        :title="seg.label"
        :aria-label="seg.label"
        class="absolute top-0.5 bottom-0.5 rounded-xs transition-all overflow-hidden flex items-center justify-center px-1"
        :style="{
          left: `${(seg.startMinute / MINUTES_PER_DAY) * 100}%`,
          width: `${Math.max(0.5, ((seg.endMinute - seg.startMinute) / MINUTES_PER_DAY) * 100)}%`,
          backgroundColor: seg.slot.strictness === 'fixed' ? seg.swatch.fill : seg.swatch.mutedBg,
          border:
            seg.slot.strictness === 'fixed'
              ? `1px solid ${seg.swatch.stroke}`
              : `1.5px dashed ${seg.swatch.stroke}`,
          color: seg.slot.strictness === 'fixed' ? '#090d16' : seg.swatch.text,
        }"
      >
        <span
          v-if="!props.compact && seg.endMinute - seg.startMinute >= 90"
          class="truncate text-[10px] font-semibold leading-none"
        >
          {{ seg.slot.label }}
        </span>
      </div>
    </div>

    <!-- Axis & Hour Totals -->
    <div
      class="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground"
    >
      <div class="flex items-center gap-3 font-mono">
        <span v-for="hour in HOUR_MARKS" :key="hour"> {{ String(hour).padStart(2, '0') }}:00 </span>
      </div>
      <div class="flex flex-wrap items-center gap-3">
        <span class="inline-flex items-center gap-1.5">
          <span class="inline-block h-2 w-2 rounded-xs bg-foreground/80" />
          Fixed:
          <strong class="font-medium text-foreground">{{
            formatHoursSummary(totals.fixedMinutes)
          }}</strong>
        </span>
        <span class="inline-flex items-center gap-1.5">
          <span class="inline-block h-2 w-2 rounded-xs border border-dashed border-foreground/70" />
          Flexible:
          <strong class="font-medium text-foreground">{{
            formatHoursSummary(totals.flexibleMinutes)
          }}</strong>
        </span>
        <span>
          Open:
          <strong class="font-medium text-emerald-300">{{
            formatHoursSummary(totals.openMinutes)
          }}</strong>
        </span>
      </div>
    </div>
  </div>
</template>
