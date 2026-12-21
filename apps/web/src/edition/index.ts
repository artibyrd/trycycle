import { shallowRef, type ShallowRef } from 'vue';
import { communityEdition } from './community';
import type { EditionConfig } from './types';

export const activeEditionRef: ShallowRef<EditionConfig> = shallowRef(communityEdition);

export function getActiveEdition(): EditionConfig {
  return activeEditionRef.value;
}

export function setActiveEdition(edition: EditionConfig): void {
  activeEditionRef.value = edition;
}

export function resetActiveEdition(): void {
  activeEditionRef.value = communityEdition;
}

export { communityEdition };
export type {
  AuthProviderDescriptor,
  EditionConfig,
  EditionId,
  EditionMountOutcome,
} from './types';
