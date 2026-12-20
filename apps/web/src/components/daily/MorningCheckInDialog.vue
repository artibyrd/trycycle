<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue';
import {
  DEFAULT_FATIGUE_CONFIG,
  MUSCLE_GROUPS,
  createStatLevels,
  resolveTemplateForDate,
  type DailyLog,
  type MuscleGroup,
  type SmartMorningBaseline,
  type StatLevels,
} from '@trycycle/shared';
import { AlertTriangle, Calendar, Moon, RotateCcw, Sun } from 'lucide-vue-next';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { useDailyLoopStore } from '@/stores/dailyLoop';
import { useScheduleStore } from '@/stores/schedule';
import { useSettingsStore } from '@/stores/settings';
import { useTemplatesStore } from '@/stores/templates';

const props = defineProps<{
  open: boolean;
  date: string;
}>();

const emit = defineEmits<{
  'update:open': [value: boolean];
  completed: [log: DailyLog];
}>();

const dailyLoopStore = useDailyLoopStore();
const scheduleStore = useScheduleStore();
const settingsStore = useSettingsStore();
const templatesStore = useTemplatesStore();

const idPrefix = useId();
const NO_TEMPLATE_OVERRIDE = '__none__';

const morningStats = ref<StatLevels>(createStatLevels(100));
const selectedOverride = ref<string>('');
const stampTemplate = ref<boolean>(true);
const saveSnapshot = ref<boolean>(true);
const saving = ref<boolean>(false);
const submitError = ref<string | null>(null);

const carryover = computed<SmartMorningBaseline>(() =>
  dailyLoopStore.getMorningCarryover(props.date),
);

const existingLog = computed<DailyLog | null>(() => scheduleStore.getDailyLog(props.date));

const existingBlocksCount = computed<number>(() => scheduleStore.blocksForDate(props.date).length);

const weekdayDefaultTemplate = computed(
  () => resolveTemplateForDate(templatesStore.visibleTemplates, null, props.date).template,
);

const effectiveTemplate = computed(() => {
  if (selectedOverride.value === NO_TEMPLATE_OVERRIDE) {
    return null;
  }
  if (selectedOverride.value !== '') {
    return templatesStore.visibleTemplates.find((tpl) => tpl.id === selectedOverride.value) ?? null;
  }
  return weekdayDefaultTemplate.value;
});

function sliderId(muscle: MuscleGroup): string {
  return `${idPrefix}-slider-${muscle}`;
}

function formatSleepDuration(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

function initializeFromState(): void {
  submitError.value = null;
  const log = scheduleStore.getDailyLog(props.date);
  const baseline = dailyLoopStore.getMorningCarryover(props.date);

  morningStats.value = createStatLevels(
    log?.morningCheckedIn ? log.morningStats : baseline.suggestedStats,
  );

  if (log?.isTemplateOverride) {
    selectedOverride.value = log.templateId ?? NO_TEMPLATE_OVERRIDE;
  } else {
    selectedOverride.value = '';
  }

  stampTemplate.value = scheduleStore.blocksForDate(props.date).length === 0;
  saveSnapshot.value = true;
}

watch(
  () => [props.open, props.date] as const,
  ([isOpen]) => {
    if (isOpen) {
      initializeFromState();
    }
  },
  { immediate: true },
);

const carryoverSourceLabel = computed<string>(() => {
  switch (carryover.value.source) {
    case 'yesterday-reconciled':
      return "Carried over from yesterday's Evening Wrap-Up";
    case 'yesterday-simulated':
      return "Estimated from yesterday's scheduled blocks";
    default:
      return 'Fresh baseline (no prior day blocks logged)';
  }
});

const differsFromSuggested = computed<boolean>(() =>
  MUSCLE_GROUPS.some(
    (m) => Math.round(morningStats.value[m]) !== Math.round(carryover.value.suggestedStats[m]),
  ),
);

function resetToSuggested(): void {
  morningStats.value = createStatLevels(carryover.value.suggestedStats);
}

function updateStat(muscle: MuscleGroup, rawValue: number): void {
  const clamped = Math.max(0, Math.min(100, Math.round(rawValue)));
  morningStats.value = {
    ...morningStats.value,
    [muscle]: clamped,
  };
}

async function handleSubmit(): Promise<void> {
  submitError.value = null;
  saving.value = true;
  try {
    const log = existingLog.value;
    let templateOverrideId: string | null | undefined = undefined;
    let clearTemplateOverride = false;

    if (selectedOverride.value === '') {
      if (log?.isTemplateOverride) {
        clearTemplateOverride = true;
      }
    } else if (selectedOverride.value === NO_TEMPLATE_OVERRIDE) {
      templateOverrideId = null;
    } else {
      templateOverrideId = selectedOverride.value;
    }

    const saved = await dailyLoopStore.completeMorningCheckIn({
      dateStr: props.date,
      morningStats: createStatLevels(morningStats.value),
      templateOverrideId,
      clearTemplateOverride,
      stampTemplate: stampTemplate.value,
      saveSnapshot: saveSnapshot.value,
    });

    emit('completed', saved);
    emit('update:open', false);
  } catch (err) {
    submitError.value = err instanceof Error ? err.message : 'Failed to save morning check-in.';
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <Dialog
    :open="props.open"
    title="Morning Check-In"
    :description="`How do you feel starting ${props.date}? Tune your 5 cognitive & physical reserves.`"
    content-class="max-w-xl"
    @update:open="emit('update:open', $event)"
  >
    <form class="space-y-4" data-testid="morning-checkin-dialog" @submit.prevent="handleSubmit">
      <!-- Smart Carryover Context Banner -->
      <div
        data-testid="morning-carryover-banner"
        class="rounded-lg border p-3 text-xs space-y-1.5"
        :class="
          carryover.redZoneCarriedMuscles.length > 0
            ? 'border-amber-500/40 bg-amber-500/10 text-amber-100'
            : 'border-border bg-background/60 text-muted-foreground'
        "
      >
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span class="inline-flex items-center gap-1.5 font-medium text-foreground">
            <Sun class="h-3.5 w-3.5 text-solar-sun" />
            {{ carryoverSourceLabel }}
          </span>
          <Badge variant="outline" class="text-[11px] tabular-nums">
            <Moon class="h-3 w-3" />
            Sleep {{ formatSleepDuration(carryover.sleepMinutes) }}
          </Badge>
        </div>

        <p
          v-if="carryover.redZoneCarriedMuscles.length > 0"
          class="inline-flex items-center gap-1.5 text-amber-200"
        >
          <AlertTriangle class="h-3.5 w-3.5 shrink-0 text-status-warning" />
          <span>
            Red-zone carryover (&lt;{{ DEFAULT_FATIGUE_CONFIG.redZoneThreshold }}% yesterday):
            <strong class="capitalize">{{ carryover.redZoneCarriedMuscles.join(', ') }}</strong>
          </span>
        </p>
      </div>

      <!-- 5-Muscle Sliders -->
      <div class="space-y-3">
        <div class="flex items-center justify-between">
          <span class="text-xs font-medium text-foreground">Starting Reserves (0–100%)</span>
          <Button
            v-if="differsFromSuggested"
            type="button"
            variant="ghost"
            size="sm"
            class="h-7 px-2 text-xs text-muted-foreground"
            data-testid="morning-reset-suggested-btn"
            @click="resetToSuggested"
          >
            <RotateCcw class="h-3 w-3" />
            Reset to suggested
          </Button>
        </div>

        <div class="space-y-2.5">
          <div
            v-for="muscle in MUSCLE_GROUPS"
            :key="muscle"
            class="rounded-lg border border-border bg-background/50 p-2.5 space-y-1.5"
          >
            <div class="flex items-center justify-between gap-2 text-xs">
              <label
                :for="sliderId(muscle)"
                class="inline-flex items-center gap-2 font-medium capitalize text-foreground"
              >
                <span
                  class="h-2.5 w-2.5 rounded-full"
                  :style="{ backgroundColor: settingsStore.activePalette.muscles[muscle].fill }"
                  aria-hidden="true"
                />
                {{ muscle }}
              </label>

              <div class="flex items-center gap-2 tabular-nums">
                <span
                  v-if="carryover.yesterdayEndingStats"
                  class="text-[11px] text-muted-foreground"
                >
                  Yest {{ Math.round(carryover.yesterdayEndingStats[muscle]) }}%
                </span>
                <span
                  class="font-semibold"
                  :class="
                    morningStats[muscle] < DEFAULT_FATIGUE_CONFIG.redZoneThreshold
                      ? 'text-status-danger'
                      : ''
                  "
                  :style="
                    morningStats[muscle] >= DEFAULT_FATIGUE_CONFIG.redZoneThreshold
                      ? { color: settingsStore.activePalette.muscles[muscle].stroke }
                      : undefined
                  "
                >
                  {{ Math.round(morningStats[muscle]) }}%
                </span>
              </div>
            </div>

            <input
              :id="sliderId(muscle)"
              :data-testid="`morning-slider-${muscle}`"
              type="range"
              min="0"
              max="100"
              step="5"
              :value="Math.round(morningStats[muscle])"
              class="w-full h-2 cursor-pointer rounded-lg bg-secondary"
              :style="{ accentColor: settingsStore.activePalette.muscles[muscle].fill }"
              @input="updateStat(muscle, Number(($event.target as HTMLInputElement).value))"
              @change="updateStat(muscle, Number(($event.target as HTMLInputElement).value))"
            />
          </div>
        </div>
      </div>

      <!-- Template Confirmation & Override Row -->
      <div class="rounded-lg border border-border bg-background/50 p-3 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <label
            :for="`${idPrefix}-template-select`"
            class="inline-flex items-center gap-1.5 text-xs font-medium text-foreground"
          >
            <Calendar class="h-3.5 w-3.5 text-primary" />
            Day Template
          </label>
          <Badge :variant="selectedOverride !== '' ? 'warning' : 'secondary'" class="text-[11px]">
            {{
              selectedOverride !== ''
                ? 'Override'
                : weekdayDefaultTemplate
                  ? 'Weekday default'
                  : 'Unassigned'
            }}
          </Badge>
        </div>

        <select
          :id="`${idPrefix}-template-select`"
          v-model="selectedOverride"
          data-testid="morning-template-override-select"
          class="h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <option value="">Weekday default ({{ weekdayDefaultTemplate?.name ?? 'None' }})</option>
          <option :value="NO_TEMPLATE_OVERRIDE">No template (blank day)</option>
          <option v-for="tpl in templatesStore.visibleTemplates" :key="tpl.id" :value="tpl.id">
            {{ tpl.name }} ({{ tpl.slots.length }} slots)
          </option>
        </select>

        <div class="space-y-2 pt-1 text-xs">
          <label class="flex items-start gap-2 cursor-pointer">
            <input
              v-model="stampTemplate"
              type="checkbox"
              data-testid="morning-stamp-checkbox"
              class="mt-0.5 h-4 w-4 rounded border-input accent-primary cursor-pointer"
            />
            <span class="text-foreground">
              Stamp template blocks onto {{ props.date }}
              <span v-if="effectiveTemplate" class="text-muted-foreground">
                ({{ effectiveTemplate.name }} · {{ effectiveTemplate.slots.length }} slots)
              </span>
              <span v-if="existingBlocksCount > 0" class="block text-[11px] text-status-warning">
                Replaces planned blocks on this date (done/skipped blocks stay intact).
              </span>
            </span>
          </label>

          <label class="flex items-start gap-2 cursor-pointer">
            <input
              v-model="saveSnapshot"
              type="checkbox"
              data-testid="morning-snapshot-checkbox"
              class="mt-0.5 h-4 w-4 rounded border-input accent-primary cursor-pointer"
            />
            <span class="text-foreground">
              Save Morning Plan Snapshot
              <span class="text-muted-foreground">
                (enables Morning Plan comparison ring on the Donut Clock)
              </span>
            </span>
          </label>
        </div>
      </div>

      <p v-if="submitError" class="text-xs text-destructive" role="alert">
        {{ submitError }}
      </p>

      <div class="flex items-center justify-end gap-2 pt-2 border-t border-border">
        <Button
          type="button"
          variant="outline"
          size="sm"
          data-testid="morning-cancel-btn"
          @click="emit('update:open', false)"
        >
          Cancel
        </Button>
        <Button type="submit" size="sm" data-testid="morning-submit-btn" :disabled="saving">
          {{ existingLog?.morningCheckedIn ? 'Update Check-In' : 'Start Day' }}
        </Button>
      </div>
    </form>
  </Dialog>
</template>
