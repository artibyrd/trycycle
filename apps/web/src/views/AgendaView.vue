<script setup lang="ts">
import { computed, ref } from 'vue';
import type { MuscleGroup, StatLevels } from '@trycycle/shared';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-vue-next';
import PlanDraftDialog from '@/components/daily/PlanDraftDialog.vue';
import BlockFormDialog from '@/components/schedule/BlockFormDialog.vue';
import EnergyRibbon from '@/components/today/EnergyRibbon.vue';
import TodayOptionsPopover from '@/components/today/TodayOptionsPopover.vue';
import TodayTimelineList from '@/components/today/TodayTimelineList.vue';
import { Button } from '@/components/ui/button';
import { formatLocalIsoDate, useScheduleStore } from '@/stores/schedule';

const scheduleStore = useScheduleStore();

const highlightedMuscle = ref<MuscleGroup | null>(null);
const previewStats = ref<StatLevels | null>(null);
const planDialog = ref<{ open: boolean; mode: 'auto-fill' | 'replan' }>({
  open: false,
  mode: 'auto-fill',
});
const addBlockOpen = ref(false);

const selectedDate = computed(() => scheduleStore.selectedDate);
const dayBlocks = computed(() => scheduleStore.blocksForDate(selectedDate.value));

function handleDateChange(event: Event): void {
  const value = (event.target as HTMLInputElement).value;
  if (!value) return;
  try {
    scheduleStore.setSelectedDate(value);
  } catch {
    // Ignore incomplete date input
  }
}
</script>

<template>
  <div class="mx-auto w-full max-w-[740px] space-y-4">
    <header class="flex flex-wrap items-center justify-between gap-2.5">
      <div class="flex flex-wrap items-center gap-1.5">
        <div
          class="inline-flex items-center gap-0.5 rounded-lg border border-border bg-card/70 p-0.5"
        >
          <Button
            type="button"
            size="icon"
            variant="ghost"
            class="h-7 w-7"
            aria-label="Previous day"
            data-testid="agenda-prev-day-btn"
            @click="scheduleStore.shiftSelectedDate(-1)"
          >
            <ChevronLeft class="h-4 w-4" />
          </Button>
          <input
            id="agenda-date-input"
            type="date"
            aria-label="Selected date"
            :value="selectedDate"
            data-testid="agenda-date-input"
            class="h-7 bg-transparent px-1.5 text-xs font-semibold text-foreground focus:outline-none tabular-nums"
            @input="handleDateChange"
          />
          <Button
            type="button"
            size="icon"
            variant="ghost"
            class="h-7 w-7"
            aria-label="Next day"
            data-testid="agenda-next-day-btn"
            @click="scheduleStore.shiftSelectedDate(1)"
          >
            <ChevronRight class="h-4 w-4" />
          </Button>
        </div>

        <Button
          type="button"
          size="sm"
          variant="outline"
          class="h-7 px-2 text-xs"
          data-testid="agenda-today-btn"
          @click="scheduleStore.setSelectedDate(formatLocalIsoDate())"
        >
          Today
        </Button>
      </div>

      <div class="flex items-center gap-1.5">
        <Button
          size="sm"
          variant="secondary"
          class="h-8 px-2.5 text-xs"
          data-testid="agenda-add-block-btn"
          @click="addBlockOpen = true"
        >
          <Plus class="h-3.5 w-3.5" />
          Add
        </Button>
        <TodayOptionsPopover
          :date="selectedDate"
          :active-comparison-presets="[]"
          @open-plan="(mode) => (planDialog = { open: true, mode })"
        />
      </div>
    </header>

    <TodayTimelineList
      :date="selectedDate"
      :highlighted-muscle="highlightedMuscle"
      @preview-stats="previewStats = $event"
    />

    <EnergyRibbon
      v-model:highlighted-muscle="highlightedMuscle"
      :date="selectedDate"
      :preview-stats="previewStats"
    />

    <BlockFormDialog
      v-model:open="addBlockOpen"
      mode="create"
      :date="selectedDate"
      :existing-blocks="dayBlocks"
    />
    <PlanDraftDialog v-model:open="planDialog.open" :date="selectedDate" :mode="planDialog.mode" />
  </div>
</template>
