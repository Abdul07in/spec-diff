import { NextResponse } from 'next/server';
import { isSiteCaptureAvailable } from '@/server/siteCapture';
import { isFigmaOAuthConfigured, isLocalTargetsEnabled } from '@/server/urlSafety';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({
    figmaServerTokenConfigured: Boolean(process.env['FIGMA_ACCESS_TOKEN']?.trim()),
    figmaOAuthConfigured: isFigmaOAuthConfigured(),
    siteCaptureAvailable: isSiteCaptureAvailable(),
    localTargetsEnabled: isLocalTargetsEnabled(),
  });
}
