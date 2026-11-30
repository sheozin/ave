// tests/e2e/checkin-home-prefill.spec.ts
// CueQuote's planner handoff links to /checkin?name=&date=&venue=&city=&attendees=.
// Signed in, the New event dialog opens prefilled and nothing is saved until
// Create event. Signed out, the values wait in storage through sign-up.
import { test, expect } from '@playwright/test';
import { signedIn, rpc, table } from './checkin-mock';

const LINK = '/cuedeck-checkin-home.html?name=Annual%20Gala&date=2027-03-14&venue=Hilton&city=Warsaw&attendees=250&utm_source=cuequote';

async function asOrganizer(page) {
  await signedIn(page, undefined, undefined, { signup_source: 'checkin' });
  await table(page, 'leod_users', [{ role: 'director', name: 'Probe Person' }]);
  await rpc(page, 'checkin_account_is_comp', false);
  await rpc(page, 'checkin_my_events', []);
  await rpc(page, 'handle_first_login', { first_login: false });
}

test('signed in, the dialog opens prefilled and inserts nothing on its own', async ({ page }) => {
  await asOrganizer(page);
  const writes: string[] = [];
  await page.route('**/rest/v1/leod_events**', r => { writes.push(r.request().method()); r.fulfill({ status: 500, body: '{}' }); });
  await page.goto(LINK);
  await expect(page.locator('#dlg-new')).toBeVisible();
  await expect(page.locator('#ne-name')).toHaveValue('Annual Gala');
  await expect(page.locator('#ne-date')).toHaveValue('2027-03-14');
  await expect(page.locator('#ne-venue')).toHaveValue('Hilton, Warsaw');
  await expect(page.locator('#ne-sub')).toContainText('about 250 attendees');
  // Prefill keys leave the address bar; others stay.
  expect(new URL(page.url()).search).toBe('?utm_source=cuequote');
  await page.waitForTimeout(300);
  expect(writes).toEqual([]);
  // Used once: a reload does not reopen it.
  await page.reload();
  await expect(page.locator('#hello')).toContainText('Signed in as');
  await expect(page.locator('#dlg-new')).toBeHidden();
});

test('markup in a value stays text and invalid values are ignored', async ({ page }) => {
  await asOrganizer(page);
  await page.goto('/cuedeck-checkin-home.html?name=%3Cimg%20src%3Dx%20onerror%3Dwindow.pwned%3D1%3E&date=2026-02-31&attendees=999999');
  await expect(page.locator('#dlg-new')).toBeVisible();
  await expect(page.locator('#ne-name')).toHaveValue('<img src=x onerror=window.pwned=1>');
  await expect(page.locator('#ne-date')).toHaveValue('');
  await expect(page.locator('#ne-sub')).not.toContainText('attendees');
  expect(await page.evaluate(() => (window as any).pwned)).toBeUndefined();
});

test('signed out, the values are kept for after sign-up', async ({ page }) => {
  await page.route('https://challenges.cloudflare.com/**', r => r.abort());
  await page.goto(LINK + '#signup');
  await expect(page.locator('#f-up')).toBeVisible();
  const stash = await page.evaluate(() => JSON.parse(localStorage.getItem('ck_prefill') || 'null'));
  expect(stash.p).toEqual({ name: 'Annual Gala', date: '2027-03-14', venue: 'Hilton', city: 'Warsaw', attendees: 250 });
  await expect(page.locator('#dlg-new')).toBeHidden();
});

test('desk staff never get the dialog', async ({ page }) => {
  await signedIn(page);
  await table(page, 'leod_users', [{ role: 'checkin_staff', name: 'Desk Person' }]);
  await rpc(page, 'checkin_account_is_comp', false);
  await rpc(page, 'checkin_my_events', []);
  await page.goto(LINK);
  await expect(page.locator('#hello')).toContainText('Signed in as');
  await page.waitForTimeout(300);
  await expect(page.locator('#dlg-new')).toBeHidden();
});
