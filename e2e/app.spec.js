import { expect, test } from '@playwright/test';

// One continuous user journey against the production build, the real API and a local MongoDB.
// Monitoring only accepts public HTTPS targets, so this needs internet access:
//   example.com        -> healthy
//   expired.badssl.com -> always fails (expired certificate, or occasionally a reset or timeout),
//                         which drives the outage and recovery flow
const HEALTHY_URL = 'https://example.com';
const BROKEN_URL = 'https://expired.badssl.com';
const OUTAGE = /DOWN|TIMEOUT/;
const OUTAGE_REASON = /certificate verification failed|Connection failed|timed out/;
const USER = {
  name: 'Demo User',
  email: `demo-${Date.now()}@deploywatch.test`,
  password: 'Password123!',
};

test.describe.configure({ mode: 'serial' });

let page;
const problems = [];

const watch = (target) => {
  target.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
  target.on('console', (message) => {
    // Chrome logs every 4xx response; the tests provoke those on purpose
    if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) {
      problems.push(`console: ${message.text()}`);
    }
  });
};

const nav = (name) => page.getByRole('navigation').getByRole('link', { name }).click();
const row = (name) => page.getByRole('row').filter({ hasText: name });
const capture = async (name) => {
  if (!process.env.SCREENSHOTS) return;
  await page.waitForTimeout(1800); // Let chart and toast animations settle
  await page.screenshot({ path: `screenshots/${name}.png` });
};

const addProject = async ({ name, url, provider = 'OTHER' }) => {
  await page.getByRole('button', { name: /Add (New|Your First) Project/ }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Project Name').fill(name);
  await dialog.getByLabel('Hosting Provider').selectOption(provider);
  await dialog.getByLabel('Deployment URL').fill(url);
  await dialog.getByRole('button', { name: 'Add Project' }).click();
  return dialog;
};

test.beforeAll(async ({ browser }) => {
  page = await browser.newPage();
  watch(page);
});

test.afterAll(async () => {
  await page.close();
});

test.afterEach(() => {
  expect(problems.splice(0)).toEqual([]);
});

test('public pages load and protected pages require sign-in', async () => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await capture('01-landing');
  await page.goto('/no-such-page');
  await expect(page.getByText('404')).toBeVisible();
  for (const path of ['/dashboard', '/projects', '/settings']) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login$/);
  }
});

test('registration validates input and signs the user in', async () => {
  await page.goto('/register');
  await page.locator('input[type="text"]').first().fill(USER.name);
  await page.locator('input[type="email"]').fill(USER.email);
  const passwords = page.locator('input[type="password"]');
  await passwords.nth(0).fill(USER.password);
  await passwords.nth(1).fill('Different123!');
  await page.locator('button[type="submit"]').click();
  await expect(page.getByText('Passwords do not match.')).toBeVisible();
  await passwords.nth(1).fill(USER.password);
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByText('No projects are being monitored yet.')).toBeVisible();
});

test('Add Project rejects unsafe URLs, then runs the first check', async () => {
  await nav('My Projects');
  const dialog = await addProject({ name: 'Example Site', url: 'http://example.com' });
  await expect(dialog.getByRole('alert')).toContainText('HTTPS');
  await dialog.getByLabel('Deployment URL').fill('https://169.254.169.254');
  await dialog.getByRole('button', { name: 'Add Project' }).click();
  await expect(dialog.getByRole('alert')).toContainText('not permitted');
  await dialog.getByLabel('Deployment URL').fill(HEALTHY_URL);
  await dialog.getByRole('button', { name: 'Add Project' }).click();
  await expect(row('Example Site')).toContainText('UP');
  await expect(row('Example Site')).toContainText('100%');
});

test('a duplicate URL is refused', async () => {
  const dialog = await addProject({ name: 'Copy', url: HEALTHY_URL });
  await expect(dialog.getByRole('alert')).toContainText('already monitoring');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();
});

test('Check Now: a second consecutive failure marks the project DOWN and opens an incident', async () => {
  await addProject({ name: 'Broken Site', url: BROKEN_URL, provider: 'VERCEL' });
  await expect(row('Broken Site')).toContainText('DEGRADED');
  await page.getByRole('button', { name: 'Check Broken Site now' }).click();
  await expect(row('Broken Site')).toContainText(OUTAGE);
  await capture('03-projects');

  await nav('Incidents');
  await expect(page.getByText(OUTAGE_REASON).first()).toBeVisible();
  await page.getByLabel('Incident stage').selectOption('INVESTIGATING');
  await expect(page.getByText('Incident updated to INVESTIGATING.')).toBeVisible();
  await expect(page.getByText('Incident moved to INVESTIGATING.')).toBeVisible();
  await capture('05-incidents');
});

test('notifications arrive and can be marked read', async () => {
  await page.getByRole('button', { name: 'Notifications' }).click();
  await expect(page.getByText(/Broken Site is (DOWN|TIMEOUT)/)).toBeVisible();
  await expect(page.getByText('(1 unread)')).toBeVisible();
  await page.getByRole('button', { name: 'Read all' }).click();
  await expect(page.getByText('(0 unread)')).toBeVisible();
  await page.getByRole('button', { name: 'Close', exact: true }).click();
});

test('project details show history; Edit repoints the project and Check Now records the recovery', async () => {
  await nav('My Projects');
  await row('Broken Site').getByRole('link', { name: 'Broken Site', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Broken Site' })).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: OUTAGE_REASON })).toHaveCount(2);
  await capture('04-project-details');

  await nav('My Projects');
  await page.getByRole('button', { name: 'Edit Broken Site' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Deployment URL').fill('https://www.example.com');
  await dialog.getByLabel('Monitoring Interval').selectOption('15');
  await dialog.getByRole('button', { name: 'Save Changes' }).click();
  await expect(row('Broken Site')).toContainText('UNKNOWN');
  await page.getByRole('button', { name: 'Check Broken Site now' }).click();
  await expect(row('Broken Site')).toContainText('UP');

  await nav('Incidents');
  await page.getByRole('button', { name: 'Resolved', exact: true }).click();
  await expect(page.getByText(/Resolved: .*Downtime/)).toBeVisible();
  await expect(page.getByLabel('Incident stage')).toBeDisabled();
});

test('monitoring can be paused and resumed', async () => {
  await nav('My Projects');
  await page.getByRole('button', { name: 'Pause Broken Site' }).click();
  await expect(row('Broken Site')).toContainText('PAUSED');
  await expect(row('Example Site')).not.toContainText('PAUSED');
  await page.getByRole('button', { name: 'Resume Broken Site' }).click();
  await expect(row('Broken Site')).toContainText('UP');
});

test('search and filters narrow the project list', async () => {
  await page.getByLabel('Search monitored projects').fill('Example Site');
  await page.getByLabel('Search monitored projects').press('Enter');
  await expect(row('Example Site')).toBeVisible();
  await expect(row('Broken Site')).toHaveCount(0);
  await page.getByLabel('Search projects').fill('no such project');
  await expect(page.getByText('No projects match these filters.')).toBeVisible();
  await expect(page.getByLabel('Search projects')).toHaveValue('no such project');
  await page.getByLabel('Search projects').fill('');
  await page.getByLabel('Filter by provider').selectOption('VERCEL');
  await expect(row('Broken Site')).toBeVisible();
  await expect(row('Example Site')).toHaveCount(0);
});

test('monitoring history filters by project and status', async () => {
  await nav('Monitoring');
  await expect(page.getByText('(4 checks)')).toBeVisible();
  await page.getByLabel('Filter by project').selectOption({ label: 'Example Site' });
  await expect(page.getByText('(1 checks)')).toBeVisible();
  await expect(page.getByText('Incidents & Recoveries')).toHaveCount(0);
  await page.getByLabel('Filter by project').selectOption('');
  await page.getByLabel('Filter by check status').selectOption('UP');
  await expect(page.getByText('(2 checks)')).toBeVisible();
});

test('dashboard and analytics agree with the recorded checks, and export works', async () => {
  await nav('Overview');
  await expect(page.getByText('Uptime Trend')).toBeVisible();
  await capture('02-dashboard');
  await nav('Analytics');
  await expect(page.getByText('50% / 50% / 50%')).toBeVisible();
  await capture('06-analytics');
  await page.getByRole('button', { name: '7 Days', exact: true }).click();
  await expect(page.getByText('Project Comparison (7d)')).toBeVisible();
  for (const format of ['CSV', 'PDF']) {
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: format }).click();
    expect((await download).suggestedFilename()).toBe(`deploywatch-report-7d.${format.toLowerCase()}`);
  }
});

test('a public status page works signed out and disappears when disabled', async ({ browser }) => {
  const slug = `demo-${Date.now()}`;
  await nav('Status Pages');
  await page.getByRole('button', { name: 'Create Status Page' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('input[type="text"]').nth(0).fill('Demo Status');
  await dialog.locator('input[type="text"]').nth(1).fill(slug);
  for (const box of await dialog.getByRole('checkbox').all()) await box.check();
  await dialog.locator('button[type="submit"]').click();
  await expect(page.getByText(`/status/${slug}`)).toBeVisible();

  const visitor = await browser.newPage();
  watch(visitor);
  await visitor.goto(`/status/${slug}`);
  await expect(visitor.getByText('All Monitored Services Operational')).toBeVisible();
  await expect(visitor.getByText('Example Site')).toBeVisible();
  if (process.env.SCREENSHOTS) await visitor.screenshot({ path: 'screenshots/07-public-status.png' });

  await page.getByRole('button', { name: 'Edit status page Demo Status' }).click();
  await expect(dialog.getByLabel('Unique Slug')).toHaveValue(slug);
  await dialog.getByLabel('Page Title').fill('Renamed Status');
  await dialog.getByLabel('Broken Site').uncheck();
  await dialog.getByRole('button', { name: 'Save Changes' }).click();
  await expect(page.getByText('Public projects: 1')).toBeVisible();
  await visitor.reload();
  await expect(visitor.getByRole('heading', { name: 'Renamed Status' })).toBeVisible();
  await expect(visitor.getByText('Example Site')).toBeVisible();
  await expect(visitor.getByText('Broken Site')).toHaveCount(0);

  await nav('My Projects');
  await page.getByRole('button', { name: 'Pause Example Site' }).click();
  await expect(row('Example Site')).toContainText('PAUSED');
  await visitor.reload();
  await expect(visitor.getByText('Monitoring Is Paused')).toBeVisible();
  await expect(visitor.getByText('PAUSED', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Resume Example Site' }).click();
  await expect(row('Example Site')).toContainText('UP');
  await nav('Status Pages');

  await page.getByRole('button', { name: 'Enabled', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Disabled', exact: true })).toBeVisible();
  await visitor.reload();
  await expect(visitor.getByText('Status Page Unavailable')).toBeVisible();
  await visitor.close();
});

test('settings persist across a reload', async () => {
  await nav('Settings');
  await page.getByLabel('Full Name').fill('Renamed User');
  await page.getByLabel('Alert on slow-response degradation').uncheck();
  await page.getByRole('button', { name: 'Save Changes' }).click();
  await expect(page.getByText('Settings saved.')).toBeVisible();
  await capture('08-settings');
  await page.reload();
  await expect(page.getByLabel('Full Name')).toHaveValue('Renamed User');
  await expect(page.getByLabel('Alert on slow-response degradation')).not.toBeChecked();

  const cellPadding = async () => {
    await nav('My Projects');
    return page.getByRole('cell').first().evaluate((el) => getComputedStyle(el).paddingTop);
  };
  expect(await cellPadding()).toBe('12px');
  await nav('Settings');
  await page.getByLabel('Compact tables').check();
  await page.getByRole('button', { name: 'Save Changes' }).click();
  await expect(page.getByText('Settings saved.')).toBeVisible();
  expect(await cellPadding()).toBe('6px');
});

test('no page overflows a phone screen and the mobile menu navigates', async () => {
  await page.setViewportSize({ width: 375, height: 812 });
  const paths = ['/dashboard', '/projects', '/monitoring', '/incidents', '/status-pages', '/analytics', '/settings', '/'];
  for (const path of paths) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(overflow, `${path} overflows`).toBeLessThanOrEqual(0);
  }
  await page.goto('/dashboard');
  await page.getByRole('button', { name: 'Open sidebar' }).click();
  await nav('Analytics');
  await expect(page).toHaveURL(/\/analytics$/);
  await page.setViewportSize({ width: 1440, height: 900 });
});

test('a page whose code fails to download retries, then explains itself instead of going blank', async () => {
  const code = '**/assets/IncidentsPage-*.js';
  const heading = page.getByRole('heading', { name: 'Incident Management' });

  await page.goto('/dashboard');
  let requests = 0;
  await page.route(code, (route) => ((requests += 1) === 1 ? route.abort() : route.continue()));
  await nav('Incidents');
  await expect(heading).toBeVisible();
  expect(requests).toBe(2);
  await page.unroute(code);

  await page.goto('/dashboard');
  await page.route(code, (route) => route.abort());
  await nav('Incidents');
  await expect(page.getByText('This page could not be loaded.')).toBeVisible();
  await expect(page.getByRole('navigation').getByRole('link', { name: 'Analytics' })).toBeVisible();
  await page.unroute(code);
  await page.getByRole('button', { name: 'Reload page' }).click();
  await expect(heading).toBeVisible();
  problems.length = 0; // React logs the download failures caused above
});

test('Delete Project asks first, then removes the project', async () => {
  await nav('My Projects');
  await page.getByRole('button', { name: 'Delete Broken Site' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
  await expect(row('Broken Site')).toBeVisible();
  await page.getByRole('button', { name: 'Delete Broken Site' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete Project' }).click();
  await expect(row('Broken Site')).toHaveCount(0);
  await expect(row('Example Site')).toBeVisible();
});

test('sign out ends the session; sign in rejects a wrong password and accepts the right one', async () => {
  await page.getByRole('button', { name: 'Sign Out' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/login$/);
  await page.locator('input[type="email"]').fill(USER.email);
  await page.locator('input[type="password"]').fill('wrong-password');
  await page.locator('button[type="submit"]').click();
  await expect(page.getByText('Invalid email or password.')).toBeVisible();
  await page.locator('input[type="password"]').fill(USER.password);
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/\/dashboard$/);
});
