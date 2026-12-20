<script setup lang="ts">
import { useId } from 'vue';
import {
  ACTIVITY_PRESETS,
  MUSCLE_GROUPS,
  type ActivityPreset,
  type MuscleGroup,
  type StatVector,
} from '@trycycle/shared';
import { useSettingsStore } from '@/stores/settings';
import { cn } from '@/lib/utils';

const props = withDefaults(
  defineProps<{
    modelValue: StatVector;
    disabled?: boolean;
    compact?: boolean;
    hidePresets?: boolean;
  }>(),
  {
    disabled: false,
    compact: false,
    hidePresets: false,
  },
);

const emit = defineEmits<{
  'update:modelValue': [value: StatVector];
  'preset-selected': [preset: ActivityPreset];
}>();

const SCALE_VALUES = [-3, -2, -1, 0, 1, 2, 3] as const;

const settingsStore = useSettingsStore();
const baseId = useId();
const radioButtonRefs = new Map<string, HTMLButtonElement>();

function muscleLabelId(muscle: MuscleGroup): string {
  return `${baseId}-${muscle}`;
}

function setRadioRef(muscle: MuscleGroup, val: number, el: unknown): void {
  const key = `${muscle}:${val}`;
  if (el instanceof HTMLButtonElement) {
    radioButtonRefs.set(key, el);
  } else {
    radioButtonRefs.delete(key);
  }
}

function formatScaleValue(val: number): string {
  return val > 0 ? `+${val}` : String(val);
}

function isPresetActive(preset: ActivityPreset): boolean {
  return MUSCLE_GROUPS.every((muscle) => props.modelValue[muscle] === preset.statProfile[muscle]);
}

function selectPreset(preset: ActivityPreset): void {
  if (props.disabled) {
    return;
  }
  emit('update:modelValue', { ...preset.statProfile });
  emit('preset-selected', {
    ...preset,
    statProfile: { ...preset.statProfile },
  });
}

function setMuscleValue(muscle: MuscleGroup, value: number): void {
  if (props.disabled) {
    return;
  }
  const clamped = Math.max(-3, Math.min(3, value));
  emit('update:modelValue', {
    ...props.modelValue,
    [muscle]: clamped === 0 ? 0 : clamped,
  });
}

function getRadioTabIndex(muscle: MuscleGroup, val: number): number {
  const current = props.modelValue[muscle];
  if (current === val) {
    return 0;
  }
  const hasExactMatch = SCALE_VALUES.some((candidate) => candidate === current);
  if (!hasExactMatch && val === 0) {
    return 0;
  }
  return -1;
}

function handleRadioKeydown(event: KeyboardEvent, muscle: MuscleGroup, currentVal: number): void {
  if (props.disabled) {
    return;
  }

  let nextVal: number | null = null;
  if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
    nextVal = Math.max(-3, currentVal - 1);
  } else if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
    nextVal = Math.min(3, currentVal + 1);
  } else if (event.key === 'Home') {
    nextVal = -3;
  } else if (event.key === 'End') {
    nextVal = 3;
  }

  if (nextVal === null) {
    return;
  }

  event.preventDefault();
  if (nextVal !== currentVal) {
    setMuscleValue(muscle, nextVal);
  }
  radioButtonRefs.get(`${muscle}:${nextVal}`)?.focus();
}

function radioStyle(muscle: MuscleGroup, val: number): Record<string, string> | undefined {
  if (props.modelValue[muscle] !== val) {
    return undefined;
  }
  const swatch = settingsStore.activePalette.muscles[muscle];
  return {
    backgroundColor: swatch.mutedBg,
    borderColor: swatch.stroke,
    color: swatch.text,
  };
}
</script>

<template>
  <div :class="cn('space-y-3', props.compact ? 'space-y-2' : 'space-y-3')">
    <div v-if="!props.hidePresets" class="space-y-1.5">
      <div class="text-xs font-medium text-muted-foreground">Activity Presets</div>
      <div class="flex flex-wrap gap-1.5">
        <button
          v-for="preset in ACTIVITY_PRESETS"
          :key="preset.id"
          type="button"
          :disabled="props.disabled"
          :title="preset.description"
          :class="
            cn(
              'rounded-full border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              isPresetActive(preset)
                ? 'border-primary bg-primary/15 text-primary'
                : 'border-border bg-background/60 text-muted-foreground hover:bg-accent hover:text-accent-foreground',
            )
          "
          @click="selectPreset(preset)"
        >
          {{ preset.label }}
        </button>
      </div>
    </div>

    <div
      :class="
        cn(
          'rounded-lg border border-border bg-background/40',
          props.compact ? 'space-y-1.5 p-2.5' : 'space-y-2.5 p-3',
        )
      "
    >
      <div
        v-for="muscle in MUSCLE_GROUPS"
        :key="muscle"
        class="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between"
      >
        <div class="flex items-center gap-2 min-w-[115px]">
          <span
            class="h-2.5 w-2.5 shrink-0 rounded-full"
            :style="{ backgroundColor: settingsStore.activePalette.muscles[muscle].fill }"
          />
          <span :id="muscleLabelId(muscle)" class="text-xs font-medium capitalize text-foreground">
            {{ muscle }}
          </span>
          <span
            class="ml-auto sm:ml-1 font-mono text-[11px]"
            :style="{ color: settingsStore.activePalette.muscles[muscle].stroke }"
          >
            {{ formatScaleValue(props.modelValue[muscle]) }}
          </span>
        </div>

        <div
          role="radiogroup"
          :aria-labelledby="muscleLabelId(muscle)"
          class="grid grid-cols-7 gap-1"
        >
          <button
            v-for="val in SCALE_VALUES"
            :key="val"
            :ref="(el) => setRadioRef(muscle, val, el)"
            type="button"
            role="radio"
            :aria-checked="props.modelValue[muscle] === val"
            :aria-label="`${muscle} ${formatScaleValue(val)}`"
            :tabindex="getRadioTabIndex(muscle, val)"
            :disabled="props.disabled"
            :style="radioStyle(muscle, val)"
            :class="
              cn(
                'h-7 min-w-[2rem] rounded-md border text-[11px] font-mono font-medium transition-colors cursor-pointer disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                props.modelValue[muscle] === val
                  ? 'font-semibold shadow-xs'
                  : 'border-border bg-card/70 text-muted-foreground hover:bg-accent hover:text-accent-foreground',
              )
            "
            @click="setMuscleValue(muscle, val)"
            @keydown="handleRadioKeydown($event, muscle, val)"
          >
            {{ formatScaleValue(val) }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
