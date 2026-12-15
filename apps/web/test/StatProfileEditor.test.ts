// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { ACTIVITY_PRESETS, MUSCLE_GROUPS, createStatVector } from '@trycycle/shared';
import StatProfileEditor from '@/components/shared/StatProfileEditor.vue';

describe('StatProfileEditor', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('renders 8 activity presets and 5 accessible muscle radiogroups (-3..+3)', () => {
    const wrapper = mount(StatProfileEditor, {
      props: {
        modelValue: createStatVector({ analytical: -2, physical: 1 }),
      },
    });

    const presetButtons = wrapper
      .findAll('button[type="button"]')
      .filter((btn) => btn.attributes('role') !== 'radio');
    expect(presetButtons).toHaveLength(ACTIVITY_PRESETS.length);

    const groups = wrapper.findAll('[role="radiogroup"]');
    expect(groups).toHaveLength(MUSCLE_GROUPS.length);

    for (const group of groups) {
      const labelledBy = group.attributes('aria-labelledby');
      expect(labelledBy).toBeTruthy();
      const labelEl = wrapper.find(`#${labelledBy}`);
      expect(labelEl.exists()).toBe(true);

      const radios = group.findAll('[role="radio"]');
      expect(radios).toHaveLength(7);
    }

    const analyticalGroup = groups[0]!;
    const checkedRadio = analyticalGroup.find('[aria-checked="true"]');
    expect(checkedRadio.text()).toBe('-2');
  });

  it('emits update:modelValue and preset-selected when clicking an activity preset chip', async () => {
    const wrapper = mount(StatProfileEditor, {
      props: {
        modelValue: createStatVector(),
      },
    });

    const deepCodingBtn = wrapper
      .findAll('button[type="button"]')
      .find((btn) => btn.text() === 'Deep Coding');
    expect(deepCodingBtn).toBeDefined();

    await deepCodingBtn!.trigger('click');

    const valueUpdates = wrapper.emitted('update:modelValue');
    const presetSelected = wrapper.emitted('preset-selected');
    expect(valueUpdates).toHaveLength(1);
    expect(valueUpdates![0]![0]).toEqual({
      analytical: -3,
      creative: -1,
      executive: -1,
      physical: 0,
      social: 0,
    });
    expect(presetSelected).toHaveLength(1);
    expect((presetSelected![0]![0] as { id: string }).id).toBe('deep-coding');
  });

  it('emits updated StatVector when clicking a muscle radio button and supports ArrowLeft/Right/Up/Down navigation', async () => {
    const wrapper = mount(StatProfileEditor, {
      attachTo: document.body,
      props: {
        modelValue: createStatVector({ analytical: 0 }),
      },
    });

    const groups = wrapper.findAll('[role="radiogroup"]');
    const analyticalGroup = groups[0]!;
    const radios = analyticalGroup.findAll('[role="radio"]');

    // Index 3 is value 0, index 5 is +2
    await radios[5]!.trigger('click');
    const clickEmitted = wrapper.emitted('update:modelValue');
    expect(clickEmitted).toHaveLength(1);
    expect(clickEmitted![0]![0]).toEqual(createStatVector({ analytical: 2 }));

    // Simulate v-model update then navigate with ArrowLeft & ArrowRight
    await wrapper.setProps({ modelValue: createStatVector({ analytical: 2 }) });
    const radioPlus2 = analyticalGroup.findAll('[role="radio"]')[5]!;
    (radioPlus2.element as HTMLButtonElement).focus();

    await radioPlus2.trigger('keydown', { key: 'ArrowLeft' });
    expect(wrapper.emitted('update:modelValue')![1]![0]).toEqual(
      createStatVector({ analytical: 1 }),
    );
    expect(document.activeElement).toBe(analyticalGroup.findAll('[role="radio"]')[4]!.element);

    await wrapper.setProps({ modelValue: createStatVector({ analytical: 1 }) });
    await analyticalGroup.findAll('[role="radio"]')[4]!.trigger('keydown', { key: 'ArrowUp' });
    expect(wrapper.emitted('update:modelValue')![2]![0]).toEqual(
      createStatVector({ analytical: 2 }),
    );
    expect(document.activeElement).toBe(analyticalGroup.findAll('[role="radio"]')[5]!.element);

    await wrapper.setProps({ modelValue: createStatVector({ analytical: -3 }) });
    await analyticalGroup.findAll('[role="radio"]')[0]!.trigger('keydown', { key: 'ArrowDown' });
    // Clamped at -3 -> should not emit a change
    expect(wrapper.emitted('update:modelValue')).toHaveLength(3);

    wrapper.unmount();
  });

  it('disables all interactive controls and suppresses emissions when disabled=true', async () => {
    const wrapper = mount(StatProfileEditor, {
      props: {
        modelValue: createStatVector(),
        disabled: true,
        compact: true,
      },
    });

    const allButtons = wrapper.findAll('button[type="button"]');
    for (const btn of allButtons) {
      expect(btn.attributes('disabled')).toBeDefined();
    }

    await allButtons[0]!.trigger('click');
    await wrapper.find('[role="radio"]').trigger('keydown', { key: 'ArrowRight' });
    expect(wrapper.emitted('update:modelValue')).toBeUndefined();
    expect(wrapper.emitted('preset-selected')).toBeUndefined();
  });
});
