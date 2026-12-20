<script setup lang="ts">
import type { HTMLAttributes } from 'vue';
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui';
import { cn } from '@/lib/utils';

const props = withDefaults(
  defineProps<{
    open?: boolean;
    align?: 'start' | 'center' | 'end';
    side?: 'top' | 'right' | 'bottom' | 'left';
    sideOffset?: number;
    contentClass?: HTMLAttributes['class'];
    ariaLabel?: string;
    testId?: string;
  }>(),
  {
    open: undefined,
    align: 'end',
    side: 'bottom',
    sideOffset: 8,
    contentClass: undefined,
    ariaLabel: undefined,
    testId: undefined,
  },
);

const emit = defineEmits<{
  'update:open': [value: boolean];
}>();
</script>

<template>
  <PopoverRoot
    v-bind="props.open !== undefined ? { open: props.open } : {}"
    @update:open="emit('update:open', $event)"
  >
    <PopoverTrigger as-child>
      <slot name="trigger" />
    </PopoverTrigger>
    <PopoverPortal>
      <PopoverContent
        :align="props.align"
        :side="props.side"
        :side-offset="props.sideOffset"
        :collision-padding="12"
        :aria-label="props.ariaLabel"
        :data-testid="props.testId"
        :class="
          cn(
            'z-50 w-72 rounded-xl border border-border bg-popover p-3.5 text-popover-foreground shadow-2xl focus:outline-none',
            props.contentClass,
          )
        "
      >
        <slot />
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>
