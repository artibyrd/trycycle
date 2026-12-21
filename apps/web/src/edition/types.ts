import type { Component } from 'vue';
import type { NavigationGuardWithThis, RouteRecordRaw } from 'vue-router';
import type { TrycycleWebDB } from '@/db/dexie';
import type { SyncTransport } from '@/services/syncClient';

export type EditionId = 'community' | 'hosted';

export interface AuthProviderDescriptor {
  readonly id: string;
  readonly label: string;
  readonly kind: 'oauth' | 'magic-link';
}

export interface EditionMountOutcome {
  /** When true, skips automatic session refresh and background sync during App mount. */
  readonly skipAutoSync?: boolean;
}

/**
 * Thin extension boundary allowing downstream editions to plug in custom routing,
 * shell wrappers, sync transports, and settings panels without modifying core views.
 */
export interface EditionConfig {
  readonly id: EditionId;
  readonly displayName: string;
  readonly extraRoutes?: readonly RouteRecordRaw[];
  readonly beforeEachRoute?: NavigationGuardWithThis<undefined>;
  readonly appShell?: Component;
  readonly settingsPanel?: Component;
  readonly authProviders?: readonly AuthProviderDescriptor[];
  readonly createSyncTransport?: (database: TrycycleWebDB) => SyncTransport;
  readonly onAppMount?: () => Promise<EditionMountOutcome | void> | EditionMountOutcome | void;
}
