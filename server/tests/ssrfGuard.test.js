import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {
  isBlockedIpAddress,
  validatePublicUrlSyntax,
  buildHealthCheckUrl,
} from '../src/utils/ssrfGuard.js';
import { performHttpHealthCheck } from '../src/services/urlMonitoringService.js';

test('SSRF Guard: rejects localhost, private IPv4, IPv6 private, and cloud metadata URLs', () => {
  const blockedUrls = [
    'https://localhost/health',
    'https://sub.localhost/api',
    'https://127.0.0.1/health',
    'https://10.0.0.5/internal',
    'https://172.16.0.10/admin',
    'https://192.168.1.1/router',
    'https://169.254.169.254/latest/meta-data/',
    'https://metadata.google.internal/computeMetadata/v1/',
    'https://[::1]/health',
    'https://[fc00::1]/health',
    'https://[fe80::1]/health',
    'https://[::ffff:127.0.0.1]/health',
    'http://example.com/health', // non-HTTPS rejected
  ];

  for (const url of blockedUrls) {
    assert.throws(() => validatePublicUrlSyntax(url), /not permitted|not allowed|HTTPS/i, `Expected rejection for ${url}`);
  }
});

test('SSRF Guard: isBlockedIpAddress catches private/reserved ranges and allows public IPs', () => {
  assert.equal(isBlockedIpAddress('127.0.0.1'), true);
  assert.equal(isBlockedIpAddress('10.1.2.3'), true);
  assert.equal(isBlockedIpAddress('172.31.255.255'), true);
  assert.equal(isBlockedIpAddress('192.168.0.1'), true);
  assert.equal(isBlockedIpAddress('169.254.169.254'), true);
  assert.equal(isBlockedIpAddress('::1'), true);
  assert.equal(isBlockedIpAddress('fd12:3456:789a::1'), true);
  assert.equal(isBlockedIpAddress('8.8.8.8'), false);
  assert.equal(isBlockedIpAddress('1.1.1.1'), false);
});

test('SSRF Guard: buildHealthCheckUrl normalizes valid public HTTPS URL', () => {
  const res = buildHealthCheckUrl('https://myapp.vercel.app', 'api/health');
  assert.equal(res.deploymentUrl, 'https://myapp.vercel.app');
  assert.equal(res.healthCheckPath, '/api/health');
  assert.equal(res.healthCheckUrl, 'https://myapp.vercel.app/api/health');
});

test('SSRF Guard: blocks HTTP redirect to private/metadata IP', async () => {
  const server = http.createServer((_req, res) => {
    res.writeHead(302, { Location: 'https://169.254.169.254/latest/meta-data/' });
    res.end();
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;

  try {
    const result = await performHttpHealthCheck(`http://127.0.0.1:${port}/`, {
      allowHttpForTesting: true,
      allowLoopbackForTesting: true,
    });
    assert.equal(result.isSuccessful, false);
    assert.equal(result.errorType, 'SSRF_BLOCKED');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
