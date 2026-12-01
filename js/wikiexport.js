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
    const api = location.origin + '/wiki/api.php';
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const box = document.createElement('div');
    box.style.cssText = 'position:fixed;left:12px;right:12px;top:12px;z-index:2147483647;background:#0b1020;color:#e8edf7;font:15px system-ui;padding:14px 16px;border-radius:12px;box-shadow:0 6px 30px rgba(0,0,0,.5)';
    document.body.appendChild(box);
    const say = (t) => { box.textContent = t; };
    const get = async (params) => {
      const url = api + '?' + new URLSearchParams({ format: 'json', ...params });
      for (let i = 0; i < 4; i++) {
        try { const r = await fetch(url, { credentials: 'same-origin' }); if (r.ok) return await r.json(); } catch (e) {}
        await sleep(1500 * (i + 1));
      }
      throw new Error('Abruf fehlgeschlagen');
    };
    try {
      say('W101-Export: Namensräume lesen …');
      const si = await get({ action: 'query', meta: 'siteinfo', siprop: 'namespaces' });
      const spaces = Object.values(si.query.namespaces).filter((n) => /spell|card/i.test(n['*'] || '') && !/talk/i.test(n['*']));
      const pages = [];
      for (const ns of spaces) {
        let cont = {};
        for (;;) {
          const d = await get({ action: 'query', generator: 'allpages', gapnamespace: String(ns.id), gaplimit: '50', gapfilterredir: 'nonredirects', prop: 'revisions', rvprop: 'content', rvslots: 'main', ...cont });
          for (const p of Object.values((d.query && d.query.pages) || {})) {
            const rev = p.revisions && p.revisions[0];
            const content = rev ? (rev.slots ? rev.slots.main['*'] : rev['*']) : '';
            pages.push({ title: p.title, ns: p.ns, content });
          }
          say('W101-Export: ' + pages.length + ' Seiten (' + ns['*'] + ') …');
          if (!d.continue) break;
          cont = d.continue;
          await sleep(350);
        }
      }
      const blob = new Blob([JSON.stringify({ kind: 'w101-wiki-export', v: 1, source: location.origin, exportedAt: new Date().toISOString(), namespaces: spaces.map((s) => s['*']), pages })], { type: 'application/json' });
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
      say('Export fehlgeschlagen: ' + (e && e.message) + ' — bitte später erneut versuchen.');
    }
  })();
}

/** Das Lesezeichen als javascript:-Adresse (zum Kopieren in der App). */
export function bookmarklet() {
  const body = String(EXPORT_SOURCE).replace(/^function\s+EXPORT_SOURCE\s*\(\)\s*\{/, '').replace(/\}\s*$/, '');
  return 'javascript:' + encodeURIComponent(body.replace(/\n\s*\/\/[^\n]*/g, '').replace(/\s*\n\s*/g, ' ').trim());
}
