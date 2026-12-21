<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue';
import { RouterView } from 'vue-router';
import { activeEditionRef } from '@/edition';
import CockpitLayout from '@/layouts/CockpitLayout.vue';
import { useAuthStore } from '@/stores/auth';
import { useProjectsStore } from '@/stores/projects';
import { useScheduleStore } from '@/stores/schedule';
import { useSettingsStore } from '@/stores/settings';
import { useSyncStore } from '@/stores/sync';
import { useTemplatesStore } from '@/stores/templates';

const activeEdition = activeEditionRef;
const authStore = useAuthStore();
const syncStore = useSyncStore();
const projectsStore = useProjectsStore();
const templatesStore = useTemplatesStore();
const scheduleStore = useScheduleStore();
const settingsStore = useSettingsStore();

const stopDataSync = syncStore.onDataChanged(async () => {
  await Promise.all([projectsStore.hydrate(), templatesStore.hydrate(), scheduleStore.hydrate()]);
});

onUnmounted(() => {
  stopDataSync();
  settingsStore.stopThemeSync();
});

onMounted(async () => {
  settingsStore.startThemeSync();
  await Promise.all([
    settingsStore.hydrate(),
    projectsStore.hydrate(),
    templatesStore.hydrate(),
    scheduleStore.hydrate(),
    syncStore.init(),
  ]);
  const mountOutcome = await activeEdition.value.onAppMount?.();
  if (mountOutcome?.skipAutoSync) {
    return;
  }
  const authStatus = await authStore.refreshSession();
  if (authStatus === 'authenticated') {
    await syncStore.syncNow();
  }
});
</script>

<template>
  <component :is="activeEdition.appShell ?? CockpitLayout">
    <RouterView />
  </component>
</template>
