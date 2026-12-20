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
import { cn } from '@/lib/utils';
import { useSettingsStore } from '@/stores/settings';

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
        'group flex overflow-hidden rounded-xl border border-border bg-background/45 transition-colors',
        !isRecurring && props.task.done
          ? 'opacity-60'
          : 'hover:border-border/90 hover:bg-background/75',
      )
    "
  >
    <!-- Subtle CVD Muscle Accent Bar -->
    <div
      class="w-1 shrink-0"
      :style="{ backgroundColor: primaryMuscleSwatch.fill }"
      aria-hidden="true"
    />

    <div class="flex flex-1 items-start justify-between gap-3 px-3.5 py-2.5 min-w-0">
      <div class="flex min-w-0 flex-1 items-start gap-2.5">
        <button
          v-if="!isRecurring"
          type="button"
          role="checkbox"
          :aria-checked="props.task.done"
          :aria-label="`Mark ${props.task.title} ${props.task.done ? 'open' : 'done'}`"
          data-testid="task-done-toggle"
          :class="
            cn(
              'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              props.task.done
                ? 'border-emerald-500 bg-emerald-500/20 text-status-success'
                : 'border-border bg-card hover:border-primary/70',
            )
          "
          @click="emit('toggle-done', props.task.id)"
        >
          <Check v-if="props.task.done" class="h-3 w-3" />
        </button>

        <div
          v-else
          class="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-border/60 bg-card/60 text-muted-foreground"
          title="Recurring task completes per scheduled occurrence"
        >
          <Repeat class="h-3 w-3" />
        </div>

        <div class="min-w-0 flex-1 space-y-1">
          <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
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

            <span class="font-mono text-[11px] text-muted-foreground">{{ props.task.size }}</span>

            <span
              data-testid="task-primary-muscle-badge"
              class="inline-flex items-center gap-1 rounded-full border px-1.5 py-0 text-[10px] font-medium capitalize"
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

            <Badge
              v-if="!isRecurring && props.task.done"
              variant="success"
              class="text-[10px] py-0"
            >
              Done
            </Badge>
            <Badge
              v-else-if="blockingStatus.isBlocked"
              variant="warning"
              class="gap-1 text-[10px] py-0"
            >
              <Lock class="h-2.5 w-2.5" />
              Blocked by {{ unmetPrereqTitles.join(', ') }}
            </Badge>
            <span v-else class="text-[11px] text-status-success">Ready</span>

            <Badge
              v-if="cadenceLabel"
              variant="secondary"
              class="text-[10px] py-0"
              data-testid="task-cadence-badge"
            >
              <Repeat class="h-2.5 w-2.5" />
              {{ cadenceLabel }}
            </Badge>

            <span
              v-if="blockingStatus.dependentsCount > 0"
              class="text-[11px] text-muted-foreground"
            >
              · Unlocks {{ blockingStatus.dependentsCount }}
            </span>
          </div>

          <div
            v-if="props.task.leftOffNote"
            data-testid="task-left-off-note"
            class="flex items-start gap-1.5 rounded-md border-l-2 border-primary bg-card/60 px-2 py-1 text-xs text-foreground/90"
          >
            <Bookmark class="mt-0.5 h-3 w-3 shrink-0 text-primary" />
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

      <!-- Hover/Focus Revealed Row Actions -->
      <div
        class="flex shrink-0 items-center gap-0.5 transition-opacity md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100"
      >
        <Button
          type="button"
          variant="ghost"
          size="icon"
          class="h-7 w-7 text-muted-foreground hover:text-foreground"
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
          class="h-7 w-7 text-muted-foreground hover:text-destructive"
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
