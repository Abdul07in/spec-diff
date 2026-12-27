import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import { safeErrorMessage } from '@/src/server/api/response';
import { serverEnv } from '@/src/server/env';
import {
  assertSafeAuthConfig,
  normalizeAuthConfig,
} from '@/src/server/security/authConfig';
import { resolveSafeRedirectUrl } from '@/src/server/security/safeFetch';

const ORIGINAL_ALLOW_LOCAL = process.env['ALLOW_LOCAL_TARGETS'];
const ORIGINAL_GEMINI = process.env['GEMINI_API_KEY'];

afterEach(() => {
  if (ORIGINAL_ALLOW_LOCAL === undefined) {
    delete process.env['ALLOW_LOCAL_TARGETS'];
  } else {
    process.env['ALLOW_LOCAL_TARGETS'] = ORIGINAL_ALLOW_LOCAL;
  }
  if (ORIGINAL_GEMINI === undefined) {
    delete process.env['GEMINI_API_KEY'];
  } else {
    process.env['GEMINI_API_KEY'] = ORIGINAL_GEMINI;
  }
});

describe('server/security/authConfig', () => {
  it('returns undefined for missing, invalid, or none mode configs', () => {
    assert.equal(normalizeAuthConfig(null), undefined);
    assert.equal(normalizeAuthConfig('bad'), undefined);
    assert.equal(normalizeAuthConfig({ mode: 'none' }), undefined);
    assert.equal(normalizeAuthConfig({ mode: 'unknown' }), undefined);
  });

  it('bounds cookie, header, and storage arrays safely', () => {
    const auth = normalizeAuthConfig({
      mode: 'cookies',
      cookies: Array.from({ length: 40 }, (_, i) => ({ name: `c${i}`, value: 'v' })),
      headers: Array.from({ length: 20 }, (_, i) => ({ name: `h${i}`, value: 'v' })),
      storage: Array.from({ length: 30 }, (_, i) => ({ key: `k${i}`, value: 'v' })),
    });
    assert.ok(auth);
    assert.equal(auth.mode, 'cookies');
    assert.equal(auth.cookies?.length, 25);
    assert.equal(auth.headers?.length, 12);
    assert.equal(auth.storage?.length, 20);
  });

  it('rejects unsafe form-login loginUrl values', async () => {
    delete process.env['ALLOW_LOCAL_TARGETS'];
    const auth = normalizeAuthConfig({
      mode: 'form-login',
      formLogin: { loginUrl: 'http://169.254.169.254/login', username: 'u', password: 'p' },
    });
    await assert.rejects(() => assertSafeAuthConfig(auth));
  });
});

describe('server/api/response safeErrorMessage', () => {
  it('returns concise first line and strips multi-line stacks', () => {
    assert.equal(
      safeErrorMessage(new Error('Invalid URL\n    at secret/path.ts:12')),
      'Invalid URL',
    );
  });

  it('falls back cleanly on non-Error values or excessively long messages', () => {
    assert.equal(safeErrorMessage('raw string', 'Fallback'), 'Fallback');
    assert.equal(safeErrorMessage(new Error('x'.repeat(400)), 'Too long'), 'Too long');
  });
});

describe('server/env', () => {
  it('treats placeholder GEMINI_API_KEY as unconfigured', () => {
    process.env['GEMINI_API_KEY'] = 'MY_GEMINI_API_KEY';
    assert.equal(serverEnv.geminiApiKey, undefined);
    process.env['GEMINI_API_KEY'] = 'test-key-value';
    assert.equal(serverEnv.geminiApiKey, 'test-key-value');
  });
});

describe('server/security/safeFetch', () => {
  it('rejects disallowed internal URLs immediately without making network requests', async () => {
    delete process.env['ALLOW_LOCAL_TARGETS'];
    await assert.rejects(
      () => resolveSafeRedirectUrl('http://localhost:5173', { method: 'HEAD' }),
      /npm run local/,
    );
    await assert.rejects(
      () => resolveSafeRedirectUrl('http://169.254.169.254/latest/meta-data/', { method: 'HEAD' }),
    );
  });
});
