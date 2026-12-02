import { test, expect } from '@playwright/test';
import { open, pickCard, quick, addModCard, openSettings, setResist } from './helpers.js';

test('Schnellrechner: Grundschaden + Multiplikatoren in 5-%-Schritten, live', async ({ page }) => {
  await open(page);
  await expect(page.locator('.res-empty')).toBeVisible();
  await page.locator('.base-input').fill('1000');
  await expect(page.locator('.res-normal')).toHaveText('1.000');
  await expect(page.locator('.res-crit')).toHaveText('2.000');
  await quick(page, 'blade', 35);
  await quick(page, 'trap', 40);
  await quick(page, 'trap', 40);
  // 1000 ×1,35 = 1350 ×1,4 = 1890 ×1,4 = 2646
  await expect(page.locator('.res-normal')).toHaveText('2.646');
  await expect(page.locator('.mod')).toHaveCount(3);
  await page.locator('.mod').first().click();
  await expect(page.locator('.res-normal')).toHaveText('1.960');
});

test('Schild und Schwäche ziehen ab', async ({ page }) => {
  await open(page);
  await page.locator('.base-input').fill('1000');
  await quick(page, 'shield', 50);
  await expect(page.locator('.res-normal')).toHaveText('500');
  await quick(page, 'weakness', 25);
  await expect(page.locator('.res-normal')).toHaveText('375');
});

test('Resist und Boost immer beide sichtbar, eins schließt das andere aus', async ({ page }) => {
  await open(page);
  await page.locator('.base-input').fill('1000');
  await expect(page.locator('.resist-input')).toBeVisible();
  await expect(page.locator('.boost-input')).toBeVisible();
  await setResist(page, 20, 'boost');
  await expect(page.locator('.res-normal')).toHaveText('1.200');
  await setResist(page, 20, 'resist');
  await expect(page.locator('.boost-input')).toHaveValue('');
  await expect(page.locator('.res-normal')).toHaveText('800');
});

for (const vp of [{ width: 390, height: 664 }, { width: 375, height: 640 }]) {
  test(`Schaden, Leben und Resist stehen nebeneinander, nichts scrollt (${vp.width}×${vp.height})`, async ({ page }) => {
    await page.setViewportSize(vp);
    await open(page);
    await page.locator('.base-input').fill('1000');
    await page.locator('.hp-input').fill('1500');
    await quick(page, 'blade', 35);
    await quick(page, 'shield', 50);
    const boxes = await Promise.all(['.base-input', '.hp-input', '.resist-input'].map((s) => page.locator(s).boundingBox()));
    expect(Math.abs(boxes[0].y - boxes[1].y)).toBeLessThan(4);
    expect(Math.abs(boxes[1].y - boxes[2].y)).toBeLessThan(4);
    expect(boxes[0].x).toBeLessThan(boxes[1].x);
    expect(boxes[1].x).toBeLessThan(boxes[2].x);
    const body = await page.locator('.calc-body').evaluate((e) => ({ sh: e.scrollHeight, ch: e.clientHeight }));
    expect(body.sh).toBeLessThanOrEqual(body.ch + 1);
    const res = await page.locator('.result').boundingBox();
    expect(res.y + res.height).toBeLessThanOrEqual(vp.height);
  });
}

test('Spanne im Schnellmodus und Ampel gegen HP', async ({ page }) => {
  await open(page);
  await page.locator('.base-input').fill('400');
  await page.locator('.range-toggle').click();
  await page.locator('.base-max').fill('500');
  await page.locator('.hp-input').fill('450');
  await expect(page.locator('.res-normal')).toHaveText('400 – 500');
  await expect(page.locator('.result')).toHaveClass(/v-maybe/);
  await expect(page.locator('.res-verdict')).toHaveText(/^Reicht zu \d+ % · mit Krit sicher$/);
});

test('Rundungsregel live: 335 × 1,06 = 355', async ({ page }) => {
  await open(page);
  await pickCard(page, 'storm shark');
  await addModCard(page, 'blade', 'stormblade');
  await expect(page.locator('.res-normal')).toHaveText('355');
  await page.locator('.steps-toggle').click();
  await expect(page.locator('.steps li').nth(1)).toContainText('355');
});

test('Karte: deutsch/englisch suchen, Schule wird festgelegt', async ({ page }) => {
  await open(page);
  await pickCard(page, 'dragon');
  await expect(page.locator('.cb-name')).toHaveText('Feuerdrache');
  await expect(page.locator('.res-normal')).toHaveText('240 – 280');
  await expect(page.locator('.res-crit')).toHaveText('480 – 560');
  await expect(page.locator('.res-dot')).toHaveText('100×3');
  await expect(page.locator('.prof-tag')).toHaveClass(/t-fire/);
  await expect(page.locator('.school-row')).toHaveCount(0);
});

test('Profilwerte aus den Einstellungen wirken im Rechner', async ({ page }) => {
  await open(page);
  await openSettings(page, 'profile');
  await page.locator('.dmg-fire').fill('100');
  await page.locator('.dmg-fire').blur();
  await page.locator('.back-btn').click();
  await pickCard(page, 'feuerdrache');
  await page.locator('.enchant-btn').click();
  await page.locator('.pick', { hasText: 'Strong' }).click();
  await expect(page.locator('.enchant-btn b')).toHaveText('Strong +100');
  await expect(page.locator('.res-normal')).toHaveText('680 – 760');
  await addModCard(page, 'blade', 'feuerklinge');
  await addModCard(page, 'trap', 'feint');
  await setResist(page, 20);
  await expect(page.locator('.res-normal')).toHaveText(/^1\.248 – /); // 1560,6→1560, ×0,8 = 1248 (abgerundet)
  await page.locator('.hp-input').fill('2000');
  await expect(page.locator('.result')).toHaveClass(/v-crit/);
  await expect(page.locator('.res-verdict')).toHaveText('Nur mit Krit — dann sicher');
});

test('Profil nur in den Einstellungen wechseln, Kopfleiste zeigt es klein', async ({ page }) => {
  await open(page);
  await expect(page.locator('.prof-chip')).toHaveCount(0);
  await openSettings(page, 'profile');
  await page.locator('.add-profile').click();
  await page.locator('.name-input').fill('Zweitmagier');
  await page.locator('.dmg-fire').fill('50');
  await page.locator('.dmg-fire').blur();
  await page.locator('.back-btn').click();
  await expect(page.locator('.prof-tag')).toContainText('Zweitmagier · 50 %');
  await page.locator('.base-input').fill('1000');
  await expect(page.locator('.res-normal')).toHaveText('1.500');
  await openSettings(page, 'profile');
  await page.locator('.prof-pick').first().click();
  await page.locator('.back-btn').click();
  await expect(page.locator('.res-normal')).toHaveText('1.000');
});

test('Buff der falschen Schule wirkt nicht und ist markiert', async ({ page }) => {
  await open(page);
  await pickCard(page, 'feuerdrache');
  await addModCard(page, 'blade', 'stormblade');
  await expect(page.locator('.mod.off')).toHaveCount(1);
  await expect(page.locator('.res-normal')).toHaveText('240 – 280');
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
  await page.locator('.base-input').fill('335');
  await quick(page, 'blade', 5);
  await page.waitForTimeout(400);
  await page.reload();
  await expect(page.locator('.res-normal')).toHaveText('351'); // 335 × 1,05 = 351,75 → 351
});

test('Schulfilter in der Kartenauswahl', async ({ page }) => {
  await open(page);
  await page.locator('.seg button', { hasText: 'Karte' }).click();
  await page.locator('.card-btn').click();
  await expect(page.locator('.pick')).toHaveCount(3);
  await page.locator('.school-filter .s-storm').click();
  await expect(page.locator('.pick')).toHaveCount(2);
});

for (const [w, h] of [[320, 568], [390, 844], [430, 932]]) {
  test(`kein seitlicher Überlauf, Ergebnis sichtbar (${w}×${h})`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await open(page);
    await page.locator('.base-input').fill('1000');
    const box = await page.locator('.result').boundingBox();
    expect(box.y + box.height).toBeLessThanOrEqual(h + 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await page.locator('.settings-btn').click();
    for (const t of ['profile', 'cards', 'data', 'formula']) {
      await page.locator(`.tab-${t}`).click();
      expect(await page.evaluate(() => Math.max(...[...document.querySelectorAll('.screen')].map((e) => e.scrollWidth - e.clientWidth)))).toBeLessThanOrEqual(0);
    }
  });
}

test('Grundschaden: fester Wert ist Standard, Spanne nur auf Wunsch', async ({ page }) => {
  await open(page);
  await expect(page.locator('.base-max')).toHaveCount(0);
  await page.locator('.base-input').fill('500');
  await page.locator('.range-toggle').click();
  await page.locator('.base-max').fill('600');
  await expect(page.locator('.res-normal')).toHaveText('500 – 600');
  await page.locator('.range-toggle').click();
  await expect(page.locator('.res-normal')).toHaveText('500');
});

test('Multiplikatoren: gängige Werte groß, Rest eingeklappt, Richtung +/−', async ({ page }) => {
  await open(page);
  await expect(page.locator('.quick-main .qv')).toHaveText(['+25', '+30', '+35', '+40', '+70']);
  await expect(page.locator('.quick-grid')).toBeHidden();
  await page.locator('.pol-minus').click();
  await expect(page.locator('.quick-main .qv').first()).toHaveText('−25');
  await page.locator('.base-input').fill('1000');
  await page.locator('.quick-main .qv', { hasText: '−50' }).click();
  await expect(page.locator('.res-normal')).toHaveText('500');
  await expect(page.locator('.mod-pct')).toHaveText('-50 %');
});

test('EINE Ergebnisanzeige: Spanne, Ø, Krit, Faktor und Urteil zusammen', async ({ page }) => {
  await open(page);
  await page.locator('.base-input').fill('1000');
  await quick(page, 'blade', 50);
  await page.locator('.hp-input').fill('2500');
  await expect(page.locator('.res-col')).toHaveCount(0);
  await expect(page.locator('.res-normal')).toHaveText('1.500');
  await expect(page.locator('.res-factor')).toHaveText('×1,50');
  await expect(page.locator('.rline.crit')).toContainText('3.000');
  await expect(page.locator('.res-verdict')).toHaveText('Nur mit Krit — dann sicher');
});

test('Favoriten: per ★ festlegen, oben anzeigen, je Richtung getrennt, bleiben nach Neustart', async ({ page }) => {
  await open(page);
  await page.locator('.quick-more summary').click();
  await page.locator('.fav-edit').click();
  await page.locator('.quick-grid .qv', { hasText: /^\+45$/ }).click();
  await page.locator('.quick-grid .qv', { hasText: /^\+25$/ }).click();
  await expect(page.locator('.quick-main .qv')).toHaveText(['+30', '+35', '+40', '+45', '+70']);
  await page.locator('.pol-minus').click();
  await expect(page.locator('.quick-main .qv')).toHaveText(['−25', '−30', '−50', '−70', '−80']);
  await page.locator('.custom-pct-input').fill('33');
  await page.locator('.fav-add').click();
  await expect(page.locator('.quick-main .qv')).toContainText(['−33']);
  await page.locator('.fav-edit').click();
  await page.waitForTimeout(400);
  await page.reload();
  await page.waitForFunction(() => window.__w1s && window.__w1s.state.ready);
  await expect(page.locator('.quick-main .qv')).toContainText(['−33']);
  await page.locator('.pol-plus').click();
  await expect(page.locator('.quick-main .qv')).toHaveText(['+30', '+35', '+40', '+45', '+70']);
  await page.locator('.base-input').fill('1000');
  await page.locator('.quick-main .qv', { hasText: '+45' }).click();
  await expect(page.locator('.res-normal')).toHaveText('1.450');
});

test('eigener Wert direkt hinzufügen', async ({ page }) => {
  await open(page);
  await page.locator('.base-input').fill('1000');
  await page.locator('.quick-more summary').click();
  await page.locator('.custom-pct-input').fill('12');
  await page.locator('.custom-pct .btn', { hasText: 'Hinzufügen' }).click();
  await expect(page.locator('.res-normal')).toHaveText('1.120');
});

test('Kartenauswahl: Favoriten per ★ oben, bleiben nach Neustart', async ({ page }) => {
  await open(page);
  await page.locator('.seg button', { hasText: 'Karte' }).click();
  await page.locator('.card-btn').click();
  const first = await page.locator('.pick .pick-name').first().textContent();
  const tempest = page.locator('.pick', { hasText: 'Tempest' });
  await tempest.locator('.pick-star').click();
  await expect(page.locator('.sheet.picker')).toBeVisible();
  await expect(page.locator('.pick').first()).toContainText('Tempest');
  await expect(page.locator('.pick').first().locator('.pick-star')).toHaveClass(/on/);
  expect(first).not.toContain('Tempest');
  await page.waitForTimeout(400);
  await page.reload();
  await page.waitForFunction(() => window.__w1s && window.__w1s.state.ready);
  await page.locator('.card-btn').click();
  await expect(page.locator('.pick').first()).toContainText('Tempest');
  await page.locator('.pick').first().click();
  await expect(page.locator('.cb-name')).toHaveText('Tempest');
});

test('Gegner: Schule + Boss setzen den Resist automatisch, Überschreiben und zurück auf Auto', async ({ page }) => {
  await open(page);
  await page.locator('.base-input').fill('1000'); // Profil-Schule Feuer
  await page.locator('.enemy-chip.s-fire').click();
  await expect(page.locator('.resist-input')).toHaveValue('20');
  await expect(page.locator('.t-res .res-reset')).toHaveCount(0);
  await expect(page.locator('.res-normal')).toHaveText('800');
  await page.locator('.boss-chip').click();
  await expect(page.locator('.resist-input')).toHaveValue('80');
  await expect(page.locator('.res-normal')).toHaveText('200');
  await page.locator('.enemy-chip.s-ice').click(); // Gegenschule: Boost
  await expect(page.locator('.boost-input')).toHaveValue('30');
  await expect(page.locator('.resist-input')).toHaveValue('');
  await expect(page.locator('.res-normal')).toHaveText('1.300');
  await page.locator('.boost-input').fill('10');
  await expect(page.locator('.res-normal')).toHaveText('1.100');
  await page.locator('.res-reset').click();
  await expect(page.locator('.res-normal')).toHaveText('1.300');
});

test('Gegner-Tabelle in den Einstellungen ändert den Auto-Wert', async ({ page }) => {
  await open(page);
  await openSettings(page, 'enemy');
  await page.locator('.enemy-edit-schools .s-fire').click();
  const row = page.locator('.et-row.s-fire');
  await row.locator('.et-input').fill('35');
  await row.locator('.et-input').blur();
  await page.locator('.back-btn').click();
  await page.locator('.base-input').fill('1000');
  await page.locator('.enemy-chip.s-fire').click();
  await expect(page.locator('.res-normal')).toHaveText('650');
});

test('Gegner-HP-Drehrad: wischen in 5er-Schritten ab dem Startwert aus den Einstellungen', async ({ page }) => {
  await open(page);
  await openSettings(page, 'enemy');
  await page.locator('.hp-start').fill('3000');
  await page.locator('.back-btn').click();
  const box = await page.locator('.t-hp').boundingBox();
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) { await page.mouse.move(x, y - i * 5); await page.waitForTimeout(60); }
  await page.mouse.up();
  const hp = Number(await page.locator('.hp-input').inputValue());
  expect(hp).toBeGreaterThan(3000);
  expect(hp % 5).toBe(0);
  for (let i = 1; i <= 4; i++) { await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, y + 12, { steps: 3 }); await page.mouse.up(); await page.waitForTimeout(120); }
  expect(Number(await page.locator('.hp-input').inputValue())).toBeLessThan(hp);
  await page.locator('.hp-kbd').click();
  await expect(page.locator('.hp-input')).toBeFocused();
});

test('Antippen der Gegner-HP öffnet die Ziffernwalzen (5er-Schritte), Ergebnis bleibt sichtbar', async ({ page }) => {
  await open(page);
  await page.locator('.base-input').fill('1000');
  await page.locator('.t-hp').click();
  await expect(page.locator('.hp-wheel')).toBeVisible();
  await expect(page.locator('.hp-input')).not.toBeFocused();
  await expect(page.locator('.hp-input')).toHaveValue('5000'); // Startwert
  await expect(page.locator('.result')).toBeVisible();
  // Tausender-Walze auf 1 drehen, 5er-Walze auf 5 → 1.005
  await page.locator('.wcol').nth(1).evaluate((c) => { c.scrollTop = 0; });
  await page.locator('.wcol').nth(2).evaluate((c) => { c.scrollTop = 36; });
  await page.locator('.wcol').nth(5).evaluate((c) => { c.scrollTop = 36; });
  await expect(page.locator('.hp-input')).toHaveValue('1005');
  await expect(page.locator('.res-verdict')).toBeVisible();
  await page.locator('.hw-done').click();
  await expect(page.locator('.hp-wheel')).toHaveCount(0);
  await expect(page.locator('.quick-main')).toBeVisible();
});

test('Gegner-Formel: alles vorbelegt, passt sich an, Korrekturen bleiben und lassen sich zurücknehmen', async ({ page }) => {
  await open(page);
  await openSettings(page, 'enemy');
  // Balance-Gegner: Tod/Mythos/Leben vorbelegt mit Boost
  await page.locator('.enemy-edit-schools .s-balance').click();
  await expect(page.locator('.et-row.s-death .et-input')).toHaveValue('30');
  await expect(page.locator('.et-row.s-death .et-sign')).toHaveText('Boost');
  await expect(page.locator('.et-row.s-balance .et-input')).toHaveValue('20');
  // Korrektur bei Feuer gegen Feuer
  await page.locator('.enemy-edit-schools .s-fire').click();
  await page.locator('.et-row.s-fire .et-input').fill('15');
  await page.locator('.et-row.s-fire .et-input').blur();
  await expect(page.locator('.et-row.s-fire .et-src.manual')).toBeVisible();
  // Formel ändern: eigene Schule 40 → Feuer bleibt 15 (korrigiert), Eis gegen Eis wird 40
  await page.locator('.rule-own').fill('40');
  await page.locator('.rule-own').blur();
  await expect(page.locator('.et-row.s-fire .et-input')).toHaveValue('15');
  await page.locator('.enemy-edit-schools .s-ice').click();
  await expect(page.locator('.et-row.s-ice .et-input')).toHaveValue('40');
  // Korrektur zurücknehmen → Formel
  await page.locator('.enemy-edit-schools .s-fire').click();
  await page.locator('.et-row.s-fire .et-src.manual').click();
  await expect(page.locator('.et-row.s-fire .et-input')).toHaveValue('40');
  // Rang-Hilfe: Rang 3 → Normal 20 %
  await page.locator('.rank-apply').click();
  await expect(page.locator('.rule-own')).toHaveValue('20');
  await page.waitForTimeout(300);
  await page.reload();
  await page.waitForFunction(() => window.__w1s && window.__w1s.state.ready);
  await page.locator('.base-input').fill('1000');
  await page.locator('.enemy-chip.s-ice').click(); // Gegenschule von Feuer (Profil) → Boost aus Rang 3 = 20
  await expect(page.locator('.boost-input')).toHaveValue('20');
  await expect(page.locator('.res-normal')).toHaveText('1.200');
});

test('Alte Gegner-Tabelle wird übernommen (nur echte Abweichungen als Korrektur)', async ({ page }) => {
  const table = { mob: { fire: { fire: 20, ice: -30, life: 25 } } };
  await open(page, { storage: { w1s_settings: { enemyTable: table } } });
  await page.locator('.base-input').fill('1000');
  await page.locator('.enemy-chip.s-fire').click();
  await expect(page.locator('.resist-input')).toHaveValue('20');
  expect(await page.evaluate(() => JSON.stringify(window.__w1s.state.settings.enemyOverrides))).toBe(JSON.stringify({ mob: { fire: { life: 25 } }, boss: {} }));
});
