import './style.css';
import { convertFile } from './worker/client';
import { createZip } from './zip';
import {
  loadHistory,
  loadSettings,
  loadTheme,
  saveHistory,
  saveSettings,
  saveTheme,
  type HistoryEntry,
  type Theme,
} from './storage';
import { emptyTags, hasTags, readId3, type Tags } from './tags';
import {
  extractUrls,
  importLink,
  importPlaylistFile,
  isPlaylistFile,
  shortUrl,
  type ImportedTrack,
} from './links';

type State = 'ready' | 'working' | 'done' | 'error';
type Format = 'mp3' | 'wav';

interface Item {
  id: number;
  file: File;
  tags: Tags;
  /** Titel und Künstler aus Playlist/Link, falls die Datei selbst keine Tags hat. */
  hintTitle?: string;
  hintArtist?: string;
  sourceUrl?: string;
  duration: number;
  state: State;
  progress: number;
  note: string;
  outUrl?: string;
  outName?: string;
  outSize?: number;
  outFormat?: Format;
  outBlob?: Blob;
}

const items: Item[] = [];
const rows = new Map<number, HTMLLIElement>();
let nextId = 1;
let busy = false;
let importing = false;
let dragDepth = 0;

let currentId: number | null = null;
let playUrl: string | null = null;
let history: HistoryEntry[] = loadHistory();

function byId<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Element #${id} fehlt`);
  return node as T;
}

const el = {
  drop: byId<HTMLDivElement>('drop'),
  picker: byId<HTMLInputElement>('picker'),
  list: byId<HTMLUListElement>('items'),
  empty: byId<HTMLParagraphElement>('empty'),
  format: byId<HTMLSelectElement>('format'),
  bitrateField: byId<HTMLLabelElement>('bitrate-field'),
  bitrate: byId<HTMLSelectElement>('bitrate'),
  convert: byId<HTMLButtonElement>('convert'),
  clear: byId<HTMLButtonElement>('clear'),
  exportBtn: byId<HTMLButtonElement>('export'),
  summary: byId<HTMLSpanElement>('summary'),
  linkInput: byId<HTMLTextAreaElement>('link-input'),
  linkAdd: byId<HTMLButtonElement>('link-add'),
  linkStatus: byId<HTMLParagraphElement>('link-status'),
  linkPaste: byId<HTMLButtonElement>('link-paste'),
  linkCount: byId<HTMLSpanElement>('link-count'),
  zip: byId<HTMLButtonElement>('zip'),
  themeToggle: byId<HTMLButtonElement>('theme-toggle'),
  historyList: byId<HTMLUListElement>('history'),
  historyCount: byId<HTMLSpanElement>('history-count'),
  historyClear: byId<HTMLButtonElement>('history-clear'),
  historyEmpty: byId<HTMLParagraphElement>('history-empty'),
  playerBar: byId<HTMLDivElement>('player-bar'),
  player: byId<HTMLAudioElement>('player'),
  pbPosition: byId<HTMLSpanElement>('pb-position'),
  pbTitle: byId<HTMLSpanElement>('pb-title'),
  prev: byId<HTMLButtonElement>('prev'),
  next: byId<HTMLButtonElement>('next'),
};

// ---------- formatting helpers ----------

function formatBytes(bytes: number): string {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const exponent = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / 1024 ** exponent;
  return `${value >= 10 || exponent === 0 ? Math.round(value) : value.toFixed(1)} ${units[exponent]}`;
}

function formatTime(seconds: number): string {
  if (!seconds || !Number.isFinite(seconds)) return '–:––';
  const total = Math.round(seconds);
  const minutes = Math.floor(total / 60);
  return `${minutes}:${String(total % 60).padStart(2, '0')}`;
}

function baseName(file: File): string {
  return file.name.replace(/\.[^.]+$/, '') || 'audio';
}

function displayTitle(item: Item): string {
  return item.tags.title || item.hintTitle || baseName(item.file);
}

function audioLike(file: File): boolean {
  return (
    file.type.startsWith('audio/') ||
    /\.(mp3|wav|m4a|aac|flac|ogg|oga|opus|webm|aiff?|wma)$/i.test(file.name)
  );
}

// ---------- probing ----------

function readDuration(file: File): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    let settled = false;

    const finish = (value: number) => {
      if (settled) return;
      settled = true;
      URL.revokeObjectURL(url);
      audio.removeAttribute('src');
      resolve(value);
    };

    audio.preload = 'metadata';
    audio.addEventListener('loadedmetadata', () => {
      finish(Number.isFinite(audio.duration) ? audio.duration : 0);
    });
    audio.addEventListener('error', () => finish(0));
    window.setTimeout(() => finish(Number.isFinite(audio.duration) ? audio.duration : 0), 4000);
    audio.src = url;
  });
}

async function readTags(file: File): Promise<Tags> {
  try {
    const head = await file.slice(0, Math.min(file.size, 512 * 1024)).arrayBuffer();
    return readId3(head);
  } catch {
    return emptyTags();
  }
}

// ---------- rendering ----------

function buildRow(item: Item): HTMLLIElement {
  const row = document.createElement('li');
  row.className = 'row';
  row.dataset.id = String(item.id);
  row.innerHTML = `
    <button class="icon-btn play-btn" type="button" title="Abspielen" aria-label="Abspielen">▶</button>
    <div class="row-main">
      <div class="row-title">
        <span class="row-index"></span>
        <span class="row-name"></span>
      </div>
      <div class="row-meta"></div>
      <div class="row-tags"></div>
    </div>
    <div class="row-side">
      <span class="chip"></span>
      <a class="dl" hidden>Download</a>
      <button class="icon-btn act up" type="button" title="Nach oben" aria-label="Nach oben">↑</button>
      <button class="icon-btn act down" type="button" title="Nach unten" aria-label="Nach unten">↓</button>
      <button class="icon-btn act remove" type="button" title="Entfernen" aria-label="Entfernen">✕</button>
    </div>
    <div class="bar" hidden><span></span></div>
  `;
  return row;
}

function updateMeta(item: Item): void {
  const row = rows.get(item.id);
  if (!row) return;

  const name = row.querySelector('.row-name');
  const meta = row.querySelector('.row-meta');
  const tags = row.querySelector('.row-tags');
  if (name) name.textContent = item.file.name;

  if (meta) {
    const parts = [formatBytes(item.file.size)];
    if (item.duration) parts.push(formatTime(item.duration));
    parts.push(item.file.type ? item.file.type.replace('audio/', '').toUpperCase() : 'Audio');
    meta.textContent = parts.join(' · ');
  }

  if (tags) {
    if (hasTags(item.tags)) {
      const bits: string[] = [];
      if (item.tags.artist) bits.push(item.tags.artist);
      if (item.tags.album) bits.push(item.tags.album);
      if (item.tags.year) bits.push(item.tags.year);
      const suffix = bits.map((value) => value.replace(/[<>&]/g, '')).join(' · ');
      tags.innerHTML = `<b></b>${suffix ? ` — ${suffix}` : ''}`;
      const strong = tags.querySelector('b');
      if (strong) strong.textContent = displayTitle(item);
    } else if (item.sourceUrl) {
      tags.textContent = `Importiert von ${shortUrl(item.sourceUrl)}`;
    } else {
      tags.textContent = 'Keine ID3-Tags gefunden – Dateiname wird als Titel verwendet';
    }
  }
}

function updateStatus(item: Item): void {
  const row = rows.get(item.id);
  if (!row) return;

  const chip = row.querySelector<HTMLSpanElement>('.chip');
  const link = row.querySelector<HTMLAnchorElement>('.dl');
  const bar = row.querySelector<HTMLDivElement>('.bar');
  const fill = bar?.querySelector<HTMLSpanElement>('span');

  if (chip) {
    chip.className = `chip ${item.state === 'ready' ? '' : item.state}`.trim();
    chip.textContent =
      item.state === 'ready'
        ? 'Bereit'
        : item.state === 'working'
          ? `Konvertiere ${Math.round(item.progress * 100)} %`
          : item.state === 'done'
            ? `${(item.outFormat ?? 'mp3').toUpperCase()} · ${formatBytes(item.outSize ?? 0)}`
            : 'Fehler';
    if (item.state === 'error' && item.note) chip.title = item.note;
    else chip.removeAttribute('title');
  }

  if (link) {
    if (item.state === 'done' && item.outUrl) {
      link.hidden = false;
      link.href = item.outUrl;
      link.download = item.outName ?? 'audio';
    } else {
      link.hidden = true;
      link.removeAttribute('href');
    }
  }

  if (bar && fill) {
    bar.hidden = item.state !== 'working' && item.state !== 'done';
    fill.style.width = `${Math.round((item.state === 'done' ? 1 : item.progress) * 100)}%`;
  }

  if (item.state === 'error' && item.note) {
    const meta = row.querySelector('.row-meta');
    if (meta) meta.textContent = item.note;
  }
}

function renumber(): void {
  items.forEach((item, index) => {
    const target = rows.get(item.id)?.querySelector('.row-index');
    if (target) target.textContent = `${index + 1}.`;
  });
}

function updatePlayerInfo(): void {
  const item = currentId === null ? undefined : items.find((entry) => entry.id === currentId);
  el.playerBar.hidden = currentId === null;

  if (!item) {
    el.pbPosition.textContent = 'Playlist';
    el.pbTitle.textContent = 'Kein Titel geladen';
    return;
  }

  const position = items.indexOf(item) + 1;
  el.pbPosition.textContent = `Playlist · ${position} / ${items.length}`;
  el.pbTitle.textContent = item.tags.artist
    ? `${displayTitle(item)} — ${item.tags.artist}`
    : displayTitle(item);
}

function renderPlayState(): void {
  const playing = !el.player.paused && currentId !== null;

  for (const [id, row] of rows) {
    const button = row.querySelector<HTMLButtonElement>('.play-btn');
    if (!button) continue;
    const isActive = playing && id === currentId;
    button.textContent = isActive ? '⏸' : '▶';
    button.classList.toggle('active', isActive);
    button.title = isActive ? 'Pause' : 'Abspielen';
  }

  updatePlayerInfo();
}

function syncAll(): void {
  const finished = items.filter((item) => item.state === 'done').length;
  const totalBytes = items.reduce((sum, item) => sum + item.file.size, 0);

  el.empty.hidden = items.length > 0;
  el.clear.disabled = busy || importing || items.length === 0;
  el.convert.disabled = busy || importing || items.length === 0;
  el.exportBtn.disabled = items.length === 0;
  el.linkAdd.disabled = importing;
  el.zip.disabled = busy || !items.some((item) => item.state === 'done' && item.outBlob);
  el.format.disabled = busy;
  el.bitrate.disabled = busy;
  el.bitrateField.hidden = el.format.value !== 'mp3';

  for (const row of rows.values()) {
    const up = row.querySelector<HTMLButtonElement>('.up');
    const down = row.querySelector<HTMLButtonElement>('.down');
    const remove = row.querySelector<HTMLButtonElement>('.remove');
    if (up) up.disabled = busy;
    if (down) down.disabled = busy;
    if (remove) remove.disabled = busy;
  }

  if (items.length === 0) {
    el.summary.textContent = 'Keine Dateien';
    return;
  }

  const parts = [`${items.length} ${items.length === 1 ? 'Datei' : 'Dateien'}`, formatBytes(totalBytes)];
  if (finished) parts.push(`${finished} fertig`);
  if (busy) parts.push('arbeitet …');
  el.summary.textContent = parts.join(' · ');
}

// ---------- playlist ----------

function stopPlayback(): void {
  el.player.pause();
  el.player.removeAttribute('src');
  el.player.load();
  if (playUrl) {
    URL.revokeObjectURL(playUrl);
    playUrl = null;
  }
  currentId = null;
  renderPlayState();
}

async function playItem(item: Item): Promise<void> {
  if (playUrl) URL.revokeObjectURL(playUrl);
  currentId = item.id;
  playUrl = URL.createObjectURL(item.file);
  el.player.src = playUrl;
  el.playerBar.hidden = false;
  renderPlayState();

  try {
    await el.player.play();
  } catch {
    // Autoplay kann blockiert werden – der Nutzer hat dann selbst auf Play gedrückt.
  }
  renderPlayState();
}

function toggleItem(item: Item): void {
  if (currentId === item.id && el.player.currentSrc) {
    if (el.player.paused) void el.player.play();
    else el.player.pause();
    renderPlayState();
    return;
  }
  void playItem(item);
}

function stepPlaylist(delta: number): void {
  if (items.length === 0) return;
  const index = items.findIndex((item) => item.id === currentId);

  if (index < 0) {
    void playItem(delta > 0 ? items[0] : items[items.length - 1]);
    return;
  }

  const nextIndex = (index + delta + items.length) % items.length;
  void playItem(items[nextIndex]);
}

function moveItem(id: number, delta: number): void {
  if (busy || importing) return;
  const index = items.findIndex((item) => item.id === id);
  if (index < 0) return;
  const target = index + delta;
  if (target < 0 || target >= items.length) return;

  const [item] = items.splice(index, 1);
  items.splice(target, 0, item);

  for (const entry of items) {
    const row = rows.get(entry.id);
    if (row) el.list.append(row);
  }

  renumber();
  updatePlayerInfo();
  syncAll();
}

function removeItem(id: number): void {
  if (busy || importing) return;
  const index = items.findIndex((item) => item.id === id);
  if (index < 0) return;

  const [item] = items.splice(index, 1);
  releaseOutput(item);
  rows.get(id)?.remove();
  rows.delete(id);

  if (currentId === id) stopPlayback();

  renumber();
  renderPlayState();
  syncAll();
}

function exportPlaylist(): void {
  if (items.length === 0) return;

  const lines = ['#EXTM3U'];
  for (const item of items) {
    const title = displayTitle(item);
    const artist = item.tags.artist ? `${item.tags.artist} - ` : '';
    lines.push(`#EXTINF:${Math.round(item.duration)},${artist}${title}`);
    lines.push(item.outName ?? item.file.name);
  }

  const blob = new Blob([`${lines.join('\n')}\n`], { type: 'audio/x-mpegurl' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'playlist.m3u';
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// ---------- intake ----------

interface ItemHints {
  title?: string;
  artist?: string;
  sourceUrl?: string;
}

function createItem(file: File, hints: ItemHints = {}): Item {
  return {
    id: nextId++,
    file,
    tags: emptyTags(),
    hintTitle: hints.title,
    hintArtist: hints.artist,
    sourceUrl: hints.sourceUrl,
    duration: 0,
    state: 'ready',
    progress: 0,
    note: '',
  };
}

function appendItem(item: Item): void {
  items.push(item);

  const row = buildRow(item);
  rows.set(item.id, row);
  el.list.append(row);

  updateMeta(item);
  updateStatus(item);

  void Promise.all([readDuration(item.file), readTags(item.file)]).then(([duration, tags]) => {
    item.duration = duration;
    // Angaben aus Playlist/Link nur ergänzen, nie überschreiben.
    item.tags = {
      ...tags,
      title: tags.title || item.hintTitle || '',
      artist: tags.artist || item.hintArtist || '',
    };
    updateMeta(item);
    updatePlayerInfo();
  });
}

async function addFiles(files: FileList | File[]): Promise<void> {
  const incoming = Array.from(files);
  if (incoming.length === 0) return;

  const audio: File[] = [];
  const playlists: File[] = [];

  // Playlist zuerst prüfen: `.m3u` kommt je nach System auch als audio/x-mpegurl.
  for (const file of incoming) {
    if (await isPlaylistFile(file)) playlists.push(file);
    else if (audioLike(file)) audio.push(file);
  }

  if (audio.length === 0 && playlists.length === 0) return;

  for (const file of audio) appendItem(createItem(file));
  renumber();
  syncAll();

  if (playlists.length > 0) await importDroppedPlaylists(playlists);
}

/** Playlist-Dateien, die ins Fenster gezogen wurden, über die Statuszeile importieren. */
async function importDroppedPlaylists(files: File[]): Promise<void> {
  if (importing) {
    setLinkStatus('Es läuft bereits ein Import – bitte kurz warten.', 'error');
    return;
  }

  importing = true;
  syncAll();

  let added = 0;
  const failures: string[] = [];

  for (const file of files) {
    setLinkStatus(`Playlist ${file.name} …`, 'busy');

    try {
      const result = await importPlaylistFile(file, {
        report: (message) => setLinkStatus(`Playlist ${file.name}: ${message}`, 'busy'),
        onTrack: (track: ImportedTrack) => {
          appendItem(createItem(track.file, track));
          renumber();
          syncAll();
        },
      });
      added += result.added;
      for (const failure of result.failures) failures.push(`${file.name}: ${failure}`);
    } catch (error) {
      const reason = error instanceof Error && error.message ? error.message : 'Unbekannter Fehler';
      failures.push(`${file.name}: ${reason}`);
    }
  }

  importing = false;
  renumber();
  syncAll();

  if (added > 0) {
    const done = `${added} Titel aus Playlist importiert.`;
    setLinkStatus(
      failures.length > 0 ? `${done} Nicht geladen: ${failureText(failures)}` : done,
      failures.length > 0 ? 'error' : 'ok',
    );
  } else {
    setLinkStatus(`Nicht geladen: ${failureText(failures)}`, 'error');
  }
}

// ---------- link import ----------

function setLinkStatus(text: string, state: 'idle' | 'busy' | 'ok' | 'error' = 'idle'): void {
  el.linkStatus.textContent = text;
  el.linkStatus.className = `links-status ${state}`.trim();
  el.linkStatus.hidden = text === '';
}

function failureText(failures: string[]): string {
  const rest = failures.length > 3 ? ` · … und ${failures.length - 3} weitere` : '';
  return `${failures.slice(0, 3).join(' · ')}${rest}`;
}

/** Zählt beim Tippen dieselben Adressen, die der Import später verarbeitet. */
function updateLinkCount(): void {
  const count = extractUrls(el.linkInput.value).length;
  el.linkCount.textContent = count === 1 ? '1 Link' : `${count} Links`;
}

/**
 * „Einfügen“ liest die Zwischenablage. Das darf nicht jeder Browser ohne
 * Nachfrage; dann bleibt der Hinweis auf die Tastenkombination.
 */
async function pasteLinks(): Promise<void> {
  el.linkInput.focus();
  try {
    const text = await navigator.clipboard.readText();
    if (!text.trim()) {
      setLinkStatus('Die Zwischenablage enthält keinen Text.', 'error');
      return;
    }
    el.linkInput.value = text.trim();
    updateLinkCount();
    setLinkStatus('', 'idle');
  } catch {
    setLinkStatus(
      'Die Zwischenablage lässt sich hier nicht lesen – bitte mit Strg+V (⌘V) einfügen.',
      'error',
    );
  }
}

/** Alle fertigen Dateien gesammelt als ZIP – gepackt im Browser, ohne Server. */
async function downloadZip(): Promise<void> {
  if (busy || importing) return;
  const finished = items.filter((item) => item.state === 'done' && item.outBlob);
  if (finished.length === 0) return;

  const label = el.zip.textContent ?? 'Alle als ZIP';
  el.zip.disabled = true;
  el.zip.textContent = 'ZIP wird gepackt …';

  try {
    const archive = await createZip(
      finished.map((item) => ({
        name: item.outName ?? `${baseName(item.file)}.${item.outFormat ?? 'mp3'}`,
        blob: item.outBlob as Blob,
      })),
    );
    const url = URL.createObjectURL(archive);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'audio-konverter.zip';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    const count = `${finished.length} ${finished.length === 1 ? 'Datei' : 'Dateien'}`;
    setLinkStatus(`${count} als ZIP gepackt.`, 'ok');
  } catch (error) {
    const reason = error instanceof Error && error.message ? error.message : 'Unbekannter Fehler';
    setLinkStatus(`ZIP konnte nicht erstellt werden: ${reason}`, 'error');
  } finally {
    el.zip.textContent = label;
    syncAll();
  }
}

/**
 * Host-Zugriff für den Link-Import. Die Erweiterungen fordern ihn optional an:
 * der Dialog erscheint beim ersten Import, danach gilt die Erlaubnis weiter.
 * Nur damit darf eine eingefügte Adresse auch ohne CORS-Freigabe geladen werden.
 */
const HOST_ORIGINS = ['http://*/*', 'https://*/*'];

const PERMISSION_ASKED = 'Warte auf die Freigabe für Web-Adressen im Browser-Dialog …';

const PERMISSION_DENIED =
  'Ohne Zugriff auf Web-Adressen kann die Erweiterung den Link nicht laden. Erlaube ihn im Dialog beim nächsten Import (oder in den Einstellungen der Erweiterung) – oder lade die Datei herunter und ziehe sie hierher.';

interface PermissionsApi {
  request: (permissions: { origins: string[] }) => Promise<boolean>;
  contains?: (permissions: { origins: string[] }) => Promise<boolean>;
}

function extensionPermissions(): PermissionsApi | null {
  const scope = globalThis as {
    browser?: { permissions?: PermissionsApi };
    chrome?: { permissions?: PermissionsApi };
  };
  const api = scope.browser?.permissions ?? scope.chrome?.permissions;
  return api && typeof api.request === 'function' ? api : null;
}

/**
 * Startet den Link-Import. In der Erweiterung zuerst die Berechtigungsabfrage –
 * sie muss synchron im Klick-Handler laufen, sonst zeigt der Browser keinen
 * Dialog. Bereits erteilte Rechte beantwortet `request` sofort mit `true`.
 */
let permissionPending = false;

function startLinkImport(): void {
  const permissions = extensionPermissions();
  if (!permissions) {
    // Im Browser-Tab ohne Erweiterung: kein Host-Zugriff nötig, der Server muss CORS erlauben.
    void importFromLinks();
    return;
  }
  // Solange ein Dialog offen ist, keine zweite Abfrage starten: der zweite
  // Aufruf stünde außerhalb der Nutzergeste und würde als „abgelehnt“ enden.
  if (permissionPending) return;
  permissionPending = true;

  let answer: Promise<boolean>;
  try {
    answer = Promise.resolve(permissions.request({ origins: HOST_ORIGINS }));
  } catch {
    answer = Promise.resolve(false);
  }

  setLinkStatus(PERMISSION_ASKED, 'busy');

  const finish = (granted: boolean): void => {
    permissionPending = false;
    if (granted) void importFromLinks();
    else setLinkStatus(PERMISSION_DENIED, 'error');
  };

  /**
   * `request` antwortet in Chrome auch dann `false`, wenn die Freigabe erteilt
   * wurde (etwa weil der Dialog erst nach einem zweiten Klick beantwortet
   * wurde). Deshalb vor der Ablehnungsmeldung den tatsächlichen Stand prüfen.
   */
  const confirm = (): void => {
    if (!permissions.contains) {
      finish(false);
      return;
    }
    permissions.contains({ origins: HOST_ORIGINS }).then(
      (has) => finish(has),
      () => finish(false),
    );
  };

  void answer.then((granted) => {
    if (granted) finish(true);
    else confirm();
  }, confirm);
}

async function importFromLinks(): Promise<void> {
  if (importing || busy) return;

  const urls = extractUrls(el.linkInput.value);
  if (urls.length === 0) {
    setLinkStatus('Bitte mindestens einen Link mit http:// oder https:// einfügen.', 'error');
    return;
  }

  importing = true;
  syncAll();

  let added = 0;
  const failures: string[] = [];

  for (let index = 0; index < urls.length; index += 1) {
    const url = urls[index];
    const prefix = urls.length > 1 ? `${index + 1}/${urls.length} · ` : '';

    try {
      const result = await importLink(url, {
        report: (message) => setLinkStatus(`${prefix}${message}`, 'busy'),
        onTrack: (track: ImportedTrack) => {
          appendItem(createItem(track.file, track));
          renumber();
          syncAll();
        },
      });
      added += result.added;
      for (const failure of result.failures) failures.push(`${shortUrl(url)}: ${failure}`);
    } catch (error) {
      const reason = error instanceof Error && error.message ? error.message : 'Unbekannter Fehler';
      failures.push(`${shortUrl(url)}: ${reason}`);
    }
  }

  importing = false;
  renumber();
  syncAll();

  if (added > 0) {
    el.linkInput.value = '';
    const done = `${added} Titel importiert.`;
    setLinkStatus(
      failures.length > 0 ? `${done} Nicht geladen: ${failureText(failures)}` : done,
      failures.length > 0 ? 'error' : 'ok',
    );
  } else {
    setLinkStatus(`Nicht geladen: ${failureText(failures)}`, 'error');
  }
}

// ---------- Design, Einstellungen, Verlauf ----------

function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  const dark = theme === 'dark';
  el.themeToggle.setAttribute('aria-pressed', String(dark));
  el.themeToggle.setAttribute(
    'aria-label',
    dark ? 'Helles Design einschalten' : 'Dunkles Design einschalten',
  );
}

/** Gespeicherte Wahl gewinnt, sonst entscheidet die Systemeinstellung. */
function initialTheme(): Theme {
  const saved = loadTheme();
  if (saved) return saved;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function restoreSettings(): void {
  const saved = loadSettings();
  if (saved.format === 'mp3' || saved.format === 'wav') el.format.value = saved.format;
  if (saved.bitrate && [128, 192, 256, 320].includes(saved.bitrate)) {
    el.bitrate.value = String(saved.bitrate);
  }
}

function storeSettings(): void {
  saveSettings({
    format: el.format.value === 'wav' ? 'wav' : 'mp3',
    bitrate: Number(el.bitrate.value) || 320,
  });
}

function historyTime(at: number): string {
  return new Date(at).toLocaleString('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function renderHistory(): void {
  el.historyList.replaceChildren();
  el.historyEmpty.hidden = history.length > 0;
  el.historyClear.disabled = history.length === 0;
  el.historyCount.textContent =
    history.length === 0
      ? 'Noch keine Konvertierungen'
      : `${history.length} ${history.length === 1 ? 'Eintrag' : 'Einträge'}`;

  for (const entry of history) {
    const row = document.createElement('li');
    row.className = 'history-row';

    const name = document.createElement('span');
    name.className = 'history-name';
    name.textContent = entry.name;
    name.title = entry.name;

    const meta = document.createElement('span');
    meta.className = 'history-meta';
    const bits = [entry.format.toUpperCase()];
    if (entry.format === 'mp3' && entry.kbps) bits.push(`${entry.kbps} kbps`);
    bits.push(formatBytes(entry.size), historyTime(entry.at));
    meta.textContent = bits.join(' · ');

    row.append(name, meta);
    el.historyList.append(row);
  }
}

function addHistory(entry: HistoryEntry): void {
  history = [entry, ...history].slice(0, 50);
  saveHistory(history);
  renderHistory();
}

// ---------- conversion ----------

function releaseOutput(item: Item): void {
  if (item.outUrl) URL.revokeObjectURL(item.outUrl);
  item.outUrl = undefined;
  item.outName = undefined;
  item.outSize = undefined;
  item.outFormat = undefined;
  item.outBlob = undefined;
}

function finish(item: Item, blob: Blob, name: string, format: Format, kbps: number): void {
  releaseOutput(item);
  item.outUrl = URL.createObjectURL(blob);
  item.outName = name;
  item.outSize = blob.size;
  item.outFormat = format;
  item.outBlob = blob;
  item.state = 'done';
  item.progress = 1;
  addHistory({ name, format, kbps, size: blob.size, at: Date.now() });
}

async function convertAll(): Promise<void> {
  if (busy) return;

  const format = el.format.value as Format;
  const kbps = Number(el.bitrate.value);
  const pending = items.filter((item) => item.state !== 'done' || item.outFormat !== format);
  if (pending.length === 0) return;

  busy = true;
  syncAll();

  for (const item of pending) {
    item.state = 'working';
    item.progress = 0;
    item.note = '';
    // Zeilen-Info wiederherstellen, falls zuvor ein Fehlertext dort stand.
    updateMeta(item);
    updateStatus(item);
    syncAll();

    try {
      const result = await convertFile(
        { file: item.file, format, kbps, tags: item.tags },
        (progress) => {
          item.progress = progress;
          updateStatus(item);
        },
      );
      finish(item, result.blob, `${baseName(item.file)}.${format}`, format, kbps);
    } catch (error) {
      releaseOutput(item);
      item.state = 'error';
      item.note =
        error instanceof Error && error.message
          ? error.message
          : 'Datei konnte nicht dekodiert werden';
    }

    updateStatus(item);
    syncAll();
  }

  busy = false;
  syncAll();
}

function clearAll(): void {
  if (busy || importing) return;
  stopPlayback();
  for (const item of items) releaseOutput(item);
  items.length = 0;
  rows.clear();
  el.list.replaceChildren();
  syncAll();
}

// ---------- events ----------

el.drop.addEventListener('click', () => el.picker.click());
el.drop.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    el.picker.click();
  }
});

el.picker.addEventListener('change', () => {
  if (el.picker.files) void addFiles(el.picker.files);
  el.picker.value = '';
});

el.drop.addEventListener('dragenter', (event) => {
  event.preventDefault();
  dragDepth += 1;
  el.drop.classList.add('dragging');
});

el.drop.addEventListener('dragover', (event) => {
  event.preventDefault();
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
});

el.drop.addEventListener('dragleave', () => {
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) el.drop.classList.remove('dragging');
});

el.drop.addEventListener('drop', (event) => {
  event.preventDefault();
  dragDepth = 0;
  el.drop.classList.remove('dragging');

  if (event.dataTransfer?.files && event.dataTransfer.files.length > 0) {
    void addFiles(event.dataTransfer.files);
    return;
  }

  // Ein Link (oder mehrere) aus einem anderen Tab/Fenster gezogen.
  const text = droppedText(event);
  if (extractUrls(text).length === 0) return;

  el.linkInput.value = text.trim();
  // Der Drop ist eine Nutzergeste: Der Berechtigungsdialog darf hier aufgehen.
  startLinkImport();
});

function droppedText(event: DragEvent): string {
  const data = event.dataTransfer;
  if (!data) return '';

  const types = Array.from(data.types ?? []);
  if (types.includes('text/uri-list')) {
    const list = data.getData('text/uri-list');
    if (list.trim()) return list;
  }

  return types.includes('text/plain') ? data.getData('text/plain') : '';
}

el.list.addEventListener('click', (event) => {
  const target = event.target as HTMLElement;
  const row = target.closest<HTMLLIElement>('.row');
  if (!row) return;

  const item = items.find((entry) => entry.id === Number(row.dataset.id));
  if (!item) return;

  if (target.closest('.play-btn')) {
    toggleItem(item);
    return;
  }
  if (target.closest('.up')) {
    moveItem(item.id, -1);
    return;
  }
  if (target.closest('.down')) {
    moveItem(item.id, 1);
    return;
  }
  if (target.closest('.remove')) {
    removeItem(item.id);
  }
});

el.player.addEventListener('play', renderPlayState);
el.player.addEventListener('pause', renderPlayState);
el.player.addEventListener('ended', () => {
  const index = items.findIndex((item) => item.id === currentId);
  if (index >= 0 && index < items.length - 1) void playItem(items[index + 1]);
  else renderPlayState();
});
el.player.addEventListener('error', () => {
  if (currentId === null) return;
  el.pbTitle.textContent = 'Titel kann nicht abgespielt werden';
});

el.prev.addEventListener('click', () => stepPlaylist(-1));
el.next.addEventListener('click', () => stepPlaylist(1));
el.linkAdd.addEventListener('click', () => startLinkImport());
el.linkInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    startLinkImport();
  }
});
el.linkInput.addEventListener('input', updateLinkCount);
el.linkPaste.addEventListener('click', () => void pasteLinks());
el.zip.addEventListener('click', () => void downloadZip());
el.convert.addEventListener('click', () => void convertAll());
el.clear.addEventListener('click', clearAll);
el.exportBtn.addEventListener('click', exportPlaylist);
el.format.addEventListener('change', () => {
  storeSettings();
  syncAll();
});
el.bitrate.addEventListener('change', storeSettings);
el.themeToggle.addEventListener('click', () => {
  const next: Theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  applyTheme(next);
  saveTheme(next);
});
el.historyClear.addEventListener('click', () => {
  history = [];
  saveHistory(history);
  renderHistory();
});

applyTheme(initialTheme());
restoreSettings();
syncAll();
renderHistory();
updateLinkCount();
renderPlayState();
