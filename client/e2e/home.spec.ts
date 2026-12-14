import { expect, test } from '@playwright/test';

test.describe('Journey search (public)', () => {
  test('is keyboard operable and navigates with valid input', async ({ page }) => {
    await page.goto('/');

    await expect(page.getByRole('heading', { name: 'Book railway tickets with confidence' })).toBeVisible();

    await page.getByLabel('From Station').fill('DAC');
    await page.getByLabel('To Station').fill('CGP');
    await page.getByLabel('Travel Date (Asia/Dhaka)').fill('2026-12-20');
    await page.getByRole('button', { name: 'Search Trains' }).press('Enter');

    await expect(page).toHaveURL(/\/trips\?.*originStationId=DAC/);
    await expect(page).toHaveURL(/.*destinationStationId=CGP/);
    await expect(page.getByRole('heading', { name: 'Scheduled Trips' })).toBeVisible();
  });

  test('swap control exchanges stations using the keyboard', async ({ page }) => {
    await page.goto('/');

    const origin = page.getByLabel('From Station');
    const destination = page.getByLabel('To Station');
    await origin.fill('DAC');
    await destination.fill('CGP');

    await page.getByRole('button', { name: 'Swap origin and destination' }).press('Enter');

    await expect(origin).toHaveValue('CGP');
    await expect(destination).toHaveValue('DAC');
  });

  test('surfaces an accessible alert for a same-station search', async ({ page }) => {
    await page.goto('/');

    await page.getByLabel('From Station').fill('DAC');
    await page.getByLabel('To Station').fill('DAC');
    await page.getByLabel('Travel Date (Asia/Dhaka)').fill('2026-12-20');
    await page.getByRole('button', { name: 'Search Trains' }).click();

    await expect(page.getByRole('alert')).toHaveText(
      'Origin and destination stations must be different.',
    );
  });
});
