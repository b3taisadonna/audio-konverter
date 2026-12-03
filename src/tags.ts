export interface Tags {
  title: string;
  artist: string;
  album: string;
  year: string;
  genre: string;
}

export function emptyTags(): Tags {
  return { title: '', artist: '', album: '', year: '', genre: '' };
}

export function hasTags(tags: Tags): boolean {
  return Boolean(tags.title || tags.artist || tags.album || tags.year || tags.genre);
}

/** Laenge des ID3v2-Headers am Dateianfang (0, wenn keiner vorhanden ist). */
export function id3v2Size(bytes: Uint8Array): number {
  if (bytes.length < 10) return 0;
  if (bytes[0] !== 0x49 || bytes[1] !== 0x44 || bytes[2] !== 0x33) return 0;
  return 10 + ((bytes[6] << 21) | (bytes[7] << 14) | (bytes[8] << 7) | bytes[9]);
}

function decodeText(payload: Uint8Array): string {
  if (payload.length < 1) return '';
  const encoding = payload[0];
  const body = payload.subarray(1);

  let text: string;
  try {
    if (encoding === 0) text = new TextDecoder('iso-8859-1').decode(body);
    else if (encoding === 1) text = new TextDecoder('utf-16').decode(body);
    else if (encoding === 2) text = new TextDecoder('utf-16be').decode(body);
    else text = new TextDecoder('utf-8').decode(body);
  } catch {
    return '';
  }

  return text.split('\u0000')[0].trim();
}

/**
 * Reads an ID3v2.3 / ID3v2.4 tag from the beginning of a file.
 * Only the common text frames are extracted.
 */
export function readId3(buffer: ArrayBuffer): Tags {
  const tags = emptyTags();
  const bytes = new Uint8Array(buffer);

  if (bytes.length < 20) return tags;
  if (bytes[0] !== 0x49 || bytes[1] !== 0x44 || bytes[2] !== 0x33) return tags;

  const major = bytes[3];
  if (major < 3) return tags;

  const flags = bytes[5];
  const end = Math.min(bytes.length, id3v2Size(bytes));

  let pos = 10;
  if (flags & 0x40) {
    if (major === 4) {
      const extSize = (bytes[10] << 21) | (bytes[11] << 14) | (bytes[12] << 7) | bytes[13];
      pos += extSize;
    } else {
      const extSize =
        ((bytes[10] << 24) | (bytes[11] << 16) | (bytes[12] << 8) | bytes[13]) + 4;
      pos += extSize;
    }
  }

  while (pos + 10 <= end) {
    const id = String.fromCharCode(bytes[pos], bytes[pos + 1], bytes[pos + 2], bytes[pos + 3]);
    if (!/^[A-Z0-9]{4}$/.test(id)) break;

    const frameSize =
      major === 4
        ? (bytes[pos + 4] << 21) | (bytes[pos + 5] << 14) | (bytes[pos + 6] << 7) | bytes[pos + 7]
        : ((bytes[pos + 4] << 24) | (bytes[pos + 5] << 16) | (bytes[pos + 6] << 8) | bytes[pos + 7]) >>> 0;

    const start = pos + 10;
    const stop = Math.min(end, start + frameSize);
    if (frameSize <= 0 || stop <= start) break;

    const payload = bytes.subarray(start, stop);
    switch (id) {
      case 'TIT2':
        tags.title = decodeText(payload);
        break;
      case 'TPE1':
        tags.artist = decodeText(payload);
        break;
      case 'TALB':
        tags.album = decodeText(payload);
        break;
      case 'TYER':
      case 'TDRC':
        if (!tags.year) tags.year = decodeText(payload).slice(0, 4);
        break;
      case 'TCON':
        tags.genre = decodeText(payload);
        break;
    }

    pos = stop;
  }

  return tags;
}

function textFrame(id: string, value: string): Uint8Array | null {
  const text = value.trim();
  if (!text) return null;

  // encoding byte + UTF-16LE BOM + characters + null terminator
  const payloadSize = 1 + 2 + text.length * 2 + 2;
  const frame = new Uint8Array(10 + payloadSize);

  for (let i = 0; i < 4; i += 1) frame[i] = id.charCodeAt(i);
  frame[4] = (payloadSize >>> 24) & 0xff;
  frame[5] = (payloadSize >>> 16) & 0xff;
  frame[6] = (payloadSize >>> 8) & 0xff;
  frame[7] = payloadSize & 0xff;

  let p = 10;
  frame[p++] = 1;
  frame[p++] = 0xff;
  frame[p++] = 0xfe;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    frame[p++] = code & 0xff;
    frame[p++] = (code >> 8) & 0xff;
  }
  frame[p++] = 0;
  frame[p++] = 0;

  return frame;
}

/** Builds an ID3v2.3 tag that can be prepended to an MP3 stream. */
export function writeId3v23(tags: Tags): Uint8Array {
  const frames = [
    textFrame('TIT2', tags.title),
    textFrame('TPE1', tags.artist),
    textFrame('TALB', tags.album),
    textFrame('TYER', tags.year),
    textFrame('TCON', tags.genre),
  ].filter((frame): frame is Uint8Array => frame !== null);

  const bodySize = frames.reduce((total, frame) => total + frame.length, 0);
  const out = new Uint8Array(10 + bodySize);

  out[0] = 0x49;
  out[1] = 0x44;
  out[2] = 0x33;
  out[3] = 3;
  out[4] = 0;
  out[5] = 0;
  out[6] = (bodySize >>> 21) & 0x7f;
  out[7] = (bodySize >>> 14) & 0x7f;
  out[8] = (bodySize >>> 7) & 0x7f;
  out[9] = bodySize & 0x7f;

  let offset = 10;
  for (const frame of frames) {
    out.set(frame, offset);
    offset += frame.length;
  }

  return out;
}
