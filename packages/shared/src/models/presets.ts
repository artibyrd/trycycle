import { type BlockRole, type StatVector, createStatVector } from './types';

export type ActivityPresetId =
  | 'deep-coding'
  | 'planning'
  | 'testing-qa'
  | 'workout'
  | 'house-chores'
  | 'music'
  | 'day-job'
  | 'sleep-rest';

export interface ActivityPreset {
  id: ActivityPresetId;
  label: string;
  description: string;
  suggestedRole: BlockRole;
  statProfile: StatVector;
}

export const ACTIVITY_PRESETS: readonly ActivityPreset[] = [
  {
    id: 'deep-coding',
    label: 'Deep Coding',
    description: 'Heavy analytical focus with light creative problem-solving and planning.',
    suggestedRole: 'project',
    statProfile: createStatVector({
      analytical: -3,
      creative: -1,
      executive: -1,
      physical: 0,
      social: 0,
    }),
  },
  {
    id: 'planning',
    label: 'Planning',
    description: 'Roadmapping, task breakdown, and life or project organization.',
    suggestedRole: 'project',
    statProfile: createStatVector({
      analytical: -1,
      creative: -1,
      executive: -3,
      physical: 0,
      social: 0,
    }),
  },
  {
    id: 'testing-qa',
    label: 'Testing/QA',
    description: 'Verification, debugging edge cases, and methodical checklists.',
    suggestedRole: 'project',
    statProfile: createStatVector({
      analytical: -2,
      creative: 0,
      executive: -2,
      physical: 0,
      social: 0,
    }),
  },
  {
    id: 'workout',
    label: 'Workout',
    description: 'High physical exertion that clears mental cobwebs and refreshes focus.',
    suggestedRole: 'routine',
    statProfile: createStatVector({
      analytical: 1,
      creative: 1,
      executive: 0,
      physical: -3,
      social: 0,
    }),
  },
  {
    id: 'house-chores',
    label: 'House Chores',
    description: 'Active upkeep, cleaning, errands, and light organization.',
    suggestedRole: 'routine',
    statProfile: createStatVector({
      analytical: 1,
      creative: 0,
      executive: -1,
      physical: -2,
      social: 0,
    }),
  },
  {
    id: 'music',
    label: 'Music',
    description: 'Creative practice or improvisation that restores analytical stamina.',
    suggestedRole: 'project',
    statProfile: createStatVector({
      analytical: 1,
      creative: -2,
      executive: 0,
      physical: -1,
      social: 0,
    }),
  },
  {
    id: 'day-job',
    label: 'Day Job',
    description:
      'Sustained knowledge-work commitment draining analytical, executive, and social reserves.',
    suggestedRole: 'blocked',
    statProfile: createStatVector({
      analytical: -3,
      creative: 0,
      executive: -2,
      physical: 0,
      social: -1,
    }),
  },
  {
    id: 'sleep-rest',
    label: 'Sleep/Rest',
    description: 'Restorative sleep or intentional downtime refreshing all 5 muscle groups.',
    suggestedRole: 'rest',
    statProfile: createStatVector({
      analytical: 2,
      creative: 2,
      executive: 2,
      physical: 2,
      social: 2,
    }),
  },
] as const;

export function getPresetById(id: ActivityPresetId): ActivityPreset {
  const found = ACTIVITY_PRESETS.find((preset) => preset.id === id);
  if (!found) {
    throw new Error(`Unknown activity preset: ${id}`);
  }
  return {
    ...found,
    statProfile: { ...found.statProfile },
  };
}
