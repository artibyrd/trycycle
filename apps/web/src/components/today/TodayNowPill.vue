<script setup lang="ts">
import { Bookmark, Check, Moon, RefreshCw, Sparkles, Sun, Undo2, Wand2 } from 'lucide-vue-next';
import { Button } from '@/components/ui/button';
import type { TodayFocusActionId, TodayFocusCue } from '@/utils/todayFocus';

const props = defineProps<{
  cue: TodayFocusCue;
  busy?: boolean;
}>();

const emit = defineEmits<{
  action: [actionId: TodayFocusActionId];
}>();

function iconFor(actionId: TodayFocusActionId) {
  switch (actionId) {
    case 'morning-checkin':
      return Sun;
    case 'evening-wrapup':
      return Moon;
    case 'stamp-template':
    case 'fill-gap':
      return Sparkles;
    case 'auto-fill':
      return Wand2;
    case 'replan':
      return RefreshCw;
    case 'toggle-block-done':
      return props.cue.activeBlock?.status === 'done' ? Undo2 : Check;
    default:
      return null;
  }
}
</script>

<template>
  <section
    aria-label="Current focus"
    data-testid="today-now-pill"
    :data-focus-kind="props.cue.kind"
    class="w-full max-w-[680px] mx-auto rounded-2xl border border-primary/30 bg-gradient-to-b from-card to-card/75 px-4 py-3.5 shadow-lg shadow-black/20"
  >
    <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div class="min-w-0 flex-1 space-y-1">
        <div
          class="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-primary"
        >
          <span
            class="h-1.5 w-1.5 rounded-full bg-primary shadow-[0_0_0_3px_rgba(56,189,248,0.2)]"
            aria-hidden="true"
          />
          <span data-testid="today-now-eyebrow">{{ props.cue.eyebrow }}</span>
        </div>

        <button
          v-if="props.cue.activeBlock"
          type="button"
          data-testid="today-now-title"
          class="block text-left text-base font-semibold tracking-tight text-foreground hover:text-primary transition-colors cursor-pointer truncate max-w-full"
          @click="emit('action', 'inspect-block')"
        >
          {{ props.cue.title }}
        </button>
        <h2
          v-else
          data-testid="today-now-title"
          class="text-base font-semibold tracking-tight text-foreground truncate"
        >
          {{ props.cue.title }}
        </h2>

        <p data-testid="today-now-subtitle" class="text-xs text-muted-foreground leading-relaxed">
          {{ props.cue.subtitle }}
        </p>

        <div
          v-if="props.cue.progressPct !== null"
          class="h-1 w-full max-w-xs overflow-hidden rounded-full bg-secondary/80 mt-1.5"
          role="progressbar"
          :aria-valuenow="props.cue.progressPct"
          aria-valuemin="0"
          aria-valuemax="100"
        >
          <div
            class="h-full rounded-full bg-primary transition-all duration-300"
            :style="{ width: `${props.cue.progressPct}%` }"
          />
        </div>

        <p
          v-if="props.cue.breadcrumbNote"
          data-testid="today-now-breadcrumb"
          class="mt-1.5 flex items-start gap-1.5 rounded-lg bg-background/60 border-l-2 border-primary px-2.5 py-1.5 text-xs text-foreground/90"
        >
          <Bookmark class="h-3.5 w-3.5 shrink-0 mt-0.5 text-primary" />
          <span class="break-words">{{ props.cue.breadcrumbNote }}</span>
        </p>
      </div>

      <div class="flex flex-wrap items-center gap-1.5 shrink-0">
        <Button
          type="button"
          size="sm"
          :disabled="props.busy"
          :data-testid="`now-primary-${props.cue.primaryAction.id}`"
          @click="emit('action', props.cue.primaryAction.id)"
        >
          <component
            :is="iconFor(props.cue.primaryAction.id)"
            v-if="iconFor(props.cue.primaryAction.id)"
            class="h-3.5 w-3.5"
          />
          {{ props.cue.primaryAction.label }}
        </Button>

        <Button
          v-if="props.cue.secondaryAction"
          type="button"
          size="sm"
          variant="ghost"
          :disabled="props.busy"
          :data-testid="`now-secondary-${props.cue.secondaryAction.id}`"
          @click="emit('action', props.cue.secondaryAction.id)"
        >
          {{ props.cue.secondaryAction.label }}
        </Button>
      </div>
    </div>
  </section>
</template>
