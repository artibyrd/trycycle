<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink, useRoute } from 'vue-router';
import {
  CalendarDays,
  Clock,
  Cloud,
  CloudOff,
  FolderKanban,
  ListTodo,
  RefreshCw,
  Settings,
  UserCheck,
  UserX,
} from 'lucide-vue-next';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useAuthStore } from '@/stores/auth';
import { useSyncStore } from '@/stores/sync';

const route = useRoute();
const authStore = useAuthStore();
const syncStore = useSyncStore();

interface NavItem {
  to: string;
  label: string;
  shortLabel: string;
  icon: typeof Clock;
}

const navItems: NavItem[] = [
  { to: '/', label: 'Dashboard', shortLabel: 'Clock', icon: Clock },
  { to: '/projects', label: 'Projects', shortLabel: 'Projects', icon: FolderKanban },
  { to: '/templates', label: 'Templates', shortLabel: 'Templates', icon: CalendarDays },
  { to: '/agenda', label: 'Time Scroll', shortLabel: 'Scroll', icon: ListTodo },
  { to: '/settings', label: 'Settings', shortLabel: 'Settings', icon: Settings },
];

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
</script>

<template>
  <div class="min-h-screen bg-background text-foreground flex flex-col md:flex-row">
    <!-- Desktop Sidebar -->
    <aside class="hidden md:flex md:w-64 md:flex-col md:border-r md:border-border bg-card/60">
      <div class="flex items-center justify-between px-5 py-5 border-b border-border">
        <div class="flex items-center gap-2.5">
          <div
            class="h-8 w-8 rounded-lg bg-primary/15 border border-primary/40 flex items-center justify-center text-primary"
          >
            <Clock class="h-4 w-4" />
          </div>
          <div>
            <span class="font-semibold tracking-tight text-sm block leading-none">Trycycle</span>
            <span class="text-[11px] text-muted-foreground">24h Energy Cockpit</span>
          </div>
        </div>
      </div>

      <nav class="flex-1 px-3 py-4 space-y-1">
        <RouterLink
          v-for="item in navItems"
          :key="item.to"
          :to="item.to"
          class="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors"
          :class="
            route.path === item.to
              ? 'bg-primary/15 text-primary'
              : 'text-muted-foreground hover:bg-accent hover:text-foreground'
          "
        >
          <component :is="item.icon" class="h-4 w-4 shrink-0" />
          <span>{{ item.label }}</span>
        </RouterLink>
      </nav>

      <!-- Live Auth & Sync Pill -->
      <div class="p-4 border-t border-border space-y-2.5">
        <div class="rounded-lg border border-border bg-background/70 p-3 space-y-2">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-1.5 text-xs text-muted-foreground truncate">
              <UserCheck
                v-if="authStore.isAuthenticated"
                class="h-3.5 w-3.5 text-emerald-400 shrink-0"
              />
              <UserX v-else class="h-3.5 w-3.5 text-muted-foreground shrink-0" />
              <span class="truncate">{{ authLabel }}</span>
            </div>
            <Button
              variant="ghost"
              size="icon"
              class="h-6 w-6 shrink-0"
              title="Refresh auth & sync"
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
        </div>
      </div>
    </aside>

    <!-- Main Column -->
    <div class="flex-1 flex flex-col min-w-0 pb-16 md:pb-0">
      <!-- Mobile Header -->
      <header
        class="md:hidden sticky top-0 z-20 flex items-center justify-between px-4 py-3 border-b border-border bg-background/90 backdrop-blur"
      >
        <div class="flex items-center gap-2">
          <Clock class="h-4 w-4 text-primary" />
          <span class="font-semibold text-sm">Trycycle</span>
        </div>

        <button
          type="button"
          class="inline-flex items-center gap-1.5 cursor-pointer"
          @click="handleManualSync"
        >
          <Badge :variant="syncBadgeVariant">
            <CloudOff
              v-if="!syncStore.isOnline || syncStore.status === 'offline'"
              class="h-3 w-3"
            />
            <Cloud v-else class="h-3 w-3" />
            <span>{{ syncStatusLabel }}</span>
          </Badge>
        </button>
      </header>

      <!-- Route Content -->
      <main class="flex-1 p-4 md:p-8 max-w-6xl w-full mx-auto">
        <slot />
      </main>
    </div>

    <!-- Mobile Bottom Tab Bar -->
    <nav
      class="md:hidden fixed bottom-0 inset-x-0 z-20 border-t border-border bg-card/95 backdrop-blur grid grid-cols-5"
    >
      <RouterLink
        v-for="item in navItems"
        :key="item.to"
        :to="item.to"
        class="flex flex-col items-center justify-center py-2 text-[11px] font-medium transition-colors"
        :class="route.path === item.to ? 'text-primary' : 'text-muted-foreground'"
      >
        <component :is="item.icon" class="h-4 w-4 mb-0.5" />
        <span>{{ item.shortLabel }}</span>
      </RouterLink>
    </nav>
  </div>
</template>
