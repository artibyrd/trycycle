<script setup lang="ts">
import { computed, inject, onMounted, onUnmounted, ref } from 'vue';
import { routerKey } from 'vue-router';
import {
  MUSCLE_GROUPS,
  MUSCLE_LABELS,
  createStatLevels,
  type MuscleGroup,
  type StatLevels,
} from '@trycycle/shared';
import { AlertTriangle, ArrowRight, HelpCircle } from 'lucide-vue-next';
import { PopoverMenu } from '@/components/ui/popover';
import { useDailyLoopStore } from '@/stores/dailyLoop';
import { formatLocalIsoDate, useScheduleStore } from '@/stores/schedule';
import { useSettingsStore } from '@/stores/settings';

const props = withDefaults(
  defineProps<{
    date: string;
    previewStats?: StatLevels | null;
    highlightedMuscle?: MuscleGroup | null;
    currentMinute?: number;
  }>(),
  {
    previewStats: null,
    highlightedMuscle: null,
    currentMinute: undefined,
  },
);

const emit = defineEmits<{
  'update:highlightedMuscle': [muscle: MuscleGroup | null];
}>();

const RED_ZONE_WARN_PCT = 30;
const router = inject(routerKey, null);
const scheduleStore = useScheduleStore();
const dailyLoopStore = useDailyLoopStore();
const settingsStore = useSettingsStore();

const liveNowMs = ref(Date.now());
const infoOpen = ref(false);
let timer: ReturnType<typeof setInterval> | null = null;
onMounted(() => {
  timer = setInterval(() => {
    liveNowMs.value = Date.now();
  }, 60_000);
});
onUnmounted(() => {
  if (timer !== null) clearInterval(timer);
});

const isToday = computed(() => props.date === formatLocalIsoDate(new Date(liveNowMs.value)));
const showCurrent = computed(() => isToday.value || props.currentMinute !== undefined);
const resolvedCurrentMinute = computed(() => {
  if (props.currentMinute !== undefined) return props.currentMinute;
  const now = new Date(liveNowMs.value);
  return now.getHours() * 60 + now.getMinutes();
});

const dailyLog = computed(() => scheduleStore.getDailyLog(props.date));
const daySimulation = computed(() => scheduleStore.daySimulationForDate(props.date));
const currentStats = computed<StatLevels>(() =>
  showCurrent.value
    ? dailyLoopStore.currentStatsForDate(props.date, resolvedCurrentMinute.value)
    : (dailyLog.value?.morningStats ?? createStatLevels(100)),
);

const cells = computed(() =>
  MUSCLE_GROUPS.map((muscle) => {
    const current = Math.round(currentStats.value[muscle]);
    const baseline = Math.round(daySimulation.value.endingStats[muscle]);
    const effective =
      props.previewStats !== null ? Math.round(props.previewStats[muscle]) : baseline;
    const delta = props.previewStats !== null ? effective - baseline : 0;
    const swatch = settingsStore.activePalette.muscles[muscle];
    const inRedZone = effective < RED_ZONE_WARN_PCT;
    const currentInRedZone = showCurrent.value && current < RED_ZONE_WARN_PCT;
    const fillPct = Math.max(0, Math.min(100, showCurrent.value ? current : effective));
    const tickPct = Math.max(0, Math.min(100, effective));

    return {
      muscle,
      label: MUSCLE_LABELS[muscle],
      current,
      effective,
      delta,
      swatch,
      inRedZone,
      currentInRedZone,
      fillPct,
      tickPct,
      isHighlighted: props.highlightedMuscle === muscle,
    };
  }),
);

function toggleMuscle(muscle: MuscleGroup): void {
  emit('update:highlightedMuscle', props.highlightedMuscle === muscle ? null : muscle);
}

function openHelpGuide(): void {
  infoOpen.value = false;
  if (router) {
    void router.push({ path: '/help', query: { step: '2' } });
  }
}
</script>

<template>
  <section
    aria-label="5-muscle energy reserves"
    data-testid="dashboard-rpg-reserves-card"
    class="w-full max-w-[680px] mx-auto rounded-xl border border-border bg-card px-3 py-2.5 shadow-sm dark:shadow-lg dark:shadow-black/25"
  >
    <div class="grid grid-cols-2 gap-2 sm:grid-cols-5">
      <button
        v-for="cell in cells"
        :key="cell.muscle"
        type="button"
        :aria-pressed="cell.isHighlighted"
        :data-testid="`energy-ribbon-cell-${cell.muscle}`"
        :title="
          showCurrent
            ? `${cell.muscle}: ${cell.current}% now · ${cell.effective}% projected EOD (click to filter)`
            : `${cell.muscle}: ${cell.effective}% projected EOD (click to filter)`
        "
        class="rounded-xl border px-2.5 py-2 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        :class="[
          cell.isHighlighted
            ? 'border-primary/60 bg-primary/10'
            : cell.inRedZone || cell.currentInRedZone
              ? 'border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/15'
              : 'border-transparent hover:border-border hover:bg-accent/50',
        ]"
        @click="toggleMuscle(cell.muscle)"
      >
        <div class="flex items-center justify-between gap-1 text-[11px] mb-1.5">
          <span class="font-medium text-muted-foreground flex items-center gap-1 min-w-0">
            <span
              class="h-1.5 w-1.5 rounded-full shrink-0"
              :style="{ backgroundColor: cell.swatch.fill }"
            />
            <span class="truncate">{{ cell.label }}</span>
            <AlertTriangle
              v-if="cell.inRedZone"
              class="h-3 w-3 text-status-danger shrink-0"
              :aria-label="`${cell.muscle} red-zone warning`"
            />
          </span>

          <span class="inline-flex items-center gap-1 font-mono tabular-nums">
            <span
              v-if="cell.delta !== 0"
              :data-testid="`dashboard-reserve-delta-${cell.muscle}`"
              class="rounded px-1 text-[9px] font-semibold"
              :class="
                cell.delta > 0
                  ? 'bg-emerald-500/15 text-status-success'
                  : 'bg-rose-500/15 text-status-danger'
              "
              >{{ cell.delta > 0 ? `+${cell.delta}` : cell.delta }}%</span
            >
            <span
              :data-testid="`dashboard-reserve-${cell.muscle}`"
              class="font-semibold"
              :class="cell.inRedZone ? 'text-status-danger' : ''"
              :style="cell.inRedZone ? undefined : { color: cell.swatch.stroke }"
              >{{ cell.effective }}%</span
            >
          </span>
        </div>

        <!-- Velodrome Carbon telemetry bar: fill = Now (or EOD), 30% red-zone hairline, crisp tick = Projected EOD -->
        <div class="relative h-2 w-full rounded-[2px] bg-secondary">
          <div
            class="h-full rounded-[2px] transition-all duration-200"
            :style="{
              width: `${cell.fillPct}%`,
              backgroundColor:
                cell.inRedZone || cell.currentInRedZone ? 'var(--status-danger)' : cell.swatch.fill,
            }"
          />
          <span
            class="pointer-events-none absolute -top-0.5 -bottom-0.5 w-px bg-status-danger/65"
            :style="{ left: `${RED_ZONE_WARN_PCT}%` }"
            aria-hidden="true"
          />
          <span
            v-if="showCurrent"
            class="pointer-events-none absolute -top-0.5 -bottom-0.5 w-[2px] -translate-x-px rounded-full bg-foreground"
            :style="{ left: `${cell.tickPct}%` }"
            aria-hidden="true"
          />
        </div>

        <div
          v-if="showCurrent"
          class="mt-1 flex items-center justify-between font-mono text-[10px] text-muted-foreground tabular-nums"
        >
          <span
            ><span :data-testid="`rpg-current-${cell.muscle}`">{{ cell.current }}%</span> now</span
          >
          <span>EOD</span>
        </div>
      </button>
    </div>

    <div
      class="mt-1.5 flex flex-wrap items-center justify-between gap-2 px-1 text-[10px] text-muted-foreground"
    >
      <span v-if="props.previewStats !== null" class="text-primary font-medium">
        Previewing projected end-of-day impact
      </span>
      <span v-else-if="props.highlightedMuscle">
        Filtering by
        <strong class="capitalize text-foreground">{{ props.highlightedMuscle }}</strong>
        ·
        <button
          type="button"
          class="text-primary hover:underline cursor-pointer"
          @click="emit('update:highlightedMuscle', null)"
        >
          Clear
        </button>
      </span>
      <span v-else>
        {{ showCurrent ? 'Bar = Now · Tick = Projected EOD' : 'Projected End-of-Day Reserves' }} ·
        Click muscle to filter
      </span>
      <span class="inline-flex items-center gap-1.5">
        <span>Red zone &lt; {{ RED_ZONE_WARN_PCT }}%</span>
        <PopoverMenu
          v-model:open="infoOpen"
          side="top"
          align="end"
          :side-offset="8"
          aria-label="5-muscle energy reserves guide"
          test-id="energy-info-popover"
          content-class="w-72"
        >
          <template #trigger>
            <button
              type="button"
              title="How energy reserves work"
              aria-label="How 5-muscle energy reserves work"
              data-testid="energy-info-btn"
              class="inline-flex h-4 w-4 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <HelpCircle class="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </template>
          <div class="space-y-2.5 text-xs">
            <p class="font-display text-xs font-bold text-foreground">
              5 Cognitive Muscle Reserves
            </p>
            <ul class="space-y-1.5 text-[11px] text-muted-foreground">
              <li>
                <strong class="text-foreground">Filled bar:</strong> Current reserve right now.
              </li>
              <li>
                <strong class="text-foreground">Vertical tick:</strong> Projected end-of-day reserve
                after all planned blocks.
              </li>
              <li>
                <strong class="text-status-danger">Red zone (&lt; 30%):</strong> Over-drained
                muscles carry fatigue into tomorrow morning’s check-in.
              </li>
              <li>
                <strong class="text-foreground">Click any muscle:</strong> Highlights matching
                blocks on your clock.
              </li>
            </ul>
            <div class="flex justify-end border-t border-border pt-2">
              <button
                type="button"
                data-testid="energy-info-help-link"
                class="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline cursor-pointer"
                @click="openHelpGuide"
              >
                <span>Full guide</span>
                <ArrowRight class="h-3 w-3" aria-hidden="true" />
              </button>
            </div>
          </div>
        </PopoverMenu>
      </span>
    </div>
  </section>
</template>
