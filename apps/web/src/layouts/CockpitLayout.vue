<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink, useRoute } from 'vue-router';
import {
  CalendarDays,
  Clock,
  Cloud,
  CloudOff,
  FolderKanban,
  HelpCircle,
  Monitor,
  Moon,
  RefreshCw,
  Settings,
  Sun,
  SunMoon,
  UserCheck,
  UserX,
} from 'lucide-vue-next';
import BrandMark from '@/components/shared/BrandMark.vue';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PopoverMenu } from '@/components/ui/popover';
import { useAuthStore } from '@/stores/auth';
import { useSettingsStore } from '@/stores/settings';
import { useSyncStore } from '@/stores/sync';

const route = useRoute();
const authStore = useAuthStore();
const settingsStore = useSettingsStore();
const syncStore = useSyncStore();

interface NavItem {
  to: string;
  label: string;
  icon: typeof Clock;
}

const navItems: NavItem[] = [
  { to: '/', label: 'Today', icon: Clock },
  { to: '/projects', label: 'Projects', icon: FolderKanban },
  { to: '/templates', label: 'Templates', icon: CalendarDays },
  { to: '/settings', label: 'Settings', icon: Settings },
];

const isTodayRoute = computed(() => route.path === '/' || route.path === '/agenda');

function isNavActive(to: string): boolean {
  if (to === '/') {
    return isTodayRoute.value;
  }
  return route.path === to;
}

const currentPageTitle = computed(() => {
  if (route.path === '/help') return 'Help';
  const match = navItems.find((item) => isNavActive(item.to));
  return match?.label ?? 'Trycycle';
});

const syncBadgeVariant = computed(() => {
  switch (syncStore.status) {
    case 'offline':
      return 'warning';
    case 'error':
    case 'unauthorized':
      return 'destructive';
    case 'syncing':
      return 'default';
    default:
      return syncStore.pendingCount > 0 ? 'warning' : 'success';
  }
});

const syncNeedsAttention = computed(
  () =>
    !syncStore.isOnline ||
    syncStore.status === 'offline' ||
    syncStore.status === 'error' ||
    syncStore.status === 'unauthorized' ||
    syncStore.pendingCount > 0,
);

const syncDotClass = computed(() => {
  if (syncStore.status === 'error' || syncStore.status === 'unauthorized') {
    return 'bg-rose-400 ring-rose-400/25';
  }
  if (!syncStore.isOnline || syncStore.status === 'offline' || syncStore.pendingCount > 0) {
    return 'bg-amber-400 ring-amber-400/25';
  }
  if (syncStore.status === 'syncing') {
    return 'bg-sky-400 ring-sky-400/25 animate-pulse';
  }
  return 'bg-emerald-400 ring-emerald-400/20';
});

const syncStatusLabel = computed(() => {
  if (!syncStore.isOnline || syncStore.status === 'offline') {
    return syncStore.pendingCount > 0 ? `Offline (${syncStore.pendingCount} queued)` : 'Offline';
  }
  if (syncStore.status === 'syncing') {
    return 'Syncing…';
  }
  if (syncStore.status === 'unauthorized') {
    return 'Sign in to sync';
  }
  if (syncStore.status === 'error') {
    return 'Sync error';
  }
  if (syncStore.pendingCount > 0) {
    return `${syncStore.pendingCount} pending`;
  }
  return 'Synced';
});

const authLabel = computed(() => {
  if (authStore.isAuthenticated && authStore.user) {
    return authStore.authMode === 'dev-bypass'
      ? `${authStore.user.name} (dev)`
      : authStore.user.name;
  }
  if (authStore.status === 'offline') {
    return 'Local offline';
  }
  return 'Guest (local)';
});

async function handleManualSync(): Promise<void> {
  await Promise.all([authStore.refreshSession(), syncStore.syncNow()]);
}

const themeIcon = computed(() => {
  switch (settingsStore.themeMode) {
    case 'dark':
      return Moon;
    case 'light':
      return Sun;
    case 'system':
      return Monitor;
    case 'solar':
    default:
      return SunMoon;
  }
});

const themeTooltip = computed(() => {
  const modeLabel =
    settingsStore.themeMode === 'solar'
      ? `Auto Solar (${settingsStore.resolvedTheme})`
      : settingsStore.themeMode === 'system'
        ? `System (${settingsStore.resolvedTheme})`
        : settingsStore.themeMode === 'light'
          ? 'Light'
          : 'Dark';
  return `Theme: ${modeLabel} — click to cycle`;
});
</script>

<template>
  <div class="min-h-screen bg-background text-foreground flex flex-col md:flex-row">
    <!-- Desktop Slim 60px Icon Rail (Option B: Single-Stage Sanctuary) -->
    <aside
      aria-label="Primary navigation"
      class="hidden md:flex md:w-[64px] md:shrink-0 md:flex-col md:items-center md:justify-between md:sticky md:top-0 md:h-screen md:border-r md:border-border bg-card/85 backdrop-blur py-3.5 z-20"
    >
      <div class="flex flex-col items-center gap-3">
        <RouterLink
          to="/"
          title="Trycycle — trycycle.today"
          aria-label="Trycycle home"
          class="flex h-10 w-10 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-md shadow-primary/25 transition-transform hover:scale-[1.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <BrandMark variant="on-primary" :size="24" />
        </RouterLink>

        <nav class="flex flex-col items-center gap-1.5 pt-2" aria-label="Main sections">
          <RouterLink
            v-for="item in navItems"
            :key="item.to"
            :to="item.to"
            :title="item.label"
            :aria-label="item.label"
            :aria-current="isNavActive(item.to) ? 'page' : undefined"
            :data-testid="`rail-nav-${item.label.toLowerCase()}`"
            class="relative flex h-10 w-10 items-center justify-center rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            :class="
              isNavActive(item.to)
                ? 'bg-primary/15 text-primary'
                : 'text-muted-foreground hover:bg-accent hover:text-foreground'
            "
          >
            <span
              v-if="isNavActive(item.to)"
              class="absolute -left-[10px] top-2 bottom-2 w-[3px] rounded-r-full bg-primary"
              aria-hidden="true"
            />
            <component :is="item.icon" class="h-[18px] w-[18px]" />
          </RouterLink>
        </nav>
      </div>

      <!-- Quiet Rail Utilities: Help Guide + Solar Theme Cycler + Ambient Sync Popover -->
      <div class="flex flex-col items-center gap-2">
        <RouterLink
          to="/help"
          title="Help & Guide"
          aria-label="Help & Guide"
          :aria-current="route.path === '/help' ? 'page' : undefined"
          data-testid="rail-help-link"
          class="flex h-9 w-9 items-center justify-center rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          :class="
            route.path === '/help'
              ? 'border-primary/40 bg-primary/15 text-primary'
              : 'border-border/80 bg-surface-inset text-muted-foreground hover:border-primary/40 hover:bg-accent hover:text-foreground'
          "
        >
          <HelpCircle class="h-4 w-4" />
        </RouterLink>

        <button
          type="button"
          :title="themeTooltip"
          :aria-label="themeTooltip"
          data-testid="rail-theme-btn"
          class="flex h-9 w-9 items-center justify-center rounded-lg border border-border/80 bg-surface-inset text-primary transition-colors hover:border-primary/40 hover:bg-accent cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          @click="settingsStore.cycleQuickTheme()"
        >
          <component :is="themeIcon" class="h-4 w-4" />
        </button>

        <PopoverMenu
          side="right"
          align="end"
          :side-offset="12"
          aria-label="Session and sync status"
          test-id="sync-status-popover"
          content-class="w-64"
        >
          <template #trigger>
            <button
              type="button"
              :title="`${authLabel} · ${syncStatusLabel}`"
              :aria-label="`Sync status: ${syncStatusLabel}`"
              data-testid="rail-sync-btn"
              class="relative flex h-9 w-9 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-accent hover:text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span
                class="h-2.5 w-2.5 rounded-full ring-4 transition-colors"
                :class="syncDotClass"
              />
              <span
                v-if="syncStore.pendingCount > 0"
                class="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 text-[9px] font-bold text-slate-950 tabular-nums"
              >
                {{ syncStore.pendingCount }}
              </span>
            </button>
          </template>

          <div class="space-y-3">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-1.5 text-xs font-medium text-foreground truncate">
                <UserCheck
                  v-if="authStore.isAuthenticated"
                  class="h-3.5 w-3.5 text-status-success shrink-0"
                />
                <UserX v-else class="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                <span class="truncate">{{ authLabel }}</span>
              </div>
              <Button
                variant="ghost"
                size="icon"
                class="h-7 w-7 shrink-0"
                title="Refresh auth & sync"
                data-testid="manual-sync-btn"
                @click="handleManualSync"
              >
                <RefreshCw
                  class="h-3.5 w-3.5"
                  :class="{ 'animate-spin': syncStore.status === 'syncing' }"
                />
              </Button>
            </div>

            <Badge :variant="syncBadgeVariant" class="w-full justify-center py-1">
              <CloudOff
                v-if="!syncStore.isOnline || syncStore.status === 'offline'"
                class="h-3 w-3"
              />
              <Cloud v-else class="h-3 w-3" />
              <span>{{ syncStatusLabel }}</span>
            </Badge>

            <p class="text-[11px] text-muted-foreground">
              Last synced: {{ syncStore.lastSyncedAt ?? 'Not yet synced' }}
            </p>
          </div>
        </PopoverMenu>
      </div>
    </aside>

    <!-- Main Column -->
    <div class="flex-1 flex flex-col min-w-0 pb-16 md:pb-0">
      <!-- Mobile Compact Header (48px) -->
      <header
        class="md:hidden sticky top-0 z-20 flex h-12 items-center justify-between px-4 border-b border-border bg-background/90 backdrop-blur"
      >
        <div class="flex items-center gap-2">
          <span
            class="flex h-7 w-7 items-center justify-center rounded-md bg-primary text-primary-foreground shadow-xs shadow-primary/25"
          >
            <BrandMark variant="on-primary" :size="18" />
          </span>
          <span class="font-display font-bold text-sm tracking-tight">{{ currentPageTitle }}</span>
        </div>

        <div class="flex items-center gap-1.5">
          <RouterLink
            to="/help"
            title="Help & Guide"
            aria-label="Help & Guide"
            data-testid="mobile-help-link"
            class="inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            :class="
              route.path === '/help'
                ? 'bg-primary/15 text-primary'
                : 'text-muted-foreground hover:bg-accent hover:text-foreground'
            "
          >
            <HelpCircle class="h-4 w-4" />
          </RouterLink>

          <button
            type="button"
            :title="themeTooltip"
            :aria-label="themeTooltip"
            data-testid="mobile-theme-btn"
            class="inline-flex h-8 w-8 items-center justify-center rounded-lg text-primary hover:bg-accent cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            @click="settingsStore.cycleQuickTheme()"
          >
            <component :is="themeIcon" class="h-4 w-4" />
          </button>
          <PopoverMenu
            side="bottom"
            align="end"
            aria-label="Session and sync status"
            content-class="w-60"
          >
            <template #trigger>
              <button
                type="button"
                :aria-label="`Sync status: ${syncStatusLabel}`"
                class="inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-xs text-muted-foreground hover:bg-accent cursor-pointer"
              >
                <span class="h-2 w-2 rounded-full ring-3" :class="syncDotClass" />
                <span v-if="syncNeedsAttention" class="text-[11px] font-medium text-foreground">
                  {{ syncStatusLabel }}
                </span>
              </button>
            </template>
            <div class="space-y-2.5">
              <div class="flex items-center justify-between gap-2 text-xs">
                <span class="truncate text-foreground font-medium">{{ authLabel }}</span>
                <Button variant="ghost" size="icon" class="h-7 w-7" @click="handleManualSync">
                  <RefreshCw
                    class="h-3.5 w-3.5"
                    :class="{ 'animate-spin': syncStore.status === 'syncing' }"
                  />
                </Button>
              </div>
              <Badge :variant="syncBadgeVariant" class="w-full justify-center py-1">
                <span>{{ syncStatusLabel }}</span>
              </Badge>
            </div>
          </PopoverMenu>
        </div>
      </header>

      <!-- Route Content -->
      <main class="flex-1 px-4 py-4 md:px-8 md:py-4 max-w-6xl w-full mx-auto">
        <slot />
      </main>
    </div>

    <!-- Mobile 4-Tab Bottom Navigation Bar -->
    <nav
      aria-label="Mobile navigation"
      class="md:hidden fixed bottom-0 inset-x-0 z-20 border-t border-border bg-card/95 backdrop-blur grid grid-cols-4"
    >
      <RouterLink
        v-for="item in navItems"
        :key="item.to"
        :to="item.to"
        :aria-current="isNavActive(item.to) ? 'page' : undefined"
        class="relative flex flex-col items-center justify-center py-2 text-[11px] font-medium transition-colors"
        :class="isNavActive(item.to) ? 'text-primary' : 'text-muted-foreground'"
      >
        <span
          v-if="isNavActive(item.to)"
          class="absolute top-0 inset-x-5 h-[2px] rounded-b-full bg-primary"
          aria-hidden="true"
        />
        <component :is="item.icon" class="h-4 w-4 mb-0.5" />
        <span>{{ item.label }}</span>
      </RouterLink>
    </nav>
  </div>
</template>
