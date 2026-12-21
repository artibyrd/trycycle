<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue';
import {
  LIGHT_MUSCLE_PALETTES,
  MUSCLE_GROUPS,
  MUSCLE_LABELS,
  MUSCLE_PALETTES,
  PALETTE_IDS,
  type MuscleGroup,
  type PaletteId,
  type ThemeMode,
} from '@trycycle/shared';
import {
  Clock,
  MapPin,
  Monitor,
  Moon,
  Palette,
  RotateCcw,
  Save,
  Sun,
  SunMoon,
  Trash2,
} from 'lucide-vue-next';
import SessionSyncBackupCard from '@/components/settings/SessionSyncBackupCard.vue';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import type { CityEntry } from '@/data/cityData';
import { activeEditionRef } from '@/edition';
import { useSettingsStore } from '@/stores/settings';
import { getSunTimes } from '@/utils/sunTimes';
import { formatFractionalHour } from '@/utils/timeFormat';

const activeEdition = activeEditionRef;
const settingsStore = useSettingsStore();

const idPrefix = useId();
const citySearchId = `${idPrefix}-city-search`;
const customLabelId = `${idPrefix}-custom-label`;
const customLatId = `${idPrefix}-custom-lat`;
const customLngId = `${idPrefix}-custom-lng`;
const customErrorId = `${idPrefix}-custom-error`;
const palettePresetSelectId = `${idPrefix}-palette-preset`;

const cityQuery = ref('');
const cityResults = ref<CityEntry[]>([]);
const customLabel = ref('');
const customLat = ref('');
const customLng = ref('');
const customCoordError = ref<string | null>(null);
const isSavingCustomPreset = ref(false);
const customPresetName = ref('');

watch(cityQuery, async (q) => {
  if (!q.trim()) {
    cityResults.value = [];
    return;
  }
  const { searchCities } = await import('@/data/cityData');
  cityResults.value = searchCities(q, 8);
});

const sunPreview = computed(() => getSunTimes(settingsStore.location, new Date()));

const previewPalettes = computed(() =>
  settingsStore.resolvedTheme === 'light' ? LIGHT_MUSCLE_PALETTES : MUSCLE_PALETTES,
);

const themeOptions: ReadonlyArray<{
  mode: ThemeMode;
  label: string;
  caption: string;
  icon: typeof SunMoon;
}> = [
  { mode: 'solar', label: 'Auto Solar', caption: 'Sunrise–sunset sync', icon: SunMoon },
  { mode: 'dark', label: 'Dark', caption: 'Velodrome Carbon dark', icon: Moon },
  { mode: 'light', label: 'Light', caption: 'Warm alabaster light', icon: Sun },
  { mode: 'system', label: 'System', caption: 'Follow OS preference', icon: Monitor },
];

function formatHour(hour: number): string {
  return formatFractionalHour(hour, settingsStore.use24HourClock);
}

async function selectCity(city: CityEntry): Promise<void> {
  await settingsStore.setLocation({
    name: city.name,
    country: city.country,
    latitude: city.lat,
    longitude: city.lng,
  });
  cityQuery.value = '';
  cityResults.value = [];
  customCoordError.value = null;
}

async function saveCustomCoordinates(): Promise<void> {
  customCoordError.value = null;
  const lat = Number(customLat.value);
  const lng = Number(customLng.value);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    customCoordError.value = 'Latitude must be between -90 and 90.';
    return;
  }
  if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
    customCoordError.value = 'Longitude must be between -180 and 180.';
    return;
  }
  const name = customLabel.value.trim() || `Custom (${lat.toFixed(2)}, ${lng.toFixed(2)})`;
  await settingsStore.setLocation({
    name,
    latitude: lat,
    longitude: lng,
  });
  customLabel.value = '';
  customLat.value = '';
  customLng.value = '';
}

const selectedPresetOption = computed<string>(() => {
  if (settingsStore.activeCustomPaletteId) {
    return `saved:${settingsStore.activeCustomPaletteId}`;
  }
  if (settingsStore.isUnsavedCustomPalette) {
    return 'custom:unsaved';
  }
  return `preset:${settingsStore.paletteId}`;
});

async function onPresetSelectChange(event: Event): Promise<void> {
  const select = event.target as HTMLSelectElement | null;
  const value = select?.value ?? '';
  isSavingCustomPreset.value = false;
  customPresetName.value = '';
  if (value.startsWith('preset:')) {
    const presetId = value.slice('preset:'.length) as PaletteId;
    if (PALETTE_IDS.includes(presetId)) {
      await settingsStore.setPalette(presetId);
    }
    return;
  }
  if (value.startsWith('saved:')) {
    const savedId = value.slice('saved:'.length);
    await settingsStore.selectSavedCustomPalette(savedId);
  }
}

async function onCustomColorInput(muscle: MuscleGroup, event: Event): Promise<void> {
  const input = event.target as HTMLInputElement | null;
  if (!input?.value) return;
  await settingsStore.setCustomMuscleColor(muscle, input.value);
}

async function saveCustomPreset(): Promise<void> {
  const created = await settingsStore.saveCurrentAsCustomPalette(customPresetName.value);
  if (created) {
    isSavingCustomPreset.value = false;
    customPresetName.value = '';
  }
}

async function deleteActiveSavedPreset(): Promise<void> {
  if (!settingsStore.activeCustomPaletteId) return;
  await settingsStore.deleteSavedCustomPalette(settingsStore.activeCustomPaletteId);
}

async function resetCustomPaletteColors(): Promise<void> {
  isSavingCustomPreset.value = false;
  customPresetName.value = '';
  await settingsStore.clearCustomPaletteColors();
}

async function selectTimeFormat(use24Hour: boolean): Promise<void> {
  await settingsStore.setUse24HourClock(use24Hour);
}

async function selectThemeMode(mode: ThemeMode): Promise<void> {
  await settingsStore.setThemeMode(mode);
}
</script>

<template>
  <div class="mx-auto max-w-4xl space-y-5">
    <header>
      <h1 class="text-xl font-bold tracking-tight">Settings</h1>
      <p class="text-xs text-muted-foreground mt-0.5">
        Appearance &amp; solar theme, clock &amp; solar sky, color-vision palette, sync, and
        backups.
      </p>
    </header>

    <!-- Card 1: Appearance & Solar Auto-Theme -->
    <Card data-testid="settings-theme-card">
      <CardHeader>
        <CardTitle class="flex items-center gap-2">
          <SunMoon aria-hidden="true" class="h-4 w-4 text-primary" />
          Appearance &amp; Solar Theme
        </CardTitle>
        <CardDescription>
          Switch manually between Velodrome Carbon Dark and Light, follow your OS, or sync
          automatically with local sunrise and sunset.
        </CardDescription>
      </CardHeader>
      <CardContent class="space-y-3">
        <div class="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <button
            v-for="opt in themeOptions"
            :key="opt.mode"
            type="button"
            :aria-pressed="settingsStore.themeMode === opt.mode"
            :data-testid="`theme-mode-${opt.mode}`"
            class="flex flex-col items-start gap-1 rounded-lg border p-3 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            :class="
              settingsStore.themeMode === opt.mode
                ? 'border-primary bg-primary/10'
                : 'border-border bg-surface-inset/60 hover:bg-accent/60'
            "
            @click="selectThemeMode(opt.mode)"
          >
            <div class="flex w-full items-center justify-between gap-1">
              <component
                :is="opt.icon"
                aria-hidden="true"
                class="h-4 w-4"
                :class="
                  settingsStore.themeMode === opt.mode ? 'text-primary' : 'text-muted-foreground'
                "
              />
              <Badge
                v-if="settingsStore.themeMode === opt.mode"
                variant="default"
                class="text-[10px] px-1.5 py-0"
              >
                Active
              </Badge>
            </div>
            <span class="text-sm font-semibold text-foreground">{{ opt.label }}</span>
            <span class="text-[11px] text-muted-foreground">{{ opt.caption }}</span>
          </button>
        </div>

        <div
          class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface-inset px-3 py-2 text-xs text-muted-foreground"
        >
          <span class="font-mono tabular-nums">
            <span class="text-solar-sun">☀ {{ formatHour(sunPreview.sunriseHour) }}</span>
            <span class="mx-1.5 opacity-50">·</span>
            <span class="text-solar-moon">☾ {{ formatHour(sunPreview.sunsetHour) }}</span>
            <span class="ml-1.5">
              ({{ settingsStore.location ? settingsStore.location.name : 'Default 6:00–18:00' }})
            </span>
          </span>
          <span class="font-mono text-[11px] text-foreground">
            Active surface: <strong class="capitalize">{{ settingsStore.resolvedTheme }}</strong>
          </span>
        </div>
      </CardContent>
    </Card>

    <!-- Card 2: Clock & Solar Sky (balanced 2-column internal split) -->
    <Card data-testid="settings-clock-solar-card">
      <CardHeader>
        <CardTitle class="flex items-center gap-2">
          <Clock aria-hidden="true" class="h-4 w-4 text-primary" />
          Clock &amp; Solar Sky
        </CardTitle>
        <CardDescription>
          Choose 12-hour or 24-hour time formatting and compute local sunrise &amp; sunset offline
          via SunCalc.
        </CardDescription>
      </CardHeader>
      <CardContent class="grid gap-6 md:grid-cols-2 md:items-start">
        <!-- Left Column: Time Format + Live Solar Preview -->
        <div class="space-y-3">
          <div class="text-xs font-medium text-muted-foreground">Time Display Format</div>
          <div class="space-y-2">
            <button
              type="button"
              data-testid="time-format-24h"
              :aria-pressed="settingsStore.use24HourClock"
              class="w-full text-left rounded-lg border p-3 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              :class="
                settingsStore.use24HourClock
                  ? 'border-primary bg-primary/10'
                  : 'border-border hover:bg-accent/60'
              "
              @click="selectTimeFormat(true)"
            >
              <div class="flex items-center justify-between">
                <span class="font-medium text-sm">24-Hour (Military Time)</span>
                <Badge v-if="settingsStore.use24HourClock" variant="secondary" class="text-[10px]">
                  Active
                </Badge>
              </div>
              <p class="text-xs text-muted-foreground mt-1 tabular-nums">
                07:00 – 17:30 · 23:00 (00–24 clock face)
              </p>
            </button>

            <button
              type="button"
              data-testid="time-format-12h"
              :aria-pressed="!settingsStore.use24HourClock"
              class="w-full text-left rounded-lg border p-3 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              :class="
                !settingsStore.use24HourClock
                  ? 'border-primary bg-primary/10'
                  : 'border-border hover:bg-accent/60'
              "
              @click="selectTimeFormat(false)"
            >
              <div class="flex items-center justify-between">
                <span class="font-medium text-sm">12-Hour (AM / PM)</span>
                <Badge v-if="!settingsStore.use24HourClock" variant="secondary" class="text-[10px]">
                  Active
                </Badge>
              </div>
              <p class="text-xs text-muted-foreground mt-1 tabular-nums">
                7:00 AM – 5:30 PM · 11:00 PM (12a–12p clock face)
              </p>
            </button>
          </div>

          <div
            class="flex items-center justify-between gap-2 text-sm rounded-lg border border-border bg-muted/30 p-3"
          >
            <div class="flex items-start gap-2 min-w-0">
              <MapPin aria-hidden="true" class="h-4 w-4 text-primary shrink-0 mt-0.5" />
              <div class="min-w-0">
                <div class="font-medium truncate">
                  {{
                    settingsStore.location
                      ? settingsStore.location.country
                        ? `${settingsStore.location.name}, ${settingsStore.location.country}`
                        : settingsStore.location.name
                      : settingsStore.use24HourClock
                        ? 'Default (06:00 / 18:00)'
                        : 'Default (6:00 AM / 6:00 PM)'
                  }}
                </div>
                <div class="text-xs text-muted-foreground tabular-nums">
                  Sunrise {{ formatHour(sunPreview.sunriseHour) }} · Sunset
                  {{ formatHour(sunPreview.sunsetHour) }}
                </div>
              </div>
            </div>
            <Button
              v-if="settingsStore.location"
              type="button"
              variant="ghost"
              size="sm"
              @click="settingsStore.setLocation(null)"
            >
              Reset
            </Button>
          </div>
        </div>

        <!-- Right Column: City Search + Custom Coordinates -->
        <div class="space-y-3 md:border-l md:border-border md:pl-6">
          <div class="space-y-1.5">
            <label :for="citySearchId" class="block text-xs font-medium text-muted-foreground">
              Solar Location
            </label>
            <input
              :id="citySearchId"
              v-model="cityQuery"
              type="search"
              autocorrect="off"
              autocapitalize="none"
              spellcheck="false"
              placeholder="Search city (e.g., Denver, Tokyo, London)…"
              class="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>

          <div
            v-if="cityResults.length > 0"
            class="rounded-lg border border-border divide-y divide-border max-h-48 overflow-y-auto"
          >
            <button
              v-for="city in cityResults"
              :key="`${city.name}-${city.country}`"
              type="button"
              class="w-full flex items-center justify-between px-3 py-2 text-sm hover:bg-accent cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              @click="selectCity(city)"
            >
              <span>{{ city.name }}, {{ city.country }}</span>
              <span class="text-xs text-muted-foreground tabular-nums">
                {{ city.lat.toFixed(2) }}, {{ city.lng.toFixed(2) }}
              </span>
            </button>
          </div>

          <form
            class="pt-3 border-t border-border space-y-2.5"
            data-testid="custom-coords-form"
            @submit.prevent="saveCustomCoordinates"
          >
            <div class="text-xs font-medium text-muted-foreground">Or enter custom coordinates</div>
            <div class="grid gap-2 sm:grid-cols-3">
              <div class="space-y-1">
                <label :for="customLabelId" class="block text-[11px] text-muted-foreground">
                  Label
                </label>
                <input
                  :id="customLabelId"
                  v-model="customLabel"
                  type="text"
                  placeholder="Optional"
                  data-testid="custom-coord-label"
                  class="h-8 w-full rounded-md border border-input bg-background px-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-ring"
                />
              </div>
              <div class="space-y-1">
                <label :for="customLatId" class="block text-[11px] text-muted-foreground">
                  Latitude
                </label>
                <input
                  :id="customLatId"
                  v-model="customLat"
                  type="number"
                  step="any"
                  min="-90"
                  max="90"
                  placeholder="-90..90"
                  data-testid="custom-coord-lat"
                  :aria-invalid="customCoordError ? 'true' : undefined"
                  :aria-describedby="customCoordError ? customErrorId : undefined"
                  required
                  class="h-8 w-full rounded-md border border-input bg-background px-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-ring"
                />
              </div>
              <div class="space-y-1">
                <label :for="customLngId" class="block text-[11px] text-muted-foreground">
                  Longitude
                </label>
                <input
                  :id="customLngId"
                  v-model="customLng"
                  type="number"
                  step="any"
                  min="-180"
                  max="180"
                  placeholder="-180..180"
                  data-testid="custom-coord-lng"
                  :aria-invalid="customCoordError ? 'true' : undefined"
                  :aria-describedby="customCoordError ? customErrorId : undefined"
                  required
                  class="h-8 w-full rounded-md border border-input bg-background px-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-ring"
                />
              </div>
            </div>
            <p
              v-if="customCoordError"
              :id="customErrorId"
              class="text-xs text-destructive"
              role="alert"
            >
              {{ customCoordError }}
            </p>
            <Button type="submit" size="sm" variant="outline" data-testid="save-custom-coords-btn">
              Save Coordinates
            </Button>
          </form>
        </div>
      </CardContent>
    </Card>

    <!-- Card 3: Color Vision Palette (preset dropdown + 5 custom muscle swatches) -->
    <Card data-testid="settings-palette-card">
      <CardHeader>
        <CardTitle class="flex items-center gap-2">
          <Palette aria-hidden="true" class="h-4 w-4 text-primary" />
          Color Vision Palette
        </CardTitle>
        <CardDescription>
          Pick a built-in or saved color preset, or click any muscle swatch below to customize it.
        </CardDescription>
      </CardHeader>
      <CardContent class="space-y-4">
        <div class="flex flex-wrap items-end justify-between gap-3">
          <div class="space-y-1 min-w-[220px] flex-1 max-w-xs">
            <label
              :for="palettePresetSelectId"
              class="block text-xs font-medium text-muted-foreground"
            >
              Palette Preset
            </label>
            <select
              :id="palettePresetSelectId"
              :value="selectedPresetOption"
              data-testid="palette-preset-select"
              class="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              @change="onPresetSelectChange"
            >
              <optgroup label="Default Presets">
                <option v-for="id in PALETTE_IDS" :key="id" :value="`preset:${id}`">
                  {{ previewPalettes[id].label }}
                </option>
              </optgroup>
              <optgroup
                v-if="settingsStore.savedCustomPalettes.length > 0"
                label="Saved Custom Presets"
              >
                <option
                  v-for="preset in settingsStore.savedCustomPalettes"
                  :key="preset.id"
                  :value="`saved:${preset.id}`"
                >
                  {{ preset.name }}
                </option>
              </optgroup>
              <option v-if="settingsStore.isUnsavedCustomPalette" value="custom:unsaved" disabled>
                Custom (Unsaved)
              </option>
            </select>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <template v-if="settingsStore.isUnsavedCustomPalette">
              <form
                v-if="isSavingCustomPreset"
                class="flex flex-wrap items-center gap-1.5"
                data-testid="save-custom-preset-form"
                @submit.prevent="saveCustomPreset"
              >
                <input
                  v-model="customPresetName"
                  type="text"
                  placeholder="Preset name…"
                  aria-label="Custom preset name"
                  data-testid="custom-preset-name-input"
                  required
                  class="h-8 w-40 rounded-md border border-input bg-background px-2.5 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                />
                <Button
                  type="submit"
                  size="sm"
                  data-testid="confirm-save-preset-btn"
                  :disabled="!customPresetName.trim()"
                >
                  Save
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  @click="
                    isSavingCustomPreset = false;
                    customPresetName = '';
                  "
                >
                  Cancel
                </Button>
              </form>
              <template v-else>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-testid="open-save-preset-btn"
                  @click="isSavingCustomPreset = true"
                >
                  <Save aria-hidden="true" class="h-3.5 w-3.5" />
                  Save Preset
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  data-testid="reset-custom-palette-btn"
                  @click="resetCustomPaletteColors"
                >
                  <RotateCcw aria-hidden="true" class="h-3.5 w-3.5" />
                  Reset
                </Button>
              </template>
            </template>

            <Button
              v-else-if="settingsStore.activeCustomPaletteId"
              type="button"
              variant="ghost"
              size="sm"
              data-testid="delete-saved-preset-btn"
              class="text-muted-foreground hover:text-destructive"
              @click="deleteActiveSavedPreset"
            >
              <Trash2 aria-hidden="true" class="h-3.5 w-3.5" />
              Delete Preset
            </Button>
          </div>
        </div>

        <!-- 5 Muscle Color Swatches (Defaulted to Standard) -->
        <div class="grid grid-cols-2 gap-2.5 sm:grid-cols-5" data-testid="custom-palette-section">
          <label
            v-for="muscle in MUSCLE_GROUPS"
            :key="muscle"
            class="flex items-center gap-2.5 rounded-lg border px-2.5 py-2.5 transition-colors cursor-pointer focus-within:ring-2 focus-within:ring-ring"
            :class="
              settingsStore.isUnsavedCustomPalette && settingsStore.customPaletteColors?.[muscle]
                ? 'border-primary/70 bg-primary/10'
                : 'border-border bg-surface-inset/70 hover:bg-accent/50'
            "
          >
            <span
              class="relative h-7 w-7 shrink-0 overflow-hidden rounded-full border border-border/80 shadow-xs"
              :style="{ backgroundColor: settingsStore.activePalette.muscles[muscle].fill }"
            >
              <input
                type="color"
                :value="settingsStore.activePalette.muscles[muscle].fill"
                :aria-label="`Color for ${MUSCLE_LABELS[muscle]}`"
                :data-testid="`custom-color-${muscle}`"
                class="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                @input="onCustomColorInput(muscle, $event)"
              />
            </span>
            <span class="min-w-0 flex-1">
              <span class="block truncate text-xs font-medium text-foreground">
                {{ MUSCLE_LABELS[muscle] }}
              </span>
              <span class="block font-mono text-[10px] text-muted-foreground uppercase">
                {{ settingsStore.activePalette.muscles[muscle].fill }}
              </span>
            </span>
          </label>
        </div>
      </CardContent>
    </Card>

    <!-- Card 4: Session, Delta Sync & Portable Backups -->
    <SessionSyncBackupCard />

    <!-- Optional downstream edition settings panel -->
    <component :is="activeEdition.settingsPanel" v-if="activeEdition.settingsPanel" />
  </div>
</template>
