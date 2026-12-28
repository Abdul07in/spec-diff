import { NextRequest } from 'next/server';
import {
  apiError,
  apiSuccess,
  safeErrorMessage,
  zodErrorResponse,
} from '@/src/server/api/response';
import { getAllSettings, setSettings } from '@/src/server/db/repository';
import { guardApiRequest } from '@/src/server/security/requestGuard';
import {
  MAX_STANDARD_JSON_BYTES,
  parseJsonBodyWithLimit,
  settingsSchema,
} from '@/src/server/validation/apiSchemas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const denied = guardApiRequest(req);
  if (denied) return denied;

  try {
    const settings = await getAllSettings();
    return apiSuccess({ settings });
  } catch (err) {
    return apiError(safeErrorMessage(err, 'Unable to load settings.'), {
      status: 500,
      code: 'INTERNAL_ERROR',
    });
  }
}

export async function PUT(req: NextRequest) {
  const denied = guardApiRequest(req);
  if (denied) return denied;

  const rawBody = await parseJsonBodyWithLimit(req, MAX_STANDARD_JSON_BYTES);
  if (!rawBody.ok) return rawBody.response;

  const parsed = settingsSchema.safeParse(rawBody.data);
  if (!parsed.success) return zodErrorResponse(parsed.error);

  try {
    const settings = await setSettings(parsed.data);
    return apiSuccess({ settings });
  } catch (err) {
    return apiError(safeErrorMessage(err, 'Unable to save settings.'), {
      status: 500,
      code: 'INTERNAL_ERROR',
    });
  }
}
