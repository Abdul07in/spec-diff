import { NextRequest, NextResponse } from 'next/server';
import { isSiteCaptureAvailable } from '@/server/siteCapture';
import { serverEnv } from '@/src/server/env';
import {
  guardApiRequest,
  hasValidLanToken,
  LAN_AUTH_COOKIE_NAME,
} from '@/src/server/security/requestGuard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const denied = guardApiRequest(req);
  if (denied) {
    // Allow unauthenticated clients to discover that LAN auth is required without leaking config.
    if (serverEnv.allowLanAccess) {
      return NextResponse.json(
        {
          lanAccessEnabled: true,
          lanAuthRequired: true,
          authenticated: false,
        },
        { status: 401 },
      );
    }
    return denied;
  }

  const cookieToken = req.cookies.get(LAN_AUTH_COOKIE_NAME)?.value;
  return NextResponse.json({
    figmaServerTokenConfigured: serverEnv.isFigmaServerTokenConfigured,
    figmaOAuthConfigured: serverEnv.isFigmaOAuthConfigured,
    siteCaptureAvailable: isSiteCaptureAvailable(),
    localTargetsEnabled: serverEnv.allowLocalTargets,
    lanAccessEnabled: serverEnv.allowLanAccess,
    lanAuthRequired: serverEnv.allowLanAccess,
    authenticated: !serverEnv.allowLanAccess || hasValidLanToken(req.headers, cookieToken),
    dbConfigured: true,
    dbMode: serverEnv.dbPath === ':memory:' ? 'memory' : 'sqlite',
  });
}
