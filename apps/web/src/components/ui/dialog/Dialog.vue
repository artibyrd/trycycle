<script setup lang="ts">
import type { HTMLAttributes } from 'vue';
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui';
import { X } from 'lucide-vue-next';
import { cn } from '@/lib/utils';

const props = defineProps<{
  open: boolean;
  title: string;
  description?: string;
  contentClass?: HTMLAttributes['class'];
}>();

const emit = defineEmits<{
  'update:open': [value: boolean];
}>();

function handleOpenAutoFocus(event: Event): void {
  const target = event.currentTarget;
  if (!(target instanceof HTMLElement)) {
    return;
  }
  event.preventDefault();
  const primaryField = target.querySelector<HTMLElement>(
    'input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), select:not([disabled])',
  );
  if (primaryField) {
    primaryField.focus({ preventScroll: true });
    return;
  }
  target.focus({ preventScroll: true });
}
</script>

<template>
  <DialogRoot :open="props.open" @update:open="emit('update:open', $event)">
    <DialogPortal>
      <DialogOverlay class="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs" />
      <DialogContent
        tabindex="-1"
        :class="
          cn(
            'fixed left-1/2 top-1/2 z-50 w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-xl border border-border bg-card p-6 text-card-foreground shadow-2xl focus:outline-none max-h-[90vh] overflow-y-auto',
            props.contentClass,
          )
        "
        @open-auto-focus="handleOpenAutoFocus"
      >
        <div
          v-if="$slots.accent"
          class="pointer-events-none absolute inset-x-0 top-0 overflow-hidden rounded-t-xl"
        >
          <slot name="accent" />
        </div>
        <div class="flex items-start justify-between gap-4">
          <div class="space-y-1">
            <DialogTitle class="text-lg font-semibold leading-none tracking-tight">
              {{ props.title }}
            </DialogTitle>
            <DialogDescription v-if="props.description" class="text-sm text-muted-foreground">
              {{ props.description }}
            </DialogDescription>
            <DialogDescription v-else class="sr-only">
              {{ props.title }}
            </DialogDescription>
          </div>
          <DialogClose
            type="button"
            aria-label="Close dialog"
            class="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
          >
            <X class="h-4 w-4" />
          </DialogClose>
        </div>

        <div class="mt-4">
          <slot />
        </div>

        <div v-if="$slots.footer" class="mt-6 flex items-center justify-end gap-2">
          <slot name="footer" />
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
