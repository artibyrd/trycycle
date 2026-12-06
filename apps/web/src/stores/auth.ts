import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import { clearDomainData, db, getLastUserId, setLastUserId, type TrycycleWebDB } from '@/db/dexie';
import { useProjectsStore } from '@/stores/projects';
import { useSyncStore } from '@/stores/sync';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
}

export type AuthMode = 'session' | 'dev-bypass';
export type AuthStatus = 'unknown' | 'authenticated' | 'unauthenticated' | 'offline';

interface MeResponse {
  user: AuthUser;
  authMode: AuthMode;
}

export const useAuthStore = defineStore('auth', () => {
  const user = ref<AuthUser | null>(null);
  const authMode = ref<AuthMode | null>(null);
  const status = ref<AuthStatus>('unknown');
  const lastError = ref<string | null>(null);
  const isChecking = ref(false);

  let activeDb: TrycycleWebDB = db;

  const isAuthenticated = computed(() => status.value === 'authenticated' && user.value !== null);

  function configure(database: TrycycleWebDB): void {
    activeDb = database;
  }

  async function resetStoresAfterAccountClear(): Promise<void> {
    const syncStore = useSyncStore();
    await syncStore.refreshMeta();
    if (activeDb === db) {
      const projectsStore = useProjectsStore();
      await projectsStore.hydrate();
    }
  }

  async function refreshSession(): Promise<AuthStatus> {
    if (isChecking.value) {
      return status.value;
    }
    isChecking.value = true;
    lastError.value = null;

    try {
      const response = await fetch('/api/me', {
        method: 'GET',
        credentials: 'include',
        headers: {
          Accept: 'application/json',
        },
      });

      if (response.status === 401) {
        user.value = null;
        authMode.value = null;
        status.value = 'unauthenticated';
        return status.value;
      }

      if (!response.ok) {
        lastError.value = `Auth check failed (${response.status})`;
        status.value = 'unauthenticated';
        return status.value;
      }

      const data = (await response.json()) as MeResponse;
      const previousUserId = await getLastUserId(activeDb);
      if (previousUserId !== null && previousUserId !== data.user.id) {
        await clearDomainData(activeDb);
        await resetStoresAfterAccountClear();
      }
      await setLastUserId(data.user.id, activeDb);

      user.value = data.user;
      authMode.value = data.authMode;
      status.value = 'authenticated';
      return status.value;
    } catch (err) {
      status.value = 'offline';
      lastError.value = err instanceof Error ? err.message : 'Network unavailable';
      return status.value;
    } finally {
      isChecking.value = false;
    }
  }

  async function signOut(): Promise<void> {
    const leavingSessionMode = authMode.value === 'session';
    try {
      await fetch('/api/auth/sign-out', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({}),
      });
    } finally {
      user.value = null;
      authMode.value = null;
      status.value = 'unauthenticated';
      if (leavingSessionMode) {
        await clearDomainData(activeDb);
        await resetStoresAfterAccountClear();
      }
    }
  }

  return {
    user,
    authMode,
    status,
    lastError,
    isChecking,
    isAuthenticated,
    configure,
    refreshSession,
    signOut,
  };
});
