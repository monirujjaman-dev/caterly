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

test('on a phone, the navigation opens as a panel and closes after choosing a page', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/ops?as=operator');
  await page.getByRole('button', { name: 'Open navigation' }).click();
  const drawer = page.getByRole('dialog');
  await drawer.getByRole('link', { name: 'Menus' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Menus' })).toBeVisible();
  await expect(drawer).toBeHidden();
});

test('the catering operator confirms finalization in a dialog that names the consequence', async ({ page }) => {
  await page.goto('/#/ops?as=operator&slot=slot-tejgaon-lunch');
  await page.getByRole('button', { name: 'Finalize lunch' }).click();
  const dialog = page.getByRole('dialog', { name: 'Finalize lunch for Tejgaon Plant?' });
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('button', { name: 'Finalize lunch' })).toBeFocused();
});
