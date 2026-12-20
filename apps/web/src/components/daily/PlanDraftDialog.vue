<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue';
import {
  DEFAULT_FATIGUE_CONFIG,
  MUSCLE_GROUPS,
  MUSCLE_LABELS,
  MUSCLE_SHORT_LABELS,
  blocksOverlap,
  createStatLevels,
  durationMinutes,
  simulateDayStats,
  type AutoFillResult,
  type ProposedBlock,
  type ReplanResult,
  type StatLevels,
  type TimeBlock,
} from '@trycycle/shared';
import { AlertTriangle, Clock, Heart, RefreshCw, Sparkles, Wand2 } from 'lucide-vue-next';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { useDailyLoopStore } from '@/stores/dailyLoop';
import { formatLocalIsoDate, useScheduleStore } from '@/stores/schedule';
import { useSettingsStore } from '@/stores/settings';
import { formatClockMinute } from '@/utils/timeFormat';

const props = defineProps<{
  open: boolean;
  date: string;
  mode: 'auto-fill' | 'replan';
  initialCurrentMinute?: number;
}>();

const emit = defineEmits<{
  'update:open': [value: boolean];
  applied: [blocks: TimeBlock[]];
}>();

const dailyLoopStore = useDailyLoopStore();
const scheduleStore = useScheduleStore();
const settingsStore = useSettingsStore();

const idPrefix = useId();
const MINUTE_STEPS = Array.from({ length: 96 }, (_, i) => i * 15);

const anchorMinute = ref<number>(540);
const includeFlexible = ref<boolean>(false);
const draftNowIso = ref<string>(new Date().toISOString());
const checkedDraftIds = ref<Set<string>>(new Set());
const saving = ref<boolean>(false);
const submitError = ref<string | null>(null);

function roundUpQuarterHour(minute: number): number {
  const clamped = Math.max(0, Math.min(1425, Math.round(minute)));
  return Math.min(1425, Math.ceil(clamped / 15) * 15);
}

const minAnchorMinute = computed<number>(() => {
  if (props.initialCurrentMinute !== undefined) {
    return roundUpQuarterHour(props.initialCurrentMinute);
  }
  if (props.date === formatLocalIsoDate()) {
    const now = new Date();
    return roundUpQuarterHour(now.getHours() * 60 + now.getMinutes());
  }
  return 0;
});

function resolveInitialAnchor(): number {
  if (props.initialCurrentMinute !== undefined) {
    return roundUpQuarterHour(props.initialCurrentMinute);
  }
  const now = new Date();
  return roundUpQuarterHour(now.getHours() * 60 + now.getMinutes());
}

const anchorOptions = computed(() =>
  MINUTE_STEPS.filter((mins) => mins >= minAnchorMinute.value).map((mins) => ({
    value: mins,
    label: formatClockMinute(mins, settingsStore.use24HourClock),
  })),
);

function formatClock(minute: number): string {
  return formatClockMinute(minute, settingsStore.use24HourClock);
}

function formatDuration(start: number, end: number): string {
  const mins = durationMinutes(start, end);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

function isRestorative(proposal: ProposedBlock): boolean {
  return MUSCLE_GROUPS.some((m) => proposal.statProfile[m] > 0);
}

watch(
  () => [props.open, props.date, props.mode, props.initialCurrentMinute] as const,
  ([isOpen]) => {
    if (!isOpen) return;
    submitError.value = null;
    draftNowIso.value = new Date().toISOString();
    anchorMinute.value = resolveInitialAnchor();
    includeFlexible.value = false;
  },
  { immediate: true },
);

const draftResult = computed<AutoFillResult | ReplanResult | null>(() => {
  if (!props.open) return null;
  if (props.mode === 'replan') {
    return dailyLoopStore.previewReplanRestOfDay(
      props.date,
      anchorMinute.value,
      includeFlexible.value,
      draftNowIso.value,
    );
  }
  return dailyLoopStore.previewAutoFill(props.date, draftNowIso.value);
});

const replanResult = computed<ReplanResult | null>(() =>
  props.mode === 'replan' && draftResult.value ? (draftResult.value as ReplanResult) : null,
);

const proposals = computed<ProposedBlock[]>(() => draftResult.value?.proposals ?? []);

watch(
  proposals,
  (nextProposals) => {
    checkedDraftIds.value = new Set(nextProposals.map((p) => p.draftId));
  },
  { immediate: true },
);

function toggleProposal(draftId: string): void {
  const next = new Set(checkedDraftIds.value);
  if (next.has(draftId)) {
    next.delete(draftId);
  } else {
    next.add(draftId);
  }
  checkedDraftIds.value = next;
}

const checkedProposals = computed<ProposedBlock[]>(() =>
  proposals.value.filter((p) => checkedDraftIds.value.has(p.draftId)),
);

const candidateReplacedBlocks = computed<TimeBlock[]>(() => {
  const ids = replanResult.value?.replacedBlockIds ?? [];
  if (ids.length === 0) return [];
  const idSet = new Set(ids);
  return scheduleStore.blocksForDate(props.date).filter((b) => idSet.has(b.id));
});

const replacedBlocks = computed<TimeBlock[]>(() => {
  if (candidateReplacedBlocks.value.length === 0 || checkedProposals.value.length === 0) {
    return [];
  }
  return candidateReplacedBlocks.value.filter((blk) =>
    checkedProposals.value.some((p) => blocksOverlap(blk, p)),
  );
});

const replacedBlockIds = computed<string[]>(() => replacedBlocks.value.map((b) => b.id));

const keptBlocksForSim = computed<TimeBlock[]>(() => {
  if (replanResult.value) {
    const effectiveReplacedSet = new Set(replacedBlockIds.value);
    const preservedFlexible = candidateReplacedBlocks.value.filter(
      (b) => !effectiveReplacedSet.has(b.id),
    );
    return [...replanResult.value.keptBlocks, ...preservedFlexible];
  }
  return scheduleStore
    .blocksForDate(props.date)
    .filter((b) => b.deletedAt === null && b.status !== 'skipped');
});

const baselineEndStats = computed<StatLevels>(
  () =>
    draftResult.value?.baselineEndStats ??
    scheduleStore.daySimulationForDate(props.date).endingStats,
);

const liveProjectedEndStats = computed<StatLevels>(() => {
  const log = scheduleStore.getDailyLog(props.date);
  const morningStats = log?.morningStats ?? createStatLevels(100);
  const syntheticChecked: TimeBlock[] = checkedProposals.value.map((p) => ({
    id: p.draftId,
    date: p.date,
    label: p.label,
    role: p.role,
    strictness: p.strictness,
    startMinute: p.startMinute,
    endMinute: p.endMinute,
    status: 'planned',
    taskId: p.taskId,
    projectId: p.projectId,
    statProfile: { ...p.statProfile },
    updatedAt: draftNowIso.value,
    deletedAt: null,
  }));
  return simulateDayStats(morningStats, [...keptBlocksForSim.value, ...syntheticChecked])
    .endingStats;
});

const canApply = computed<boolean>(() => !saving.value && checkedProposals.value.length > 0);

const dialogTitle = computed<string>(() =>
  props.mode === 'replan' ? 'Re-Suggest Rest of Day' : 'Auto-Fill Open Slots',
);

const dialogDescription = computed<string>(() =>
  props.mode === 'replan'
    ? `Re-rank remaining time after ${formatClock(anchorMinute.value)} on ${props.date}. Fixed, done, and elapsed blocks stay locked.`
    : `Preview ranked S/M/L task chunks across open gaps on ${props.date}. Nothing is written until you apply.`,
);

async function handleApply(): Promise<void> {
  if (!canApply.value) return;
  submitError.value = null;
  saving.value = true;
  try {
    const created = await dailyLoopStore.applyDraftPlan({
      dateStr: props.date,
      proposals: checkedProposals.value,
      replacedBlockIds: replacedBlockIds.value,
    });
    emit('applied', created);
    emit('update:open', false);
  } catch (err) {
    submitError.value = err instanceof Error ? err.message : 'Failed to apply draft plan.';
  } finally {
    saving.value = false;
  }
}

function handleCancel(): void {
  emit('update:open', false);
}
</script>

<template>
  <Dialog
    :open="props.open"
    :title="dialogTitle"
    :description="dialogDescription"
    content-class="max-w-2xl"
    @update:open="emit('update:open', $event)"
  >
    <div class="space-y-4" data-testid="plan-draft-dialog">
      <!-- Replan Controls -->
      <div
        v-if="props.mode === 'replan'"
        class="rounded-lg border border-border bg-background/60 p-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
      >
        <div class="flex items-center gap-2">
          <label
            :for="`${idPrefix}-anchor`"
            class="inline-flex items-center gap-1.5 text-xs font-medium text-foreground whitespace-nowrap"
          >
            <Clock class="h-3.5 w-3.5 text-primary" />
            Replan from
          </label>
          <select
            :id="`${idPrefix}-anchor`"
            v-model.number="anchorMinute"
            data-testid="replan-anchor-select"
            class="h-8 rounded-md border border-input bg-background px-2.5 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option v-for="opt in anchorOptions" :key="opt.value" :value="opt.value">
              {{ opt.label }}
            </option>
          </select>
        </div>

        <label class="inline-flex items-center gap-2 text-xs text-foreground cursor-pointer">
          <input
            v-model="includeFlexible"
            type="checkbox"
            data-testid="replan-include-flexible-toggle"
            class="h-4 w-4 rounded border-input accent-primary cursor-pointer"
          />
          <span>Include planned flexible blocks</span>
        </label>
      </div>

      <!-- Live Before vs. After Projected End-of-Day Health Bars -->
      <div
        class="rounded-lg border border-border bg-background/60 p-3 space-y-2"
        data-testid="plan-projected-stats"
      >
        <div class="flex items-center justify-between text-xs">
          <span class="font-medium text-foreground">
            Projected End-of-Day Reserves (Before → After)
          </span>
          <span class="text-muted-foreground tabular-nums">
            {{ checkedProposals.length }} of {{ proposals.length }} selected
          </span>
        </div>

        <div class="grid gap-2 sm:grid-cols-5">
          <div v-for="muscle in MUSCLE_GROUPS" :key="muscle" class="space-y-1">
            <div class="flex items-center justify-between text-[11px]">
              <span :title="MUSCLE_LABELS[muscle]" class="text-muted-foreground">{{
                MUSCLE_SHORT_LABELS[muscle]
              }}</span>
              <span
                :data-testid="`plan-projected-stat-${muscle}`"
                class="font-semibold tabular-nums"
                :class="
                  liveProjectedEndStats[muscle] < DEFAULT_FATIGUE_CONFIG.redZoneThreshold
                    ? 'text-status-danger'
                    : ''
                "
                :style="
                  liveProjectedEndStats[muscle] >= DEFAULT_FATIGUE_CONFIG.redZoneThreshold
                    ? { color: settingsStore.activePalette.muscles[muscle].stroke }
                    : undefined
                "
              >
                {{ Math.round(liveProjectedEndStats[muscle]) }}%
              </span>
            </div>

            <div class="relative h-2 w-full rounded-full bg-secondary overflow-hidden">
              <div
                class="h-full rounded-full transition-all"
                :style="{
                  width: `${Math.round(liveProjectedEndStats[muscle])}%`,
                  backgroundColor: settingsStore.activePalette.muscles[muscle].fill,
                }"
              />
              <div
                class="absolute top-0 bottom-0 w-0.5 bg-foreground/70"
                :style="{ left: `${Math.round(baselineEndStats[muscle])}%` }"
                :title="`Before: ${Math.round(baselineEndStats[muscle])}%`"
              />
            </div>

            <div class="flex items-center justify-between text-[10px] tabular-nums">
              <span class="text-muted-foreground">{{ Math.round(baselineEndStats[muscle]) }}%</span>
              <span
                :class="
                  Math.round(liveProjectedEndStats[muscle] - baselineEndStats[muscle]) > 0
                    ? 'text-status-success'
                    : liveProjectedEndStats[muscle] < DEFAULT_FATIGUE_CONFIG.redZoneThreshold
                      ? 'text-status-danger font-medium'
                      : 'text-muted-foreground'
                "
              >
                <template
                  v-if="Math.round(liveProjectedEndStats[muscle] - baselineEndStats[muscle]) !== 0"
                >
                  {{
                    Math.round(liveProjectedEndStats[muscle] - baselineEndStats[muscle]) > 0
                      ? '+'
                      : ''
                  }}{{ Math.round(liveProjectedEndStats[muscle] - baselineEndStats[muscle]) }}
                </template>
                <template v-else>±0</template>
              </span>
            </div>
          </div>
        </div>
      </div>

      <!-- Replaced Flexible Blocks Notice -->
      <div
        v-if="replacedBlocks.length > 0"
        data-testid="plan-replaced-blocks-banner"
        class="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-100 space-y-1"
      >
        <div class="inline-flex items-center gap-1.5 font-medium text-amber-200">
          <RefreshCw class="h-3.5 w-3.5 text-status-warning" />
          Replacing {{ replacedBlocks.length }} planned flexible
          {{ replacedBlocks.length === 1 ? 'block' : 'blocks' }}
        </div>
        <ul class="space-y-0.5 text-[11px] text-amber-200/80">
          <li v-for="blk in replacedBlocks" :key="blk.id">
            {{ formatClock(blk.startMinute) }} – {{ formatClock(blk.endMinute) }} · {{ blk.label }}
          </li>
        </ul>
      </div>

      <!-- Proposed Blocks List -->
      <div v-if="proposals.length > 0" class="space-y-2 max-h-72 overflow-y-auto pr-1">
        <label
          v-for="item in proposals"
          :key="item.draftId"
          class="flex items-start gap-3 rounded-lg border p-3 transition-colors cursor-pointer"
          :class="
            checkedDraftIds.has(item.draftId)
              ? 'border-primary/60 bg-primary/5'
              : 'border-border bg-card/60 opacity-65'
          "
        >
          <input
            type="checkbox"
            :data-testid="`plan-proposal-checkbox-${item.draftId}`"
            :checked="checkedDraftIds.has(item.draftId)"
            class="mt-0.5 h-4 w-4 rounded border-input accent-primary cursor-pointer"
            @change="toggleProposal(item.draftId)"
          />

          <div class="min-w-0 flex-1 space-y-1">
            <div class="flex flex-wrap items-center gap-1.5">
              <span class="font-mono text-xs font-semibold text-foreground tabular-nums">
                {{ formatClock(item.startMinute) }} – {{ formatClock(item.endMinute) }}
              </span>
              <span class="text-[11px] text-muted-foreground tabular-nums">
                ({{ formatDuration(item.startMinute, item.endMinute) }})
              </span>
              <span class="text-sm font-medium text-foreground truncate">{{ item.label }}</span>
              <Badge variant="outline" class="text-[10px]">{{ item.taskSize }}</Badge>
              <Badge variant="secondary" class="text-[10px]">{{ item.projectTitle }}</Badge>
            </div>

            <div class="flex flex-wrap items-center gap-2 text-[11px]">
              <span class="text-muted-foreground tabular-nums">
                Score {{ Math.round(item.score) }}
              </span>
              <span
                v-if="item.breakdown.contextSavingBonus > 0"
                class="inline-flex items-center gap-1 text-status-success"
              >
                <Sparkles class="h-3 w-3" />
                Warm +{{ Math.round(item.breakdown.contextSavingBonus) }}
              </span>
              <span
                v-if="item.contextSwitchedMuscles.length > 0"
                class="inline-flex items-center gap-1 text-status-warning"
              >
                <AlertTriangle class="h-3 w-3" />
                Switch Warning: {{ item.contextSwitchedMuscles.join(', ') }}
              </span>
              <span v-if="isRestorative(item)" class="inline-flex items-center gap-1 text-teal-300">
                <Heart class="h-3 w-3" />
                Restorative
              </span>
            </div>
          </div>
        </label>
      </div>

      <div
        v-else
        data-testid="plan-draft-empty"
        class="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground"
      >
        <template v-if="props.mode === 'replan'">
          No remaining open windows or eligible tasks after {{ formatClock(anchorMinute) }}.
          <span v-if="!includeFlexible">
            Try enabling “Include planned flexible blocks” above.
          </span>
        </template>
        <template v-else>
          No open gaps or unblocked active-project tasks available to fill on {{ props.date }}.
        </template>
      </div>

      <p v-if="submitError" class="text-xs text-destructive" role="alert">
        {{ submitError }}
      </p>

      <!-- Footer -->
      <div class="flex items-center justify-end gap-2 pt-2 border-t border-border">
        <Button
          type="button"
          variant="outline"
          size="sm"
          data-testid="plan-cancel-btn"
          @click="handleCancel"
        >
          Cancel
        </Button>
        <Button
          type="button"
          size="sm"
          data-testid="plan-apply-btn"
          :disabled="!canApply"
          @click="handleApply"
        >
          <Wand2 class="h-3.5 w-3.5" />
          Apply Plan ({{ checkedProposals.length }})
        </Button>
      </div>
    </div>
  </Dialog>
</template>
