// wikiexport.js — Quelltext des Export-Lesezeichens.
//
// Das englische Wiki (wiki.wizard101central.com) lässt automatische Abrufe von
// Servern nicht zu (Cloudflare). Im eigenen Browser funktioniert es: man öffnet
// eine Wiki-Seite und tippt das Lesezeichen an. Es fragt über die öffentliche
// MediaWiki-API des Wikis (gleiche Herkunft, höflich gedrosselt) alle Seiten der
// Zauber-/Karten-Namensräume samt Quelltext ab und lädt sie als eine JSON-Datei
// herunter. Diese Datei importiert man in der App (Einstellungen ▸ Kartendaten)
// oder legt sie als data/wiki-export.json ins Repo (scripts/build-cards.mjs).
//
// EXPORT_SOURCE ist bewusst eine reine Funktion ohne Abhängigkeiten: sie wird
// per toString() zu einem javascript:-Lesezeichen (bookmarklet()).

export function EXPORT_SOURCE() {
  (async () => {
    if (!/wizard101central\.com$/.test(location.hostname)) {
      alert('Bitte zuerst eine Seite von wiki.wizard101central.com öffnen, dann das Lesezeichen antippen.');
      return;
    }
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const box = document.createElement('div');
    box.style.cssText = 'position:fixed;left:12px;right:12px;top:12px;z-index:2147483647;background:#0b1020;color:#e8edf7;font:15px system-ui;padding:14px 16px;border-radius:12px;box-shadow:0 6px 30px rgba(0,0,0,.5);white-space:pre-wrap';
    document.body.appendChild(box);
    const say = (t) => { box.textContent = t; };
    let lastErr = '';
    const fetchJson = async (url) => {
      const r = await fetch(url, { credentials: 'same-origin' });
      const text = await r.text();
      if (!r.ok) throw new Error('HTTP ' + r.status);
      try { return JSON.parse(text); } catch (e) { throw new Error('keine JSON-Antwort (' + text.slice(0, 60).replace(/\s+/g, ' ') + ')'); }
    };
    // API-Adresse: aus der Seite selbst (MediaWiki legt wgScriptPath ab), sonst
    // die üblichen Orte durchprobieren.
    const cands = [];
    try { if (window.mw && mw.config) cands.push(location.origin + mw.config.get('wgScriptPath') + '/api.php'); } catch (e) {}
    try { if (window.RLCONF && RLCONF.wgScriptPath != null) cands.push(location.origin + RLCONF.wgScriptPath + '/api.php'); } catch (e) {}
    const link = document.querySelector('link[rel="EditURI"]');
    if (link) cands.push(link.href.replace(/\?.*$/, ''));
    cands.push(location.origin + '/api.php', location.origin + '/w/api.php', location.origin + '/wiki/api.php');
    let api = null; let si = null;
    say('W101-Export: Schnittstelle suchen …');
    for (const c of [...new Set(cands)]) {
      try { si = await fetchJson(c + '?format=json&action=query&meta=siteinfo&siprop=namespaces'); if (si && si.query) { api = c; break; } } catch (e) { lastErr = c.replace(location.origin, '') + ': ' + e.message; }
    }
    if (!api) { say('Export fehlgeschlagen: keine Wiki-Schnittstelle erreichbar.\n' + lastErr + '\nBitte diesen Text abfotografieren und schicken.'); return; }
    const get = async (params) => {
      const url = api + '?' + new URLSearchParams({ format: 'json', ...params });
      for (let i = 0; i < 4; i++) {
        try { return await fetchJson(url); } catch (e) { lastErr = e.message; }
        await sleep(1500 * (i + 1));
      }
      throw new Error(lastErr || 'Abruf fehlgeschlagen');
    };
    try {
      const spaces = Object.values(si.query.namespaces).filter((n) => /spell|card/i.test(n['*'] || '') && !/talk/i.test(n['*']));
      const pages = [];
      const collect = async (params, label) => {
        let cont = {};
        for (;;) {
          const d = await get({ action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main', ...params, ...cont });
          for (const p of Object.values((d.query && d.query.pages) || {})) {
            const rev = p.revisions && p.revisions[0];
            const content = rev ? (rev.slots ? rev.slots.main['*'] : rev['*']) : '';
            pages.push({ title: p.title, ns: p.ns, content });
          }
          say('W101-Export: ' + pages.length + ' Seiten (' + label + ') …');
          if (!d.continue) break;
          cont = d.continue;
          await sleep(350);
        }
      };
      for (const ns of spaces) await collect({ generator: 'allpages', gapnamespace: String(ns.id), gaplimit: '50', gapfilterredir: 'nonredirects' }, ns['*']);
      // Ohne eigene Namensräume: über die Kategorie „Spells“.
      if (!pages.length) await collect({ generator: 'categorymembers', gcmtitle: 'Category:Spells', gcmlimit: '50' }, 'Kategorie Spells');
      if (!pages.length) throw new Error('keine Zauberseiten gefunden (Namensräume: ' + Object.values(si.query.namespaces).map((n) => n['*']).filter(Boolean).join(', ') + ')');
      const blob = new Blob([JSON.stringify({ kind: 'w101-wiki-export', v: 1, source: location.origin, exportedAt: new Date().toISOString(), namespaces: spaces.map((n) => n['*']), api: api.replace(location.origin, ''), pages })], { type: 'application/json' });
      const name = 'w101-wiki-export-' + new Date().toISOString().slice(0, 10) + '.json';
      const file = new File([blob], name, { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        say('Fertig: ' + pages.length + ' Seiten. Tippe hier, um die Datei zu sichern.');
        box.style.cursor = 'pointer';
        box.onclick = () => navigator.share({ files: [file] }).catch(() => {});
      } else {
        const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
        document.body.appendChild(a); a.click(); a.remove();
        say('Fertig: ' + pages.length + ' Seiten heruntergeladen (' + name + ').');
      }
    } catch (e) {
      say('Export fehlgeschlagen: ' + (e && e.message) + '\nAPI: ' + api.replace(location.origin, '') + '\nBitte diesen Text abfotografieren und schicken.');
    }
  })();
}

/** Das Lesezeichen als javascript:-Adresse (zum Kopieren in der App). */
export function bookmarklet() {
  const body = String(EXPORT_SOURCE).replace(/^function\s+EXPORT_SOURCE\s*\(\)\s*\{/, '').replace(/\}\s*$/, '');
  return 'javascript:' + encodeURIComponent(body.replace(/\n\s*\/\/[^\n]*/g, '').replace(/\s*\n\s*/g, ' ').trim());
}
