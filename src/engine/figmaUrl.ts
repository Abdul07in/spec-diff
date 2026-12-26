import type { ParsedFigmaUrl } from '../types/diff';

/**
 * Parse and validate a Figma Design/File/Proto URL or a Figma Make hosted website URL.
 * Pure function with zero network or DOM dependencies.
 */
export function parseComparisonUrl(raw: string): ParsedFigmaUrl {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, kind: 'unknown', error: 'Please enter a valid URL.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      kind: 'unknown',
      error: 'URL must include https:// or http:// (for example https://www.figma.com/design/...).',
    };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return {
      valid: false,
      kind: 'unknown',
      error: 'Only http:// and https:// URLs are supported.',
    };
  }

  const host = parsed.hostname.toLowerCase();

  // Figma Make hosted websites typically run on *.figma.site
  if (host.endsWith('.figma.site') || host === 'figma.site') {
    return {
      valid: true,
      kind: 'make',
      normalizedUrl: parsed.toString(),
    };
  }

  // Standard Figma file / design / proto URLs
  if (host === 'figma.com' || host === 'www.figma.com') {
    const parts = parsed.pathname.split('/').filter(Boolean);
    const section = parts[0];
    const fileKey = parts[1];

    if (
      (section === 'design' || section === 'file' || section === 'proto') &&
      fileKey &&
      /^[A-Za-z0-9_-]+$/.test(fileKey)
    ) {
      const nodeParam = parsed.searchParams.get('node-id');
      const normalizedNodeId = nodeParam
        ? nodeParam.replace('-', ':').trim()
        : undefined;

      if (normalizedNodeId && !/^\d+:\d+$/.test(normalizedNodeId)) {
        return {
          valid: false,
          kind: section,
          fileKey,
          error: 'Invalid node-id format. Expected values like 12-34 or 12:34.',
        };
      }

      return {
        valid: true,
        kind: section,
        fileKey,
        nodeId: normalizedNodeId,
        normalizedUrl: parsed.toString(),
      };
    }

    return {
      valid: false,
      kind: 'unknown',
      error: 'Expected a Figma link containing /design/<fileKey>, /file/<fileKey>, or /proto/<fileKey>.',
    };
  }

  // Any other public hosted website (staging/preview/Figma Make custom domain)
  return {
    valid: true,
    kind: 'make',
    normalizedUrl: parsed.toString(),
  };
}
