<script setup lang="ts">
import { computed, inject, ref, watch } from 'vue';
import { routeLocationKey, routerKey } from 'vue-router';
import { MUSCLE_GROUPS, MUSCLE_LABELS, type MuscleGroup } from '@trycycle/shared';
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  Compass,
  FolderKanban,
  Sun,
} from 'lucide-vue-next';
import { Button } from '@/components/ui/button';
import { useSettingsStore } from '@/stores/settings';

const settingsStore = useSettingsStore();
const route = inject(routeLocationKey, null);
const router = inject(routerKey, null);

const palette = computed(() => settingsStore.activePalette);
const resolvedSurface = computed(() => settingsStore.resolvedTheme);

interface TourStepMeta {
  num: number;
  title: string;
  subtitle: string;
  nextLabel: string;
}

const STEPS: readonly TourStepMeta[] = [
  { num: 1, title: 'The 24h Clock', subtitle: 'Orientation', nextLabel: 'Next: 5 Reserves' },
  { num: 2, title: '5 Reserves', subtitle: 'Fatigue math', nextLabel: 'Next: Daily Loop' },
  { num: 3, title: 'Daily Loop', subtitle: '3 calm beats', nextLabel: 'Next: Build & Reuse' },
  { num: 4, title: 'Build & Reuse', subtitle: 'Templates & tasks', nextLabel: 'Open Today' },
] as const;

function parseStepQuery(raw: unknown): number {
  const val = Array.isArray(raw) ? raw[0] : raw;
  const num = Number(val);
  if (Number.isInteger(num) && num >= 1 && num <= STEPS.length) {
    return num - 1;
  }
  return 0;
}

const currentStep = ref<number>(parseStepQuery(route?.query.step));

watch(
  () => route?.query.step,
  (stepParam) => {
    if (stepParam !== undefined) {
      currentStep.value = parseStepQuery(stepParam);
    }
  },
);

function goToStep(index: number): void {
  const clamped = Math.max(0, Math.min(STEPS.length - 1, index));
  currentStep.value = clamped;
  if (router && route?.path === '/help') {
    void router.replace({ path: '/help', query: { step: String(clamped + 1) } });
  }
}

function handleNext(): void {
  if (currentStep.value < STEPS.length - 1) {
    goToStep(currentStep.value + 1);
    return;
  }
  if (router) {
    void router.push('/');
  }
}

function navigateTo(path: string): void {
  if (router) {
    void router.push(path);
  }
}

type ClockFocusKey = 'sleep' | 'blocked' | 'work' | 'open';
const clockFocus = ref<ClockFocusKey>('sleep');

const CLOCK_FOCUS_NOTES: Record<ClockFocusKey, string> = {
  sleep: 'Deep Twilight Indigo = Sleep, breaks & recovery.',
  blocked: 'Hatched Slate = Fixed commitments (day job, appointments).',
  work: 'Vivid Muscle Color = Active routine or project work.',
  open: 'Dashed Open Arc = Click any open gap for ranked task suggestions.',
};

const CLOCK_FOCUS_CHIPS: readonly { key: ClockFocusKey; label: string }[] = [
  { key: 'sleep', label: 'Sleep' },
  { key: 'blocked', label: 'Blocked' },
  { key: 'work', label: 'Active' },
  { key: 'open', label: 'Open Gap' },
];

type SimScenario = 'coding' | 'walk';
const simScenario = ref<SimScenario>('coding');

interface SimMetric {
  now: number;
  eod: number;
}

const SIM_DATA: Record<SimScenario, Record<MuscleGroup, SimMetric>> = {
  coding: {
    analytical: { now: 76, eod: 24 },
    executive: { now: 82, eod: 62 },
    social: { now: 90, eod: 90 },
    creative: { now: 88, eod: 78 },
    physical: { now: 84, eod: 84 },
  },
  walk: {
    analytical: { now: 58, eod: 72 },
    executive: { now: 70, eod: 76 },
    social: { now: 85, eod: 85 },
    creative: { now: 82, eod: 92 },
    physical: { now: 90, eod: 54 },
  },
};

const simRows = computed(() =>
  MUSCLE_GROUPS.map((muscle) => {
    const metric = SIM_DATA[simScenario.value][muscle];
    const swatch = palette.value.muscles[muscle];
    return {
      muscle,
      label: MUSCLE_LABELS[muscle],
      now: metric.now,
      eod: metric.eod,
      inRedZone: metric.eod < 30,
      fill: swatch.fill,
    };
  }),
);
</script>

<template>
  <div class="mx-auto max-w-4xl space-y-5">
    <!-- Compact Page Header -->
    <div class="flex flex-wrap items-end justify-between gap-3">
      <div>
        <div
          class="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-primary"
        >
          <Compass class="h-3.5 w-3.5" aria-hidden="true" />
          <span>Trycycle Orientation</span>
        </div>
        <h1 class="mt-1 font-display text-2xl font-bold tracking-tight text-foreground">
          How Trycycle Works
        </h1>
        <p class="mt-0.5 text-sm text-muted-foreground">
          Four quick interactive steps to read your 24-hour clock and balance your 5 reserves.
        </p>
      </div>

      <span
        data-testid="help-active-palette-pill"
        class="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 font-mono text-[11px] text-muted-foreground"
      >
        Palette:
        <strong class="text-foreground">{{ palette.label }}</strong> ({{ resolvedSurface }})
      </span>
    </div>

    <!-- Option A: 4-Step Interactive Tour Card -->
    <section
      data-testid="help-tour-card"
      class="overflow-hidden rounded-xl border border-border bg-card shadow-sm"
    >
      <!-- Progress Rail -->
      <div
        role="tablist"
        aria-label="Trycycle orientation steps"
        class="grid grid-cols-2 border-b border-border bg-surface-elevated/60 sm:grid-cols-4"
      >
        <button
          v-for="(step, idx) in STEPS"
          :key="step.num"
          type="button"
          role="tab"
          :aria-selected="currentStep === idx"
          :data-testid="`help-step-tab-${step.num}`"
          class="flex items-center gap-2.5 border-b-2 px-3.5 py-3 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          :class="
            currentStep === idx
              ? 'border-primary bg-card text-foreground'
              : 'border-transparent text-muted-foreground hover:bg-accent/50 hover:text-foreground'
          "
          @click="goToStep(idx)"
        >
          <span
            class="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border font-mono text-[11px] font-bold"
            :class="
              currentStep === idx
                ? 'border-primary bg-primary text-primary-foreground'
                : idx < currentStep
                  ? 'border-status-success/60 bg-status-success/15 text-status-success'
                  : 'border-border text-muted-foreground'
            "
          >
            <Check v-if="idx < currentStep" class="h-3 w-3" aria-hidden="true" />
            <span v-else>{{ step.num }}</span>
          </span>
          <span class="min-w-0">
            <span class="block truncate text-xs font-semibold leading-tight">{{ step.title }}</span>
            <span class="block truncate text-[10.5px] text-muted-foreground">{{
              step.subtitle
            }}</span>
          </span>
        </button>
      </div>

      <!-- Active Step Stage -->
      <div class="min-h-[340px] p-5 sm:p-6">
        <!-- STEP 1: The 24h Solar Clock -->
        <div
          v-if="currentStep === 0"
          data-testid="help-step-panel-1"
          class="grid items-center gap-6 md:grid-cols-[260px_1fr]"
        >
          <div
            data-testid="help-live-clock-key"
            class="flex flex-col items-center gap-3 rounded-xl border border-border bg-surface-inset p-4"
          >
            <svg
              viewBox="0 0 200 200"
              class="h-44 w-44"
              role="img"
              aria-label="Interactive 24-hour solar clock diagram"
            >
              <defs>
                <pattern
                  id="help-mini-blocked-hatch"
                  width="6"
                  height="6"
                  patternUnits="userSpaceOnUse"
                  patternTransform="rotate(45)"
                >
                  <rect width="6" height="6" :fill="palette.blocked.fill" />
                  <line
                    x1="0"
                    y1="0"
                    x2="0"
                    y2="6"
                    :stroke="palette.blocked.stroke"
                    stroke-width="2"
                  />
                </pattern>
              </defs>
              <circle
                cx="100"
                cy="100"
                r="72"
                fill="none"
                stroke="var(--border)"
                stroke-width="20"
                stroke-dasharray="4 4"
                class="cursor-pointer"
                @click="clockFocus = 'open'"
              />
              <!-- Sleep (bottom-left overnight arc) -->
              <path
                d="M 100 172 A 72 72 0 0 1 32 76"
                fill="none"
                :stroke="palette.rest.fill"
                :stroke-width="clockFocus === 'sleep' ? 24 : 20"
                class="cursor-pointer transition-all"
                @click="clockFocus = 'sleep'"
              />
              <!-- Blocked (midday top arc) -->
              <path
                d="M 62 39 A 72 72 0 0 1 158 57"
                fill="none"
                stroke="url(#help-mini-blocked-hatch)"
                :stroke-width="clockFocus === 'blocked' ? 24 : 20"
                class="cursor-pointer transition-all"
                @click="clockFocus = 'blocked'"
              />
              <!-- Active Work (afternoon right arc) -->
              <path
                d="M 169 80 A 72 72 0 0 1 154 148"
                fill="none"
                :stroke="palette.muscles.physical.fill"
                :stroke-width="clockFocus === 'work' ? 24 : 20"
                class="cursor-pointer transition-all"
                @click="clockFocus = 'work'"
              />
              <circle
                cx="100"
                cy="100"
                r="45"
                fill="var(--card)"
                stroke="var(--border)"
                stroke-width="1"
              />
              <text
                x="100"
                y="16"
                text-anchor="middle"
                fill="var(--primary)"
                font-size="8.5"
                font-weight="700"
                class="font-mono"
              >
                12:00 NOON
              </text>
              <text
                x="100"
                y="194"
                text-anchor="middle"
                fill="var(--muted-foreground)"
                font-size="8.5"
                class="font-mono"
              >
                00:00
              </text>
              <text
                x="100"
                y="98"
                text-anchor="middle"
                fill="var(--foreground)"
                font-size="13"
                font-weight="700"
                class="font-mono"
              >
                14:30
              </text>
              <text
                x="100"
                y="112"
                text-anchor="middle"
                fill="var(--muted-foreground)"
                font-size="8.5"
              >
                9h 30m left
              </text>
            </svg>

            <p
              data-testid="help-clock-focus-caption"
              class="min-h-[2.25rem] text-center text-[11.5px] leading-snug text-foreground"
            >
              {{ CLOCK_FOCUS_NOTES[clockFocus] }}
            </p>

            <div class="flex flex-wrap justify-center gap-1.5">
              <button
                v-for="chip in CLOCK_FOCUS_CHIPS"
                :key="chip.key"
                type="button"
                :data-testid="`help-clock-chip-${chip.key}`"
                class="rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors cursor-pointer"
                :class="
                  clockFocus === chip.key
                    ? 'border-primary bg-primary/15 text-primary'
                    : 'border-border bg-card text-muted-foreground hover:text-foreground'
                "
                @click="clockFocus = chip.key"
              >
                {{ chip.label }}
              </button>
            </div>
          </div>

          <div class="space-y-4">
            <div>
              <span class="text-[11px] font-semibold uppercase tracking-[0.12em] text-primary">
                Step 1 · Orientation
              </span>
              <h2 class="mt-1 font-display text-xl font-bold tracking-tight text-foreground">
                One full lap equals 24 hours aligned with the sun
              </h2>
              <p class="mt-1.5 text-sm text-muted-foreground">
                High noon sits at the top and midnight at the bottom, so overnight sleep reads as
                one continuous arc without splitting across two days.
              </p>
            </div>

            <ul class="space-y-2.5 text-xs text-muted-foreground">
              <li class="flex items-start gap-2.5">
                <span
                  aria-hidden="true"
                  class="mt-0.5 h-4 w-5 shrink-0 rounded-[4px] border"
                  :style="{
                    backgroundColor: palette.blocked.fill,
                    borderColor: palette.blocked.stroke,
                    backgroundImage:
                      'repeating-linear-gradient(-45deg, transparent 0 2px, rgba(255,255,255,0.4) 2px 3.5px)',
                  }"
                />
                <span>
                  <strong class="text-foreground">Blocked (hatched slate):</strong> Fixed
                  obligations like your day job or appointments.
                </span>
              </li>
              <li class="flex items-start gap-2.5">
                <span
                  aria-hidden="true"
                  class="mt-0.5 h-4 w-5 shrink-0 rounded-[4px] border"
                  :style="{
                    backgroundColor: palette.rest.fill,
                    borderColor: palette.rest.stroke,
                  }"
                />
                <span>
                  <strong class="text-foreground">Rest &amp; Sleep (twilight indigo):</strong>
                  Recovery blocks that recharge your cognitive reserves.
                </span>
              </li>
              <li class="flex items-start gap-2.5">
                <span
                  aria-hidden="true"
                  class="mt-0.5 inline-flex h-4 w-5 shrink-0 overflow-hidden rounded-[4px] border border-border"
                >
                  <span
                    v-for="muscle in MUSCLE_GROUPS"
                    :key="muscle"
                    class="flex-1 h-full"
                    :style="{ backgroundColor: palette.muscles[muscle].fill }"
                  />
                </span>
                <span>
                  <strong class="text-foreground">Active Work (muscle colors):</strong> Drag any arc
                  to shift in 15m steps, or click dashed open gaps for ranked suggestions.
                </span>
              </li>
            </ul>
          </div>
        </div>

        <!-- STEP 2: 5 Cognitive Muscle Reserves -->
        <div
          v-else-if="currentStep === 1"
          data-testid="help-step-panel-2"
          class="grid items-center gap-6 md:grid-cols-[280px_1fr]"
        >
          <div class="space-y-3 rounded-xl border border-border bg-surface-inset p-4">
            <div
              class="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground"
            >
              Try scheduling an activity
            </div>

            <div class="grid grid-cols-2 gap-1 rounded-lg border border-border bg-card p-1">
              <button
                type="button"
                data-testid="help-sim-coding"
                class="rounded-md px-2 py-1.5 text-xs font-semibold transition-colors cursor-pointer"
                :class="
                  simScenario === 'coding'
                    ? 'bg-primary/15 text-primary'
                    : 'text-muted-foreground hover:text-foreground'
                "
                @click="simScenario = 'coding'"
              >
                2h Deep Coding
              </button>
              <button
                type="button"
                data-testid="help-sim-walk"
                class="rounded-md px-2 py-1.5 text-xs font-semibold transition-colors cursor-pointer"
                :class="
                  simScenario === 'walk'
                    ? 'bg-primary/15 text-primary'
                    : 'text-muted-foreground hover:text-foreground'
                "
                @click="simScenario = 'walk'"
              >
                1h Brisk Walk
              </button>
            </div>

            <div class="space-y-2.5 pt-1">
              <div v-for="row in simRows" :key="row.muscle" class="space-y-1">
                <div class="flex items-center justify-between text-[11px]">
                  <span class="inline-flex items-center gap-1.5 font-medium text-foreground">
                    <span
                      class="h-2 w-2 rounded-full"
                      :style="{ backgroundColor: row.fill }"
                      aria-hidden="true"
                    />
                    {{ row.label }}
                  </span>
                  <span
                    class="font-mono tabular-nums"
                    :class="
                      row.inRedZone ? 'font-semibold text-status-danger' : 'text-muted-foreground'
                    "
                  >
                    {{ row.now }}% → {{ row.eod }}%
                  </span>
                </div>
                <div class="relative h-2 w-full rounded-[2px] bg-secondary">
                  <div
                    class="h-full rounded-[2px] transition-all duration-200"
                    :style="{
                      width: `${row.now}%`,
                      backgroundColor: row.inRedZone ? 'var(--status-danger)' : row.fill,
                    }"
                  />
                  <span
                    class="pointer-events-none absolute -top-0.5 -bottom-0.5 w-px bg-status-danger/65"
                    style="left: 30%"
                    aria-hidden="true"
                  />
                  <span
                    class="pointer-events-none absolute -top-0.5 -bottom-0.5 w-[2px] rounded-full bg-foreground transition-all duration-200"
                    :style="{ left: `${row.eod}%` }"
                    aria-hidden="true"
                  />
                </div>
              </div>
            </div>

            <p
              data-testid="help-sim-verdict"
              class="text-[11px] leading-snug"
              :class="simScenario === 'coding' ? 'text-status-danger' : 'text-status-success'"
            >
              {{
                simScenario === 'coding'
                  ? 'Analytical EOD dips below 30% — Trycycle suggests switching gears.'
                  : 'Physical drops gently while Analytical & Creative recharge!'
              }}
            </p>
          </div>

          <div class="space-y-4">
            <div>
              <span class="text-[11px] font-semibold uppercase tracking-[0.12em] text-primary">
                Step 2 · Energy Balance
              </span>
              <h2 class="mt-1 font-display text-xl font-bold tracking-tight text-foreground">
                Switch gears instead of burning out one muscle
              </h2>
              <p class="mt-1.5 text-sm text-muted-foreground">
                Your 5 reserves run left-to-right from structured desk work (Analytical, Executive,
                Social) to expressive and embodied counterweights (Creative, Physical).
              </p>
            </div>

            <ul class="space-y-2.5 text-xs text-muted-foreground">
              <li>
                <strong class="text-foreground">Filled bar = Now · Vertical tick = EOD:</strong>
                Preview your projected end-of-day fatigue before committing to a block.
              </li>
              <li>
                <strong class="text-foreground">Stay above 30%:</strong> Dropping into the red zone
                carries fatigue into tomorrow morning's starting reserves.
              </li>
              <li>
                <strong class="text-foreground">Click any muscle on Today:</strong> Filter open-gap
                suggestions to tasks that match that specific gear.
              </li>
            </ul>
          </div>
        </div>

        <!-- STEP 3: Daily Loop -->
        <div
          v-else-if="currentStep === 2"
          data-testid="help-step-panel-3"
          class="grid items-center gap-6 md:grid-cols-[260px_1fr]"
        >
          <div class="space-y-2.5 rounded-xl border border-border bg-surface-inset p-4">
            <div class="rounded-lg border border-border bg-card p-3">
              <div class="font-mono text-[10.5px] font-bold uppercase tracking-wider text-primary">
                01 · Morning (10s)
              </div>
              <div class="mt-0.5 text-xs font-semibold text-foreground">
                Calibrate energy &amp; load template
              </div>
            </div>
            <div class="rounded-lg border border-border bg-card p-3">
              <div
                class="font-mono text-[10.5px] font-bold uppercase tracking-wider text-status-success"
              >
                02 · Live Day
              </div>
              <div class="mt-0.5 text-xs font-semibold text-foreground">
                Fill open gaps or drag arcs
              </div>
            </div>
            <div class="rounded-lg border border-border bg-card p-3">
              <div
                class="font-mono text-[10.5px] font-bold uppercase tracking-wider"
                :style="{ color: palette.rest.stroke }"
              >
                03 · Evening (20s)
              </div>
              <div class="mt-0.5 text-xs font-semibold text-foreground">
                Wrap up &amp; drop breadcrumbs
              </div>
            </div>
          </div>

          <div class="space-y-4">
            <div>
              <span class="text-[11px] font-semibold uppercase tracking-[0.12em] text-primary">
                Step 3 · Daily Flow
              </span>
              <h2 class="mt-1 font-display text-xl font-bold tracking-tight text-foreground">
                Three tiny beats—zero micromanagement
              </h2>
              <p class="mt-1.5 text-sm text-muted-foreground">
                Trycycle adapts when your day shifts instead of piling up overdue red checklists.
              </p>
            </div>

            <ul class="space-y-2.5 text-xs text-muted-foreground">
              <li>
                <strong class="text-foreground">Morning Check-In:</strong> Confirm starting energy
                and draft today's plan from your weekday template (or pick a holiday override).
              </li>
              <li>
                <strong class="text-foreground">During the day:</strong> Click any block to mark
                Done, nudge ±15m, or swap a flexible slot with a better-fit task.
              </li>
              <li>
                <strong class="text-foreground">Evening Wrap-Up:</strong> Drop a 1-line
                <em>Where I Left Off</em> note on unfinished work to keep momentum warm tomorrow.
              </li>
            </ul>
          </div>
        </div>

        <!-- STEP 4: Templates & Projects -->
        <div
          v-else
          data-testid="help-step-panel-4"
          class="grid items-center gap-6 md:grid-cols-[260px_1fr]"
        >
          <div class="space-y-2.5 rounded-xl border border-border bg-surface-inset p-4">
            <div class="rounded-lg border border-border bg-card p-3">
              <div class="flex items-center gap-2 text-xs font-semibold text-foreground">
                <CalendarDays class="h-4 w-4 text-primary" aria-hidden="true" />
                <span>Day Templates</span>
              </div>
              <p class="mt-1 text-[11px] text-muted-foreground">
                Workday, Weekend &amp; Day Off skeletons plus specific date overrides.
              </p>
            </div>
            <div class="text-center font-mono text-[11px] text-muted-foreground">
              ↓ fills open gaps with ↓
            </div>
            <div class="rounded-lg border border-border bg-card p-3">
              <div class="flex items-center gap-2 text-xs font-semibold text-foreground">
                <FolderKanban class="h-4 w-4 text-primary" aria-hidden="true" />
                <span>Projects &amp; Tasks</span>
              </div>
              <p class="mt-1 text-[11px] text-muted-foreground">
                Bite-sized S / M / L tasks ranked automatically by live energy.
              </p>
            </div>
          </div>

          <div class="space-y-4">
            <div>
              <span class="text-[11px] font-semibold uppercase tracking-[0.12em] text-primary">
                Step 4 · Set It Up Once
              </span>
              <h2 class="mt-1 font-display text-xl font-bold tracking-tight text-foreground">
                Templates hold your rhythm; Projects hold your goals
              </h2>
              <p class="mt-1.5 text-sm text-muted-foreground">
                You never have to rebuild tomorrow from a blank calendar.
              </p>
            </div>

            <ul class="space-y-2.5 text-xs text-muted-foreground">
              <li>
                <strong class="text-foreground">Day Templates:</strong> Map sleep, work, and regular
                routines once; assign weekdays or override holidays/PTO dates freely.
              </li>
              <li>
                <strong class="text-foreground">Side Projects:</strong> Break goals into 30–120m
                tasks with optional prerequisites—Trycycle surfaces the best next task for each open
                window.
              </li>
            </ul>

            <div class="flex flex-wrap gap-2 pt-1">
              <Button
                type="button"
                size="sm"
                variant="outline"
                data-testid="help-jump-templates"
                @click="navigateTo('/templates')"
              >
                <CalendarDays class="h-3.5 w-3.5" aria-hidden="true" />
                Open Templates
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                data-testid="help-jump-projects"
                @click="navigateTo('/projects')"
              >
                <FolderKanban class="h-3.5 w-3.5" aria-hidden="true" />
                Open Projects
              </Button>
            </div>
          </div>
        </div>
      </div>

      <!-- Stepper Footer Navigation -->
      <div
        class="flex items-center justify-between gap-3 border-t border-border bg-surface-elevated/60 px-5 py-3.5"
      >
        <Button
          type="button"
          variant="ghost"
          size="sm"
          data-testid="help-tour-prev"
          :class="currentStep === 0 ? 'invisible' : ''"
          @click="goToStep(currentStep - 1)"
        >
          <ArrowLeft class="h-3.5 w-3.5" aria-hidden="true" />
          Back
        </Button>

        <span
          data-testid="help-tour-progress"
          class="font-mono text-[11px] text-muted-foreground tabular-nums"
        >
          Step {{ currentStep + 1 }} of {{ STEPS.length }}
        </span>

        <Button type="button" size="sm" data-testid="help-tour-next" @click="handleNext">
          <Sun v-if="currentStep === STEPS.length - 1" class="h-3.5 w-3.5" aria-hidden="true" />
          <span>{{ STEPS[currentStep]!.nextLabel }}</span>
          <ArrowRight
            v-if="currentStep < STEPS.length - 1"
            class="h-3.5 w-3.5"
            aria-hidden="true"
          />
        </Button>
      </div>
    </section>
  </div>
</template>
