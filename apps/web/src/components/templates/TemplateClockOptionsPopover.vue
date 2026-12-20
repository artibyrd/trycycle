<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { DONUT_LENSES, MUSCLE_GROUPS, type DayTemplate } from '@trycycle/shared';
import { Layers, MoreHorizontal } from 'lucide-vue-next';
import { Button } from '@/components/ui/button';
import { PopoverMenu } from '@/components/ui/popover';
import { useScheduleStore } from '@/stores/schedule';
import { useSettingsStore } from '@/stores/settings';

const props = defineProps<{
  activeTemplateId: string;
  otherTemplates: readonly DayTemplate[];
  comparisonTemplateId: string | null;
}>();

const emit = defineEmits<{
  'update:comparisonTemplateId': [templateId: string | null];
}>();

const scheduleStore = useScheduleStore();
const settingsStore = useSettingsStore();

const popoverOpen = ref(false);

watch(
  () => props.activeTemplateId,
  () => {
    popoverOpen.value = false;
  },
);

const legendItems = computed<Array<{ label: string; fill: string; round: boolean }>>(() => {
  const pal = settingsStore.activePalette;
  if (scheduleStore.activeLens === 'role') {
    return [
      { label: 'Blocked', fill: pal.blocked.fill, round: false },
      { label: 'Routine', fill: pal.muscles.executive.fill, round: false },
      { label: 'Project', fill: pal.muscles.analytical.fill, round: false },
      { label: 'Rest', fill: pal.muscles.physical.fill, round: false },
    ];
  }
  const items: Array<{ label: string; fill: string; round: boolean }> = MUSCLE_GROUPS.map((m) => ({
    label: m,
    fill: pal.muscles[m].fill,
    round: true,
  }));
  if (scheduleStore.activeLens === 'hybrid') {
    items.push(
      { label: 'Rest', fill: pal.rest.fill, round: false },
      { label: 'Blocked', fill: pal.blocked.fill, round: false },
    );
  }
  return items;
});

function handleCompareChange(event: Event): void {
  const val = (event.target as HTMLSelectElement).value.trim();
  emit('update:comparisonTemplateId', val.length > 0 ? val : null);
}
</script>

<template>
  <PopoverMenu
    v-model:open="popoverOpen"
    align="end"
    side="bottom"
    aria-label="Template clock display options"
    test-id="template-options-popover"
    content-class="w-76 max-h-[80vh] overflow-y-auto space-y-3.5"
  >
    <template #trigger>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        class="h-8 w-8 shrink-0"
        title="Clock lens & comparison ring"
        aria-label="Template clock display options"
        data-testid="template-options-trigger-btn"
      >
        <MoreHorizontal class="h-4 w-4" aria-hidden="true" />
      </Button>
    </template>

    <!-- Visual Lens -->
    <div class="space-y-1.5">
      <div class="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        Visual Lens
      </div>
      <div
        class="grid grid-cols-3 gap-1 rounded-lg border border-border bg-background/60 p-0.5"
        role="group"
        aria-label="Visual lens"
      >
        <button
          v-for="lens in DONUT_LENSES"
          :key="lens.id"
          type="button"
          :data-testid="`template-lens-btn-${lens.id}`"
          :aria-pressed="scheduleStore.activeLens === lens.id"
          :title="lens.description"
          class="rounded-md px-2 py-1 text-xs font-medium transition-colors cursor-pointer"
          :class="
            scheduleStore.activeLens === lens.id
              ? 'bg-primary text-primary-foreground'
              : 'text-muted-foreground hover:text-foreground'
          "
          @click="scheduleStore.setActiveLens(lens.id)"
        >
          {{ lens.label }}
        </button>
      </div>
    </div>

    <!-- Compare with Template (Ring 2) -->
    <div v-if="props.otherTemplates.length > 0" class="space-y-1.5 border-t border-border/60 pt-3">
      <label
        for="template-compare-select"
        class="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
      >
        <Layers class="h-3 w-3" aria-hidden="true" />
        Compare with Template (Ring 2)
      </label>
      <select
        id="template-compare-select"
        data-testid="template-compare-select"
        :value="props.comparisonTemplateId ?? ''"
        class="h-8 w-full rounded-md border border-border bg-background px-2 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        @change="handleCompareChange"
      >
        <option value="">None (single ring)</option>
        <option v-for="tpl in props.otherTemplates" :key="tpl.id" :value="tpl.id">
          {{ tpl.name }}
        </option>
      </select>
    </div>

    <!-- Compact CVD Legend -->
    <div
      class="space-y-1.5 border-t border-border/60 pt-2.5 text-[11px] text-muted-foreground"
      data-testid="template-lens-legend"
    >
      <div class="flex flex-wrap items-center gap-2">
        <span
          v-for="item in legendItems"
          :key="item.label"
          class="inline-flex items-center gap-1 capitalize"
        >
          <span
            class="h-2 w-2"
            :class="item.round ? 'rounded-full' : 'rounded-xs'"
            :style="{ backgroundColor: item.fill }"
          />
          {{ item.label }}
        </span>
      </div>
      <div class="text-[10px]">Solid = Fixed · Dashed = Flexible · Hatched = Blocked</div>
    </div>
  </PopoverMenu>
</template>
