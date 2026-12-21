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

describe('HelpView 4-Step Orientation & Contextual Info Popovers', () => {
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

  it('walks through all 4 orientation steps, updates live palette badge, and runs interactive demos', async () => {
    const settings = useSettingsStore();
    await settings.setThemeMode('dark');

    const wrapper = trackMount(mount(HelpView, { attachTo: document.body }));
    await flushPromises();

    expect(wrapper.find('[data-testid="help-tour-card"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="help-step-panel-1"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="help-live-clock-key"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="help-active-palette-pill"]').text()).toContain(
      'Standard (dark)',
    );

    // Step 1 interactive focus chip
    await wrapper.find('[data-testid="help-clock-chip-blocked"]').trigger('click');
    expect(wrapper.find('[data-testid="help-clock-focus-caption"]').text()).toContain(
      'Hatched Slate',
    );

    // Advance to Step 2 and verify canonical muscle list & interactive simulator
    await wrapper.find('[data-testid="help-tour-next"]').trigger('click');
    expect(wrapper.find('[data-testid="help-step-panel-2"]').exists()).toBe(true);
    const step2Text = wrapper.text();
    for (const muscle of MUSCLE_GROUPS) {
      expect(step2Text).toContain(MUSCLE_LABELS[muscle]);
    }
    expect(wrapper.find('[data-testid="help-sim-verdict"]').text()).toContain('below 30%');
    await wrapper.find('[data-testid="help-sim-walk"]').trigger('click');
    expect(wrapper.find('[data-testid="help-sim-verdict"]').text()).toContain('recharge');

    // Advance to Step 3 and Step 4
    await wrapper.find('[data-testid="help-tour-next"]').trigger('click');
    expect(wrapper.find('[data-testid="help-step-panel-3"]').exists()).toBe(true);
    await wrapper.find('[data-testid="help-tour-next"]').trigger('click');
    expect(wrapper.find('[data-testid="help-step-panel-4"]').exists()).toBe(true);

    // Live surface switch updates badge
    await settings.setThemeMode('light');
    await flushPromises();
    expect(wrapper.find('[data-testid="help-active-palette-pill"]').text()).toContain(
      'Standard (light)',
    );
  });

  it('deep-links ClockKeyPopover to /help?step=1 and EnergyRibbon info popover to /help?step=2', async () => {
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
    await body.find('[data-testid="clock-key-help-link"]').trigger('click');
    await flushPromises();
    expect(router.currentRoute.value.path).toBe('/help');
    expect(router.currentRoute.value.query.step).toBe('1');

    // Reset route and verify EnergyRibbon ? popover deep-links to step=2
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
    await body.find('[data-testid="energy-info-help-link"]').trigger('click');
    await flushPromises();
    expect(router.currentRoute.value.path).toBe('/help');
    expect(router.currentRoute.value.query.step).toBe('2');

    // Mounting HelpView at /help?step=2 opens directly on Step 2
    const helpWrapper = trackMount(
      mount(HelpView, {
        attachTo: document.body,
        global: { plugins: [router] },
      }),
    );
    await flushPromises();
    expect(helpWrapper.find('[data-testid="help-step-panel-2"]').exists()).toBe(true);
  });
});
