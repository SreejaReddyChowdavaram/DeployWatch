import './setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import axios from 'axios';
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import app from '../src/app.js';
import { User } from '../src/models/User.js';
import { Project } from '../src/models/Project.js';
import { HealthCheck } from '../src/models/HealthCheck.js';
import { Incident } from '../src/models/Incident.js';
import { Notification } from '../src/models/Notification.js';
import { StatusPage } from '../src/models/StatusPage.js';
import {
  JobLock,
  acquireDistributedLock,
  releaseDistributedLock,
} from '../src/models/JobLock.js';
import { dispatchNotification } from '../src/services/notificationService.js';

test('Distributed JobLock: prevents concurrent acquisition and allows re-acquisition after release', async () => {
  await connectDatabase();
  const key = `test-lock-${Date.now()}`;

  try {
    const acquired1 = await acquireDistributedLock(key, 'worker-1', 10000);
    assert.equal(acquired1, true);

    const acquired2 = await acquireDistributedLock(key, 'worker-2', 10000);
    assert.equal(acquired2, false);

    await releaseDistributedLock(key, 'worker-1');

    const acquired3 = await acquireDistributedLock(key, 'worker-2', 10000);
    assert.equal(acquired3, true);
  } finally {
    await JobLock.deleteMany({ lockKey: key });
    await disconnectDatabase();
  }
});

test('Production Upgrade: Status Pages, 5-Stage Incidents, Notifications, Health Probes, and CSV/PDF Export', async () => {
  await connectDatabase();
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const port = server.address().port;
  const api = axios.create({
    baseURL: `http://127.0.0.1:${port}/api`,
    validateStatus: () => true,
  });

  const ts = Date.now();
  const emailA = `prod_a_${ts}@deploywatch.test`;
  const emailB = `prod_b_${ts}@deploywatch.test`;
  const slug = `status-${ts}`;

  try {
    // 1. Liveness & Readiness probes
    const live = await api.get('/health/live');
    assert.equal(live.status, 200);
    assert.equal(live.data.data.status, 'alive');

    const ready = await api.get('/health/ready');
    assert.equal(ready.status, 200);
    assert.equal(ready.data.data.database, 'connected');

    // 2. Register two users
    const regA = await api.post('/auth/register', {
      name: 'Prod A',
      email: emailA,
      password: 'Password123!',
    });
    const regB = await api.post('/auth/register', {
      name: 'Prod B',
      email: emailB,
      password: 'Password123!',
    });
    const tokenA = regA.data.data.token;
    const tokenB = regB.data.data.token;
    const userAId = regA.data.data.user.id;
    const authA = { headers: { Authorization: `Bearer ${tokenA}` } };
    const authB = { headers: { Authorization: `Bearer ${tokenB}` } };

    // 3. Create project & incident for User A
    const proj = await Project.create({
      userId: userAId,
      name: 'Prod API',
      provider: 'RENDER',
      deploymentUrl: 'https://example.com',
      healthCheckPath: '/',
      healthCheckUrl: 'https://example.com/',
      currentStatus: 'UP',
    });

    await HealthCheck.create({
      userId: userAId,
      projectId: proj._id,
      status: 'UP',
      httpStatus: 200,
      responseTimeMs: 120,
      isSuccessful: true,
    });

    const inc = await Incident.create({
      userId: userAId,
      projectId: proj._id,
      status: 'OPEN',
      lifecycleStatus: 'DETECTED',
      severity: 'CRITICAL',
      triggerStatus: 'DOWN',
      failureReason: 'HTTP 503',
      timeline: [{ stage: 'DETECTED', message: 'Outage detected' }],
    });

    // 4. Incident 5-stage lifecycle update + isolation
    const incIso = await api.get(`/incidents/${inc._id}`, authB);
    assert.equal(incIso.status, 404);

    const stageRes = await api.patch(
      `/incidents/${inc._id}/stage`,
      { lifecycleStatus: 'INVESTIGATING', message: 'Checking upstream' },
      authA
    );
    assert.equal(stageRes.status, 200);
    assert.equal(stageRes.data.data.lifecycleStatus, 'INVESTIGATING');
    assert.equal(stageRes.data.data.timeline.length, 2);

    // 5. Public Status Page creation & PII stripping
    const spCreate = await api.post(
      '/status-pages',
      {
        slug,
        title: 'Acme Status',
        description: 'Public uptime',
        projectIds: [proj._id.toString()],
        isEnabled: true,
      },
      authA
    );
    assert.equal(spCreate.status, 201);

    const pubRes = await api.get(`/public/status/${slug}`);
    assert.equal(pubRes.status, 200);
    assert.equal(pubRes.data.data.title, 'Acme Status');
    assert.equal(pubRes.data.data.projects.length, 1);
    // Ensure PII / internal fields are never leaked
    assert.equal(pubRes.data.data.userId, undefined);
    assert.equal(pubRes.data.data.projects[0].userId, undefined);
    assert.equal(pubRes.data.data.projects[0].healthCheckUrl, undefined);

    // 6. Notifications & deduplication
    const n1 = await dispatchNotification({
      userId: userAId,
      projectId: proj._id,
      type: 'APPLICATION_DOWN',
      title: 'Prod API down',
      message: 'Failed checks',
      dedupeKey: `test-dedupe-${ts}`,
    });
    const n2 = await dispatchNotification({
      userId: userAId,
      projectId: proj._id,
      type: 'APPLICATION_DOWN',
      title: 'Prod API down',
      message: 'Failed checks',
      dedupeKey: `test-dedupe-${ts}`,
    });
    assert.ok(n1);
    assert.equal(n2, null);

    const notifList = await api.get('/notifications', authA);
    assert.equal(notifList.status, 200);
    assert.ok(notifList.data.data.unreadCount >= 1);

    const markAll = await api.patch('/notifications/read-all', {}, authA);
    assert.equal(markAll.status, 200);

    // 7. CSV and PDF report export
    const csvRes = await api.get('/monitoring/export?format=csv&days=30', authA);
    assert.equal(csvRes.status, 200);
    assert.match(csvRes.headers['content-type'], /text\/csv/);
    assert.match(csvRes.data, /Prod API/);

    const pdfRes = await api.get('/monitoring/export?format=pdf&days=30', {
      ...authA,
      responseType: 'arraybuffer',
    });
    assert.equal(pdfRes.status, 200);
    assert.match(pdfRes.headers['content-type'], /application\/pdf/);
    assert.ok(pdfRes.data.byteLength > 100);
  } finally {
    const users = await User.find({ email: { $in: [emailA, emailB] } }).select('_id');
    const userIds = users.map((u) => u._id);
    await StatusPage.deleteMany({ userId: { $in: userIds } });
    await Notification.deleteMany({ userId: { $in: userIds } });
    await Incident.deleteMany({ userId: { $in: userIds } });
    await HealthCheck.deleteMany({ userId: { $in: userIds } });
    await Project.deleteMany({ userId: { $in: userIds } });
    await User.deleteMany({ _id: { $in: userIds } });
    await new Promise((resolve) => server.close(resolve));
    await disconnectDatabase();
  }
});
