<script setup lang="ts">
import { computed } from 'vue';
import { MUSCLE_GROUPS, type BlockRole, type StatVector } from '@trycycle/shared';
import { useSettingsStore } from '@/stores/settings';

const props = withDefaults(
  defineProps<{
    statProfile: StatVector;
    role?: BlockRole;
    heightClass?: string;
  }>(),
  {
    role: undefined,
    heightClass: 'h-[3px]',
  },
);

const settingsStore = useSettingsStore();

interface BarSegment {
  key: string;
  weight: number;
  color: string;
}

const segments = computed<BarSegment[]>(() => {
  const palette = settingsStore.activePalette;
  if (props.role === 'blocked') {
    return [{ key: 'blocked', weight: 1, color: palette.blocked.fill }];
  }
  if (props.role === 'rest') {
    return [{ key: 'rest', weight: 1, color: palette.rest.fill }];
  }
  const active = MUSCLE_GROUPS.filter((m) => props.statProfile[m] !== 0).map((muscle) => ({
    key: muscle,
    weight: Math.abs(props.statProfile[muscle]),
    color: palette.muscles[muscle].fill,
  }));
  return active;
});
</script>

<template>
  <div
    class="flex w-full overflow-hidden"
    :class="[props.heightClass, segments.length === 0 ? 'bg-border/70' : '']"
    aria-hidden="true"
  >
    <span
      v-for="seg in segments"
      :key="seg.key"
      class="h-full"
      :style="{ flex: seg.weight, backgroundColor: seg.color }"
    />
  </div>
</template>
