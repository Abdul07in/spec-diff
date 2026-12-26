import dns from 'node:dns/promises';
import net from 'node:net';

export function isPrivateOrReservedIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }

  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === '::' || lower === '::1') return true;
    if (lower.startsWith('fc') || lower.startsWith('fd')) return true;
    if (lower.startsWith('fe80:')) return true;
    if (lower.startsWith('ff')) return true;
    if (lower.startsWith('::ffff:')) {
      const mapped = lower.slice(7);
      if (net.isIPv4(mapped)) return isPrivateOrReservedIp(mapped);
    }
    return false;
  }

  return true;
}

export async function assertSafeExternalUrl(rawUrl: string): Promise<URL> {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only http:// and https:// URLs are allowed.');
  }
  const hostname = parsed.hostname.toLowerCase();
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    throw new Error('Local and internal network addresses cannot be checked.');
  }
  if (net.isIP(hostname)) {
    if (isPrivateOrReservedIp(hostname)) {
      throw new Error('Private or reserved IP addresses cannot be checked.');
    }
    return parsed;
  }
  const records = await dns.lookup(hostname, { all: true });
  if (records.length === 0) {
    throw new Error('Hostname could not be resolved.');
  }
  for (const rec of records) {
    if (isPrivateOrReservedIp(rec.address)) {
      throw new Error('Target resolves to a private or reserved IP address.');
    }
  }
  return parsed;
}

export function isAllowedFigmaImageHost(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:') return false;
    const h = u.hostname.toLowerCase();
    return (
      h === 'figma.com' ||
      h.endsWith('.figma.com') ||
      h.endsWith('.amazonaws.com')
    );
  } catch {
    return false;
  }
}

export function checkFrameability(headers: Headers): { frameable: boolean; reason?: string } {
  const xfo = (headers.get('x-frame-options') || '').trim().toUpperCase();
  if (xfo === 'DENY' || xfo === 'SAMEORIGIN') {
    return {
      frameable: false,
      reason: `Site sets X-Frame-Options: ${xfo}. Use a screenshot upload or the generated Playwright capture script for pixel diffing.`,
    };
  }

  const csp = headers.get('content-security-policy') || '';
  const match = csp.match(/frame-ancestors\s+([^;]+)/i);
  if (match) {
    const directive = match[1].trim().toLowerCase();
    if (directive.includes("'none'") || (directive.includes("'self'") && !directive.includes('*'))) {
      return {
        frameable: false,
        reason:
          'Site Content-Security-Policy restricts iframe embedding. Upload a screenshot or run the Playwright capture script for pixel diffing.',
      };
    }
  }
  return { frameable: true };
}

export function extractTitle(htmlSnippet: string): string | undefined {
  const m = htmlSnippet.match(/<title[^>]*>([^<]{1,180})<\/title>/i);
  if (!m) return undefined;
  return m[1].replace(/\s+/g, ' ').trim();
}

export function isFigmaOAuthConfigured(): boolean {
  return Boolean(
    process.env['FIGMA_CLIENT_ID']?.trim() && process.env['FIGMA_CLIENT_SECRET']?.trim(),
  );
}
