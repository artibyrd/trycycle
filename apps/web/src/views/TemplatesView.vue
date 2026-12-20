<script setup lang="ts">
import { computed, inject, nextTick, ref, watch } from 'vue';
import { routeLocationKey, routerKey } from 'vue-router';
import { addDaysToIsoDate, getWeekdayForIsoDate, type DayTemplate } from '@trycycle/shared';
import { Calendar, ChevronDown, Plus, RotateCcw, Sparkles, X } from 'lucide-vue-next';
import TemplateDetailPanel from '@/components/templates/TemplateDetailPanel.vue';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { formatLocalIsoDate, useScheduleStore } from '@/stores/schedule';
import { useTemplatesStore } from '@/stores/templates';

const route = inject(routeLocationKey, null);
const router = inject(routerKey, null);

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
const templateView = ref<'clock' | 'list'>(route?.query?.view === 'list' ? 'list' : 'clock');
const selectedDate = ref<string>(formatLocalIsoDate());
const overrideDateInputRef = ref<HTMLInputElement | null>(null);
const createDialogOpen = ref(false);
const blankTemplateName = ref('');
const createError = ref<string | null>(null);
const creatingStarters = ref(false);

watch(
  () => route?.query?.view,
  (q) => {
    if (q === 'list' || q === 'clock') {
      templateView.value = q;
    }
  },
);

function setTemplateView(mode: 'clock' | 'list'): void {
  templateView.value = mode;
  if (router && route && route.path === '/templates') {
    const nextQuery = { ...route.query };
    if (mode === 'list') nextQuery.view = 'list';
    else delete nextQuery.view;
    void router.replace({ query: nextQuery });
  }
}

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

const activeOverrideEntries = computed(() => {
  const byId = new Map(templatesStore.visibleTemplates.map((t) => [t.id, t]));
  return scheduleStore.activeDateOverrides.map((log) => {
    const weekday = getWeekdayForIsoDate(log.date);
    const tpl = log.templateId ? (byId.get(log.templateId) ?? null) : null;
    return {
      date: log.date,
      weekdayShort: WEEKDAY_SHORT[weekday],
      selectValue: tpl ? tpl.id : '__none__',
      templateName: tpl ? tpl.name : 'No template',
    };
  });
});

async function handleAddAnotherOverrideDate(): Promise<void> {
  const existing = new Set(scheduleStore.activeDateOverrides.map((log) => log.date));
  let candidate = isValidSelectedDate.value
    ? addDaysToIsoDate(selectedDate.value, 1)
    : formatLocalIsoDate();
  for (let i = 0; i < 366 && existing.has(candidate); i += 1) {
    candidate = addDaysToIsoDate(candidate, 1);
  }
  selectedDate.value = candidate;
  await nextTick();
  overrideDateInputRef.value?.focus();
}

async function handleRowOverrideChange(dateStr: string, event: Event): Promise<void> {
  const value = (event.target as HTMLSelectElement).value;
  if (value === '__none__' || value === '') {
    await scheduleStore.setDateTemplateOverride(dateStr, null);
    return;
  }
  await scheduleStore.setDateTemplateOverride(dateStr, value);
}

async function handleRemoveRowOverride(dateStr: string): Promise<void> {
  await scheduleStore.clearDateTemplateOverride(dateStr);
}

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
  <div class="mx-auto max-w-5xl space-y-5">
    <!-- Quiet Header -->
    <header class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 class="text-xl font-semibold tracking-tight">Day Templates</h1>
        <p class="text-xs text-muted-foreground mt-0.5">
          Reusable 24-hour skeletons mapped to your weekly rhythm.
        </p>
      </div>
      <Button
        variant="secondary"
        size="sm"
        data-testid="new-blank-template-btn"
        @click="openCreateBlankDialog"
      >
        <Plus class="h-4 w-4" />
        Blank Template
      </Button>
    </header>

    <!-- Slim Weekly Baseline Strip (Mon-Sun) -->
    <div class="grid grid-cols-2 gap-1.5 sm:grid-cols-4 lg:grid-cols-7">
      <button
        v-for="entry in baselineAssignments"
        :key="entry.weekday"
        type="button"
        :data-testid="`baseline-day-${entry.weekday}`"
        :disabled="!entry.template"
        class="flex flex-col items-start gap-0.5 rounded-xl border px-3 py-2 text-left transition-colors"
        :class="
          entry.template
            ? entry.template.id === selectedTemplateId
              ? 'border-primary/50 bg-primary/10 cursor-pointer'
              : 'border-border bg-card/60 hover:bg-accent/50 cursor-pointer'
            : 'border-dashed border-border/60 bg-background/30 text-muted-foreground cursor-default'
        "
        @click="entry.template && (selectedTemplateId = entry.template.id)"
      >
        <span class="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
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

    <!-- Collapsible Multi-Date Override Disclosure -->
    <details
      class="group rounded-xl border border-border bg-card/55 px-4 py-2.5"
      data-testid="templates-override-disclosure"
    >
      <summary
        class="flex cursor-pointer list-none items-center justify-between gap-2 text-xs font-medium text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden"
      >
        <span class="inline-flex items-center gap-2">
          <Calendar class="h-3.5 w-3.5 text-primary" />
          <span>Override specific calendar dates</span>
          <Badge
            v-if="activeOverrideEntries.length > 0"
            variant="warning"
            class="text-[10px] py-0 tabular-nums"
            data-testid="active-overrides-count-badge"
          >
            {{ activeOverrideEntries.length }}
            {{ activeOverrideEntries.length === 1 ? 'override' : 'overrides' }}
          </Badge>
        </span>
        <ChevronDown
          class="h-3.5 w-3.5 transition-transform group-open:rotate-180"
          aria-hidden="true"
        />
      </summary>

      <div class="mt-3 space-y-3 border-t border-border/60 pt-3">
        <!-- Add / Edit Date Override Picker -->
        <div class="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div class="flex flex-wrap items-center gap-2.5">
            <label for="override-date" class="sr-only">Select date</label>
            <input
              id="override-date"
              ref="overrideDateInputRef"
              v-model="selectedDate"
              data-testid="override-date-input"
              type="date"
              class="h-8 rounded-md border border-border bg-background px-2.5 font-mono text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />

            <template v-if="resolvedDateTemplate">
              <div class="flex flex-wrap items-center gap-2">
                <span
                  class="text-xs font-semibold text-foreground"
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
              class="h-8 min-w-[200px] rounded-md border border-border bg-background px-2.5 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
              class="h-8 text-xs"
              data-testid="reset-override-btn"
              @click="handleResetOverride"
            >
              <RotateCcw class="h-3.5 w-3.5" />
              Reset
            </Button>

            <Button
              variant="secondary"
              size="sm"
              class="h-8 text-xs"
              data-testid="add-another-override-btn"
              @click="handleAddAnotherOverrideDate"
            >
              <Plus class="h-3.5 w-3.5" />
              Add Date
            </Button>
          </div>
        </div>

        <!-- Expandable List of All Active Calendar Date Overrides -->
        <div
          v-if="activeOverrideEntries.length > 0"
          class="space-y-1.5 border-t border-border/50 pt-2.5"
          data-testid="active-date-overrides-list"
        >
          <p
            class="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground"
          >
            Active Date Overrides ({{ activeOverrideEntries.length }})
          </p>
          <div class="space-y-1.5">
            <div
              v-for="entry in activeOverrideEntries"
              :key="entry.date"
              :data-testid="`date-override-row-${entry.date}`"
              class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface-inset/70 px-3 py-1.5"
            >
              <button
                type="button"
                class="inline-flex items-center gap-2 font-mono text-xs font-medium text-foreground hover:text-primary cursor-pointer"
                :title="`Select ${entry.date}`"
                @click="selectedDate = entry.date"
              >
                <span>{{ entry.date }}</span>
                <span class="text-muted-foreground">({{ entry.weekdayShort }})</span>
              </button>

              <div class="flex items-center gap-1.5">
                <select
                  :aria-label="`Override template for ${entry.date}`"
                  :data-testid="`date-override-select-${entry.date}`"
                  :value="entry.selectValue"
                  class="h-7 rounded-md border border-border bg-background px-2 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  @change="handleRowOverrideChange(entry.date, $event)"
                >
                  <option value="__none__">No template (override empty)</option>
                  <option
                    v-for="tpl in templatesStore.visibleTemplates"
                    :key="tpl.id"
                    :value="tpl.id"
                  >
                    {{ tpl.name }}
                  </option>
                </select>

                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  class="h-7 w-7 text-muted-foreground hover:text-status-danger"
                  :title="`Remove override for ${entry.date}`"
                  :aria-label="`Remove override for ${entry.date}`"
                  :data-testid="`date-override-remove-${entry.date}`"
                  @click="handleRemoveRowOverride(entry.date)"
                >
                  <X class="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </details>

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

    <!-- Quiet Master-Detail Template Editor -->
    <div v-else class="grid gap-6 lg:grid-cols-[260px_1fr] items-start">
      <div class="space-y-1">
        <button
          v-for="tpl in templatesStore.visibleTemplates"
          :key="tpl.id"
          type="button"
          :data-testid="`template-list-item-${tpl.id}`"
          class="w-full rounded-xl border px-3 py-2.5 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          :class="
            tpl.id === selectedTemplateId
              ? 'border-primary/40 bg-primary/10'
              : 'border-transparent hover:bg-accent/50'
          "
          @click="selectedTemplateId = tpl.id"
        >
          <div class="flex items-center justify-between gap-2">
            <span class="font-medium text-sm text-foreground truncate">{{ tpl.name }}</span>
            <span class="text-[11px] text-muted-foreground tabular-nums shrink-0">
              {{ tpl.slots.length }}
            </span>
          </div>
          <div class="mt-0.5 text-[11px] text-muted-foreground truncate">
            {{
              tpl.weekdays.length > 0
                ? tpl.weekdays.map((d) => WEEKDAY_SHORT[d]).join(', ')
                : 'Override only'
            }}
          </div>
        </button>
      </div>

      <TemplateDetailPanel
        v-if="selectedTemplate"
        :template="selectedTemplate"
        :view-mode="templateView"
        @update:view-mode="setTemplateView"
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
        <p v-if="createError" class="text-xs text-status-danger">{{ createError }}</p>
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
