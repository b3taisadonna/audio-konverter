/**
 * Kleiner ZIP-Schreiber ohne Fremdbibliothek: packt die fertig konvertierten
 * Dateien in ein Archiv, das Windows, macOS und Linux ohne Zusatz öffnen.
 * Die Einträge werden nur gespeichert (Methode 0), nicht komprimiert – MP3 und
 * WAV lassen sich ohnehin kaum weiter verkleinern, und es bleibt CPU-schonend.
 */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let value = 0; value < 256; value += 1) {
    let crc = value;
    for (let bit = 0; bit < 8; bit += 1) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
    table[value] = crc >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let index = 0; index < bytes.length; index += 1) {
    crc = CRC_TABLE[(crc ^ bytes[index]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/** MS-DOS-Zeitstempel (2-Sekunden-Auflösung), wie ihn ZIP verlangt. */
function dosStamp(date: Date): { time: number; date: number } {
  return {
    time: (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2),
    date: ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
  };
}

/** Dateinamen ohne Pfadtrenner und ohne Dubletten. */
function uniqueNames(names: string[]): string[] {
  const seen = new Map<string, number>();
  return names.map((raw) => {
    const base = (raw.split(/[\\/]/).pop() ?? 'audio').replace(/[\u0000-\u001f<>:"|?*]/g, '_') || 'audio';
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    if (count === 0) return base;

    const dot = base.lastIndexOf('.');
    return dot > 0
      ? `${base.slice(0, dot)} (${count + 1})${base.slice(dot)}`
      : `${base} (${count + 1})`;
  });
}

export interface ZipEntry {
  name: string;
  blob: Blob;
}

export async function createZip(entries: ZipEntry[]): Promise<Blob> {
  const encoder = new TextEncoder();
  const names = uniqueNames(entries.map((entry) => entry.name));
  const stamp = dosStamp(new Date());
  const chunks: Uint8Array[] = [];
  const directory: Uint8Array[] = [];
  let offset = 0;

  for (let index = 0; index < entries.length; index += 1) {
    const data = new Uint8Array(await entries[index].blob.arrayBuffer());
    const name = encoder.encode(names[index]);
    const crc = crc32(data);

    const local = new Uint8Array(30 + name.length);
    const localView = new DataView(local.buffer);
    localView.setUint32(0, 0x04034b50, true); // lokaler Dateikopf
    localView.setUint16(4, 20, true); // benötigte Version
    localView.setUint16(6, 0x0800, true); // Dateinamen in UTF-8
    localView.setUint16(8, 0, true); // keine Kompression
    localView.setUint16(10, stamp.time, true);
    localView.setUint16(12, stamp.date, true);
    localView.setUint32(14, crc, true);
    localView.setUint32(18, data.length, true);
    localView.setUint32(22, data.length, true);
    localView.setUint16(26, name.length, true);
    localView.setUint16(28, 0, true); // kein Zusatzfeld
    local.set(name, 30);

    const central = new Uint8Array(46 + name.length);
    const centralView = new DataView(central.buffer);
    centralView.setUint32(0, 0x02014b50, true); // Eintrag im Inhaltsverzeichnis
    centralView.setUint16(4, 20, true); // erstellt von
    centralView.setUint16(6, 20, true); // benötigte Version
    centralView.setUint16(8, 0x0800, true);
    centralView.setUint16(10, 0, true);
    centralView.setUint16(12, stamp.time, true);
    centralView.setUint16(14, stamp.date, true);
    centralView.setUint32(16, crc, true);
    centralView.setUint32(20, data.length, true);
    centralView.setUint32(24, data.length, true);
    centralView.setUint16(28, name.length, true);
    centralView.setUint16(30, 0, true); // kein Zusatzfeld
    centralView.setUint16(32, 0, true); // kein Kommentar
    centralView.setUint16(34, 0, true); // erste Disk
    centralView.setUint16(36, 0, true); // interne Attribute
    centralView.setUint32(38, 0, true); // externe Attribute
    centralView.setUint32(42, offset, true);
    central.set(name, 46);

    chunks.push(local, data);
    directory.push(central);
    offset += local.length + data.length;
  }

  const directorySize = directory.reduce((sum, part) => sum + part.length, 0);
  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  endView.setUint32(0, 0x06054b50, true); // Abschlussdatensatz
  endView.setUint16(8, entries.length, true);
  endView.setUint16(10, entries.length, true);
  endView.setUint32(12, directorySize, true);
  endView.setUint32(16, offset, true);

  chunks.push(...directory, end);
  // Uint8Array ist zur Laufzeit ein gültiges BlobPart; die DOM-Typen verlangen
  // hier jedoch einen View ohne SharedArrayBuffer, den TS konservativ annimmt.
  return new Blob(chunks as BlobPart[], { type: 'application/zip' });
}
