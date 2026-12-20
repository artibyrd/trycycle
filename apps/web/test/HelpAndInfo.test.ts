// @vitest-environment happy-dom
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { DOMWrapper, flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { createMemoryHistory, createRouter } from 'vue-router';
import { MUSCLE_GROUPS, MUSCLE_LABELS } from '@trycycle/shared';
import ClockKeyPopover from '@/components/shared/ClockKeyPopover.vue';
import EnergyRibbon from '@/components/today/EnergyRibbon.vue';
import { TrycycleWebDB } from '@/db/dexie';
import { useScheduleStore } from '@/stores/schedule';
import { useSettingsStore } from '@/stores/settings';
import HelpView from '@/views/HelpView.vue';

describe('HelpView & Contextual Info Popovers', () => {
  let database: TrycycleWebDB;
  let wrappers: VueWrapper[] = [];

  function trackMount<T extends VueWrapper>(w: T): T {
    wrappers.push(w);
    return w;
  }

  beforeEach(() => {
    setActivePinia(createPinia());
    database = new TrycycleWebDB(`trycycle-help-test-${Math.random().toString(36).slice(2)}`, {
      indexedDB: new IDBFactory(),
      IDBKeyRange,
    });
    useSettingsStore().configure(database);
    useScheduleStore().configure(database);
  });

  afterEach(async () => {
    for (const w of wrappers) {
      w.unmount();
    }
    wrappers = [];
    document.body.replaceChildren();
    await database.delete();
  });

  it('renders HelpView with all 4 core sections and live palette-synced muscle names', async () => {
    const settings = useSettingsStore();
    await settings.setThemeMode('dark');

    const wrapper = trackMount(mount(HelpView, { attachTo: document.body }));
    await flushPromises();

    expect(wrapper.find('[data-testid="help-clock-card"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="help-live-clock-key"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="help-energy-card"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="help-daily-loop-card"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="help-projects-templates-card"]').exists()).toBe(true);

    const text = wrapper.text();
    for (const muscle of MUSCLE_GROUPS) {
      expect(text).toContain(MUSCLE_LABELS[muscle]);
    }
    expect(text).toContain('Standard (dark)');

    await settings.setThemeMode('light');
    await flushPromises();
    expect(wrapper.text()).toContain('Standard (light)');
  });

  it('opens ClockKeyPopover and EnergyRibbon info popover and navigates to /help', async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', component: { template: '<div />' } },
        { path: '/help', component: HelpView },
      ],
    });
    await router.push('/');
    await router.isReady();

    const keyWrapper = trackMount(
      mount(ClockKeyPopover, {
        attachTo: document.body,
        global: { plugins: [router] },
      }),
    );
    await keyWrapper.find('[data-testid="clock-key-btn"]').trigger('click');
    await flushPromises();

    const body = new DOMWrapper(document.body);
    expect(body.find('[data-testid="clock-key-popover"]').exists()).toBe(true);
    expect(body.find('[data-testid="clock-key-popover"]').text()).toContain('Rest & Sleep');
    expect(body.find('[data-testid="clock-key-popover"]').text()).toContain('Blocked');

    await body.find('[data-testid="clock-key-help-link"]').trigger('click');
    await flushPromises();
    expect(router.currentRoute.value.path).toBe('/help');

    // Reset route and verify EnergyRibbon ? popover
    await router.push('/');
    const energyWrapper = trackMount(
      mount(EnergyRibbon, {
        props: { date: '2026-12-20' },
        attachTo: document.body,
        global: { plugins: [router] },
      }),
    );
    await energyWrapper.find('[data-testid="energy-info-btn"]').trigger('click');
    await flushPromises();

    expect(body.find('[data-testid="energy-info-popover"]').exists()).toBe(true);
    expect(body.find('[data-testid="energy-info-popover"]').text()).toContain(
      '5 Cognitive Muscle Reserves',
    );
    await body.find('[data-testid="energy-info-help-link"]').trigger('click');
    await flushPromises();
    expect(router.currentRoute.value.path).toBe('/help');
  });
});
