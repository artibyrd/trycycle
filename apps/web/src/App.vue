<script setup lang="ts">
import { onMounted } from 'vue';
import { RouterView } from 'vue-router';
import CockpitLayout from '@/layouts/CockpitLayout.vue';
import { useAuthStore } from '@/stores/auth';
import { useProjectsStore } from '@/stores/projects';
import { useSettingsStore } from '@/stores/settings';
import { useSyncStore } from '@/stores/sync';

const authStore = useAuthStore();
const syncStore = useSyncStore();
const projectsStore = useProjectsStore();
const settingsStore = useSettingsStore();

onMounted(async () => {
  await Promise.all([settingsStore.hydrate(), projectsStore.hydrate(), syncStore.init()]);
  const authStatus = await authStore.refreshSession();
  if (authStatus === 'authenticated') {
    await syncStore.syncNow();
    await projectsStore.hydrate();
  }
});
</script>

<template>
  <CockpitLayout>
    <RouterView />
  </CockpitLayout>
</template>
