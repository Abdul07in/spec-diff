import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import {
  assertSafeExternalUrl,
  isLocalTargetsEnabled,
  isLoopbackHost,
  isLoopbackIp,
  normalizeHostname,
} from './urlSafety';

const ORIGINAL_ALLOW_LOCAL = process.env['ALLOW_LOCAL_TARGETS'];

afterEach(() => {
  if (ORIGINAL_ALLOW_LOCAL === undefined) {
    delete process.env['ALLOW_LOCAL_TARGETS'];
  } else {
    process.env['ALLOW_LOCAL_TARGETS'] = ORIGINAL_ALLOW_LOCAL;
  }
});

describe('urlSafety loopback helpers', () => {
  it('normalizes bracketed IPv6 and trailing dots', () => {
    assert.equal(normalizeHostname('[::1]'), '::1');
    assert.equal(normalizeHostname('LocalHost.'), 'localhost');
  });

  it('recognizes loopback IPs only', () => {
    assert.equal(isLoopbackIp('127.0.0.1'), true);
    assert.equal(isLoopbackIp('127.5.6.7'), true);
    assert.equal(isLoopbackIp('::1'), true);
    assert.equal(isLoopbackIp('[::1]'), true);
    assert.equal(isLoopbackIp('::ffff:127.0.0.1'), true);
    assert.equal(isLoopbackIp('0.0.0.0'), false);
    assert.equal(isLoopbackIp('169.254.169.254'), false);
    assert.equal(isLoopbackIp('192.168.1.10'), false);
    assert.equal(isLoopbackIp('10.0.0.1'), false);
    assert.equal(isLoopbackIp('fe80::1'), false);
  });

  it('recognizes loopback hosts only', () => {
    assert.equal(isLoopbackHost('localhost'), true);
    assert.equal(isLoopbackHost('app.localhost'), true);
    assert.equal(isLoopbackHost('127.0.0.1'), true);
    assert.equal(isLoopbackHost('[::1]'), true);
    assert.equal(isLoopbackHost('printer.local'), false);
    assert.equal(isLoopbackHost('service.internal'), false);
    assert.equal(isLoopbackHost('169.254.169.254'), false);
    assert.equal(isLoopbackHost('0.0.0.0'), false);
  });

  it('blocks localhost when ALLOW_LOCAL_TARGETS is unset or false', async () => {
    delete process.env['ALLOW_LOCAL_TARGETS'];
    assert.equal(isLocalTargetsEnabled(), false);
    await assert.rejects(() => assertSafeExternalUrl('http://localhost:5173'), /npm run local/);
    await assert.rejects(() => assertSafeExternalUrl('http://127.0.0.1:8080'), /npm run local/);
    await assert.rejects(() => assertSafeExternalUrl('http://[::1]:4000'), /npm run local/);
  });

  it('allows loopback hosts when ALLOW_LOCAL_TARGETS=true', async () => {
    process.env['ALLOW_LOCAL_TARGETS'] = 'true';
    assert.equal(isLocalTargetsEnabled(), true);
    const u1 = await assertSafeExternalUrl('http://localhost:5173/dashboard');
    assert.equal(u1.hostname, 'localhost');
    assert.equal(u1.port, '5173');
    const u2 = await assertSafeExternalUrl('http://127.0.0.1:8080');
    assert.equal(u2.hostname, '127.0.0.1');
    const u3 = await assertSafeExternalUrl('http://[::1]:4200');
    assert.equal(u3.hostname, '[::1]');
    const u4 = await assertSafeExternalUrl('http://my-app.localhost:3001');
    assert.equal(u4.hostname, 'my-app.localhost');
  });

  it('still blocks metadata, link-local, 0.0.0.0, and private LAN IPs even when ALLOW_LOCAL_TARGETS=true', async () => {
    process.env['ALLOW_LOCAL_TARGETS'] = 'true';
    const blocked = [
      'http://169.254.169.254/latest/meta-data/',
      'http://0.0.0.0:3000',
      'http://10.0.0.5:8080',
      'http://172.16.0.10:8080',
      'http://192.168.1.25:3000',
      'http://[fe80::1]:8080',
      'http://[fd00::1]:8080',
      'http://service.internal:8080',
      'http://printer.local:80',
      'file:///etc/passwd',
    ];
    for (const url of blocked) {
      await assert.rejects(() => assertSafeExternalUrl(url), `Expected ${url} to be blocked`);
    }
  });
});
