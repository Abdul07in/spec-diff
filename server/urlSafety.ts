import dns from 'node:dns/promises';
import net from 'node:net';

export const LOCAL_TARGETS_DISABLED_MESSAGE =
  'Localhost testing is disabled on this server. Run SpecDiff locally with "npm run local" (or set ALLOW_LOCAL_TARGETS=true) to inspect apps on local ports.';

export function isLocalTargetsEnabled(): boolean {
  return process.env['ALLOW_LOCAL_TARGETS']?.trim().toLowerCase() === 'true';
}

export function normalizeHostname(hostname: string): string {
  const lower = hostname.trim().toLowerCase().replace(/\.$/, '');
  if (lower.startsWith('[') && lower.endsWith(']')) {
    return lower.slice(1, -1);
  }
  return lower;
}

export function isLoopbackIp(ip: string): boolean {
  const clean = normalizeHostname(ip);
  if (net.isIPv4(clean)) {
    const parts = clean.split('.').map(Number);
    return parts.length === 4 && parts[0] === 127;
  }

  if (net.isIPv6(clean)) {
    if (clean === '::1' || clean === '0:0:0:0:0:0:0:1') return true;
    if (clean.startsWith('::ffff:')) {
      const mapped = clean.slice(7);
      if (net.isIPv4(mapped)) return isLoopbackIp(mapped);
    }
    return false;
  }

  return false;
}

export function isLoopbackHost(hostname: string): boolean {
  const clean = normalizeHostname(hostname);
  if (clean === 'localhost' || clean.endsWith('.localhost')) return true;
  if (net.isIP(clean)) return isLoopbackIp(clean);
  return false;
}

export function isPrivateOrReservedIp(ip: string): boolean {
  const clean = normalizeHostname(ip);
  if (net.isIPv4(clean)) {
    const parts = clean.split('.').map(Number);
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

  if (net.isIPv6(clean)) {
    if (clean === '::' || clean === '::1' || clean === '0:0:0:0:0:0:0:0' || clean === '0:0:0:0:0:0:0:1') {
      return true;
    }
    if (clean.startsWith('fc') || clean.startsWith('fd')) return true;
    if (clean.startsWith('fe80:')) return true;
    if (clean.startsWith('ff')) return true;
    if (clean.startsWith('::ffff:')) {
      const mapped = clean.slice(7);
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
  const hostname = normalizeHostname(parsed.hostname);
  if (!hostname) {
    throw new Error('URL hostname is missing.');
  }

  // Reject embedded credentials (user:pass@host) to avoid credential-confusion SSRF tricks
  if ((parsed.username || parsed.password) && !isLoopbackHost(hostname)) {
    throw new Error('URLs with embedded credentials are not allowed.');
  }

  if (isLoopbackHost(hostname)) {
    if (!isLocalTargetsEnabled()) {
      throw new Error(LOCAL_TARGETS_DISABLED_MESSAGE);
    }
    if (net.isIP(hostname)) {
      if (!isLoopbackIp(hostname)) {
        throw new Error('Only loopback local addresses are allowed.');
      }
      return parsed;
    }
    // Verify DNS resolution for localhost / *.localhost cannot steer to metadata or private LAN IPs
    try {
      const records = await dns.lookup(hostname, { all: true });
      if (records.length > 0 && records.some((rec) => !isLoopbackIp(rec.address))) {
        throw new Error('Local hostname resolves outside the loopback range.');
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('loopback range')) {
        throw err;
      }
      // Some OS setups resolve *.localhost inside the browser without /etc/hosts entries
      if (hostname !== 'localhost' && !hostname.endsWith('.localhost')) {
        throw new Error('Hostname could not be resolved.');
      }
    }
    return parsed;
  }

  if (hostname.endsWith('.local') || hostname.endsWith('.internal')) {
    throw new Error('Internal network addresses cannot be checked.');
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

/**
 * Checks whether a browser navigation target (including redirects) is safe to load.
 * Allows `about:blank` for initial empty tab setup; validates all other URLs strictly.
 */
export async function isSafeNavigationUrl(rawUrl: string): Promise<boolean> {
  if (!rawUrl || rawUrl === 'about:blank') return true;
  try {
    await assertSafeExternalUrl(rawUrl);
    return true;
  } catch {
    return false;
  }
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
