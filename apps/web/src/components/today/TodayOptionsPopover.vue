<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  COMPARISON_RING_PRESETS,
  DONUT_LENSES,
  MUSCLE_GROUPS,
  type ComparisonRingPreset,
} from '@trycycle/shared';
import {
  BookmarkCheck,
  Check,
  Layers,
  Moon,
  MoreHorizontal,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Sun,
  Trash2,
  Wand2,
} from 'lucide-vue-next';
import { Button } from '@/components/ui/button';
import { PopoverMenu } from '@/components/ui/popover';
import { useScheduleStore } from '@/stores/schedule';
import { useSettingsStore } from '@/stores/settings';
import { useTemplatesStore } from '@/stores/templates';

const props = withDefaults(
  defineProps<{
    date: string;
    activeComparisonPresets: readonly ComparisonRingPreset[];
    showDailyLoopActions?: boolean;
    showTemplateOverride?: boolean;
  }>(),
  {
    showDailyLoopActions: true,
    showTemplateOverride: true,
  },
);

const emit = defineEmits<{
  'toggle-ring': [preset: ComparisonRingPreset];
  'open-morning': [];
  'open-evening': [];
  'open-plan': [mode: 'auto-fill' | 'replan'];
  'day-cleared': [];
}>();

const scheduleStore = useScheduleStore();
const settingsStore = useSettingsStore();
const templatesStore = useTemplatesStore();

const popoverOpen = ref(false);
const snapshotSavedAt = ref<string | null>(null);
const confirmClearDay = ref(false);
const clearingDay = ref(false);
const stamping = ref(false);

watch(
  () => props.date,
  () => {
    confirmClearDay.value = false;
    snapshotSavedAt.value = null;
  },
);

watch(popoverOpen, (isOpen) => {
  if (!isOpen) confirmClearDay.value = false;
});

const dayBlocks = computed(() => scheduleStore.blocksForDate(props.date));
const dailyLog = computed(() => scheduleStore.getDailyLog(props.date));
const resolvedTemplate = computed(() => scheduleStore.resolvedTemplateForDate(props.date));

const overrideSelectValue = computed(() => {
  if (resolvedTemplate.value.source !== 'override') {
    return '__default__';
  }
  return resolvedTemplate.value.template?.id ?? '__none__';
});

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
      { label: 'Blocked', fill: pal.blocked.fill, round: false },
    );
  }
  return items;
});

async function handleSaveMorningPlan(): Promise<void> {
  await scheduleStore.saveMorningPlanSnapshot(props.date);
  snapshotSavedAt.value = props.date;
}

async function handleClearDay(): Promise<void> {
  if (!confirmClearDay.value) {
    confirmClearDay.value = true;
    return;
  }
  clearingDay.value = true;
  try {
    await scheduleStore.clearDay(props.date);
    snapshotSavedAt.value = null;
    emit('day-cleared');
    popoverOpen.value = false;
  } finally {
    clearingDay.value = false;
    confirmClearDay.value = false;
  }
}

async function handleOverrideChange(event: Event): Promise<void> {
  const val = (event.target as HTMLSelectElement).value;
  if (val === '__default__') {
    await scheduleStore.clearDateTemplateOverride(props.date);
    return;
  }
  if (val === '__none__' || val === '') {
    await scheduleStore.setDateTemplateOverride(props.date, null);
    return;
  }
  await scheduleStore.setDateTemplateOverride(props.date, val);
}

async function handleQuickStamp(): Promise<void> {
  if (!resolvedTemplate.value.template) return;
  stamping.value = true;
  try {
    await scheduleStore.stampTemplateForDate(props.date);
    popoverOpen.value = false;
  } finally {
    stamping.value = false;
  }
}

function triggerAndClose(action: () => void): void {
  popoverOpen.value = false;
  action();
}
</script>

<template>
  <PopoverMenu
    v-model:open="popoverOpen"
    align="end"
    side="bottom"
    aria-label="Display and day options"
    test-id="day-options-popover"
    content-class="w-80 max-h-[82vh] overflow-y-auto space-y-3.5"
  >
    <template #trigger>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        class="h-8 w-8 shrink-0"
        title="Display, rings, template & day actions"
        aria-label="Display and day options"
        data-testid="day-options-trigger-btn"
      >
        <MoreHorizontal class="h-4 w-4" />
      </Button>
    </template>

    <!-- Visual Lens -->
    <div class="space-y-1.5">
      <div class="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        Visual Lens
      </div>
      <div
        class="grid grid-cols-3 gap-1 rounded-lg border border-border bg-background/60 p-0.5"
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
          class="rounded-md px-2 py-1 text-xs font-medium transition-colors cursor-pointer"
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
    </div>

    <!-- Comparison Rings (0..3) -->
    <div class="space-y-1.5 border-t border-border/60 pt-3">
      <div
        class="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
      >
        <span class="inline-flex items-center gap-1">
          <Layers class="h-3 w-3" />
          Comparison Rings
        </span>
        <span class="tabular-nums">{{ props.activeComparisonPresets.length }}/3</span>
      </div>
      <div class="flex flex-wrap gap-1.5" role="group" aria-label="Comparison rings">
        <button
          v-for="preset in COMPARISON_RING_PRESETS"
          :key="preset.id"
          type="button"
          :data-testid="`ring-toggle-${preset.id}`"
          :aria-pressed="props.activeComparisonPresets.includes(preset.id)"
          :disabled="
            !props.activeComparisonPresets.includes(preset.id) &&
            props.activeComparisonPresets.length >= 3
          "
          class="rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          :class="
            props.activeComparisonPresets.includes(preset.id)
              ? 'border-primary bg-primary/15 text-foreground'
              : 'border-border bg-background/50 text-muted-foreground hover:text-foreground'
          "
          @click="emit('toggle-ring', preset.id)"
        >
          {{ preset.shortLabel }}
        </button>
      </div>
    </div>

    <!-- Daily Loop Shortcuts -->
    <div v-if="props.showDailyLoopActions" class="space-y-1.5 border-t border-border/60 pt-3">
      <div class="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        Daily Loop
      </div>
      <div class="grid grid-cols-2 gap-1.5">
        <Button
          type="button"
          size="sm"
          variant="outline"
          class="h-8 justify-start text-xs"
          data-testid="dashboard-morning-checkin-btn"
          @click="triggerAndClose(() => emit('open-morning'))"
        >
          <Check v-if="dailyLog?.morningCheckedIn" class="h-3.5 w-3.5 text-status-success" />
          <Sun v-else class="h-3.5 w-3.5" />
          Morning
        </Button>

        <Button
          type="button"
          size="sm"
          variant="outline"
          class="h-8 justify-start text-xs"
          data-testid="dashboard-evening-wrapup-btn"
          @click="triggerAndClose(() => emit('open-evening'))"
        >
          <Check v-if="dailyLog?.eveningReconciled" class="h-3.5 w-3.5 text-status-success" />
          <Moon v-else class="h-3.5 w-3.5" />
          Evening
        </Button>

        <Button
          type="button"
          size="sm"
          variant="secondary"
          class="h-8 justify-start text-xs"
          data-testid="dashboard-autofill-btn"
          @click="triggerAndClose(() => emit('open-plan', 'auto-fill'))"
        >
          <Wand2 class="h-3.5 w-3.5" />
          Auto-Fill
        </Button>

        <Button
          type="button"
          size="sm"
          variant="outline"
          class="h-8 justify-start text-xs"
          data-testid="dashboard-resuggest-btn"
          @click="triggerAndClose(() => emit('open-plan', 'replan'))"
        >
          <RefreshCw class="h-3.5 w-3.5" />
          Re-Suggest
        </Button>
      </div>
    </div>

    <!-- Quick Day Template Override -->
    <div v-if="props.showTemplateOverride" class="space-y-2 border-t border-border/60 pt-3">
      <div class="flex items-center justify-between">
        <span class="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Day Template
        </span>
        <span class="text-[11px] text-muted-foreground truncate max-w-[160px]">
          {{ resolvedTemplate.template?.name ?? 'None' }}
        </span>
      </div>
      <div class="flex items-center gap-1.5">
        <select
          aria-label="Override template for selected day"
          data-testid="options-override-select"
          :value="overrideSelectValue"
          class="h-8 w-full rounded-md border border-border bg-background px-2 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          @change="handleOverrideChange"
        >
          <option value="__default__" :disabled="resolvedTemplate.source !== 'override'">
            {{
              resolvedTemplate.source === 'override'
                ? 'Revert to weekday default'
                : 'Quick override...'
            }}
          </option>
          <option value="__none__">No template (override empty)</option>
          <option v-for="tpl in templatesStore.visibleTemplates" :key="tpl.id" :value="tpl.id">
            {{ tpl.name }}
          </option>
        </select>

        <Button
          v-if="resolvedTemplate.source === 'override'"
          type="button"
          variant="outline"
          size="icon"
          class="h-8 w-8 shrink-0"
          title="Reset to weekday default"
          data-testid="options-reset-override-btn"
          @click="scheduleStore.clearDateTemplateOverride(props.date)"
        >
          <RotateCcw class="h-3.5 w-3.5" />
        </Button>
      </div>
      <Button
        v-if="resolvedTemplate.template"
        type="button"
        size="sm"
        variant="secondary"
        class="w-full h-8 text-xs"
        :disabled="stamping"
        data-testid="options-stamp-template-btn"
        @click="handleQuickStamp"
      >
        <Sparkles class="h-3.5 w-3.5" />
        Stamp {{ resolvedTemplate.template.name }}
      </Button>
    </div>

    <!-- Day Snapshot & Clear -->
    <div class="flex flex-col gap-1.5 border-t border-border/60 pt-3">
      <Button
        type="button"
        variant="outline"
        size="sm"
        class="h-8 justify-start text-xs"
        data-testid="save-morning-plan-btn"
        :disabled="dayBlocks.length === 0"
        @click="handleSaveMorningPlan"
      >
        <BookmarkCheck class="h-3.5 w-3.5" />
        {{ snapshotSavedAt === props.date ? 'Morning Plan Saved' : 'Save Morning Plan Snapshot' }}
      </Button>

      <Button
        v-if="dayBlocks.length > 0"
        type="button"
        :variant="confirmClearDay ? 'destructive' : 'ghost'"
        size="sm"
        class="h-8 justify-start text-xs"
        :class="
          confirmClearDay
            ? ''
            : 'text-status-danger hover:bg-destructive/15 hover:text-status-danger'
        "
        data-testid="clock-clear-day-btn"
        :disabled="clearingDay"
        @click="handleClearDay"
      >
        <Trash2 class="h-3.5 w-3.5" />
        {{ confirmClearDay ? 'Confirm Clear Day' : 'Clear Day' }}
      </Button>
    </div>

    <!-- Compact Legend -->
    <div
      class="space-y-1.5 border-t border-border/60 pt-2.5 text-[11px] text-muted-foreground"
      data-testid="donut-lens-legend"
    >
      <div class="flex flex-wrap items-center gap-2">
        <span
          v-for="item in legendItems"
          :key="item.label"
          class="inline-flex items-center gap-1 capitalize"
        >
          <span
            class="h-2 w-2"
            :class="item.round ? 'rounded-full' : 'rounded-xs'"
            :style="{ backgroundColor: item.fill }"
          />
          {{ item.label }}
        </span>
      </div>
      <div class="text-[10px]">Solid = Fixed · Dashed = Flexible · Hatched = Blocked</div>
    </div>
  </PopoverMenu>
</template>
