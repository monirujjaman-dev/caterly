import { expect, test } from '@playwright/test';

test('home page offers the demo roles', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Choose a role to explore' })).toBeVisible();
});

test('an employee selects lunch before cutoff and sees the confirmation', async ({ page }) => {
  await page.goto('/#/me?as=employee');
  const lunch = page.getByRole('article', { name: 'Lunch' });
  await lunch.getByRole('radio', { name: /Vegetable khichuri with egg/ }).check();
  await lunch.getByRole('button', { name: 'Save selection' }).click();
  await expect(lunch.getByText(/Saved\. Vegetable khichuri with egg for lunch/)).toBeVisible();
});
