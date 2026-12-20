<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue';
import type { BackupSummary, ParsedBackupResult } from '@trycycle/shared';
import { AlertTriangle, Download, FileJson2, ShieldAlert } from 'lucide-vue-next';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import type { RestoreMode } from '@/services/backupService';

const props = defineProps<{
  open: boolean;
  filename: string;
  parsed: ParsedBackupResult | null;
  localSummary: BackupSummary;
  isRestoring: boolean;
  restoreError: string | null;
}>();

const emit = defineEmits<{
  'update:open': [value: boolean];
  confirm: [options: { mode: RestoreMode; restorePreferences: boolean }];
  'download-current': [];
}>();

const idPrefix = useId();
const replaceRadioId = `${idPrefix}-mode-replace`;
const mergeRadioId = `${idPrefix}-mode-merge`;
const prefsCheckboxId = `${idPrefix}-restore-prefs`;

const selectedMode = ref<RestoreMode>('replace');
const restorePreferences = ref(true);

watch(
  () => [props.open, props.parsed] as const,
  ([isOpen, parsed]) => {
    if (isOpen) {
      selectedMode.value = 'replace';
      restorePreferences.value = Boolean(parsed?.summary.hasPreferences);
    }
  },
  { immediate: true },
);

const formattedExportedAt = computed(() => {
  const iso = props.parsed?.backup.exportedAt;
  if (!iso) {
    return '';
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
});

const comparisonRows = computed(() => {
  const incoming = props.parsed?.summary;
  if (!incoming) {
    return [];
  }
  return [
    { label: 'Projects', backup: incoming.projects, local: props.localSummary.projects },
    { label: 'Tasks', backup: incoming.tasks, local: props.localSummary.tasks },
    {
      label: 'Day Templates',
      backup: incoming.dayTemplates,
      local: props.localSummary.dayTemplates,
    },
    { label: 'Daily Logs', backup: incoming.dailyLogs, local: props.localSummary.dailyLogs },
    { label: 'Time Blocks', backup: incoming.timeBlocks, local: props.localSummary.timeBlocks },
  ];
});

function handleConfirm(): void {
  emit('confirm', {
    mode: selectedMode.value,
    restorePreferences: Boolean(props.parsed?.summary.hasPreferences && restorePreferences.value),
  });
}
</script>

<template>
  <Dialog
    :open="props.open"
    title="Restore from Backup"
    description="Review the backup snapshot below and choose how to apply it to your local data."
    content-class="max-w-xl"
    @update:open="emit('update:open', $event)"
  >
    <div v-if="props.parsed" class="space-y-4 text-sm">
      <!-- Backup File Metadata -->
      <div
        class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2.5"
      >
        <div class="flex items-center gap-2 min-w-0">
          <FileJson2 aria-hidden="true" class="h-4 w-4 shrink-0 text-primary" />
          <div class="min-w-0">
            <div class="truncate font-mono text-xs font-medium text-foreground">
              {{ props.filename }}
            </div>
            <div class="text-[11px] text-muted-foreground">Exported {{ formattedExportedAt }}</div>
          </div>
        </div>
        <Badge variant="outline" class="text-[10px] shrink-0">
          Schema v{{ props.parsed.backup.schemaVersion }}
        </Badge>
      </div>

      <!-- Counts Comparison Table -->
      <div class="overflow-hidden rounded-lg border border-border">
        <table class="w-full text-left text-xs">
          <caption class="sr-only">
            Comparison of record counts in the backup file versus current local data
          </caption>
          <thead class="bg-muted/50 text-muted-foreground">
            <tr>
              <th scope="col" class="px-3 py-2 font-medium">Collection</th>
              <th scope="col" class="px-3 py-2 text-right font-medium">In Backup</th>
              <th scope="col" class="px-3 py-2 text-right font-medium">Current Local</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-border">
            <tr v-for="row in comparisonRows" :key="row.label">
              <th scope="row" class="px-3 py-1.5 font-normal text-foreground">
                {{ row.label }}
              </th>
              <td class="px-3 py-1.5 text-right font-medium tabular-nums text-foreground">
                {{ row.backup }}
              </td>
              <td class="px-3 py-1.5 text-right tabular-nums text-muted-foreground">
                {{ row.local }}
              </td>
            </tr>
            <tr class="bg-muted/20">
              <th scope="row" class="px-3 py-1.5 font-normal text-foreground">
                Display Preferences
              </th>
              <td class="px-3 py-1.5 text-right text-foreground">
                {{ props.parsed.summary.hasPreferences ? 'Included' : 'Not included' }}
              </td>
              <td class="px-3 py-1.5 text-right text-muted-foreground">Saved</td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- Non-Fatal Warnings -->
      <div
        v-if="props.parsed.warnings.length > 0"
        class="rounded-lg border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-200 space-y-1.5"
      >
        <div class="flex items-center gap-1.5 font-medium text-amber-100">
          <AlertTriangle aria-hidden="true" class="h-3.5 w-3.5 shrink-0" />
          <span>Backup notes ({{ props.parsed.warnings.length }})</span>
        </div>
        <ul class="list-disc pl-5 space-y-0.5 text-amber-200/90">
          <li v-for="(warning, idx) in props.parsed.warnings" :key="idx">
            {{ warning }}
          </li>
        </ul>
      </div>

      <!-- Restore Mode Fieldset -->
      <fieldset class="space-y-2">
        <legend class="text-xs font-medium text-foreground mb-1.5">Restore mode</legend>

        <label
          :for="replaceRadioId"
          class="flex items-start gap-2.5 rounded-lg border p-3 transition-colors cursor-pointer"
          :class="
            selectedMode === 'replace'
              ? 'border-primary bg-primary/10'
              : 'border-border hover:bg-accent/50'
          "
        >
          <input
            :id="replaceRadioId"
            v-model="selectedMode"
            type="radio"
            name="restore-mode"
            value="replace"
            data-testid="restore-mode-replace"
            class="mt-0.5 accent-primary cursor-pointer"
          />
          <span class="space-y-0.5">
            <span class="block text-xs font-medium text-foreground"> Replace all local data </span>
            <span class="block text-[11px] text-muted-foreground">
              Restores this exact snapshot and tombstones local items not in the file so cloud sync
              mirrors the restore across devices.
            </span>
          </span>
        </label>

        <label
          :for="mergeRadioId"
          class="flex items-start gap-2.5 rounded-lg border p-3 transition-colors cursor-pointer"
          :class="
            selectedMode === 'merge'
              ? 'border-primary bg-primary/10'
              : 'border-border hover:bg-accent/50'
          "
        >
          <input
            :id="mergeRadioId"
            v-model="selectedMode"
            type="radio"
            name="restore-mode"
            value="merge"
            data-testid="restore-mode-merge"
            class="mt-0.5 accent-primary cursor-pointer"
          />
          <span class="space-y-0.5">
            <span class="block text-xs font-medium text-foreground">
              Merge with existing data
            </span>
            <span class="block text-[11px] text-muted-foreground">
              Keeps your current items, imports missing or deleted records from the backup, and
              preserves any strictly newer local edits.
            </span>
          </span>
        </label>
      </fieldset>

      <!-- Preferences Toggle -->
      <div
        v-if="props.parsed.summary.hasPreferences"
        class="flex items-start gap-2.5 rounded-lg border border-border px-3 py-2.5"
      >
        <input
          :id="prefsCheckboxId"
          v-model="restorePreferences"
          type="checkbox"
          data-testid="restore-prefs-checkbox"
          class="mt-0.5 accent-primary cursor-pointer"
        />
        <label :for="prefsCheckboxId" class="text-xs text-foreground cursor-pointer">
          Also restore display preferences (color vision palette, solar location, and 12h/24h time
          format)
        </label>
      </div>

      <!-- Destructive Safeguard Banner for Replace Mode -->
      <div
        v-if="selectedMode === 'replace' && props.localSummary.totalRecords > 0"
        class="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs"
      >
        <div class="flex items-start gap-2 text-status-danger min-w-0 flex-1">
          <ShieldAlert aria-hidden="true" class="h-4 w-4 shrink-0 mt-0.5 text-status-danger" />
          <span>
            Replace mode will remove {{ props.localSummary.totalRecords }} current local
            {{ props.localSummary.totalRecords === 1 ? 'record' : 'records' }} not present in this
            backup.
          </span>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          data-testid="download-before-restore-btn"
          :disabled="props.isRestoring"
          @click="emit('download-current')"
        >
          <Download aria-hidden="true" class="h-3.5 w-3.5" />
          Download current backup first
        </Button>
      </div>

      <p
        v-if="props.restoreError"
        role="alert"
        data-testid="restore-dialog-error"
        class="rounded-md border border-destructive/50 bg-destructive/15 px-3 py-2 text-xs text-status-danger"
      >
        {{ props.restoreError }}
      </p>
    </div>

    <template #footer>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        data-testid="restore-cancel-btn"
        :disabled="props.isRestoring"
        @click="emit('update:open', false)"
      >
        Cancel
      </Button>
      <Button
        type="button"
        size="sm"
        :variant="selectedMode === 'replace' ? 'destructive' : 'default'"
        data-testid="restore-confirm-btn"
        :disabled="props.isRestoring || !props.parsed"
        @click="handleConfirm"
      >
        {{
          props.isRestoring
            ? 'Restoring…'
            : selectedMode === 'replace'
              ? 'Replace & Restore'
              : 'Merge Backup'
        }}
      </Button>
    </template>
  </Dialog>
</template>
