import { expect, test } from '@playwright/test';
import { OLD_SHA, SOP_PATH } from '../sandbox/fixtures';
import { signIn } from './helpers';
import { E2E } from '../sandbox/settings';

/** The main things people do, end to end against the stand-in Forgejo and helper. */

test.describe('signed out', () => {
  test('pages send people to sign in, then back', async ({ request }) => {
    const res = await request.get('/connect', { maxRedirects: 0 });
    expect(res.status()).toBe(307);
    expect(res.headers().location).toContain('/vorldx/auth/login?next=%2Fconnect');
  });

  test('the API answers 401 in the format the CLI reads', async ({ request }) => {
    const res = await request.get('/vorldx/api/whoami?format=shell');
    expect(res.status()).toBe(401);
    expect(await res.text()).toBe('error=Sign in first.\ncode=UNAUTHORIZED\n');
  });

  test('a wrong code answers with a script that explains', async ({ request }) => {
    const res = await request.get('/c/ABCD-EFGH');
    expect(res.status()).toBe(200);
    const body = await res.text();
    expect(body.startsWith('#!/usr/bin/env bash')).toBe(true);
    expect(body).toContain('already used or has expired');
    expect(body.trimEnd().endsWith('exit 1')).toBe(true);
  });

  test('the connect script and kit are public', async ({ request }) => {
    expect((await request.get('/connect.sh')).status()).toBe(200);
    expect((await request.get('/vorldx/kit/vorldx')).status()).toBe(200);
    expect((await request.get('/vorldx/kit/project-kit/ai-rules.md')).status()).toBe(200);
    expect((await request.get('/vorldx/kit/project-kit/..%2F..%2F.env')).status()).toBe(404);
  });
});

test.describe('signing in', () => {
  test('goes through Forgejo and back, and out again', async ({ page }) => {
    await page.goto('/connect');
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
    await page.getByRole('link', { name: /Doc · Executive-Admin/ }).click();
    await expect(page).toHaveURL(/\/connect$/);
    await expect(
      page.getByRole('heading', { name: /Connect a project you already work on/ }),
    ).toBeVisible();
    await page.getByLabel('Account menu for Doc').click();
    await expect(page.getByRole('link', { name: 'Admin console' })).toBeVisible();
    await page.getByRole('button', { name: 'Sign out of these pages' }).click();
    // Back to the portal's home, which is Forgejo's (as on the server).
    await expect(page).toHaveURL(/:\d+\/$/);
    await page.goto('/connect');
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  });

  test('an employee gets no admin console link', async ({ page }) => {
    await page.goto('/vorldx/logs');
    await page.getByRole('link', { name: /Meera · employee/ }).click();
    await expect(page).toHaveURL(/\/vorldx\/logs$/);
    await page.getByLabel('Account menu for Meera').click();
    await expect(page.getByRole('link', { name: 'Connect a project' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Admin console' })).toHaveCount(0);
  });

  test('pages that belong to Forgejo explain themselves locally', async ({ page }) => {
    const res = await page.goto('/explore/repos');
    expect(res?.status()).toBe(404);
    await expect(page.getByRole('heading', { name: 'This page is part of Forgejo' })).toBeVisible();
  });
});

test.describe('an employee', () => {
  test.beforeEach(async ({ context }) => signIn(context, 'employee'));

  test('gets a personal connect command', async ({ page }) => {
    await page.goto('/connect');
    await page.getByRole('button', { name: 'Get my command' }).click();
    await expect(page.getByText('Give the project a name, e.g. crm-app.')).toBeVisible();

    await page.getByLabel('Project name').fill('Inventory App');
    await expect(page.getByLabel('Project name')).toHaveValue('inventory-app');
    await expect(page.getByText('Becomes projects/inventory-app/ in the hub')).toBeVisible();
    await page.getByLabel('Division').selectOption('operations');
    await page.getByLabel('Forgejo (this hub)').check();
    await page.getByRole('button', { name: 'Get my command' }).click();

    const command = page.getByLabel('Your connect command');
    await expect(command).toHaveText(
      new RegExp(`^curl -fsSL ${E2E.baseUrl}/c/[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4} \\| bash$`),
    );
    await expect(page.getByRole('button', { name: 'Copy command' })).toBeVisible();
    await expect(page.getByText('Waiting for the command to run…')).toBeVisible();
  });

  test('sees the connected projects and the sync health', async ({ page }) => {
    await page.goto('/vorldx/projects');
    const row = (slug: string) =>
      page
        .getByRole('listitem')
        .filter({ has: page.getByRole('link', { name: slug, exact: true }) });
    const billing = row('billing-api');
    await expect(billing).toContainText('token expired');
    await expect(row('brand-campaign-2027')).toContainText('Not in Git');
  });

  test('reads the daily logs, today and this week', async ({ page }) => {
    await page.goto('/vorldx/logs');
    const card = (name: string) =>
      page.getByRole('article').filter({ has: page.getByRole('heading', { name, exact: true }) });
    await expect(card('brand-campaign-2027')).toContainText('Blocked');
    await expect(card('billing-api')).toContainText('No report');
    await expect(card('crm-app')).toContainText('6 commits · 2 PRs · meera, omar, priya');
    await expect(card('crm-app')).toContainText(
      'Loyalty points shipped; Checkout rounding fixed; Demo video added.',
    );
    await page.getByRole('link', { name: 'This week' }).click();
    await expect(page.getByRole('heading', { name: 'All projects this week' })).toBeVisible();
  });

  test('cannot open the digest or the admin console', async ({ page }) => {
    await page.goto('/vorldx/logs/digest');
    await expect(page.getByText('Not for your account')).toBeVisible();
    await page.goto('/admin/vorldx');
    await expect(page.getByText('Not for your account')).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Site administration' })).toHaveCount(0);
  });

  test('compares two versions and must give a reason to restore', async ({ page }) => {
    await page.goto(
      `/vorldx/versions/compare?path=${encodeURIComponent(SOP_PATH)}&from=${OLD_SHA}`,
    );
    await expect(
      page.locator('.bg-bad-soft', { hasText: 'Submit claims within 15 days of return.' }),
    ).toBeVisible();
    await expect(
      page.locator('.bg-ok-soft', { hasText: 'Submit claims within 10 days of return.' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Restore this version' }).click();
    await expect(page.getByText('Say why in a few words; the reviewer sees this.')).toBeVisible();
  });
});

test.describe('an Executive-Admin', () => {
  test.beforeEach(async ({ context }) => signIn(context, 'exec'));

  test('sees what needs attention and can start a backup', async ({ page }) => {
    await page.goto('/admin/vorldx');
    await expect(page.getByText('billing-api stopped syncing: 401 token expired')).toBeVisible();
    await expect(page.getByText('Pull request #66 has a conflict with main.')).toBeVisible();
    await expect(
      page.getByText('anita hasn’t signed in since their accounts were made.'),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Back up now' }).click();
    await expect(page.getByText(/Backup started/)).toBeVisible();
  });

  test('adds an employee and gets the login to share', async ({ page }) => {
    await page.goto('/admin/vorldx/employees');
    await page.getByLabel('Search employees').fill('legal');
    await expect(page.getByText('anita@vorldx.com')).toBeVisible();
    await expect(page.getByText('priya@vorldx.com')).toHaveCount(0);

    await page.getByLabel('Full name').fill('Ritu Sharma');
    await page.getByLabel('Work email').fill('ritu@vorldx.com');
    await expect(page.getByText('Username will be: ritu')).toBeVisible();
    await page.getByLabel('Division', { exact: true }).selectOption('marketing');
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByText('Username: ritu')).toBeVisible();
    await expect(page.getByText(/Password: Tmp-/)).toBeVisible();
  });

  test('pauses and resumes a project, and reads its sync log', async ({ page }) => {
    await page.goto('/admin/vorldx/projects?project=billing-api');
    await expect(page.getByRole('heading', { name: 'billing-api', exact: true })).toBeVisible();
    await expect(page.getByText('Sync stopped')).toBeVisible();
    await expect(page.locator('pre', { hasText: '401 token expired' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Send omar a new connect code' })).toBeVisible();

    await page.getByRole('button', { name: 'Pause sync' }).click();
    await expect(page.getByText('Sync for billing-api is paused.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Resume sync' })).toBeVisible();
    await page.getByRole('button', { name: 'Resume sync' }).click();
    await expect(page.getByText('Sync for billing-api is back on.')).toBeVisible();
  });

  test('sees backups and server health', async ({ page }) => {
    await page.goto('/admin/vorldx/system');
    await expect(page.getByText('renews in 54 days')).toBeVisible();
    await expect(page.getByText('off · logins shared by hand')).toBeVisible();
    await page.getByRole('button', { name: 'Restore' }).first().click();
    await expect(page.getByRole('button', { name: 'Restore the whole portal' })).toBeDisabled();
  });
});
