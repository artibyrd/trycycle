<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { RouterLink } from 'vue-router';
import {
  DEFAULT_FATIGUE_CONFIG,
  MUSCLE_GROUPS,
  createStatLevels,
  type MuscleGroup,
  type StatLevels,
} from '@trycycle/shared';
import {
  Activity,
  AlertTriangle,
  Bookmark,
  CheckCircle2,
  Clock,
  Flame,
  Moon,
  Sun,
  Target,
} from 'lucide-vue-next';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useDailyLoopStore } from '@/stores/dailyLoop';
import { formatLocalIsoDate, useScheduleStore } from '@/stores/schedule';
import { useSettingsStore } from '@/stores/settings';
import { formatClockMinute } from '@/utils/timeFormat';

const props = withDefaults(
  defineProps<{
    date: string;
    previewStats?: StatLevels | null;
    currentMinute?: number;
    nowIso?: string;
  }>(),
  { previewStats: null, currentMinute: undefined, nowIso: undefined },
);

const emit = defineEmits<{ 'open-morning': []; 'open-evening': [] }>();

const RED_ZONE_WARN_PCT = 30;
const scheduleStore = useScheduleStore();
const dailyLoopStore = useDailyLoopStore();
const settingsStore = useSettingsStore();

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

const todayIso = computed(() => formatLocalIsoDate(new Date(liveNowMs.value)));
const isToday = computed(() => props.date === todayIso.value);
const showCurrentBar = computed(() => isToday.value || props.currentMinute !== undefined);
const resolvedCurrentMinute = computed(() => {
  if (props.currentMinute !== undefined) return props.currentMinute;
  const now = new Date(liveNowMs.value);
  return now.getHours() * 60 + now.getMinutes();
});
const formattedNowTime = computed(() =>
  formatClockMinute(resolvedCurrentMinute.value, settingsStore.use24HourClock),
);
const resolvedNowIso = computed(
  () =>
    props.nowIso ??
    (isToday.value ? new Date(liveNowMs.value).toISOString() : `${props.date}T12:00:00.000Z`),
);

const dailyLog = computed(() => scheduleStore.getDailyLog(props.date));
const daySimulation = computed(() => scheduleStore.daySimulationForDate(props.date));
const currentStats = computed<StatLevels>(() =>
  showCurrentBar.value
    ? dailyLoopStore.currentStatsForDate(props.date, resolvedCurrentMinute.value)
    : (dailyLog.value?.morningStats ?? createStatLevels(100)),
);

const loopTriggers = computed(() => [
  {
    key: 'morning' as const,
    label: 'Morning',
    done: Boolean(dailyLog.value?.morningCheckedIn),
    statusText: dailyLog.value?.morningCheckedIn ? 'Done' : 'Check-in',
    tone: dailyLog.value?.morningCheckedIn
      ? 'border-emerald-500/35 bg-emerald-500/10 text-status-success hover:bg-emerald-500/15'
      : 'border-amber-500/35 bg-amber-500/10 text-amber-200 hover:bg-amber-500/15',
  },
  {
    key: 'evening' as const,
    label: 'Evening',
    done: Boolean(dailyLog.value?.eveningReconciled),
    statusText: dailyLog.value?.eveningReconciled ? 'Done' : 'Wrap-up',
    tone: dailyLog.value?.eveningReconciled
      ? 'border-emerald-500/35 bg-emerald-500/10 text-status-success hover:bg-emerald-500/15'
      : 'border-border bg-secondary/40 text-muted-foreground hover:border-primary/40 hover:text-foreground',
  },
]);

const reserveRows = computed(() =>
  MUSCLE_GROUPS.map((muscle: MuscleGroup) => {
    const current = Math.round(currentStats.value[muscle]);
    const baseline = Math.round(daySimulation.value.endingStats[muscle]);
    const effective =
      props.previewStats !== null ? Math.round(props.previewStats[muscle]) : baseline;
    const delta = props.previewStats !== null ? effective - baseline : 0;
    const swatch = settingsStore.activePalette.muscles[muscle];
    const inRedZone = effective < RED_ZONE_WARN_PCT;
    const currentInRedZone = showCurrentBar.value && current < RED_ZONE_WARN_PCT;
    const clamp = (v: number) => `${Math.max(0, Math.min(100, v))}%`;
    return {
      muscle,
      current,
      effective,
      delta,
      swatch,
      inRedZone,
      currentInRedZone,
      currentBarStyle: {
        width: clamp(current),
        backgroundColor: currentInRedZone ? '#FB7185' : swatch.stroke,
      },
      projectedBarStyle: {
        width: clamp(effective),
        backgroundColor: inRedZone ? '#FB7185' : swatch.fill,
      },
    };
  }),
);

const adherence = computed(() => dailyLoopStore.adherenceForDate(props.date));
const momentum = computed(() => dailyLoopStore.momentumSummary(props.date, resolvedNowIso.value));

const rolling7DayBadge = computed(() => {
  const {
    rolling7DayFixedPct: pct,
    rolling7DayFixedDone: d,
    rolling7DayFixedTotal: t,
  } = adherence.value;
  const variant: 'outline' | 'success' | 'warning' | 'destructive' =
    pct === null ? 'outline' : pct >= 80 ? 'success' : pct >= 50 ? 'warning' : 'destructive';
  const title =
    t > 0
      ? `${d}/${t} fixed anchors completed in last 7 days`
      : 'No fixed anchors logged in last 7 days';
  return { variant, title, label: pct !== null ? `7d Fixed: ${pct}%` : '7d: —' };
});

const flexibleBreakdown = computed(() => [
  { key: 'done', label: `${adherence.value.flexibleDone} done`, variant: 'success' as const },
  {
    key: 'planned',
    label: `${adherence.value.flexiblePlanned} planned`,
    variant: 'secondary' as const,
  },
  {
    key: 'skipped',
    label: `${adherence.value.flexibleSkipped} skipped`,
    variant: 'outline' as const,
  },
]);

const reservesSubtitle = computed(() =>
  showCurrentBar.value
    ? `Now (${formattedNowTime.value}) & projected end-of-day · ${settingsStore.activePalette.label}`
    : `Projected end-of-day (${props.date}) · ${settingsStore.activePalette.label}`,
);

const fixedHitSummary = computed(
  () =>
    `${adherence.value.fixedDone} / ${adherence.value.fixedTotal} hit (${adherence.value.fixedRatePct}%)`,
);

function formatHoursAgo(hours: number): string {
  if (hours < 1) return '<1h ago';
  if (hours < 24) return `${Math.round(hours)}h ago`;
  const days = Math.floor(hours / 24);
  const remH = Math.round(hours % 24);
  return remH > 0 ? `${days}d ${remH}h ago` : `${days}d ago`;
}
</script>

<template>
  <div class="space-y-4" data-testid="rpg-sidebar">
    <Card data-testid="dashboard-rpg-reserves-card">
      <CardHeader class="pb-3">
        <div class="flex items-center justify-between gap-2">
          <CardTitle class="flex items-center gap-2 text-base">
            <Activity class="h-4 w-4 text-primary" />
            5-Muscle RPG Reserves
          </CardTitle>
          <Badge v-if="previewStats !== null" variant="secondary" class="text-[10px]">
            Live preview
          </Badge>
        </div>
        <CardDescription>{{ reservesSubtitle }}</CardDescription>
      </CardHeader>
      <CardContent class="space-y-3">
        <div class="grid grid-cols-2 gap-2">
          <button
            v-for="item in loopTriggers"
            :key="item.key"
            type="button"
            :data-testid="`rpg-${item.key}-status-btn`"
            class="flex items-center justify-between gap-1.5 rounded-lg border px-2.5 py-1.5 text-left text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            :class="item.tone"
            @click="item.key === 'morning' ? emit('open-morning') : emit('open-evening')"
          >
            <span class="inline-flex items-center gap-1.5 truncate">
              <Sun v-if="item.key === 'morning'" class="h-3.5 w-3.5 shrink-0" />
              <Moon v-else class="h-3.5 w-3.5 shrink-0" />
              <span class="truncate">{{ item.label }}</span>
            </span>
            <span
              :data-testid="`rpg-${item.key}-status-badge`"
              class="shrink-0 text-[10px] font-semibold"
              >{{ item.statusText }}</span
            >
          </button>
        </div>
        <div
          v-if="showCurrentBar"
          class="flex items-center justify-between text-[10px] text-muted-foreground px-1"
        >
          <span>Top: Current ({{ formattedNowTime }})</span>
          <span>Bottom: Projected EOD</span>
        </div>
        <div
          v-for="row in reserveRows"
          :key="row.muscle"
          class="space-y-1 rounded-md px-2 py-1.5 transition-colors"
          :class="
            row.inRedZone || row.currentInRedZone ? 'bg-rose-500/10 ring-1 ring-rose-500/40' : ''
          "
        >
          <div class="flex items-center justify-between text-xs gap-2">
            <span class="capitalize font-medium text-foreground flex items-center gap-1.5">
              <span class="h-2 w-2 rounded-full" :style="{ backgroundColor: row.swatch.fill }" />
              {{ row.muscle }}
              <AlertTriangle
                v-if="row.inRedZone"
                class="h-3 w-3 text-status-danger"
                :aria-label="`${row.muscle} red-zone warning`"
              />
            </span>
            <div class="flex items-center gap-1.5 tabular-nums">
              <template v-if="showCurrentBar">
                <span
                  :data-testid="`rpg-current-${row.muscle}`"
                  class="text-[11px] font-medium"
                  :class="row.currentInRedZone ? 'text-status-danger' : 'text-muted-foreground'"
                  >{{ row.current }}%</span
                >
                <span class="text-[10px] text-muted-foreground/70" aria-hidden="true">→</span>
              </template>
              <span
                v-if="row.delta !== 0"
                :data-testid="`dashboard-reserve-delta-${row.muscle}`"
                class="rounded px-1 text-[10px] font-semibold"
                :class="
                  row.delta > 0
                    ? 'bg-emerald-500/15 text-status-success'
                    : 'bg-rose-500/15 text-status-danger'
                "
                >{{ row.delta > 0 ? `+${row.delta}` : row.delta }}%</span
              >
              <span
                :data-testid="`dashboard-reserve-${row.muscle}`"
                class="font-semibold"
                :class="row.inRedZone ? 'text-status-danger' : ''"
                :style="row.inRedZone ? undefined : { color: row.swatch.stroke }"
                >{{ row.effective }}%</span
              >
            </div>
          </div>
          <div class="space-y-1">
            <div
              v-if="showCurrentBar"
              class="h-1.5 w-full rounded-full bg-secondary/80 overflow-hidden"
              :title="`Current ${row.muscle}: ${row.current}%`"
            >
              <div class="h-full rounded-full transition-all" :style="row.currentBarStyle" />
            </div>
            <div
              class="h-2 w-full rounded-full bg-secondary overflow-hidden"
              :title="`Projected end-of-day ${row.muscle}: ${row.effective}%`"
            >
              <div
                class="h-full rounded-full transition-all"
                :class="showCurrentBar ? 'opacity-80' : ''"
                :style="row.projectedBarStyle"
              />
            </div>
          </div>
        </div>
        <p class="pt-0.5 text-[11px] text-muted-foreground">
          Warning below {{ RED_ZONE_WARN_PCT }}% · Burnout red-zone:
          {{ DEFAULT_FATIGUE_CONFIG.redZoneThreshold }}%
        </p>
      </CardContent>
    </Card>

    <Card data-testid="rpg-adherence-card">
      <CardHeader class="pb-3">
        <div class="flex items-center justify-between gap-2">
          <CardTitle class="flex items-center gap-2 text-base">
            <Target class="h-4 w-4 text-primary" />
            Routine Adherence
          </CardTitle>
          <Badge
            :variant="rolling7DayBadge.variant"
            class="text-[11px] tabular-nums"
            data-testid="adherence-7day-badge"
            :title="rolling7DayBadge.title"
          >
            {{ rolling7DayBadge.label }}
          </Badge>
        </div>
        <CardDescription>Fixed anchors vs. flexible slots ({{ date }})</CardDescription>
      </CardHeader>
      <CardContent class="space-y-3">
        <div class="space-y-1.5" data-testid="adherence-fixed-summary">
          <div class="flex items-center justify-between text-xs">
            <span class="font-medium text-foreground">Fixed Anchors</span>
            <span
              v-if="adherence.fixedTotal === 0"
              data-testid="adherence-fixed-empty"
              class="text-muted-foreground"
              >No fixed anchors</span
            >
            <span v-else class="font-semibold tabular-nums text-foreground">{{
              fixedHitSummary
            }}</span>
          </div>
          <div
            v-if="adherence.fixedTotal > 0"
            class="h-2 w-full rounded-full bg-secondary overflow-hidden"
          >
            <div
              class="h-full rounded-full bg-emerald-400 transition-all duration-200"
              :style="{ width: `${adherence.fixedRatePct ?? 0}%` }"
            />
          </div>
          <p v-if="adherence.fixedTotal > 0" class="text-[11px] text-muted-foreground tabular-nums">
            {{ adherence.fixedPlanned }} planned · {{ adherence.fixedSkipped }} skipped
          </p>
        </div>

        <div class="space-y-1.5 border-t border-border/60 pt-2.5" data-testid="adherence-flexible">
          <div class="flex items-center justify-between text-xs">
            <span class="font-medium text-foreground">Flexible Slots</span>
            <span
              v-if="adherence.flexibleTotal === 0"
              data-testid="adherence-flexible-empty"
              class="text-muted-foreground"
              >No flexible slots</span
            >
            <span v-else class="text-[11px] text-muted-foreground tabular-nums"
              >{{ adherence.flexibleTotal }} total</span
            >
          </div>
          <div v-if="adherence.flexibleTotal > 0" class="flex flex-wrap items-center gap-1.5">
            <Badge
              v-for="item in flexibleBreakdown"
              :key="item.key"
              :variant="item.variant"
              class="text-[11px] tabular-nums"
              :data-testid="`adherence-flexible-${item.key}`"
            >
              <CheckCircle2 v-if="item.key === 'done'" class="h-3 w-3" />{{ item.label }}
            </Badge>
          </div>
        </div>
      </CardContent>
    </Card>

    <Card data-testid="rpg-momentum-card">
      <CardHeader class="pb-3">
        <CardTitle class="flex items-center gap-2 text-base">
          <Flame class="h-4 w-4 text-status-warning" />
          Active Project Momentum
        </CardTitle>
        <CardDescription>Warm context-saving tasks &amp; neglected active projects</CardDescription>
      </CardHeader>
      <CardContent class="space-y-4">
        <div class="space-y-2" data-testid="momentum-warm-section">
          <div class="flex items-center justify-between text-xs">
            <span class="font-semibold text-foreground">Warm Tasks</span>
            <span class="text-[11px] text-muted-foreground tabular-nums"
              >{{ momentum.warmTasks.length }} active</span
            >
          </div>
          <p
            v-if="momentum.warmTasks.length === 0"
            data-testid="momentum-warm-empty"
            class="text-xs text-muted-foreground"
          >
            Complete a block on an unfinished task to activate its Context-Saving Bonus.
          </p>
          <ul v-else class="space-y-2">
            <li
              v-for="item in momentum.warmTasks.slice(0, 4)"
              :key="item.task.id"
              :data-testid="`momentum-warm-task-${item.task.id}`"
              class="rounded-lg border border-border/70 bg-background/40 p-2.5 space-y-1.5"
            >
              <div class="flex items-start justify-between gap-2">
                <div class="min-w-0">
                  <div class="flex items-center gap-1.5">
                    <span
                      class="h-2 w-2 shrink-0 rounded-full"
                      :style="{
                        backgroundColor:
                          settingsStore.activePalette.muscles[item.primaryMuscle].fill,
                      }"
                    />
                    <span class="text-xs font-semibold text-foreground truncate">{{
                      item.task.title
                    }}</span>
                  </div>
                  <p class="text-[11px] text-muted-foreground truncate">
                    {{ item.project.title }} · {{ formatHoursAgo(item.hoursSinceWorked) }}
                  </p>
                </div>
                <Badge
                  variant="warning"
                  class="shrink-0 text-[10px] tabular-nums"
                  :data-testid="`momentum-warm-bonus-${item.task.id}`"
                  >Warm +{{ Math.round(item.bonusPoints) }}</Badge
                >
              </div>
              <p
                v-if="item.leftOffNote"
                :data-testid="`momentum-warm-note-${item.task.id}`"
                class="flex items-start gap-1.5 rounded bg-secondary/50 px-2 py-1 text-[11px] text-foreground/90"
              >
                <Bookmark class="h-3 w-3 shrink-0 mt-0.5 text-primary" />
                <span class="break-words">{{ item.leftOffNote }}</span>
              </p>
            </li>
          </ul>
        </div>
        <div
          class="space-y-2 border-t border-border/60 pt-3"
          data-testid="momentum-neglected-section"
        >
          <div class="flex items-center justify-between text-xs">
            <span class="font-semibold text-foreground flex items-center gap-1.5">
              <Clock class="h-3.5 w-3.5 text-muted-foreground" />Neglected Projects (3d+)
            </span>
            <span class="text-[11px] text-muted-foreground tabular-nums">{{
              momentum.neglectedProjects.length
            }}</span>
          </div>
          <p
            v-if="momentum.neglectedProjects.length === 0"
            data-testid="momentum-neglected-empty"
            class="text-xs text-muted-foreground"
          >
            All active projects touched within the last 3 days.
          </p>
          <ul v-else class="space-y-1.5">
            <li
              v-for="item in momentum.neglectedProjects.slice(0, 4)"
              :key="item.project.id"
              :data-testid="`momentum-neglected-project-${item.project.id}`"
            >
              <RouterLink
                to="/projects"
                class="flex items-center justify-between gap-2 rounded-lg border border-border/70 bg-background/40 px-2.5 py-2 text-xs transition-colors hover:border-primary/50 hover:bg-primary/[0.06]"
              >
                <div class="min-w-0">
                  <div class="font-medium text-foreground truncate">{{ item.project.title }}</div>
                  <div class="text-[11px] text-muted-foreground">
                    {{ item.readyTaskCount }} ready · {{ item.openTaskCount }} open
                  </div>
                </div>
                <Badge variant="warning" class="shrink-0 text-[10px] tabular-nums"
                  >{{ item.daysSinceTouched }}d ago</Badge
                >
              </RouterLink>
            </li>
          </ul>
        </div>
      </CardContent>
    </Card>
  </div>
</template>
