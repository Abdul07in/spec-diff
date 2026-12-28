import { NextRequest } from 'next/server';
import { apiError, apiSuccess, safeErrorMessage } from '@/src/server/api/response';
import { createDatabaseBackup, listDatabaseBackups } from '@/src/server/db/client';
import { guardApiRequest } from '@/src/server/security/requestGuard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const denied = guardApiRequest(req);
  if (denied) return denied;

  try {
    const backups = listDatabaseBackups();
    return apiSuccess({ backups });
  } catch (err) {
    return apiError(safeErrorMessage(err, 'Unable to list backups.'), {
      status: 500,
      code: 'INTERNAL_ERROR',
    });
  }
}

export async function POST(req: NextRequest) {
  const denied = guardApiRequest(req);
  if (denied) return denied;

  try {
    const backup = createDatabaseBackup();
    return apiSuccess({ backup, backups: listDatabaseBackups() }, 201);
  } catch (err) {
    return apiError(safeErrorMessage(err, 'Unable to create database backup.'), {
      status: 400,
      code: 'BAD_REQUEST',
    });
  }
}
