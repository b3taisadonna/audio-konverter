/**
 * Import von Links: einzelne Audiodateien (MP3, WAV, M4A, FLAC, OGG …) und
 * Playlist-Dateien (M3U/M3U8 mit direkten Links, PLS).
 *
 * Der Import läuft im Browser: die Datei wird per fetch geladen und als File
 * in die Warteschlange gelegt. Streams von Musikdiensten (Spotify, YouTube …)
 * enthalten keine Audiodatei und werden mit einer klaren Meldung abgelehnt.
 */

export interface LinkTrack {
  url: string;
  title?: string;
  artist?: string;
  duration?: number;
}

export interface ImportedTrack {
  file: File;
  title?: string;
  artist?: string;
  sourceUrl: string;
}

export interface ImportHandlers {
  /** Statuszeile für die Oberfläche. */
  report: (message: string) => void;
  /** Wird für jeden geladenen Titel aufgerufen, sobald er bereit ist. */
  onTrack: (track: ImportedTrack) => void;
}

export interface ImportResult {
  added: number;
  /** Einträge, die nicht geladen werden konnten (Playlist-Teilfehler). */
  failures: string[];
}

interface Resource {
  blob: Blob;
  url: string;
  contentType: string;
  /** Dateiname aus `Content-Disposition`, falls der Server einen mitschickt. */
  fileName?: string;
}

/** Obergrenze pro Datei, damit der Browser-Speicher nicht überläuft. */
const MAX_BYTES = 250 * 1024 * 1024;

const MIME_BY_EXT: Record<string, string> = {
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  m4a: 'audio/mp4',
  mp4: 'audio/mp4',
  aac: 'audio/aac',
  flac: 'audio/flac',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  opus: 'audio/ogg',
  webm: 'audio/webm',
  aif: 'audio/aiff',
  aiff: 'audio/aiff',
};

const EXT_BY_MIME: Record<string, string> = {
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/mpeg3': 'mp3',
  'audio/x-mpeg': 'mp3',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/wave': 'wav',
  'audio/vnd.wave': 'wav',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/aac': 'aac',
  'audio/flac': 'flac',
  'audio/x-flac': 'flac',
  'audio/ogg': 'ogg',
  'audio/opus': 'opus',
  'audio/webm': 'webm',
  'audio/aiff': 'aiff',
  'audio/x-aiff': 'aiff',
};

/** Musikdienste liefern Webseiten statt Audiodateien. */
const STREAMING: Array<[string, string[]]> = [
  ['Spotify', ['spotify.com', 'spotify.link']],
  ['YouTube', ['youtube.com', 'youtu.be', 'youtube-nocookie.com']],
  ['SoundCloud', ['soundcloud.com', 'on.soundcloud.com']],
  ['Apple Music', ['music.apple.com', 'itunes.apple.com']],
  ['Deezer', ['deezer.com', 'link.deezer.com']],
  ['Tidal', ['tidal.com', 'listen.tidal.com']],
  ['Amazon Music', ['music.amazon.de', 'music.amazon.com', 'music.amazon.co.uk']],
  ['Bandcamp', ['bandcamp.com']],
];

// ---------- Texteingabe ----------

/**
 * Alle Links aus einem eingefügten Text, ohne Duplikate – vollständige Adressen
 * und solche ohne Protokoll (`beispiel.de/titel.mp3`), wie sie aus der
 * Adresszeile kopiert werden.
 */
export function extractUrls(text: string): string[] {
  const found =
    text.match(
      /(?:https?:\/\/|www\.)[^\s<>"'`]+|(?:[a-z0-9-]+\.)+[a-z]{2,}\/[^\s<>"'`]+/gi,
    ) ?? [];
  const urls: string[] = [];

  for (const raw of found) {
    const normalized = normalizeUrl(raw);
    if (normalized && !urls.includes(normalized)) urls.push(normalized);
  }

  return urls;
}

/** Link ohne Protokoll, gekürzt für Statuszeilen. */
export function shortUrl(url: string): string {
  const stripped = url.replace(/^https?:\/\//i, '');
  return stripped.length > 52 ? `${stripped.slice(0, 49)}…` : stripped;
}

export function streamingProvider(rawUrl: string): string | null {
  let host: string;
  try {
    host = new URL(rawUrl).hostname.toLowerCase();
  } catch {
    return null;
  }

  for (const [label, domains] of STREAMING) {
    if (domains.some((domain) => host === domain || host.endsWith(`.${domain}`))) return label;
  }
  return null;
}

// ---------- Playlist-Parser ----------

export function isPlaylistUrl(url: string): boolean {
  try {
    return /\.(m3u8?|pls)$/i.test(new URL(url).pathname);
  } catch {
    return false;
  }
}

export function isHls(text: string): boolean {
  return /#EXT-X-(TARGETDURATION|STREAM-INF|MEDIA-SEQUENCE|PLAYLIST-TYPE)/i.test(text);
}

export function parsePlaylist(text: string, baseUrl?: string): LinkTrack[] {
  return /\[playlist\]/i.test(text) ? parsePls(text, baseUrl) : parseM3u(text, baseUrl);
}

/** M3U/M3U8 mit direkten Dateilinks (#EXTINF: Dauer, Künstler - Titel). */
export function parseM3u(text: string, baseUrl?: string): LinkTrack[] {
  const tracks: LinkTrack[] = [];
  let pending: Omit<LinkTrack, 'url'> | null = null;

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;

    if (line.startsWith('#')) {
      if (/^#EXTINF:/i.test(line)) pending = parseExtinf(line.slice(8));
      continue;
    }

    const url = resolveUrl(line, baseUrl);
    if (!url) continue;

    tracks.push(pending ? { url, ...pending } : { url });
    pending = null;
  }

  return tracks;
}

/** PLS im INI-Format: File1=…, Title1=…, Length1=… */
export function parsePls(text: string, baseUrl?: string): LinkTrack[] {
  const entries = new Map<
    number,
    { url?: string; title?: string; artist?: string; duration?: number }
  >();

  for (const raw of text.split(/\r?\n/)) {
    const match = /^\s*([A-Za-z]+)(\d+)\s*=\s*(.*)$/.exec(raw);
    if (!match) continue;

    const key = match[1].toLowerCase();
    const index = Number(match[2]);
    const value = match[3].trim();
    if (!key || !Number.isFinite(index) || !value) continue;

    const entry = entries.get(index) ?? {};
    if (key === 'file') {
      entry.url = value;
    } else if (key === 'title') {
      const { title, artist } = splitArtistTitle(value);
      entry.title = title;
      entry.artist = artist;
    } else if (key === 'length') {
      const seconds = Number.parseInt(value, 10);
      if (Number.isFinite(seconds) && seconds > 0) entry.duration = seconds;
    }
    entries.set(index, entry);
  }

  const tracks: LinkTrack[] = [];
  for (const index of [...entries.keys()].sort((a, b) => a - b)) {
    const entry = entries.get(index);
    if (!entry?.url) continue;

    const url = resolveUrl(entry.url, baseUrl);
    if (!url) continue;

    tracks.push({ url, title: entry.title, artist: entry.artist, duration: entry.duration });
  }

  return tracks;
}

function parseExtinf(value: string): Omit<LinkTrack, 'url'> {
  const comma = value.indexOf(',');
  const durationText = (comma >= 0 ? value.slice(0, comma) : value).trim();
  const info = comma >= 0 ? value.slice(comma + 1).trim() : '';
  const seconds = Number.parseFloat(durationText);
  const { title, artist } = splitArtistTitle(info);

  return {
    title,
    artist,
    duration: Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds) : undefined,
  };
}

function splitArtistTitle(info: string): { title?: string; artist?: string } {
  const cleaned = info.replace(/^"(.*)"$/, '$1').trim();
  if (!cleaned) return {};

  const dash = cleaned.indexOf(' - ');
  if (dash > 0) {
    return {
      artist: cleaned.slice(0, dash).trim() || undefined,
      title: cleaned.slice(dash + 3).trim() || undefined,
    };
  }

  return { title: cleaned };
}

function resolveUrl(value: string, baseUrl?: string): string | null {
  const candidate = value.trim();
  if (!candidate || candidate.startsWith('#')) return null;

  try {
    const url = baseUrl ? new URL(candidate, baseUrl) : new URL(candidate);
    return /^https?:$/.test(url.protocol) ? url.toString() : null;
  } catch {
    return null;
  }
}

// ---------- Import ----------

/**
 * Lädt einen Link: ist es eine Playlist-Datei, werden alle enthaltenen Titel
 * geladen, sonst die Audiodatei selbst. Meldet Anzahl und Teilfehler zurück.
 */
export async function importLink(rawUrl: string, handlers: ImportHandlers): Promise<ImportResult> {
  const url = normalizeUrl(rawUrl);
  if (!url) throw new Error('Das ist kein gültiger http(s)-Link.');

  const provider = streamingProvider(url);
  if (provider) throw new Error(streamingMessage(provider, url));

  handlers.report(`Lade ${shortUrl(url)} …`);
  const resource = await download(url, (ratio) => {
    handlers.report(`Lade ${shortUrl(url)} … ${Math.round(ratio * 100)} %`);
  });

  const head = await readHead(resource.blob);

  if (looksLikeHtml(resource.contentType, head)) {
    throw new Error(
      'Der Link liefert eine Webseite statt einer Audiodatei. Öffne die Seite, lade den Titel herunter und ziehe die Datei hierher.',
    );
  }

  if (isPlaylistResource(resource, head)) {
    return importPlaylistText(await resource.blob.text(), resource.url, handlers);
  }

  handlers.onTrack(toImportedTrack(resource, undefined, url));
  return { added: 1, failures: [] };
}

/**
 * Importiert eine Playlist-Datei vom Rechner (M3U/M3U8/PLS). Die Einträge
 * müssen vollständige http(s)-Adressen enthalten: ohne Basis-URL gibt es
 * keinen Bezugspunkt für relative Pfade.
 */
export async function importPlaylistFile(file: File, handlers: ImportHandlers): Promise<ImportResult> {
  return importPlaylistText(await file.text(), undefined, handlers);
}

/**
 * Eine Playlist-Datei? Endung oder Inhalt entscheiden – Dateien vom Rechner
 * kommen oft ohne brauchbaren MIME-Typ an, und eine Audiodatei heißt nie so.
 */
export async function isPlaylistFile(file: File): Promise<boolean> {
  if (/\.(m3u8?|pls)$/i.test(file.name)) return true;

  try {
    const head = (await file.slice(0, 2048).text()).replace(/^\uFEFF/, '').trimStart();
    return /^#EXTM3U/i.test(head) || /^\[playlist\]/i.test(head);
  } catch {
    return false;
  }
}

const HLS_MESSAGE =
  'Das ist ein HLS-Stream (.m3u8 mit Segmenten). Importieren lassen sich nur Playlists mit direkten Audiolinks (M3U/PLS).';

async function importPlaylistText(
  text: string,
  baseUrl: string | undefined,
  handlers: ImportHandlers,
): Promise<ImportResult> {
  if (isHls(text)) throw new Error(HLS_MESSAGE);

  const tracks = parsePlaylist(text, baseUrl);
  if (tracks.length === 0) {
    throw new Error(
      baseUrl
        ? 'In der Playlist wurden keine Audiolinks gefunden.'
        : 'In der Playlist steckt kein vollständiger http(s)-Link. Bei einer Datei vom Rechner müssen alle Einträge absolute Adressen enthalten.',
    );
  }

  return importTracks(tracks, handlers);
}

async function importTracks(tracks: LinkTrack[], handlers: ImportHandlers): Promise<ImportResult> {
  handlers.report(`Playlist erkannt: ${tracks.length} ${tracks.length === 1 ? 'Eintrag' : 'Einträge'}`);

  let added = 0;
  const failures: string[] = [];

  for (let index = 0; index < tracks.length; index += 1) {
    const track = tracks[index];
    const label = trackLabel(track);
    handlers.report(`Titel ${index + 1}/${tracks.length}: ${label} …`);

    const provider = streamingProvider(track.url);
    if (provider) {
      failures.push(`${label} (${provider}: keine Audiodatei)`);
      continue;
    }

    try {
      const resource = await download(track.url);
      handlers.onTrack(toImportedTrack(resource, track, track.url));
      added += 1;
    } catch (error) {
      failures.push(`${label} (${errorMessage(error)})`);
    }
  }

  if (added === 0) {
    throw new Error(
      `Keiner der ${tracks.length} Einträge ließ sich laden. ${failures[0] ?? ''}`.trim(),
    );
  }

  if (failures.length > 0) {
    handlers.report(`${added} von ${tracks.length} Titeln geladen – ${failures[0]}`);
  }

  return { added, failures };
}

async function download(url: string, onProgress?: (ratio: number) => void): Promise<Resource> {
  let response: Response;

  try {
    // Standard für credentials: nur bei gleichem Origin werden Cookies gesendet,
    // fremde Server bekommen keine Sitzungsdaten.
    response = await fetch(url, { mode: 'cors', credentials: 'same-origin', redirect: 'follow' });
  } catch {
    throw new Error(
      'Server nicht erreichbar oder blockiert das Laden aus dem Browser (CORS) – in der Erweiterung klappt es nach der Freigabe für Web-Adressen',
    );
  }

  if (!response.ok) throw new Error(`Der Server antwortet mit HTTP ${response.status}`);

  const contentType = (response.headers.get('content-type') ?? '').toLowerCase();
  const fileName = fileNameFromDisposition(response.headers.get('content-disposition'));
  const declared = Number(response.headers.get('content-length') ?? '0');

  if (declared > MAX_BYTES) {
    throw new Error(`Die Datei ist größer als ${MAX_BYTES / 1048576} MB`);
  }

  const blob = response.body
    ? await readStream(response.body, declared, onProgress)
    : await response.blob();

  if (blob.size === 0) throw new Error('Der Server hat eine leere Datei geliefert');
  if (blob.size > MAX_BYTES) throw new Error(`Die Datei ist größer als ${MAX_BYTES / 1048576} MB`);

  return { blob, url: response.url || url, contentType, fileName: fileName ?? undefined };
}

/** `filename="titel.mp3"` oder `filename*=UTF-8''titel.mp3` aus dem Header. */
function fileNameFromDisposition(header: string | null): string | null {
  if (!header) return null;

  const extended = /filename\*\s*=\s*([^;]+)/i.exec(header);
  if (extended) {
    const value = extended[1].trim().replace(/^["']|["']$/g, '');
    const [, encoded = value] = /^[^']*'[^']*'(.*)$/.exec(value) ?? [];
    try {
      return decodeURIComponent(encoded) || null;
    } catch {
      return encoded || null;
    }
  }

  const plain = /filename\s*=\s*("([^"]*)"|[^;]+)/i.exec(header);
  const value = (plain?.[2] ?? plain?.[1] ?? '').trim();
  return value || null;
}

async function readStream(
  body: ReadableStream<Uint8Array>,
  total: number,
  onProgress?: (ratio: number) => void,
): Promise<Blob> {
  const reader = body.getReader();
  const chunks: BlobPart[] = [];
  let received = 0;

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;

    received += value.byteLength;
    if (received > MAX_BYTES) {
      await reader.cancel();
      throw new Error(`Die Datei ist größer als ${MAX_BYTES / 1048576} MB`);
    }

    // Kopie in einen eigenen Puffer: der Reader liefert Uint8Array<ArrayBufferLike>.
    chunks.push(new Uint8Array(value));
    if (onProgress) onProgress(total > 0 ? Math.min(1, received / total) : 0);
  }

  return new Blob(chunks);
}

async function readHead(blob: Blob): Promise<string> {
  try {
    return await blob.slice(0, 2048).text();
  } catch {
    return '';
  }
}

function looksLikeHtml(contentType: string, head: string): boolean {
  if (contentType.includes('text/html') || contentType.includes('application/xhtml')) return true;
  return /^\s*(<!doctype html|<html[\s>])/i.test(head);
}

function isPlaylistResource(resource: Resource, head: string): boolean {
  const text = head.replace(/^\uFEFF/, '').trimStart();
  if (/mpegurl|scpls|vnd\.apple\.mpegurl/i.test(resource.contentType)) return true;
  if (/^#EXTM3U/i.test(text)) return true;
  if (/^\[playlist\]/i.test(text)) return true;
  return isPlaylistUrl(resource.url);
}

// ---------- Datei aus dem Download ----------

function toImportedTrack(
  resource: Resource,
  track: LinkTrack | undefined,
  sourceUrl: string,
): ImportedTrack {
  const name = fileNameFor(resource, track);
  const file = new File([resource.blob], name, { type: mimeFor(name, resource.contentType) });

  return { file, title: track?.title, artist: track?.artist, sourceUrl: track?.url ?? sourceUrl };
}

function fileNameFor(resource: Resource, track?: LinkTrack): string {
  // Ein vom Server genannter Name hat Vorrang: Download-Endpunkte wie
  // `/download?id=42` tragen selbst keine Endung.
  let base = resource.fileName ? safeName(resource.fileName) : '';

  if (!base) {
    try {
      const path = new URL(resource.url).pathname;
      const last = path.split('/').filter(Boolean).pop() ?? '';
      base = safeName(decodeURIComponent(last));
    } catch {
      base = '';
    }
  }

  if (!base || !/\.[a-z0-9]{2,5}$/i.test(base)) {
    const label =
      safeName(track?.title ?? '') || base.replace(/\.[a-z0-9]+$/i, '') || 'titel';
    base = `${label}.${extensionFor(resource.contentType) ?? 'mp3'}`;
  }

  return /\.[a-z0-9]{2,5}$/i.test(base) ? base : `${base}.mp3`;
}

function extensionFor(contentType: string): string | null {
  const mime = contentType.split(';')[0].trim();
  return EXT_BY_MIME[mime] ?? null;
}

function mimeFor(name: string, contentType: string): string {
  const ext = /\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase();
  if (ext && MIME_BY_EXT[ext]) return MIME_BY_EXT[ext];

  const mime = contentType.split(';')[0].trim();
  if (mime.startsWith('audio/') || mime.startsWith('video/')) return mime;

  return 'audio/mpeg';
}

function safeName(value: string): string {
  return value
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_')
    .trim()
    .slice(0, 80);
}

function normalizeUrl(value: string): string | null {
  const candidate = value.trim().replace(/[)\].;:!?]+$/g, '');
  if (!candidate) return null;

  // Ohne Protokoll („beispiel.de/titel.mp3“) ergänzt der Import https.
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(candidate) ? candidate : `https://${candidate}`;

  try {
    const url = new URL(withScheme);
    if (!/^https?:$/.test(url.protocol)) return null;
    if (!url.hostname.includes('.') && url.hostname !== 'localhost') return null;
    return url.toString();
  } catch {
    return null;
  }
}

function trackLabel(track: LinkTrack): string {
  const name = [track.artist, track.title].filter(Boolean).join(' – ');
  return name || shortUrl(track.url);
}

function errorMessage(error: unknown): string {
  return error instanceof Error && error.message ? error.message : 'unbekannter Fehler';
}

/** Dienste, deren Titel nur als geschützter Stream (DRM) vorliegen. */
const DRM_PROVIDERS = new Set(['Spotify', 'Apple Music', 'Amazon Music', 'Deezer', 'Tidal']);

/** Verweist die Adresse auf eine Playlist/Album-Seite des Dienstes? */
function isServicePlaylist(rawUrl: string): boolean {
  try {
    const url = new URL(rawUrl);
    const segments = url.pathname.toLowerCase().split('/').filter(Boolean);
    if (segments.some((part) => /^(playlist|playlists|album|albums|sets)$/.test(part))) return true;
    // YouTube: Listen werden über den Parameter `list` adressiert.
    return /youtu\.?be/.test(url.hostname) && Boolean(url.searchParams.get('list'));
  } catch {
    return false;
  }
}

function streamingMessage(provider: string, rawUrl?: string): string {
  const playlist = rawUrl ? isServicePlaylist(rawUrl) : false;

  if (DRM_PROVIDERS.has(provider)) {
    if (playlist) {
      return `${provider} gibt Playlists nur als geschützte Streams (DRM) aus – im Browser lässt sich daraus keine Audiodatei gewinnen. Lade die Titel einzeln in der ${provider}-App herunter und ziehe die Dateien hierher.`;
    }
    return `${provider} liefert nur geschützte Streams (DRM) – daraus lässt sich im Browser keine Audiodatei gewinnen. Lade den Titel in der ${provider}-App herunter und ziehe die Datei hierher.`;
  }

  if (playlist) {
    return `${provider} liefert eine Webseite statt einer Playlist-Datei (M3U/PLS); ohne Server kann der Browser die Titel daraus nicht laden. Lade die Titel einzeln herunter (soweit der Dienst das anbietet) und ziehe die Dateien hierher.`;
  }

  return `${provider} liefert eine Webseite, keine Audiodatei; ohne Server kann der Browser daraus keinen Ton laden. Lade den Titel herunter (soweit der Dienst das anbietet) und ziehe die Datei hierher.`;
}
