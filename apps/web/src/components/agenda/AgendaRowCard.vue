<script setup lang="ts">
import { computed } from 'vue';
import {
  MINUTES_PER_DAY,
  MUSCLE_GROUPS,
  computeClampedResize,
  durationMinutes,
  resolveBlockVisualStyle,
  type BlockStatus,
  type DonutLens,
  type TimeBlock,
} from '@trycycle/shared';
import {
  ArrowLeftRight,
  Check,
  Clock,
  Lock,
  Minus,
  Moon,
  Pencil,
  Plus,
  SkipForward,
  SlidersHorizontal,
  Trash2,
} from 'lucide-vue-next';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useProjectsStore } from '@/stores/projects';
import { useSettingsStore } from '@/stores/settings';
import { cn } from '@/lib/utils';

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
  }>(),
  {
    segmentPosition: null,
    use24HourClock: true,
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

const nonZeroMuscles = computed(() =>
  MUSCLE_GROUPS.filter((muscle) => props.block.statProfile[muscle] !== 0).map((muscle) => ({
    muscle,
    value: props.block.statProfile[muscle],
    swatch: settingsStore.activePalette.muscles[muscle],
  })),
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
    :class="
      cn(
        'relative flex overflow-hidden rounded-xl border bg-card/90 transition-colors',
        visualStyle.dashed ? 'border-dashed border-border' : 'border-border',
        props.block.status === 'skipped'
          ? 'opacity-60'
          : props.block.status === 'done'
            ? 'border-emerald-500/40 bg-emerald-500/[0.04]'
            : 'hover:border-primary/40',
      )
    "
  >
    <!-- CVD Lens Accent Bar -->
    <div
      class="w-1.5 shrink-0"
      data-testid="agenda-row-accent"
      :style="accentBarStyle"
      aria-hidden="true"
    />

    <div class="flex flex-1 flex-col gap-3 p-3.5 sm:p-4">
      <!-- Top Row: Time, Title & Metadata -->
      <div class="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div class="min-w-0 flex-1 space-y-1.5">
          <!-- Time Range + Status / Strictness / Overnight Badges -->
          <div class="flex flex-wrap items-center gap-1.5">
            <span
              class="inline-flex items-center gap-1 font-mono text-xs font-semibold text-foreground tabular-nums"
              data-testid="agenda-row-time"
            >
              <Clock class="h-3.5 w-3.5 text-muted-foreground" />
              {{ formatClock(props.segmentStartMinute) }} –
              {{ formatClock(props.segmentEndMinute) }}
            </span>

            <span class="text-xs text-muted-foreground tabular-nums">
              ({{ formatDuration(segmentDuration)
              }}<template v-if="props.isOvernight">
                of {{ formatDuration(totalDuration) }} total</template
              >)
            </span>

            <Badge
              v-if="props.isOvernight"
              variant="warning"
              class="text-[11px]"
              data-testid="agenda-overnight-badge"
            >
              <Moon class="h-3 w-3" />
              Overnight
              <span v-if="props.segmentPosition === 'morning'" class="opacity-80">· AM</span>
              <span v-else-if="props.segmentPosition === 'night'" class="opacity-80">· PM</span>
            </Badge>

            <Badge variant="secondary" class="capitalize text-[11px]">
              {{ visualStyle.roleLabel }}
            </Badge>

            <Badge variant="outline" class="capitalize text-[11px]">
              <Lock v-if="props.block.strictness === 'fixed'" class="h-3 w-3" />
              <ArrowLeftRight v-else class="h-3 w-3" />
              {{ props.block.strictness }}
            </Badge>

            <Badge
              :variant="
                props.block.status === 'done'
                  ? 'success'
                  : props.block.status === 'skipped'
                    ? 'warning'
                    : 'outline'
              "
              class="capitalize text-[11px]"
              data-testid="agenda-row-status"
            >
              {{ props.block.status }}
            </Badge>
          </div>

          <!-- Label & Linked Project -->
          <div class="flex flex-wrap items-baseline gap-2">
            <button
              type="button"
              class="text-left text-sm font-semibold text-foreground hover:text-primary transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
              :class="props.block.status === 'skipped' ? 'line-through text-muted-foreground' : ''"
              data-testid="agenda-row-title-btn"
              @click="emit('inspect', props.block)"
            >
              {{ props.block.label }}
            </button>
            <span v-if="linkedProject" class="text-xs text-muted-foreground">
              · {{ linkedProject.title }}
            </span>
            <span v-if="props.isOvernight" class="text-[11px] text-muted-foreground">
              Full span {{ formatClock(props.block.startMinute) }} →
              {{ formatClock(props.block.endMinute) }}
            </span>
          </div>

          <!-- 5-Stat Impact Chips -->
          <div v-if="nonZeroMuscles.length > 0" class="flex flex-wrap items-center gap-1.5 pt-0.5">
            <span
              v-for="item in nonZeroMuscles"
              :key="item.muscle"
              class="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize"
              :style="{
                backgroundColor: item.swatch.mutedBg,
                borderColor: item.swatch.stroke,
                color: item.swatch.text,
              }"
            >
              <span
                class="h-1.5 w-1.5 rounded-full"
                :style="{ backgroundColor: item.swatch.fill }"
              />
              {{ item.muscle }} {{ item.value > 0 ? `+${item.value}` : item.value }}
            </span>
          </div>
        </div>
      </div>

      <!-- Inline Touch-Friendly Action Controls -->
      <div
        class="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2.5"
      >
        <div class="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            :variant="props.block.status === 'done' ? 'default' : 'outline'"
            class="h-8 px-2.5 text-xs"
            :aria-pressed="props.block.status === 'done'"
            data-testid="agenda-done-btn"
            @click="toggleDone"
          >
            <Check class="h-3.5 w-3.5" />
            Done
          </Button>

          <Button
            type="button"
            size="sm"
            :variant="props.block.status === 'skipped' ? 'secondary' : 'outline'"
            class="h-8 px-2.5 text-xs"
            :aria-pressed="props.block.status === 'skipped'"
            data-testid="agenda-skip-btn"
            @click="toggleSkip"
          >
            <SkipForward class="h-3.5 w-3.5" />
            Skip
          </Button>

          <div
            class="inline-flex items-center rounded-md border border-border bg-background/60 p-0.5"
            role="group"
            :aria-label="`Adjust duration of ${props.block.label}`"
          >
            <Button
              type="button"
              size="sm"
              variant="ghost"
              class="h-7 px-2 text-xs tabular-nums"
              :disabled="!canShrink"
              :title="canShrink ? 'Shorten by 15 minutes' : 'Minimum duration (15m) reached'"
              data-testid="agenda-shrink-btn"
              @click="handleShrink"
            >
              <Minus class="h-3 w-3" />
              15m
            </Button>
            <span class="h-4 w-px bg-border" aria-hidden="true" />
            <Button
              type="button"
              size="sm"
              variant="ghost"
              class="h-7 px-2 text-xs tabular-nums"
              :disabled="!canGrow"
              :title="canGrow ? 'Extend by 15 minutes (clamped)' : 'Clamped against adjacent block'"
              data-testid="agenda-grow-btn"
              @click="handleGrow"
            >
              <Plus class="h-3 w-3" />
              15m
            </Button>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            class="h-8 px-2.5 text-xs"
            data-testid="agenda-inspect-btn"
            @click="emit('inspect', props.block)"
          >
            <ArrowLeftRight v-if="props.block.strictness === 'flexible'" class="h-3.5 w-3.5" />
            <SlidersHorizontal v-else class="h-3.5 w-3.5" />
            {{ props.block.strictness === 'flexible' ? 'Swap' : 'Inspect' }}
          </Button>

          <Button
            type="button"
            size="sm"
            variant="outline"
            class="h-8 px-2.5 text-xs"
            :aria-label="`Edit ${props.block.label}`"
            data-testid="agenda-edit-btn"
            @click="emit('edit', props.block)"
          >
            <Pencil class="h-3.5 w-3.5" />
            Edit
          </Button>

          <Button
            type="button"
            size="sm"
            variant="ghost"
            class="h-8 px-2.5 text-xs text-rose-300 hover:bg-destructive/15 hover:text-rose-200"
            :aria-label="`Delete ${props.block.label}`"
            data-testid="agenda-delete-btn"
            @click="emit('delete', props.block.id)"
          >
            <Trash2 class="h-3.5 w-3.5" />
            Delete
          </Button>
        </div>
      </div>
    </div>
  </article>
</template>
