import { Mp3Encoder } from '@breezystack/lamejs';
import { writeId3v23, type Tags } from './tags';

const MP3_SAMPLE_RATES = new Set([
  8000, 11025, 12000, 16000, 22050, 24000, 32000, 44100, 48000,
]);

export function isMp3SampleRateSupported(sampleRate: number): boolean {
  return MP3_SAMPLE_RATES.has(sampleRate);
}

export type OutputFormat = 'mp3' | 'wav';

/** Encoder that consumes PCM chunk by chunk, so memory stays bounded. */
export interface StreamEncoder {
  readonly channels: number;
  readonly sampleRate: number;
  readonly processedFrames: number;
  push(channels: Float32Array[]): void;
  finish(): Blob;
}

const BLOCK = 1152;
const BUFFER_SIZE = 256 * 1024;

/** BlobPart verlangt im TS-Typ einen ArrayBuffer; ein Uint8Array-View ist zur Laufzeit gültig. */
function toPart(view: Uint8Array): BlobPart {
  return view as unknown as BlobPart;
}

/**
 * Collects bytes in a small ring of ~256 kB parts instead of one huge array,
 * and keeps the number of Blob parts low.
 */
class ByteSink {
  private buffer = new Uint8Array(BUFFER_SIZE);
  private fill = 0;
  private readonly parts: BlobPart[] = [];
  bytes = 0;

  /** Schreibt `size` Bytes, die der Callback in die freie Ansicht fuellt. */
  write(size: number, fill: (target: Uint8Array) => void): void {
    if (this.fill + size > this.buffer.length) {
      if (this.fill > 0) this.parts.push(toPart(this.buffer.subarray(0, this.fill)));
      this.buffer = new Uint8Array(Math.max(size, BUFFER_SIZE));
      this.fill = 0;
    }
    fill(this.buffer.subarray(this.fill, this.fill + size));
    this.fill += size;
    this.bytes += size;
  }

  toParts(): BlobPart[] {
    if (this.fill > 0) {
      this.parts.push(toPart(this.buffer.subarray(0, this.fill)));
      this.fill = 0;
    }
    return this.parts.slice();
  }
}

function clampSample(value: number): number {
  return value < -1 ? -1 : value > 1 ? 1 : value;
}

/** Streaming MP3 encoder (16-bit PCM in, ID3v2.3 tag out). */
export class Mp3StreamEncoder implements StreamEncoder {
  private readonly encoder: Mp3Encoder;
  private readonly sink = new ByteSink();
  private readonly carry: Float32Array[];
  private carryFill = 0;
  private readonly tag: Uint8Array | null;
  processedFrames = 0;

  constructor(
    readonly channels: number,
    readonly sampleRate: number,
    kbps: number,
    tags: Tags | null,
  ) {
    if (!isMp3SampleRateSupported(sampleRate)) {
      throw new Error(`MP3 unterstützt ${sampleRate} Hz nicht – bitte WAV wählen.`);
    }
    this.encoder = new Mp3Encoder(channels, sampleRate, kbps);
    this.carry = Array.from({ length: channels }, () => new Float32Array(BLOCK));
    this.tag = tags && Object.values(tags).some((value) => value.trim()) ? writeId3v23(tags) : null;
  }

  push(channels: Float32Array[]): void {
    const frames = channels[0].length;
    let offset = 0;

    while (offset < frames) {
      const take = Math.min(BLOCK - this.carryFill, frames - offset);
      for (let c = 0; c < this.channels; c += 1) {
        this.carry[c].set(channels[c].subarray(offset, offset + take), this.carryFill);
      }
      this.carryFill += take;
      offset += take;

      if (this.carryFill === BLOCK) {
        this.encodeBlock(BLOCK);
        this.carryFill = 0;
      }
    }

    this.processedFrames += frames;
  }

  private encodeBlock(length: number): void {
    const left = new Int16Array(length);
    for (let i = 0; i < length; i += 1) {
      const sample = clampSample(this.carry[0][i]);
      left[i] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
    }

    let chunk: Uint8Array;
    if (this.channels === 2) {
      const right = new Int16Array(length);
      for (let i = 0; i < length; i += 1) {
        const sample = clampSample(this.carry[1][i]);
        right[i] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
      }
      chunk = this.encoder.encodeBuffer(left, right);
    } else {
      chunk = this.encoder.encodeBuffer(left);
    }

    if (chunk.length > 0) this.sink.write(chunk.length, (target) => target.set(chunk));
  }

  finish(): Blob {
    if (this.carryFill > 0) {
      this.encodeBlock(this.carryFill);
      this.carryFill = 0;
    }
    const tail = this.encoder.flush();
    if (tail.length > 0) this.sink.write(tail.length, (target) => target.set(tail));

    const parts = this.sink.toParts();
    if (this.tag) parts.unshift(toPart(this.tag));
    return new Blob(parts, { type: 'audio/mpeg' });
  }
}

function wavHeader(channels: number, sampleRate: number, dataSize: number): Uint8Array {
  const header = new Uint8Array(44);
  const view = new DataView(header.buffer);
  const writeAscii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) header[offset + i] = text.charCodeAt(i);
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * channels * 2, true);
  view.setUint16(32, channels * 2, true);
  view.setUint16(34, 16, true);
  writeAscii(36, 'data');
  view.setUint32(40, dataSize, true);

  return header;
}

/** Streaming 16-bit PCM WAV encoder. The header is patched in at the end. */
export class WavStreamEncoder implements StreamEncoder {
  private readonly sink = new ByteSink();
  processedFrames = 0;

  constructor(
    readonly channels: number,
    readonly sampleRate: number,
  ) {}

  push(channels: Float32Array[]): void {
    const frames = channels[0].length;
    const size = frames * this.channels * 2;

    this.sink.write(size, (target) => {
      let offset = 0;
      for (let i = 0; i < frames; i += 1) {
        for (let c = 0; c < this.channels; c += 1) {
          const sample = clampSample(channels[c][i]);
          const value = ((sample < 0 ? sample * 0x8000 : sample * 0x7fff) | 0) & 0xffff;
          target[offset] = value & 0xff;
          target[offset + 1] = (value >> 8) & 0xff;
          offset += 2;
        }
      }
    });

    this.processedFrames += frames;
  }

  finish(): Blob {
    const dataSize = this.sink.bytes;
    const parts = this.sink.toParts();
    parts.unshift(toPart(wavHeader(this.channels, this.sampleRate, dataSize)));
    return new Blob(parts, { type: 'audio/wav' });
  }
}

/** Baut den Encoder fuer beide Wege – Worker und Hauptthread-Fallback. */
export function createStreamEncoder(
  format: OutputFormat,
  kbps: number,
  tags: Tags | null,
  channelCount: number,
  sampleRate: number,
): StreamEncoder {
  const channels = Math.max(1, Math.min(2, channelCount));
  if (format === 'wav') return new WavStreamEncoder(channels, sampleRate);
  return new Mp3StreamEncoder(channels, sampleRate, kbps, tags);
}
