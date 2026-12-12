import { expect, test } from '@playwright/test';
import { NEW_SHA, OLD_SHA, SOP_PATH } from '../sandbox/fixtures';
import {
  expectNoHorizontalScroll,
  expectTapTargets,
  isPhone,
  signIn,
  watchErrors,
} from './helpers';

/**
 * Every companion page, signed in as an Executive-Admin, at 375 px, 412 px and
 * desktop width: it renders, has one main heading, never scrolls sideways,
 * logs no errors, and on phones every control is at least 44 px tall.
 */
const sop = encodeURIComponent(SOP_PATH);
const PAGES: { path: string; heading: RegExp }[] = [
  { path: '/connect', heading: /Connect a project you already work on/ },
  { path: '/vorldx/projects', heading: /4 connected projects/ },
  { path: '/vorldx/logs', heading: /3 projects reported/ },
  { path: '/vorldx/logs?view=week', heading: /^Week \d+/ },
  { path: '/vorldx/logs/digest', heading: /day, \d+ [A-Z][a-z]+/ },
  { path: `/vorldx/versions?path=${sop}`, heading: /Travel-Claims-SOP\.md/ },
  {
    path: `/vorldx/versions/compare?path=${sop}&from=${OLD_SHA}`,
    heading: /^Compare .+ version with today’s$/,
  },
  { path: '/vorldx/undo?pr=65', heading: /Need to go back\?/ },
  { path: '/admin/vorldx', heading: /things? needs? you|Everything is running/ },
  { path: '/admin/vorldx/employees', heading: /Employees/ },
  { path: '/admin/vorldx/projects', heading: /Connected projects/ },
  { path: '/admin/vorldx/system', heading: /Nightly backups/ },
  { path: '/admin/vorldx/cli', heading: /Every admin command/ },
];

test.beforeEach(async ({ context }) => signIn(context, 'exec'));

for (const { path, heading } of PAGES) {
  test(`${path} renders and fits the screen`, async ({ page }, info) => {
    const errors = watchErrors(page);
    const res = await page.goto(path);
    expect(res?.status()).toBe(200);
    await expect(page.locator('h1').first()).toHaveText(heading);
    await expect(page).toHaveTitle(/VorldX Human Touch/);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en-IN');
    await expect(page.locator('main#main')).toBeVisible();
    await expectNoHorizontalScroll(page);
    if (isPhone(info)) await expectTapTargets(page);
    expect(errors, 'console errors').toEqual([]);
  });
}

test('the latest version is the one compared against', async ({ page }) => {
  await page.goto(`/vorldx/versions?path=${sop}`);
  await expect(page.getByText('current')).toBeVisible();
  const compare = page.getByRole('link', { name: /Compare the version of/ });
  await expect(compare).toHaveAttribute('href', new RegExp(`from=${OLD_SHA}`));
  expect(NEW_SHA).not.toBe(OLD_SHA);
});
