<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { MUSCLE_PALETTES, PALETTE_IDS, type PaletteId } from '@trycycle/shared';
import { Clock, MapPin, Palette, RefreshCw } from 'lucide-vue-next';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import type { CityEntry } from '@/data/cityData';
import { useAuthStore } from '@/stores/auth';
import { useSettingsStore } from '@/stores/settings';
import { useSyncStore } from '@/stores/sync';
import { getSunTimes } from '@/utils/sunTimes';
import { formatFractionalHour } from '@/utils/timeFormat';

const settingsStore = useSettingsStore();
const authStore = useAuthStore();
const syncStore = useSyncStore();

const cityQuery = ref('');
const cityResults = ref<CityEntry[]>([]);
const customLabel = ref('');
const customLat = ref('');
const customLng = ref('');
const customCoordError = ref<string | null>(null);

watch(cityQuery, async (q) => {
  if (!q.trim()) {
    cityResults.value = [];
    return;
  }
  const { searchCities } = await import('@/data/cityData');
  cityResults.value = searchCities(q, 8);
});

const sunPreview = computed(() => getSunTimes(settingsStore.location, new Date()));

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

async function selectPalette(id: PaletteId): Promise<void> {
  await settingsStore.setPalette(id);
}

async function selectTimeFormat(use24Hour: boolean): Promise<void> {
  await settingsStore.setUse24HourClock(use24Hour);
}
</script>

<template>
  <div class="mx-auto max-w-4xl space-y-5">
    <header>
      <h1 class="text-xl font-semibold tracking-tight">Settings</h1>
      <p class="text-xs text-muted-foreground mt-0.5">
        CVD-accessible color palettes, solar sky location, clock format, and sync diagnostics.
      </p>
    </header>

    <div class="grid gap-4 md:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle class="flex items-center gap-2">
            <Palette class="h-4 w-4 text-primary" />
            Color Vision Palette
          </CardTitle>
          <CardDescription>
            Adjust the 5-muscle color swatches across the clock and fatigue bars.
          </CardDescription>
        </CardHeader>
        <CardContent class="space-y-2.5">
          <button
            v-for="id in PALETTE_IDS"
            :key="id"
            type="button"
            class="w-full text-left rounded-lg border p-3 transition-colors cursor-pointer"
            :class="
              settingsStore.paletteId === id
                ? 'border-primary bg-primary/10'
                : 'border-border hover:bg-accent/60'
            "
            @click="selectPalette(id)"
          >
            <div class="flex items-center justify-between">
              <span class="font-medium text-sm">{{ MUSCLE_PALETTES[id].label }}</span>
              <Badge v-if="settingsStore.paletteId === id" variant="secondary" class="text-[10px]">
                Active
              </Badge>
            </div>
            <p class="text-xs text-muted-foreground mt-1">
              {{ MUSCLE_PALETTES[id].description }}
            </p>
            <div class="mt-2.5 flex flex-wrap gap-1.5">
              <span
                v-for="(swatch, key) in MUSCLE_PALETTES[id].muscles"
                :key="key"
                class="inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize"
                :style="{
                  backgroundColor: swatch.mutedBg,
                  borderColor: swatch.fill,
                  color: swatch.text,
                }"
              >
                <span
                  class="h-2 w-2 rounded-full shrink-0"
                  :style="{ backgroundColor: swatch.fill }"
                />
                {{ key }}
              </span>
            </div>
          </button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle class="flex items-center gap-2">
            <MapPin class="h-4 w-4 text-primary" />
            Solar Clock Location
          </CardTitle>
          <CardDescription>
            Computes local sunrise &amp; sunset offline via SunCalc.
          </CardDescription>
        </CardHeader>
        <CardContent class="space-y-3">
          <div
            class="flex items-center justify-between text-sm rounded-lg border border-border p-3"
          >
            <div>
              <div class="font-medium">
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
              <div class="text-xs text-muted-foreground">
                Sunrise {{ formatHour(sunPreview.sunriseHour) }} · Sunset
                {{ formatHour(sunPreview.sunsetHour) }}
              </div>
            </div>
            <Button
              v-if="settingsStore.location"
              variant="ghost"
              size="sm"
              @click="settingsStore.setLocation(null)"
            >
              Reset
            </Button>
          </div>

          <input
            v-model="cityQuery"
            type="text"
            placeholder="Search city (e.g., Denver, Tokyo, London)…"
            class="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
          />

          <div
            v-if="cityResults.length > 0"
            class="rounded-lg border border-border divide-y divide-border"
          >
            <button
              v-for="city in cityResults"
              :key="`${city.name}-${city.country}`"
              type="button"
              class="w-full flex items-center justify-between px-3 py-2 text-sm hover:bg-accent cursor-pointer"
              @click="selectCity(city)"
            >
              <span>{{ city.name }}, {{ city.country }}</span>
              <span class="text-xs text-muted-foreground">
                {{ city.lat.toFixed(2) }}, {{ city.lng.toFixed(2) }}
              </span>
            </button>
          </div>

          <form
            class="pt-2 border-t border-border space-y-2"
            data-testid="custom-coords-form"
            @submit.prevent="saveCustomCoordinates"
          >
            <div class="text-xs font-medium text-muted-foreground">Or enter custom coordinates</div>
            <div class="grid gap-2 sm:grid-cols-3">
              <input
                v-model="customLabel"
                type="text"
                placeholder="Label (optional)"
                data-testid="custom-coord-label"
                class="h-8 rounded-md border border-input bg-background px-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-ring"
              />
              <input
                v-model="customLat"
                type="number"
                step="any"
                min="-90"
                max="90"
                placeholder="Lat (-90..90)"
                data-testid="custom-coord-lat"
                required
                class="h-8 rounded-md border border-input bg-background px-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-ring"
              />
              <input
                v-model="customLng"
                type="number"
                step="any"
                min="-180"
                max="180"
                placeholder="Lng (-180..180)"
                data-testid="custom-coord-lng"
                required
                class="h-8 rounded-md border border-input bg-background px-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-ring"
              />
            </div>
            <p v-if="customCoordError" class="text-xs text-destructive" role="alert">
              {{ customCoordError }}
            </p>
            <Button type="submit" size="sm" variant="outline" data-testid="save-custom-coords-btn">
              Save Coordinates
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>

    <Card>
      <CardHeader>
        <CardTitle class="flex items-center gap-2">
          <Clock class="h-4 w-4 text-primary" />
          Time Display Format
        </CardTitle>
        <CardDescription>
          Choose between 24-hour (military) time and 12-hour AM/PM across the donut clock, agenda,
          popovers, and templates.
        </CardDescription>
      </CardHeader>
      <CardContent class="grid gap-3 sm:grid-cols-2">
        <button
          type="button"
          data-testid="time-format-24h"
          :aria-pressed="settingsStore.use24HourClock"
          class="w-full text-left rounded-lg border p-3 transition-colors cursor-pointer"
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
          class="w-full text-left rounded-lg border p-3 transition-colors cursor-pointer"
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
      </CardContent>
    </Card>

    <Card>
      <CardHeader>
        <CardTitle>Session &amp; Delta Sync</CardTitle>
        <CardDescription>
          Diagnostics for local IndexedDB queue and Cloudflare D1 sync.
        </CardDescription>
      </CardHeader>
      <CardContent class="flex flex-wrap items-center justify-between gap-3 text-sm">
        <div class="space-y-1">
          <div class="flex items-center gap-2">
            <span class="text-muted-foreground">Auth status:</span>
            <Badge variant="outline">
              {{ authStore.status }}
            </Badge>
            <span v-if="authStore.user" class="text-xs text-muted-foreground">
              {{ authStore.user.email }}
            </span>
          </div>
          <div class="text-xs text-muted-foreground">
            Last synced: {{ syncStore.lastSyncedAt ?? 'Never' }} · Pending changes:
            {{ syncStore.pendingCount }}
          </div>
        </div>
        <Button size="sm" variant="secondary" @click="syncStore.syncNow()">
          <RefreshCw class="h-4 w-4" />
          Sync Now
        </Button>
      </CardContent>
    </Card>
  </div>
</template>
