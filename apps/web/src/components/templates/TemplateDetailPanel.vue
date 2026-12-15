<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  MINUTES_PER_DAY,
  durationMinutes,
  getPrimaryMuscle,
  validateTemplateSlots,
  type DayTemplate,
  type TemplateSlot,
} from '@trycycle/shared';
import {
  AlertTriangle,
  ArrowLeftRight,
  Copy,
  Link2,
  Lock,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-vue-next';
import TemplateSlotDialog from '@/components/templates/TemplateSlotDialog.vue';
import TemplateTimelineBar from '@/components/templates/TemplateTimelineBar.vue';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { useProjectsStore } from '@/stores/projects';
import { useSettingsStore } from '@/stores/settings';
import { useTemplatesStore } from '@/stores/templates';

const props = defineProps<{
  template: DayTemplate;
}>();

const emit = defineEmits<{
  'select-template': [templateId: string];
  deleted: [templateId: string];
}>();

const templatesStore = useTemplatesStore();
const projectsStore = useProjectsStore();
const settingsStore = useSettingsStore();

const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

const draftName = ref(props.template.name);
const deleteDialogOpen = ref(false);
const slotDialogOpen = ref(false);
const slotDialogMode = ref<'create' | 'edit'>('create');
const editingSlot = ref<TemplateSlot | null>(null);
const actionError = ref<string | null>(null);

watch(
  () => [props.template.id, props.template.name] as const,
  ([, name]) => {
    draftName.value = name;
    actionError.value = null;
  },
);

const slotIssues = computed(() => validateTemplateSlots(props.template.slots));

const orderedSlots = computed(() =>
  [...props.template.slots].sort(
    (a, b) =>
      a.startMinute - b.startMinute || a.endMinute - b.endMinute || a.id.localeCompare(b.id),
  ),
);

const otherOwnerByWeekday = computed(() => {
  const map = new Map<number, DayTemplate>();
  for (const tpl of templatesStore.visibleTemplates) {
    if (tpl.id === props.template.id) {
      continue;
    }
    for (const day of tpl.weekdays) {
      map.set(day, tpl);
    }
  }
  return map;
});

function formatClockTime(minute: number): string {
  const clamped = Math.max(0, Math.min(MINUTES_PER_DAY, Math.round(minute)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function formatSlotDuration(start: number, end: number): string {
  const mins = durationMinutes(start, end);
  const hours = Math.floor(mins / 60);
  const rem = mins % 60;
  return `${hours}h ${String(rem).padStart(2, '0')}m`;
}

function getSlotLinkDisplay(slot: TemplateSlot): {
  hasLink: boolean;
  isMissing: boolean;
  label: string;
} {
  if (slot.taskId === null && slot.projectId === null) {
    return { hasLink: false, isMissing: false, label: '' };
  }

  const project =
    slot.projectId !== null
      ? projectsStore.visibleProjects.find((p) => p.id === slot.projectId)
      : undefined;
  const task =
    slot.taskId !== null ? projectsStore.visibleTasks.find((t) => t.id === slot.taskId) : undefined;

  if ((slot.taskId !== null && !task) || (slot.projectId !== null && !project)) {
    return {
      hasLink: true,
      isMissing: true,
      label: 'Unlinked / deleted task',
    };
  }

  if (task && project) {
    return {
      hasLink: true,
      isMissing: false,
      label: `${project.title} · ${task.title}`,
    };
  }

  return {
    hasLink: true,
    isMissing: false,
    label: task?.title ?? project?.title ?? 'Linked item',
  };
}

async function commitRename(): Promise<void> {
  const trimmed = draftName.value.trim();
  if (!trimmed) {
    draftName.value = props.template.name;
    return;
  }
  if (trimmed === props.template.name) {
    return;
  }
  actionError.value = null;
  await templatesStore.updateTemplate(props.template.id, { name: trimmed });
}

async function toggleWeekday(weekday: number): Promise<void> {
  actionError.value = null;
  const current = props.template.weekdays;
  const next = current.includes(weekday)
    ? current.filter((d) => d !== weekday)
    : [...current, weekday].sort((a, b) => a - b);
  await templatesStore.updateTemplate(props.template.id, { weekdays: next });
}

async function handleDuplicate(): Promise<void> {
  actionError.value = null;
  const copy = await templatesStore.duplicateTemplate(props.template.id);
  if (copy) {
    emit('select-template', copy.id);
  }
}

async function confirmDelete(): Promise<void> {
  actionError.value = null;
  const deletedId = props.template.id;
  await templatesStore.deleteTemplate(deletedId);
  deleteDialogOpen.value = false;
  emit('deleted', deletedId);
}

function openAddSlot(): void {
  slotDialogMode.value = 'create';
  editingSlot.value = null;
  slotDialogOpen.value = true;
}

function openEditSlot(slot: TemplateSlot): void {
  slotDialogMode.value = 'edit';
  editingSlot.value = slot;
  slotDialogOpen.value = true;
}

async function handleSaveSlot(savedSlot: TemplateSlot): Promise<void> {
  const exists = props.template.slots.some((s) => s.id === savedSlot.id);
  const nextSlots = exists
    ? props.template.slots.map((s) => (s.id === savedSlot.id ? savedSlot : s))
    : [...props.template.slots, savedSlot];

  await templatesStore.updateTemplate(props.template.id, { slots: nextSlots });
}

async function handleDeleteSlot(slotId: string): Promise<void> {
  actionError.value = null;
  const nextSlots = props.template.slots.filter((s) => s.id !== slotId);
  await templatesStore.updateTemplate(props.template.id, { slots: nextSlots });
}
</script>

<template>
  <Card class="overflow-hidden">
    <CardHeader class="space-y-4 border-b border-border/70 pb-4">
      <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div class="flex-1 min-w-0 space-y-1">
          <div class="flex items-center gap-2">
            <input
              v-model="draftName"
              data-testid="template-rename-input"
              aria-label="Template name"
              type="text"
              class="h-9 w-full max-w-sm rounded-md border border-transparent bg-transparent px-2 text-xl font-bold tracking-tight text-foreground transition-colors hover:border-border focus:border-border focus:bg-background focus:outline-none focus:ring-2 focus:ring-ring"
              @blur="commitRename"
              @keydown.enter="($event.target as HTMLInputElement).blur()"
            />
            <Button
              v-if="draftName.trim() !== props.template.name && draftName.trim().length > 0"
              size="sm"
              variant="secondary"
              data-testid="save-rename-btn"
              @click="commitRename"
            >
              Save
            </Button>
          </div>
          <CardDescription class="px-2">
            {{ props.template.slots.length }}
            {{ props.template.slots.length === 1 ? 'slot' : 'slots' }} configured ·
            {{
              props.template.weekdays.length > 0
                ? `Default for ${props.template.weekdays.map((d) => WEEKDAY_LABELS[d]).join(', ')}`
                : 'Unassigned to default weekdays (available for 1-click date overrides)'
            }}
          </CardDescription>
        </div>

        <div class="flex items-center gap-2 shrink-0">
          <Button
            variant="outline"
            size="sm"
            data-testid="duplicate-template-btn"
            @click="handleDuplicate"
          >
            <Copy class="h-3.5 w-3.5" />
            Duplicate
          </Button>
          <Button
            variant="destructive"
            size="sm"
            data-testid="delete-template-btn"
            @click="deleteDialogOpen = true"
          >
            <Trash2 class="h-3.5 w-3.5" />
            Delete
          </Button>
        </div>
      </div>

      <!-- Weekday Assignment Pills -->
      <div class="space-y-1.5">
        <div class="text-xs font-medium text-muted-foreground">
          Default Weekday Assignments (assigning a weekday automatically moves it from any other
          template)
        </div>
        <div class="flex flex-wrap gap-1.5" role="group" aria-label="Weekday assignments">
          <button
            v-for="(dayLabel, dayIdx) in WEEKDAY_LABELS"
            :key="dayIdx"
            type="button"
            :data-testid="`weekday-pill-${dayIdx}`"
            :aria-pressed="props.template.weekdays.includes(dayIdx)"
            :title="
              otherOwnerByWeekday.has(dayIdx)
                ? `Currently on ${otherOwnerByWeekday.get(dayIdx)?.name} — click to assign here`
                : `Toggle ${dayLabel}`
            "
            class="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            :class="
              props.template.weekdays.includes(dayIdx)
                ? 'border-primary bg-primary/15 text-primary'
                : 'border-border bg-background/60 text-muted-foreground hover:bg-accent hover:text-accent-foreground'
            "
            @click="toggleWeekday(dayIdx)"
          >
            <span>{{ dayLabel }}</span>
            <span
              v-if="otherOwnerByWeekday.has(dayIdx) && !props.template.weekdays.includes(dayIdx)"
              class="text-[10px] opacity-70"
            >
              ({{ otherOwnerByWeekday.get(dayIdx)?.name }})
            </span>
          </button>
        </div>
      </div>
    </CardHeader>

    <CardContent class="space-y-5 pt-5">
      <!-- Overlap / Slot Validation Warning Banner -->
      <div
        v-if="slotIssues.length > 0 || actionError"
        role="alert"
        data-testid="template-overlap-banner"
        class="flex items-start gap-2.5 rounded-lg border border-amber-500/40 bg-amber-500/15 p-3 text-xs text-amber-200"
      >
        <AlertTriangle class="h-4 w-4 shrink-0 text-amber-300 mt-0.5" />
        <div class="space-y-1">
          <div class="font-semibold">Template slot conflict detected</div>
          <p v-for="(issue, idx) in slotIssues" :key="`${issue.code}-${idx}`">
            {{ issue.message }}
          </p>
          <p v-if="actionError">{{ actionError }}</p>
        </div>
      </div>

      <!-- 24h Timeline Bar -->
      <div class="space-y-2 rounded-lg border border-border bg-background/40 p-3.5">
        <div class="flex items-center justify-between">
          <h3 class="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            24-Hour Skeleton
          </h3>
        </div>
        <TemplateTimelineBar :slots="props.template.slots" />
      </div>

      <!-- Ordered Slots List -->
      <div class="space-y-3">
        <div class="flex items-center justify-between gap-2">
          <h3 class="text-sm font-semibold text-foreground">Template Slots</h3>
          <Button size="sm" data-testid="add-slot-btn" @click="openAddSlot">
            <Plus class="h-3.5 w-3.5" />
            Add Slot
          </Button>
        </div>

        <div
          v-if="orderedSlots.length === 0"
          class="rounded-lg border border-dashed border-border bg-background/30 p-6 text-center text-sm text-muted-foreground"
        >
          No slots yet. Add sleep, day job, workout, or recurring routine windows.
        </div>

        <div v-else class="space-y-2">
          <div
            v-for="slot in orderedSlots"
            :key="slot.id"
            :data-testid="`slot-row-${slot.id}`"
            class="flex flex-col gap-3 rounded-lg border border-border bg-background/50 p-3 sm:flex-row sm:items-center sm:justify-between"
          >
            <div class="min-w-0 space-y-1.5">
              <div class="flex flex-wrap items-center gap-2">
                <span class="font-mono text-xs font-semibold text-foreground">
                  {{ formatClockTime(slot.startMinute) }} – {{ formatClockTime(slot.endMinute) }}
                </span>
                <span class="text-xs text-muted-foreground">
                  ({{ formatSlotDuration(slot.startMinute, slot.endMinute) }})
                </span>
                <Badge v-if="slot.endMinute < slot.startMinute" variant="warning">Overnight</Badge>
                <Badge variant="outline" class="capitalize">
                  <Lock v-if="slot.strictness === 'fixed'" class="h-3 w-3" />
                  <ArrowLeftRight v-else class="h-3 w-3" />
                  {{ slot.strictness }}
                </Badge>
                <Badge variant="secondary" class="capitalize">
                  {{ slot.role }}
                </Badge>
              </div>

              <div class="flex flex-wrap items-center gap-2">
                <span class="font-medium text-sm text-foreground">{{ slot.label }}</span>

                <!-- Primary muscle indicator -->
                <span
                  class="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize"
                  :style="{
                    backgroundColor:
                      settingsStore.activePalette.muscles[getPrimaryMuscle(slot.statProfile)]
                        .mutedBg,
                    borderColor:
                      settingsStore.activePalette.muscles[getPrimaryMuscle(slot.statProfile)]
                        .stroke,
                    color:
                      settingsStore.activePalette.muscles[getPrimaryMuscle(slot.statProfile)].text,
                  }"
                >
                  {{ getPrimaryMuscle(slot.statProfile) }}
                </span>

                <!-- Recurring task link / missing link badge -->
                <template v-if="getSlotLinkDisplay(slot).hasLink">
                  <Badge
                    v-if="getSlotLinkDisplay(slot).isMissing"
                    variant="warning"
                    data-testid="missing-link-badge"
                  >
                    <AlertTriangle class="h-3 w-3" />
                    Unlinked / deleted task
                  </Badge>
                  <Badge v-else variant="default" data-testid="linked-task-badge">
                    <Link2 class="h-3 w-3" />
                    {{ getSlotLinkDisplay(slot).label }}
                  </Badge>
                </template>
              </div>
            </div>

            <div class="flex items-center gap-1.5 shrink-0">
              <Button
                variant="outline"
                size="sm"
                :data-testid="`edit-slot-${slot.id}`"
                @click="openEditSlot(slot)"
              >
                <Pencil class="h-3.5 w-3.5" />
                Edit
              </Button>
              <Button
                variant="ghost"
                size="sm"
                class="text-rose-300 hover:bg-destructive/15 hover:text-rose-200"
                :data-testid="`delete-slot-${slot.id}`"
                @click="handleDeleteSlot(slot.id)"
              >
                <Trash2 class="h-3.5 w-3.5" />
                Delete
              </Button>
            </div>
          </div>
        </div>
      </div>
    </CardContent>

    <!-- Delete Confirmation Dialog -->
    <Dialog
      :open="deleteDialogOpen"
      title="Delete Day Template"
      :description="`Are you sure you want to delete '${props.template.name}'? Any date overrides referencing it will resolve as unassigned.`"
      @update:open="deleteDialogOpen = $event"
    >
      <p class="text-sm text-muted-foreground">
        This soft-deletes the template across your synced devices.
      </p>
      <template #footer>
        <Button variant="outline" @click="deleteDialogOpen = false">Cancel</Button>
        <Button variant="destructive" data-testid="confirm-delete-template" @click="confirmDelete">
          Delete Template
        </Button>
      </template>
    </Dialog>

    <!-- Slot Create/Edit Dialog -->
    <TemplateSlotDialog
      :open="slotDialogOpen"
      :mode="slotDialogMode"
      :initial-slot="editingSlot"
      :existing-slots="props.template.slots"
      :on-save-slot="handleSaveSlot"
      @update:open="slotDialogOpen = $event"
    />
  </Card>
</template>
