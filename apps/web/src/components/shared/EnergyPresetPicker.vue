<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  ACTIVITY_PRESETS,
  MUSCLE_GROUPS,
  MUSCLE_LABELS,
  MUSCLE_SHORT_LABELS,
  type ActivityPreset,
  type MuscleGroup,
  type StatVector,
} from '@trycycle/shared';
import { SlidersHorizontal } from 'lucide-vue-next';
import MuscleAccentBar from '@/components/shared/MuscleAccentBar.vue';
import StatProfileEditor from '@/components/shared/StatProfileEditor.vue';
import { useSettingsStore } from '@/stores/settings';

const props = withDefaults(
  defineProps<{
    modelValue: StatVector;
    disabled?: boolean;
    presetTestIdPrefix?: string;
    fineTuneTestId?: string;
    editorPanelTestId?: string;
    summaryTestId?: string;
  }>(),
  {
    disabled: false,
    presetTestIdPrefix: 'energy-preset',
    fineTuneTestId: 'toggle-stat-editor-btn',
    editorPanelTestId: 'slot-stat-editor-panel',
    summaryTestId: 'slot-stat-summary',
  },
);

const emit = defineEmits<{
  'update:modelValue': [value: StatVector];
  'preset-selected': [preset: ActivityPreset];
}>();

const settingsStore = useSettingsStore();
const showFineTune = ref(false);

function isPresetActive(preset: ActivityPreset): boolean {
  return MUSCLE_GROUPS.every((muscle) => props.modelValue[muscle] === preset.statProfile[muscle]);
}

const activeSummaryChips = computed(() =>
  MUSCLE_GROUPS.filter((m) => props.modelValue[m] !== 0).map((muscle) => ({
    muscle,
    value: props.modelValue[muscle],
    swatch: settingsStore.activePalette.muscles[muscle],
  })),
);

function selectPreset(preset: ActivityPreset): void {
  if (props.disabled) {
    return;
  }
  const next = { ...preset.statProfile };
  emit('update:modelValue', next);
  emit('preset-selected', { ...preset, statProfile: next });
}

function handleFineTuneUpdate(next: StatVector): void {
  emit('update:modelValue', next);
}

function presetDeltas(preset: ActivityPreset): {
  allFiveEqual: boolean;
  uniformValue: number;
  items: Array<{ muscle: MuscleGroup; value: number; fill: string }>;
} {
  const palette = settingsStore.activePalette;
  const active = MUSCLE_GROUPS.filter((m) => preset.statProfile[m] !== 0);
  const firstVal = active.length > 0 ? preset.statProfile[active[0]!] : 0;
  const allFiveEqual =
    active.length === MUSCLE_GROUPS.length &&
    active.every((m) => preset.statProfile[m] === firstVal);
  return {
    allFiveEqual,
    uniformValue: firstVal,
    items: active.map((muscle) => ({
      muscle,
      value: preset.statProfile[muscle],
      fill: palette.muscles[muscle].fill,
    })),
  };
}

function eqBarStyle(preset: ActivityPreset, muscle: MuscleGroup): Record<string, string> | null {
  const val = preset.statProfile[muscle];
  if (val === 0) {
    return null;
  }
  const heightPx = Math.min(3, Math.abs(val)) * 2.8;
  const fill = settingsStore.activePalette.muscles[muscle].fill;
  return val > 0
    ? { bottom: '50%', height: `${heightPx}px`, backgroundColor: fill }
    : { top: '50%', height: `${heightPx}px`, backgroundColor: fill };
}
</script>

<template>
  <div class="space-y-2.5" data-testid="energy-preset-picker">
    <div class="flex items-center justify-between gap-2">
      <div class="flex min-w-0 flex-wrap items-center gap-1.5">
        <span class="text-xs font-semibold text-foreground">Energy Feel</span>
        <span
          v-if="activeSummaryChips.length === 0"
          class="text-[11px] text-muted-foreground"
          :data-testid="props.summaryTestId"
        >
          · Neutral
        </span>
        <div v-else class="flex flex-wrap items-center gap-1" :data-testid="props.summaryTestId">
          <span
            v-for="chip in activeSummaryChips"
            :key="chip.muscle"
            :title="MUSCLE_LABELS[chip.muscle]"
            class="inline-flex items-center gap-1 rounded-full border px-1.5 py-0 text-[10px] font-medium tabular-nums"
            :style="{
              backgroundColor: chip.swatch.mutedBg,
              borderColor: chip.swatch.fill,
              color: chip.swatch.text,
            }"
          >
            {{ MUSCLE_SHORT_LABELS[chip.muscle] }}
            {{ chip.value > 0 ? `+${chip.value}` : chip.value }}
          </span>
        </div>
      </div>

      <div
        class="inline-flex shrink-0 rounded-lg border border-border bg-surface-inset p-0.5"
        role="tablist"
        aria-label="Energy feel mode"
      >
        <button
          type="button"
          role="tab"
          data-testid="energy-mode-presets-btn"
          :aria-selected="!showFineTune"
          :disabled="props.disabled"
          class="rounded-md px-2 py-0.5 text-[11px] font-semibold transition-colors cursor-pointer disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          :class="
            !showFineTune
              ? 'bg-primary/15 text-primary'
              : 'text-muted-foreground hover:text-foreground'
          "
          @click="showFineTune = false"
        >
          Presets
        </button>
        <button
          type="button"
          role="tab"
          :data-testid="props.fineTuneTestId"
          :aria-selected="showFineTune"
          :disabled="props.disabled"
          class="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold transition-colors cursor-pointer disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          :class="
            showFineTune
              ? 'bg-primary/15 text-primary'
              : 'text-muted-foreground hover:text-foreground'
          "
          @click="showFineTune = true"
        >
          <SlidersHorizontal class="h-3 w-3" aria-hidden="true" />
          <span>Fine-tune</span>
        </button>
      </div>
    </div>

    <!-- Option 2A: 2-Column Telemetry Cards with Proportional Multi-Muscle Stripe & 5-Bar Mini EQ -->
    <div
      v-if="!showFineTune"
      data-testid="energy-presets-grid"
      class="grid grid-cols-2 gap-2"
      role="group"
      aria-label="Activity energy presets"
    >
      <button
        v-for="preset in ACTIVITY_PRESETS"
        :key="preset.id"
        type="button"
        :data-testid="`${props.presetTestIdPrefix}-${preset.id}`"
        :aria-pressed="isPresetActive(preset)"
        :disabled="props.disabled"
        :title="preset.description"
        class="relative flex flex-col gap-1.5 overflow-hidden rounded-lg border px-2.5 pb-2 pt-2.5 text-left transition-colors cursor-pointer disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        :class="
          isPresetActive(preset)
            ? 'border-primary bg-primary/10 text-foreground'
            : 'border-border bg-background/60 text-foreground hover:border-border/90 hover:bg-accent/60'
        "
        @click="selectPreset(preset)"
      >
        <span class="pointer-events-none absolute inset-x-0 top-0">
          <MuscleAccentBar :stat-profile="preset.statProfile" height-class="h-[3px]" />
        </span>

        <div class="flex items-center justify-between gap-2">
          <span class="truncate text-xs font-semibold leading-tight">{{ preset.label }}</span>

          <!-- 5-Bar Mini Equalizer in Canonical Muscle Order -->
          <span
            class="relative inline-flex h-[18px] shrink-0 items-center gap-[2.5px]"
            aria-hidden="true"
          >
            <span class="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-border" />
            <span v-for="muscle in MUSCLE_GROUPS" :key="muscle" class="relative h-[18px] w-[4px]">
              <span
                v-if="eqBarStyle(preset, muscle)"
                class="absolute left-0 w-[4px] rounded-[1.5px]"
                :style="eqBarStyle(preset, muscle) ?? undefined"
              />
            </span>
          </span>
        </div>

        <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10.5px]">
          <template v-if="presetDeltas(preset).allFiveEqual">
            <span class="font-mono font-medium text-status-success">
              All 5
              {{
                presetDeltas(preset).uniformValue > 0
                  ? `+${presetDeltas(preset).uniformValue}`
                  : presetDeltas(preset).uniformValue
              }}/hr
            </span>
          </template>
          <template v-else>
            <span
              v-for="item in presetDeltas(preset).items"
              :key="item.muscle"
              :title="`${MUSCLE_LABELS[item.muscle]} ${item.value > 0 ? `+${item.value}` : item.value}/hr`"
              class="inline-flex items-center gap-1"
            >
              <span
                class="h-1.5 w-1.5 rounded-full"
                :style="{ backgroundColor: item.fill }"
                aria-hidden="true"
              />
              <span
                class="font-mono tabular-nums"
                :class="
                  item.value > 0 ? 'text-status-success font-medium' : 'text-muted-foreground'
                "
              >
                {{ item.value > 0 ? `+${item.value}` : item.value }}
              </span>
            </span>
          </template>
        </div>
      </button>
    </div>

    <div v-else :data-testid="props.editorPanelTestId">
      <StatProfileEditor
        :model-value="props.modelValue"
        :disabled="props.disabled"
        compact
        hide-presets
        @update:model-value="handleFineTuneUpdate"
      />
    </div>
  </div>
</template>
