// @vitest-environment happy-dom
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { defineComponent, h } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import App from '@/App.vue';
import { TrycycleWebDB } from '@/db/dexie';
import {
  communityEdition,
  getActiveEdition,
  resetActiveEdition,
  setActiveEdition,
  type EditionConfig,
} from '@/edition';
import { createAppRouter } from '@/router';
import { createEmptyDeltaPayload, type SyncTransport } from '@/services/syncClient';
import { useAuthStore } from '@/stores/auth';
import { useSyncStore } from '@/stores/sync';
import SettingsView from '@/views/SettingsView.vue';

function createStubTransport(): SyncTransport & {
  pullCalls: number;
  pushCalls: number;
} {
  return {
    pullCalls: 0,
    pushCalls: 0,
    async pull() {
      this.pullCalls += 1;
      return { ...createEmptyDeltaPayload(), serverTime: '2026-12-20T20:00:00.000Z' };
    },
    async push() {
      this.pushCalls += 1;
      return { applied: 0, serverTime: '2026-12-20T20:00:00.000Z' };
    },
  };
}

describe('Open-Core Edition Seams', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    resetActiveEdition();
  });

  afterEach(() => {
    resetActiveEdition();
    vi.restoreAllMocks();
  });

  it('defaults to frozen communityEdition with no commercial hooks', () => {
    const edition = getActiveEdition();
    expect(edition).toBe(communityEdition);
    expect(edition.id).toBe('community');
    expect(edition.extraRoutes).toBeUndefined();
    expect(edition.beforeEachRoute).toBeUndefined();
    expect(edition.appShell).toBeUndefined();
    expect(edition.settingsPanel).toBeUndefined();
    expect(edition.createSyncTransport).toBeUndefined();
    expect(edition.onAppMount).toBeUndefined();
  });

  it('registers extraRoutes and beforeEachRoute guards via createAppRouter', async () => {
    const DemoStub = defineComponent({
      name: 'DemoStub',
      render: () => h('div', { 'data-testid': 'edition-demo' }, 'Interactive Demo'),
    });
    const GateStub = defineComponent({
      name: 'GateStub',
      render: () => h('div', { 'data-testid': 'edition-gate' }, 'Unlock Gate'),
    });

    const hostedEdition: EditionConfig = {
      id: 'hosted',
      displayName: 'Trycycle Hosted',
      extraRoutes: [
        { path: '/demo', name: 'demo', component: DemoStub },
        { path: '/unlock', name: 'unlock', component: GateStub },
      ],
      beforeEachRoute(to) {
        if (to.path === '/') {
          return '/unlock';
        }
        return true;
      },
    };

    const appRouter = createAppRouter(hostedEdition);
    expect(appRouter.hasRoute('demo')).toBe(true);
    expect(appRouter.hasRoute('unlock')).toBe(true);
    expect(appRouter.hasRoute('settings')).toBe(true);

    await appRouter.push('/');
    await appRouter.isReady();
    expect(appRouter.currentRoute.value.path).toBe('/unlock');

    await appRouter.push('/demo');
    expect(appRouter.currentRoute.value.path).toBe('/demo');
  });

  it('uses edition.createSyncTransport when constructing default SyncStore client', async () => {
    const customTransport = createStubTransport();
    const createSyncTransport = vi.fn(() => customTransport);

    setActiveEdition({
      id: 'hosted',
      displayName: 'Trycycle Hosted',
      createSyncTransport,
    });

    const syncStore = useSyncStore();
    expect(createSyncTransport).toHaveBeenCalledTimes(1);

    await syncStore.syncNow();
    expect(customTransport.pullCalls).toBe(1);
  });

  it('renders custom appShell and honors onAppMount skipAutoSync in App.vue', async () => {
    const CustomShell = defineComponent({
      name: 'CustomShell',
      setup(_props, { slots }) {
        return () => h('div', { 'data-testid': 'custom-edition-shell' }, slots.default?.());
      },
    });
    const PageStub = defineComponent({
      name: 'PageStub',
      render: () => h('main', { 'data-testid': 'stub-route-view' }, 'Sandboxed Content'),
    });

    const onAppMount = vi.fn(() => ({ skipAutoSync: true }));
    setActiveEdition({
      id: 'hosted',
      displayName: 'Trycycle Hosted',
      appShell: CustomShell,
      onAppMount,
    });

    const authStore = useAuthStore();
    const syncStore = useSyncStore();
    const refreshSpy = vi.spyOn(authStore, 'refreshSession').mockResolvedValue('unauthenticated');
    const syncSpy = vi.spyOn(syncStore, 'syncNow').mockResolvedValue(null);

    const testRouter = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/', component: PageStub }],
    });
    await testRouter.push('/');
    await testRouter.isReady();

    const wrapper = mount(App, {
      global: {
        plugins: [testRouter],
      },
    });
    await flushPromises();

    expect(wrapper.find('[data-testid="custom-edition-shell"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="stub-route-view"]').text()).toBe('Sandboxed Content');
    expect(onAppMount).toHaveBeenCalledTimes(1);
    expect(refreshSpy).not.toHaveBeenCalled();
    expect(syncSpy).not.toHaveBeenCalled();

    wrapper.unmount();
  });

  it('renders optional edition.settingsPanel inside SettingsView without affecting community mode', async () => {
    const database = new TrycycleWebDB(
      `trycycle-edition-settings-${Math.random().toString(36).slice(2)}`,
      {
        indexedDB: new IDBFactory(),
        IDBKeyRange,
      },
    );
    const syncStore = useSyncStore();
    syncStore.configure(database, createStubTransport());

    const communityWrapper = mount(SettingsView);
    await flushPromises();
    expect(communityWrapper.find('[data-testid="settings-sync-card"]').exists()).toBe(true);
    expect(communityWrapper.find('[data-testid="custom-edition-settings-panel"]').exists()).toBe(
      false,
    );
    communityWrapper.unmount();

    const CustomSettingsPanel = defineComponent({
      name: 'CustomSettingsPanel',
      render: () =>
        h(
          'section',
          { 'data-testid': 'custom-edition-settings-panel' },
          'Edition Membership & Vault Panel',
        ),
    });

    setActiveEdition({
      id: 'hosted',
      displayName: 'Trycycle Hosted',
      settingsPanel: CustomSettingsPanel,
    });

    const hostedWrapper = mount(SettingsView);
    await flushPromises();
    expect(hostedWrapper.find('[data-testid="settings-sync-card"]').exists()).toBe(true);
    expect(hostedWrapper.find('[data-testid="custom-edition-settings-panel"]').text()).toContain(
      'Edition Membership & Vault Panel',
    );
    hostedWrapper.unmount();
    await database.delete();
  });
});
