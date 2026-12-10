import { expect, test } from '@playwright/test';
import sample from '../fixtures/weight-data.sample.json' with { type: 'json' };

// Goal-weight history (goalHistory field) + the auto-stop-maintenance-mode
// behavior added alongside it. Like admin.spec.ts, this never hits the real
// production Gist — every api.github.com request is intercepted and served
// from a local fixture.

const GIST_FILE = 'weight-data.json';
const GOAL_HISTORY_SENTINEL_DATE = '2000-01-01';

function todayLocalDateStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// 20 days of weight entries, newest first (computeLogbook's required order),
// held constant at ~164.9 lbs — far enough from both 170 (the fixture's
// starting goal, already "reached") and 160 (the new goal we set mid-test,
// deliberately NOT reached) that neither comparison is close to the ±0.5 lb
// noise tolerance in computeGoalStatus.
const entries = Array.from({ length: 20 }, (_, i) => {
  const day = 20 - i;
  return { date: `2026-01-${String(day).padStart(2, '0')}`, wKg: 74.8 };
});

test('setting a new, unreached goal while in Maintenance Mode historicizes the old goal and auto-stops maintenance', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(String(err)));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });

  let currentFixture: Record<string, unknown> = {
    ...sample,
    entries,
    goalLbs: 170,
    maintenanceDriftLbs: 2.5,
    maintenanceHistory: [{ date: '2025-12-01', action: 'start', doseMg: 5 }],
  };
  let patchedBody: { files: Record<string, { content: string }> } | null = null;

  await page.route('https://api.github.com/gists/**', async (route) => {
    const request = route.request();
    if (request.method() === 'PATCH') {
      patchedBody = JSON.parse(request.postData() ?? '{}');
      currentFixture = JSON.parse(patchedBody.files[GIST_FILE].content);
      await route.fulfill({ status: 200, body: '{}' });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ files: { [GIST_FILE]: { content: JSON.stringify(currentFixture) } } }),
    });
  });
  // The pre-login, view-only chart reads from the anonymous raw endpoint —
  // mock it too so the unauthenticated initial render shows this fixture's
  // goal/maintenance state instead of whatever the real production Gist has.
  await page.route('https://gist.githubusercontent.com/**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(currentFixture) });
  });

  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Weight Tracker' })).toBeVisible();

  // Starting state: maintenance mode is on and ongoing.
  await expect(page.getByText('Ongoing')).toBeVisible();

  await page.getByRole('button', { name: 'Admin Login' }).click();
  await page.getByPlaceholder('Personal Access Token').fill('ghp_fake_token_for_test');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible({ timeout: 10_000 });

  const goalButton = page.getByRole('button', { name: /\d+ lbs/ });
  await expect(goalButton).toHaveText('170 lbs');
  await goalButton.click();

  const goalInput = page.locator('input[type="number"]').first();
  await goalInput.fill('160');
  await page.getByRole('button', { name: 'Save goal' }).click();

  await expect(page.getByRole('button', { name: '160 lbs' })).toBeVisible({ timeout: 10_000 });

  // The maintenance period's "Ended" column should flip from "Ongoing" to a
  // real date, live, without a page reload — the chart/table re-render off
  // the same write that auto-stopped maintenance.
  await expect(page.getByText('Ongoing')).not.toBeVisible({ timeout: 10_000 });

  expect(patchedBody).not.toBeNull();
  const todayStr = todayLocalDateStr();

  const finalGist = currentFixture as {
    goalLbs: number;
    goalHistory: { date: string; goalLbs: number; maintenanceDriftLbs: number }[];
    maintenanceHistory: { date: string; action: string; doseMg: number }[];
  };

  expect(finalGist.goalLbs).toBe(160);

  // Backfilled sentinel entry preserves the pre-edit goal/drift so the chart
  // can still render the legacy band for all of history before today.
  expect(finalGist.goalHistory).toEqual([
    { date: GOAL_HISTORY_SENTINEL_DATE, goalLbs: 170, maintenanceDriftLbs: 2.5 },
    { date: todayStr, goalLbs: 160, maintenanceDriftLbs: 2.5 },
  ]);

  // Auto-stop: the new goal isn't reached at the current average, so the
  // existing 'start' entry gets a same-day 'stop' appended automatically —
  // no separate manual click required.
  expect(finalGist.maintenanceHistory).toHaveLength(2);
  expect(finalGist.maintenanceHistory[1]).toMatchObject({ date: todayStr, action: 'stop' });
  expect(finalGist.maintenanceHistory[1].doseMg).toBeGreaterThan(0);

  expect(errors).toEqual([]);
});

test('editing just the maintenance drift (goal unchanged) still appends a goalHistory entry', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(String(err)));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });

  let currentFixture: Record<string, unknown> = {
    ...sample,
    entries,
    goalLbs: 160,
    maintenanceDriftLbs: 2,
    maintenanceHistory: [],
  };
  let patchedBody: { files: Record<string, { content: string }> } | null = null;

  await page.route('https://api.github.com/gists/**', async (route) => {
    const request = route.request();
    if (request.method() === 'PATCH') {
      patchedBody = JSON.parse(request.postData() ?? '{}');
      currentFixture = JSON.parse(patchedBody.files[GIST_FILE].content);
      await route.fulfill({ status: 200, body: '{}' });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ files: { [GIST_FILE]: { content: JSON.stringify(currentFixture) } } }),
    });
  });
  await page.route('https://gist.githubusercontent.com/**', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(currentFixture) });
  });

  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Weight Tracker' })).toBeVisible();

  await page.getByRole('button', { name: 'Admin Login' }).click();
  await page.getByPlaceholder('Personal Access Token').fill('ghp_fake_token_for_test');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible({ timeout: 10_000 });

  // Drift's own container: "Maintenance range: ±" (static text) + a button
  // showing just the numeric value + "lbs" (static text).
  const driftContainer = page.getByText('Maintenance range: ±', { exact: true }).locator('..');
  await driftContainer.getByRole('button').click();
  const driftInput = page.locator('input[type="number"]').first();
  await driftInput.fill('3');
  await page.getByRole('button', { name: 'Save maintenance range' }).click();

  await expect(driftContainer.getByRole('button')).toHaveText('3', { timeout: 10_000 });

  expect(patchedBody).not.toBeNull();
  const todayStr = todayLocalDateStr();
  const finalGist = currentFixture as {
    maintenanceDriftLbs: number;
    goalHistory: { date: string; goalLbs: number; maintenanceDriftLbs: number }[];
  };
  expect(finalGist.maintenanceDriftLbs).toBe(3);
  expect(finalGist.goalHistory).toEqual([
    { date: GOAL_HISTORY_SENTINEL_DATE, goalLbs: 160, maintenanceDriftLbs: 2 },
    { date: todayStr, goalLbs: 160, maintenanceDriftLbs: 3 },
  ]);

  expect(errors).toEqual([]);
});
