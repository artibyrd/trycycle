<script setup lang="ts">
import { computed, inject, ref } from 'vue';
import { routerKey } from 'vue-router';
import { MUSCLE_GROUPS, MUSCLE_LABELS } from '@trycycle/shared';
import { ArrowRight, HelpCircle } from 'lucide-vue-next';
import { PopoverMenu } from '@/components/ui/popover';
import { useSettingsStore } from '@/stores/settings';

const router = inject(routerKey, null);
const settingsStore = useSettingsStore();

const open = ref(false);
const palette = computed(() => settingsStore.activePalette);

function openHelpGuide(): void {
  open.value = false;
  if (router) {
    void router.push({ path: '/help', query: { step: '1' } });
  }
}
</script>

<template>
  <PopoverMenu
    v-model:open="open"
    side="top"
    align="center"
    :side-offset="8"
    aria-label="Solar clock color and border key"
    test-id="clock-key-popover"
    content-class="w-80"
  >
    <template #trigger>
      <button
        type="button"
        title="Clock key & legend"
        aria-label="Open solar clock key"
        data-testid="clock-key-btn"
        class="inline-flex h-5 w-5 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <HelpCircle class="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </template>

    <div class="space-y-3 text-xs">
      <div>
        <p class="font-display text-xs font-bold text-foreground">24-Hour Solar Clock Key</p>
        <p class="mt-0.5 text-[11px] text-muted-foreground">
          High noon sits at top, midnight at bottom, sunrise on the left, sunset on the right.
        </p>
      </div>

      <div class="space-y-1.5">
        <div class="flex items-center gap-2">
          <span
            aria-hidden="true"
            class="h-3.5 w-5 rounded-[3px] shrink-0 border"
            :style="{
              backgroundColor: palette.blocked.fill,
              borderColor: palette.blocked.stroke,
              backgroundImage:
                'repeating-linear-gradient(-45deg, transparent 0 2px, rgba(255,255,255,0.4) 2px 3.5px)',
            }"
          />
          <span class="text-foreground font-medium">Blocked</span>
          <span class="text-muted-foreground">· Fixed commitments / day job</span>
        </div>

        <div class="flex items-center gap-2">
          <span
            aria-hidden="true"
            class="h-3.5 w-5 rounded-[3px] shrink-0 border"
            :style="{
              backgroundColor: palette.rest.fill,
              borderColor: palette.rest.stroke,
            }"
          />
          <span class="text-foreground font-medium">Rest &amp; Sleep</span>
          <span class="text-muted-foreground">· Recovery &amp; recharge</span>
        </div>

        <div class="flex items-center gap-2">
          <span
            aria-hidden="true"
            class="inline-flex h-3.5 w-5 overflow-hidden rounded-[3px] shrink-0 border border-border"
          >
            <span
              v-for="muscle in MUSCLE_GROUPS"
              :key="muscle"
              class="flex-1 h-full"
              :title="MUSCLE_LABELS[muscle]"
              :style="{ backgroundColor: palette.muscles[muscle].fill }"
            />
          </span>
          <span class="shrink-0 font-medium text-foreground whitespace-nowrap">Active Work</span>
          <span class="text-muted-foreground">· Colored by primary muscle</span>
        </div>

        <div class="flex items-center gap-2">
          <span
            aria-hidden="true"
            class="h-3.5 w-5 rounded-[3px] shrink-0 border border-dashed border-muted-foreground/70 bg-surface-inset"
          />
          <span class="text-foreground font-medium">Dashed</span>
          <span class="text-muted-foreground">· Flexible block or open window</span>
        </div>
      </div>

      <div class="flex items-center justify-between border-t border-border pt-2">
        <span class="text-[11px] text-muted-foreground">Drag arcs to move or resize.</span>
        <button
          type="button"
          data-testid="clock-key-help-link"
          class="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline cursor-pointer"
          @click="openHelpGuide"
        >
          <span>Full guide</span>
          <ArrowRight class="h-3 w-3" aria-hidden="true" />
        </button>
      </div>
    </div>
  </PopoverMenu>
</template>
