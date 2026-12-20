<script setup lang="ts">
import { computed } from 'vue';

const props = withDefaults(
  defineProps<{
    variant?: 'on-primary' | 'default' | 'mono';
    size?: number;
  }>(),
  {
    variant: 'default',
    size: 24,
  },
);

const accentColor = computed(() => {
  if (props.variant === 'on-primary') return '#FFFFFF';
  if (props.variant === 'mono') return 'currentColor';
  return 'var(--primary)';
});

const frameColor = computed(() => {
  if (props.variant === 'on-primary') return '#FFFFFF';
  return 'currentColor';
});
</script>

<template>
  <svg
    :width="props.size"
    :height="props.size"
    viewBox="0 0 40 40"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
  >
    <circle cx="26.5" cy="23.5" r="9.5" :stroke="accentColor" stroke-width="3.2" />
    <circle cx="26.5" cy="23.5" r="2.4" :fill="frameColor" />
    <circle cx="11" cy="27.5" r="5.5" :stroke="frameColor" stroke-width="2.8" />
    <circle
      cx="13.5"
      cy="14"
      r="4.5"
      :stroke="frameColor"
      stroke-width="2.4"
      stroke-opacity="0.72"
    />
    <path
      d="M11 22 L17.5 17.5 L26.5 23.5"
      :stroke="frameColor"
      stroke-width="2.6"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
    <path d="M22.5 10.5 L28 10.5" :stroke="accentColor" stroke-width="2.8" stroke-linecap="round" />
  </svg>
</template>
