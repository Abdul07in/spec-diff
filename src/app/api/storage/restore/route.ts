import { NextRequest } from 'next/server';
import { z } from 'zod';
import {
  apiError,
  apiSuccess,
  safeErrorMessage,
  zodErrorResponse,
} from '@/src/server/api/response';
import { listDatabaseBackups, restoreDatabaseFromBackup } from '@/src/server/db/client';
import { guardApiRequest } from '@/src/server/security/requestGuard';
import {
  MAX_STANDARD_JSON_BYTES,
  parseJsonBodyWithLimit,
} from '@/src/server/validation/apiSchemas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const restoreSchema = z.object({
  filename: z.string().trim().min(1).max(200),
});

export async function POST(req: NextRequest) {
  const denied = guardApiRequest(req);
  if (denied) return denied;

  const rawBody = await parseJsonBodyWithLimit(req, MAX_STANDARD_JSON_BYTES);
  if (!rawBody.ok) return rawBody.response;

  const parsed = restoreSchema.safeParse(rawBody.data);
  if (!parsed.success) return zodErrorResponse(parsed.error);

  try {
    const result = restoreDatabaseFromBackup(parsed.data.filename);
    return apiSuccess({ ...result, backups: listDatabaseBackups() });
  } catch (err) {
    return apiError(safeErrorMessage(err, 'Unable to restore backup.'), {
      status: 400,
      code: 'BAD_REQUEST',
    });
  }
}
