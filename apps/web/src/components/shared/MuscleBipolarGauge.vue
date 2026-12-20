<script setup lang="ts">
import { computed } from 'vue';
import { MUSCLE_GROUPS, MUSCLE_LABELS, type MuscleGroup, type StatVector } from '@trycycle/shared';
import { useSettingsStore } from '@/stores/settings';

const props = withDefaults(
  defineProps<{
    statProfile: StatVector;
    showNeutral?: boolean;
  }>(),
  {
    showNeutral: false,
  },
);

const settingsStore = useSettingsStore();

interface GaugeRow {
  muscle: MuscleGroup;
  label: string;
  value: number;
  fill: string;
  drainCount: number;
  rechargeCount: number;
}

const rows = computed<GaugeRow[]>(() => {
  const palette = settingsStore.activePalette;
  const list = props.showNeutral
    ? MUSCLE_GROUPS
    : MUSCLE_GROUPS.filter((m) => props.statProfile[m] !== 0);

  return list.map((muscle) => {
    const value = props.statProfile[muscle];
    return {
      muscle,
      label: MUSCLE_LABELS[muscle],
      value,
      fill: palette.muscles[muscle].fill,
      drainCount: value < 0 ? Math.min(3, Math.abs(value)) : 0,
      rechargeCount: value > 0 ? Math.min(3, value) : 0,
    };
  });
});

const DRAIN_LEVELS = [3, 2, 1] as const;
const RECHARGE_LEVELS = [1, 2, 3] as const;
</script>

<template>
  <div data-testid="muscle-bipolar-gauge">
    <div v-if="rows.length > 0" class="space-y-1.5">
      <div
        class="grid grid-cols-[5.75rem_1fr_2.5rem] items-center gap-2 pb-0.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-muted-foreground"
      >
        <span>Muscle</span>
        <div class="flex items-center justify-between px-0.5">
          <span>← Drain</span>
          <span>Recharge →</span>
        </div>
        <span class="text-right font-mono">/hr</span>
      </div>

      <div
        v-for="row in rows"
        :key="row.muscle"
        :data-testid="`bipolar-row-${row.muscle}`"
        class="grid grid-cols-[5.75rem_1fr_2.5rem] items-center gap-2 text-xs"
        :class="row.value === 0 ? 'opacity-40' : ''"
      >
        <span class="flex items-center gap-1.5 font-medium text-foreground whitespace-nowrap">
          <span
            class="h-2 w-2 shrink-0 rounded-full"
            :style="{ backgroundColor: row.fill }"
            aria-hidden="true"
          />
          <span>{{ row.label }}</span>
        </span>

        <div class="grid grid-cols-[1fr_2px_1fr] items-center gap-1" aria-hidden="true">
          <div class="grid grid-cols-3 gap-1">
            <span
              v-for="lvl in DRAIN_LEVELS"
              :key="`d-${lvl}`"
              class="h-[7px] rounded-[3px] transition-colors"
              :class="row.drainCount >= lvl ? '' : 'bg-muted/60'"
              :style="row.drainCount >= lvl ? { backgroundColor: row.fill } : undefined"
            />
          </div>
          <span class="h-3 w-[2px] rounded-full bg-border" />
          <div class="grid grid-cols-3 gap-1">
            <span
              v-for="lvl in RECHARGE_LEVELS"
              :key="`r-${lvl}`"
              class="h-[7px] rounded-[3px] transition-colors"
              :class="row.rechargeCount >= lvl ? '' : 'bg-muted/60'"
              :style="row.rechargeCount >= lvl ? { backgroundColor: row.fill } : undefined"
            />
          </div>
        </div>

        <span
          class="text-right font-mono text-[11.5px] font-semibold tabular-nums"
          :class="
            row.value > 0
              ? 'text-status-success'
              : row.value < 0
                ? 'text-foreground'
                : 'text-muted-foreground'
          "
        >
          {{ row.value > 0 ? `+${row.value}` : row.value }}
        </span>
      </div>
    </div>

    <p v-else class="text-xs text-muted-foreground" data-testid="bipolar-neutral-empty">
      Neutral energy impact (all 0).
    </p>
  </div>
</template>
