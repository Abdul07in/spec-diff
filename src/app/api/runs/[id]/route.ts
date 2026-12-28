import { NextRequest } from 'next/server';
import { apiError, apiSuccess, safeErrorMessage } from '@/src/server/api/response';
import { deleteComparisonRun } from '@/src/server/db/repository';
import { guardApiRequest } from '@/src/server/security/requestGuard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const denied = guardApiRequest(req);
  if (denied) return denied;

  const { id } = await context.params;
  const cleanId = id?.trim();
  if (!cleanId || cleanId.length > 128) {
    return apiError('Invalid run ID.', { status: 400, code: 'VALIDATION_ERROR' });
  }

  try {
    const deleted = await deleteComparisonRun(cleanId);
    if (!deleted) {
      return apiError('Comparison run not found.', { status: 404, code: 'NOT_FOUND' });
    }
    return apiSuccess({ deleted: true, id: cleanId });
  } catch (err) {
    return apiError(safeErrorMessage(err, 'Unable to delete comparison run.'), {
      status: 500,
      code: 'INTERNAL_ERROR',
    });
  }
}
