# AMO-Einreichung – Unterlagen

Alles, was für die Einreichung des Firefox-Addons bei addons.mozilla.org (AMO) nötig ist, liegt in diesem Ordner. **Nichts davon ist eingereicht** – Upload und Formular ausfüllen machst du selbst.

| Datei | Wofür |
| --- | --- |
| [`listing.md`](listing.md) | Name, Zusammenfassung, Beschreibung, Kategorien, Tags, Datenschutztext, Support-Angaben – zum Kopieren in das AMO-Formular |
| [`reviewer-notes.md`](reviewer-notes.md) | Englisches „Notes to reviewer“-Feld: was das Add-on tut, wie der Build läuft, wie die gebündelten Dateien zugeordnet sind, warum es keine Remote-Code-Ausführung gibt |
| [`permissions.md`](permissions.md) | Begründung der optionalen Host-Rechte – einmal für Nutzer (deutsch, steht auch in der Beschreibung) und einmal für die Prüfung (englisch) |
| `screenshots/` | Drei Screenshots in 1280×800 (AMO-Empfehlung), echte App mit konvertierten Testtiteln |
| `icon-128.png` | Icon für den Store-Eintrag (identisch mit `icons/icon128.png` im Paket) |
| `audio-konverter-<version>-source.zip` | Quellpaket für die Prüfung, erzeugt von `tools/make-source-package.sh` (nicht im Repo, jederzeit neu baubar) |

Die Paketdatei selbst ist das Release-Asset `audio-konverter-firefox-1.1.2.zip` aus <https://github.com/b3taisadonna/audio-konverter/releases/tag/v1.1.2> – nicht neu bauen, sonst passen Prüfsumme und Quellpaket nicht mehr zusammen.

## Ablauf im AMO-Entwickler-Hub

1. **Neues Add-on** anlegen und `audio-konverter-firefox-1.1.2.zip` hochladen. AMO liest `manifest.json` aus dem ZIP-Root; Name, Version und die Mindestversion 140 kommen von dort.
2. **Lizenz** wählen: „GNU General Public License v3.0“ (das entspricht der `LICENSE` im Repo). Alternatives Feld „Andere“ nur, wenn du bewusst „GPL-3.0-or-later“ eintragen willst.
3. **Quellcode** hochladen, weil das Paket minifizierten Code enthält: `audio-konverter-<version>-source.zip` plus den Text aus `reviewer-notes.md` als Build-Anleitung.
4. **Listing** aus `listing.md` einsetzen: Zusammenfassung, Beschreibung, zwei Kategorien, zehn Tags, Datenschutzerklärung, Support-Adresse und -Seite.
5. **Screenshots** aus `screenshots/` in der Reihenfolge `01`, `02`, `03` hochladen.
6. **Notes to reviewer** aus `reviewer-notes.md` einfügen – dort steht auch die Begründung für `optional_host_permissions`.
7. Einreichen. Die Prüfung dauert bei neuen Add-ons üblicherweise einige Werktage; Rückfragen kommen als E-Mail an die Support-Adresse.

## Nachweise, die die Prüfung stützen

- **Build reproduzierbar:** `npm ci && npm run build:ext` erzeugt aus dem Quellpaket exakt das ausgelieferte Paket. `diff -r` gegen das entpackte Release-Asset `audio-konverter-firefox-1.1.2.zip` meldet keinen Unterschied; die Bundle-Hashes sind
  - `index-CDOcoshB.js` – `9498396966be35018eb0fdabc13a2cf7e47cbefbae1461a5b749484acfbf7792`
  - `audio-worker-CJ5aOQJ5.js` – `b6218c4129a359bb53900861d8696f037b51dab1ffdb143e255e90b642bfc5d6`
  - `index-BxRD_HAr.css` – `1f3b485747aab2a59e5b6726fab76a5a60a4fe95fdde03e08981e4626e5452f9`
- **Kein Remote-Code:** Suche nach `eval(` und `new Function` in den gebauten Bundles ergibt keine Treffer.
- **Link-Import mit PLS-Playlist (ausgelieferte Seite, Chromium):** ein PLS-Link mit relativen Einträgen (`File1=audio/erster.mp3`, `File2=./audio/zweiter.mp3`) ergibt „3 Titel importiert.“ – die relativen Pfade werden gegen die Playlist-Adresse aufgelöst, `Title=`-Angaben landen als Titel und Künstler in der Warteschlange. Wie bei M3U gilt: Auf der Website muss der fremde Server das Laden erlauben (CORS); in der Erweiterung wird dafür beim ersten Import einmalig die optionale Host-Freigabe erfragt – ohne diese Freigabe wird nichts geladen.
- **Linter:** `web-ext lint` über das 1.1.2-Paket: 0 Fehler, 2 Warnungen (`innerHTML` im gebündelten App-Code, `data_collection_permissions` erst ab Firefox für Android 142); `optional_host_permissions` erzeugt keine Warnung.

## Was noch von dir kommt

- [ ] AMO-Konto (kostenlos) und die Entscheidung, ob das Add-on unter einem eigenen oder einem Organisationskonto erscheint
- [ ] **Support-Adresse** für das Formular – ich erfinde keine; `listing.md` hat dafür eine markierte Lücke
- [x] Bestätigung der Lizenzwahl – **GPL-3.0-or-later**, bestätigt und mit Commit [`e3a1a0b`](https://github.com/b3taisadonna/audio-konverter/commit/e3a1a0b9b04f32ed967b6b78b67b3da203da37f2) auf `main` committet (siehe unten)
- [ ] Upload von ZIP, Quell-ZIP und Screenshots

## Lizenz – entschieden: GPL-3.0-or-later

Die Lizenzwahl ist **bestätigt** und liegt auf `main` (Commit [`e3a1a0b`](https://github.com/b3taisadonna/audio-konverter/commit/e3a1a0b9b04f32ed967b6b78b67b3da203da37f2), Parent `106acb3`). Vorher hatte das Repo **keine** `LICENSE`, im gebündelten Code steckt aber `@breezystack/lamejs` unter **LGPL-3.0** – „Alle Rechte vorbehalten“ plus LGPL-Bibliothek wäre ein Widerspruch gewesen, den ein Store-Review ansprechen kann.

Mit dem Commit sind diese Dateien versioniert: `LICENSE` (674 Zeilen, unverändert von gnu.org), `licenses/LGPL-3.0.txt`, `THIRD-PARTY-NOTICES.md`, `"license": "GPL-3.0-or-later"` in `package.json`, der Lizenzabschnitt im README sowie diese Unterlagen und die beiden Werkzeuge. Im AMO-Formular ist deshalb **„GNU General Public License v3.0“** zu wählen.

Warum diese Kombination:

- Die LGPL erlaubt das Einbetten in ein Werk unter GPL-3.0; umgekehrt wäre „MIT plus LGPL-Bibliothek“ nur mit zusätzlichen Pflichten (Lizenztext, Hinweis, Austauschbarkeit) sauber – bei einem minifizierten Einzelbundle der unbequemere Weg.
- GPL-3.0 ist im AMO-Formular als fertige Option vorhanden, es muss also nichts Freitext eingetragen werden.
- Der Quellcode ist ohnehin öffentlich; die GPL verlangt nichts, was dieses Projekt nicht schon tut.

Der Lizenz- und Herkunftshinweis steht seitdem auch im Footer der Website (Links auf `LICENSE` und `THIRD-PARTY-NOTICES.md`); die Website wird getrennt von den Erweiterungen ausgeliefert. Diese Änderung kam **nach** dem 1.1.2-Release, steckt also nicht im eingereichten `audio-konverter-firefox-1.1.2.zip`. Für die Prüfung gilt weiterhin: Paket aus dem Release v1.1.2 und Quellpaket aus dem Stand `e3a1a0b` (`audio-konverter-1.1.2-source.zip`, SHA-256 `a0318e0e6790798046368654d0ee194a72fec175f948e5a1df33a2fd158acfa6`), das den Build byte-identisch reproduziert. Commits nach `e3a1a0b` (Footer-Hinweis, Kopie der Lizenzdateien in den Build) gehören zum nächsten Release und sind **nicht** Teil des 1.1.2-Quellpakets – wer den Build nachvollziehen will, nimmt genau diesen Stand, nicht den jeweils aktuellen `main`.

**Keine Rechtsberatung:** Die Einordnung oben ist technisch und lizenzlogisch begründet, ersetzt aber keine anwaltliche Prüfung – bei einem Store-Release ist eine kurze Bestätigung der Lizenzwahl sinnvoll.
