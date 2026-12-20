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
</script>

<template>
  <DialogRoot :open="props.open" @update:open="emit('update:open', $event)">
    <DialogPortal>
      <DialogOverlay class="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs" />
      <DialogContent
        :class="
          cn(
            'fixed inset-y-0 right-0 z-50 flex h-[100svh] w-[min(420px,92vw)] flex-col border-l border-border bg-card text-card-foreground shadow-2xl focus:outline-none',
            props.contentClass,
          )
        "
      >
        <div class="flex items-start justify-between gap-4 border-b border-border px-5 py-4">
          <div class="min-w-0 space-y-1">
            <DialogTitle class="text-base font-semibold leading-tight tracking-tight">
              {{ props.title }}
            </DialogTitle>
            <DialogDescription v-if="props.description" class="text-xs text-muted-foreground">
              {{ props.description }}
            </DialogDescription>
            <DialogDescription v-else class="sr-only">
              {{ props.title }}
            </DialogDescription>
          </div>
          <DialogClose
            type="button"
            aria-label="Close drawer"
            data-testid="drawer-close-btn"
            class="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
          >
            <X class="h-4 w-4" />
          </DialogClose>
        </div>

        <div class="flex-1 overflow-y-auto px-5 py-4">
          <slot />
        </div>

        <div
          v-if="$slots.footer"
          class="flex items-center justify-end gap-2 border-t border-border px-5 py-3.5"
        >
          <slot name="footer" />
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
