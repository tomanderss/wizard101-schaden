import { test, expect } from '@playwright/test';
import { bookmarklet } from '../../js/wikiexport.js';
import { readFileSync } from 'node:fs';
import { buildCards } from '../../js/wikiparse.js';

// Lesezeichen v3 gegen ein NACHGEBAUTES Wiki (page.route, kein Netz), dessen
// Seiten dem echten Auszug nachempfunden sind: Kartenliste aus
// „Spell:<Schule> School Spells“, je Karte die Infobox.
const code = decodeURIComponent(bookmarklet().slice('javascript:'.length));

const infobox = (name, school, pips, type, desc, extra = '') => `<html><body><div id="mw-content-text"><table class="infobox"><tbody>
<tr class="infobox-header"><td colspan="2">${name}</td></tr>
<tr class="infobox-header"><td colspan="2"><b>Spell Information</b></td></tr>
<tr><td><b>School</b></td><td><img alt="(Icon) ${school}.png"></td></tr>
<tr><td><b>Pip Cost</b></td><td>${pips} <img alt="(Icon) Pip.png"></td></tr>
<tr><td><b>Accuracy</b></td><td>85% <img alt="(Icon) Accuracy.png"></td></tr>
<tr><td><b>Type</b></td><td>${type}</td></tr>
<tr class="infobox-header"><td colspan="2"><b>Spell Description</b></td></tr>
<tr><td colspan="2">${desc}</td></tr></tbody></table>${extra}<script>ads()</script></div></body></html>`;

const SPELLS = {
  'Dark Sprite': infobox('Dark Sprite', 'Death', 1, 'Damage Spell', 'Deals 65-105 <img alt="(Icon) Death.png"> Damage'),
  'Skeletal Dragon': infobox('Skeletal Dragon', 'Death', 8, 'Damage Spell', 'Deals 170 <img alt="(Icon) Death.png"> Damage and 780 <img alt="(Icon) Death.png"> Damage over 3 Rounds'),
  'Deadzone': infobox('Deadzone', 'Death', 2, 'Global Spell', 'Applies a +25% <img alt="(Icon) Death.png"> Damage Global'),
  'Death Shield': infobox('Death Shield', 'Death', 0, 'Ward Spell', 'Applies a -80% <img alt="(Icon) Death.png"> Damage Ward'),
  'Pacify': infobox('Pacify', 'Death', 2, 'Manipulation Spell', 'Pacifies caster for 1 Round'),
  'A Perfect Blade!': infobox('A Perfect Blade!', 'Storm', 0, 'Charm Spell', 'Applies a +35% Storm Blade', 'This Spell cannot be trained. This Spell is cast by Creatures and Polymorphs.'),
};
const listPage = () => `<html><body><div id="mw-content-text"><table><tr><th>Spell</th><th>Level</th></tr>${Object.keys(SPELLS).map((n) => `<tr><td><a href="/wiki/Spell:${n}" title="Spell:${n}">${n}</a></td><td>1</td></tr>`).join('')}<tr><td><a href="/wiki/Spell:dark sprite" title="Spell:dark sprite">dup</a></td><td>1</td></tr><tr><td>x</td><td><a title="Spell:Detonate" href="#">Detonate</a></td></tr></table></div></body></html>`;

async function fakeWiki(page, { blockAfter = Infinity, renderOk = true } = {}) {
  const hits = { cards: 0, lists: 0, block: { after: blockAfter } };
  await page.route('https://wiki.wizard101central.com/**', async (route) => {
    const url = new URL(route.request().url());
    const raw = url.pathname.startsWith('/wiki/Spell:') ? decodeURIComponent(url.pathname.slice(6)) : (url.searchParams.get('title') || '');
    const title = raw.replace(/_/g, ' ');
    if (url.pathname === '/wiki/index.php' && url.searchParams.get('action') === 'render' && !renderOk) return route.fulfill({ status: 403, body: 'Forbidden' });
    if (title === 'Spell:Death School Spells') { hits.lists++; return route.fulfill({ contentType: 'text/html', body: listPage() }); }
    if (title === 'Spell:Ice School Spells') return route.fulfill({ status: 404, body: 'no' });
    if (title.startsWith('Spell:')) {
      hits.cards++;
      if (hits.cards > hits.block.after) return route.fulfill({ status: 403, body: 'Forbidden' });
      const html = SPELLS[title.slice(6)] || infobox(title.slice(6), 'Fire', 4, 'Damage Spell', 'Deals 500 Fire Damage');
      return route.fulfill({ contentType: 'text/html', body: html });
    }
    return route.fulfill({ contentType: 'text/html', body: '<html><body><a href="/wiki/index.php?title=Special:UserLogin">Log in</a></body></html>' });
  });
  await page.goto('https://wiki.wizard101central.com/wiki/Main_Page');
  return hits;
}

const start = (page) => page.evaluate((c) => { window.__w101xPause = 0; navigator.canShare = undefined; new Function(c)(); }, code);
async function download(page) {
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Herunterladen' }).click({ timeout: 60000 });
  return JSON.parse(readFileSync(await (await dl).path(), 'utf8'));
}

test('Schule Tod: nur die Infobox-Felder relevanter Spielerkarten, keine Übersichtsseite, keine Dubletten', async ({ page }) => {
  const hits = await fakeWiki(page);
  await start(page);
  await page.getByLabel('Tod (Death)').check();
  await page.getByRole('button', { name: 'Starten' }).click();
  const data = await download(page);
  expect(hits.lists).toBe(1);
  const titles = data.pages.map((p) => p.title).sort();
  expect(titles).toEqual(['Spell:Dark Sprite', 'Spell:Deadzone', 'Spell:Death Shield', 'Spell:Skeletal Dragon']);
  const sprite = data.pages.find((p) => p.title === 'Spell:Dark Sprite');
  expect(sprite).toMatchObject({ format: 'fields', name: 'Dark Sprite', school: 'Death', type: 'Damage Spell', description: 'Deals 65-105 Death Damage' });
  expect(sprite.pips).toMatch(/^1/);
  expect(JSON.stringify(data)).not.toContain('<');
  const { cards } = buildCards(data);
  const by = Object.fromEntries(cards.map((c) => [c.en, c]));
  expect([by['Dark Sprite'].min, by['Dark Sprite'].max, by['Dark Sprite'].school, by['Dark Sprite'].pips]).toEqual([65, 105, 'death', 1]);
  expect(by['Skeletal Dragon'].dot).toEqual({ total: 780, rounds: 3 });
  expect([by.Deadzone.kind, by.Deadzone.pct]).toEqual(['global', 25]);
  expect([by['Death Shield'].kind, by['Death Shield'].pct]).toEqual(['shield', -80]);
});

test('alter Zwischenspeicher wird beim ersten Start geleert', async ({ page }) => {
  await fakeWiki(page);
  await page.evaluate(() => new Promise((res) => {
    localStorage.setItem('w101x_state2', '{"titles":["Spell:Alt"]}');
    const r = indexedDB.open('w101x', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('p', { keyPath: 'title' });
    r.onsuccess = () => { const t = r.result.transaction('p', 'readwrite'); t.objectStore('p').put({ title: 'Spell:Alt', format: 'text', content: 'x' }); t.oncomplete = () => { r.result.close(); res(); }; };
  }));
  await start(page);
  await expect(page.getByText('W101-Export')).toBeVisible();
  await expect(page.getByText(/Bereits geladen/)).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('w101x_state2'))).toBeNull();
});

test('HTTP 403: hört sofort auf und macht später weiter', async ({ page }) => {
  const hits = await fakeWiki(page, { blockAfter: 2 });
  await start(page);
  await page.getByLabel('Tod (Death)').check();
  await page.getByRole('button', { name: 'Starten' }).click();
  await expect(page.getByText(/Das Wiki sperrt gerade/)).toBeVisible();
  expect(hits.cards).toBe(3);
  hits.block.after = Infinity;
  await page.reload();
  await start(page);
  await page.getByRole('button', { name: /Weitermachen \(4 Karten offen\)/ }).click();
  const data = await download(page);
  expect(data.pages).toHaveLength(4);
  expect(hits.lists).toBe(1);
});

test('einzelne Namen + Schule ohne Kartenliste: Hinweis', async ({ page }) => {
  await fakeWiki(page, { renderOk: false });
  await start(page);
  await page.getByLabel('Eis (Ice)').check();
  await page.locator('#w101x-box textarea').fill('Fire Dragon');
  await page.getByRole('button', { name: 'Starten' }).click();
  await expect(page.getByText(/Keine Kartenliste gefunden für: Ice/)).toBeVisible();
  const data = await download(page);
  expect(data.pages.map((p) => p.title)).toEqual(['Spell:Fire Dragon']);
});

test('Teilen scheitert: verständlicher Hinweis, Download bleibt', async ({ page }) => {
  await fakeWiki(page);
  await page.evaluate((c) => {
    window.__w101xPause = 0;
    navigator.canShare = () => true;
    navigator.share = () => Promise.reject(Object.assign(new Error('NotAllowed'), { name: 'NotAllowedError' }));
    new Function(c)();
  }, code);
  await page.locator('#w101x-box textarea').fill('Fire Dragon');
  await page.getByRole('button', { name: 'Starten' }).click();
  await page.getByRole('button', { name: 'Teilen / In Dateien sichern' }).click();
  await expect(page.getByText(/Teilen ging nicht/)).toBeVisible();
});

test('falsche Seite: Hinweis statt Export', async ({ page }) => {
  await page.route('https://example.org/**', (r) => r.fulfill({ contentType: 'text/html', body: '<html><body>x</body></html>' }));
  await page.goto('https://example.org/');
  let msg = '';
  page.on('dialog', (d) => { msg = d.message(); d.accept(); });
  await page.evaluate((c) => new Function(c)(), code);
  await expect.poll(() => msg).toContain('wiki.wizard101central.com');
});
