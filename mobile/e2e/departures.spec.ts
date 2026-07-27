import { expect, test } from '@playwright/test';

import {
  absentDepartureBoard,
  emptyDepartureBoard,
  messyDepartureResponse,
  quotaError,
  SAVED_SORGENFRI,
} from './fixtures';
import { gotoApp, mockApi, seedStore } from './helpers';

/**
 * Departures tab (index): empty "no stop" state, the live board, the header
 * name (only shown for a favourited stop), and empty/error states.
 *
 * The page clock is pinned to `FROZEN_NOW` by `gotoApp`, and the fixtures are
 * built relative to that same instant — so the "minutes until" countdown has
 * exact expected values rather than a tolerance.
 */

const SORGENFRI = SAVED_SORGENFRI;

test('prompts to pick a stop when none is selected', async ({ page }) => {
  await mockApi(page);
  await gotoApp(page);

  await expect(page.getByText('No stop selected')).toBeVisible();
  await expect(
    page.getByText('Pick a stop from the Search tab to see live departures.'),
  ).toBeVisible();
});

test('renders the departure board for the selected stop', async ({ page }) => {
  await mockApi(page);
  await seedStore(page, { selectedExtId: SORGENFRI.extId });
  await gotoApp(page);

  await expect(page.getByTestId('departure-row')).toHaveCount(2);
  await expect(page.getByText('Re 4250')).toBeVisible();
  await expect(page.getByText('København H')).toBeVisible();
});

test('counts down to the exact minute against the frozen clock', async ({ page }) => {
  await mockApi(page);
  await seedStore(page, { selectedExtId: SORGENFRI.extId });
  await gotoApp(page);

  const rows = page.getByTestId('departure-row');
  // Fixture: scheduled +3 min, no realtime data.
  await expect(rows.first()).toContainText('3′');
  // Fixture: scheduled +7 min running 2 min late → 9 min out, flagged as late.
  await expect(rows.nth(1)).toContainText('9′');
  await expect(rows.nth(1)).toContainText('+2 min');
});

test('shows the stop name header when the stop is a favourite', async ({ page }) => {
  await mockApi(page);
  await seedStore(page, {
    favorites: [SORGENFRI],
    selectedExtId: SORGENFRI.extId,
  });
  await gotoApp(page);

  // The name appears in the board header (in addition to any row text).
  await expect(page.getByText('Sorgenfri St.').first()).toBeVisible();
});

test('renders cancellations, early services and platform changes', async ({ page }) => {
  await mockApi(page, { departureBoard: messyDepartureResponse });
  await seedStore(page, { selectedExtId: SORGENFRI.extId });
  await gotoApp(page);

  // A cancelled departure shows the label instead of a countdown.
  const cancelled = page.getByTestId('departure-row').filter({ hasText: 'Bus 300S' });
  await expect(cancelled).toContainText('Cancelled');
  await expect(cancelled).not.toContainText('′');

  // Running early: no "+N min" delay badge.
  const early = page.getByTestId('departure-row').filter({ hasText: 'Re 2210' });
  await expect(early).toContainText('3′');
  await expect(early).not.toContainText('+');

  // Realtime platform wins over the scheduled one (track 3 → rtTrack 5).
  await expect(page.getByTestId('departure-row').filter({ hasText: 'Re 4260' })).toContainText(
    'Plat. 5',
  );
});

test('shows an empty state when there are no departures', async ({ page }) => {
  await mockApi(page, { departureBoard: emptyDepartureBoard });
  await seedStore(page, { selectedExtId: SORGENFRI.extId });
  await gotoApp(page);

  await expect(page.getByText('No upcoming departures.')).toBeVisible();
});

test('shows an empty state when the Departure key is absent', async ({ page }) => {
  // HAFAS omits empty collections rather than sending [].
  await mockApi(page, { departureBoard: absentDepartureBoard });
  await seedStore(page, { selectedExtId: SORGENFRI.extId });
  await gotoApp(page);

  await expect(page.getByText('No upcoming departures.')).toBeVisible();
});

test('surfaces a departure-board error', async ({ page }) => {
  await mockApi(page, { departureBoard: { httpStatus: 500 } });
  await seedStore(page, { selectedExtId: SORGENFRI.extId });
  await gotoApp(page);

  await expect(page.getByText(/HTTP 500/)).toBeVisible();
});

test('surfaces a quota error, which arrives with HTTP 200', async ({ page }) => {
  // The failure mode that motivated mocking in the first place: without the
  // body check in client.ts this renders as an empty board, not an error.
  await mockApi(page, { departureBoard: quotaError });
  await seedStore(page, { selectedExtId: SORGENFRI.extId });
  await gotoApp(page);

  await expect(page.getByText(quotaError.errorText)).toBeVisible();
});
