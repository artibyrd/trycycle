<script setup lang="ts">
import { computed } from 'vue';
import {
  getPrimaryMuscle,
  getTaskBlockingStatus,
  type ProjectKind,
  type Task,
} from '@trycycle/shared';
import { Bookmark, Check, Lock, Pencil, Repeat, Trash2 } from 'lucide-vue-next';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useSettingsStore } from '@/stores/settings';
import { cn } from '@/lib/utils';

const props = defineProps<{
  task: Task;
  projectKind: ProjectKind;
  allProjectTasks: readonly Task[];
}>();

const emit = defineEmits<{
  'toggle-done': [taskId: string];
  edit: [task: Task];
  delete: [task: Task];
}>();

const settingsStore = useSettingsStore();

const isRecurring = computed(() => props.projectKind === 'recurring');

const blockingStatus = computed(() => getTaskBlockingStatus(props.allProjectTasks, props.task.id));

const taskTitlesById = computed(() => {
  const map = new Map<string, string>();
  for (const item of props.allProjectTasks) {
    if (item.deletedAt === null) {
      map.set(item.id, item.title);
    }
  }
  return map;
});

const unmetPrereqTitles = computed(() =>
  blockingStatus.value.unmetPrereqIds.map((id) => taskTitlesById.value.get(id) ?? id),
);

const primaryMuscle = computed(() => getPrimaryMuscle(props.task.statProfile));

const primaryMuscleSwatch = computed(
  () => settingsStore.activePalette.muscles[primaryMuscle.value],
);

const primaryMuscleValue = computed(() => {
  const val = props.task.statProfile[primaryMuscle.value];
  return val > 0 ? `+${val}` : String(val);
});

const cadenceLabel = computed(() => {
  if (!isRecurring.value) {
    return null;
  }
  if (props.task.recurrenceCadence === 'daily') {
    return 'Daily';
  }
  if (props.task.recurrenceCadence === 'weekly') {
    return 'Weekly';
  }
  if (props.task.recurrenceCadence === 'custom') {
    const days = Math.max(1, props.task.customCadenceDays ?? 1);
    return days === 1 ? 'Every 1 day' : `Every ${days} days`;
  }
  return 'Recurring';
});
</script>

<template>
  <div
    data-testid="task-row-card"
    :class="
      cn(
        'rounded-xl border border-border bg-background/50 p-3.5 transition-colors',
        !isRecurring && props.task.done ? 'opacity-70' : 'hover:border-border/80',
      )
    "
  >
    <div class="flex items-start justify-between gap-3">
      <div class="flex min-w-0 flex-1 items-start gap-3">
        <button
          v-if="!isRecurring"
          type="button"
          role="checkbox"
          :aria-checked="props.task.done"
          :aria-label="`Mark ${props.task.title} ${props.task.done ? 'open' : 'done'}`"
          data-testid="task-done-toggle"
          :class="
            cn(
              'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              props.task.done
                ? 'border-emerald-500 bg-emerald-500/20 text-emerald-300'
                : 'border-border bg-card hover:border-primary/70',
            )
          "
          @click="emit('toggle-done', props.task.id)"
        >
          <Check v-if="props.task.done" class="h-3.5 w-3.5" />
        </button>

        <div
          v-else
          class="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-border/60 bg-card/60 text-muted-foreground"
          title="Recurring task completes per scheduled occurrence"
        >
          <Repeat class="h-3 w-3" />
        </div>

        <div class="min-w-0 flex-1 space-y-2">
          <div class="flex flex-wrap items-center gap-2">
            <span
              data-testid="task-title"
              :class="
                cn(
                  'font-medium text-sm text-foreground break-words',
                  !isRecurring && props.task.done ? 'line-through text-muted-foreground' : '',
                )
              "
            >
              {{ props.task.title }}
            </span>

            <Badge variant="outline" class="font-mono text-[11px] px-2 py-0">
              {{ props.task.size }}
            </Badge>

            <span
              data-testid="task-primary-muscle-badge"
              class="inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize"
              :style="{
                backgroundColor: primaryMuscleSwatch.mutedBg,
                borderColor: primaryMuscleSwatch.stroke,
                color: primaryMuscleSwatch.text,
              }"
            >
              <span
                class="h-1.5 w-1.5 rounded-full"
                :style="{ backgroundColor: primaryMuscleSwatch.fill }"
              />
              {{ primaryMuscle }} {{ primaryMuscleValue }}
            </span>

            <Badge v-if="!isRecurring && props.task.done" variant="success">Done</Badge>
            <Badge v-else-if="blockingStatus.isBlocked" variant="warning" class="gap-1">
              <Lock class="h-3 w-3" />
              Blocked by {{ unmetPrereqTitles.join(', ') }}
            </Badge>
            <Badge v-else variant="success">Ready</Badge>

            <Badge v-if="cadenceLabel" variant="secondary" data-testid="task-cadence-badge">
              <Repeat class="h-3 w-3" />
              {{ cadenceLabel }}
            </Badge>

            <span
              v-if="blockingStatus.dependentsCount > 0"
              class="text-[11px] text-muted-foreground"
            >
              Unlocks {{ blockingStatus.dependentsCount }}
              {{ blockingStatus.dependentsCount === 1 ? 'task' : 'tasks' }}
            </span>
          </div>

          <div
            v-if="props.task.leftOffNote"
            data-testid="task-left-off-note"
            class="flex items-start gap-1.5 rounded-md border border-border/70 bg-card/70 px-2.5 py-1.5 text-xs text-foreground/90"
          >
            <Bookmark class="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
            <span>
              <strong class="font-medium text-muted-foreground">Left off:</strong>
              {{ props.task.leftOffNote }}
            </span>
          </div>

          <p v-if="props.task.notes" class="text-xs text-muted-foreground whitespace-pre-line">
            {{ props.task.notes }}
          </p>
        </div>
      </div>

      <div class="flex shrink-0 items-center gap-1">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          class="h-8 w-8 text-muted-foreground hover:text-foreground"
          :aria-label="`Edit ${props.task.title}`"
          title="Edit task"
          @click="emit('edit', props.task)"
        >
          <Pencil class="h-3.5 w-3.5" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          class="h-8 w-8 text-muted-foreground hover:text-destructive"
          :aria-label="`Delete ${props.task.title}`"
          title="Delete task"
          @click="emit('delete', props.task)"
        >
          <Trash2 class="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  </div>
</template>
