import { NextResponse } from 'next/server';
import { isSiteCaptureAvailable } from '@/server/siteCapture';
import { serverEnv } from '@/src/server/env';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({
    figmaServerTokenConfigured: serverEnv.isFigmaServerTokenConfigured,
    figmaOAuthConfigured: serverEnv.isFigmaOAuthConfigured,
    siteCaptureAvailable: isSiteCaptureAvailable(),
    localTargetsEnabled: serverEnv.allowLocalTargets,
  });
}
