import { useEffect, useRef } from 'react';
import {
  Database,
  Download,
  Loader2,
  RotateCcw,
  Save,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/src/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/src/components/ui/card';
import { storageBundleSchema } from '@/src/schemas';
import { useSettingsStore } from '@/src/stores';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function LocalStorageCard() {
  const backups = useSettingsStore((s) => s.backups);
  const busy = useSettingsStore((s) => s.busyAction);
  const loadBackups = useSettingsStore((s) => s.loadBackups);
  const createBackup = useSettingsStore((s) => s.createBackup);
  const restoreBackup = useSettingsStore((s) => s.restoreBackup);
  const importBundleJson = useSettingsStore((s) => s.importBundleJson);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    void loadBackups();
  }, [loadBackups]);

  const handleCreateBackup = async () => {
    const res = await createBackup();
    if (!res.ok) {
      toast.error(res.error || 'Unable to create database backup.');
      return;
    }
    toast.success('Local database backup created');
  };

  const handleRestore = async (filename: string) => {
    const res = await restoreBackup(filename);
    if (!res.ok) {
      toast.error(res.error || 'Unable to restore database backup.');
      return;
    }
    toast.success('Backup restored (safety snapshot saved). Reload to refresh history.');
  };

  const handleExport = () => {
    const a = document.createElement('a');
    a.href = '/api/storage/export';
    a.download = `specdiff-export-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    toast.success('Export download started');
  };

  const handleImportFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      const raw = JSON.parse(text) as unknown;
      const validated = storageBundleSchema.safeParse(raw);
      if (!validated.success) {
        toast.error('Selected file does not match the SpecDiff export format.');
        return;
      }
      const res = await importBundleJson(validated.data);
      if (!res.ok) {
        toast.error(res.error || 'Unable to import JSON bundle.');
        return;
      }
      toast.success(
        `Imported ${res.importedRuns ?? 0} runs and ${res.importedSettings ?? 0} settings.`,
      );
    } catch {
      toast.error('Selected file is not a valid SpecDiff JSON export.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <Card className="gap-0 overflow-hidden shadow-xs">
      <CardHeader className="border-b border-border pb-4">
        <div className="flex items-center gap-3">
          <div className="size-9 rounded-md bg-muted border border-border flex items-center justify-center shrink-0">
            <Database className="size-4 text-foreground" aria-hidden="true" />
          </div>
          <div>
            <CardTitle className="text-[15px]">Local Database & Backups</CardTitle>
            <CardDescription className="text-xs mt-1">
              Comparison history, settings, and encrypted sessions are stored in a local SQLite database on this machine.
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="pt-5 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy !== null}
            onClick={() => void handleCreateBackup()}
          >
            {busy === 'backup' ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="size-3.5" aria-hidden="true" />
            )}
            Create Snapshot
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy !== null}
            onClick={handleExport}
          >
            <Download className="size-3.5" aria-hidden="true" />
            Export JSON
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy !== null}
            onClick={() => fileInputRef.current?.click()}
          >
            {busy === 'import' ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Upload className="size-3.5" aria-hidden="true" />
            )}
            Import JSON
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => void handleImportFile(e.target.files?.[0])}
          />
        </div>

        {backups.length > 0 ? (
          <div className="rounded-md border border-border divide-y divide-border">
            {backups.slice(0, 5).map((entry) => (
              <div
                key={entry.filename}
                className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-mono text-[11px] text-foreground truncate">
                    {entry.filename}
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    {formatBytes(entry.sizeBytes)} · {new Date(entry.createdAt).toLocaleString()}
                  </div>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={busy !== null}
                  onClick={() => void handleRestore(entry.filename)}
                  className="shrink-0 h-7 px-2 text-xs"
                >
                  {busy === `restore:${entry.filename}` ? (
                    <Loader2 className="size-3 animate-spin" aria-hidden="true" />
                  ) : (
                    <RotateCcw className="size-3" aria-hidden="true" />
                  )}
                  Restore
                </Button>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            No snapshots created yet. Create a snapshot before major upgrades or export JSON to move runs across machines.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
