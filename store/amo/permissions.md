# Berechtigungen – Begründung

Zwei Fassungen: eine für Nutzer (deutsch, steht so auch in der Beschreibung und in der Datenschutzerklärung) und eine für die Prüfung (englisch, gehört in „Notes to reviewer“).

## Für Nutzer (deutsch)

**Website-Zugriff (optional, `http://*/*` und `https://*/*`)**
Den braucht ausschließlich der Link-Import. Firefox fragt einmalig danach, wenn du zum ersten Mal auf **Importieren** klickst – vorher hat die Erweiterung keinen Zugriff auf Web-Adressen. Mit der Freigabe darf sie die von dir eingefügte Adresse auch dann laden, wenn der fremde Server das Laden aus dem Browser (CORS) nicht erlaubt; ohne Freigabe funktioniert der Import nur bei Servern, die CORS erlauben. Die Erweiterung liest keine Seiten, fügt nichts ein und verändert keine Anfragen. Du kannst die Erlaubnis jederzeit in den Einstellungen der Erweiterung entziehen; lehnst du ab, erklärt die App das und verweist auf Herunterladen und Ziehen der Datei.

**Speicher (`storage`)**
Gespeichert wird ein einziger Wert: die ID des geöffneten App-Tabs, damit ein Klick auf das Symbol den bereits offenen Tab fokussiert statt einen zweiten zu öffnen. Der Wert liegt im Sitzungsspeicher und verschwindet mit dem Browser; Dateien, Verlauf oder Einstellungen von Websites werden nicht gespeichert.

**Nicht angefordert:** `tabs` (es werden nur Tab- und Fenster-IDs benutzt, keine Adressen oder Titel), `history`, `bookmarks`, `cookies`, `scripting`, `webRequest`.

## Für die Prüfung (englisch)

**`optional_host_permissions`: why broad patterns, why optional, why not `activeTab`**

- The add-on's only network operation is downloading the audio file the user pasted into the import field. Foreign servers frequently do not send `Access-Control-Allow-Origin`, so without host access that `fetch()` fails and the feature is unusable for exactly the case it exists for (e.g. a private webspace with an M3U playlist).
- The origins are declared as `http://*/*` and `https://*/*` because the target host is arbitrary user input; neither Chrome nor Firefox accepts origins that are not declared in the manifest, and declaring a fixed list would only cover some hosts.
- The request happens in `startLinkImport()` (`src/main.ts`), called synchronously from the click handler of the **Importieren** button and from `Ctrl`/`Cmd`+`Enter` in the textarea — a user gesture, as both browsers require. It is wrapped in `try`/`catch` and a rejected promise is treated as “declined”; in that case the add-on shows an explanation and performs no request.
- `activeTab` does not help here: the app runs as an extension page (`app/index.html`), not as a content script, and the URL comes from a textarea rather than from the active tab. `tabs` is not requested either — `background.js` only reads `tab.id`/`tab.windowId`.
- The grant is not used for anything except that fetch: no content scripts, no `scripting`, no `webRequest`, no reading of page content, no modification of requests. Search for `permissions.request` and `fetch(` in the source to confirm the two call sites.
- The add-on works without the grant, minus link imports from non-CORS servers, and the permission can be revoked in the add-on's settings at any time.

**`storage`**

`chrome.storage.session` holds one key (`appTab`) with the tab id, so a second click on the toolbar icon focuses the existing app tab. It is cleared on `chrome.tabs.onRemoved` for that tab and never written to disk.

**Data collection**

`browser_specific_settings.gecko.data_collection_permissions.required = ["none"]`. No telemetry, no identifiers, no remote logging. The only outbound request is the user-initiated download described above, sent without credentials to the target host.
