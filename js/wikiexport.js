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
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const box = document.createElement('div');
    box.style.cssText = 'position:fixed;left:12px;right:12px;top:12px;z-index:2147483647;background:#0b1020;color:#e8edf7;font:15px system-ui;padding:14px 16px;border-radius:12px;box-shadow:0 6px 30px rgba(0,0,0,.5);white-space:pre-wrap;max-height:70vh;overflow:auto';
    document.body.appendChild(box);
    const say = (t) => { box.textContent = t; };
    const errs = [];
    const short = (u) => String(u).replace(O, '');
    const fetchText = async (url, opts) => {
      const r = await fetch(url, Object.assign({ credentials: 'same-origin' }, opts || {}));
      const text = await r.text();
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return text;
    };
    const retry = async (fn) => {
      let last;
      for (let i = 0; i < 3; i++) {
        try { return await fn(); } catch (e) { last = e; }
        await sleep(1500 * (i + 1));
      }
      throw last;
    };
    const fetchJson = async (url) => {
      const t = await fetchText(url);
      try { return JSON.parse(t); } catch (e) { throw new Error('keine JSON-Antwort'); }
    };
    const parseHtml = (t) => new DOMParser().parseFromString(t, 'text/html');
    const pages = [];
    const seen = new Set();
    const add = (title, ns, content) => { if (!title || seen.has(title)) return; seen.add(title); pages.push({ title, ns, content: content || '' }); };
    let mode = '';
    let spaceNames = [];

    const cfg = (k) => { try { if (window.mw && mw.config && mw.config.get(k) != null) return mw.config.get(k); } catch (e) {} try { if (window.RLCONF && RLCONF[k] != null) return RLCONF[k]; } catch (e) {} return null; };

    say('W101-Export: Schnittstelle suchen …');
    const apis = [];
    if (cfg('wgScriptPath') != null) apis.push(O + cfg('wgScriptPath') + '/api.php');
    const edit = document.querySelector('link[rel="EditURI"]');
    if (edit) apis.push(edit.href.replace(/\?.*$/, ''));
    apis.push(O + '/api.php', O + '/w/api.php', O + '/wiki/api.php');
    let api = null;
    let si = null;
    for (const c of [...new Set(apis)]) {
      try { si = await fetchJson(c + '?format=json&action=query&meta=siteinfo&siprop=namespaces'); if (si && si.query) { api = c; break; } } catch (e) { errs.push(short(c) + ': ' + e.message); }
    }

    try {
      if (api) {
        mode = 'api';
        const get = (params) => retry(() => fetchJson(api + '?' + new URLSearchParams(Object.assign({ format: 'json' }, params))));
        const spaces = Object.values(si.query.namespaces).filter((n) => /spell|card/i.test(n['*'] || '') && !/talk/i.test(n['*']));
        spaceNames = spaces.map((n) => n['*']);
        const collect = async (params, label) => {
          let cont = {};
          for (;;) {
            const d = await get(Object.assign({ action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main' }, params, cont));
            for (const p of Object.values((d.query && d.query.pages) || {})) {
              const rev = p.revisions && p.revisions[0];
              add(p.title, p.ns, rev ? (rev.slots ? rev.slots.main['*'] : rev['*']) : '');
            }
            say('W101-Export: ' + pages.length + ' Seiten (' + label + ') …');
            if (!d.continue) break;
            cont = d.continue;
            await sleep(350);
          }
        };
        for (const ns of spaces) await collect({ generator: 'allpages', gapnamespace: String(ns.id), gaplimit: '50', gapfilterredir: 'nonredirects' }, ns['*']);
        if (!pages.length) await collect({ generator: 'categorymembers', gcmtitle: 'Category:Spells', gcmlimit: '50' }, 'Kategorie Spells');
      } else {
        mode = 'html';
        say('W101-Export: keine API — lese die normalen Wiki-Seiten …');
        const idxs = [];
        if (cfg('wgScript')) idxs.push(O + cfg('wgScript'));
        const a = document.querySelector('a[href*="index.php"]');
        if (a) idxs.push(a.href.replace(/\?.*$/, ''));
        idxs.push(O + '/wiki/index.php', O + '/index.php', O + '/w/index.php');
        let idx = null;
        let allDoc = null;
        for (const c of [...new Set(idxs)]) {
          try { const t = await fetchText(c + '?title=Special:AllPages'); if (/<html/i.test(t)) { idx = c; allDoc = parseHtml(t); break; } } catch (e) { errs.push(short(c) + ': ' + e.message); }
        }
        if (!idx) throw new Error('weder API noch index.php erreichbar');
        const page = (title, extra) => idx + '?title=' + encodeURIComponent(title) + (extra || '');
        const spaces = [...allDoc.querySelectorAll('select[name="namespace"] option')].map((o) => ({ id: o.value, name: (o.textContent || '').trim() })).filter((n) => /spell|card/i.test(n.name) && !/talk/i.test(n.name));
        spaceNames = spaces.map((n) => n.name);
        const titles = [];
        const tseen = new Set();
        const pushTitle = (t) => { if (t && !tseen.has(t) && !/^(Special|Category|File|Template|Help|Talk|User)( talk)?:/i.test(t)) { tseen.add(t); titles.push(t); } };
        const content = (doc) => doc.querySelector('#mw-content-text, #bodyContent, #content') || doc;
        for (const ns of spaces) {
          let url = page('Special:AllPages', '&namespace=' + encodeURIComponent(ns.id));
          for (let guard = 0; url && guard < 200; guard++) {
            const doc = parseHtml(await retry(() => fetchText(url)));
            const prefix = ns.name + ':';
            content(doc).querySelectorAll('a[title]').forEach((l) => { const t = l.getAttribute('title'); if (t.startsWith(prefix)) pushTitle(t); });
            const next = [...doc.querySelectorAll('a[href*="from="]')].find((l) => /next|nächste/i.test(l.textContent || ''));
            url = next ? new URL(next.getAttribute('href'), O).href : null;
            say('W101-Export: ' + titles.length + ' Titel (' + ns.name + ') …');
            await sleep(350);
          }
        }
        if (!titles.length) {
          const cats = ['Category:Spells'];
          const done = new Set();
          while (cats.length && done.size < 60) {
            const cat = cats.shift();
            if (done.has(cat)) continue;
            done.add(cat);
            let url = page(cat);
            for (let guard = 0; url && guard < 100; guard++) {
              const doc = parseHtml(await retry(() => fetchText(url)));
              doc.querySelectorAll('#mw-pages a[title]').forEach((l) => pushTitle(l.getAttribute('title')));
              doc.querySelectorAll('#mw-subcategories a[title]').forEach((l) => { const t = l.getAttribute('title'); if (/^Category:/.test(t) && /spell|card/i.test(t)) cats.push(t); });
              const next = [...doc.querySelectorAll('#mw-pages a')].find((l) => /next page|nächste seite/i.test(l.textContent || ''));
              url = next ? new URL(next.getAttribute('href'), O).href : null;
              say('W101-Export: ' + titles.length + ' Titel (' + cat + ') …');
              await sleep(350);
            }
          }
        }
        if (!titles.length) throw new Error('keine Zaubertitel gefunden (Namensräume: ' + [...allDoc.querySelectorAll('select[name="namespace"] option')].map((o) => o.textContent.trim()).join(', ') + ')');
        let exportOk = true;
        for (let i = 0; i < titles.length; i += 40) {
          const batch = titles.slice(i, i + 40);
          let got = 0;
          if (exportOk) {
            try {
              const xml = await retry(() => fetchText(page('Special:Export'), { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ pages: batch.join('\n'), curonly: '1', action: 'submit' }) }));
              const doc = new DOMParser().parseFromString(xml, 'application/xml');
              doc.querySelectorAll('page').forEach((p) => {
                const t = p.querySelector('title');
                const txt = p.querySelector('revision text');
                const ns = p.querySelector('ns');
                if (t) { add(t.textContent, ns ? Number(ns.textContent) : null, txt ? txt.textContent : ''); got++; }
              });
              if (!got) throw new Error('leer');
            } catch (e) { exportOk = false; errs.push('Special:Export: ' + e.message + ' (weiter mit action=raw)'); }
          }
          if (!got) {
            for (const t of batch) {
              try { add(t, null, await retry(() => fetchText(page(t, '&action=raw')))); } catch (e) { errs.push(t + ': ' + e.message); }
              await sleep(150);
            }
          }
          say('W101-Export: ' + pages.length + ' / ' + titles.length + ' Seiten geladen …');
          await sleep(350);
        }
      }
      if (!pages.length) throw new Error('keine Zauberseiten gefunden');
      const blob = new Blob([JSON.stringify({ kind: 'w101-wiki-export', v: 1, source: O, mode, exportedAt: new Date().toISOString(), namespaces: spaceNames, api: api ? short(api) : null, errors: errs.slice(0, 50), pages })], { type: 'application/json' });
      const name = 'w101-wiki-export-' + new Date().toISOString().slice(0, 10) + '.json';
      const file = new File([blob], name, { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const mb = (blob.size / 1048576).toFixed(1).replace('.', ',');
      say('Fertig: ' + pages.length + ' Seiten (' + mb + ' MB). Datei sichern:');
      const status = document.createElement('div');
      status.style.cssText = 'margin-top:8px;font-size:13px;opacity:.85';
      const mk = (label, fn) => {
        const b = document.createElement('button');
        b.textContent = label;
        b.style.cssText = 'display:block;width:100%;margin-top:8px;padding:12px;border:0;border-radius:10px;background:#ff8a3d;color:#1a0d03;font:600 15px system-ui';
        b.onclick = (ev) => { ev.stopPropagation(); fn(); };
        box.appendChild(b);
      };
      mk('Teilen / In Dateien sichern', async () => {
        try {
          if (!(navigator.canShare && navigator.canShare({ files: [file] }))) throw new Error('Teilen von Dateien wird hier nicht unterstützt');
          await navigator.share({ files: [file] });
          status.textContent = 'Geteilt.';
        } catch (e) { if (e && e.name === 'AbortError') return; status.textContent = 'Teilen ging nicht (' + (e && e.message) + ') — bitte „Herunterladen“ oder „Als Datei öffnen“ nehmen.'; }
      });
      mk('Herunterladen', () => {
        const dl = Object.assign(document.createElement('a'), { href: url, download: name });
        document.body.appendChild(dl); dl.click(); dl.remove();
        status.textContent = 'Download gestartet — in Chrome unten bzw. im Menü unter „Downloads“, in Safari unter Dateien ▸ Downloads.';
      });
      mk('Als Datei öffnen (neuer Tab)', () => {
        const w = window.open(url, '_blank');
        status.textContent = w ? 'Im neuen Tab: Teilen ▸ „In Dateien sichern“.' : 'Neuer Tab wurde blockiert — bitte Pop-ups erlauben.';
      });
      box.appendChild(status);
    } catch (e) {
      say('Export fehlgeschlagen: ' + (e && e.message) + '\nWeg: ' + (mode || '–') + '\n' + errs.slice(-6).join('\n') + '\nBitte diesen Text abfotografieren und schicken.');
    }
  })();
}

/** Das Lesezeichen als javascript:-Adresse (zum Kopieren in der App). */
export function bookmarklet() {
  const body = String(EXPORT_SOURCE).replace(/^function\s+EXPORT_SOURCE\s*\(\)\s*\{/, '').replace(/\}\s*$/, '');
  return 'javascript:' + encodeURIComponent(body.replace(/\n\s*\/\/[^\n]*/g, '').replace(/\s*\n\s*/g, ' ').trim());
}
