import { useCallback, useEffect, useRef, useState } from 'react';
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

interface BackupEntry {
  filename: string;
  sizeBytes: number;
  createdAt: string;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function LocalStorageCard() {
  const [backups, setBackups] = useState<BackupEntry[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadBackups = useCallback(async () => {
    try {
      const res = await fetch('/api/storage/backup', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as { ok?: boolean; backups?: BackupEntry[] };
      if (data.ok && Array.isArray(data.backups)) {
        setBackups(data.backups);
      }
    } catch {
      // Ignore transient errors
    }
  }, []);

  useEffect(() => {
    void loadBackups();
  }, [loadBackups]);

  const handleCreateBackup = async () => {
    setBusy('backup');
    try {
      const res = await fetch('/api/storage/backup', { method: 'POST' });
      const data = (await res.json()) as { ok?: boolean; error?: string; backups?: BackupEntry[] };
      if (!res.ok || !data.ok) {
        toast.error(data.error || 'Unable to create database backup.');
        return;
      }
      setBackups(data.backups ?? []);
      toast.success('Local database backup created');
    } catch {
      toast.error('Failed to reach backup endpoint.');
    } finally {
      setBusy(null);
    }
  };

  const handleRestore = async (filename: string) => {
    setBusy(`restore:${filename}`);
    try {
      const res = await fetch('/api/storage/restore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string; backups?: BackupEntry[] };
      if (!res.ok || !data.ok) {
        toast.error(data.error || 'Unable to restore database backup.');
        return;
      }
      setBackups(data.backups ?? []);
      toast.success('Backup restored (safety snapshot saved). Reload to refresh history.');
    } catch {
      toast.error('Failed to restore database backup.');
    } finally {
      setBusy(null);
    }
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
    setBusy('import');
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      const res = await fetch('/api/storage/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        importedRuns?: number;
        importedSettings?: number;
      };
      if (!res.ok || !data.ok) {
        toast.error(data.error || 'Unable to import JSON bundle.');
        return;
      }
      toast.success(
        `Imported ${data.importedRuns ?? 0} runs and ${data.importedSettings ?? 0} settings.`,
      );
    } catch {
      toast.error('Selected file is not a valid SpecDiff JSON export.');
    } finally {
      setBusy(null);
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
