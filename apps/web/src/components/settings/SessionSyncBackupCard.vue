<script setup lang="ts">
import { computed, ref, useId } from 'vue';
import { parseBackupJson, type BackupSummary, type ParsedBackupResult } from '@trycycle/shared';
import { CheckCircle2, Cloud, Database, Download, RefreshCw, Upload } from 'lucide-vue-next';
import RestoreBackupDialog from '@/components/settings/RestoreBackupDialog.vue';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  buildBackupFilename,
  downloadBackupFile,
  type RestoreMode,
} from '@/services/backupService';
import { useAuthStore } from '@/stores/auth';
import { useProjectsStore } from '@/stores/projects';
import { useScheduleStore } from '@/stores/schedule';
import { useSyncStore } from '@/stores/sync';
import { useTemplatesStore } from '@/stores/templates';

const MAX_BACKUP_FILE_BYTES = 25 * 1024 * 1024;

const authStore = useAuthStore();
const syncStore = useSyncStore();
const projectsStore = useProjectsStore();
const templatesStore = useTemplatesStore();
const scheduleStore = useScheduleStore();

const restoreFileInputId = `${useId()}-restore-file`;

const fileInputRef = ref<HTMLInputElement | null>(null);
const isExporting = ref(false);
const isRestoring = ref(false);
const restoreDialogOpen = ref(false);
const pendingBackupFilename = ref('');
const pendingParsedBackup = ref<ParsedBackupResult | null>(null);
const backupNotice = ref<string | null>(null);
const backupError = ref<string | null>(null);
const restoreDialogError = ref<string | null>(null);

const localSummary = computed<BackupSummary>(() => {
  const projects = projectsStore.visibleProjects.length;
  const tasks = projectsStore.visibleTasks.length;
  const dayTemplates = templatesStore.visibleTemplates.length;
  const dailyLogs = scheduleStore.visibleDailyLogs.length;
  const timeBlocks = scheduleStore.visibleTimeBlocks.length;
  return {
    projects,
    tasks,
    dayTemplates,
    dailyLogs,
    timeBlocks,
    totalRecords: projects + tasks + dayTemplates + dailyLogs + timeBlocks,
    hasPreferences: true,
  };
});

function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

const localSummaryText = computed(() => {
  const s = localSummary.value;
  return [
    pluralize(s.projects, 'project'),
    pluralize(s.tasks, 'task'),
    pluralize(s.dayTemplates, 'template'),
    pluralize(s.dailyLogs, 'daily log'),
    pluralize(s.timeBlocks, 'time block'),
  ].join(' · ');
});

const syncBadgeVariant = computed(() => {
  switch (syncStore.status) {
    case 'offline':
      return 'warning';
    case 'error':
    case 'unauthorized':
      return 'destructive';
    case 'syncing':
      return 'default';
    default:
      return syncStore.pendingCount > 0 ? 'warning' : 'success';
  }
});

const syncStatusText = computed(() => {
  if (!syncStore.isOnline || syncStore.status === 'offline') {
    return 'offline';
  }
  if (syncStore.status === 'syncing') {
    return 'syncing…';
  }
  if (syncStore.status === 'unauthorized') {
    return 'sign in to sync';
  }
  if (syncStore.status === 'error') {
    return 'sync error';
  }
  return syncStore.pendingCount > 0 ? `${syncStore.pendingCount} pending` : 'synced';
});

async function handleExportBackup(): Promise<void> {
  if (isExporting.value) {
    return;
  }
  isExporting.value = true;
  backupError.value = null;
  try {
    const snapshot = await syncStore.exportBackup();
    const filename = buildBackupFilename();
    downloadBackupFile(snapshot, filename);
    const total =
      snapshot.data.projects.length +
      snapshot.data.tasks.length +
      snapshot.data.dayTemplates.length +
      snapshot.data.dailyLogs.length +
      snapshot.data.timeBlocks.length;
    backupNotice.value = `Exported ${filename} (${pluralize(total, 'record')} + display preferences).`;
  } catch (err) {
    backupError.value = err instanceof Error ? err.message : 'Failed to export backup.';
  } finally {
    isExporting.value = false;
  }
}

function triggerRestorePicker(): void {
  backupError.value = null;
  fileInputRef.value?.click();
}

async function handleBackupFileSelected(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';

  if (!file) {
    return;
  }

  backupError.value = null;
  backupNotice.value = null;
  restoreDialogError.value = null;

  if (file.size > MAX_BACKUP_FILE_BYTES) {
    backupError.value = 'Backup file exceeds the 25 MB size limit.';
    return;
  }

  try {
    const text = await file.text();
    const parsed = parseBackupJson(text);
    pendingBackupFilename.value = file.name;
    pendingParsedBackup.value = parsed;
    restoreDialogOpen.value = true;
  } catch (err) {
    pendingParsedBackup.value = null;
    pendingBackupFilename.value = '';
    backupError.value =
      err instanceof Error ? err.message : 'Unable to read or validate backup file.';
  }
}

async function handleConfirmRestore(options: {
  mode: RestoreMode;
  restorePreferences: boolean;
}): Promise<void> {
  if (!pendingParsedBackup.value || isRestoring.value) {
    return;
  }
  isRestoring.value = true;
  restoreDialogError.value = null;
  try {
    const result = await syncStore.restoreBackup(pendingParsedBackup.value.backup, {
      mode: options.mode,
      restorePreferences: options.restorePreferences,
    });
    const counts = result.restoredCounts;
    const totalApplied =
      counts.projects + counts.tasks + counts.dayTemplates + counts.dailyLogs + counts.timeBlocks;

    const verb = result.mode === 'merge' ? 'Merged' : 'Restored';
    const extras: string[] = [];
    if (result.restoredPreferences) {
      extras.push('display preferences updated');
    }
    if (result.skippedNewerLocalCount > 0) {
      extras.push(`${pluralize(result.skippedNewerLocalCount, 'newer local record')} preserved`);
    }
    const suffix = extras.length > 0 ? ` (${extras.join(', ')})` : '';
    backupNotice.value = `${verb} ${pluralize(totalApplied, 'record')} from ${pendingBackupFilename.value}${suffix}.`;
    restoreDialogOpen.value = false;
    pendingParsedBackup.value = null;
    pendingBackupFilename.value = '';
  } catch (err) {
    restoreDialogError.value =
      err instanceof Error ? err.message : 'Failed to restore backup into local storage.';
  } finally {
    isRestoring.value = false;
  }
}

function handleRestoreDialogOpenChange(nextOpen: boolean): void {
  if (isRestoring.value) {
    return;
  }
  restoreDialogOpen.value = nextOpen;
  if (!nextOpen) {
    restoreDialogError.value = null;
  }
}
</script>

<template>
  <Card data-testid="settings-sync-card">
    <CardHeader>
      <CardTitle class="flex items-center gap-2">
        <Cloud aria-hidden="true" class="h-4 w-4 text-primary" />
        Session &amp; Delta Sync
      </CardTitle>
      <CardDescription>
        Cloudflare D1 delta sync diagnostics and portable JSON backups.
      </CardDescription>
    </CardHeader>
    <CardContent class="divide-y divide-border">
      <!-- Band A: Session & Cloud Delta Sync -->
      <div class="flex flex-wrap items-center justify-between gap-3 pb-4 text-sm">
        <div class="space-y-1">
          <div class="flex flex-wrap items-center gap-2">
            <span class="text-muted-foreground">Auth:</span>
            <Badge variant="outline">
              {{ authStore.status }}
            </Badge>
            <span v-if="authStore.user" class="text-xs text-muted-foreground">
              {{ authStore.user.email }}
            </span>
            <span class="text-muted-foreground/50" aria-hidden="true">·</span>
            <Badge :variant="syncBadgeVariant">
              {{ syncStatusText }}
            </Badge>
          </div>
          <div class="text-xs text-muted-foreground">
            Last synced: {{ syncStore.lastSyncedAt ?? 'Never' }} · Pending changes:
            <span class="tabular-nums">{{ syncStore.pendingCount }}</span>
          </div>
          <p v-if="syncStore.lastError" role="alert" class="text-xs text-destructive">
            {{ syncStore.lastError }}
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          data-testid="settings-sync-now-btn"
          :disabled="syncStore.status === 'syncing'"
          @click="syncStore.syncNow()"
        >
          <RefreshCw
            aria-hidden="true"
            class="h-4 w-4"
            :class="{ 'animate-spin': syncStore.status === 'syncing' }"
          />
          Sync Now
        </Button>
      </div>

      <!-- Band B: Portable JSON Backup & Restore -->
      <div class="pt-4 space-y-3">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div class="space-y-1 min-w-0 flex-1">
            <div class="flex items-center gap-1.5 text-sm font-medium text-foreground">
              <Database aria-hidden="true" class="h-4 w-4 text-primary shrink-0" />
              <span>Portable Backup (JSON)</span>
            </div>
            <p class="text-xs text-muted-foreground">
              Download a versioned JSON snapshot usable in Trycycle or external tools, or restore
              from a saved backup file.
            </p>
            <div
              data-testid="backup-local-counts"
              class="text-xs text-muted-foreground/90 tabular-nums pt-0.5"
            >
              Local data: {{ localSummaryText }}
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              type="button"
              size="sm"
              variant="outline"
              data-testid="export-backup-btn"
              :disabled="isExporting"
              @click="handleExportBackup"
            >
              <Download aria-hidden="true" class="h-4 w-4" />
              {{ isExporting ? 'Exporting…' : 'Export JSON' }}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              data-testid="restore-backup-btn"
              :disabled="isRestoring"
              @click="triggerRestorePicker"
            >
              <Upload aria-hidden="true" class="h-4 w-4" />
              Restore JSON…
            </Button>
            <label :for="restoreFileInputId" class="sr-only">
              Choose Trycycle backup JSON file
            </label>
            <input
              :id="restoreFileInputId"
              ref="fileInputRef"
              type="file"
              accept=".json,application/json"
              data-testid="restore-file-input"
              class="sr-only"
              @change="handleBackupFileSelected"
            />
          </div>
        </div>

        <div
          v-if="backupNotice"
          role="status"
          aria-live="polite"
          data-testid="backup-notice"
          class="flex items-center gap-2 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200"
        >
          <CheckCircle2 aria-hidden="true" class="h-4 w-4 shrink-0 text-status-success" />
          <span>{{ backupNotice }}</span>
        </div>

        <div
          v-if="backupError"
          role="alert"
          data-testid="backup-error"
          class="rounded-lg border border-destructive/50 bg-destructive/15 px-3 py-2 text-xs text-status-danger"
        >
          {{ backupError }}
        </div>
      </div>
    </CardContent>
  </Card>

  <RestoreBackupDialog
    :open="restoreDialogOpen"
    :filename="pendingBackupFilename"
    :parsed="pendingParsedBackup"
    :local-summary="localSummary"
    :is-restoring="isRestoring"
    :restore-error="restoreDialogError"
    @update:open="handleRestoreDialogOpenChange"
    @confirm="handleConfirmRestore"
    @download-current="handleExportBackup"
  />
</template>
