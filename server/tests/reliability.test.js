import './setup.js';
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import jwt from 'jsonwebtoken';
import { env } from '../src/config/env.js';
import { connectDatabase } from '../src/config/db.js';
import app from '../src/app.js';
import { MAX_PROJECTS_PER_USER, Project } from '../src/models/Project.js';
import { HealthCheck } from '../src/models/HealthCheck.js';
import { Incident } from '../src/models/Incident.js';
import { Notification } from '../src/models/Notification.js';
import { StatusPage } from '../src/models/StatusPage.js';
import { User } from '../src/models/User.js';
import { JobLock } from '../src/models/JobLock.js';
import { executeMonitoringCycle, stopUrlMonitoringJob } from '../src/jobs/urlMonitoringJob.js';
import {
  checkProjectHealth,
  isProjectDueForCheck,
  runDueProjectChecks,
} from '../src/services/urlMonitoringService.js';

const LOCAL = { allowHttpForTesting: true, allowLoopbackForTesting: true, timeoutMs: 1000 };
const listen = (handler) =>
  new Promise((resolve) => {
    const server = http.createServer(handler);
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
const urlOf = (server) => `http://127.0.0.1:${server.address().port}/`;

let api;
let target;
let hits = 0;
let respond;
let alice;
let bob;
let sequence = 0;

const call = async (method, path, user, body) => {
  const res = await fetch(`${urlOf(api)}api${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(user ? { Authorization: `Bearer ${user.token}` } : {}),
    },
    body: body && JSON.stringify(body),
  });
  const json = await res.json();
  return { status: res.status, data: json.data, error: json.error };
};

const register = async (name) => {
  const { data } = await call('POST', '/auth/register', null, {
    name,
    email: `${name}@deploywatch.test`,
    password: 'Password123!',
  });
  return { token: data.token, id: data.user.id };
};

const createProject = (fields = {}) => {
  sequence += 1;
  return Project.create({
    userId: alice.id,
    name: `Project ${sequence}`,
    provider: 'OTHER',
    deploymentUrl: `https://project-${sequence}.test`,
    healthCheckUrl: urlOf(target),
    isActive: false,
    ...fields,
  });
};

before(async () => {
  await connectDatabase();
  api = await listen(app);
  target = await listen((req, res) => {
    hits += 1;
    respond(req, res);
  });
  alice = await register('alice');
  bob = await register('bob');
});

after(async () => {
  for (const server of [api, target]) {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});

test('overlapping workers check a due project once', async () => {
  respond = (_req, res) => setTimeout(() => res.end('ok'), 50);
  const project = await createProject({ isActive: true });
  hits = 0;
  await Promise.all([runDueProjectChecks(LOCAL), runDueProjectChecks(LOCAL)]);
  assert.equal(hits, 1);
  assert.equal(await HealthCheck.countDocuments({ projectId: project._id }), 1);
  await Project.updateOne({ _id: project._id }, { isActive: false });
});

test('one unreachable project does not stop the others in the cycle', async () => {
  respond = (_req, res) => res.end('ok');
  const broken = await createProject({ isActive: true, healthCheckUrl: 'not a url' });
  const healthy = await createProject({ isActive: true });
  await runDueProjectChecks(LOCAL);
  assert.equal((await Project.findById(healthy._id)).currentStatus, 'UP');
  assert.equal((await Project.findById(broken._id)).consecutiveFailures, 1);
  await Project.updateMany({}, { isActive: false });
});

test('tick jitter does not push a 5-minute check to the next minute', () => {
  const now = Date.now();
  const project = (ageMs) => ({
    isActive: true,
    monitoringInterval: 5,
    lastCheckedAt: new Date(now - ageMs),
  });
  assert.equal(isProjectDueForCheck(project(5 * 60_000 - 200), now), true);
  assert.equal(isProjectDueForCheck(project(4 * 60_000), now), false);
});

test('concurrent failing checks open exactly one incident', async () => {
  respond = (_req, res) => setTimeout(() => res.writeHead(500).end(), 50);
  const { _id } = await createProject({ consecutiveFailures: 1 });
  const copies = await Promise.all([1, 2, 3].map(() => Project.findById(_id)));
  await Promise.all(copies.map((copy) => checkProjectHealth(copy, LOCAL)));
  const incidents = await Incident.find({ projectId: _id });
  assert.equal(incidents.length, 1);
  assert.equal(incidents[0].checkCount, 3);
});

test('a slow but successful response resolves the incident and records downtime', async () => {
  respond = (_req, res) => setTimeout(() => res.end('ok'), 60);
  const project = await createProject({ currentStatus: 'DOWN', consecutiveFailures: 3 });
  await Incident.create({
    userId: alice.id,
    projectId: project._id,
    triggerStatus: 'DOWN',
    startedAt: new Date(Date.now() - 120_000),
  });
  await checkProjectHealth(project, { ...LOCAL, slowThresholdMs: 10 });
  const incident = await Incident.findOne({ projectId: project._id });
  assert.equal(project.currentStatus, 'DEGRADED');
  assert.equal(incident.status, 'RESOLVED');
  assert.ok(Math.abs(incident.downtimeDurationMs - 120_000) < 5000);
});

test('stopping the job waits for in-flight checks and releases the lock', async () => {
  const project = await createProject({ isActive: true, healthCheckUrl: 'https://stop.invalid/' });
  const cycle = executeMonitoringCycle();
  await stopUrlMonitoringJob();
  assert.equal((await cycle).skipped, false);
  assert.equal(await JobLock.countDocuments({ lockKey: 'url-monitoring-cycle' }), 0);
  await Project.updateOne({ _id: project._id }, { isActive: false });
});

test('analytics: median over more than 5000 checks, ongoing downtime, and project filter', async () => {
  const carol = await register('carol');
  const busy = await createProject({ userId: carol.id });
  const quiet = await createProject({ userId: carol.id });
  await HealthCheck.insertMany(
    Array.from({ length: 6001 }, (_, i) => ({
      userId: carol.id,
      projectId: busy._id,
      status: 'UP',
      isSuccessful: true,
      responseTimeMs: i,
    }))
  );
  await HealthCheck.create({
    userId: carol.id,
    projectId: quiet._id,
    status: 'DOWN',
    isSuccessful: false,
    responseTimeMs: 3000,
  });
  await Incident.create({
    userId: carol.id,
    projectId: busy._id,
    triggerStatus: 'DOWN',
    startedAt: new Date(Date.now() - 3_600_000),
  });

  const { data: summary } = await call('GET', '/monitoring/summary', carol);
  assert.equal(summary.medianResponseTimeMs, 3000);
  assert.equal(summary.totalChecks, 6002);
  assert.equal(summary.failedChecks, 1);
  assert.ok(Math.abs(summary.totalDowntimeMs - 3_600_000) < 60_000);

  const { data: history } = await call('GET', `/monitoring/history?projectId=${quiet._id}`, carol);
  assert.equal(history.trends.reduce((sum, t) => sum + t.total, 0), 1);
  assert.equal(history.incidents.length, 0);
});

test('auth: wrong password, missing, tampered and expired tokens are rejected', async () => {
  const login = (password) =>
    call('POST', '/auth/login', null, { email: 'alice@deploywatch.test', password });
  assert.equal((await login('wrong-password')).status, 401);
  assert.equal((await login('Password123!')).status, 200);
  assert.equal((await call('GET', '/auth/me')).status, 401);
  assert.equal((await call('GET', '/auth/me', { token: `${alice.token}x` })).status, 401);
  const expired = jwt.sign({ sub: alice.id }, env.jwtSecret, { expiresIn: -10 });
  assert.equal((await call('GET', '/auth/me', { token: expired })).status, 401);
  const me = await call('GET', '/auth/me', alice);
  assert.equal(me.status, 200);
  assert.equal(JSON.stringify(me.data).includes('passwordHash'), false);
});

test('signing out revokes every token already issued to that user', async () => {
  const dave = await register('dave');
  const login = () =>
    call('POST', '/auth/login', null, {
      email: 'dave@deploywatch.test',
      password: 'Password123!',
    });
  const secondDevice = (await login()).data;
  assert.equal((await call('POST', '/auth/logout', dave)).status, 200);
  assert.equal((await call('GET', '/auth/me', dave)).status, 401);
  assert.equal((await call('GET', '/auth/me', secondDevice)).status, 401);
  assert.equal((await call('GET', '/auth/me', (await login()).data)).status, 200);
});

test('accounts and tokens from before session versions keep working', async () => {
  const frank = await register('frank');
  await User.collection.updateOne(
    { email: 'frank@deploywatch.test' },
    { $unset: { tokenVersion: 1 } }
  );
  const oldToken = { token: jwt.sign({ sub: frank.id, role: 'user' }, env.jwtSecret) };
  assert.equal((await call('GET', '/auth/me', oldToken)).status, 200);
  const { data } = await call('POST', '/auth/login', null, {
    email: 'frank@deploywatch.test',
    password: 'Password123!',
  });
  assert.equal((await call('GET', '/auth/me', data)).status, 200);
  await call('POST', '/auth/logout', data);
  assert.equal((await call('GET', '/auth/me', oldToken)).status, 401);
});

test('a paused project is not checked on schedule until it is resumed', async () => {
  const project = await createProject({ isActive: true });
  const setActive = (isActive) =>
    call('PATCH', `/monitored-projects/${project._id}`, alice, { isActive });
  const checks = () => HealthCheck.countDocuments({ projectId: project._id });
  respond = (_req, res) => res.end('ok');

  assert.equal((await setActive(false)).data.isActive, false);
  await runDueProjectChecks(LOCAL);
  assert.equal(await checks(), 0);

  assert.equal((await setActive(true)).data.isActive, true);
  await runDueProjectChecks(LOCAL);
  assert.equal(await checks(), 1);
  await setActive(false);
});

test('a paused project is reported as paused, not by its last known status', async () => {
  const gina = await register('gina');
  const project = await Project.create({
    userId: gina.id,
    name: 'Paused',
    provider: 'OTHER',
    deploymentUrl: 'https://paused.test',
    healthCheckUrl: 'https://paused.test/',
    currentStatus: 'UP',
    isActive: false,
  });
  await call('POST', '/status-pages', gina, {
    slug: 'paused-page',
    title: 'Paused',
    projectIds: [String(project._id)],
  });
  const publicStatus = async () =>
    (await call('GET', '/public/status/paused-page')).data.projects[0].currentStatus;
  const summary = async () => (await call('GET', '/monitoring/summary', gina)).data;

  assert.equal(await publicStatus(), 'PAUSED');
  const paused = await summary();
  assert.equal(paused.upCount, 0);
  assert.deepEqual(paused.statusDistribution, [{ status: 'PAUSED', count: 1 }]);
  assert.equal(paused.projectComparisons[0].currentStatus, 'PAUSED');

  await call('PATCH', `/monitored-projects/${project._id}`, gina, { isActive: true });
  assert.equal(await publicStatus(), 'UP');
  assert.equal((await summary()).upCount, 1);
  await call('PATCH', `/monitored-projects/${project._id}`, gina, { isActive: false });
});

test('a user cannot add more than the maximum number of projects', async () => {
  const erin = await register('erin');
  await Project.insertMany(
    Array.from({ length: MAX_PROJECTS_PER_USER }, (_, i) => ({
      userId: erin.id,
      name: `Limit ${i}`,
      provider: 'OTHER',
      deploymentUrl: `https://limit-${i}.test`,
      healthCheckUrl: `https://limit-${i}.test/`,
      isActive: false,
    }))
  );
  const { status, error } = await call('POST', '/monitored-projects', erin, {
    name: 'One too many',
    provider: 'OTHER',
    deploymentUrl: 'https://1.1.1.1',
  });
  assert.equal(status, 409);
  assert.equal(error.code, 'PROJECT_LIMIT_REACHED');
});

test("isolation: another user's project, incident, notification and status page are unreachable", async () => {
  const project = await createProject();
  const incident = await Incident.create({
    userId: alice.id,
    projectId: project._id,
    triggerStatus: 'DOWN',
  });
  const notification = await Notification.create({
    userId: alice.id,
    type: 'SLOW_RESPONSE',
    title: 'Slow',
    message: 'Slow',
  });
  const page = await StatusPage.create({ userId: alice.id, slug: 'alice-page', title: 'Alice' });

  const attempts = [
    ['PATCH', `/monitored-projects/${project._id}`, { name: 'Taken' }],
    ['PATCH', `/incidents/${incident._id}/stage`, { lifecycleStatus: 'RESOLVED' }],
    ['PATCH', `/notifications/${notification._id}/read`],
    ['PATCH', `/status-pages/${page._id}`, { isEnabled: false }],
    ['DELETE', `/status-pages/${page._id}`],
  ];
  for (const [method, path, body] of attempts) {
    assert.equal((await call(method, path, bob, body)).status, 404, `${method} ${path}`);
  }
  const borrowed = await call('POST', '/status-pages', bob, {
    slug: 'bob-page',
    title: 'Bob',
    projectIds: [String(project._id)],
  });
  assert.equal(borrowed.data.projectIds.length, 0);
});

test('a disabled status page is not publicly readable', async () => {
  const { data: page } = await call('POST', '/status-pages', alice, { slug: 'toggle', title: 'Toggle' });
  assert.equal((await call('GET', '/public/status/toggle')).status, 200);
  await call('PATCH', `/status-pages/${page._id}`, alice, { isEnabled: false });
  assert.equal((await call('GET', '/public/status/toggle')).status, 404);
});

test('malformed input is a client error, not a 500', async () => {
  const badId = await call('POST', '/status-pages', alice, {
    slug: 'bad-id',
    title: 'Bad',
    projectIds: ['nope'],
  });
  assert.equal(badId.status, 400);
  for (const path of [
    '/monitored-projects?status[]=UP',
    '/incidents?lifecycleStatus[]=x',
    '/monitoring/history?status[a]=b',
  ]) {
    assert.equal((await call('GET', path, alice)).status, 200, path);
  }
});

test('a resolved incident cannot be moved back to an active stage', async () => {
  const project = await createProject();
  const incident = await Incident.create({
    userId: alice.id,
    projectId: project._id,
    triggerStatus: 'DOWN',
  });
  const stage = (lifecycleStatus) =>
    call('PATCH', `/incidents/${incident._id}/stage`, alice, { lifecycleStatus });
  assert.equal((await stage('RESOLVED')).data.status, 'RESOLVED');
  assert.equal((await stage('INVESTIGATING')).status, 409);
});

test('changing the monitored path resets the status and schedules a new check', async () => {
  const project = await createProject({
    deploymentUrl: 'https://1.1.1.1',
    healthCheckUrl: 'https://1.1.1.1/',
    currentStatus: 'DOWN',
    consecutiveFailures: 4,
    lastCheckedAt: new Date(),
  });
  const { data } = await call('PATCH', `/monitored-projects/${project._id}`, alice, {
    healthCheckPath: '/health',
  });
  assert.equal(data.currentStatus, 'UNKNOWN');
  assert.equal(data.consecutiveFailures, 0);
  assert.equal(data.lastCheckedAt, null);
});

test('deleting a project removes everything that refers to it', async () => {
  const project = await createProject();
  const refs = { userId: alice.id, projectId: project._id };
  await Notification.create({ ...refs, type: 'SLOW_RESPONSE', title: 't', message: 'm' });
  await HealthCheck.create({ ...refs, status: 'UP', isSuccessful: true });
  await StatusPage.create({
    userId: alice.id,
    slug: 'delete-me',
    title: 'Delete',
    projectIds: [project._id],
  });
  assert.equal((await call('DELETE', `/monitored-projects/${project._id}`, alice)).status, 200);
  assert.equal(await Notification.countDocuments(refs), 0);
  assert.equal(await HealthCheck.countDocuments(refs), 0);
  assert.equal((await StatusPage.findOne({ slug: 'delete-me' })).projectIds.length, 0);
});

test('hosting health probes are never rate limited, the API is', async () => {
  const statuses = async (path, count) => {
    const seen = new Set();
    for (let sent = 0; sent < count; sent += 40) {
      const batch = await Promise.all(Array.from({ length: 40 }, () => call('GET', path)));
      batch.forEach((res) => seen.add(res.status));
    }
    return seen;
  };
  assert.deepEqual([...(await statuses('/health/ready', 320))], [200]);
  assert.ok((await statuses('/public/status/none', 320)).has(429));
});
