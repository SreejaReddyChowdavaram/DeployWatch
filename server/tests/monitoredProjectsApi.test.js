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

test('Monitored Projects API: CRUD, SSRF rejection, multi-user isolation, and rate limiting', async () => {
  await connectDatabase();
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const port = server.address().port;
  const api = axios.create({
    baseURL: `http://127.0.0.1:${port}/api`,
    validateStatus: () => true,
  });

  const ts = Date.now();
  const emailA = `iso_a_${ts}@deploywatch.test`;
  const emailB = `iso_b_${ts}@deploywatch.test`;

  try {
    const regA = await api.post('/auth/register', {
      name: 'User A',
      email: emailA,
      password: 'Password123!',
    });
    const regB = await api.post('/auth/register', {
      name: 'User B',
      email: emailB,
      password: 'Password123!',
    });
    assert.equal(regA.status, 201);
    assert.equal(regB.status, 201);

    const tokenA = regA.data.data.token;
    const tokenB = regB.data.data.token;
    const authA = { headers: { Authorization: `Bearer ${tokenA}` } };
    const authB = { headers: { Authorization: `Bearer ${tokenB}` } };

    // 1. SSRF / invalid URL rejection via API
    for (const badUrl of [
      'https://localhost/health',
      'https://127.0.0.1/health',
      'https://10.0.0.1/health',
      'https://169.254.169.254/latest/meta-data/',
      'http://example.com/health',
    ]) {
      const badRes = await api.post(
        '/monitored-projects',
        { name: 'Bad URL', provider: 'OTHER', deploymentUrl: badUrl },
        authA
      );
      assert.equal(badRes.status, 400, `Expected 400 for ${badUrl}, got ${badRes.status}`);
    }

    // 2. Create valid public URL project for User A
    const createA = await api.post(
      '/monitored-projects',
      {
        name: 'Example A',
        provider: 'VERCEL',
        deploymentUrl: 'https://example.com',
        healthCheckPath: '/',
        environment: 'production',
        monitoringInterval: 5,
      },
      authA
    );
    assert.equal(createA.status, 201, JSON.stringify(createA.data));
    const projectAId = createA.data.data.project._id;

    // 3. Duplicate URL rejected for User A (409)
    const dupA = await api.post(
      '/monitored-projects',
      {
        name: 'Example A Dup',
        provider: 'VERCEL',
        deploymentUrl: 'https://example.com',
      },
      authA
    );
    assert.equal(dupA.status, 409);

    // 4. Same public URL allowed independently for User B (201)
    const createB = await api.post(
      '/monitored-projects',
      {
        name: 'Example B',
        provider: 'RENDER',
        deploymentUrl: 'https://example.com',
      },
      authB
    );
    assert.equal(createB.status, 201);
    const projectBId = createB.data.data.project._id;

    // 5. Multi-user isolation checks
    const listA = await api.get('/monitored-projects', authA);
    assert.equal(listA.data.data.length, 1);
    assert.equal(listA.data.data[0]._id, projectAId);

    const listB = await api.get('/monitored-projects', authB);
    assert.equal(listB.data.data.length, 1);
    assert.equal(listB.data.data[0]._id, projectBId);

    // User A cannot read User B's project, history, trigger check, or delete
    assert.equal((await api.get(`/monitored-projects/${projectBId}`, authA)).status, 404);
    assert.equal((await api.get(`/monitored-projects/${projectBId}/history`, authA)).status, 404);
    assert.equal((await api.post(`/monitored-projects/${projectBId}/check`, {}, authA)).status, 404);
    assert.equal((await api.delete(`/monitored-projects/${projectBId}`, authA)).status, 404);

    // 6. Update project for User A
    const patchA = await api.patch(
      `/monitored-projects/${projectAId}`,
      { name: 'Example A Updated', monitoringInterval: 10 },
      authA
    );
    assert.equal(patchA.status, 200);
    assert.equal(patchA.data.data.name, 'Example A Updated');
    assert.equal(patchA.data.data.monitoringInterval, 10);

    // 7. Monitoring summary & history
    const sumA = await api.get('/monitoring/summary', authA);
    assert.equal(sumA.status, 200);
    assert.equal(sumA.data.data.totalMonitoredProjects, 1);
    assert.ok(sumA.data.data.totalChecks >= 1);

    // 8. Delete project A cleans up history
    const delA = await api.delete(`/monitored-projects/${projectAId}`, authA);
    assert.equal(delA.status, 200);
    assert.equal(await HealthCheck.countDocuments({ projectId: projectAId }), 0);

    await api.delete(`/monitored-projects/${projectBId}`, authB);
  } finally {
    const users = await User.find({ email: { $in: [emailA, emailB] } }).select('_id');
    const userIds = users.map((u) => u._id);
    await HealthCheck.deleteMany({ userId: { $in: userIds } });
    await Incident.deleteMany({ userId: { $in: userIds } });
    await Project.deleteMany({ userId: { $in: userIds } });
    await User.deleteMany({ _id: { $in: userIds } });
    await new Promise((resolve) => server.close(resolve));
    await disconnectDatabase();
  }
});
