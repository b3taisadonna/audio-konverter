import { createStreamEncoder, type StreamEncoder } from '../pcm';
import { id3v2Size, type Tags } from '../tags';

type Format = 'mp3' | 'wav';

interface JobMeta {
  format: Format;
  kbps: number;
  tags: Tags;
}

interface ConvertMessage {
  type: 'convert';
  id: number;
  file: File;
  format: Format;
  kbps: number;
  tags: Tags;
}

interface PcmMessage {
  type: 'pcm';
  id: number;
  channels: Float32Array[];
  sampleRate: number;
}

interface CancelMessage {
  type: 'cancel';
  id: number;
}

type Incoming = ConvertMessage | PcmMessage | CancelMessage;

interface WorkerScope {
  postMessage(message: unknown): void;
  onmessage: ((event: MessageEvent<Incoming>) => void) | null;
}

const scope = self as unknown as WorkerScope;
const jobs = new Map<number, JobMeta>();

const SLICE_BYTES = 256 * 1024;
const PCM_CHUNK = 65536;

// Layer III bitrate tables (kbps) – index 0 means free format, 15 is invalid.
const BITRATES_V1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0];
const BITRATES_V2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0];
const RATES_V1 = [44100, 48000, 32000, 0];
const RATES_V2 = [22050, 24000, 16000, 0];
const RATES_V25 = [11025, 12000, 8000, 0];

// ---------- messaging ----------

function post(message: unknown): void {
  scope.postMessage(message);
}

function report(id: number, progress: number): void {
  post({ type: 'progress', id, progress: Math.max(0, Math.min(1, progress)) });
}

function fail(id: number, error: unknown): void {
  jobs.delete(id);
  post({
    type: 'error',
    id,
    message: error instanceof Error && error.message ? error.message : 'Unbekannter Fehler',
  });
}

function finishJob(id: number, encoder: StreamEncoder): void {
  const blob = encoder.finish();
  jobs.delete(id);
  post({ type: 'done', id, blob });
}

scope.onmessage = (event: MessageEvent<Incoming>) => {
  void handle(event.data);
};

async function handle(message: Incoming): Promise<void> {
  if (message.type === 'cancel') {
    jobs.delete(message.id);
    return;
  }

  if (message.type === 'pcm') {
    const meta = jobs.get(message.id);
    if (!meta) return;
    try {
      await encodePcm(message.id, meta, message.channels, message.sampleRate);
    } catch (error) {
      fail(message.id, error);
    }
    return;
  }

  const meta: JobMeta = { format: message.format, kbps: message.kbps, tags: message.tags };
  jobs.set(message.id, meta);

  try {
    const handled = await decodeInWorker(message.id, meta, message.file);
    // Everything the worker cannot parse is decoded by the page and sent back as PCM.
    if (!handled) post({ type: 'need-pcm', id: message.id });
  } catch (error) {
    fail(message.id, error);
  }
}

// ---------- fallback: PCM decoded by the page ----------

async function encodePcm(
  id: number,
  meta: JobMeta,
  channels: Float32Array[],
  sampleRate: number,
): Promise<void> {
  if (channels.length === 0) throw new Error('Decodierung lieferte keine Audiospur');
  const encoder = createStreamEncoder(meta.format, meta.kbps, meta.tags, channels.length, sampleRate);
  const total = channels[0].length;

  for (let offset = 0; offset < total; offset += PCM_CHUNK) {
    const end = Math.min(total, offset + PCM_CHUNK);
    encoder.push(channels.map((channel) => channel.subarray(offset, end)));
    report(id, end / total);
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  finishJob(id, encoder);
}

// ---------- MP3 (WebCodecs) ----------

interface Mp3Frame {
  frameLength: number;
  sampleRate: number;
  channels: number;
  samples: number;
}

function parseFrameHeader(bytes: Uint8Array, offset: number): Mp3Frame | null {
  if (offset + 4 > bytes.length) return null;

  const b1 = bytes[offset + 1];
  const b2 = bytes[offset + 2];
  const b3 = bytes[offset + 3];
  if (bytes[offset] !== 0xff || (b1 & 0xe0) !== 0xe0) return null;

  const versionBits = (b1 >> 3) & 0x03;
  const layerBits = (b1 >> 1) & 0x03;
  if (versionBits === 1 || layerBits !== 1) return null; // nur Layer III, kein reservierter Wert

  const mpeg1 = versionBits === 3;
  const bitrateIndex = (b2 >> 4) & 0x0f;
  const rateIndex = (b2 >> 2) & 0x03;
  if (bitrateIndex === 0 || bitrateIndex === 15 || rateIndex === 3) return null;

  const bitrate = (mpeg1 ? BITRATES_V1 : BITRATES_V2)[bitrateIndex];
  const rates = mpeg1 ? RATES_V1 : versionBits === 2 ? RATES_V2 : RATES_V25;
  const sampleRate = rates[rateIndex];
  if (!bitrate || !sampleRate) return null;

  const padding = (b2 >> 1) & 0x01;
  const frameLength = Math.floor(((mpeg1 ? 144 : 72) * bitrate * 1000) / sampleRate) + padding;
  if (frameLength < 24) return null;

  return {
    frameLength,
    sampleRate,
    channels: ((b3 >> 6) & 0x03) === 3 ? 1 : 2,
    samples: mpeg1 ? 1152 : 576,
  };
}

function drain(pending: AudioData[], encoder: StreamEncoder): void {
  while (pending.length > 0) {
    const data = pending.shift();
    if (!data) break;

    try {
      const frames = data.numberOfFrames;
      const planes: Float32Array[] = [];
      for (let c = 0; c < data.numberOfChannels; c += 1) {
        const plane = new Float32Array(frames);
        data.copyTo(plane, { planeIndex: c, format: 'f32-planar' });
        planes.push(plane);
      }

      if (encoder.channels === 1 && planes.length > 1) {
        const mono = new Float32Array(frames);
        for (const plane of planes) {
          for (let i = 0; i < frames; i += 1) mono[i] += plane[i] / planes.length;
        }
        encoder.push([mono]);
      } else if (encoder.channels === 2 && planes.length === 1) {
        encoder.push([planes[0], planes[0]]);
      } else {
        encoder.push(planes.slice(0, encoder.channels));
      }
    } finally {
      data.close();
    }
  }
}

async function waitForQueue(
  decoder: AudioDecoder,
  max: number,
  aborted: () => boolean,
): Promise<void> {
  let guard = 0;
  while (decoder.decodeQueueSize > max && !aborted() && guard < 20000) {
    await new Promise((resolve) => setTimeout(resolve, 0));
    guard += 1;
  }
}

function frameDuration(samples: number, sampleRate: number): number {
  return Math.round((samples / sampleRate) * 1e6);
}

async function decodeMp3(id: number, meta: JobMeta, file: File): Promise<boolean> {
  if (typeof AudioDecoder === 'undefined') return false;

  const head = new Uint8Array(await file.slice(0, Math.min(file.size, 10)).arrayBuffer());
  const start = id3v2Size(head);
  if (start >= file.size) return false;

  const probe = new Uint8Array(
    await file.slice(start, Math.min(file.size, start + 8192)).arrayBuffer(),
  );
  let first: Mp3Frame | null = null;
  for (let i = 0; i + 4 <= probe.length && !first; i += 1) first = parseFrameHeader(probe, i);
  if (!first) return false;

  const config = {
    codec: 'mp3',
    sampleRate: first.sampleRate,
    numberOfChannels: first.channels,
  };
  try {
    const support = await AudioDecoder.isConfigSupported(config);
    if (!support.supported) return false;
  } catch {
    return false;
  }

  const encoder = createStreamEncoder(meta.format, meta.kbps, meta.tags, first.channels, first.sampleRate);
  const pending: AudioData[] = [];
  let failed = false;

  const decoder = new AudioDecoder({
    output: (data) => pending.push(data),
    error: () => {
      failed = true;
    },
  });
  decoder.configure(config);

  let timestamp = 0;
  let consumed = start;
  let carry = new Uint8Array(0);

  try {
    while (consumed < file.size) {
      const slice = new Uint8Array(
        await file.slice(consumed, Math.min(file.size, consumed + SLICE_BYTES)).arrayBuffer(),
      );
      consumed += slice.length;

      let data = slice;
      if (carry.length > 0) {
        const merged = new Uint8Array(carry.length + slice.length);
        merged.set(carry, 0);
        merged.set(slice, carry.length);
        data = merged;
      }

      let pos = 0;
      while (pos + 4 <= data.length) {
        const frame = parseFrameHeader(data, pos);
        if (!frame) {
          pos += 1;
          continue;
        }
        if (pos + frame.frameLength > data.length) break;

        decoder.decode(
          new EncodedAudioChunk({
            type: 'key',
            timestamp,
            duration: frameDuration(frame.samples, frame.sampleRate),
            data: data.subarray(pos, pos + frame.frameLength),
          }),
        );
        timestamp += frameDuration(frame.samples, frame.sampleRate);
        pos += frame.frameLength;

        if (decoder.decodeQueueSize > 12) await waitForQueue(decoder, 8, () => failed);
        if (pending.length > 0) drain(pending, encoder);
        if (failed) throw new Error('MP3 konnte nicht dekodiert werden');
      }

      carry = data.subarray(pos).slice();
      report(id, (consumed / file.size) * 0.99);
    }

    await decoder.flush();
    drain(pending, encoder);
  } catch {
    for (const data of pending) data.close();
    return false; // Seite decodiert als Fallback
  } finally {
    try {
      decoder.close();
    } catch {
      // bereits geschlossen
    }
  }

  if (encoder.processedFrames === 0) return false;
  finishJob(id, encoder);
  return true;
}

// ---------- WAV (eigener PCM-Parser) ----------

function ascii(bytes: Uint8Array, offset: number, length: number): string {
  let text = '';
  for (let i = 0; i < length; i += 1) text += String.fromCharCode(bytes[offset + i]);
  return text;
}

async function decodeWav(id: number, meta: JobMeta, file: File): Promise<boolean> {
  const headerBytes = new Uint8Array(
    await file.slice(0, Math.min(file.size, 65536)).arrayBuffer(),
  );
  if (headerBytes.length < 44) return false;
  if (ascii(headerBytes, 0, 4) !== 'RIFF' || ascii(headerBytes, 8, 4) !== 'WAVE') return false;

  const view = new DataView(headerBytes.buffer, headerBytes.byteOffset, headerBytes.byteLength);
  let channels = 0;
  let sampleRate = 0;
  let bits = 0;
  let isFloat = false;
  let dataOffset = -1;
  let dataSize = 0;

  let pos = 12;
  while (pos + 8 <= headerBytes.length) {
    const chunkId = ascii(headerBytes, pos, 4);
    const chunkSize = view.getUint32(pos + 4, true);

    if (chunkId === 'fmt ' && pos + 24 <= headerBytes.length) {
      const format = view.getUint16(pos + 8, true);
      channels = view.getUint16(pos + 10, true);
      sampleRate = view.getUint32(pos + 12, true);
      bits = view.getUint16(pos + 22, true);
      isFloat = format === 3;
      if (format !== 1 && format !== 3) return false; // nur PCM oder IEEE-Float
    } else if (chunkId === 'data') {
      dataOffset = pos + 8;
      dataSize = Math.min(chunkSize, file.size - dataOffset);
      break;
    }

    pos += 8 + chunkSize + (chunkSize % 2);
  }

  if (!channels || !sampleRate || !bits || dataOffset < 0) return false;
  if (channels > 2) return false; // Mehrkanal dekodiert die Seite
  const bytesPerSample = bits / 8;
  if (bytesPerSample !== 1 && bytesPerSample !== 2 && bytesPerSample !== 3 && bytesPerSample !== 4) {
    return false;
  }

  const frameBytes = bytesPerSample * channels;
  const totalFrames = Math.floor(dataSize / frameBytes);
  if (totalFrames === 0) return false;

  const encoder = createStreamEncoder(meta.format, meta.kbps, meta.tags, channels, sampleRate);
  const end = dataOffset + totalFrames * frameBytes;
  let offset = dataOffset;
  let done = 0;

  while (offset < end) {
    const chunk = new Uint8Array(
      await file.slice(offset, Math.min(end, offset + SLICE_BYTES)).arrayBuffer(),
    );
    offset += chunk.length;

    const frames = Math.floor(chunk.length / frameBytes);
    if (frames === 0) break;

    const chunkView = new DataView(chunk.buffer, chunk.byteOffset, chunk.byteLength);
    const planes: Float32Array[] = Array.from({ length: channels }, () => new Float32Array(frames));

    for (let i = 0; i < frames; i += 1) {
      for (let c = 0; c < channels; c += 1) {
        const p = (i * channels + c) * bytesPerSample;
        let value: number;
        if (isFloat) value = chunkView.getFloat32(p, true);
        else if (bytesPerSample === 1) value = (chunkView.getUint8(p) - 128) / 128;
        else if (bytesPerSample === 2) value = chunkView.getInt16(p, true) / 32768;
        else if (bytesPerSample === 3) {
          const low = chunkView.getUint16(p, true);
          const high = chunkView.getInt8(p + 2);
          value = ((high << 16) | low) / 8388608;
        } else value = chunkView.getInt32(p, true) / 2147483648;
        planes[c][i] = value;
      }
    }

    encoder.push(planes);
    done += frames;
    report(id, (done / totalFrames) * 0.99);
  }

  finishJob(id, encoder);
  return true;
}

// ---------- entry ----------

async function decodeInWorker(id: number, meta: JobMeta, file: File): Promise<boolean> {
  const name = file.name.toLowerCase();
  const type = file.type;
  const isMp3 = name.endsWith('.mp3') || type === 'audio/mpeg' || type === 'audio/mp3';
  const isWav = name.endsWith('.wav') || type === 'audio/wav' || type === 'audio/x-wav';

  if (isMp3) return decodeMp3(id, meta, file);
  if (isWav) return decodeWav(id, meta, file);
  return false;
}
