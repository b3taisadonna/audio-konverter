# AMO-Listing (Deutsch)

Version 1.1.2 · Add-on-ID `audio-konverter@freebuff.site` · Stand: vorbereitet, nicht eingereicht

Die Texte sind zum Kopieren gedacht. Zeichenzahlen beziehen sich auf die AMO-Limits; `tools/check-store-texts.mjs` prüft sie.

## Add-on-Name (Feld „Name“, max. 50 Zeichen)

```
Audio-Konverter – MP3 & WAV
```

## Zusammenfassung (Feld „Summary“, max. 250 Zeichen)

```
Audiodateien lokal im Browser in MP3 oder WAV umwandeln – ohne Upload, ohne Konto. Mit Stapelverarbeitung, ID3-Tags, Playlist-Player und Import direkter Audio-Links.
```

## Beschreibung (Feld „Description“, reiner Text, Zeilenumbrüche bleiben erhalten)

```
Audio-Konverter wandelt Audiodateien direkt im Browser in MP3 oder WAV um. Die Datei bleibt auf dem Rechner: kein Upload, kein Konto, keine Analyse. Die App steckt vollständig im Add-on und funktioniert auch ohne Internetverbindung.

FUNKTIONEN
• MP3 mit 128, 192, 256 oder 320 kbps, WAV als 16-Bit-PCM in der Quell-Samplerate
• Stapelverarbeitung: beliebig viele Dateien, Fortschritt pro Datei
• ID3-Tags der Quelldatei werden gelesen und in die MP3-Ausgabe geschrieben (Titel, Künstler, Album, Jahr, Genre)
• Playlist-Leiste: Ergebnisse direkt anhören, vor- und zurückspringen, Reihenfolge ändern, als M3U exportieren
• Umschalten des Zielformats ohne erneutes Beladen der Dateien

EINGABEFORMATE
MP3 und WAV parst die App selbst, inklusive ID3v2 und 8/16/24/32-Bit-PCM. M4A/AAC, FLAC, OGG/Opus und weitere Container dekodiert Firefox selbst – was der Browser lesen kann, wird konvertiert.

LINKS IMPORTIEREN
Ein Link zu einem einzelnen Titel muss direkt auf eine Audiodatei zeigen (zum Beispiel https://…/titel.mp3), ein Playlist-Link auf eine Playlist-Datei mit direkten Audiolinks (M3U, M3U8, PLS); Adressen ohne https:// ergänzt der Import. Titel und Künstler aus #EXTINF-Zeilen landen in der Warteschlange und in den ID3-Tags.
Eine Playlist-Datei (.m3u, .m3u8, .pls) oder ein Link lässt sich auch einfach ins Fenster ziehen oder über „Dateien auswählen“ öffnen; die Einträge einer Datei müssen vollständige http(s)-Adressen enthalten.
Beim ersten Import fragt Firefox einmalig nach dem Zugriff auf Web-Adressen. Diesen Zugriff braucht ausschließlich der Link-Import: Nur damit darf die Erweiterung eine eingefügte Adresse auch dann laden, wenn der fremde Server das Laden aus dem Browser (CORS) nicht erlaubt. Wird die Freigabe abgelehnt, erklärt die App den Grund und verweist auf Herunterladen und Ziehen der Datei; entziehen lässt sich die Erlaubnis jederzeit in den Einstellungen der Erweiterung.
Streaming-Dienste wie Spotify, YouTube, Apple Music, Deezer, Tidal oder Amazon Music liefern Webseiten statt Audiodateien – solche Links werden mit einer klaren Meldung abgelehnt. HLS-Streams (.m3u8 mit Segmenten) werden nicht unterstützt.

DATENSCHUTZ
Konvertierung, Wiedergabe und Bedienung laufen vollständig lokal. Ohne Link-Import stellt die Erweiterung keine Netzwerkanfrage. Beim Import wird ausschließlich die eingefügte Adresse geladen, direkt vom jeweiligen Server – ohne Umweg über einen eigenen Dienst. Im Browser gespeichert bleiben die ID des geöffneten App-Tabs (damit ein Klick auf das Symbol ihn fokussiert), die Einstellungen (Format, Bitrate), die Design-Wahl und die letzten 50 Konvertierungen mit Name, Format, Größe und Zeitpunkt. Keine Analyse, keine Konten, kein Surfverlauf, keine Lesezeichen.

GRENZEN
• Bei Dateien mit mehr als zwei Kanälen werden nur die ersten beiden verwendet (kein Downmix)
• MP3-Ausgaben sind durch Encoder-Padding minimal länger als das Original
• Beim Link-Import liegt die Obergrenze bei 250 MB pro Datei

Dieselbe App läuft ohne Installation unter https://audio-konverter-1drbu2.freebuff.site
Quellcode und Fehlermeldungen: https://github.com/b3taisadonna/audio-konverter
```

## Kategorien (Feld „Categories“, max. 2)

1. **Music & Video**
2. **Productivity**

## Tags (Feld „Tags“, max. 10, Kleinbuchstaben)

```
audio, mp3, wav, konverter, converter, offline, id3, playlist, stapelverarbeitung, ohne-upload
```

## Lizenz (Feld „License“)

Auswahl **GNU General Public License v3.0** – entspricht [`LICENSE`](../../LICENSE). Wenn du die „or later“-Form ausdrücklich nennen willst, im Freitextfeld „Andere“: `GPL-3.0-or-later`.

## Datenschutzerklärung (Feld „Privacy Policy“)

```
Der Audio-Konverter verarbeitet Audiodateien ausschließlich im Browser. Es gibt keine Analyse, keine Konten und keine Speicherung auf einem Server. Ohne Link-Import stellt das Add-on keine Netzwerkanfragen. Beim Link-Import lädt der Browser die vom Nutzer eingefügte Datei direkt vom angegebenen Server; dort gelten die Bedingungen des jeweiligen Servers. Das Add-on speichert ausschließlich die Tab-ID der geöffneten App (chrome.storage.session), um einen Klick auf das Symbol auf den bereits offenen Tab zu lenken. Der Zugriff auf http(s)-Adressen ist optional und wird erst beim ersten Link-Import erfragt; er dient allein dem Laden der eingefügten Adresse. Beim Aufruf der gehosteten Website fallen technisch übliche Zugriffsdaten beim Hosting an.
```

## Support (Felder „Support Email“ / „Support Site“ / „Homepage“)

| Feld | Eintrag |
| --- | --- |
| Support Email | `Mail.oooxo@gmx.de` |
| Support Site | <https://github.com/b3taisadonna/audio-konverter/issues> |
| Homepage | <https://audio-konverter-1drbu2.freebuff.site> |

AMO verlangt eine erreichbare Support-Adresse; Rückfragen der Prüfung landen dort. Die Adresse erscheint öffentlich im Store-Eintrag – prüfe vor dem Absenden, dass sie weiterhin erreichbar ist und du sie für Store-Rückfragen nutzen willst.

## Screenshots (Feld „Screenshots“, Reihenfolge)

| Datei | Zeigt |
| --- | --- |
| `screenshots/01-start.png` | Startbildschirm mit Ablagefläche, Link-Import und Formatwahl |
| `screenshots/02-konvertiert.png` | Warteschlange nach der Konvertierung: drei Titel mit ID3-Angaben, Ausgabegröße, Download-Schalter und Playlist-Leiste |
| `screenshots/03-links.png` | Link-Import mit eingefügten Adressen und die daraus entstandene Warteschlange |

Alle drei sind 1280×800 PNG (AMO-Empfehlung) und zeigen die echte App mit drei Testtiteln, die im Browser konvertiert wurden – keine Montage, keine nachgestellten Statuszeilen. Die Aufnahmen entstehen mit dem Dev-Server bei 1280×800; sie liegen wie das Quellpaket nicht im Repository, sondern im Arbeitsverzeichnis (`store/amo/screenshots/`).

## Icon (Feld „Icon“)

AMO zieht das 128-px-Icon aus dem Paket (`icons/icon128.png`, erzeugt von `tools/make-icons.mjs`). Eine Kopie liegt als `store/amo/icon-128.png` für den Store-Eintrag bereit.
