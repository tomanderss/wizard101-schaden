# W101 Schadensrechner

Progressive Web App für den Wizard101-Kampf: Karte wählen, eigene Werte und alle
ausgespielten Klingen, Fallen, Schilde, globalen Effekte und Auren antippen — das
Ergebnis steht sofort da, **normal und kritisch**, mit Ampel gegen die Gegner-HP.
Nach jedem Rechenschritt wird abgerundet. Offline nutzbar, fürs iPhone gebaut.

Inoffizielles Fan-Werkzeug. Wizard101 ist eine Marke von KingsIsle Entertainment.
Kartendaten: Wizard101 Central Wiki (englisch), deutsche Namen: wizard101freak-Wiki.
Formel: Final Bastion (Damage/Resist/Pierce, Spring 2021).

## Aufs iPhone
Seite in Safari öffnen → *Teilen → Zum Home-Bildschirm*.

## Kartendaten holen
Das englische Wiki lässt nur Browser zu. Einmalig:
1. App ▸ Einstellungen ▸ Kartendaten ▸ „Lesezeichen kopieren".
2. In Safari ein Lesezeichen anlegen und als Adresse den Code einfügen.
3. wiki.wizard101central.com öffnen, Lesezeichen antippen, Datei sichern.
4. In der App „Datei importieren" — oder die Datei als `data/wiki-export.json`
   ablegen und `npm run cards` ausführen, dann haben alle Nutzer die Daten.

## Entwicklung
```
npm install
npm test
python3 -m http.server 8099
```
Release: `node build.js` (oder `build.bat`). Details: `CLAUDE.md`.

## Deployment (GitHub Pages)
Settings → Pages → Source: `master` / `(root)`. Jeder Merge auf `master` ist live.
