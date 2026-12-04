import { test, expect } from '@playwright/test';
import { open, pickCard, quick, addModCard, openSettings, setResist, setSign, openMore } from './helpers.js';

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
  await expect(page.locator('.mod-item')).toHaveCount(3);
  await page.locator('.mod-del').first().click();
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
  test(`Schaden, Leben und Resist stehen nebeneinander, mit vier Werten scrollt nichts (${vp.width}×${vp.height})`, async ({ page }) => {
    await page.setViewportSize(vp);
    await open(page);
    await page.locator('.base-input').fill('1000');
    await page.locator('.hp-input').fill('1500');
    await quick(page, 'blade', 35);
    await quick(page, 'shield', 50);
    await quick(page, 'weakness', 25);
    await quick(page, 'blade', 40);
    const boxes = await Promise.all(['.base-input', '.hp-input', '.resist-input'].map((s) => page.locator(s).boundingBox()));
    expect(Math.abs(boxes[0].y - boxes[1].y)).toBeLessThan(4);
    expect(Math.abs(boxes[1].y - boxes[2].y)).toBeLessThan(4);
    expect(boxes[0].x).toBeLessThan(boxes[1].x);
    expect(boxes[1].x).toBeLessThan(boxes[2].x);
    // Nutzerwunsch: auch mit vier angewendeten Werten scrollt nichts.
    // (abwarten, bis die Einblend-Animationen der Liste durch sind — sonst unter Last wackelig)
    await expect.poll(() => page.locator('.calc-body').evaluate((e) => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(1);
    // Richtung, Favoriten und ⋯ stehen in EINER Zeile
    const row = await Promise.all(['.sign-toggle', '.quick-main .qv >> nth=0', '.more-btn'].map((x) => page.locator(x).boundingBox()));
    expect(Math.abs(row[0].y - row[1].y)).toBeLessThan(4);
    expect(Math.abs(row[1].y - row[2].y)).toBeLessThan(4);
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
  await expect(page.locator('.mod-item.off')).toHaveCount(1);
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
  await setSign(page, true);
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
  await openMore(page);
  await page.locator('.fav-edit').click();
  await page.locator('.quick-grid .qv', { hasText: /^\+45$/ }).click();
  await page.locator('.quick-grid .qv', { hasText: /^\+25$/ }).click();
  await expect(page.locator('.quick-main .qv')).toHaveText(['+30', '+35', '+40', '+45', '+70']);
  await setSign(page, true);
  await expect(page.locator('.quick-main .qv')).toHaveText(['−25', '−30', '−50', '−70', '−80']);
  await page.locator('.custom-pct-input').fill('33');
  await page.locator('.fav-add').click();
  await expect(page.locator('.quick-main .qv')).toContainText(['−33']);
  await page.locator('.fav-edit').click();
  await page.waitForTimeout(400);
  await page.reload();
  await page.waitForFunction(() => window.__w1s && window.__w1s.state.ready);
  await expect(page.locator('.quick-main .qv')).toContainText(['−33']);
  await setSign(page, false);
  await expect(page.locator('.quick-main .qv')).toHaveText(['+30', '+35', '+40', '+45', '+70']);
  await page.locator('.base-input').fill('1000');
  await page.locator('.quick-main .qv', { hasText: '+45' }).click();
  await expect(page.locator('.res-normal')).toHaveText('1.450');
});

test('eigener Wert direkt hinzufügen', async ({ page }) => {
  await open(page);
  await page.locator('.base-input').fill('1000');
  await openMore(page);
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

test('Gegner: Schule + Rang setzen Resist/Boost automatisch, Überschreiben und zurück auf Auto', async ({ page }) => {
  await open(page);
  await page.locator('.base-input').fill('1000'); // Profil-Schule Feuer
  await page.locator('.enemy-chip.s-fire').click();
  await expect(page.locator('.rank-val')).toHaveText('3');
  await expect(page.locator('.resist-input')).toHaveValue('20'); // Rang 3 → 20 %
  await expect(page.locator('.res-normal')).toHaveText('800');
  await page.locator('.rank-plus').click();
  await expect(page.locator('.resist-input')).toHaveValue('30');
  await page.locator('.boss-chip').click(); // nach Rang gilt dasselbe für Bosse
  await expect(page.locator('.res-normal')).toHaveText('700');
  await page.locator('.enemy-chip.s-ice').click(); // Gegenschule: Boost
  await expect(page.locator('.boost-input')).toHaveValue('30');
  await expect(page.locator('.resist-input')).toHaveValue('');
  await expect(page.locator('.res-normal')).toHaveText('1.300');
  await page.locator('.boost-input').fill('10');
  await expect(page.locator('.res-normal')).toHaveText('1.100');
  await page.locator('.res-reset').click();
  await expect(page.locator('.res-normal')).toHaveText('1.300');
});

test('Prisma: Feuer → Eis, Gegner Feuer wird vom Resist zum Boost', async ({ page }) => {
  await open(page);
  await page.locator('.base-input').fill('1000');
  await page.locator('.enemy-chip.s-fire').click();
  await page.locator('.rank-plus').click(); // Rang 4
  await expect(page.locator('.res-normal')).toHaveText('700');
  await page.locator('.prism-btn').click();
  await expect(page.locator('.prism-btn')).toContainText('→ Eis');
  await expect(page.locator('.boost-input')).toHaveValue('30');
  await expect(page.locator('.res-normal')).toHaveText('1.300');
  await page.locator('.steps-toggle').click();
  await expect(page.locator('.steps')).toContainText('Feuer → Eis');
  await page.locator('.prism-btn').click();
  await expect(page.locator('.res-normal')).toHaveText('700');
});

test('Ergebnis zeigt den fehlenden Schaden normal und kritisch', async ({ page }) => {
  await open(page);
  await page.locator('.base-input').fill('1000');
  await page.locator('.hp-input').fill('2500');
  await expect(page.locator('.miss-normal')).toHaveText('1.500');
  await expect(page.locator('.miss-crit')).toHaveText('500');
  await page.locator('.hp-input').fill('1500');
  await expect(page.locator('.miss-crit')).toHaveText('reicht');
  await page.locator('.hp-input').fill('900');
  await expect(page.locator('.res-missing')).toHaveCount(0);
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


test('Gegner-Formel: nach Rang Standard, feste Werte umschaltbar, Korrekturen bleiben und lassen sich zurücknehmen', async ({ page }) => {
  await open(page);
  await openSettings(page, 'enemy');
  // Nach Rang (Standard, Rang 3): Balance-Gegner verteilt 20 % auf Tod/Mythos/Leben
  await page.locator('.enemy-edit-schools .s-balance').click();
  await expect(page.locator('.et-row.s-death .et-input')).toHaveValue('6');
  await expect(page.locator('.et-row.s-death .et-sign')).toHaveText('Boost');
  await expect(page.locator('.et-row.s-balance .et-input')).toHaveValue('20');
  // Feste Werte
  await page.locator('.rule-mode button', { hasText: 'Feste Werte' }).click();
  await expect(page.locator('.et-row.s-death .et-input')).toHaveValue('30');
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
  await page.waitForTimeout(300);
  await page.reload();
  await page.waitForFunction(() => window.__w1s && window.__w1s.state.ready);
  await page.locator('.base-input').fill('1000');
  await page.locator('.enemy-chip.s-ice').click(); // Gegenschule von Feuer (Profil) → feste 30 % Boost
  await expect(page.locator('.boost-input')).toHaveValue('30');
  await expect(page.locator('.res-normal')).toHaveText('1.300');
});

test('Alte Gegner-Tabelle wird übernommen (nur echte Abweichungen als Korrektur)', async ({ page }) => {
  const table = { mob: { fire: { fire: 20, ice: -30, life: 25 } } };
  await open(page, { storage: { w1s_settings: { enemyTable: table } } });
  await page.locator('.base-input').fill('1000');
  await page.locator('.enemy-chip.s-fire').click();
  await expect(page.locator('.resist-input')).toHaveValue('20');
  expect(await page.evaluate(() => JSON.stringify(window.__w1s.state.settings.enemyOverrides))).toBe(JSON.stringify({ mob: { fire: { life: 25 } }, boss: {} }));
});

test('Eigener Ziffernblock: ersetzt die Systemtastatur, tippt live, Komma nur bei Prozent, Weiter/Fertig', async ({ page }) => {
  await open(page, { storage: { w1s_settings: { numpad: 'on' } } });
  await expect(page.locator('.hp-input')).toHaveAttribute('inputmode', 'none');
  await page.locator('.base-input').click();
  await expect(page.locator('.numpad')).toBeVisible();
  for (const k of ['1', '0', '0', '0']) await page.locator('.np-key', { hasText: new RegExp(`^${k}$`) }).click();
  await expect(page.locator('.base-input')).toHaveValue('1000');
  await expect(page.locator('.np-comma')).toBeDisabled();
  await page.locator('.np-next').click();
  await expect(page.locator('.hp-input')).toBeFocused();
  for (const k of ['4', '5', '0', '0']) await page.locator('.np-key', { hasText: new RegExp(`^${k}$`) }).click();
  await page.locator('.np-back').click();
  await expect(page.locator('.hp-input')).toHaveValue('450');
  await expect(page.locator('.result')).toBeVisible();
  await expect(page.locator('.res-verdict')).toContainText('Reicht sicher');
  await page.locator('.resist-input').click();
  await expect(page.locator('.np-comma')).toBeEnabled();
  await page.locator('.np-done').click();
  await expect(page.locator('.numpad')).toHaveCount(0);
});

test('Ziffernblock „Auto“ bleibt auf dem iPhone aus', async ({ page }) => {
  await open(page);
  await expect(page.locator('.hp-input')).toHaveAttribute('inputmode', 'numeric');
  await page.locator('.hp-input').click();
  await expect(page.locator('.numpad')).toHaveCount(0);
});

test('Kartendaten: Prisma-Karte, Pierce-Karte und mehrfache Charms wirken im Rechner', async ({ page }) => {
  await open(page, { cards: { cards: [
    { id: 'Spell:Test Bolt', en: 'Test Bolt', kind: 'damage', school: 'death', pips: 4, min: 1000, max: 1000, source: 'spell' },
    { id: 'Spell:Deathspear', en: 'Deathspear', kind: 'pierce', school: 'death', pct: 30, source: 'spell' },
    { id: 'Spell:Death Prism', en: 'Death Prism', kind: 'prism', from: 'death', to: 'life', school: 'any', source: 'spell' },
    { id: 'Spell:Deplete Strength', en: 'Deplete Strength', kind: 'weakness', school: 'any', pct: -15, count: 3, source: 'spell' },
  ] } });
  await pickCard(page, 'test bolt');
  await page.locator('.enemy-chip.s-death').click();
  await page.locator('.rank-plus').click(); // Rang 4 → 30 % Resist
  await expect(page.locator('.res-normal')).toHaveText('700');
  await addModCard(page, 'blade', 'deathspear');
  await expect(page.locator('.res-normal')).toHaveText('1.000'); // Pierce 30 hebt Resist 30 auf
  await addModCard(page, 'blade', 'death prism');
  await expect(page.locator('.boost-input')).toHaveValue('30');
  await expect(page.locator('.res-normal')).toHaveText('1.300');
  await addModCard(page, 'weakness', 'deplete');
  await expect(page.locator('.mod-item.k-weakness')).toHaveCount(3);
});

test('DoT-Zauber: Urteil gilt für den Initialschaden, darunter „mit DoT reicht es“', async ({ page }) => {
  await open(page);
  await pickCard(page, 'feuerdrache'); // 240–280 + 300 über 3 Runden
  await expect(page.locator('.res-dottotal')).toHaveText('Gesamt mit DoT 540 – 580 · Krit 1.080 – 1.160'); // auch ohne HP
  await page.locator('.hp-input').fill('600'); // initial höchstens 280 (Krit 560) → reicht nicht
  await expect(page.locator('.result')).toHaveClass(/v-no/);
  await expect(page.locator('.res-dotverdict')).toHaveText('Mit DoT reicht es nur mit Krit (nach 3 Runden)');
  await page.locator('.hp-input').fill('530'); // 240 + 300 = 540 ≥ 530
  await expect(page.locator('.result')).not.toHaveClass(/v-sure/);
  await expect(page.locator('.res-dotverdict')).toHaveText('Mit DoT reicht es sicher (nach 3 Runden)');
  await page.locator('.hp-input').fill('2000');
  await expect(page.locator('.res-dotverdict')).toContainText('Auch mit DoT fehlen');
});

test('Absoluter Resist: aus dem Rechner in die Einstellungen, alter Wert wird übernommen', async ({ page }) => {
  await open(page, { storage: { w1s_combat: { baseMin: '1000', flatResist: '50' } } });
  await expect(page.locator('.flat-input')).toHaveCount(0);
  await expect(page.locator('.res-normal')).toHaveText('950');
  await openSettings(page, 'enemy');
  await expect(page.locator('.abs-resist')).toHaveValue('50');
  await page.locator('.abs-resist').fill('0');
  await page.locator('.back-btn').click();
  await expect(page.locator('.res-normal')).toHaveText('1.000');
});

test('Schnellwerte wirken in der Reihenfolge, in der sie getippt werden', async ({ page }) => {
  await open(page);
  await page.locator('.base-input').fill('1000');
  await quick(page, 'blade', 35);
  await quick(page, 'weakness', 25);
  await quick(page, 'blade', 40);
  await expect(page.locator('.res-normal')).toHaveText('1.416'); // 1350 → 1012 → 1416
  await page.locator('.reset-link').click();
  await page.locator('.base-input').fill('1000');
  await quick(page, 'blade', 40);
  await quick(page, 'weakness', 25);
  await quick(page, 'blade', 35);
  await expect(page.locator('.res-normal')).toHaveText('1.417'); // 1400 → 1050 → 1417
});

test('Kartenauswahl öffnet mit der Liste, ohne Fokus im Suchfeld', async ({ page }) => {
  await open(page);
  await page.locator('.seg button', { hasText: 'Karte' }).click();
  await page.locator('.card-btn').click();
  await expect(page.locator('.pick').first()).toBeVisible();
  await expect(page.locator('.picker-search input')).not.toBeFocused();
});

test('Kartenauswahl bleibt bei einem Tipp daneben offen, Suchtext bleibt', async ({ page }) => {
  await open(page);
  await page.locator('.seg button', { hasText: 'Karte' }).click();
  await page.locator('.card-btn').click();
  await page.locator('.picker-search input').fill('xy');
  await page.locator('.sheet-bg').click({ position: { x: 5, y: 5 } });
  await expect(page.locator('.picker-search input')).not.toBeFocused();
  await expect(page.locator('.picker-search input')).toHaveValue('xy');
});

test('Angewendete Werte: Liste in Rechenreihenfolge, Schwäche per Ziehen nach vorn', async ({ page }) => {
  await open(page);
  await page.locator('.base-input').fill('335');
  await quick(page, 'blade', 35);
  await quick(page, 'trap', 40);
  await quick(page, 'weakness', 25);
  // getippt: +35, +40, −25 → 335 ×1,35 = 452 ×1,4 = 632 ×0,75 = 474
  await expect(page.locator('.res-normal')).toHaveText('474');
  await expect(page.locator('.mod-item .mod-pct')).toHaveText(['+35 %', '+40 %', '-25 %']);
  await expect(page.locator('.mod-list.teach')).toHaveCount(1);
  // Schwäche ganz nach oben ziehen
  const grip = page.locator('.mod-item').nth(2).locator('.mod-grip');
  const first = await page.locator('.mod-item').first().boundingBox();
  const g = await grip.boundingBox();
  await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
  await page.mouse.down();
  await page.mouse.move(g.x + g.width / 2, first.y + 4, { steps: 8 });
  await page.mouse.up();
  await expect(page.locator('.mod-item .mod-pct')).toHaveText(['-25 %', '+35 %', '+40 %']);
  // 335 ×0,75 = 251 ×1,35 = 338 ×1,4 = 473
  await expect(page.locator('.res-normal')).toHaveText('473');
  await expect(page.locator('.mod-list.teach')).toHaveCount(0); // Griffe wippen nur bis zum ersten Umsortieren
  // Großer Entfernen-Knopf
  const del = await page.locator('.mod-del').first().boundingBox();
  expect(del.width).toBeGreaterThanOrEqual(40); expect(del.height).toBeGreaterThanOrEqual(30);
  // Reihenfolge überlebt das Neuladen
  await page.waitForTimeout(600);
  await page.reload();
  await expect(page.locator('.mod-item .mod-pct')).toHaveText(['-25 %', '+35 %', '+40 %']);
});

test('Pierce durchsticht einen Minus-Schnellwert (Schild), Schwäche nicht', async ({ page }) => {
  await open(page);
  await openSettings(page, 'profile');
  await page.locator('.pierce-fire').fill('1');
  await page.locator('.pierce-fire').blur();
  await page.locator('.back-btn').click();
  await page.locator('.base-input').fill('1000');
  await quick(page, 'shield', 50);
  const row = page.locator('.mod-item').first();
  await expect(row).toHaveClass(/pierced/);
  await expect(row.locator('.pierced-pct')).toContainText('−49 %');
  await expect(row.locator('.pierce-chip')).toBeVisible();
  await expect(row.locator('.mod-kind')).toContainText('Schild');
  await expect(page.locator('.res-normal')).toHaveText('510');
  await row.locator('.mod-kind').click();
  await expect(row.locator('.mod-kind')).toContainText('Schwäche');
  await expect(row.locator('.pierce-chip')).toHaveCount(0);
  await expect(page.locator('.res-normal')).toHaveText('500');
});

test('nirgends Text markierbar außer in Eingabefeldern', async ({ page }) => {
  await open(page);
  await page.locator('.base-input').fill('1000');
  await quick(page, 'blade', 35);
  const sel = (s) => page.locator(s).first().evaluate((el) => getComputedStyle(el).webkitUserSelect || getComputedStyle(el).userSelect);
  for (const s of ['.appbar', '.mod-item', '.mod-grip', '.result', '.qv']) expect(await sel(s), s).toBe('none');
  expect(await sel('.base-input')).toBe('text');
  // langes Drücken mit der Maus über Text markiert nichts
  const box = await page.locator('.result').boundingBox();
  await page.mouse.move(box.x + 5, box.y + 10); await page.mouse.down();
  await page.mouse.move(box.x + box.width - 5, box.y + box.height - 10, { steps: 5 }); await page.mouse.up();
  expect(await page.evaluate(() => String(getSelection()))).toBe('');
});

test('Rüstung: erst auf Wunsch, dann im Urteil und Ergebnis', async ({ page }) => {
  await open(page);
  await expect(page.locator('.t-armor')).toHaveCount(0);
  await page.locator('.base-input').fill('417');
  await page.locator('.hp-input').fill('20');
  await expect(page.locator('.res-verdict')).toContainText('Reicht sicher');
  await page.locator('.armor-toggle').click();
  await expect(page.locator('.armor-input')).toBeFocused();
  await page.locator('.armor-input').fill('400');
  await expect(page.locator('.res-armor')).toContainText('Rüstung weg · aufs Leben 17 · Krit 434');
  await expect(page.locator('.res-verdict')).toContainText('Nur mit Krit');
  await page.locator('.armor-input').fill('500');
  await expect(page.locator('.res-armor')).toContainText('Rest 83');
  await page.locator('.armor-x').click();
  await expect(page.locator('.t-armor')).toHaveCount(0);
  await expect(page.locator('.res-armor')).toHaveCount(0);
  await expect(page.locator('.res-verdict')).toContainText('Reicht sicher');
});
