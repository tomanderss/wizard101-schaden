import { test, expect } from '@playwright/test';
import { bookmarklet } from '../../js/wikiexport.js';
import { readFileSync } from 'node:fs';

// Das Lesezeichen gegen ein NACHGEBAUTES Wiki (page.route, kein Netz): die
// API liegt — wie bei vielen MediaWikis — NICHT unter /wiki/api.php, sondern
// wird über wgScriptPath gefunden.
const SPELLS = Array.from({ length: 70 }, (_, i) => ({ title: `Spell:Test ${i}`, content: `{{SpellInfobox\n|school = Fire\n|description = Deals ${100 + i} Fire Damage\n}}` }));

async function fakeWiki(page, { scriptPath = '', namespaces = { 0: { id: 0, '*': '' }, 500: { id: 500, '*': 'Spell' }, 501: { id: 501, '*': 'Spell talk' } } } = {}) {
  await page.route('https://wiki.wizard101central.com/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === `${scriptPath}/api.php`) {
      const q = url.searchParams;
      if (q.get('meta') === 'siteinfo') return route.fulfill({ json: { query: { namespaces } } });
      const from = Number(q.get('gapcontinue') || q.get('gcmcontinue') || 0);
      const slice = SPELLS.slice(from, from + 50);
      const pages = Object.fromEntries(slice.map((p, i) => [i, { title: p.title, ns: 500, revisions: [{ slots: { main: { '*': p.content } } }] }]));
      const body = { query: { pages } };
      if (from + 50 < SPELLS.length) body.continue = q.get('generator') === 'allpages' ? { gapcontinue: String(from + 50), continue: 'gapcontinue||' } : { gcmcontinue: String(from + 50), continue: 'gcmcontinue||' };
      return route.fulfill({ json: body });
    }
    if (url.pathname.endsWith('api.php')) return route.fulfill({ status: 404, body: 'not found' });
    return route.fulfill({ contentType: 'text/html', body: `<html><head><script>window.RLCONF={wgScriptPath:${JSON.stringify(scriptPath)}};</script></head><body><h1>Wiki</h1></body></html>` });
  });
  await page.goto('https://wiki.wizard101central.com/wiki/Wizard101_Wiki');
}

async function runBookmarklet(page) {
  const code = decodeURIComponent(bookmarklet().slice('javascript:'.length));
  await page.evaluate((c) => { navigator.canShare = undefined; window.__w101xBackoff = 20; new Function(c)(); }, code);
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Herunterladen' }).click({ timeout: 60000 });
  const d = await dl;
  return JSON.parse(readFileSync(await d.path(), 'utf8'));
}

test('Export findet die API über wgScriptPath und liest alle Seiten (mit Fortsetzung)', async ({ page }) => {
  await fakeWiki(page, { scriptPath: '' });
  const data = await runBookmarklet(page);
  expect(data.kind).toBe('w101-wiki-export');
  expect(data.pages).toHaveLength(70);
  expect(data.api).toBe('/api.php');
  await expect(page.getByText(/Fertig: 70 Seiten/)).toBeVisible();
});

test('Export mit /w/-Pfad und ohne eigenen Namensraum (Kategorie-Weg)', async ({ page }) => {
  await fakeWiki(page, { scriptPath: '/w', namespaces: { 0: { id: 0, '*': '' }, 14: { id: 14, '*': 'Category' } } });
  const data = await runBookmarklet(page);
  expect(data.pages).toHaveLength(70);
  expect(data.api).toBe('/w/api.php');
});

test('Fehler zeigt die Ursache zum Abfotografieren', async ({ page }) => {
  await page.route('https://wiki.wizard101central.com/**', (route) => {
    const u = new URL(route.request().url());
    if (u.pathname.endsWith('api.php')) return route.fulfill({ status: 403, contentType: 'text/html', body: '<html>Just a moment...</html>' });
    return route.fulfill({ contentType: 'text/html', body: '<html><body>Wiki</body></html>' });
  });
  await page.goto('https://wiki.wizard101central.com/wiki/Wizard101_Wiki');
  const code = decodeURIComponent(bookmarklet().slice('javascript:'.length));
  await page.evaluate((c) => { window.__w101xBackoff = 20; new Function(c)(); }, code);
  await expect(page.getByText(/Export unterbrochen: keine Zaubertitel/)).toBeVisible();
  await expect(page.getByText(/HTTP 403/)).toBeVisible();
});

// Wie beim echten Wiki (Screenshot des Nutzers: /w/api.php → HTTP 404): keine API.
async function fakeHtmlWiki(page, { exportWorks = true, contentDown = null } = {}) {
  const all = Array.from({ length: 95 }, (_, i) => `Spell:Html ${i}`);
  const posted = [];
  const listed = [];
  await page.route('https://wiki.wizard101central.com/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.pathname.endsWith('api.php')) return route.fulfill({ status: 404, body: 'nope' });
    if (url.pathname === '/wiki/index.php') {
      const title = url.searchParams.get('title');
      if (title === 'Special:AllPages') {
        const ns = url.searchParams.get('namespace');
        if (ns) listed.push(ns);
        const opts = '<select name="namespace"><option value="0">(Main)</option><option value="500">Spell</option><option value="501">Spell talk</option></select>';
        if (ns !== '500') return route.fulfill({ contentType: 'text/html', body: `<html><body>${opts}</body></html>` });
        const from = Number(url.searchParams.get('from') || 0);
        const chunk = all.slice(from, from + 60).map((t) => `<li><a href="/wiki/${encodeURIComponent(t)}" title="${t}">${t}</a></li>`).join('');
        const next = from + 60 < all.length ? `<div class="mw-allpages-nav"><a href="/wiki/index.php?title=Special:AllPages&amp;namespace=500&amp;from=${from + 60}">Next page (Spell:X)</a></div>` : '';
        return route.fulfill({ contentType: 'text/html', body: `<html><body>${opts}<div id="mw-content-text"><ul>${chunk}</ul>${next}<a href="/wiki/Main_Page" title="Main Page">x</a></div></body></html>` });
      }
      if (contentDown && contentDown.down && (title === 'Special:Export' || url.searchParams.get('action') === 'raw')) return route.fulfill({ status: 503, body: 'busy' });
      if (title === 'Special:Export' && req.method() === 'POST') {
        if (!exportWorks) return route.fulfill({ status: 404, body: 'no export' });
        const titles = new URLSearchParams(req.postData()).get('pages').split('\n');
        posted.push(titles.length);
        const xml = `<mediawiki>${titles.map((t) => `<page><title>${t}</title><ns>500</ns><revision><text>{{SpellInfobox\n|school = Fire\n|description = Deals 100 Fire Damage &amp; more\n}}</text></revision></page>`).join('')}</mediawiki>`;
        return route.fulfill({ contentType: 'application/xml', body: xml });
      }
      if (url.searchParams.get('action') === 'raw') return route.fulfill({ contentType: 'text/plain', body: `{{SpellInfobox|school = Ice|description = Deals 50 Ice Damage}}` });
    }
    return route.fulfill({ contentType: 'text/html', body: '<html><body><a href="/wiki/index.php?title=Special:UserLogin">Log in</a></body></html>' });
  });
  await page.goto('https://wiki.wizard101central.com/wiki/Main_Page');
  return { posted, listed };
}

test('ohne API: Titel aus Special:AllPages (mit Blättern), Quelltext über Special:Export', async ({ page }) => {
  const { posted } = await fakeHtmlWiki(page);
  const data = await runBookmarklet(page);
  expect(data.mode).toBe('html');
  expect(data.pages).toHaveLength(95);
  expect(data.pages[0].content).toContain('Deals 100 Fire Damage & more');
  expect(posted).toEqual([2, 40, 40, 15]);
});

test('ohne API und ohne Special:Export: action=raw je Seite', async ({ page }) => {
  test.setTimeout(120000);
  await fakeHtmlWiki(page, { exportWorks: false });
  const data = await runBookmarklet(page);
  expect(data.pages).toHaveLength(95);
  expect(data.pages[0].content).toContain('Ice');
});

test('Teilen scheitert (z. B. Chrome auf dem iPhone): verständlicher Hinweis, andere Wege bleiben', async ({ page }) => {
  await fakeWiki(page, { scriptPath: '' });
  const code = decodeURIComponent(bookmarklet().slice('javascript:'.length));
  await page.evaluate((c) => {
    navigator.canShare = () => true;
    window.__w101xBackoff = 20;
    navigator.share = () => Promise.reject(Object.assign(new Error('NotAllowed'), { name: 'NotAllowedError' }));
    new Function(c)();
  }, code);
  await page.getByRole('button', { name: 'Teilen / In Dateien sichern' }).click();
  await expect(page.getByText(/Teilen ging nicht/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Herunterladen' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Als Datei öffnen (neuer Tab)' })).toBeVisible();
});

test('Abbruch mitten im Export: erneutes Antippen macht beim Zwischenstand weiter', async ({ page }) => {
  test.setTimeout(120000);
  const down = { down: true };
  const { listed } = await fakeHtmlWiki(page, { contentDown: down });
  const code = decodeURIComponent(bookmarklet().slice('javascript:'.length));
  await page.evaluate((c) => { window.__w101xBackoff = 10; new Function(c)(); }, code);
  await expect(page.getByText(/Export unterbrochen/)).toBeVisible({ timeout: 60000 });
  await expect(page.getByText(/Titel: 95/)).toBeVisible();
  const listedFirst = listed.length;
  down.down = false;
  const data = await runBookmarklet(page);
  expect(data.pages).toHaveLength(95);
  expect(listed.length).toBe(listedFirst);
  await expect(page.getByText(/mit Zwischenstand fortgesetzt/)).toBeVisible();
});

test('hängende Anfrage wird nach der Zeitgrenze abgebrochen und wiederholt', async ({ page }) => {
  let hung = 0;
  await fakeWiki(page, { scriptPath: '' });
  await page.route('https://wiki.wizard101central.com/api.php?*allpages*', async (route) => {
    if (hung++ === 0) { await new Promise((r) => setTimeout(r, 3000)); return route.abort(); }
    return route.fallback();
  });
  const code = decodeURIComponent(bookmarklet().slice('javascript:'.length));
  await page.evaluate((c) => { navigator.canShare = undefined; window.__w101xBackoff = 10; window.__w101xTimeout = 500; new Function(c)(); }, code);
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Herunterladen' }).click({ timeout: 60000 });
  expect(JSON.parse(readFileSync(await (await dl).path(), 'utf8')).pages).toHaveLength(70);
});

test('Quelltext gesperrt (HTTP 403 wie beim echten Wiki): liest die normalen Seiten, Icons als Wort', async ({ page }) => {
  test.setTimeout(120000);
  const titles = Array.from({ length: 12 }, (_, i) => `Spell:Seite ${i}`);
  await page.route('https://wiki.wizard101central.com/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.pathname.endsWith('api.php')) return route.fulfill({ status: 404, body: 'nope' });
    const title = url.searchParams.get('title');
    if (url.pathname === '/wiki/index.php' && title === 'Special:AllPages') {
      const opts = '<select name="namespace"><option value="500">Spell</option></select>';
      const ns = url.searchParams.get('namespace');
      const list = ns ? titles.map((t) => `<a href="/wiki/${t}" title="${t}">${t}</a>`).join('') : '';
      return route.fulfill({ contentType: 'text/html', body: `<html><body>${opts}<div id="mw-content-text">${list}</div></body></html>` });
    }
    if (url.pathname === '/wiki/index.php') return route.fulfill({ status: 403, body: 'Forbidden' });
    if (url.pathname.startsWith('/wiki/Spell:')) {
      const body = `<html><body><div id="mw-content-text"><table class="infobox"><tr><th>School</th><td><img alt="(Icon) Storm.png" src="x.png"></td></tr><tr><th>Pip Cost</th><td>3</td></tr><tr><th>Description</th><td>Deals 425 <img alt="(Icon) Storm.png"> Damage</td></tr></table><script>ads()</script></div></body></html>`;
      return route.fulfill({ contentType: 'text/html', body });
    }
    return route.fulfill({ contentType: 'text/html', body: '<html><body><a href="/wiki/index.php?title=Special:UserLogin">Log in</a></body></html>' });
  });
  await page.goto('https://wiki.wizard101central.com/wiki/Main_Page');
  const data = await runBookmarklet(page);
  expect(data.method).toBe('html');
  expect(data.pages).toHaveLength(12);
  expect(data.pages[0].format).toBe('text');
  expect(data.pages[0].content).toContain('Deals 425 Storm Damage');
  expect(data.samples.length).toBeGreaterThan(0);
  const { buildCards } = await import('../../js/wikiparse.js');
  const { cards } = buildCards(data);
  expect(cards).toHaveLength(12);
  expect([cards[0].min, cards[0].school, cards[0].pips]).toEqual([425, 'storm', 3]);
});
