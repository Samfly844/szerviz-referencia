import { expect, test } from '@playwright/test';

test.describe('home smoke', () => {
  test('renders main heading', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  });
});
