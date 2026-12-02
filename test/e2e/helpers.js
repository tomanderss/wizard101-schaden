// Gemeinsame Helfer: feste Kartendaten statt data/cards.json, damit die Tests
// nicht vom jeweiligen Datenstand abhängen.
export const FIXTURE = {
  v: 1, source: 'test', cards: [
    { id: 'Spell:Fire Dragon', en: 'Fire Dragon', de: 'Feuerdrache', kind: 'damage', school: 'fire', pips: 7, min: 240, max: 280, dot: { total: 300, rounds: 3 }, source: 'spell' },
    { id: 'Spell:Storm Shark', en: 'Storm Shark', kind: 'damage', school: 'storm', pips: 3, min: 335, max: 335, source: 'spell' },
    { id: 'Spell:Tempest', en: 'Tempest', kind: 'damage', school: 'storm', pips: 'X', min: 100, max: 100, perPip: true, source: 'spell' },
    { id: 'Spell:Fireblade', en: 'Fireblade', de: 'Feuerklinge', kind: 'blade', school: 'fire', pct: 35, source: 'spell' },
    { id: 'Spell:Feint', en: 'Feint', kind: 'trap', school: 'any', pct: 70, source: 'spell' },
    { id: 'Spell:Storm Blade', en: 'Stormblade', kind: 'blade', school: 'storm', pct: 6, source: 'spell' },
    { id: 'Spell:Tower Shield', en: 'Tower Shield', kind: 'shield', school: 'any', pct: -50, source: 'spell' },
    { id: 'Spell:Strong', en: 'Strong', kind: 'enchant', school: 'any', flat: 100, source: 'spell' },
  ],
};

export async function open(page, { cards = FIXTURE, storage = {} } = {}) {
  await page.route('**/data/cards.json', (r) => r.fulfill({ json: cards }));
  await page.addInitScript((s) => {
    if (sessionStorage.getItem('__seeded')) return;
    sessionStorage.setItem('__seeded', '1');
    localStorage.clear();
    localStorage.setItem('w1s_seen_version', JSON.stringify('999'));
    for (const [k, v] of Object.entries(s)) localStorage.setItem(k, JSON.stringify(v));
  }, storage);
  await page.goto('/');
  await page.waitForFunction(() => window.__w1s && window.__w1s.state.ready);
}

export async function pickCard(page, query) {
  await page.locator('.seg button', { hasText: 'Karte' }).click();
  await page.locator('.card-btn').click();
  await page.locator('.picker-search input').fill(query);
  await page.locator('.pick').first().click();
}

const NEG = ['shield', 'weakness'];
/** Schnell-Multiplikator: Richtung wählen, gängige Werte direkt, sonst „Weitere Werte“. */
export async function quick(page, kind, pct) {
  await page.locator(NEG.includes(kind) ? '.pol-minus' : '.pol-plus').click();
  const main = page.locator('.quick-main .qv', { hasText: new RegExp(`^[+−]${pct}$`) });
  if (await main.count()) { await main.click(); return; }
  const more = page.locator('.quick-more');
  if (!(await more.evaluate((d) => d.open))) await more.locator('summary').click();
  await page.locator('.quick-grid .qv', { hasText: new RegExp(`^[+−]${pct}$`) }).click();
}

/** Multiplikator aus den Kartendaten. */
export async function addModCard(page, kind, query) {
  await page.locator(NEG.includes(kind) ? '.pol-minus' : '.pol-plus').click();
  const more = page.locator('.quick-more');
  if (!(await more.evaluate((d) => d.open))) await more.locator('summary').click();
  await page.locator('.from-cards').click();
  await page.locator('.picker-search input').fill(query);
  await page.locator('.pick').first().click();
}

/** Resist bzw. Boost setzen (Kachel in der Kampfwerte-Zeile). */
export async function setResist(page, pct, mode = 'resist') {
  const now = (await page.locator('.res-mode').textContent()).trim().startsWith('Boost') ? 'boost' : 'resist';
  if (now !== mode) await page.locator('.res-mode').click();
  await page.locator('.resist-input').fill(String(pct));
}

export async function openSettings(page, tab) {
  await page.locator('.settings-btn').click();
  await page.locator(`.tab-${tab}`).click();
}
