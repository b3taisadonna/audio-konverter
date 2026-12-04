# Hinweise zu fremden Komponenten

Der Audio-Konverter bündelt genau eine fremde Bibliothek. Diese Datei hält Herkunft, Version und Lizenz fest; die vollständigen Lizenztexte liegen im Repository.

## @breezystack/lamejs 1.2.7 – LGPL-3.0

| | |
| --- | --- |
| Zweck | MP3-Kodierung (`Mp3Encoder`), einzige Laufzeit-Abhängigkeit |
| Version | 1.2.7 (festgeschrieben in `package-lock.json`) |
| Lizenz | GNU Lesser General Public License 3.0 (LGPL-3.0) |
| Bezug | <https://www.npmjs.com/package/@breezystack/lamejs> · <https://github.com/zhuker/lamejs> |
| Ursprung | LAME, <https://lame.sourceforge.io/> |
| Volltext | [`licenses/LGPL-3.0.txt`](licenses/LGPL-3.0.txt) – gilt zusammen mit [`LICENSE`](LICENSE) (GPL-3.0) |
| Änderungen | keine – die Bibliothek wird unverändert aus `node_modules` gebündelt |

Das npm-Paket legt nur einen kurzen FAQ-Auszug als `LICENSE` bei und liefert keinen LGPL-Volltext mit. Deshalb liegt der vollständige Text unter `licenses/LGPL-3.0.txt` im Repository und wird mit jedem Quellpaket ausgeliefert.

**Was das praktisch bedeutet:** Wer die App, die Website oder die Erweiterungspakete weitergibt, muss die Lizenz- und Herkunftshinweise mitgeben. Der Quellcode ist öffentlich und der Build ist reproduzierbar (`npm ci && npm run build:ext`, siehe [`store/amo/reviewer-notes.md`](store/amo/reviewer-notes.md#build-from-source)); damit lässt sich die gebündelte Bibliothek gegen eine eigene Fassung tauschen, wie es die LGPL verlangt.

Das Projekt selbst steht unter GPL-3.0-or-later (siehe [`LICENSE`](LICENSE)). GPL-3.0 und LGPL-3.0 sind nach der Kompatibilitätsliste der FSF miteinander verträglich; die Kombination aus beidem ist der übliche Weg für Werkzeuge, die LAME einbinden.
