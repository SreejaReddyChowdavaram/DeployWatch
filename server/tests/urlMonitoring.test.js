import './setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import { User } from '../src/models/User.js';
import { Project } from '../src/models/Project.js';
import { HealthCheck } from '../src/models/HealthCheck.js';
import { Incident } from '../src/models/Incident.js';
import {
  checkProjectHealth,
  isProjectDueForCheck,
  performHttpHealthCheck,
} from '../src/services/urlMonitoringService.js';

test('URL Monitoring: HTTP 200, 404, 500, timeout, DNS failure, and connection refused', async () => {
  let mode = '200';
  const server = http.createServer((_req, res) => {
    if (mode === '200') {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('ok');
    } else if (mode === '404') {
      res.writeHead(404);
      res.end('not found');
    } else if (mode === '500') {
      res.writeHead(500);
      res.end('error');
    } else if (mode === 'timeout') {
      // Never respond within short timeout
    }
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}/health`;
  const testOpts = {
    allowHttpForTesting: true,
    allowLoopbackForTesting: true,
    timeoutMs: 5000,
  };

  try {
    mode = '200';
    const r200 = await performHttpHealthCheck(baseUrl, testOpts);
    assert.equal(r200.status, 'UP');
    assert.equal(r200.httpStatus, 200);
    assert.equal(r200.isSuccessful, true);
    assert.ok(r200.responseTimeMs >= 0);

    mode = '404';
    const r404 = await performHttpHealthCheck(baseUrl, testOpts);
    assert.equal(r404.status, 'DEGRADED');
    assert.equal(r404.httpStatus, 404);
    assert.equal(r404.isSuccessful, false);

    mode = '500';
    const r500 = await performHttpHealthCheck(baseUrl, testOpts);
    assert.equal(r500.status, 'DOWN');
    assert.equal(r500.httpStatus, 500);
    assert.equal(r500.isSuccessful, false);

    mode = 'timeout';
    const rTimeout = await performHttpHealthCheck(baseUrl, { ...testOpts, timeoutMs: 250 });
    assert.equal(rTimeout.status, 'TIMEOUT');
    assert.equal(rTimeout.errorType, 'TIMEOUT');
    assert.equal(rTimeout.isSuccessful, false);

    const rDns = await performHttpHealthCheck('https://nonexistent.invalid.deploywatch.test/');
    assert.equal(rDns.status, 'DOWN');
    assert.equal(rDns.errorType, 'DNS_FAILURE');
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }

  // Connection refused on closed port
  const rRefused = await performHttpHealthCheck(baseUrl, testOpts);
  assert.equal(rRefused.status, 'DOWN');
  assert.equal(rRefused.errorType, 'CONNECTION_ERROR');
});

test('URL Monitoring: 2-consecutive-failure rule, incident creation, no duplicate incidents, and recovery', async () => {
  await connectDatabase();
  const ts = Date.now();
  const user = await User.create({
    name: 'Monitor Test User',
    email: `mon_${ts}@deploywatch.test`,
    passwordHash: 'hashed',
  });

  let mode = '500';
  const server = http.createServer((_req, res) => {
    res.writeHead(mode === '200' ? 200 : 500);
    res.end(mode);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const testOpts = {
    allowHttpForTesting: true,
    allowLoopbackForTesting: true,
    timeoutMs: 1000,
  };

  try {
    const project = await Project.create({
      userId: user._id,
      name: 'Incident Test App',
      provider: 'RENDER',
      deploymentUrl: `http://127.0.0.1:${port}`,
      healthCheckPath: '/',
      healthCheckUrl: `http://127.0.0.1:${port}/`,
      monitoringInterval: 5,
    });

    // 1st failure -> DEGRADED (not DOWN yet), no incident
    await checkProjectHealth(project, testOpts);
    assert.equal(project.currentStatus, 'DEGRADED');
    assert.equal(project.consecutiveFailures, 1);
    assert.equal(await Incident.countDocuments({ projectId: project._id }), 0);

    // 2nd consecutive failure -> DOWN, opens 1 Incident
    await checkProjectHealth(project, testOpts);
    assert.equal(project.currentStatus, 'DOWN');
    assert.equal(project.consecutiveFailures, 2);
    assert.equal(await Incident.countDocuments({ projectId: project._id, status: 'OPEN' }), 1);

    // 3rd consecutive failure -> still DOWN, still only 1 OPEN Incident (no duplicate)
    await checkProjectHealth(project, testOpts);
    const openIncidents = await Incident.find({ projectId: project._id, status: 'OPEN' });
    assert.equal(openIncidents.length, 1);
    assert.equal(openIncidents[0].checkCount, 2);

    // Recovery -> UP, resolves Incident with downtimeDurationMs
    mode = '200';
    await checkProjectHealth(project, testOpts);
    assert.equal(project.currentStatus, 'UP');
    assert.equal(project.consecutiveFailures, 0);

    const resolved = await Incident.findById(openIncidents[0]._id);
    assert.equal(resolved.status, 'RESOLVED');
    assert.ok(resolved.resolvedAt);
    assert.ok(resolved.downtimeDurationMs >= 0);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await HealthCheck.deleteMany({ userId: user._id });
    await Incident.deleteMany({ userId: user._id });
    await Project.deleteMany({ userId: user._id });
    await User.deleteMany({ _id: user._id });
    await disconnectDatabase();
  }
});

test('Scheduler: isProjectDueForCheck respects 5, 10, and 15 minute intervals', () => {
  const now = Date.now();
  assert.equal(isProjectDueForCheck({ isActive: false, lastCheckedAt: null }, now), false);
  assert.equal(isProjectDueForCheck({ isActive: true, lastCheckedAt: null }, now), true);
  assert.equal(
    isProjectDueForCheck(
      { isActive: true, monitoringInterval: 5, lastCheckedAt: new Date(now - 3 * 60 * 1000) },
      now
    ),
    false
  );
  assert.equal(
    isProjectDueForCheck(
      { isActive: true, monitoringInterval: 5, lastCheckedAt: new Date(now - 5 * 60 * 1000) },
      now
    ),
    true
  );
  assert.equal(
    isProjectDueForCheck(
      { isActive: true, monitoringInterval: 15, lastCheckedAt: new Date(now - 10 * 60 * 1000) },
      now
    ),
    false
  );
});
