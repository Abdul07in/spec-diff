import crypto from 'node:crypto';
import { upsertBrowserJob, type StoredJobRecord } from '../db/repository';
import { serverEnv } from '../env';

export type JobKind = 'capture' | 'flow' | 'inspect';
export type JobStatus = 'queued' | 'running' | 'completed' | 'failed' | 'cancelled' | 'timed_out';

export interface JobContext {
  jobId: string;
  signal: AbortSignal;
  reportProgress: (percent: number) => void;
}

export interface JobQueueOptions {
  maxConcurrent: number;
  maxQueued: number;
  maxPerWorkspace: number;
  defaultTimeoutMs: number;
  persist?: (job: StoredJobRecord) => Promise<void>;
}

export class JobQueueError extends Error {
  readonly code: 'QUEUE_FULL' | 'WORKSPACE_QUOTA' | 'JOB_CANCELLED' | 'JOB_TIMEOUT';
  readonly status: number;

  constructor(
    code: JobQueueError['code'],
    message: string,
    status: number,
  ) {
    super(message);
    this.name = 'JobQueueError';
    this.code = code;
    this.status = status;
  }
}

interface InternalJob {
  record: StoredJobRecord;
  controller: AbortController;
  timeoutMs: number;
  run: (ctx: JobContext) => Promise<unknown>;
  resolve: (value: unknown) => void;
  reject: (err: unknown) => void;
  timer?: ReturnType<typeof setTimeout>;
  settled: boolean;
}

export class BoundedJobQueue {
  private readonly maxConcurrent: number;
  private readonly maxQueued: number;
  private readonly maxPerWorkspace: number;
  private readonly defaultTimeoutMs: number;
  private readonly persistFn?: (job: StoredJobRecord) => Promise<void>;
  private readonly pending: InternalJob[] = [];
  private readonly active = new Map<string, InternalJob>();
  private readonly recent = new Map<string, StoredJobRecord>();
  private shuttingDown = false;

  constructor(options: JobQueueOptions) {
    this.maxConcurrent = Math.max(1, options.maxConcurrent);
    this.maxQueued = Math.max(1, options.maxQueued);
    this.maxPerWorkspace = Math.max(1, options.maxPerWorkspace);
    this.defaultTimeoutMs = Math.max(1_000, options.defaultTimeoutMs);
    this.persistFn = options.persist;
  }

  private emitPersist(record: StoredJobRecord): void {
    const snapshot = { ...record };
    this.recent.set(snapshot.id, snapshot);
    if (this.recent.size > 100) {
      const oldestKey = this.recent.keys().next().value;
      if (oldestKey) this.recent.delete(oldestKey);
    }
    if (this.persistFn) {
      void this.persistFn(snapshot).catch(() => {});
    }
  }

  private countForWorkspace(workspaceKey: string): number {
    let count = 0;
    for (const job of this.pending) {
      if (job.record.workspaceKey === workspaceKey) count += 1;
    }
    for (const job of this.active.values()) {
      if (job.record.workspaceKey === workspaceKey) count += 1;
    }
    return count;
  }

  enqueue<T>(
    params: {
      kind: JobKind;
      workspaceKey?: string;
      targetUrl?: string;
      timeoutMs?: number;
    },
    task: (ctx: JobContext) => Promise<T>,
  ): { jobId: string; promise: Promise<T> } {
    if (this.shuttingDown) {
      throw new JobQueueError('QUEUE_FULL', 'Server is shutting down; new browser jobs are disabled.', 503);
    }

    const workspaceKey = params.workspaceKey || 'default';
    if (this.pending.length >= this.maxQueued) {
      throw new JobQueueError(
        'QUEUE_FULL',
        `Browser job queue is full (max ${this.maxQueued} queued). Try again shortly.`,
        429,
      );
    }

    if (this.countForWorkspace(workspaceKey) >= this.maxPerWorkspace) {
      throw new JobQueueError(
        'WORKSPACE_QUOTA',
        `Workspace job limit reached (max ${this.maxPerWorkspace} active/queued jobs).`,
        429,
      );
    }

    const jobId = `job_${crypto.randomBytes(8).toString('hex')}`;
    const now = new Date().toISOString();
    const record: StoredJobRecord = {
      id: jobId,
      kind: params.kind,
      workspaceKey,
      status: 'queued',
      progress: 0,
      targetUrl: params.targetUrl ?? null,
      errorMessage: null,
      createdAt: now,
      startedAt: null,
      finishedAt: null,
      updatedAt: now,
    };

    const controller = new AbortController();
    let resolveFn!: (value: unknown) => void;
    let rejectFn!: (err: unknown) => void;
    const promise = new Promise<T>((resolve, reject) => {
      resolveFn = resolve as (value: unknown) => void;
      rejectFn = reject;
    });

    const job: InternalJob = {
      record,
      controller,
      timeoutMs: Math.max(500, params.timeoutMs ?? this.defaultTimeoutMs),
      run: task,
      resolve: resolveFn,
      reject: rejectFn,
      settled: false,
    };

    this.pending.push(job);
    this.emitPersist(record);
    this.pump();

    return { jobId, promise };
  }

  private pump(): void {
    while (!this.shuttingDown && this.active.size < this.maxConcurrent && this.pending.length > 0) {
      const next = this.pending.shift();
      if (!next || next.settled) continue;
      this.startJob(next);
    }
  }

  private startJob(job: InternalJob): void {
    const now = new Date().toISOString();
    job.record.status = 'running';
    job.record.startedAt = now;
    job.record.updatedAt = now;
    job.record.progress = 5;
    this.active.set(job.record.id, job);
    this.emitPersist(job.record);

    job.timer = setTimeout(() => {
      if (job.settled) return;
      this.finishJob(
        job,
        'timed_out',
        new JobQueueError(
          'JOB_TIMEOUT',
          `Browser job exceeded timeout (${Math.round(job.timeoutMs / 1000)}s).`,
          504,
        ),
      );
      job.controller.abort();
    }, job.timeoutMs);
    job.timer.unref?.();

    const ctx: JobContext = {
      jobId: job.record.id,
      signal: job.controller.signal,
      reportProgress: (percent: number) => {
        if (job.settled) return;
        job.record.progress = Math.max(0, Math.min(99, Math.round(percent)));
        job.record.updatedAt = new Date().toISOString();
        this.emitPersist(job.record);
      },
    };

    void job
      .run(ctx)
      .then((result) => {
        if (job.settled) return;
        job.record.progress = 100;
        this.finishJob(job, 'completed', undefined, result);
      })
      .catch((err) => {
        if (job.settled) return;
        const status: JobStatus = job.controller.signal.aborted ? 'cancelled' : 'failed';
        this.finishJob(job, status, err);
      });
  }

  private finishJob(job: InternalJob, status: JobStatus, err?: unknown, result?: unknown): void {
    if (job.settled) return;
    job.settled = true;
    if (job.timer) {
      clearTimeout(job.timer);
      job.timer = undefined;
    }
    this.active.delete(job.record.id);

    const now = new Date().toISOString();
    job.record.status = status;
    job.record.finishedAt = now;
    job.record.updatedAt = now;
    if (err) {
      job.record.errorMessage = err instanceof Error ? err.message.slice(0, 280) : 'Job failed.';
    }
    this.emitPersist(job.record);

    if (err) {
      job.reject(err);
    } else {
      job.resolve(result);
    }

    this.pump();
  }

  cancel(jobId: string): boolean {
    const pendingIdx = this.pending.findIndex((j) => j.record.id === jobId);
    if (pendingIdx >= 0) {
      const [job] = this.pending.splice(pendingIdx, 1);
      if (job && !job.settled) {
        job.controller.abort();
        this.finishJob(
          job,
          'cancelled',
          new JobQueueError('JOB_CANCELLED', 'Browser job was cancelled.', 499),
        );
        return true;
      }
    }

    const activeJob = this.active.get(jobId);
    if (activeJob && !activeJob.settled) {
      activeJob.controller.abort();
      this.finishJob(
        activeJob,
        'cancelled',
        new JobQueueError('JOB_CANCELLED', 'Browser job was cancelled.', 499),
      );
      return true;
    }

    return false;
  }

  getSnapshot(): {
    activeCount: number;
    queuedCount: number;
    maxConcurrent: number;
    maxQueued: number;
    maxPerWorkspace: number;
    jobs: StoredJobRecord[];
  } {
    const jobs = Array.from(this.recent.values()).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt),
    );
    return {
      activeCount: this.active.size,
      queuedCount: this.pending.length,
      maxConcurrent: this.maxConcurrent,
      maxQueued: this.maxQueued,
      maxPerWorkspace: this.maxPerWorkspace,
      jobs,
    };
  }

  async shutdown(): Promise<void> {
    this.shuttingDown = true;
    const queued = this.pending.splice(0, this.pending.length);
    for (const job of queued) {
      job.controller.abort();
      this.finishJob(
        job,
        'cancelled',
        new JobQueueError('JOB_CANCELLED', 'Server shutting down.', 503),
      );
    }
    const active = Array.from(this.active.values());
    for (const job of active) {
      job.controller.abort();
      this.finishJob(
        job,
        'cancelled',
        new JobQueueError('JOB_CANCELLED', 'Server shutting down.', 503),
      );
    }
  }
}

const g = globalThis as typeof globalThis & {
  __specDiffJobQueue?: BoundedJobQueue;
};

export function getBrowserJobQueue(): BoundedJobQueue {
  if (!g.__specDiffJobQueue) {
    g.__specDiffJobQueue = new BoundedJobQueue({
      maxConcurrent: serverEnv.maxConcurrentJobs,
      maxQueued: serverEnv.maxQueuedJobs,
      maxPerWorkspace: serverEnv.maxJobsPerWorkspace,
      defaultTimeoutMs: 45_000,
      persist: upsertBrowserJob,
    });
  }
  return g.__specDiffJobQueue;
}
