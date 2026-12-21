import { createRouter, createWebHistory, type RouteRecordRaw, type Router } from 'vue-router';
import { getActiveEdition, type EditionConfig } from '@/edition';
import DashboardView from '@/views/DashboardView.vue';

export const coreRoutes: readonly RouteRecordRaw[] = [
  {
    path: '/',
    name: 'today',
    component: DashboardView,
  },
  {
    path: '/agenda',
    name: 'agenda',
    redirect: { path: '/', query: { view: 'list' } },
  },
  {
    path: '/projects',
    name: 'projects',
    component: () => import('@/views/ProjectsView.vue'),
  },
  {
    path: '/templates',
    name: 'templates',
    component: () => import('@/views/TemplatesView.vue'),
  },
  {
    path: '/settings',
    name: 'settings',
    component: () => import('@/views/SettingsView.vue'),
  },
  {
    path: '/help',
    name: 'help',
    component: () => import('@/views/HelpView.vue'),
  },
];

export function createAppRouter(edition: EditionConfig = getActiveEdition()): Router {
  const routes: RouteRecordRaw[] = [...coreRoutes, ...(edition.extraRoutes ?? [])];
  const instance = createRouter({
    history: createWebHistory(),
    scrollBehavior(_to, _from, savedPosition) {
      return savedPosition ?? { top: 0 };
    },
    routes,
  });

  if (edition.beforeEachRoute) {
    instance.beforeEach(edition.beforeEachRoute);
  }

  return instance;
}

export const router = createAppRouter();
