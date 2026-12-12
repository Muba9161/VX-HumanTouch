import { expect, type BrowserContext, type Page, type TestInfo } from '@playwright/test';
import { E2E } from '../sandbox/settings';

/** Sign the browser in as one of the seeded sessions. */
export async function signIn(context: BrowserContext, who: 'exec' | 'employee'): Promise<void> {
  await context.addCookies([
    {
      name: 'vx_session',
      value: E2E.cookies[who],
      domain: 'localhost',
      path: '/',
      httpOnly: true,
      sameSite: 'Lax',
    },
  ]);
}

export const isPhone = (info: TestInfo) => info.project.name.startsWith('phone');

/** Console errors and uncaught exceptions while the page is open. */
export function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));
  return errors;
}

/** No sideways scrolling: the page is never wider than the screen. */
export async function expectNoHorizontalScroll(page: Page): Promise<void> {
  const { scrollWidth, innerWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(scrollWidth, 'page is wider than the screen').toBeLessThanOrEqual(innerWidth + 1);
}

/**
 * Controls people tap (buttons, button-like links, fields, menus) are at least
 * 44 px tall on phones. Inline text links are exempt, as in WCAG 2.5.8.
 */
export async function expectTapTargets(page: Page, min = 44): Promise<void> {
  const small = await page.evaluate((minHeight) => {
    const selector = [
      'button',
      'summary',
      'select',
      'textarea',
      'a.vx-btn',
      'label.vx-btn',
      'header nav a',
      'input:not([type="checkbox"]):not([type="radio"]):not([type="hidden"])',
    ].join(',');
    return Array.from(document.querySelectorAll<HTMLElement>(selector))
      .filter((el) => el.checkVisibility() && !el.closest('.sr-only'))
      .map((el) => ({ el, rect: el.getBoundingClientRect() }))
      .filter(({ rect }) => rect.width > 1 && rect.height > 1 && rect.height < minHeight - 0.5)
      .map(
        ({ el, rect }) =>
          `${el.tagName.toLowerCase()} "${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 40)}" is ${Math.round(rect.height)}px`,
      );
  }, min);
  expect(small, 'tap targets smaller than 44 px').toEqual([]);
}
