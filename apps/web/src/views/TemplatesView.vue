<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { getWeekdayForIsoDate, type DayTemplate } from '@trycycle/shared';
import { Calendar, Layers, Plus, RotateCcw, Sparkles } from 'lucide-vue-next';
import TemplateDetailPanel from '@/components/templates/TemplateDetailPanel.vue';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { formatLocalIsoDate, useScheduleStore } from '@/stores/schedule';
import { useTemplatesStore } from '@/stores/templates';

const templatesStore = useTemplatesStore();
const scheduleStore = useScheduleStore();

const BASELINE_DAYS: ReadonlyArray<{ weekday: number; short: string; full: string }> = [
  { weekday: 1, short: 'Mon', full: 'Monday' },
  { weekday: 2, short: 'Tue', full: 'Tuesday' },
  { weekday: 3, short: 'Wed', full: 'Wednesday' },
  { weekday: 4, short: 'Thu', full: 'Thursday' },
  { weekday: 5, short: 'Fri', full: 'Friday' },
  { weekday: 6, short: 'Sat', full: 'Saturday' },
  { weekday: 0, short: 'Sun', full: 'Sunday' },
];

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

const selectedTemplateId = ref<string | null>(null);
const selectedDate = ref<string>(formatLocalIsoDate());
const createDialogOpen = ref(false);
const blankTemplateName = ref('');
const createError = ref<string | null>(null);
const creatingStarters = ref(false);

watch(
  () => templatesStore.visibleTemplates,
  (list) => {
    if (list.length === 0) {
      selectedTemplateId.value = null;
      return;
    }
    const stillExists =
      selectedTemplateId.value !== null && list.some((t) => t.id === selectedTemplateId.value);
    if (!stillExists) {
      selectedTemplateId.value = list[0]?.id ?? null;
    }
  },
  { immediate: true },
);

const selectedTemplate = computed<DayTemplate | null>(() => {
  if (!selectedTemplateId.value) {
    return null;
  }
  return templatesStore.visibleTemplates.find((t) => t.id === selectedTemplateId.value) ?? null;
});

const baselineAssignments = computed(() =>
  BASELINE_DAYS.map((day) => {
    const owner =
      templatesStore.visibleTemplates.find((t) => t.weekdays.includes(day.weekday)) ?? null;
    return {
      ...day,
      template: owner,
    };
  }),
);

const isValidSelectedDate = computed(() => {
  try {
    getWeekdayForIsoDate(selectedDate.value);
    return true;
  } catch {
    return false;
  }
});

const resolvedDateTemplate = computed(() => {
  if (!isValidSelectedDate.value) {
    return null;
  }
  return scheduleStore.resolvedTemplateForDate(selectedDate.value);
});

const overrideSelectValue = computed(() => {
  const resolved = resolvedDateTemplate.value;
  if (!resolved || resolved.source !== 'override') {
    return '__default__';
  }
  return resolved.template?.id ?? '__none__';
});

async function handleCreateStarterSet(): Promise<void> {
  creatingStarters.value = true;
  try {
    const created = await templatesStore.createStarterSet();
    if (created[0]) {
      selectedTemplateId.value = created[0].id;
    }
  } finally {
    creatingStarters.value = false;
  }
}

function openCreateBlankDialog(): void {
  blankTemplateName.value = '';
  createError.value = null;
  createDialogOpen.value = true;
}

async function handleCreateBlankTemplate(): Promise<void> {
  const trimmed = blankTemplateName.value.trim();
  if (!trimmed) {
    createError.value = 'Template name is required.';
    return;
  }
  createError.value = null;
  const created = await templatesStore.createTemplate({ name: trimmed, weekdays: [], slots: [] });
  selectedTemplateId.value = created.id;
  createDialogOpen.value = false;
}

async function handleOverrideSelectChange(event: Event): Promise<void> {
  if (!isValidSelectedDate.value) {
    return;
  }
  const select = event.target as HTMLSelectElement;
  const value = select.value;
  if (value === '__default__') {
    await scheduleStore.clearDateTemplateOverride(selectedDate.value);
    return;
  }
  if (value === '__none__' || value === '') {
    await scheduleStore.setDateTemplateOverride(selectedDate.value, null);
    return;
  }
  await scheduleStore.setDateTemplateOverride(selectedDate.value, value);
}

async function handleResetOverride(): Promise<void> {
  if (!isValidSelectedDate.value) {
    return;
  }
  await scheduleStore.clearDateTemplateOverride(selectedDate.value);
}

function handleTemplateDeleted(deletedId: string): void {
  if (selectedTemplateId.value === deletedId) {
    selectedTemplateId.value = templatesStore.visibleTemplates[0]?.id ?? null;
  }
}
</script>

<template>
  <div class="space-y-6">
    <!-- Header -->
    <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h1 class="text-2xl font-bold tracking-tight">Named Day Templates</h1>
        <p class="text-sm text-muted-foreground">
          Define recurring daily skeletons, map default weekdays, and apply 1-click per-date
          overrides.
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          data-testid="new-blank-template-btn"
          @click="openCreateBlankDialog"
        >
          <Plus class="h-4 w-4" />
          Blank Template
        </Button>
      </div>
    </div>

    <!-- Weekly Baseline Strip (Mon-Sun) -->
    <Card>
      <CardHeader class="pb-3">
        <CardTitle class="text-base flex items-center gap-2">
          <Layers class="h-4 w-4 text-primary" />
          Weekly Baseline Strip
        </CardTitle>
        <CardDescription>
          Default Named Day Template assigned to each day of the week.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div class="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
          <button
            v-for="entry in baselineAssignments"
            :key="entry.weekday"
            type="button"
            :data-testid="`baseline-day-${entry.weekday}`"
            :disabled="!entry.template"
            class="flex flex-col items-start gap-1 rounded-lg border p-2.5 text-left transition-colors"
            :class="
              entry.template
                ? entry.template.id === selectedTemplateId
                  ? 'border-primary bg-primary/15 cursor-pointer'
                  : 'border-border bg-background/60 hover:bg-accent cursor-pointer'
                : 'border-dashed border-border/70 bg-background/30 text-muted-foreground cursor-default'
            "
            @click="entry.template && (selectedTemplateId = entry.template.id)"
          >
            <span class="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {{ entry.short }}
            </span>
            <span
              class="w-full truncate text-xs font-medium"
              :class="entry.template ? 'text-foreground' : 'text-muted-foreground italic'"
            >
              {{ entry.template ? entry.template.name : 'Unassigned' }}
            </span>
          </button>
        </div>
      </CardContent>
    </Card>

    <!-- Per-Date Override Bar -->
    <Card>
      <CardHeader class="pb-3">
        <CardTitle class="text-base flex items-center gap-2">
          <Calendar class="h-4 w-4 text-primary" />
          Per-Date Override
        </CardTitle>
        <CardDescription>
          Inspect or override the resolved template for any calendar date without altering weekly
          defaults.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div class="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div class="flex flex-wrap items-center gap-3">
            <label for="override-date" class="sr-only">Select date</label>
            <input
              id="override-date"
              v-model="selectedDate"
              data-testid="override-date-input"
              type="date"
              class="h-9 rounded-md border border-border bg-background px-3 font-mono text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />

            <template v-if="resolvedDateTemplate">
              <div class="flex flex-wrap items-center gap-2">
                <span
                  class="text-sm font-semibold text-foreground"
                  data-testid="resolved-template-name"
                >
                  {{ resolvedDateTemplate.template?.name ?? 'No template' }}
                </span>

                <Badge
                  v-if="resolvedDateTemplate.source === 'override'"
                  variant="warning"
                  data-testid="resolved-source-badge"
                >
                  Override active
                </Badge>
                <Badge
                  v-else-if="resolvedDateTemplate.source === 'weekday-default'"
                  variant="success"
                  data-testid="resolved-source-badge"
                >
                  Weekday default ({{ WEEKDAY_SHORT[resolvedDateTemplate.weekday] }})
                </Badge>
                <Badge v-else variant="outline" data-testid="resolved-source-badge">
                  No template
                </Badge>
              </div>
            </template>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <label for="override-template-select" class="sr-only">Override template</label>
            <select
              id="override-template-select"
              data-testid="override-template-select"
              :value="overrideSelectValue"
              :disabled="!isValidSelectedDate"
              class="h-9 min-w-[210px] rounded-md border border-border bg-card px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              @change="handleOverrideSelectChange"
            >
              <option value="__default__" :disabled="resolvedDateTemplate?.source !== 'override'">
                {{
                  resolvedDateTemplate?.source === 'override'
                    ? 'Revert to weekday default'
                    : 'Choose 1-click override...'
                }}
              </option>
              <option value="__none__">No template (override empty)</option>
              <option v-for="tpl in templatesStore.visibleTemplates" :key="tpl.id" :value="tpl.id">
                {{ tpl.name }}
              </option>
            </select>

            <Button
              v-if="resolvedDateTemplate?.source === 'override'"
              variant="outline"
              size="sm"
              data-testid="reset-override-btn"
              @click="handleResetOverride"
            >
              <RotateCcw class="h-3.5 w-3.5" />
              Reset to default
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>

    <!-- Explicit Empty State -->
    <Card
      v-if="templatesStore.visibleTemplates.length === 0"
      data-testid="templates-empty-state"
      class="border-dashed"
    >
      <CardHeader>
        <CardTitle>No Day Templates Yet</CardTitle>
        <CardDescription>
          Start with Trycycle's 3 balanced starter templates (Standard Workday, Weekend, and Day
          Off) or build your own blank template from scratch.
        </CardDescription>
      </CardHeader>
      <CardContent class="flex flex-wrap items-center gap-3">
        <Button
          data-testid="create-starters-btn"
          :disabled="creatingStarters"
          @click="handleCreateStarterSet"
        >
          <Sparkles class="h-4 w-4" />
          {{ creatingStarters ? 'Creating...' : 'Create Starter Templates' }}
        </Button>
        <Button
          variant="outline"
          data-testid="empty-blank-template-btn"
          @click="openCreateBlankDialog"
        >
          <Plus class="h-4 w-4" />
          + Blank Template
        </Button>
      </CardContent>
    </Card>

    <!-- Master-Detail Template Editor -->
    <div v-else class="grid gap-6 lg:grid-cols-[320px_1fr] items-start">
      <div class="space-y-2">
        <div class="px-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Templates ({{ templatesStore.visibleTemplates.length }})
        </div>
        <div class="space-y-2">
          <button
            v-for="tpl in templatesStore.visibleTemplates"
            :key="tpl.id"
            type="button"
            :data-testid="`template-list-item-${tpl.id}`"
            class="w-full rounded-xl border p-3.5 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            :class="
              tpl.id === selectedTemplateId
                ? 'border-primary bg-primary/10'
                : 'border-border bg-card hover:bg-accent/50'
            "
            @click="selectedTemplateId = tpl.id"
          >
            <div class="flex items-center justify-between gap-2">
              <span class="font-semibold text-sm text-foreground truncate">{{ tpl.name }}</span>
              <Badge variant="secondary" class="shrink-0">
                {{ tpl.slots.length }} {{ tpl.slots.length === 1 ? 'slot' : 'slots' }}
              </Badge>
            </div>
            <div class="mt-2 flex flex-wrap gap-1">
              <template v-if="tpl.weekdays.length > 0">
                <Badge
                  v-for="day in tpl.weekdays"
                  :key="day"
                  variant="outline"
                  class="px-1.5 py-0 text-[10px]"
                >
                  {{ WEEKDAY_SHORT[day] }}
                </Badge>
              </template>
              <span v-else class="text-[11px] text-muted-foreground"> No default weekdays </span>
            </div>
          </button>
        </div>
      </div>

      <TemplateDetailPanel
        v-if="selectedTemplate"
        :template="selectedTemplate"
        @select-template="selectedTemplateId = $event"
        @deleted="handleTemplateDeleted"
      />
    </div>

    <!-- New Blank Template Dialog -->
    <Dialog
      :open="createDialogOpen"
      title="Create Blank Day Template"
      description="Give your template a memorable name (e.g. Deep Focus Day, Travel, Sprint Day)."
      @update:open="createDialogOpen = $event"
    >
      <form
        id="create-blank-template-form"
        class="space-y-3"
        @submit.prevent="handleCreateBlankTemplate"
      >
        <div class="space-y-1.5">
          <label for="blank-template-name" class="text-xs font-medium text-foreground">
            Template Name
          </label>
          <input
            id="blank-template-name"
            v-model="blankTemplateName"
            data-testid="blank-template-name-input"
            type="text"
            placeholder="e.g. Travel Day"
            class="h-9 w-full rounded-md border border-border bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            required
          />
        </div>
        <p v-if="createError" class="text-xs text-rose-300">{{ createError }}</p>
      </form>
      <template #footer>
        <Button type="button" variant="outline" @click="createDialogOpen = false">Cancel</Button>
        <Button
          type="submit"
          form="create-blank-template-form"
          data-testid="confirm-create-blank-btn"
        >
          Create Template
        </Button>
      </template>
    </Dialog>
  </div>
</template>
