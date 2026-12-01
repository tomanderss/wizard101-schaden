import { test, expect } from '@playwright/test';
import { bookmarklet } from '../../js/wikiexport.js';
import { readFileSync } from 'node:fs';
import { buildCards } from '../../js/wikiparse.js';

// Das Lesezeichen gegen ein NACHGEBAUTES Wiki (page.route, kein Netz), das sich
// wie das echte verhält: keine api.php, Quelltext gesperrt, nur normale Seiten.
// Auswahl nach Schule (Category:<Schule> Spells) oder Namen, eine Seite nach der
// anderen, bei HTTP 403 sofort aufhören.
const code = decodeURIComponent(bookmarklet().slice('javascript:'.length));

function spellHtml(school, dmg, pips = 3) {
  return `<html><body><div id="mw-content-text"><table class="infobox"><tr><th>School</th><td><img alt="(Icon) ${school}.png" src="x.png"></td></tr><tr><th>Pip Cost</th><td>${pips}</td></tr><tr><th>Description</th><td>Deals ${dmg} <img alt="(Icon) ${school}.png"> Damage</td></tr></table><script>ads()</script></div></body></html>`;
}

async function fakeWiki(page, { blockAfter = Infinity, renderOk = true } = {}) {
  const fire = Array.from({ length: 75 }, (_, i) => `Spell:Feuer ${i}`);
  const hits = { pages: 0, lists: 0, block: { after: blockAfter } };
  await page.route('https://wiki.wizard101central.com/**', async (route) => {
    const url = new URL(route.request().url());
    const title = (url.searchParams.get('title') || '').replace(/_/g, ' ');
    const pageFetch = () => { hits.pages++; return hits.pages > hits.block.after; };
    if (url.pathname === '/wiki/index.php' && title === 'Category:Fire Spells') {
      hits.lists++;
      const from = Number(url.searchParams.get('pagefrom') || 0);
      const chunk = fire.slice(from, from + 50).map((t) => `<li><a href="/wiki/${t}" title="${t}">${t}</a></li>`).join('');
      const next = from + 50 < fire.length ? `<a href="/wiki/index.php?title=Category:Fire_Spells&amp;pagefrom=${from + 50}">next page</a>` : '';
      return route.fulfill({ contentType: 'text/html', body: `<html><body><div id="mw-subcategories"></div><div id="mw-pages"><ul>${chunk}</ul>${next}</div></body></html>` });
    }
    if (url.pathname === '/wiki/index.php' && title === 'Category:Storm Spells') {
      return route.fulfill({ contentType: 'text/html', body: '<html><body><div id="mw-subcategories"><a href="/wiki/index.php?title=Category:Storm_Treasure_Cards" title="Category:Storm Treasure Cards">TC</a></div><div id="mw-pages"></div></body></html>' });
    }
    if (url.pathname === '/wiki/index.php' && title === 'Category:Storm Treasure Cards') {
      return route.fulfill({ contentType: 'text/html', body: '<html><body><div id="mw-pages"><a href="/wiki/Spell:Hai" title="Spell:Sturmhai (Treasure Card)">x</a></div></body></html>' });
    }
    if (url.pathname === '/wiki/index.php' && url.searchParams.get('action') === 'render' && title.startsWith('Spell:')) {
      if (!renderOk) return route.fulfill({ status: 403, body: 'Forbidden' });
      if (pageFetch()) return route.fulfill({ status: 403, body: 'Forbidden' });
      return route.fulfill({ contentType: 'text/html', body: spellHtml(/Hai|Sturm/.test(title) ? 'Storm' : 'Fire', 400) });
    }
    if (url.pathname.startsWith('/wiki/Spell:')) {
      if (pageFetch()) return route.fulfill({ status: 403, body: 'Forbidden' });
      return route.fulfill({ contentType: 'text/html', body: spellHtml('Fire', 500, 4) });
    }
    if (url.pathname.endsWith('api.php')) return route.fulfill({ status: 404, body: 'nope' });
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

test('Schule wählen: holt nur deren Zauber (mit Blättern), Datei lässt sich auswerten', async ({ page }) => {
  await fakeWiki(page);
  await start(page);
  await page.getByLabel('Feuer (Fire)').check();
  await page.getByRole('button', { name: 'Starten' }).click();
  const data = await download(page);
  expect(data.kind).toBe('w101-wiki-export');
  expect(data.pages).toHaveLength(75);
  expect(data.samples.length).toBeGreaterThan(0);
  const { cards } = buildCards(data);
  expect(cards).toHaveLength(75);
  expect([cards[0].min, cards[0].school, cards[0].pips]).toEqual([400, 'fire', 3]);
});

test('Unterkategorien (z. B. Schatzkarten) und einzelne Namen', async ({ page }) => {
  await fakeWiki(page);
  await start(page);
  await page.getByLabel('Sturm (Storm)').check();
  await page.locator('#w101x-box textarea').fill('Fire Dragon');
  await page.getByRole('button', { name: 'Starten' }).click();
  const data = await download(page);
  expect(data.pages.map((p) => p.title).sort()).toEqual(['Spell:Fire Dragon', 'Spell:Sturmhai (Treasure Card)']);
});

test('HTTP 403: hört SOFORT auf (keine Wiederholungen) und macht später weiter', async ({ page }) => {
  const hits = await fakeWiki(page, { blockAfter: 10 });
  await start(page);
  await page.getByLabel('Feuer (Fire)').check();
  await page.getByRole('button', { name: 'Starten' }).click();
  await expect(page.getByText(/Das Wiki sperrt gerade/)).toBeVisible();
  expect(hits.pages).toBe(11);
  hits.block.after = Infinity;
  await page.reload();
  await start(page);
  await page.getByRole('button', { name: /Weitermachen \(65 Seiten offen\)/ }).click();
  const data = await download(page);
  expect(data.pages).toHaveLength(75);
  expect(hits.lists).toBe(2);
});

test('Gesperrtes action=render: wechselt einmal auf die normale Seite', async ({ page }) => {
  await fakeWiki(page, { renderOk: false });
  await start(page);
  await page.locator('#w101x-box textarea').fill('Storm Shark\nMeteor');
  await page.getByRole('button', { name: 'Starten' }).click();
  const data = await download(page);
  expect(data.pages).toHaveLength(2);
  expect(data.pages[0].content).toContain('Deals 500 Fire Damage');
});

test('Teilen scheitert (Chrome auf dem iPhone): verständlicher Hinweis, Download bleibt', async ({ page }) => {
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
  await expect(page.getByRole('button', { name: 'Herunterladen' })).toBeVisible();
});

test('falsche Seite: Hinweis statt Export', async ({ page }) => {
  await page.route('https://example.org/**', (r) => r.fulfill({ contentType: 'text/html', body: '<html><body>x</body></html>' }));
  await page.goto('https://example.org/');
  let msg = '';
  page.on('dialog', (d) => { msg = d.message(); d.accept(); });
  await page.evaluate((c) => new Function(c)(), code);
  await expect.poll(() => msg).toContain('wiki.wizard101central.com');
});
