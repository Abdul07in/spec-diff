import { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/src/server/api/response';
import { getBrowserJobQueue } from '@/src/server/jobs/jobQueue';
import { guardApiRequest } from '@/src/server/security/requestGuard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const denied = guardApiRequest(req);
  if (denied) return denied;

  const { id } = await context.params;
  const cleanId = id?.trim();
  if (!cleanId || cleanId.length > 128) {
    return apiError('Invalid job ID.', { status: 400, code: 'VALIDATION_ERROR' });
  }

  const cancelled = getBrowserJobQueue().cancel(cleanId);
  if (!cancelled) {
    return apiError('Job is not active or queued.', { status: 404, code: 'NOT_FOUND' });
  }

  return apiSuccess({ cancelled: true, id: cleanId });
}
