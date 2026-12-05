/**
 * Lokale Ablage für Einstellungen, Design-Wahl und den Konvertierungsverlauf.
 * Bewusst nur `localStorage`: kein Server, keine Cookies, keine Dateien – im
 * Verlauf stehen ausschließlich Name, Format, Bitrate, Größe und Zeitpunkt.
 * In privaten Fenstern kann der Speicher gesperrt sein; dann bleibt die App
 * bedienbar und vergisst die Angaben beim Schließen.
 */

export type Theme = 'light' | 'dark';

export interface Settings {
  format: 'mp3' | 'wav';
  bitrate: number;
}

export interface HistoryEntry {
  name: string;
  format: 'mp3' | 'wav';
  kbps: number;
  size: number;
  at: number;
}

const THEME_KEY = 'audio-konverter.theme';
const SETTINGS_KEY = 'audio-konverter.settings';
const HISTORY_KEY = 'audio-konverter.history';

function readJson<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Speicher gesperrt (privater Modus) – kein Grund, den Import abzubrechen.
  }
}

export function loadTheme(): Theme | null {
  const value = readJson<Theme>(THEME_KEY);
  return value === 'light' || value === 'dark' ? value : null;
}

export function saveTheme(theme: Theme): void {
  writeJson(THEME_KEY, theme);
}

export function loadSettings(): Partial<Settings> {
  const value = readJson<Partial<Settings>>(SETTINGS_KEY);
  return value && typeof value === 'object' ? value : {};
}

export function saveSettings(settings: Settings): void {
  writeJson(SETTINGS_KEY, settings);
}

export function loadHistory(): HistoryEntry[] {
  const value = readJson<unknown>(HISTORY_KEY);
  if (!Array.isArray(value)) return [];

  return value
    .filter((entry): entry is HistoryEntry => {
      if (!entry || typeof entry !== 'object') return false;
      const candidate = entry as Partial<HistoryEntry>;
      return (
        typeof candidate.name === 'string' &&
        (candidate.format === 'mp3' || candidate.format === 'wav') &&
        typeof candidate.size === 'number' &&
        typeof candidate.at === 'number'
      );
    })
    .map((entry) => ({
      name: entry.name,
      format: entry.format,
      kbps: typeof entry.kbps === 'number' ? entry.kbps : 0,
      size: entry.size,
      at: entry.at,
    }))
    .slice(0, 50);
}

export function saveHistory(entries: HistoryEntry[]): void {
  writeJson(HISTORY_KEY, entries.slice(0, 50));
}
