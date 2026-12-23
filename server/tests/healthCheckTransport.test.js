import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import dnsPromises from 'node:dns/promises';
import { isBlockedIpAddress } from '../src/utils/ssrfGuard.js';
import { performHttpHealthCheck } from '../src/services/urlMonitoringService.js';
import { isTrustedSrvTarget } from '../src/config/db.js';

const LOCAL = { allowHttpForTesting: true, allowLoopbackForTesting: true, timeoutMs: 500 };

const withServer = async (handler, run) => {
  const server = http.createServer(handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    return await run(server.address().port);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
};

test('a healthy page larger than 256 KB is UP', () =>
  withServer(
    (_req, res) => res.end(Buffer.alloc(600 * 1024, 'a')),
    async (port) => {
      const result = await performHttpHealthCheck(`http://127.0.0.1:${port}/`, LOCAL);
      assert.equal(result.status, 'UP');
      assert.equal(result.isSuccessful, true);
    }
  ));

test('a server that trickles its body cannot stall the check', () =>
  withServer(
    (_req, res) => {
      res.writeHead(200);
      const timer = setInterval(() => res.write('x'), 50);
      res.on('close', () => clearInterval(timer));
    },
    async (port) => {
      const startedAt = Date.now();
      await performHttpHealthCheck(`http://127.0.0.1:${port}/`, LOCAL);
      assert.ok(Date.now() - startedAt < 1500);
    }
  ));

test('the timeout covers the whole redirect chain, not each hop', () =>
  withServer(
    (_req, res) => setTimeout(() => res.writeHead(302, { Location: '/next' }).end(), 300),
    async (port) => {
      const result = await performHttpHealthCheck(`http://127.0.0.1:${port}/`, LOCAL);
      assert.equal(result.status, 'TIMEOUT');
      assert.ok(result.responseTimeMs < 1000);
    }
  ));

test('the timeout covers a DNS lookup that never answers', async () => {
  const lookup = mock.method(dnsPromises, 'lookup', () => new Promise(() => {}));
  // AbortSignal.timeout is unref'd, so hold the event loop open as a running server would
  const keepAlive = setInterval(() => {}, 1000);
  try {
    const result = await performHttpHealthCheck('https://hangs.test/', { timeoutMs: 200 });
    assert.equal(result.status, 'TIMEOUT');
  } finally {
    clearInterval(keepAlive);
    lookup.mock.restore();
  }
});

test('more than 3 redirects is a failed check', () =>
  withServer(
    (_req, res) => res.writeHead(302, { Location: '/again' }).end(),
    async (port) => {
      const result = await performHttpHealthCheck(`http://127.0.0.1:${port}/`, LOCAL);
      assert.equal(result.errorType, 'TOO_MANY_REDIRECTS');
      assert.equal(result.isSuccessful, false);
    }
  ));

test('a TLS handshake failure is reported as SSL_ERROR', () =>
  withServer(
    (_req, res) => res.end('plain http'),
    async (port) => {
      const result = await performHttpHealthCheck(`https://127.0.0.1:${port}/`, LOCAL);
      assert.equal(result.status, 'DOWN');
      assert.equal(result.errorType, 'SSL_ERROR');
    }
  ));

test('DNS rebinding: the connection uses the validated address and never resolves again', () =>
  withServer(
    (_req, res) => res.end('ok'),
    async (port) => {
      const answers = [[{ address: '127.0.0.1', family: 4 }], [{ address: '10.0.0.1', family: 4 }]];
      const lookup = mock.method(dnsPromises, 'lookup', async () => answers.shift());
      try {
        const result = await performHttpHealthCheck(`http://rebind.test:${port}/`, LOCAL);
        assert.equal(result.status, 'UP');
        assert.equal(lookup.mock.callCount(), 1);
      } finally {
        lookup.mock.restore();
      }
    }
  ));

test('a hostname is blocked when any of its addresses is private', async () => {
  const lookup = mock.method(dnsPromises, 'lookup', async () => [
    { address: '93.184.216.34', family: 4 },
    { address: '169.254.169.254', family: 4 },
  ]);
  try {
    const result = await performHttpHealthCheck('https://mixed.test/');
    assert.equal(result.errorType, 'SSRF_BLOCKED');
  } finally {
    lookup.mock.restore();
  }
});

test('IPv6 forms that embed or reach internal addresses are blocked', () => {
  for (const ip of [
    '::',
    '::7f00:1', // IPv4-compatible 127.0.0.1
    '::ffff:a9fe:a9fe', // IPv4-mapped 169.254.169.254
    '64:ff9b::a9fe:a9fe', // NAT64 169.254.169.254
    '2002:7f00:1::', // 6to4 127.0.0.1
    '2001:0:1::1', // Teredo
    '2001:db8::1',
    'fec0::1',
    'fe80::1%eth0',
    'ff02::1',
  ]) {
    assert.equal(isBlockedIpAddress(ip), true, ip);
  }
  assert.equal(isBlockedIpAddress('2606:4700:4700::1111'), false);
  assert.equal(isBlockedIpAddress('2a00:1450:4001:81b::200e'), false);
});

test('NAT64 addresses are judged by the IPv4 address they carry', () => {
  for (const ip of [
    '64:ff9b::', // 0.0.0.0
    '64:ff9b::1', // 0.0.0.1
    '64:ff9b::a00:0', // 10.0.0.0
    '64:ff9b::7f00:1', // 127.0.0.1
    '64:ff9b::192.168.1.1',
    '64:ff9b:0:0:0:0:a9fe:a9fe', // 169.254.169.254
    '64:ff9b::1:689a:5969', // outside the /96
    '64:ff9b:1::689a:5969', // local-use NAT64 prefix
  ]) {
    assert.equal(isBlockedIpAddress(ip), true, ip);
  }
  assert.equal(isBlockedIpAddress('64:ff9b::7f00:1', { allowLoopbackForTesting: true }), true);
  assert.equal(isBlockedIpAddress('64:ff9b::689a:5969'), false); // 104.154.89.105
  assert.equal(isBlockedIpAddress('64:ff9b::808:808'), false); // 8.8.8.8
});

test('MongoDB SRV answers outside the cluster domain are rejected', () => {
  const host = 'cluster0.abcde.mongodb.net';
  assert.equal(isTrustedSrvTarget(host, 'cluster0-shard-00-00.abcde.mongodb.net'), true);
  assert.equal(isTrustedSrvTarget(host, 'attacker.example'), false);
  assert.equal(isTrustedSrvTarget(host, 'attacker.example/.abcde.mongodb.net'), false);
  assert.equal(isTrustedSrvTarget(host, 'evilabcde.mongodb.net'), false);
});
