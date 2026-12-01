# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

**W101 Schadensrechner** — PWA (iPhone-Homescreen), die im Wizard101-Kampf live ausrechnet, wie viel eine Karte mit den eigenen Werten und allen ausgespielten Klingen/Fallen/Schilden/Global/Auren gegen einen Gegner trifft — normal UND kritisch, mit Ampel gegen die Gegner-HP. Nur PvE. Vanilla JS + Vue 3 via ESM — **kein Bundler, kein Transpiler, kein TypeScript**. Deployed über GitHub Pages. Infrastruktur 1:1 nach Coop Number Games (Workflow, CI, Release, Service Worker, Diagnoseprotokoll). Inoffizielles Fan-Werkzeug: **keine Kartenbilder/Logos von KingsIsle** (Urheberrecht), eigene SVG-Icons.

## Commands

```bash
npm test                                   # unit + e2e
npm run test:unit                          # node --test
npm run test:e2e                           # Playwright
node --test test/unit/damage.test.js       # einzelne Datei
python3 -m http.server 8099                # Dev-Server (oder node scripts/serve.mjs 8099)
npm run names                              # deutsche Zaubernamen neu holen → data/names-de.json
npm run cards                              # data/wiki-export.json → data/cards.json (+ de-suggest.json)
npm run icons                              # App-Icon in allen Größen
node build.js                              # Release (Version, buildinfo.js, changes.txt leeren, SW-Cache)
```

## Architecture

| Datei | Rolle |
|---|---|
| `js/damage.js` | **Rechenkern** (rein, unit-getestet). Reihenfolge laut KingsIsle-Entwickler: Ausrüstung (% dann flach) → eigene Aura → Klingen/Schwächen (zuletzt gespielt zuerst) → Global → Aura des Gegners → Fallen/Schilde (zuletzt gespielt zuerst) → flacher Resist → Resist−Pierce → Krit. **NUTZERREGEL: nach JEDEM Schritt auf eine ganze Zahl abrunden** (335×1,06 = 355, nicht 355,1). Schaden-% und Resist-% über die Grenzkurve (`curve`, Final Bastion, mit den Entwicklern abgestimmt: PvE Schaden L=2/k0=190/n0=−40 → linear bis 150 %, Resist L=1,25/k0=120/n0=−20 → linear bis 100 %); Pierce zieht vor der Kurve vom Resist ab, negativer Resist = Schwäche (linear, ohne Pierce). Konstanten in den Einstellungen änderbar (KingsIsle kann sie per „Dashboard" ändern). `evaluate` rechnet jeden Basiswert der Spanne (Schritt 5, wenn beide Enden durch 5 teilbar) → Min/Ø/Max normal+krit, Ampel `verdict` mit Trefferchance, DoT getrennt (Verzauberung nur auf den Direktschaden, bei reinem DoT auf den DoT; je Runde abgerundet), X-Pip-Zauber (`perPip`). Krit-Faktor je Profil (Standard 2). |
| `js/cards.js` | Kartendatenbank: `mergeCards` (eigene > Import > ausgeliefert), `searchCards` (deutsch UND englisch, Umlaute/ß geglättet, Rang exakt > Präfix > Wortanfänge > enthalten, Filter Art/Schule, `any` passt immer), `makeCustom` (eigene Karte/Buff). |
| `js/wikiparse.js` | **Wiki-Roh-Export → Karten** (rein, läuft in Browser UND Node). Liest drei Formate: `fields` (Export v3, Infobox-Felder direkt), `text` (gerenderte Seite) und Wikitext-Vorlagen — entscheidend ist die BESCHREIBUNG. Geprüft an den echten Sätzen des Wikis (`wikiparse.test.js`): „Deals 65-105 Death Damage“, „Drain Damage“, Tausenderpunkt „950-1,150“, „… and 780 Death Damage over 3 Rounds“, „to all enemies“; Modifikatoren über `parseModifier`: „Applies a +35% Storm Blade / +30% Myth Trap / -80% Death Damage Ward / -35% Death Damage Charm / +25% Death Damage Global / -70% Life and Myth Damage Wards“ (Ward +=Falle, −=Schild; Charm +=Klinge, −=Schwäche; nur der ERSTE Effekt; Heilung/Pierce/Krit/Prism zählen nicht). Arten: damage/blade/weakness/trap/shield/global/aura/enchant. Unlesbares → `skipped` mit Grund, **nie raten**. Deutsche Namen: angezeigt wird NUR die geprüfte Zuordnung `data/de-map.json`; eindeutige Treffer über Schule+Pips+Grobart sind nur Vorschläge (`deGuess` → `data/de-suggest.json` zum Prüfen). |
| `js/wikiexport.js` | Quelltext des **Export-Lesezeichens** (`bookmarklet()`, **Version 3**). Das englische Wiki sperrt Server-Abrufe (Cloudflare, auch aus der Cloud-Session) und **blockt Massenabrufe** auch aus dem Browser (api.php 404, Special:Export/action=raw 403, viele Einzelseiten → gebremst). **Den Schutz auszutricksen kommt nicht in Frage.** Aufbau abgeleitet aus einem echten Auszug des Nutzers: Kartenliste je Schule aus **`Spell:<Schule> School Spells`** (nur die ERSTE Tabellenspalte, Seite dient nur als Liste, wird NICHT exportiert); je Karte EINE Seite (`action=render`, bei 403 auf der allerersten Karte einmal auf die normale Seite wechseln), ~3 s Pause; daraus nur die **Infobox `table.infobox`**: Kopfzeile = Name, `School`, `Pip Cost`, `School/Shadow Pip Cost`, `Accuracy`, `Type`, Zeile nach „Spell Description“ = Beschreibung (Bilder → Alt-Text, `(Icon) Fire.png` → `Fire`). Gespeichert als `format: 'fields'`; **weggelassen** (als `format: 'skip'` gemerkt): Monster-Zauber („This Spell is cast by Creatures“ + „This Spell cannot be trained“) und Typen ohne Damage/Charm/Ward/Global/Aura/Enchant; Dubletten ohne Groß/Klein. HTTP 403/429 → sofort aufhören, „Weitermachen“ (Stand `w101x_state3`, Karten IndexedDB `w101x`). **v3 leert beim ersten Start den gesamten alten Zwischenspeicher** (`w101x_v3`-Marker). Datei `w101-karten-<datum>.json` (`kind: 'w101-wiki-export'`, `v: 3`). Sichern über Teilen/Herunterladen/neuer Tab. Kommentare in `EXPORT_SOURCE` NUR als eigene Zeile; sparsam kodiert. E2E gegen ein dem Auszug nachgebautes Wiki in `wikiexport.spec.js`. |
| `scripts/fetch-de-names.mjs` | Deutsche Namen aus wizard101freak.fandom.com/de (MediaWiki-API, erreichbar). Das deutsche Wiki hat Name/Schule/Pips/Art/Stufe, aber KEINE Schadenswerte. Node-fetch braucht in der Cloud `NODE_USE_ENV_PROXY=1` (steckt im npm-Skript). |
| `js/storage.js` | localStorage, Präfix `w1s_`. Profile (je Schule Schaden %/Pierce %/flach, Krit-Faktor), Einstellungen (Kurve), Kampf-Auswahl (Komfort, entprellt + `pagehide`), Import, eigene Karten, `seen_version`. **Sicherung enthält ALLES** (Nutzerwunsch): `collectBackup` sammelt GENERISCH jeden `w1s_`-Schlüssel (v2, `data`), `applyBackup` ersetzt den kompletten Stand (versteht auch v1), fremde Dateien abgelehnt, Profile repariert — neue Datenfelder sind damit automatisch dabei. Beim Start schreibt die App Profile/aktives Profil/Formel einmal fest, damit auch Standardwerte in der Sicherung stehen. Testbar über `useStore`. |
| `js/app.js` | Vue-App, EIN reaktives `state`. **Startbildschirm = Schnellrechner** (Nutzerwunsch „übersichtlich wie Coop Number Games“): oben links Marke, **oben rechts Zahnrad → Einstellungen**; Profil-Chips + Schul-Chips (bei einer Karte mit fester Schule gesperrt) + Werte-Zeile; Angriff als Umschalter **Grundschaden** (EIN Feld; „Spanne (von–bis)“ nur auf Wunsch, `combat.useRange`) / **Karte** (Datenbank); Verzauberung als EINE Zeile (`.enchant-btn` → Auswahl); **Schnell-Multiplikatoren**: Art wählen (Klinge/Falle/Global/Aura/Schild/Schwäche) und im 5-%-Raster (5–100) antippen = hinzufügen, Antippen eines Chips entfernt, „aus Kartendaten“ öffnet die Auswahl, unter den Arten steht eine Ein-Satz-Erklärung (`QUICK_KINDS[].hint`); Gegner: HP + **Resist/Boost-Umschalter mit 5-%-Stepper** + flacher Resist (eingeklappt). Alles rechnet LIVE (computed), kein OK-Knopf. Ergebnis normal+krit steht IMMER unten (`.result`, nur `.calc-body` scrollt). **Einstellungen mit Tabs** Profil (Profile, Name, Hauptschule, Tabelle aller sieben Schulen: Schaden %/Pierce %/flach, Krit-Faktor) · Karten (Kartenübersicht mit Suche/Art/Schule, „+“ übernimmt in den Rechner, eigene Karte anlegen, Import-Anleitung + Lesezeichen + Datei-Import) · Daten (Sicherung, Diagnose, Version/Update) · Formel (Rechenweg, Kurven-Konstanten). **Eigene Karten** (Nutzerkritik „zu viele Felder, nicht intuitiv“): Formular = Art-Chips + Ein-Satz-Erklärung (`KIND_HELP`), Name, Schule; Schaden mit Umschalter „Fester Schaden | Spanne“, „Schaden über Runden“ nur per Haken; Prozent immer positiv eingeben, Schild/Schwäche werden automatisch negativ (`NEGATIVE_KINDS`, Vorzeichen sichtbar); **bearbeiten** über den Stift in der Kartenübersicht (`editCustom`, gleiche id → ersetzt), Löschen im Formular. Ältere gespeicherte Auswahl (`resist` als Vorzeichen-Zahl, `baseMax` ohne `useRange`) wird in `loadCombat` übernommen. **Leitlinie Oberfläche:** wenige Felder sichtbar, Seltenes einklappen/auf Wunsch, jede Auswahl mit EINEM kurzen Erklärsatz (`.kind-hint`). `window.__w1s` auf localhost für E2E. |
| `js/icons.js` | Eigenes SVG-Icon-Set (Schulen + UI). Neue Glyphen hier, keine Emojis. |
| `js/versions.js` + `js/buildinfo.js` | Versionsvergleich, „Was ist neu" (nur Einträge nach `seen_version`, Neuinstallation nichts). `buildinfo.js` erzeugt `build.js` — nie von Hand ändern. |
| `js/updates.js` | Update-Prüfung (ohne DOM, unit-getestet mit nachgebauten Workern): `checkRegistration` = `reg.update()` + **auf das Ende der Installation warten** (`waitInstalled`, sonst meldete die App mitten in der Installation „aktuell“), `watchRegistration` meldet eine im Hintergrund fertig geladene Version (nur wenn die Seite schon gesteuert wird). Anzeige als dezenter Hinweis `.update-banner` oben („Neu starten“ → `SKIP_WAITING`), nie ein erzwungener Neustart. |
| `js/debuglog.js` | Diagnoseprotokoll (`w1s_debuglog`, 400 Einträge), Export unter Einstellungen. |
| `sw.js` | Offline: App-Shell cache-first, Rest stale-while-revalidate, Precache einzeln + atomarer Swap, KEIN automatisches skipWaiting (Update über Klick auf die Version → Dialog → `SKIP_WAITING`). **Jede neue Laufzeit-Datei in `ASSETS`** — `precache.test.js` erzwingt es. |

## Testing

- Unit: `node:test`, Module direkt importieren.
- E2E: Playwright, iPhone-13-Maße, `de-DE`, Server Port 8099 (`node scripts/serve.mjs`). Kartendaten kommen aus `test/e2e/helpers.js` (`FIXTURE` per `page.route`), damit Tests nicht vom Datenstand abhängen. Lokal nutzt die Config das vorinstallierte Chromium unter `/opt/pw-browsers/chromium`.
- CI: `.github/workflows/test.yml` — Unit-Job + 2 E2E-Shards im offiziellen Playwright-Container. **Image-Tag = `@playwright/test`-Version** (`ci.test.js` erzwingt es). Nur auf PRs, `cancel-in-progress`, `paths-ignore` für Text-/Release-Dateien (nicht `sw.js`).

## Workflow for every code change

1. **`changes.txt`** — kurzer deutscher Stichpunkt für die In-App-Notizen.
2. **PR + Auto-Merge** — immer automatisch einen PR gegen `master` anlegen und sofort Auto-Merge (SQUASH) aktivieren (`gh api repos/{owner}/{repo}/pulls/{n}/ccr/auto_merge -X PUT -f merge_method=squash`). Nie direkt auf `master` pushen.
3. **Diagnose** — neue Abläufe bekommen `log()`-Aufrufe an Start/Ende/Fehler (mit `tookMs`), nie pro Tipp/Frame.
4. **Diese Datei aktualisieren**, wenn sich Architektur/Konventionen ändern — im selben PR.
5. **Release cutten** — nach jedem gemergten PR automatisch: Branch von `master`, `node build.js`, Commit, Release-PR, mergen. Ohne Rückfrage.

## Key conventions

- **Live im Kampf zählt Geschwindigkeit**: wenige Tipps, Ergebnis immer sichtbar, Eingaben `font-size:16px` (sonst zoomt iOS), Seite selbst scrollt/zoomt nie (`html,body overflow:hidden; touch-action: pan-x pan-y`).
- **Nichts erfinden**: Kartenwerte nur aus dem Wiki-Export oder als eigene Karte des Nutzers. Fehlt ein deutscher Name, steht der englische da.
- **Formel-Annahmen offen halten**: Rundung (abrunden je Schritt), Spannen in 5er-Schritten, Pierce nur gegen Resist (nicht gegen Schilde), Krit am Ende — jede davon ist im Rechenweg sichtbar und an den echten Treffern des Nutzers zu prüfen.
- Alle Texte deutsch; keine rohen Schlüssel in der Oberfläche.
