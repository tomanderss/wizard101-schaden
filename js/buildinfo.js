// Auto-generiert von build.js — nicht manuell bearbeiten!
export const BUILD      = '0.40';
export const BUILD_HASH = '475a969';

export const CHANGELOG = [
  {
    "version": "0.40",
    "date": "04.12.2026",
    "changes": [
      "DoT-Hinweis nennt jetzt die tatsächliche Runde, ab der es reicht (z. B. „nach 1 Runde“), statt immer die letzte"
    ]
  },
  {
    "version": "0.39",
    "date": "04.12.2026",
    "changes": [
      "Rüstung des Gegners: kleiner Schild-Knopf im Leben-Feld, Schaden geht erst in die Rüstung, Rest aufs Leben",
      "Schilde wirken bei Zaubern mit Direktschaden + DoT nur noch auf den Direktschaden; Rechenweg zeigt den DoT getrennt"
    ]
  },
  {
    "version": "0.38",
    "date": "04.12.2026",
    "changes": [
      "Langes Drücken (z. B. Umsortieren) markiert keinen Text mehr — Markieren nur noch in Eingabefeldern"
    ]
  },
  {
    "version": "0.37",
    "date": "04.12.2026",
    "changes": [
      "Pierce durchsticht jetzt Schilde (z. B. Turmschild −50 % mit 1 % Pierce → −49 %), sichtbar in der Liste; Minus-Schnellwerte sind Schild, per Tipp als Schwäche umschaltbar"
    ]
  },
  {
    "version": "0.36",
    "date": "04.12.2026",
    "changes": [
      "- Platzsparender Rechner: Plus/Minus, Favoriten und ⋯ (weitere Werte) in einer Zeile — vier bis fünf Werte passen ohne Scrollen",
      "- Ergebnis kompakter: Faktor neben „Schaden“, Rechenweg als kleiner Knopf",
      "- Kleine Effekte: getippte Werte steigen auf, neue Einträge mit Lichtstreif, weiches Entfernen und Umsortieren, Lichtstreif auf dem Ergebnis bei neuem Urteil, Griffe wippen bis zum ersten Umsortieren"
    ]
  },
  {
    "version": "0.35",
    "date": "04.12.2026",
    "changes": [
      "- Angewendete Verstärkungen/Schwächungen stehen jetzt als größere Liste in Rechenreihenfolge (oben wirkt zuerst), lassen sich am ≡ per Ziehen umsortieren und mit einem großen × entfernen"
    ]
  },
  {
    "version": "0.34",
    "date": "04.12.2026",
    "changes": [
      "- Ein Tipp neben ein Fenster (Kartenauswahl, eigene Karte) schließt nur noch die Tastatur, das Fenster bleibt offen — geschlossen wird über das X"
    ]
  },
  {
    "version": "0.33",
    "date": "04.12.2026",
    "changes": [
      "- Kartenauswahl öffnet mit der Liste; die Tastatur kommt erst beim Antippen der Suche"
    ]
  },
  {
    "version": "0.32",
    "date": "04.12.2026",
    "changes": [
      "- iPad: Ziffernblock funktioniert jetzt auch in Fenstern (z. B. eigene Karte anlegen) — er lag dort verdeckt hinter dem Fenster"
    ]
  },
  {
    "version": "0.31",
    "date": "03.12.2026",
    "changes": [
      "- Schnellwerte (+/−) werden jetzt in der Reihenfolge verrechnet, in der du sie tippst — so wie im Kampf gespielt (dein Beispiel ergibt jetzt 592 wie im Spiel)"
    ]
  },
  {
    "version": "0.30",
    "date": "02.12.2026",
    "changes": [
      "- „Flach“ heißt jetzt „absolut“; der absolute Resist ist aus dem Schnellrechner nach Einstellungen ▸ Gegner gewandert (für PvE-Gegner sind keine Werte bekannt, Standard 0)"
    ]
  },
  {
    "version": "0.29",
    "date": "02.12.2026",
    "changes": [
      "- DoT-Zauber: Ergebnis zeigt die Gesamtsumme aus Initialschaden + DoT (normal und kritisch), auch ohne Gegner-HP"
    ]
  },
  {
    "version": "0.28",
    "date": "02.12.2026",
    "changes": [
      "- Deutsche Kartennamen: aus dem deutschen Wiki bzw. automatisch übersetzt (Marke „übersetzt“), in der Kartenübersicht per Stift korrigierbar; Suche auch auf Deutsch"
    ]
  },
  {
    "version": "0.27",
    "date": "02.12.2026",
    "changes": [
      "- DoT-Zauber: Das Urteil gilt für den Initialschaden; darunter steht, ob es mit dem Schaden über Zeit reicht (bzw. was dann noch fehlt)"
    ]
  },
  {
    "version": "0.26",
    "date": "02.12.2026",
    "changes": [
      "- Gegner-Rang im Rechner: Resist/Boost jetzt nach Rang (10 % je Rang über 1, auch Bosse — Rang 3 = 20 %, Rang 4 = 30 %); feste Werte weiter umschaltbar",
      "- Prisma-Knopf: wandelt den Zauber in die Gegenschule (z. B. Tod → Leben), Resist/Boost und Fallen rechnen mit der neuen Schule",
      "- Ergebnis zeigt, wie viel Schaden fehlt — normal und kritisch",
      "- Spanne-Umschalter sitzt jetzt direkt in der Schaden-Kachel (↔)",
      "- Import: mehrere Exportdateien nacheinander, ohne Dubletten (neu/aktualisiert/schon vorhanden wird angezeigt)",
      "- Jede Karte einzeln löschbar (auch importierte); gelöschte kommen beim erneuten Import nicht zurück, „Gelöschte wiederherstellen“",
      "- Kartendaten verstehen mehr: Prismen, Pierce-Karten (z. B. Deathspear), Amplify-Auren, „Deathblade“, mehrfache Charms (z. B. dreimal −15 %), Selbstschaden; Hinweise bei Mehrschul-, Verzögerungs- und Bedingungsschaden"
    ]
  },
  {
    "version": "0.25",
    "date": "02.12.2026",
    "changes": [
      "- iPad: eigener Ziffernblock statt voller Tastatur (Einstellungen ▸ Daten ▸ Zahleneingabe: Auto/Eigener Block/Systemtastatur)",
      "- Einstellungen ▸ Daten: „Alle Änderungen anzeigen“ öffnet den kompletten Änderungsverlauf"
    ]
  },
  {
    "version": "0.24",
    "date": "02.12.2026",
    "changes": [
      "- Gegner-Leben wieder per Eintippen (Drehrad entfernt)"
    ]
  },
  {
    "version": "0.23",
    "date": "02.12.2026",
    "changes": [
      "- Gegner-Resist/-Boost kommt jetzt aus einer Formel (eigene Schule, Gegenschule, Balance-Schwächen, Rest) für Normal und Boss — alles vorbelegt",
      "- Einzelne Felder lassen sich korrigieren (bleiben stehen, ↺ zurück zur Formel), Formel auch aus dem Gegner-Rang berechenbar"
    ]
  },
  {
    "version": "0.22",
    "date": "02.12.2026",
    "changes": [
      "- Gegner-Leben: Antippen öffnet Ziffernwalzen (5er-Schritte), Tastatur über das Tastatur-Symbol",
      "- Resist und Boost stehen immer nebeneinander; ein eingetippter Wert nimmt den anderen raus",
      "- Gegnerschulen und Boss gleichmäßig verteilt"
    ]
  },
  {
    "version": "0.21",
    "date": "02.12.2026",
    "changes": [
      "- Gegner-Tabelle (Einstellungen ▸ Gegner): Resist/Boost je Boss/Normal, Gegnerschule und eigener Schule",
      "- Rechner: Gegnerschule + Boss antippen setzt den Resist automatisch, eigener Wert überschreibt (↺ zurück auf automatisch)",
      "- Gegner-HP per Drehrad: auf dem HP-Feld hoch/runter wischen (5er-Schritte), Startwert in den Einstellungen"
    ]
  },
  {
    "version": "0.20",
    "date": "02.12.2026",
    "changes": [
      "- Update-Prüfung läuft bei offener App jede Minute im Hintergrund"
    ]
  },
  {
    "version": "0.19",
    "date": "02.12.2026",
    "changes": [
      "- Rechenweg rundet nach jedem Schritt wieder ab (statt kaufmännisch)"
    ]
  },
  {
    "version": "0.18",
    "date": "02.12.2026",
    "changes": [
      "- Kartenauswahl: Karten per ★ als Favorit markieren, sie stehen dann immer oben"
    ]
  },
  {
    "version": "0.17",
    "date": "02.12.2026",
    "changes": [
      "- Kopfzeile auf dem iPhone nicht mehr verschwommen/abgeschnitten (rückt unter der Statusleiste etwas tiefer)"
    ]
  },
  {
    "version": "0.16",
    "date": "02.12.2026",
    "changes": [
      "- Rechner kompakter: Schaden, Gegner-HP und Resist stehen nebeneinander, alles ohne Scrollen sichtbar",
      "- Update-Hinweis erscheint jetzt in der Bildschirmmitte und auch ohne manuelle Prüfung (beim Start, beim Zurückkehren, alle 30 Minuten)"
    ]
  },
  {
    "version": "0.15",
    "date": "02.12.2026",
    "changes": [
      "- Schnellrechner: Favoriten für Verstärkung und Schwächung festlegen (★), eigene Werte eingeben"
    ]
  },
  {
    "version": "0.14",
    "date": "02.12.2026",
    "changes": [
      "Kopfleiste wie bei Coop Number Games: App-Name, aktives Profil klein darunter, Zahnrad für die Einstellungen (Profil wird nur noch dort gewählt)",
      "Multiplikatoren vereinfacht: nur noch „+ Verstärkung“ oder „− Schwächung“, die gängigen Werte groß, alle anderen unter „Weitere Werte“",
      "Weniger auf einmal: Resist/Boost des Gegners eingeklappt, Ergebnis flacher und kompakter (Schaden links, Krit/Faktor/Urteil rechts)"
    ]
  },
  {
    "version": "0.13",
    "date": "01.12.2026",
    "changes": [
      "Neues Design: dunkel, klar und futuristisch, Akzentfarbe folgt der gewählten Schule, weiche Übergänge und mitlaufende Zahlen",
      "Ein einziges Ergebnis statt zwei Spalten: Schaden, Durchschnitt, kritischer Treffer, Gesamtfaktor, Schaden über Zeit und Urteil gegen die Gegner-HP auf einen Blick",
      "Eigene Karten: Pips einstellbar (auch X-Pip-Zauber)",
      "Kartenbilder: eigenes Bild (z. B. Screenshot) für jede Karte hochladen — erscheint im Rechner und in der Kartenübersicht",
      "Rechnung rundet jetzt nach jedem Schritt kaufmännisch (ab ,5 auf) statt immer abzurunden"
    ]
  },
  {
    "version": "0.12",
    "date": "01.12.2026",
    "changes": [
      "Wiki-Export neu: holt je Schule nur die Zauberkarten (Kartenliste aus der Schul-Übersicht), speichert nur Schule, Pips, Genauigkeit, Typ und Beschreibung, lässt Monster-Zauber und Dubletten weg und leert beim ersten Start den alten Zwischenspeicher",
      "Kartenauswertung an echten Wiki-Texten korrigiert: Klingen/Fallen/Schilde/Global, Tausenderpunkte (z. B. 1.150), Drain-Schaden"
    ]
  },
  {
    "version": "0.11",
    "date": "01.12.2026",
    "changes": [
      "Eigene Karten lassen sich bearbeiten und löschen (Stift in der Kartenübersicht)",
      "Formular aufgeräumt: „Fester Schaden“ oder „Spanne“ wählbar, Schaden über Runden nur bei Bedarf einblenden, kurze Erklärung je Kartenart, Vorzeichen für Schild/Schwäche automatisch",
      "Startbildschirm übersichtlicher: ein Feld für den Grundschaden (Spanne auf Wunsch), Verzauberung als eine Zeile, Erklärung zur gewählten Multiplikator-Art"
    ]
  },
  {
    "version": "0.10",
    "date": "01.12.2026",
    "changes": [
      "Wiki-Export gezielt und langsam: Schulen oder einzelne Zauber auswählen, eine Seite alle 3 Sekunden, bei einer Sperre des Wikis sofort aufhören und später weitermachen — das Wiki blockt Massenabrufe"
    ]
  },
  {
    "version": "0.9",
    "date": "01.12.2026",
    "changes": [
      "Wiki-Export: das Wiki sperrt den Quelltext (HTTP 403) — das Lesezeichen liest jetzt automatisch die normalen Wiki-Seiten (3 parallel, bremst bei Sperren selbst ab) und macht beim gespeicherten Stand weiter"
    ]
  },
  {
    "version": "0.8",
    "date": "01.12.2026",
    "changes": [
      "Wiki-Export auf dem iPhone robuster: speichert Zwischenstände und macht nach einem Abbruch beim nächsten Antippen weiter, hängende Anfragen werden nach 20 s wiederholt, Fortschritt mit Laufzeit und Schritt-Anzeige"
    ]
  },
  {
    "version": "0.7",
    "date": "01.12.2026",
    "changes": [
      "Wiki-Export: nach dem Lesen drei Wege zum Sichern (Teilen, Herunterladen, als Datei öffnen) — Teilen allein klappte in Chrome auf dem iPhone nicht"
    ]
  },
  {
    "version": "0.6",
    "date": "01.12.2026",
    "changes": [
      "Wiki-Export funktioniert jetzt auch ohne Wiki-Schnittstelle: liest die Kartenliste über die normalen Wiki-Seiten und den Quelltext über die Export-Funktion des Wikis"
    ]
  },
  {
    "version": "0.5",
    "date": "01.12.2026",
    "changes": [
      "Wiki-Export: findet die Schnittstelle des Wikis jetzt selbst (vorher fester, vermutlich falscher Pfad) und zeigt bei Fehlern die genaue Ursache an"
    ]
  },
  {
    "version": "0.4",
    "date": "01.12.2026",
    "changes": [
      "Update-Prüfung wartet jetzt, bis die neue Version fertig geladen ist (vorher erschien fälschlich „aktuell“); eine im Hintergrund geladene Version meldet sich mit einem Hinweis „Neu starten“"
    ]
  },
  {
    "version": "0.3",
    "date": "01.12.2026",
    "changes": [
      "Startbildschirm als Schnellrechner: Profil wählen, Grundschaden eintippen, Multiplikatoren in 5-%-Schritten antippen, Boss-Resist/-Boost per Stepper — Ergebnis live",
      "Einstellungen über das Zahnrad oben rechts, mit Tabs Profil, Karten (Kartenübersicht), Daten und Formel",
      "Sicherung enthält jetzt wirklich alles (inkl. Kartendaten, eigener Karten, aktueller Auswahl)"
    ]
  },
  {
    "version": "0.2",
    "date": "01.12.2026",
    "changes": [
      "Erste veröffentlichte Version — über GitHub Pages als App auf dem iPhone-Homescreen nutzbar"
    ]
  },
  {
    "version": "0.1",
    "date": "01.12.2026",
    "changes": [
      "Erste Version: Schadensrechner mit Profilen, Kartensuche (deutsch + englisch), Klingen/Fallen/Schilden/Global/Aura, Gegner-HP-Ampel und Rechenweg"
    ]
  }
];
