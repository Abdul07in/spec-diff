import { NextRequest } from 'next/server';
import { apiError, apiSuccess, safeErrorMessage } from '@/src/server/api/response';
import { listRecentBrowserJobs } from '@/src/server/db/repository';
import { getBrowserJobQueue } from '@/src/server/jobs/jobQueue';
import { guardApiRequest } from '@/src/server/security/requestGuard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const denied = guardApiRequest(req);
  if (denied) return denied;

  try {
    const queue = getBrowserJobQueue().getSnapshot();
    const persisted = await listRecentBrowserJobs(30).catch(() => []);
    return apiSuccess({
      activeCount: queue.activeCount,
      queuedCount: queue.queuedCount,
      maxConcurrent: queue.maxConcurrent,
      maxQueued: queue.maxQueued,
      maxPerWorkspace: queue.maxPerWorkspace,
      jobs: queue.jobs.length > 0 ? queue.jobs : persisted,
    });
  } catch (err) {
    return apiError(safeErrorMessage(err, 'Unable to read browser job queue.'), {
      status: 500,
      code: 'INTERNAL_ERROR',
    });
  }
}
