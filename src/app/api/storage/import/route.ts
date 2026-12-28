import { NextRequest } from 'next/server';
import {
  apiError,
  apiSuccess,
  safeErrorMessage,
  zodErrorResponse,
} from '@/src/server/api/response';
import { importStorageBundle } from '@/src/server/db/repository';
import { guardApiRequest } from '@/src/server/security/requestGuard';
import {
  importBundleSchema,
  MAX_STORAGE_IMPORT_BYTES,
  parseJsonBodyWithLimit,
} from '@/src/server/validation/apiSchemas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const denied = guardApiRequest(req);
  if (denied) return denied;

  const rawBody = await parseJsonBodyWithLimit(req, MAX_STORAGE_IMPORT_BYTES);
  if (!rawBody.ok) return rawBody.response;

  const parsed = importBundleSchema.safeParse(rawBody.data);
  if (!parsed.success) return zodErrorResponse(parsed.error);

  try {
    const result = await importStorageBundle({
      runs: parsed.data.runs,
      settings: parsed.data.settings,
    });
    return apiSuccess(result);
  } catch (err) {
    return apiError(safeErrorMessage(err, 'Unable to import backup bundle.'), {
      status: 500,
      code: 'INTERNAL_ERROR',
    });
  }
}
