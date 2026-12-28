import { create } from 'zustand';
import { apiGet, apiPost, apiPut } from '@/src/lib/apiClient';
import {
  backupsListResponseSchema,
  settingsResponseSchema,
  storageImportResponseSchema,
  type BackupEntry,
} from '@/src/schemas';

export interface SettingsStoreState {
  backups: BackupEntry[];
  busyAction: string | null;
  lastError: string | null;
  settings: Record<string, unknown>;

  loadBackups: () => Promise<void>;
  createBackup: () => Promise<{ ok: boolean; error?: string }>;
  restoreBackup: (filename: string) => Promise<{ ok: boolean; error?: string }>;
  importBundleJson: (
    rawBundle: unknown,
  ) => Promise<{ ok: boolean; importedRuns?: number; importedSettings?: number; error?: string }>;
  loadSettings: () => Promise<void>;
  saveSettings: (entries: Record<string, unknown>) => Promise<void>;
  resetForTests: () => void;
}

const initialState = {
  backups: [] as BackupEntry[],
  busyAction: null as string | null,
  lastError: null as string | null,
  settings: {} as Record<string, unknown>,
};

export const useSettingsStore = create<SettingsStoreState>()((set) => ({
  ...initialState,

  loadBackups: async () => {
    try {
      const data = await apiGet('/api/storage/backup', backupsListResponseSchema);
      if (data.ok) {
        set({ backups: data.backups, lastError: null });
      }
    } catch {
      // Keep previous list on transient network error
    }
  },

  createBackup: async () => {
    set({ busyAction: 'backup', lastError: null });
    try {
      const data = await apiPost('/api/storage/backup', backupsListResponseSchema);
      set({ backups: data.backups, busyAction: null });
      return { ok: true };
    } catch (err) {
      const error = err instanceof Error ? err.message : 'Unable to create database backup.';
      set({ busyAction: null, lastError: error });
      return { ok: false, error };
    }
  },

  restoreBackup: async (filename: string) => {
    set({ busyAction: `restore:${filename}`, lastError: null });
    try {
      const data = await apiPost('/api/storage/restore', backupsListResponseSchema, { filename });
      set({ backups: data.backups, busyAction: null });
      return { ok: true };
    } catch (err) {
      const error = err instanceof Error ? err.message : 'Unable to restore database backup.';
      set({ busyAction: null, lastError: error });
      return { ok: false, error };
    }
  },

  importBundleJson: async (rawBundle: unknown) => {
    set({ busyAction: 'import', lastError: null });
    try {
      const data = await apiPost('/api/storage/import', storageImportResponseSchema, rawBundle);
      set({ busyAction: null });
      return {
        ok: true,
        importedRuns: data.importedRuns,
        importedSettings: data.importedSettings,
      };
    } catch (err) {
      const error = err instanceof Error ? err.message : 'Unable to import JSON bundle.';
      set({ busyAction: null, lastError: error });
      return { ok: false, error };
    }
  },

  loadSettings: async () => {
    try {
      const data = await apiGet('/api/settings', settingsResponseSchema);
      if (data.ok) {
        set({ settings: data.settings });
      }
    } catch {
      // Ignore transient errors
    }
  },

  saveSettings: async (entries: Record<string, unknown>) => {
    try {
      const data = await apiPut('/api/settings', settingsResponseSchema, entries);
      if (data.ok) {
        set({ settings: data.settings });
      }
    } catch {
      // Ignore transient errors
    }
  },

  resetForTests: () => set({ ...initialState }),
}));
