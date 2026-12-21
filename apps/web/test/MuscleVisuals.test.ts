// @vitest-environment happy-dom
import { describe, expect, it, beforeEach } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { mount } from '@vue/test-utils';
import { createStatVector } from '@trycycle/shared';
import MuscleBipolarGauge from '../src/components/shared/MuscleBipolarGauge.vue';
import EnergyPresetPicker from '../src/components/shared/EnergyPresetPicker.vue';

describe('Multi-muscle visual primitives (Option 1A & 2A)', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('renders active muscles in canonical order inside MuscleBipolarGauge and handles neutral profiles', () => {
    const wrapper = mount(MuscleBipolarGauge, {
      props: {
        statProfile: createStatVector({
          analytical: 1,
          executive: -1,
          physical: -2,
        }),
      },
    });

    const rows = wrapper.findAll('[data-testid^="bipolar-row-"]');
    expect(rows.map((r) => r.attributes('data-testid'))).toEqual([
      'bipolar-row-analytical',
      'bipolar-row-executive',
      'bipolar-row-physical',
    ]);
    expect(wrapper.text()).toContain('+1');
    expect(wrapper.text()).toContain('-1');
    expect(wrapper.text()).toContain('-2');

    const empty = mount(MuscleBipolarGauge, {
      props: { statProfile: createStatVector() },
    });
    expect(empty.find('[data-testid="bipolar-neutral-empty"]').exists()).toBe(true);
  });

  it('applies telemetry presets on 1 click and keeps 5-muscle Fine-tune collapsed by default', async () => {
    const wrapper = mount(EnergyPresetPicker, {
      props: {
        modelValue: createStatVector(),
        presetTestIdPrefix: 'slot-preset',
      },
    });

    expect(wrapper.find('[data-testid="slot-stat-editor-panel"]').exists()).toBe(false);
    expect(wrapper.find('[data-testid="slot-preset-workout"]').exists()).toBe(true);

    await wrapper.find('[data-testid="slot-preset-workout"]').trigger('click');
    const emitted = wrapper.emitted('update:modelValue');
    expect(emitted).toBeTruthy();
    expect(emitted![0]![0]).toMatchObject({ physical: -3, analytical: 1, creative: 1 });

    await wrapper.find('[data-testid="toggle-stat-editor-btn"]').trigger('click');
    expect(wrapper.find('[data-testid="slot-stat-editor-panel"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="energy-presets-grid"]').exists()).toBe(false);

    await wrapper.find('[data-testid="energy-mode-presets-btn"]').trigger('click');
    expect(wrapper.find('[data-testid="energy-presets-grid"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="slot-stat-editor-panel"]').exists()).toBe(false);
  });
});
