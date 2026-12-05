# Berechtigungen – Begründung

Zwei Fassungen: eine für Nutzer (deutsch, steht so auch in der Beschreibung und in der Datenschutzerklärung) und eine für die Prüfung (englisch, gehört in „Notes to reviewer“).

## Für Nutzer (deutsch)

**Website-Zugriff (optional, `http://*/*` und `https://*/*`)**
Den braucht ausschließlich der Link-Import. Firefox fragt einmalig danach, wenn du zum ersten Mal auf **Importieren** klickst – vorher hat die Erweiterung keinen Zugriff auf Web-Adressen. Ohne Freigabe lädt sie nichts: Der Import wartet auf den Dialog. Erst mit der Freigabe lädt sie die von dir eingefügte Adresse – auch dann, wenn der fremde Server das Laden aus dem Browser (CORS) nicht erlaubt. Die Erweiterung liest keine Seiten, fügt nichts ein und verändert keine Anfragen. Du kannst die Erlaubnis jederzeit in den Einstellungen der Erweiterung entziehen; lehnst du ab, erklärt die App das und verweist auf Herunterladen und Ziehen der Datei.

**Speicher (`storage`)**
Gespeichert wird ein einziger Wert: die ID des geöffneten App-Tabs, damit ein Klick auf das Symbol den bereits offenen Tab fokussiert statt einen zweiten zu öffnen. Der Wert liegt im Sitzungsspeicher und verschwindet mit dem Browser. Die App selbst legt ihre Einstellungen (Format, Bitrate), die Design-Wahl und den Verlauf der letzten 50 Konvertierungen im `localStorage` der eigenen Seite ab; das läuft nicht über diese Berechtigung, enthält keine Audiodaten und lässt sich über „Verlauf leeren“ oder beim Löschen der Websitedaten entfernen.

**Nicht angefordert:** `tabs` (es werden nur Tab- und Fenster-IDs benutzt, keine Adressen oder Titel), `history`, `bookmarks`, `cookies`, `scripting`, `webRequest`.

## Für die Prüfung (englisch)

**`optional_host_permissions`: why broad patterns, why optional, why not `activeTab`**

- The add-on's only network operation is downloading the audio file the user pasted into the import field. Foreign servers frequently do not send `Access-Control-Allow-Origin`, so a `fetch()` without host access would fail for exactly the case the feature exists for (e.g. a private webspace with an M3U playlist). Without the grant the add-on therefore makes no request at all: the import waits for the dialog, and a decline ends it with an explanation.
- The origins are declared as `http://*/*` and `https://*/*` because the target host is arbitrary user input; neither Chrome nor Firefox accepts origins that are not declared in the manifest, and declaring a fixed list would only cover some hosts.
- The request happens in `startLinkImport()` (`src/main.ts`), called synchronously from the click handler of the **Importieren** button and from `Ctrl`/`Cmd`+`Enter` in the textarea — a user gesture, as both browsers require. It is wrapped in `try`/`catch` and a rejected promise is treated as “declined”; in that case the add-on shows an explanation and performs no request.
- `activeTab` does not help here: the app runs as an extension page (`app/index.html`), not as a content script, and the URL comes from a textarea rather than from the active tab. `tabs` is not requested either — `background.js` only reads `tab.id`/`tab.windowId`.
- The grant is not used for anything except that fetch: no content scripts, no `scripting`, no `webRequest`, no reading of page content, no modification of requests. Search for `permissions.request` and `fetch(` in the source to confirm the two call sites.
- Without the grant no link import runs at all (only local files: drag and drop or the file picker), and the permission can be revoked in the add-on's settings at any time.

**`storage`**

`chrome.storage.session` holds one key (`appTab`) with the tab id, so a second click on the toolbar icon focuses the existing app tab. It is cleared on `chrome.tabs.onRemoved` for that tab and never written to disk. Separately, the app page itself keeps its settings (format, bitrate), the theme choice and the last 50 conversions (name, format, bitrate, size, timestamp — no audio data) in the `localStorage` of its own page; that is ordinary web storage, not the `storage` permission, and it can be cleared from the app or by clearing site data.

**Data collection**

`browser_specific_settings.gecko.data_collection_permissions.required = ["none"]`. No telemetry, no identifiers, no remote logging. The only outbound request is the user-initiated download described above, sent without credentials to the target host.
