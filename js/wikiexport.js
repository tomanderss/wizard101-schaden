// wikiexport.js — Quelltext des Export-Lesezeichens.
//
// Das englische Wiki (wiki.wizard101central.com) lässt automatische Abrufe von
// Servern nicht zu (Cloudflare). Im eigenen Browser kann man es lesen — aber
// das Wiki BLOCKT Massenabrufe (gemessen beim Nutzer: Liste von 11.045 Spell-
// Seiten ging, Special:Export und action=raw → HTTP 403, normale Seiten nach
// kurzer Zeit dauerhaft gebremst). Den Schutz auszutricksen kommt nicht in
// Frage. Deshalb (Nutzerentscheidung „gezielt + langsam“):
//   • Man WÄHLT, was geholt wird: Schulen (Category:<Schule> Spells) und/oder
//     einzelne Zaubernamen. Typisch 100–300 Seiten statt 11.000.
//   • EINE Seite nach der anderen, ~3 s Pause.
//   • HTTP 403/429 = Sperre: SOFORT aufhören (keine Wiederholungen, die das
//     Wiki weiter belasten), Stand sichern, später weitermachen.
//   • Bereits geladene Seiten bleiben (IndexedDB) und kommen mit in jede Datei.
//
// Ergebnis ist EINE JSON-Datei (kind 'w101-wiki-export'), die man in der App
// importiert (Einstellungen ▸ Karten) oder als data/wiki-export.json ins Repo legt.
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
    const SCHOOLS = [['Fire', 'Feuer'], ['Ice', 'Eis'], ['Storm', 'Sturm'], ['Myth', 'Mythos'], ['Life', 'Leben'], ['Death', 'Tod'], ['Balance', 'Balance'], ['Sun', 'Sonne'], ['Moon', 'Mond'], ['Star', 'Stern'], ['Shadow', 'Schatten']];
    const O = location.origin;
    const PAUSE = window.__w101xPause != null ? window.__w101xPause : 3000;
    const TIMEOUT = window.__w101xTimeout || 20000;
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const old = document.getElementById('w101x-box');
    if (old) old.remove();
    const box = document.createElement('div');
    box.id = 'w101x-box';
    box.style.cssText = 'position:fixed;left:12px;right:12px;top:12px;z-index:2147483647;background:#0b1020;color:#e8edf7;font:15px system-ui;padding:14px 16px;border-radius:12px;box-shadow:0 6px 30px rgba(0,0,0,.5);max-height:80vh;overflow:auto';
    document.body.appendChild(box);
    const el = (tag, css, text) => { const e = document.createElement(tag); if (css) e.style.cssText = css; if (text != null) e.textContent = text; return e; };
    const clear = () => { box.textContent = ''; };
    const button = (label, fn, color) => {
      const b = el('button', 'display:block;width:100%;margin-top:8px;padding:12px;border:0;border-radius:10px;background:' + (color || '#ff8a3d') + ';color:#1a0d03;font:600 15px system-ui', label);
      b.onclick = (ev) => { ev.stopPropagation(); fn(); };
      box.appendChild(b);
      return b;
    };
    const line = (t, css) => box.appendChild(el('div', 'white-space:pre-wrap;' + (css || ''), t));

    class Blocked extends Error {}
    const fetchText = async (url) => {
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), TIMEOUT);
      let r;
      try { r = await fetch(url, { credentials: 'same-origin', signal: ctl.signal }); } catch (e) { throw new Error(e && e.name === 'AbortError' ? 'Zeitüberschreitung' : 'Netzfehler'); } finally { clearTimeout(t); }
      if (r.status === 403 || r.status === 429) throw new Blocked('HTTP ' + r.status);
      const text = await r.text();
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return text;
    };
    const parseHtml = (t) => new DOMParser().parseFromString(t, 'text/html');

    let db = null;
    try {
      db = await new Promise((res, rej) => {
        const r = indexedDB.open('w101x', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('p', { keyPath: 'title' });
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
      });
    } catch (e) { db = null; }
    const mem = new Map();
    const idb = (mode, fn) => new Promise((res, rej) => {
      const t = db.transaction('p', mode);
      const req = fn(t.objectStore('p'));
      t.oncomplete = () => res(req && 'result' in req ? req.result : undefined);
      t.onerror = () => rej(t.error);
    });
    const putPage = async (p) => { if (!db) { mem.set(p.title, p); return; } await idb('readwrite', (st) => st.put(p)); };
    const doneTitles = async () => (db ? new Set(await idb('readonly', (st) => st.getAllKeys())) : new Set(mem.keys()));
    const allPages = async () => (db ? await idb('readonly', (st) => st.getAll()) : [...mem.values()]);
    const STATE = 'w101x_state2';
    const loadState = () => { try { return JSON.parse(localStorage.getItem(STATE)) || null; } catch (e) { return null; } };
    const saveState = (st) => { try { localStorage.setItem(STATE, JSON.stringify(st)); } catch (e) {} };
    const clearAll = async () => { localStorage.removeItem(STATE); localStorage.removeItem('w101x_state'); if (db) await idb('readwrite', (st) => st.clear()); mem.clear(); };
    localStorage.removeItem('w101x_state');

    const cfg = (k) => { try { if (window.mw && mw.config && mw.config.get(k) != null) return mw.config.get(k); } catch (e) {} try { if (window.RLCONF && RLCONF[k] != null) return RLCONF[k]; } catch (e) {} return null; };
    const idx = cfg('wgScript') ? O + cfg('wgScript') : ((document.querySelector('a[href*="index.php"]') || {}).href || O + '/wiki/index.php').replace(/\?.*$/, '');
    const page = (title, extra) => idx + '?title=' + encodeURIComponent(title) + (extra || '');
    const wikiUrl = (t) => O + '/wiki/' + encodeURIComponent(t.replace(/ /g, '_')).replace(/%3A/g, ':').replace(/%2F/g, '/');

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

    const finish = async (note) => {
      clear();
      const every = await allPages();
      const pages = every.filter((p) => !p.title.startsWith('~sample:'));
      const samples = every.filter((p) => p.title.startsWith('~sample:')).map((p) => ({ title: p.title.slice(8), html: p.content }));
      if (!pages.length) { line('Noch keine Seiten geladen.'); button('Zurück', menu); return; }
      const head = JSON.stringify({ kind: 'w101-wiki-export', v: 1, source: O, mode: 'html', exportedAt: new Date().toISOString(), samples });
      const parts = [head.slice(0, -1) + ',"pages":['];
      pages.forEach((p, i) => { parts.push((i ? ',' : '') + JSON.stringify(p)); });
      parts.push(']}');
      const blob = new Blob(parts, { type: 'application/json' });
      const name = 'w101-wiki-export-' + new Date().toISOString().slice(0, 10) + '.json';
      const file = new File([blob], name, { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      line((note ? note + '\n' : '') + 'Datei bereit: ' + pages.length + ' Seiten (' + (blob.size / 1048576).toFixed(1).replace('.', ',') + ' MB).', 'font-weight:600');
      const status = el('div', 'margin-top:8px;font-size:13px;opacity:.85');
      button('Teilen / In Dateien sichern', async () => {
        try {
          if (!(navigator.canShare && navigator.canShare({ files: [file] }))) throw new Error('Teilen von Dateien wird hier nicht unterstützt');
          await navigator.share({ files: [file] });
          status.textContent = 'Geteilt.';
        } catch (e) { if (e && e.name === 'AbortError') return; status.textContent = 'Teilen ging nicht (' + (e && e.message) + ') — bitte „Herunterladen“ nehmen.'; }
      });
      button('Herunterladen', () => {
        const dl = Object.assign(document.createElement('a'), { href: url, download: name });
        document.body.appendChild(dl); dl.click(); dl.remove();
        status.textContent = 'Download gestartet — in Chrome/Edge im Menü unter „Downloads“, in Safari unter Dateien ▸ Downloads.';
      });
      button('Als Datei öffnen (neuer Tab)', () => { const w = window.open(url, '_blank'); status.textContent = w ? 'Im neuen Tab: Teilen ▸ „In Dateien sichern“.' : 'Neuer Tab wurde blockiert.'; });
      button('Weitere Zauber holen', menu, '#8b97b5');
      box.appendChild(status);
    };

    const run = async (state) => {
      clear();
      const msg = line('');
      const live = line('', 'margin-top:6px;font-size:12px;opacity:.75');
      const say = (t) => { msg.textContent = t; };
      const tick = (t) => { live.textContent = t; };
      try {
        if (state.queue.length) {
          const tseen = new Set(state.titles);
          const push = (t) => { if (t && !tseen.has(t) && /^(Spell|ItemCard|TreasureCard)[^:]*:/i.test(t)) { tseen.add(t); state.titles.push(t); } };
          while (state.queue.length) {
            const item = state.queue[0];
            say('Liste: ' + item.name + ' … (' + state.titles.length + ' Zauber gefunden)');
            const doc = parseHtml(await fetchText(item.url));
            const before = state.titles.length;
            doc.querySelectorAll('#mw-pages a[title]').forEach((l) => push(l.getAttribute('title')));
            if (item.depth < 1) doc.querySelectorAll('#mw-subcategories a[title]').forEach((l) => { const t = l.getAttribute('title'); if (/^Category:/.test(t) && !state.cats.includes(t)) { state.cats.push(t); state.queue.push({ name: t.replace(/^Category:/, ''), url: page(t), depth: item.depth + 1 }); } });
            if (item.depth === 0 && state.titles.length === before && !doc.querySelector('#mw-subcategories a')) state.missing.push(item.name);
            const next = [...doc.querySelectorAll('#mw-pages a')].find((l) => /next page|nächste seite/i.test(l.textContent || ''));
            const nextUrl = next ? new URL(next.getAttribute('href'), O).href : null;
            if (nextUrl && nextUrl !== item.url) item.url = nextUrl; else state.queue.shift();
            saveState(state);
            await sleep(PAUSE);
          }
        }
        const have = await doneTitles();
        const todo = state.titles.filter((t) => !have.has(t));
        let samples = [...have].filter((t) => t.startsWith('~sample:')).length;
        const startAt = Date.now();
        for (let i = 0; i < todo.length; i++) {
          const t = todo[i];
          say('Lade ' + (i + 1) + ' / ' + todo.length + ': ' + t.replace(/^[^:]+:/, ''));
          const left = Math.round(((todo.length - i) * (PAUSE + 600)) / 60000);
          tick('Noch etwa ' + left + ' min · eine Seite alle ' + Math.round(PAUSE / 1000) + ' s, um das Wiki nicht zu belasten · Bildschirm anlassen');
          let x;
          try { x = extract(await fetchText(state.method === 'html' ? wikiUrl(t) : page(t, '&action=render'))); } catch (e) {
            if (e instanceof Blocked && state.method !== 'html' && i === 0) { state.method = 'html'; saveState(state); x = extract(await fetchText(wikiUrl(t))); } else throw e;
          }
          if (samples < 3) { await putPage({ title: '~sample:' + t, content: x.raw }); samples++; }
          await putPage({ title: t, ns: null, content: x.content, format: 'text' });
          await sleep(PAUSE + Math.round(Math.random() * 500));
        }
        state.titles = [];
        state.cats = [];
        saveState(state);
        const miss = state.missing.length ? 'Nicht gefunden: ' + state.missing.join(', ') + ' (Name prüfen).' : '';
        state.missing = [];
        saveState(state);
        await finish('Fertig' + (Date.now() - startAt > 1000 ? '' : '') + '. ' + miss);
      } catch (e) {
        clear();
        if (e instanceof Blocked) line('Das Wiki sperrt gerade (' + e.message + '). Ich habe sofort aufgehört, um es nicht weiter zu belasten.\nDer Stand ist gespeichert. Bitte in 15–30 Minuten Seite neu laden und das Lesezeichen erneut antippen — es macht dort weiter.');
        else line('Unterbrochen: ' + (e && e.message) + '\nDer Stand ist gespeichert — Seite neu laden und das Lesezeichen erneut antippen.');
        button('Bisher Geladenes als Datei sichern', () => finish(''), '#8b97b5');
      }
    };

    const menu = async () => {
      clear();
      const have = await doneTitles();
      const loaded = [...have].filter((t) => !t.startsWith('~sample:')).length;
      const saved = loadState();
      line('W101-Export', 'font-weight:700;font-size:17px');
      line('Das Wiki erlaubt keine Massenabrufe. Wähle deshalb nur, was du brauchst — eine Seite alle ' + Math.round(PAUSE / 1000) + ' s, eine Schule dauert etwa 5–15 Minuten.' + (loaded ? '\nBereits geladen: ' + loaded + ' Seiten (bleiben erhalten).' : ''), 'font-size:13px;opacity:.85;margin:4px 0 8px');
      if (saved && (saved.titles.length || saved.queue.length)) {
        const rest = saved.titles.filter((t) => !have.has(t)).length;
        button('Weitermachen (' + (saved.queue.length ? 'Liste unvollständig' : rest + ' Seiten offen') + ')', () => run(saved));
      }
      const grid = el('div', 'display:grid;grid-template-columns:1fr 1fr;gap:6px');
      const checks = SCHOOLS.map(([en, de]) => {
        const lab = el('label', 'display:flex;align-items:center;gap:6px;padding:8px;border-radius:8px;background:#1b2440;font-size:14px');
        const cb = el('input');
        cb.type = 'checkbox'; cb.value = en; cb.style.cssText = 'width:20px;height:20px';
        lab.appendChild(cb); lab.appendChild(document.createTextNode(de + ' (' + en + ')'));
        grid.appendChild(lab);
        return cb;
      });
      box.appendChild(grid);
      line('Oder bestimmte Zauber (englischer Name, eine Zeile je Zauber):', 'font-size:13px;margin-top:10px');
      const ta = el('textarea', 'width:100%;height:80px;margin-top:4px;border-radius:8px;border:1px solid #333;background:#1b2440;color:#e8edf7;font:16px system-ui;padding:8px;box-sizing:border-box');
      ta.placeholder = 'Fire Dragon\nStorm Shark';
      box.appendChild(ta);
      button('Starten', () => {
        const picked = checks.filter((c) => c.checked).map((c) => c.value);
        const names = ta.value.split('\n').map((s) => s.trim()).filter(Boolean).map((s) => (/^[A-Za-z]+:/.test(s) ? s : 'Spell:' + s));
        if (!picked.length && !names.length) { alert('Bitte mindestens eine Schule ankreuzen oder einen Zauber eintragen.'); return; }
        const st = { method: (saved && saved.method) || 'render', titles: names, cats: [], missing: [], queue: picked.map((s) => ({ name: s + ' Spells', url: page('Category:' + s + ' Spells'), depth: 0 })) };
        saveState(st);
        run(st);
      });
      if (loaded) button('Datei mit ' + loaded + ' geladenen Seiten erstellen', () => finish(''), '#8b97b5');
      if (loaded || saved) button('Alles Geladene löschen', async () => { if (confirm('Alle geladenen Seiten löschen?')) { await clearAll(); menu(); } }, '#3a4564');
      button('Schließen', () => box.remove(), '#3a4564');
    };

    menu();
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
