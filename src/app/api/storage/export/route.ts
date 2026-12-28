import { NextRequest, NextResponse } from 'next/server';
import { apiError, safeErrorMessage } from '@/src/server/api/response';
import { exportStorageBundle } from '@/src/server/db/repository';
import { guardApiRequest } from '@/src/server/security/requestGuard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const denied = guardApiRequest(req);
  if (denied) return denied;

  try {
    const bundle = await exportStorageBundle();
    return new NextResponse(JSON.stringify(bundle, null, 2), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="specdiff-export-${new Date().toISOString().slice(0, 10)}.json"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    return apiError(safeErrorMessage(err, 'Unable to export local database.'), {
      status: 500,
      code: 'INTERNAL_ERROR',
    });
  }
}
