import { decodeFile } from '../audio';
import { createStreamEncoder, type StreamEncoder } from '../pcm';
import type { Tags } from '../tags';

export interface ConvertOptions {
  file: File;
  format: 'mp3' | 'wav';
  kbps: number;
  tags: Tags;
}

export interface ConvertResult {
  blob: Blob;
}

interface Job {
  options: ConvertOptions;
  onProgress: (progress: number) => void;
  resolve: (result: ConvertResult) => void;
  reject: (error: Error) => void;
  /** Läuft auf dem Hauptthread, weil der Worker nicht antwortet oder nicht startet. */
  local: boolean;
  /** Hat der Worker für diesen Job schon einmal geantwortet? */
  answered: boolean;
  timer: number | null;
}

type WorkerMessage =
  | { type: 'progress'; id: number; progress: number }
  | { type: 'done'; id: number; blob: Blob }
  | { type: 'error'; id: number; message: string }
  | { type: 'need-pcm'; id: number };

const jobs = new Map<number, Job>();
let worker: Worker | null = null;
let workerBlocked = false;
let sequence = 0;

/**
 * Der Watchdog misst die Stille, nicht die Laufzeit: Jede Meldung des Workers
 * setzt ihn zurück. Der Grundwert wächst mit der Dateigröße, weil große Dateien
 * länger brauchen, bis die erste Fortschrittsmeldung kommen kann.
 */
const IDLE_TIMEOUT_MS = 20_000;
const IDLE_TIMEOUT_PER_MB_MS = 1_500;
const IDLE_TIMEOUT_MAX_MS = 120_000;

function idleTimeout(file: File): number {
  const megabytes = file.size / (1024 * 1024);
  return Math.min(IDLE_TIMEOUT_MAX_MS, IDLE_TIMEOUT_MS + megabytes * IDLE_TIMEOUT_PER_MB_MS);
}

function disarm(job: Job): void {
  if (job.timer !== null) {
    clearTimeout(job.timer);
    job.timer = null;
  }
}

/** Nimmt den Job aus der Liste – genau einmal – und stoppt seinen Timer. */
function claim(id: number, job: Job): boolean {
  if (jobs.get(id) !== job) return false;
  jobs.delete(id);
  disarm(job);
  return true;
}

function succeed(id: number, job: Job, blob: Blob): void {
  if (claim(id, job)) job.resolve({ blob });
}

function fail(id: number, job: Job, error: Error): void {
  if (claim(id, job)) job.reject(error);
}

/** Beendet den aktuellen Worker genau einmal; spätere Aufrufe tun nichts. */
function stopWorker(): void {
  const instance = worker;
  worker = null;
  instance?.terminate();
}

function arm(id: number, job: Job): void {
  disarm(job);
  if (job.local) return; // Der Hauptthread-Fallback hat keinen Worker, auf den er warten könnte.

  job.timer = setTimeout(() => {
    job.timer = null;

    if (job.answered) {
      // Der Worker hat gearbeitet und schweigt jetzt: Job beenden, Worker ersetzen.
      fail(id, job, new Error('Keine Antwort vom Konverter – bitte Seite neu laden'));
      stopWorker();
      return;
    }

    // Nie ein Lebenszeichen: der Worker läuft hier offenbar nicht. Weitere
    // Dateien gehen dann direkt auf den Hauptthread statt erneut zu warten.
    stopWorker();
    workerBlocked = true;
    void convertLocally(id, job);
  }, idleTimeout(job.options.file));
}

function ensureWorker(): Worker | null {
  if (worker) return worker;
  if (workerBlocked) return null;

  let instance: Worker;
  try {
    instance = new Worker(new URL('./audio-worker.ts', import.meta.url), { type: 'module' });
  } catch {
    // Umgebung ohne Modul-Worker: dauerhaft auf dem Hauptthread konvertieren.
    workerBlocked = true;
    return null;
  }

  instance.addEventListener('message', (event: MessageEvent<WorkerMessage>) => {
    handleMessage(event.data);
  });

  instance.addEventListener('error', (event) => {
    if (worker !== instance) return; // verspätetes Ereignis eines bereits ersetzten Workers
    stopWorker();

    const error = new Error(event.message || 'Audio-Worker fehlgeschlagen');
    for (const [id, job] of [...jobs]) {
      // Jobs ohne jede Antwort laufen jetzt auf dem Hauptthread statt zu scheitern.
      if (job.answered) fail(id, job, error);
      else void convertLocally(id, job);
    }
  });

  worker = instance;
  return instance;
}

function handleMessage(message: WorkerMessage): void {
  const job = jobs.get(message.id);
  if (!job || job.local) return;

  job.answered = true;

  if (message.type === 'progress') {
    arm(message.id, job);
    job.onProgress(message.progress);
    return;
  }

  if (message.type === 'done') {
    succeed(message.id, job, message.blob);
    return;
  }

  if (message.type === 'error') {
    fail(message.id, job, new Error(message.message));
    return;
  }

  // Der Worker kann den Container nicht selbst parsen: PCM hier dekodieren.
  void decodeAndSend(message.id, job);
}

async function decodeAndSend(id: number, job: Job): Promise<void> {
  arm(id, job);

  let buffer: AudioBuffer;
  try {
    buffer = await decodeFile(job.options.file);
  } catch {
    if (claim(id, job)) {
      // Job im Worker freigeben, sonst bleibt sein Eintrag dauerhaft liegen.
      worker?.postMessage({ type: 'cancel', id });
      job.reject(new Error('Datei konnte nicht dekodiert werden – Format nicht unterstützt'));
    }
    return;
  }

  if (jobs.get(id) !== job) return; // inzwischen beendet oder abgelaufen
  sendPcm(id, buffer);
  arm(id, job);
}

function sendPcm(id: number, buffer: AudioBuffer): void {
  const channels: Float32Array[] = [];
  for (let c = 0; c < Math.min(2, buffer.numberOfChannels); c += 1) {
    channels.push(buffer.getChannelData(c));
  }

  const payload = { type: 'pcm' as const, id, channels, sampleRate: buffer.sampleRate };
  const instance = worker;
  if (!instance) return;

  // Kanäle können denselben ArrayBuffer teilen – dann nur einmal übertragen,
  // sonst lehnt postMessage die Transferliste ab.
  const buffers = [...new Set(channels.map((channel) => channel.buffer as ArrayBuffer))];
  if (buffers.length > 0) {
    try {
      instance.postMessage(payload, buffers);
      return;
    } catch {
      // Übertragen nicht möglich -> der Browser kopiert die Daten.
    }
  }

  instance.postMessage(payload);
}

/** Kleine Häppchen halten den Hauptthread trotz Kodierung bedienbar. */
const LOCAL_CHUNK = 8192;

/**
 * Letzter Ausweg ohne Worker: hier dekodieren und kodieren. Das dauert länger
 * als im Worker, ist aber besser als eine Konvertierung, die gar nicht läuft.
 */
async function convertLocally(id: number, job: Job): Promise<void> {
  if (job.local) return;
  job.local = true;
  disarm(job);

  try {
    const { file, format, kbps, tags } = job.options;
    job.onProgress(0);

    let buffer: AudioBuffer;
    try {
      buffer = await decodeFile(file);
    } catch {
      throw new Error('Datei konnte nicht dekodiert werden – Format nicht unterstützt');
    }
    if (jobs.get(id) !== job) return;

    const channelCount = Math.min(2, buffer.numberOfChannels);
    if (channelCount === 0) throw new Error('Decodierung lieferte keine Audiospur');

    const encoder: StreamEncoder = createStreamEncoder(
      format,
      kbps,
      tags,
      channelCount,
      buffer.sampleRate,
    );
    const channels = Array.from({ length: channelCount }, (_, c) => buffer.getChannelData(c));
    const total = channels[0].length;

    for (let offset = 0; offset < total; offset += LOCAL_CHUNK) {
      const end = Math.min(total, offset + LOCAL_CHUNK);
      encoder.push(channels.map((channel) => channel.subarray(offset, end)));
      job.onProgress(end / total);
      await new Promise((resolve) => setTimeout(resolve, 0));
      if (jobs.get(id) !== job) return;
    }

    succeed(id, job, encoder.finish());
  } catch (error) {
    fail(
      id,
      job,
      error instanceof Error && error.message ? error : new Error('Konvertierung fehlgeschlagen'),
    );
  }
}

/** Konvertiert eine Datei im Worker; der Hauptthread macht nur die Oberfläche. */
export function convertFile(
  options: ConvertOptions,
  onProgress: (progress: number) => void,
): Promise<ConvertResult> {
  const id = (sequence += 1);

  return new Promise<ConvertResult>((resolve, reject) => {
    const job: Job = {
      options,
      onProgress,
      resolve,
      reject,
      local: false,
      answered: false,
      timer: null,
    };
    jobs.set(id, job);

    const instance = ensureWorker();
    if (!instance) {
      // Kein Worker verfügbar: ohne Wartezeit direkt auf dem Hauptthread konvertieren.
      void convertLocally(id, job);
      return;
    }

    arm(id, job);
    try {
      instance.postMessage({
        type: 'convert',
        id,
        file: options.file,
        format: options.format,
        kbps: options.kbps,
        tags: options.tags,
      });
    } catch {
      void convertLocally(id, job);
    }
  });
}
