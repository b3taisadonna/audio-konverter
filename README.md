# Audio-Konverter – MP3 & WAV im Browser

Eigenständige Web-App zur Audio-Konvertierung: Audiodateien werden **komplett lokal im Browser** in MP3 oder WAV umgewandelt – kein Upload, kein Server, kein Konto. Dazu gibt es eine **Chrome-Erweiterung** und ein **Firefox-Addon**, die dieselbe App offline mitbringen.

![Screenshot der Web-App](https://audio-konverter-1drbu2.freebuff.site/screenshot.jpg)

## Sofort nutzen

| Was | Wo |
| --- | --- |
| Web-App | <https://audio-konverter-1drbu2.freebuff.site> |
| Chrome-Erweiterung herunterladen | [audio-konverter-chrome-1.1.1.zip](https://github.com/b3taisadonna/audio-konverter/releases/download/v1.1.1/audio-konverter-chrome-1.1.1.zip) |
| Firefox-Addon herunterladen | [audio-konverter-firefox-1.1.1.zip](https://github.com/b3taisadonna/audio-konverter/releases/download/v1.1.1/audio-konverter-firefox-1.1.1.zip) |
| Alle Releases | <https://github.com/b3taisadonna/audio-konverter/releases> |
| Preview-Umgebung | <https://audio-konverter-1drbu2-preview.freebuff.site> |

Die ZIP-Dateien hängen als Assets an den GitHub-Releases und enthalten jeweils die komplette, offline lauffähige App samt Icons. Neue Versionen entstehen automatisch über den Release-Workflow (siehe [Release veröffentlichen](#release-veröffentlichen)).

## Funktionen

- **Konvertierung** nach MP3 (128/192/256/320 kbps) oder WAV (16-Bit PCM)
- **Stapelverarbeitung**: beliebig viele Dateien in einer Warteschlange, Fortschritt pro Datei
- **ID3-Tags** werden aus der Quelldatei gelesen und in die MP3-Ausgabe geschrieben (Titel, Künstler, Album, Jahr, Genre)
- **Playlist**: fertige Ergebnisse direkt anhören, Titelsprung vor/zurück, automatische Wiedergabe des nächsten Titels, Reihenfolge ändern, Einträge entfernen, Export als M3U
- **Link-Import**: einzelne Audiodatei-Links (MP3, WAV, M4A, FLAC, OGG …) oder Playlist-Dateien (M3U/M3U8 mit direkten Links, PLS) einfügen – die Titel landen direkt in der Warteschlange, Titel und Künstler aus der Playlist werden übernommen
- **Worker-basiert**: Dekodierung und Kodierung laufen in einem Web Worker, die Oberfläche bleibt bedienbar; schlägt der Worker fehl, übernimmt ein Hauptthread-Fallback
- **Lokal**: Konvertierung und Kodierung laufen komplett im Browser, ohne Server und ohne Upload; eine Netzwerkanfrage gibt es nur, wenn du selbst einen Link importierst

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
2. Alternativ unter **Links importieren** einen oder mehrere Links einfügen (ein Link pro Zeile, `Strg`/`Cmd`+`Enter` startet den Import)
3. Zielformat (MP3/WAV) und bei MP3 die Bitrate wählen
4. **Konvertieren** – der Fortschritt erscheint pro Zeile
5. Ergebnis über den Download-Button der Zeile speichern, über den Player anhören oder mit **M3U** die ganze Warteschlange als Playlist exportieren

**Links importieren:** Ein Link muss direkt auf eine Audiodatei zeigen (z. B. `https://…/titel.mp3`) oder auf eine Playlist-Datei mit direkten Audiolinks (M3U, M3U8, PLS). Aus `#EXTINF`-Zeilen übernommene Angaben landen als Titel und Künstler in der Warteschlange und in den ID3-Tags der Ausgabe. Der fremde Server muss das Laden aus dem Browser erlauben (CORS) – bei den meisten Hostern und Archive-Seiten klappt das, bei manchen Webspace-Anbietern nicht; dann nennt die App den Grund, und die Datei lässt sich einfach hierher ziehen. In den Erweiterungen fällt die CORS-Prüfung weg, weil sie dafür Zugriff auf `http(s)://`-Adressen anfordern (siehe [Datenschutz](#datenschutz)) – eine eigene Playlist auf einem beliebigen Webspace lässt sich dort also direkt importieren. Spotify-, YouTube-, Apple-Music-, Deezer-, Tidal-, Amazon-Music- und Bandcamp-Links enthalten keine Audiodatei: ohne Server kann der Browser daraus keinen Ton laden, deshalb lehnt die App sie mit einer klaren Meldung ab. HLS-Streams (`.m3u8` mit Segmenten) werden ebenfalls nicht unterstützt.

**Unterstützte Eingaben:** MP3 und WAV werden im Worker selbst geparst (inklusive ID3v2 und 8/16/24/32-Bit-PCM). Alle anderen Container (M4A/AAC, FLAC, OGG/Opus …) dekodiert der Browser über `decodeAudioData`; ob ein Format geht, entscheidet also der jeweilige Browser.

**Ausgabe:** MP3 mit der Quell-Samplerate (unterstützt 8–48 kHz, sonst Fehlermeldung mit Hinweis auf WAV) und ID3v2.3-Tags; WAV als 16-Bit-PCM in der Quell-Samplerate.

## Architektur

```
.
├── index.html               UI-Grundgerüst
├── src/
│   ├── main.ts              Oberfläche, Warteschlange, Playlist, Download/M3U
│   ├── links.ts             Link-Import: M3U/PLS-Parser, Download mit Fortschritt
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
cd extension/chrome && zip -qr -X ../../release/audio-konverter-chrome-1.1.1.zip .
cd ../firefox && zip -qr -X ../../release/audio-konverter-firefox-1.1.1.zip .
```

Die Icons unter `extension/*/icons/` sind Build-Artefakte: `npm run icons` erzeugt sie reproduzierbar aus `tools/make-icons.mjs`, deshalb liegen sie nicht im Repository. `release/` bleibt ebenfalls lokal (gitignored).

Beide Manifeste enthalten `"version": "1.1.1"`; bei einem neuen Release dort (und in `package.json`) hochzählen, committen und den Tag pushen.

## Release veröffentlichen

`.github/workflows/release.yml` baut bei einem Tag-Push `v*` die App, erzeugt beide ZIPs und hängt sie als Release-Assets an – die Download-Links aus der Tabelle oben zeigen auf genau diese Assets:

```bash
git tag v1.1.1
git push origin v1.1.1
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
| Link-Import im Browser (Chromium) | echte MP3-URL (1,7 MB) importiert: Dateiname, Dauer 1:37 und ID3-Tags korrekt; M3U mit absoluten und relativen Links ergibt 3 Titel inkl. `#EXTINF`-Angaben; ein 404-Eintrag erscheint als Teilfehler, die übrigen Titel werden trotzdem geladen; Playlist ohne `.m3u`-Endung wird am Inhalt erkannt; alle importierten Titel konvertieren und spielen ab |
| Link-Import (Node, gestubbtes `fetch`) | M3U/PLS-Parser, Dateibenennung und Fehlerfälle (Spotify-Link, CORS-Fehler, HTML-Seite, 404 im Playlist-Eintrag) |
| Link-Import in der Chrome-Erweiterung (Chromium 159, entpacktes ZIP) | echte MP3-URL importiert (1,7 MB, 1:37), M3U-Playlist ergibt 2 Titel plus 404-Teilfehler, Konvertierung im Modul-Worker (je 2,2 MB), Download-Name und Wiedergabe ok, keine Konsolenfehler außer dem erwarteten 404; eine Playlist ohne CORS-Freigabe lädt mit `host_permissions` trotzdem |
| Website | `index.html`, CSS, App- und Worker-Bundle je HTTP 200 mit korrektem Content-Type, Testkonvertierung auf der Live-Adresse erfolgreich |

**Nicht geprüft:** Safari/WebKit (im Testcontainer nicht lauffähig – der Web-Prozess startet dort nicht) und das Firefox-Addon in einem echten Firefox (automatisiert nicht ladbar; validiert über den offiziellen Mozilla-Linter).

## Datenschutz

Die App verarbeitet Dateien ausschließlich im Browser. Es gibt keine Analyse, keine Konten und keine Speicherung auf einem Server; ohne Link-Import stellt die App auch keine Netzwerkanfragen. Importierst du einen Link, lädt der Browser die Datei direkt vom angegebenen Server – ohne Umweg über uns; dort gelten die Bedingungen des jeweiligen Servers. Die Erweiterungen fordern `storage` (Tab-ID für „Tab bereits offen“) und Host-Zugriff auf `http://*/*` sowie `https://*/*` an. Die Host-Berechtigung braucht ausschließlich der Link-Import: Nur damit darf die Erweiterung eine eingefügte Adresse auch dann laden, wenn der Server keine CORS-Freigabe sendet. Verlauf, Lesezeichen, Tabs und andere Seiten werden nicht gelesen; abgerufen wird nur die eingefügte Adresse. Beim Abruf der gehosteten Website fallen technisch übliche Zugriffsdaten beim Hosting an.

## Bekannte Grenzen

- **Mehr als zwei Kanäle:** Es werden nur die ersten beiden Kanäle verwendet (kein Downmix).
- **MP3-Gapless:** Encoder-Padding wird nicht entfernt, MP3-Ausgaben sind minimal länger als das Original.
- **Hauptthread-Fallback** ist deutlich langsamer als der Worker und kann bei sehr langen Dateien ruckeln.
- **Link-Import und CORS:** Im Browser-Tab müssen fremde Server das Laden erlauben. Fehlt der passende `Access-Control-Allow-Origin`-Header, meldet die App das – dann bleibt nur der Download und das Ziehen der Datei. Nur die Erweiterungen dürfen dank `host_permissions` ohne CORS laden.
- **Streaming-Dienste:** Spotify, YouTube, Apple Music & Co. liefern Webseiten, keine Audiodateien. Ohne eigenen Server ist ein solcher Import nicht möglich; die App umgeht das bewusst nicht.
- **HLS-Streams** (`.m3u8` mit Segmenten statt Dateilinks) werden nicht importiert.
- **Safari** ist ungetestet; WebCodecs fehlt dort, es greift der Fallback-Pfad.
- **Firefox-Addon** verlangt Firefox 140 oder neuer.

## Danksagung

MP3-Kodierung mit [lamejs](https://github.com/zhuker/lamejs) (`@breezystack/lamejs`), Build mit [Vite](https://vite.dev), Typen mit TypeScript.

Es ist noch keine Lizenz festgelegt – solange keine LICENSE-Datei existiert, sind alle Rechte vorbehalten.
