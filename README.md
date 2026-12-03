# Audio-Konverter – MP3 & WAV im Browser

Eigenständige Web-App zur Audio-Konvertierung: Audiodateien werden **komplett lokal im Browser** in MP3 oder WAV umgewandelt – kein Upload, kein Server, kein Konto. Dazu gibt es eine **Chrome-Erweiterung** und ein **Firefox-Addon**, die dieselbe App offline mitbringen.

![Screenshot der Web-App](https://audio-konverter-1drbu2.freebuff.site/screenshot.jpg)

## Sofort nutzen

| Was | Wo |
| --- | --- |
| Web-App | <https://audio-konverter-1drbu2.freebuff.site> |
| Chrome-Erweiterung herunterladen | [audio-konverter-chrome-1.0.0.zip](https://github.com/b3taisadonna/audio-konverter/releases/download/v1.0.0/audio-konverter-chrome-1.0.0.zip) |
| Firefox-Addon herunterladen | [audio-konverter-firefox-1.0.0.zip](https://github.com/b3taisadonna/audio-konverter/releases/download/v1.0.0/audio-konverter-firefox-1.0.0.zip) |
| Alle Releases | <https://github.com/b3taisadonna/audio-konverter/releases> |
| Preview-Umgebung | <https://audio-konverter-1drbu2-preview.freebuff.site> |

Die ZIP-Dateien hängen als Assets an den GitHub-Releases und enthalten jeweils die komplette, offline lauffähige App samt Icons. Neue Versionen entstehen automatisch über den Release-Workflow (siehe [Release veröffentlichen](#release-veröffentlichen)).

## Funktionen

- **Konvertierung** nach MP3 (128/192/256/320 kbps) oder WAV (16-Bit PCM)
- **Stapelverarbeitung**: beliebig viele Dateien in einer Warteschlange, Fortschritt pro Datei
- **ID3-Tags** werden aus der Quelldatei gelesen und in die MP3-Ausgabe geschrieben (Titel, Künstler, Album, Jahr, Genre)
- **Playlist**: fertige Ergebnisse direkt anhören, Titelsprung vor/zurück, automatische Wiedergabe des nächsten Titels, Reihenfolge ändern, Einträge entfernen, Export als M3U
- **Worker-basiert**: Dekodierung und Kodierung laufen in einem Web Worker, die Oberfläche bleibt bedienbar; schlägt der Worker fehl, übernimmt ein Hauptthread-Fallback
- **100 % lokal**: Dateien verlassen das Gerät nicht, die App stellt keine Netzwerkanfragen

## Installation der Erweiterungen

### Chrome / Edge / Brave (lokal testen)

1. `npm install && npm run build:ext` (erzeugt Icons, baut die App und kopiert sie nach `extension/chrome/app`)
2. `chrome://extensions` öffnen, **Entwicklermodus** aktivieren
3. **„Entpackte Erweiterung laden“** → Ordner `extension/chrome` auswählen

Ein Klick auf das Toolbar-Icon öffnet die App in einem Tab; ist sie bereits offen, wird dieser Tab fokussiert.

### Firefox (lokal testen)

1. `npm install && npm run build:ext`
2. `about:debugging#/runtime/this-firefox` öffnen
3. **„Temporäre Erweiterung laden“** → `extension/firefox/manifest.json` auswählen

### Veröffentlichen

**Chrome Web Store**

1. ZIP `audio-konverter-chrome-<version>.zip` aus dem [Release](https://github.com/b3taisadonna/audio-konverter/releases) im [Developer Dashboard](https://chrome.google.com/webstore/devconsole) hochladen (manifest.json liegt im ZIP-Root)
2. Store-Eintrag ausfüllen: Icon 128 px (im Paket enthalten), Screenshots (1280×800 oder 640×400), Datenschutzangaben „keine Datenerhebung“
3. Für neue Elemente ist eine einmalige Entwicklergebühr fällig; die Prüfung dauert üblicherweise 1–3 Werktage

**addons.mozilla.org (AMO)**

1. ZIP `audio-konverter-firefox-<version>.zip` aus dem [Release](https://github.com/b3taisadonna/audio-konverter/releases) im [Entwickler-Hub](https://addons.mozilla.org/developers/) einreichen
2. Mindestversion ist Firefox 140 (`data_collection_permissions: none` ist im Manifest gesetzt)
3. Da die App gebündelt/minifiziert ist, kann Mozilla den Quellcode anfordern – er liegt in `src/`, der Build ist `npm run build:ext`

## Nutzung

1. Dateien in die Dropzone ziehen oder über „Dateien auswählen“ hinzufügen
2. Zielformat (MP3/WAV) und bei MP3 die Bitrate wählen
3. **Konvertieren** – der Fortschritt erscheint pro Zeile
4. Ergebnis über den Download-Button der Zeile speichern, über den Player anhören oder mit **M3U** die ganze Warteschlange als Playlist exportieren

**Unterstützte Eingaben:** MP3 und WAV werden im Worker selbst geparst (inklusive ID3v2 und 8/16/24/32-Bit-PCM). Alle anderen Container (M4A/AAC, FLAC, OGG/Opus …) dekodiert der Browser über `decodeAudioData`; ob ein Format geht, entscheidet also der jeweilige Browser.

**Ausgabe:** MP3 mit der Quell-Samplerate (unterstützt 8–48 kHz, sonst Fehlermeldung mit Hinweis auf WAV) und ID3v2.3-Tags; WAV als 16-Bit-PCM in der Quell-Samplerate.

## Architektur

```
.
├── index.html               UI-Grundgerüst
├── src/
│   ├── main.ts              Oberfläche, Warteschlange, Playlist, Download/M3U
│   ├── style.css            Gestaltung (dunkles Theme, Player-Leiste)
│   ├── audio.ts             Fallback-Dekodierung über decodeAudioData
│   ├── pcm.ts               Streaming-Encoder für MP3 (lamejs) und WAV
│   ├── tags.ts              ID3v2 lesen und schreiben
│   └── worker/
│       ├── audio-worker.ts  Worker: MP3-Frame-Parser + WebCodecs, WAV-Parser, Kodierung
│       └── client.ts        Worker-Client, Watchdog, Hauptthread-Fallback
├── tools/make-icons.mjs     erzeugt die Erweiterungs-Icons ohne Abhängigkeiten
├── extension/
│   ├── chrome/              Manifest V3 für den Chrome Web Store
│   └── firefox/             Manifest V3 für addons.mozilla.org
├── .github/workflows/       Release-Workflow (Tag-Push baut die ZIPs)
├── deploy/                  Deployment der Website (Freebuff Sites)
│   ├── worker.js            Asset-Worker (liefert dist/ aus)
│   ├── site.json            Deploy-Manifest
│   └── site-id.txt          Site-ID und URLs
├── package.json
├── vite.config.ts
└── tsconfig.json
```

### Konvertierungsweg

1. `src/worker/client.ts` schickt die Datei an den Worker.
2. Der Worker parst MP3-Frames selbst und dekodiert sie mit **WebCodecs `AudioDecoder`**; WAV liest er über einen eigenen RIFF/PCM-Parser. Beides läuft ohne `decodeAudioData` im Worker, also ohne den Speicherbedarf eines vollständigen `AudioBuffer` (bei 10 Minuten Audio rund 220 MB im alten Pfad – gemessen).
3. Kann der Worker einen Container nicht lesen, meldet er `need-pcm`; die Seite dekodiert dann mit `decodeAudioData` und überträgt die PCM-Kanäle (transferierbar) zurück.
4. Kodiert wird streamend in 256-kB-Blöcken (`ByteSink`), damit der Speicherbedarf unabhängig von der Dateilänge bleibt.

### Watchdog und Fallback

`src/worker/client.ts` überwacht jeden Job mit einem **Leerlauf-Timer** (nicht mit einer festen Gesamtlaufzeit): 20 s Grundwert plus 1,5 s pro MB, maximal 120 s. Jede Fortschrittsmeldung setzt ihn zurück.

- **Antwortet der Worker nach einer Meldung nicht mehr:** Job endet mit „Keine Antwort vom Konverter – bitte Seite neu laden“, der Worker wird genau einmal beendet und beim nächsten Job frisch gestartet.
- **Antwortet der Worker nie** (oder lässt er sich gar nicht erzeugen, z. B. ohne Modul-Worker-Unterstützung): Die Konvertierung läuft automatisch auf dem Hauptthread weiter (Dekodierung + Kodierung in 8192-Frame-Häppchen). Weitere Dateien gehen dann ohne erneute Wartezeit direkt diesen Weg.
- Timer hängen am Job und werden in `claim()` zentral aufgeräumt; späte Ereignisse eines bereits ersetzten Workers werden ignoriert.

## Entwicklung

```bash
git clone https://github.com/b3taisadonna/audio-konverter.git
cd audio-konverter
npm install          # Abhängigkeiten (Vite, TypeScript, lamejs)
npm run dev          # Dev-Server auf http://localhost:3000
npm run build        # Typprüfung + Produktionsbuild nach dist/
npm run icons        # erzeugt die Erweiterungs-Icons (16/32/48/128 px)
npm run build:ext    # Icons + Build + Kopie der App in beide Erweiterungsordner
npm run preview      # gebauten Stand lokal ausliefern
```

Erweiterungspakete neu bauen (der Release-Workflow macht das bei jedem Tag automatisch):

```bash
mkdir -p release
cd extension/chrome && zip -qr -X ../../release/audio-konverter-chrome-1.0.0.zip .
cd ../firefox && zip -qr -X ../../release/audio-konverter-firefox-1.0.0.zip .
```

Die Icons unter `extension/*/icons/` sind Build-Artefakte: `npm run icons` erzeugt sie reproduzierbar aus `tools/make-icons.mjs`, deshalb liegen sie nicht im Repository. `release/` bleibt ebenfalls lokal (gitignored).

Beide Manifeste enthalten `"version": "1.0.0"`; bei einem neuen Release dort (und in `package.json`) hochzählen, committen und den Tag pushen.

## Release veröffentlichen

`.github/workflows/release.yml` baut bei einem Tag-Push `v*` die App, erzeugt beide ZIPs und hängt sie als Release-Assets an – die Download-Links aus der Tabelle oben zeigen auf genau diese Assets:

```bash
git tag v1.0.0
git push origin v1.0.0
```

Der Job prüft zuerst, ob Tag, `package.json` und beide Manifeste dieselbe Version tragen, und bricht sonst mit einer klaren Fehlermeldung ab. Danach laufen `npm install`, `npm run build:ext` (Icons + Build + Kopie der App in beide Erweiterungsordner) und das Packen der ZIPs; `softprops/action-gh-release` legt das Release an und lädt `audio-konverter-chrome-<version>.zip` sowie `audio-konverter-firefox-<version>.zip` hoch.

Für eine neue Version: Nummer in `package.json`, `extension/chrome/manifest.json` und `extension/firefox/manifest.json` erhöhen, committen, Tag `v<nummer>` pushen. Das Release entsteht automatisch, ein lokaler Build ist dafür nicht nötig.

## Website veröffentlichen

Die Website ist eine reine Static-App: `npm run build`, dann `dist/` über das Manifest `deploy/site.json` (Freebuff Sites) ausliefern. Für das Screenshot-Bild im README wird der lokale Screenshot mit ins Deploy-Verzeichnis gelegt:

```bash
npm run build
cp release/screenshot.jpg dist/
```

Der Asset-Worker in `deploy/worker.js` reicht jede Anfrage an `env.ASSETS` weiter, `spa: true` liefert auch für unbekannte Pfade `index.html`. `deploy/site-id.txt` hält die Projekt-ID sowie Produktions- und Preview-Adresse fest.

## Geprüfte Funktionen

| Prüfung | Ergebnis |
| --- | --- |
| 10-Minuten-Datei im Worker (Chromium) | 35 s Konvertierung, 0 Aufrufe von `decodeAudioData`, längste Blockade des Hauptthreads 54 ms, 39 Fortschrittsschritte, ID3-Tags im Ergebnis |
| Speicherbedarf | Worker-Pfad ohne vollständigen `AudioBuffer`; alter Pfad rund 220 MB für 10 Minuten Stereo |
| Firefox 159 mit WebCodecs | Worker-Pfad, korrekte MP3-/WAV-Ausgabe |
| Firefox 159 ohne WebCodecs (Pref deaktiviert) | Fallback-Pfad: 2× `decodeAudioData`, MP3 73.516 B mit ID3, WAV 44,1 kHz/Stereo/16 Bit, keine Fehler |
| Watchdog: Worker antwortet nie | nach ~20 s automatischer Hauptthread-Fallback, korrektes Ergebnis |
| Watchdog: Worker antwortet einmal, dann Stille | genau ein `terminate()`, Fehlermeldung erscheint einmal, Button wieder bedienbar |
| Watchdog: Worker nicht erzeugbar | Konvertierung läuft sofort auf dem Hauptthread, korrektes Ergebnis |
| Chrome-Erweiterung in Chromium 159 | Erweiterung lädt, App-Seite im Extension-Kontext rendert, Modul-Worker aktiv, Konvertierung 73.516 B/ID3/3,1 s, keine Konsolenfehler |
| Hintergrund-Skript | erster Aufruf öffnet genau einen Tab, zweiter Aufruf fokussiert ihn statt eines zweiten |
| Firefox-Paket | `web-ext lint`: 0 Fehler (2 Warnungen: Android-Versionierung, `innerHTML`-Hinweis im gebündelten App-Code) |
| Website | `index.html`, CSS, App- und Worker-Bundle je HTTP 200 mit korrektem Content-Type, Testkonvertierung auf der Live-Adresse erfolgreich |

**Nicht geprüft:** Safari/WebKit (im Testcontainer nicht lauffähig – der Web-Prozess startet dort nicht) und das Firefox-Addon in einem echten Firefox (automatisiert nicht ladbar; validiert über den offiziellen Mozilla-Linter).

## Datenschutz

Die App verarbeitet Dateien ausschließlich im Browser. Es gibt keine Netzwerkanfragen der App, keine Analyse, keine Konten und keine Speicherung auf einem Server. Die Erweiterungen fordern nur die Berechtigung `storage` an (Tab-ID für „Tab bereits offen“), keine Host- oder Verlaufsrechte. Beim Abruf der gehosteten Website fallen technisch übliche Zugriffsdaten beim Hosting an.

## Bekannte Grenzen

- **Mehr als zwei Kanäle:** Es werden nur die ersten beiden Kanäle verwendet (kein Downmix).
- **MP3-Gapless:** Encoder-Padding wird nicht entfernt, MP3-Ausgaben sind minimal länger als das Original.
- **Hauptthread-Fallback** ist deutlich langsamer als der Worker und kann bei sehr langen Dateien ruckeln.
- **Safari** ist ungetestet; WebCodecs fehlt dort, es greift der Fallback-Pfad.
- **Firefox-Addon** verlangt Firefox 140 oder neuer.

## Danksagung

MP3-Kodierung mit [lamejs](https://github.com/zhuker/lamejs) (`@breezystack/lamejs`), Build mit [Vite](https://vite.dev), Typen mit TypeScript.

Es ist noch keine Lizenz festgelegt – solange keine LICENSE-Datei existiert, sind alle Rechte vorbehalten.
