// wikiexport.js — Quelltext des Export-Lesezeichens.
//
// Das englische Wiki (wiki.wizard101central.com) lässt automatische Abrufe von
// Servern nicht zu (Cloudflare). Im eigenen Browser funktioniert es: man öffnet
// eine Wiki-Seite und tippt das Lesezeichen an. Es liest (gleiche Herkunft,
// höflich gedrosselt) alle Zauber-/Kartenseiten samt Quelltext und lädt sie als
// EINE JSON-Datei herunter. Diese Datei importiert man in der App
// (Einstellungen ▸ Karten) oder legt sie als data/wiki-export.json ins Repo.
//
// Zwei Wege, weil das Wiki seine Schnittstelle (api.php) offenbar nicht
// anbietet (beim Nutzer überall HTTP 404):
//   1. API (falls doch vorhanden): allpages/categorymembers + revisions.
//   2. Normale Wiki-Seiten: Titel aus Special:AllPages (Namensräume „Spell“,
//      „…Card“) bzw. Category:Spells, Quelltext über Special:Export (XML, 40
//      Seiten je Anfrage), notfalls je Seite über action=raw.
//
// EXPORT_SOURCE ist eine reine Funktion ohne Abhängigkeiten: sie wird per
// toString() zu einem javascript:-Lesezeichen (bookmarklet()). REGELN dafür:
// Kommentare nur als eigene Zeile (werden entfernt — ein Kommentar HINTER Code
// würde nach dem Zusammenfügen den Rest der Zeile auskommentieren).

export function EXPORT_SOURCE() {
  (async () => {
    if (!/wizard101central\.com$/.test(location.hostname)) {
      alert('Bitte zuerst eine Seite von wiki.wizard101central.com öffnen, dann das Lesezeichen antippen.');
      return;
    }
    const O = location.origin;
    const T0 = Date.now();
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const old = document.getElementById('w101x-box');
    if (old) old.remove();
    const box = document.createElement('div');
    box.id = 'w101x-box';
    box.style.cssText = 'position:fixed;left:12px;right:12px;top:12px;z-index:2147483647;background:#0b1020;color:#e8edf7;font:15px system-ui;padding:14px 16px;border-radius:12px;box-shadow:0 6px 30px rgba(0,0,0,.5);white-space:pre-wrap;max-height:75vh;overflow:auto';
    const msg = document.createElement('div');
    const live = document.createElement('div');
    live.style.cssText = 'margin-top:6px;font-size:12px;opacity:.75';
    box.appendChild(msg); box.appendChild(live);
    document.body.appendChild(box);
    const errs = [];
    let lastAct = Date.now();
    let lastText = '';
    const say = (t) => { lastText = t; msg.textContent = t; lastAct = Date.now(); };
    const ticker = setInterval(() => {
      const s = Math.round((Date.now() - T0) / 1000);
      const idle = Math.round((Date.now() - lastAct) / 1000);
      live.textContent = 'Laufzeit ' + Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') + (idle > 8 ? ' · wartet seit ' + idle + ' s' : '') + (errs.length ? ' · letzter Fehler: ' + errs[errs.length - 1] : '') + '\nBildschirm anlassen und Tab offen lassen. Hängt es: Seite neu laden und Lesezeichen erneut antippen — es macht beim Zwischenstand weiter.';
    }, 1000);
    const short = (u) => String(u).replace(O, '');
    const TIMEOUT = window.__w101xTimeout || 20000;
    const BACKOFF = window.__w101xBackoff || 2000;
    const fetchText = async (url, opts) => {
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), TIMEOUT);
      try {
        const r = await fetch(url, Object.assign({ credentials: 'same-origin', signal: ctl.signal }, opts || {}));
        const text = await r.text();
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return text;
      } catch (e) {
        throw new Error(e && e.name === 'AbortError' ? 'Zeitüberschreitung' : (e && e.message) || 'Netzfehler');
      } finally { clearTimeout(t); }
    };
    const retry = async (fn) => {
      let last;
      for (let i = 0; i < 6; i++) {
        try { return await fn(); } catch (e) { last = e; errs.push(e.message); }
        await sleep(Math.min(BACKOFF * (i + 1), BACKOFF * 5));
      }
      throw last;
    };
    const fetchJson = async (url) => {
      const t = await fetchText(url);
      try { return JSON.parse(t); } catch (e) { throw new Error('keine JSON-Antwort'); }
    };
    const parseHtml = (t) => new DOMParser().parseFromString(t, 'text/html');
    const trim = (c) => String(c || '').slice(0, 6000);

    let db = null;
    try {
      db = await new Promise((res, rej) => {
        const r = indexedDB.open('w101x', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('p', { keyPath: 'title' });
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
      });
    } catch (e) { errs.push('Zwischenspeicher nicht verfügbar'); }
    const mem = new Map();
    const idb = (mode, fn) => new Promise((res, rej) => {
      const t = db.transaction('p', mode);
      const req = fn(t.objectStore('p'));
      t.oncomplete = () => res(req && 'result' in req ? req.result : undefined);
      t.onerror = () => rej(t.error);
    });
    const putPages = async (list) => {
      if (!db) { list.forEach((p) => mem.set(p.title, p)); return; }
      await idb('readwrite', (st) => { list.forEach((p) => st.put(p)); return null; });
    };
    const doneTitles = async () => (db ? new Set(await idb('readonly', (st) => st.getAllKeys())) : new Set(mem.keys()));
    const allPages = async () => (db ? await idb('readonly', (st) => st.getAll()) : [...mem.values()]);
    const clearAll = async () => { localStorage.removeItem('w101x_state'); if (db) await idb('readwrite', (st) => st.clear()); mem.clear(); };
    const loadState = () => { try { return JSON.parse(localStorage.getItem('w101x_state')) || null; } catch (e) { return null; } };
    const saveState = (st) => { try { localStorage.setItem('w101x_state', JSON.stringify(st)); } catch (e) { errs.push('Zwischenstand zu groß'); } };

    const cfg = (k) => { try { if (window.mw && mw.config && mw.config.get(k) != null) return mw.config.get(k); } catch (e) {} try { if (window.RLCONF && RLCONF[k] != null) return RLCONF[k]; } catch (e) {} return null; };

    let state = loadState();
    if (state && Date.now() - state.started > 3 * 24 * 3600 * 1000) { await clearAll(); state = null; }
    const resumed = !!state;
    if (!state) state = { started: Date.now(), mode: '', idx: null, api: null, spaces: [], titles: [], listQueue: null, listed: false };

    const button = (label, fn, color) => {
      const b = document.createElement('button');
      b.textContent = label;
      b.style.cssText = 'display:block;width:100%;margin-top:8px;padding:12px;border:0;border-radius:10px;background:' + (color || '#ff8a3d') + ';color:#1a0d03;font:600 15px system-ui';
      b.onclick = (ev) => { ev.stopPropagation(); fn(); };
      box.appendChild(b);
      return b;
    };

    try {
      if (!state.mode) {
        say('W101-Export: Schnittstelle suchen …');
        const apis = [];
        if (cfg('wgScriptPath') != null) apis.push(O + cfg('wgScriptPath') + '/api.php');
        const edit = document.querySelector('link[rel="EditURI"]');
        if (edit) apis.push(edit.href.replace(/\?.*$/, ''));
        apis.push(O + '/api.php', O + '/w/api.php', O + '/wiki/api.php');
        for (const c of [...new Set(apis)]) {
          try { const si = await fetchJson(c + '?format=json&action=query&meta=siteinfo&siprop=namespaces'); if (si && si.query) { state.api = c; state.mode = 'api'; state.spaces = Object.values(si.query.namespaces).filter((n) => /spell|card/i.test(n['*'] || '') && !/talk/i.test(n['*'])).map((n) => ({ id: String(n.id), name: n['*'] })); break; } } catch (e) { errs.push(short(c) + ': ' + e.message); }
        }
        if (!state.mode) {
          const idxs = [];
          if (cfg('wgScript')) idxs.push(O + cfg('wgScript'));
          const a = document.querySelector('a[href*="index.php"]');
          if (a) idxs.push(a.href.replace(/\?.*$/, ''));
          idxs.push(O + '/wiki/index.php', O + '/index.php', O + '/w/index.php');
          for (const c of [...new Set(idxs)]) {
            try {
              const t = await fetchText(c + '?title=Special:AllPages');
              if (/<html/i.test(t)) {
                state.idx = c; state.mode = 'html';
                state.spaces = [...parseHtml(t).querySelectorAll('select[name="namespace"] option')].map((o) => ({ id: o.value, name: (o.textContent || '').trim() })).filter((n) => /spell|card/i.test(n.name) && !/talk/i.test(n.name));
                break;
              }
            } catch (e) { errs.push(short(c) + ': ' + e.message); }
          }
        }
        if (!state.mode) throw new Error('weder API noch index.php erreichbar');
        saveState(state);
      }

      if (state.mode === 'api') {
        const get = (params) => retry(() => fetchJson(state.api + '?' + new URLSearchParams(Object.assign({ format: 'json' }, params))));
        const have = await doneTitles();
        const collect = async (params, label) => {
          let cont = {};
          for (;;) {
            const d = await get(Object.assign({ action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main' }, params, cont));
            const batch = [];
            for (const p of Object.values((d.query && d.query.pages) || {})) {
              if (have.has(p.title)) continue;
              const rev = p.revisions && p.revisions[0];
              batch.push({ title: p.title, ns: p.ns, content: trim(rev ? (rev.slots ? rev.slots.main['*'] : rev['*']) : '') });
              have.add(p.title);
            }
            await putPages(batch);
            say('W101-Export (API): ' + have.size + ' Seiten (' + label + ') …');
            if (!d.continue) break;
            cont = d.continue;
            await sleep(300);
          }
        };
        for (const ns of state.spaces) await collect({ generator: 'allpages', gapnamespace: ns.id, gaplimit: '50', gapfilterredir: 'nonredirects' }, ns.name);
        if (!have.size) await collect({ generator: 'categorymembers', gcmtitle: 'Category:Spells', gcmlimit: '50' }, 'Kategorie Spells');
      } else {
        const page = (title, extra) => state.idx + '?title=' + encodeURIComponent(title) + (extra || '');
        const tseen = new Set(state.titles);
        const pushTitle = (t) => { if (t && !tseen.has(t) && !/^(Special|Category|File|Template|Help|Talk|User)( talk)?:/i.test(t)) { tseen.add(t); state.titles.push(t); } };
        if (!state.listed) {
          if (!state.listQueue) state.listQueue = state.spaces.map((ns) => ({ name: ns.name, url: page('Special:AllPages', '&namespace=' + encodeURIComponent(ns.id)), kind: 'ns' }));
          if (!state.listQueue.length && !state.titles.length) state.listQueue.push({ name: 'Category:Spells', url: page('Category:Spells'), kind: 'cat' });
          const catsDone = new Set();
          while (state.listQueue.length) {
            const item = state.listQueue[0];
            const doc = parseHtml(await retry(() => fetchText(item.url)));
            if (item.kind === 'ns') {
              const root = doc.querySelector('#mw-content-text, #bodyContent, #content') || doc;
              root.querySelectorAll('a[title]').forEach((l) => { const t = l.getAttribute('title'); if (t.startsWith(item.name + ':')) pushTitle(t); });
              const next = [...doc.querySelectorAll('a[href*="from="]')].find((l) => /next|nächste/i.test(l.textContent || ''));
              const nextUrl = next ? new URL(next.getAttribute('href'), O).href : null;
              if (nextUrl && nextUrl !== item.url) item.url = nextUrl; else state.listQueue.shift();
            } else {
              doc.querySelectorAll('#mw-pages a[title]').forEach((l) => pushTitle(l.getAttribute('title')));
              doc.querySelectorAll('#mw-subcategories a[title]').forEach((l) => { const t = l.getAttribute('title'); if (/^Category:/.test(t) && /spell|card/i.test(t) && !catsDone.has(t) && catsDone.size < 60) { catsDone.add(t); state.listQueue.push({ name: t, url: page(t), kind: 'cat' }); } });
              const next = [...doc.querySelectorAll('#mw-pages a')].find((l) => /next page|nächste seite/i.test(l.textContent || ''));
              const nextUrl = next ? new URL(next.getAttribute('href'), O).href : null;
              if (nextUrl && nextUrl !== item.url) item.url = nextUrl; else state.listQueue.shift();
              if (!state.listQueue.length && !state.titles.length) break;
            }
            saveState(state);
            say('Schritt 1 von 2 — Kartenliste: ' + state.titles.length + ' Titel (' + item.name + ') …');
            await sleep(300);
          }
          if (!state.titles.length) throw new Error('keine Zaubertitel gefunden (Namensräume: ' + state.spaces.map((n) => n.name).join(', ') + ')');
          state.listed = true;
          saveState(state);
        }
        const have = await doneTitles();
        const todo = state.titles.filter((t) => !have.has(t));
        const total = state.titles.length;
        const extract = (html) => {
          const doc = parseHtml(html);
          const root = doc.querySelector('#mw-content-text') || doc.body;
          root.querySelectorAll('script,style,noscript,.navbox,#toc,.printfooter').forEach((n) => n.remove());
          root.querySelectorAll('img').forEach((img) => {
            const alt = (img.getAttribute('alt') || img.getAttribute('title') || '').replace(/^\(icon\)\s*/i, '').replace(/\.(png|gif|jpe?g|svg)$/i, '');
            img.replaceWith(doc.createTextNode(alt ? ' ' + alt + ' ' : ' '));
          });
          const rows = [...root.querySelectorAll('tr')].slice(0, 40).map((tr) => [...tr.children].map((c) => (c.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean).join(' | ')).filter(Boolean);
          const text = (root.textContent || '').replace(/\s+/g, ' ').trim();
          return { content: ('ROWS:\n' + rows.join('\n') + '\nTEXT:\n' + text).slice(0, 5000), raw: (root.innerHTML || '').slice(0, 20000) };
        };
        const wikiUrl = (t) => O + '/wiki/' + encodeURIComponent(t.replace(/ /g, '_')).replace(/%3A/g, ':').replace(/%2F/g, '/');
        const methods = {
          export: async (batch) => {
            const xml = await fetchText(page('Special:Export'), { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ pages: batch.join('\n'), curonly: '1', action: 'submit' }) });
            const doc = new DOMParser().parseFromString(xml, 'application/xml');
            const out = [];
            doc.querySelectorAll('page').forEach((p) => {
              const t = p.querySelector('title');
              const txt = p.querySelector('revision text');
              if (t) out.push({ title: t.textContent, content: trim(txt ? txt.textContent : '') });
            });
            if (!out.length) throw new Error('leer');
            return out;
          },
          raw: async (batch) => [{ title: batch[0], content: trim(await fetchText(page(batch[0], '&action=raw'))) }],
          render: async (batch) => { const x = extract(await fetchText(page(batch[0], '&action=render'))); return [{ title: batch[0], content: x.content, format: 'text', raw: x.raw }]; },
          html: async (batch) => { const x = extract(await fetchText(wikiUrl(batch[0]))); return [{ title: batch[0], content: x.content, format: 'text', raw: x.raw }]; },
        };
        if (todo.length && !state.method) {
          say('Schritt 2 von 2 — prüfe, wie sich die Seiten lesen lassen …');
          for (const m of ['export', 'raw', 'render', 'html']) {
            try {
              const r = await methods[m](todo.slice(0, m === 'export' ? 2 : 1));
              if (r.length && r[0].content && r[0].content.length > 40) { state.method = m; break; }
              errs.push(m + ': leer');
            } catch (e) { errs.push(m + ': ' + e.message); }
            await sleep(400);
          }
          if (!state.method) throw new Error('keine Seite lesbar (' + errs.slice(-4).join('; ') + ')');
          saveState(state);
        }
        const per = state.method === 'export' ? 40 : 1;
        const par = state.method === 'export' ? 1 : 3;
        let pause = 250;
        let blocked = 0;
        let samples = [...have].filter((t) => t.startsWith('~sample:')).length;
        for (let i = 0; i < todo.length; i += per * par) {
          const groups = [];
          for (let k = 0; k < par; k++) { const g = todo.slice(i + k * per, i + (k + 1) * per); if (g.length) groups.push(g); }
          const results = await Promise.allSettled(groups.map((g) => methods[state.method](g)));
          const got = [];
          let failed = 0;
          results.forEach((r, k) => {
            if (r.status === 'fulfilled') {
              r.value.forEach((p) => {
                if (p.raw && samples < 4) { got.push({ title: '~sample:' + p.title, ns: null, content: p.raw }); samples++; }
                got.push({ title: p.title, ns: null, content: p.content, format: p.format });
              });
              if (per > 1) { const found = new Set(r.value.map((p) => p.title)); groups[k].forEach((t) => { if (!found.has(t)) got.push({ title: t, ns: null, content: '' }); }); }
            } else { failed++; errs.push(groups[k][0] + ': ' + (r.reason && r.reason.message)); }
          });
          await putPages(got);
          got.forEach((p) => have.add(p.title));
          if (failed === groups.length) {
            blocked++;
            if (blocked >= 4) throw new Error('das Wiki blockt gerade (' + errs[errs.length - 1] + ') — in ein paar Minuten erneut antippen');
            say('Wiki bremst — warte ' + (15 * blocked) + ' s und versuche es langsamer …');
            pause = Math.min(pause * 2, 3000);
            await sleep(15000 * blocked);
            i -= per * par;
            continue;
          }
          blocked = 0;
          const done = have.size - samples;
          say('Schritt 2 von 2 — Inhalte: ' + done + ' / ' + total + ' Seiten (' + state.method + ') …');
          await sleep(pause);
        }
      }

      say('Datei wird erstellt …');
      const every = await allPages();
      const pages = every.filter((p) => !p.title.startsWith('~sample:'));
      const samples = every.filter((p) => p.title.startsWith('~sample:')).map((p) => ({ title: p.title.slice(8), html: p.content }));
      if (!pages.length) throw new Error('keine Zauberseiten gefunden');
      const head = JSON.stringify({ kind: 'w101-wiki-export', v: 1, source: O, mode: state.mode, exportedAt: new Date().toISOString(), namespaces: state.spaces.map((n) => n.name), api: state.api ? short(state.api) : null, method: state.method || null, errors: errs.slice(-50), samples });
      const parts = [head.slice(0, -1) + ',"pages":['];
      pages.forEach((p, i) => { parts.push((i ? ',' : '') + JSON.stringify(p)); });
      parts.push(']}');
      const blob = new Blob(parts, { type: 'application/json' });
      const name = 'w101-wiki-export-' + new Date().toISOString().slice(0, 10) + '.json';
      const file = new File([blob], name, { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const mb = (blob.size / 1048576).toFixed(1).replace('.', ',');
      clearInterval(ticker);
      live.textContent = '';
      say('Fertig: ' + pages.length + ' Seiten (' + mb + ' MB)' + (resumed ? ', mit Zwischenstand fortgesetzt' : '') + '. Datei sichern:');
      const status = document.createElement('div');
      status.style.cssText = 'margin-top:8px;font-size:13px;opacity:.85';
      button('Teilen / In Dateien sichern', async () => {
        try {
          if (!(navigator.canShare && navigator.canShare({ files: [file] }))) throw new Error('Teilen von Dateien wird hier nicht unterstützt');
          await navigator.share({ files: [file] });
          status.textContent = 'Geteilt.';
        } catch (e) { if (e && e.name === 'AbortError') return; status.textContent = 'Teilen ging nicht (' + (e && e.message) + ') — bitte „Herunterladen“ oder „Als Datei öffnen“ nehmen.'; }
      });
      button('Herunterladen', () => {
        const dl = Object.assign(document.createElement('a'), { href: url, download: name });
        document.body.appendChild(dl); dl.click(); dl.remove();
        status.textContent = 'Download gestartet — in Chrome/Edge im Menü unter „Downloads“, in Safari unter Dateien ▸ Downloads.';
      });
      button('Als Datei öffnen (neuer Tab)', () => {
        const w = window.open(url, '_blank');
        status.textContent = w ? 'Im neuen Tab: Teilen ▸ „In Dateien sichern“.' : 'Neuer Tab wurde blockiert — bitte Pop-ups erlauben.';
      });
      button('Zwischenstand löschen (nächster Export beginnt neu)', async () => { await clearAll(); status.textContent = 'Zwischenstand gelöscht.'; }, '#8b97b5');
      box.appendChild(status);
    } catch (e) {
      clearInterval(ticker);
      say('Export unterbrochen: ' + (e && e.message) + '\nWeg: ' + (state.mode || '–') + ' · Titel: ' + state.titles.length + '\n' + errs.slice(-5).join('\n') + '\nDer Zwischenstand ist gespeichert — Lesezeichen erneut antippen, um weiterzumachen. Bleibt es hängen: Screenshot schicken.');
      button('Seite neu laden (danach Lesezeichen erneut antippen)', () => { box.remove(); location.reload(); });
    }
  })();
}

/** Das Lesezeichen als javascript:-Adresse (zum Kopieren in der App).
 *  Sparsam kodiert (nur %, #, Leerzeichen und Zeilenumbrüche) — vollständiges
 *  encodeURIComponent machte den Code fast doppelt so lang. */
export function bookmarklet() {
  const body = String(EXPORT_SOURCE).replace(/^function\s+EXPORT_SOURCE\s*\(\)\s*\{/, '').replace(/\}\s*$/, '');
  const code = body.replace(/\n\s*\/\/[^\n]*/g, '').replace(/\s*\n\s*/g, ' ').trim();
  return 'javascript:' + code.replace(/%/g, '%25').replace(/#/g, '%23').replace(/ /g, '%20');
}
