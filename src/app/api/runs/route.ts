import { NextRequest } from 'next/server';
import {
  apiError,
  apiSuccess,
  safeErrorMessage,
  zodErrorResponse,
} from '@/src/server/api/response';
import {
  clearComparisonRuns,
  listComparisonRuns,
  listComparisonRunSummaries,
  upsertComparisonRun,
} from '@/src/server/db/repository';
import { guardApiRequest } from '@/src/server/security/requestGuard';
import {
  MAX_STORAGE_IMPORT_BYTES,
  parseJsonBodyWithLimit,
  runRecordSchema,
} from '@/src/server/validation/apiSchemas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const denied = guardApiRequest(req);
  if (denied) return denied;

  const limitParam = Number(req.nextUrl.searchParams.get('limit') || '50');
  const limit = Number.isFinite(limitParam) ? limitParam : 50;
  const summaryOnly = req.nextUrl.searchParams.get('summary') === '1';

  try {
    const runs = summaryOnly
      ? await listComparisonRunSummaries(limit)
      : await listComparisonRuns(limit);
    return apiSuccess({ runs });
  } catch (err) {
    return apiError(safeErrorMessage(err, 'Unable to load comparison history.'), {
      status: 500,
      code: 'INTERNAL_ERROR',
    });
  }
}

export async function POST(req: NextRequest) {
  const denied = guardApiRequest(req);
  if (denied) return denied;

  // Comparison runs may include data URL screenshots, so allow up to 16 MB.
  const rawBody = await parseJsonBodyWithLimit(req, MAX_STORAGE_IMPORT_BYTES);
  if (!rawBody.ok) return rawBody.response;

  const parsed = runRecordSchema.safeParse(rawBody.data);
  if (!parsed.success) return zodErrorResponse(parsed.error);

  try {
    const saved = await upsertComparisonRun(parsed.data);
    return apiSuccess({ run: saved }, 201);
  } catch (err) {
    return apiError(safeErrorMessage(err, 'Unable to save comparison run.'), {
      status: 500,
      code: 'INTERNAL_ERROR',
    });
  }
}

export async function DELETE(req: NextRequest) {
  const denied = guardApiRequest(req);
  if (denied) return denied;

  try {
    await clearComparisonRuns();
    return apiSuccess({ cleared: true });
  } catch (err) {
    return apiError(safeErrorMessage(err, 'Unable to clear comparison history.'), {
      status: 500,
      code: 'INTERNAL_ERROR',
    });
  }
}
