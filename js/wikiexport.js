// wikiexport.js — Quelltext des Export-Lesezeichens (Version 3).
//
// Das englische Wiki (wiki.wizard101central.com) sperrt Server-Abrufe und
// blockt Massenabrufe auch aus dem Browser (beim Nutzer gemessen: api.php 404,
// Special:Export/action=raw 403, viele Einzelseiten → dauerhaft gebremst). Den
// Schutz auszutricksen kommt nicht in Frage. Deshalb holt das Lesezeichen nur,
// was der Rechner braucht (Nutzerwunsch, abgeleitet aus einem echten Auszug):
//   • Kartenliste je Schule aus der Seite „Spell:<Schule> School Spells“ —
//     die dient NUR als Liste, sie wird nicht exportiert.
//   • Je Karte EINE Seite, ~3 s Pause, daraus nur die Infobox-Felder
//     (School, Pip Cost, School/Shadow Pip Cost, Accuracy, Type, Spell
//     Description) — kompakt, kein Seitenballast.
//   • Weggelassen: Monster-Zauber („cast by Creatures“ + „cannot be trained“),
//     Typen ohne Schadensbezug (nur Damage/Charm/Ward/Global/Aura/Enchantment
//     bleiben), doppelte Schreibweisen (Titel ohne Groß/Klein).
//   • HTTP 403/429 = sofort aufhören, später „Weitermachen“.
//   • Version 3 leert beim ersten Start den GESAMTEN alten Zwischenspeicher.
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
    const STATE = 'w101x_state3';
    const loadState = () => { try { return JSON.parse(localStorage.getItem(STATE)) || null; } catch (e) { return null; } };
    const saveState = (st) => { try { localStorage.setItem(STATE, JSON.stringify(st)); } catch (e) {} };
    const clearAll = async () => { ['w101x_state', 'w101x_state2', STATE].forEach((k) => localStorage.removeItem(k)); if (db) await idb('readwrite', (st) => st.clear()); mem.clear(); };
    if (localStorage.getItem('w101x_v3') !== '1') { await clearAll(); localStorage.setItem('w101x_v3', '1'); }

    const cfg = (k) => { try { if (window.mw && mw.config && mw.config.get(k) != null) return mw.config.get(k); } catch (e) {} try { if (window.RLCONF && RLCONF[k] != null) return RLCONF[k]; } catch (e) {} return null; };
    const idx = cfg('wgScript') ? O + cfg('wgScript') : ((document.querySelector('a[href*="index.php"]') || {}).href || O + '/wiki/index.php').replace(/\?.*$/, '');
    const page = (title, extra) => idx + '?title=' + encodeURIComponent(title) + (extra || '');
    const wikiUrl = (t) => O + '/wiki/' + encodeURIComponent(t.replace(/ /g, '_')).replace(/%3A/g, ':').replace(/%2F/g, '/');
    const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();

    const infobox = (html, title) => {
      const doc = parseHtml(html);
      const root = doc.querySelector('#mw-content-text') || doc.body;
      root.querySelectorAll('img').forEach((img) => {
        const alt = (img.getAttribute('alt') || img.getAttribute('title') || '').replace(/^\(icon\)\s*/i, '').replace(/\.(png|gif|jpe?g|svg)$/i, '');
        img.replaceWith(doc.createTextNode(alt ? ' ' + alt + ' ' : ' '));
      });
      const ib = root.querySelector('table.infobox');
      if (!ib) return null;
      const f = { title, format: 'fields' };
      const rows = [...ib.querySelectorAll('tr')];
      const head = rows[0] ? clean(rows[0].textContent) : '';
      if (head) f.name = head;
      let descNext = false;
      rows.forEach((tr) => {
        const cells = [...tr.children];
        const txt = clean(tr.textContent);
        if (descNext) { if (txt) { f.description = txt; descNext = false; } return; }
        if (/^spell description$/i.test(txt)) { descNext = true; return; }
        if (cells.length !== 2) return;
        const k = clean(cells[0].textContent);
        const v = clean(cells[1].textContent);
        if (/^school$/i.test(k)) f.school = v;
        else if (/^pip cost$/i.test(k)) f.pips = v;
        else if (/(school|shadow) pip cost/i.test(k)) f.schoolPips = v;
        else if (/^accuracy$/i.test(k)) f.accuracy = v;
        else if (/^type$/i.test(k)) f.type = v;
      });
      const text = root.textContent || '';
      f.creatureOnly = /This Spell is cast by Creatures/i.test(text) && /This Spell cannot be trained/i.test(text);
      return f;
    };
    const relevant = (f) => !!f && !f.creatureOnly && /damage|charm|ward|global|aura|enchant/i.test(f.type || '') && !!f.description;

    const finish = async (note) => {
      clear();
      const pages = (await allPages()).filter((p) => p.format === 'fields');
      if (!pages.length) { line((note ? note + '\n' : '') + 'Noch keine Karten geladen.'); button('Zurück', menu); return; }
      const head = JSON.stringify({ kind: 'w101-wiki-export', v: 3, source: O, mode: 'fields', exportedAt: new Date().toISOString() });
      const parts = [head.slice(0, -1) + ',"pages":['];
      pages.forEach((p, i) => { parts.push((i ? ',' : '') + JSON.stringify(p)); });
      parts.push(']}');
      const blob = new Blob(parts, { type: 'application/json' });
      const name = 'w101-karten-' + new Date().toISOString().slice(0, 10) + '.json';
      const file = new File([blob], name, { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      line((note ? note + '\n' : '') + 'Datei bereit: ' + pages.length + ' Karten (' + Math.max(1, Math.round(blob.size / 1024)) + ' KB).', 'font-weight:600');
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
      button('Weitere Schulen holen', menu, '#8b97b5');
      box.appendChild(status);
    };

    const run = async (state) => {
      clear();
      const msg = line('');
      const live = line('', 'margin-top:6px;font-size:12px;opacity:.75');
      const say = (t) => { msg.textContent = t; };
      try {
        const lower = new Set(state.titles.map((t) => t.toLowerCase()));
        const push = (t) => { if (t && /^Spell:/.test(t) && !/School Spells$/i.test(t) && !lower.has(t.toLowerCase())) { lower.add(t.toLowerCase()); state.titles.push(t); } };
        while (state.lists.length) {
          const s = state.lists[0];
          say('Kartenliste ' + s + ' …');
          const listTitle = 'Spell:' + s + ' School Spells';
          const listHtml = await fetchText(state.method === 'html' ? wikiUrl(listTitle) : page(listTitle, '&action=render')).catch(async (e) => {
            if (e instanceof Blocked && state.method !== 'html') { state.method = 'html'; saveState(state); return fetchText(wikiUrl(listTitle)); }
            throw e;
          }).catch((e) => { if (e instanceof Blocked) throw e; return ''; });
          const doc = parseHtml(listHtml);
          const before = state.titles.length;
          doc.querySelectorAll('table tr td:first-child a[title]').forEach((l) => push(l.getAttribute('title')));
          if (state.titles.length === before) state.missing.push(s);
          state.lists.shift();
          saveState(state);
          await sleep(PAUSE);
        }
        const have = await doneTitles();
        const todo = state.titles.filter((t) => !have.has(t));
        for (let i = 0; i < todo.length; i++) {
          const t = todo[i];
          say('Karte ' + (i + 1) + ' / ' + todo.length + ': ' + t.replace(/^Spell:/, ''));
          live.textContent = 'Noch etwa ' + Math.max(1, Math.round(((todo.length - i) * (PAUSE + 700)) / 60000)) + ' min · eine Seite alle ' + Math.round(PAUSE / 1000) + ' s · Bildschirm anlassen · übersprungen: ' + state.skipped;
          let html;
          try { html = await fetchText(state.method === 'html' ? wikiUrl(t) : page(t, '&action=render')); } catch (e) {
            if (e instanceof Blocked && state.method !== 'html' && i === 0 && !have.size) { state.method = 'html'; saveState(state); html = await fetchText(wikiUrl(t)); } else throw e;
          }
          const f = infobox(html, t);
          if (relevant(f)) await putPage(f); else { await putPage({ title: t, format: 'skip' }); state.skipped++; saveState(state); }
          await sleep(PAUSE + Math.round(Math.random() * 400));
        }
        const miss = state.missing.length ? 'Keine Kartenliste gefunden für: ' + state.missing.join(', ') + '.' : '';
        state.titles = []; state.missing = []; state.skipped = 0;
        saveState(state);
        await finish('Fertig. ' + miss);
      } catch (e) {
        clear();
        if (e instanceof Blocked) line('Das Wiki sperrt gerade (' + e.message + '). Ich habe sofort aufgehört, um es nicht weiter zu belasten.\nDer Stand ist gespeichert. Bitte in 15–30 Minuten Seite neu laden und das Lesezeichen erneut antippen → „Weitermachen“.');
        else line('Unterbrochen: ' + (e && e.message) + '\nDer Stand ist gespeichert — Seite neu laden und das Lesezeichen erneut antippen → „Weitermachen“.');
        button('Bisher Geladenes als Datei sichern', () => finish(''), '#8b97b5');
      }
    };

    const menu = async () => {
      clear();
      const pages = (await allPages()).filter((p) => p.format === 'fields');
      const saved = loadState();
      line('W101-Export', 'font-weight:700;font-size:17px');
      line('Holt nur Zauberkarten deiner Schulen (Schaden, Klingen, Fallen, Schilde, Global, Aura, Verzauberung) — eine Seite alle ' + Math.round(PAUSE / 1000) + ' s. Eine Schule dauert etwa 2–5 Minuten.' + (pages.length ? '\nBereits geladen: ' + pages.length + ' Karten.' : ''), 'font-size:13px;opacity:.85;margin:4px 0 8px');
      if (saved && (saved.titles.length || saved.lists.length)) {
        const have = await doneTitles();
        const rest = saved.titles.filter((t) => !have.has(t)).length;
        button('Weitermachen (' + (saved.lists.length ? 'Listen offen' : rest + ' Karten offen') + ')', () => run(saved));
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
      line('Zusätzlich einzelne Karten (englischer Name, eine pro Zeile):', 'font-size:13px;margin-top:10px');
      const ta = el('textarea', 'width:100%;height:70px;margin-top:4px;border-radius:8px;border:1px solid #333;background:#1b2440;color:#e8edf7;font:16px system-ui;padding:8px;box-sizing:border-box');
      ta.placeholder = 'Fire Dragon\nStorm Shark';
      box.appendChild(ta);
      button('Starten', () => {
        const picked = checks.filter((c) => c.checked).map((c) => c.value);
        const names = ta.value.split('\n').map((s) => s.trim()).filter(Boolean).map((s) => (/^Spell:/i.test(s) ? s : 'Spell:' + s));
        if (!picked.length && !names.length) { alert('Bitte mindestens eine Schule ankreuzen oder eine Karte eintragen.'); return; }
        const st = { method: (saved && saved.method) || 'render', lists: picked, titles: names, missing: [], skipped: 0 };
        saveState(st);
        run(st);
      });
      if (pages.length) button('Datei mit ' + pages.length + ' Karten erstellen', () => finish(''), '#8b97b5');
      button('Alles löschen und neu beginnen', async () => { if (confirm('Alle geladenen Karten löschen?')) { await clearAll(); menu(); } }, '#3a4564');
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
