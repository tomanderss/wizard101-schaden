import { test, expect } from '@playwright/test';
import { open, pickCard, addMod } from './helpers.js';

test('Karte wählen zeigt sofort normal und kritisch', async ({ page }) => {
  await open(page);
  await expect(page.locator('.res-empty')).toBeVisible();
  await pickCard(page, 'feuerdr');
  await expect(page.locator('.cb-name')).toHaveText('Feuerdrache');
  await expect(page.locator('.res-normal')).toHaveText('240 – 280');
  await expect(page.locator('.res-crit')).toHaveText('480 – 560');
  await expect(page.locator('.res-dot')).toContainText('100');
});

test('englische Suche findet deutsche Karte', async ({ page }) => {
  await open(page);
  await pickCard(page, 'dragon');
  await expect(page.locator('.cb-name')).toHaveText('Feuerdrache');
});

test('Rundungsregel live: 335 × 1,06 = 355', async ({ page }) => {
  await open(page);
  await pickCard(page, 'storm shark');
  await addMod(page, 'self', 'stormblade');
  await expect(page.locator('.res-normal')).toHaveText('355');
  await page.locator('.steps-toggle').click();
  await expect(page.locator('.steps li').nth(1)).toContainText('355');
});

test('Profilwerte, Buffs, Resist und Ampel gegen Gegner-HP', async ({ page }) => {
  await open(page);
  await page.locator('.profile-chip').click();
  await page.locator('.school-tabs .s-fire').click();
  await page.locator('.dmg-input').fill('100');
  await page.locator('.dmg-input').blur();
  await page.locator('.topbar .icon-btn').first().click();
  await pickCard(page, 'feuerdrache');
  await page.locator('.enchant-row .chip', { hasText: 'Strong' }).click();
  // (240+100)×2 = 680 … (280+100)×2 = 760
  await expect(page.locator('.res-normal')).toHaveText('680 – 760');
  await addMod(page, 'self', 'feuerklinge');
  await addMod(page, 'target', 'feint');
  await page.locator('.resist-input').fill('20');
  // 680 ×1,35=918 ×1,7=1560 ×0,8=1248
  await expect(page.locator('.res-normal')).toHaveText(/^1\.248 – /);
  await page.locator('.hp-input').fill('2000');
  await expect(page.locator('.res-col').first()).toHaveClass(/v-no/);
  await expect(page.locator('.res-col.crit')).toHaveClass(/v-sure/);
  await expect(page.locator('.res-col.crit .res-verdict')).toHaveText('Reicht sicher');
});

test('Buff der falschen Schule wirkt nicht und ist markiert', async ({ page }) => {
  await open(page);
  await pickCard(page, 'feuerdrache');
  await page.locator('.mod.add').first().click();
  await page.locator('.custom-mod .check input').check();
  await page.locator('.picker-search input').fill('stormblade');
  await page.locator('.pick').first().click();
  await expect(page.locator('.mod.off')).toHaveCount(1);
  await expect(page.locator('.res-normal')).toHaveText('240 – 280');
});

test('eigener Prozentwert ohne Kartendaten', async ({ page }) => {
  await open(page);
  await pickCard(page, 'storm shark');
  await page.locator('.mod.add').nth(2).click();
  await page.locator('.custom-mod .chip', { hasText: 'Schild' }).click();
  await page.locator('.pct-input').fill('-50');
  await page.locator('.custom-mod .btn').click();
  await expect(page.locator('.res-normal')).toHaveText('167');
});

test('X-Pip-Zauber: Pip-Regler', async ({ page }) => {
  await open(page);
  await pickCard(page, 'tempest');
  await expect(page.locator('.res-normal')).toHaveText('700');
  await page.locator('.pips-row .step').first().click();
  await expect(page.locator('.res-normal')).toHaveText('600');
});

test('Auswahl übersteht einen Neustart', async ({ page }) => {
  await open(page);
  await pickCard(page, 'storm shark');
  await addMod(page, 'self', 'stormblade');
  await page.waitForTimeout(400);
  await page.reload();
  await expect(page.locator('.res-normal')).toHaveText('355');
});

test('Ergebnis bleibt auf kleinem Bildschirm sichtbar, keine Seitenverschiebung', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await open(page);
  await pickCard(page, 'feuerdrache');
  const box = await page.locator('.result').boundingBox();
  expect(box.y + box.height).toBeLessThanOrEqual(568 + 1);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test('Schulfilter in der Kartenauswahl', async ({ page }) => {
  await open(page);
  await page.locator('.card-btn').click();
  await expect(page.locator('.pick')).toHaveCount(3);
  await page.locator('.school-filter .s-storm').click();
  await expect(page.locator('.pick')).toHaveCount(2);
  await page.locator('.school-filter .s-storm').click();
  await expect(page.locator('.pick')).toHaveCount(3);
});
