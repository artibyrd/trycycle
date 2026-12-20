<script setup lang="ts">
import { computed } from 'vue';
import {
  MINUTES_PER_DAY,
  computeClampedResize,
  durationMinutes,
  resolveBlockVisualStyle,
  type BlockStatus,
  type DonutLens,
  type MuscleGroup,
  type TimeBlock,
} from '@trycycle/shared';
import {
  ArrowLeftRight,
  Check,
  Minus,
  Moon,
  Pencil,
  Plus,
  SkipForward,
  SlidersHorizontal,
  Trash2,
} from 'lucide-vue-next';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useProjectsStore } from '@/stores/projects';
import { useSettingsStore } from '@/stores/settings';

const props = withDefaults(
  defineProps<{
    block: TimeBlock;
    segmentStartMinute: number;
    segmentEndMinute: number;
    isOvernight: boolean;
    segmentPosition?: 'morning' | 'night' | null;
    otherBlocks: readonly TimeBlock[];
    lens: DonutLens;
    use24HourClock?: boolean;
    highlightedMuscle?: MuscleGroup | null;
    isActiveNow?: boolean;
  }>(),
  {
    segmentPosition: null,
    use24HourClock: true,
    highlightedMuscle: null,
    isActiveNow: false,
  },
);

const emit = defineEmits<{
  inspect: [block: TimeBlock];
  edit: [block: TimeBlock];
  'status-change': [payload: { blockId: string; status: BlockStatus }];
  resize: [payload: { blockId: string; startMinute: number; endMinute: number }];
  delete: [blockId: string];
}>();

const projectsStore = useProjectsStore();
const settingsStore = useSettingsStore();

function formatClock(minute: number): string {
  const clamped = Math.max(0, Math.min(MINUTES_PER_DAY, Math.round(minute)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  if (props.use24HourClock) {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }
  const normalizedH = h % 24;
  const suffix = normalizedH >= 12 ? 'PM' : 'AM';
  const hour12 = normalizedH % 12 === 0 ? 12 : normalizedH % 12;
  return `${hour12}:${String(m).padStart(2, '0')} ${suffix}`;
}

function formatDuration(mins: number): string {
  const safe = Math.max(0, Math.round(mins));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

const visualStyle = computed(() =>
  resolveBlockVisualStyle(props.block, settingsStore.activePalette, props.lens),
);

const segmentDuration = computed(() =>
  Math.max(0, props.segmentEndMinute - props.segmentStartMinute),
);

const totalDuration = computed(() =>
  durationMinutes(props.block.startMinute, props.block.endMinute),
);

const linkedProject = computed(() => {
  if (!props.block.projectId) return null;
  return projectsStore.visibleProjects.find((p) => p.id === props.block.projectId) ?? null;
});

const isDimmedByMuscle = computed(
  () => props.highlightedMuscle !== null && props.block.statProfile[props.highlightedMuscle] === 0,
);

const shrinkPreview = computed(() => {
  if (totalDuration.value <= 15) return null;
  const targetEnd = (props.block.endMinute - 15 + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const res = computeClampedResize(props.block, 'end', targetEnd, props.otherBlocks, 15, 15);
  return res.durationMinutes < totalDuration.value ? res : null;
});

const growPreview = computed(() => {
  if (totalDuration.value >= MINUTES_PER_DAY) return null;
  const targetEnd = (props.block.endMinute + 15) % MINUTES_PER_DAY;
  const res = computeClampedResize(props.block, 'end', targetEnd, props.otherBlocks, 15, 15);
  return res.durationMinutes > totalDuration.value ? res : null;
});

const canShrink = computed(() => shrinkPreview.value !== null);
const canGrow = computed(() => growPreview.value !== null);

const accentBarStyle = computed(() => {
  if (visualStyle.value.hatched) {
    return {
      backgroundColor: visualStyle.value.fill,
      backgroundImage: `repeating-linear-gradient(-45deg, ${visualStyle.value.fill}, ${visualStyle.value.fill} 4px, ${visualStyle.value.stroke} 4px, ${visualStyle.value.stroke} 6px)`,
    };
  }
  return {
    backgroundColor: visualStyle.value.fill,
  };
});

function toggleDone(): void {
  const next: BlockStatus = props.block.status === 'done' ? 'planned' : 'done';
  emit('status-change', { blockId: props.block.id, status: next });
}

function toggleSkip(): void {
  const next: BlockStatus = props.block.status === 'skipped' ? 'planned' : 'skipped';
  emit('status-change', { blockId: props.block.id, status: next });
}

function handleShrink(): void {
  if (!shrinkPreview.value) return;
  emit('resize', {
    blockId: props.block.id,
    startMinute: shrinkPreview.value.startMinute,
    endMinute: shrinkPreview.value.endMinute,
  });
}

function handleGrow(): void {
  if (!growPreview.value) return;
  emit('resize', {
    blockId: props.block.id,
    startMinute: growPreview.value.startMinute,
    endMinute: growPreview.value.endMinute,
  });
}
</script>

<template>
  <article
    data-agenda-block-row="true"
    :data-testid="`agenda-row-${props.block.id}-${props.segmentStartMinute}`"
    :data-block-id="props.block.id"
    :data-segment-start="props.segmentStartMinute"
    :data-segment-end="props.segmentEndMinute"
    :data-lens="props.lens"
    :data-accent-fill="visualStyle.fill"
    :data-status="props.block.status"
    :data-muscle-dimmed="String(isDimmedByMuscle)"
    :class="
      cn(
        'group relative flex overflow-hidden rounded-xl border bg-card/75 transition-all',
        visualStyle.dashed ? 'border-dashed border-border' : 'border-border',
        props.isActiveNow
          ? 'border-primary/50 bg-primary/[0.06]'
          : 'hover:border-border/90 hover:bg-card',
        props.block.status === 'skipped'
          ? 'opacity-50'
          : props.block.status === 'done'
            ? 'opacity-65 border-emerald-500/35'
            : '',
        isDimmedByMuscle ? 'opacity-30' : '',
      )
    "
  >
    <!-- Quiet CVD Accent Bar -->
    <div
      class="w-1 shrink-0"
      data-testid="agenda-row-accent"
      :style="accentBarStyle"
      aria-hidden="true"
    />

    <div class="flex flex-1 items-center gap-3 px-3.5 py-2.5 min-w-0">
      <!-- Single-Click Circular Done Toggle -->
      <button
        type="button"
        :aria-pressed="props.block.status === 'done'"
        :aria-label="`Mark ${props.block.label} ${props.block.status === 'done' ? 'planned' : 'done'}`"
        data-testid="agenda-done-btn"
        class="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        :class="
          props.block.status === 'done'
            ? 'border-emerald-500 bg-emerald-500/20 text-status-success'
            : 'border-border/90 text-transparent hover:border-primary/70'
        "
        @click="toggleDone"
      >
        <Check class="h-3 w-3" />
      </button>

      <!-- Main Quiet Info: Time + Title + Subtle Context -->
      <button
        type="button"
        class="min-w-0 flex-1 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
        data-testid="agenda-row-title-btn"
        @click="emit('inspect', props.block)"
      >
        <div class="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
          <span
            class="font-mono text-xs text-muted-foreground tabular-nums shrink-0"
            data-testid="agenda-row-time"
          >
            {{ formatClock(props.segmentStartMinute) }} – {{ formatClock(props.segmentEndMinute) }}
          </span>
          <span
            class="text-sm font-medium text-foreground truncate"
            :class="
              props.block.status === 'skipped' || props.block.status === 'done'
                ? 'line-through text-muted-foreground'
                : ''
            "
          >
            {{ props.block.label }}
          </span>
          <span v-if="props.isActiveNow" class="text-[11px] font-semibold text-primary">
            ● Now
          </span>
        </div>

        <div
          class="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground"
        >
          <span class="tabular-nums">
            {{ formatDuration(segmentDuration) }}
          </span>
          <span v-if="linkedProject" class="truncate">· {{ linkedProject.title }}</span>
          <span
            v-if="props.isOvernight"
            data-testid="agenda-overnight-badge"
            class="inline-flex items-center gap-1 text-status-warning"
          >
            <Moon class="h-3 w-3" />
            Overnight<template v-if="props.segmentPosition === 'morning'"> · AM</template
            ><template v-else-if="props.segmentPosition === 'night'"> · PM</template>
          </span>
          <span
            v-if="props.block.status !== 'planned'"
            data-testid="agenda-row-status"
            class="capitalize"
            :class="props.block.status === 'done' ? 'text-status-success' : 'text-status-warning'"
          >
            · {{ props.block.status }}
          </span>
        </div>
      </button>

      <!-- Progressive-Disclosure Action Cluster (Reveals on hover/focus on desktop) -->
      <div
        class="flex shrink-0 items-center gap-1 transition-opacity md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100"
      >
        <div
          class="hidden sm:inline-flex items-center rounded-md border border-border bg-background/70 p-0.5"
          role="group"
          :aria-label="`Adjust duration of ${props.block.label}`"
        >
          <Button
            type="button"
            size="sm"
            variant="ghost"
            class="h-6 px-1.5 text-[11px] tabular-nums"
            :disabled="!canShrink"
            :title="canShrink ? 'Shorten by 15 minutes' : 'Minimum duration (15m) reached'"
            data-testid="agenda-shrink-btn"
            @click="handleShrink"
          >
            <Minus class="h-3 w-3" />
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            class="h-6 px-1.5 text-[11px] tabular-nums"
            :disabled="!canGrow"
            :title="canGrow ? 'Extend by 15 minutes (clamped)' : 'Clamped against adjacent block'"
            data-testid="agenda-grow-btn"
            @click="handleGrow"
          >
            <Plus class="h-3 w-3" />
          </Button>
        </div>

        <Button
          type="button"
          size="icon"
          :variant="props.block.status === 'skipped' ? 'secondary' : 'ghost'"
          class="h-7 w-7 text-muted-foreground hover:text-foreground"
          :aria-pressed="props.block.status === 'skipped'"
          :aria-label="`Skip ${props.block.label}`"
          title="Skip"
          data-testid="agenda-skip-btn"
          @click="toggleSkip"
        >
          <SkipForward class="h-3.5 w-3.5" />
        </Button>

        <Button
          type="button"
          size="icon"
          variant="ghost"
          class="h-7 w-7 text-muted-foreground hover:text-foreground"
          :aria-label="
            props.block.strictness === 'flexible'
              ? `Swap ${props.block.label}`
              : `Inspect ${props.block.label}`
          "
          :title="props.block.strictness === 'flexible' ? 'Swap / Inspect' : 'Inspect'"
          data-testid="agenda-inspect-btn"
          @click="emit('inspect', props.block)"
        >
          <ArrowLeftRight v-if="props.block.strictness === 'flexible'" class="h-3.5 w-3.5" />
          <SlidersHorizontal v-else class="h-3.5 w-3.5" />
        </Button>

        <Button
          type="button"
          size="icon"
          variant="ghost"
          class="hidden sm:inline-flex h-7 w-7 text-muted-foreground hover:text-foreground"
          :aria-label="`Edit ${props.block.label}`"
          title="Edit"
          data-testid="agenda-edit-btn"
          @click="emit('edit', props.block)"
        >
          <Pencil class="h-3.5 w-3.5" />
        </Button>

        <Button
          type="button"
          size="icon"
          variant="ghost"
          class="hidden sm:inline-flex h-7 w-7 text-muted-foreground hover:text-status-danger"
          :aria-label="`Delete ${props.block.label}`"
          title="Delete"
          data-testid="agenda-delete-btn"
          @click="emit('delete', props.block.id)"
        >
          <Trash2 class="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  </article>
</template>
