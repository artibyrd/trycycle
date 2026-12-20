<script setup lang="ts">
import { computed } from 'vue';
import { MUSCLE_GROUPS, MUSCLE_LABELS, type MuscleGroup } from '@trycycle/shared';
import { CalendarDays, Clock, Compass, FolderKanban, Sparkles, Zap } from 'lucide-vue-next';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useSettingsStore } from '@/stores/settings';

const settingsStore = useSettingsStore();
const palette = computed(() => settingsStore.activePalette);

const MUSCLE_DESCRIPTIONS: Record<MuscleGroup, string> = {
  analytical: 'Deep coding, debugging, math, system design, and structured research.',
  creative: 'Writing, visual design, music, brainstorming, and open-ended synthesis.',
  executive: 'Planning, triage, admin, bills, decisions, and juggling logistics.',
  physical: 'Workouts, walks, chores, errands, and active movement.',
  social: 'Meetings, collaboration, mentoring, calls, and social outings.',
};
</script>

<template>
  <div class="mx-auto max-w-4xl space-y-5" data-testid="help-guide-view">
    <header class="flex flex-wrap items-end justify-between gap-2">
      <div>
        <div
          class="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-primary"
        >
          <Compass class="h-3.5 w-3.5" aria-hidden="true" />
          <span>Trycycle Guide</span>
        </div>
        <h1 class="mt-1 text-xl font-bold tracking-tight">How Trycycle Works</h1>
        <p class="mt-0.5 text-xs text-muted-foreground">
          Balance fixed commitments, unfinished side projects, and real recovery across one 24-hour
          solar dial.
        </p>
      </div>
      <Badge variant="outline" class="font-mono text-[11px]">
        Palette: {{ palette.label }} ({{ settingsStore.resolvedTheme }})
      </Badge>
    </header>

    <!-- 1. 24-Hour Solar Donut Clock -->
    <Card data-testid="help-clock-card">
      <CardHeader>
        <CardTitle class="flex items-center gap-2">
          <Clock aria-hidden="true" class="h-4 w-4 text-primary" />
          24-Hour Solar Donut Clock
        </CardTitle>
        <CardDescription>
          One full lap equals 24 hours aligned with the sun—no scrolling past midnight.
        </CardDescription>
      </CardHeader>
      <CardContent class="grid gap-5 md:grid-cols-2">
        <div class="space-y-2.5 text-xs text-muted-foreground leading-relaxed">
          <p>
            <strong class="text-foreground">Solar orientation:</strong> High noon (<span
              class="font-mono text-foreground"
              >12:00 / 12p</span
            >) sits at the top, midnight (<span class="font-mono text-foreground">00:00 / 12a</span
            >) at the bottom, sunrise on the left, and sunset on the right. Set your city in
            <strong>Settings</strong> to sync both the sky face and
            <strong>Auto Solar</strong> Light/Dark switching offline.
          </p>
          <p>
            <strong class="text-foreground">Direct manipulation:</strong> Drag any arc to shift in
            15-minute increments, drag edge handles to resize, or click any dashed
            <strong>Open Window</strong> for energy-ranked task suggestions.
          </p>
          <p>
            <strong class="text-foreground">Comparison Rings:</strong> Overlay up to 3 outer rings
            (<em>Yesterday</em>, <em>Last Same Weekday</em>, <em>Morning Plan</em>, or
            <em>Template Baseline</em>) from the Today options menu.
          </p>
        </div>

        <!-- Live Palette-Synced Block Key -->
        <div
          class="space-y-2 rounded-lg border border-border bg-surface-inset p-3.5 text-xs"
          data-testid="help-live-clock-key"
        >
          <div class="font-mono text-[10px] font-semibold uppercase tracking-wider text-primary">
            Live Block Key
          </div>

          <div class="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              class="h-4 w-6 rounded-[3px] shrink-0 border"
              :style="{
                backgroundColor: palette.blocked.fill,
                borderColor: palette.blocked.stroke,
                backgroundImage:
                  'repeating-linear-gradient(-45deg, transparent 0 2px, rgba(255,255,255,0.4) 2px 3.5px)',
              }"
            />
            <div>
              <span class="font-semibold text-foreground">Blocked</span>
              <span class="text-muted-foreground"> — Fixed commitments &amp; day job</span>
            </div>
          </div>

          <div class="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              class="h-4 w-6 rounded-[3px] shrink-0 border"
              :style="{
                backgroundColor: palette.rest.fill,
                borderColor: palette.rest.stroke,
              }"
            />
            <div>
              <span class="font-semibold text-foreground">Rest &amp; Sleep</span>
              <span class="text-muted-foreground"> — Sleep, breaks &amp; recovery</span>
            </div>
          </div>

          <div class="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              class="inline-flex h-4 w-6 overflow-hidden rounded-[3px] shrink-0 border border-border"
            >
              <span
                v-for="muscle in MUSCLE_GROUPS"
                :key="muscle"
                class="flex-1 h-full"
                :style="{ backgroundColor: palette.muscles[muscle].fill }"
              />
            </span>
            <div>
              <span class="font-semibold text-foreground">Project &amp; Routine</span>
              <span class="text-muted-foreground"> — Colored by primary muscle</span>
            </div>
          </div>

          <div class="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              class="h-4 w-6 rounded-[3px] shrink-0 border border-dashed border-muted-foreground/80 bg-background/60"
            />
            <div>
              <span class="font-semibold text-foreground">Fixed vs. Flexible</span>
              <span class="text-muted-foreground">
                — Solid rim = protected anchor · Dashed = swappable or open window
              </span>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>

    <!-- 2. 5 Cognitive Muscle Reserves -->
    <Card data-testid="help-energy-card">
      <CardHeader>
        <CardTitle class="flex items-center gap-2">
          <Zap aria-hidden="true" class="h-4 w-4 text-primary" />
          5 Cognitive Muscle Reserves
        </CardTitle>
        <CardDescription>
          Activities drain (-3 to -1/hr) or refresh (+1 to +3/hr) five independent energy pools so
          you can switch gears instead of burning out.
        </CardDescription>
      </CardHeader>
      <CardContent class="space-y-4">
        <div class="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          <div
            v-for="muscle in MUSCLE_GROUPS"
            :key="muscle"
            class="rounded-lg border border-border bg-surface-inset p-2.5 space-y-1"
          >
            <div class="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <span
                aria-hidden="true"
                class="h-2 w-2 rounded-full shrink-0"
                :style="{ backgroundColor: palette.muscles[muscle].fill }"
              />
              <span>{{ MUSCLE_LABELS[muscle] }}</span>
            </div>
            <p class="text-[11px] text-muted-foreground leading-snug">
              {{ MUSCLE_DESCRIPTIONS[muscle] }}
            </p>
          </div>
        </div>

        <div class="grid gap-3 md:grid-cols-3 text-xs text-muted-foreground">
          <div class="rounded-lg border border-border bg-surface-inset/70 p-3">
            <div class="font-semibold text-foreground">Now Bar, EOD Tick &amp; Red Zone</div>
            <p class="mt-1 leading-relaxed">
              The filled bar shows your reserve <strong>now</strong>; the crisp vertical tick marks
              your projected <strong>end-of-day (EOD)</strong> level. Dropping below
              <strong class="text-status-danger">30%</strong> carries fatigue into tomorrow morning.
            </p>
          </div>
          <div class="rounded-lg border border-border bg-surface-inset/70 p-3">
            <div class="font-semibold text-foreground">Context-Switching Tax</div>
            <p class="mt-1 leading-relaxed">
              Scheduling back-to-back blocks from different projects (or a day-job block into a
              project) that drain the <em>same</em> muscle applies extra fatigue and lowers ranking
              priority.
            </p>
          </div>
          <div class="rounded-lg border border-border bg-surface-inset/70 p-3">
            <div class="font-semibold text-foreground">Context-Saving Bonus</div>
            <p class="mt-1 leading-relaxed">
              Recently worked, unfinished <strong>Stepping-Stone Tasks</strong> earn a time-decaying
              boost once their primary muscle recovers—helping you finish warm work before starting
              new threads.
            </p>
          </div>
        </div>
      </CardContent>
    </Card>

    <!-- 3. Daily Loop & Projects/Templates -->
    <div class="grid gap-5 md:grid-cols-2">
      <Card data-testid="help-daily-loop-card">
        <CardHeader>
          <CardTitle class="flex items-center gap-2">
            <Sparkles aria-hidden="true" class="h-4 w-4 text-primary" />
            The Daily Loop
          </CardTitle>
          <CardDescription>
            Three lightweight check-ins keep your schedule realistic all day.
          </CardDescription>
        </CardHeader>
        <CardContent class="space-y-2.5 text-xs text-muted-foreground leading-relaxed">
          <div>
            <strong class="text-foreground">1. Morning Check-In:</strong> Confirm your Day Template
            (or override today), tweak starting energy if you slept poorly, and stamp fixed anchors
            onto the clock.
          </div>
          <div>
            <strong class="text-foreground">2. Auto-Fill &amp; Mid-Day Replan:</strong> Let Trycycle
            propose balanced stepping-stones for open windows with live EOD reserve previews—or
            replan cleanly when meetings run late.
          </div>
          <div>
            <strong class="text-foreground">3. Evening Wrap-Up:</strong> Reconcile done/skipped
            blocks, jot down a <em>“where I left off”</em> breadcrumb note on unfinished tasks, and
            record ending reserves for tomorrow.
          </div>
        </CardContent>
      </Card>

      <Card data-testid="help-projects-templates-card">
        <CardHeader>
          <CardTitle class="flex items-center gap-2">
            <FolderKanban aria-hidden="true" class="h-4 w-4 text-primary" />
            Projects &amp; Day Templates
          </CardTitle>
          <CardDescription>
            Separate what you want to finish from the reusable shape of your week.
          </CardDescription>
        </CardHeader>
        <CardContent class="space-y-2.5 text-xs text-muted-foreground leading-relaxed">
          <div>
            <strong class="text-foreground">Projects vs. Recurring:</strong> Finite
            <strong>Projects</strong> hold completable Stepping-Stone Tasks (with optional
            prerequisites). <strong>Recurring</strong> projects hold habits/chores whose completions
            are tracked per calendar occurrence so the task stays reusable.
          </div>
          <div class="flex items-start gap-1.5">
            <CalendarDays class="h-3.5 w-3.5 text-primary shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              <strong class="text-foreground">Day Templates &amp; Date Overrides:</strong> Map
              reusable skeletons (<em>Workday</em>, <em>Weekend</em>, <em>Day Off</em>) to weekdays,
              and add as many individual calendar date overrides as needed for holidays or travel.
            </span>
          </div>
        </CardContent>
      </Card>
    </div>
  </div>
</template>
