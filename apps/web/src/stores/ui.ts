import { ref } from 'vue';
import { defineStore } from 'pinia';

export const useUiStore = defineStore('ui', () => {
  const insightsDrawerOpen = ref(false);

  function openInsightsDrawer(): void {
    insightsDrawerOpen.value = true;
  }

  function closeInsightsDrawer(): void {
    insightsDrawerOpen.value = false;
  }

  function toggleInsightsDrawer(): void {
    insightsDrawerOpen.value = !insightsDrawerOpen.value;
  }

  return {
    insightsDrawerOpen,
    openInsightsDrawer,
    closeInsightsDrawer,
    toggleInsightsDrawer,
  };
});
