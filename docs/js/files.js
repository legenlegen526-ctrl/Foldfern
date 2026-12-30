// File helpers that work on raw bytes: checks, metadata removal, names, zip.

export const MAX_FILE_BYTES = 50 * 1024 * 1024;
export const MAX_FILES = 30;

const text = (bytes, start, end) => String.fromCharCode(...bytes.subarray(start, end));

/** Identify a photo by its contents, never by its name. */
export function photoKind(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpg";
  if (text(bytes, 0, 8) === "\x89PNG\r\n\x1a\n") return "png";
  if (text(bytes, 0, 4) === "RIFF" && text(bytes, 8, 12) === "WEBP") return "webp";
  const heic = ["heic", "heix", "heim", "heis", "hevc", "hevx", "mif1", "msf1"];
  if (text(bytes, 4, 8) === "ftyp" && heic.includes(text(bytes, 8, 12))) return "heic";
  return null;
}

/**
 * Keep only the parts of a finished file that make up the picture.
 * Browsers don't copy photo metadata, but some add small notes of their own.
 */
export function stripMetadata(bytes) {
  const strip = { jpg: stripJpg, png: stripPng, webp: stripWebp }[photoKind(bytes)];
  if (!strip) throw new Error("Not a finished photo.");
  return strip(bytes);
}

function stripJpg(bytes) {
  const view = viewOf(bytes);
  const parts = [bytes.subarray(0, 2)];
  let at = 2;
  while (at + 4 <= bytes.length && bytes[at] === 0xff) {
    const marker = bytes[at + 1];
    if (marker === 0xda) break; // The pixels start here.
    const end = at + 2 + view.getUint16(at + 2);
    const hidden = (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe;
    if (!hidden) parts.push(bytes.subarray(at, end));
    at = end;
  }
  parts.push(bytes.subarray(at));
  return join(parts);
}

function stripPng(bytes) {
  const view = viewOf(bytes);
  const parts = [bytes.subarray(0, 8)];
  for (let at = 8; at + 12 <= bytes.length;) {
    const end = at + 12 + view.getUint32(at);
    if (["IHDR", "PLTE", "tRNS", "IDAT", "IEND"].includes(text(bytes, at + 4, at + 8))) {
      parts.push(bytes.subarray(at, end));
    }
    at = end;
  }
  return join(parts);
}

function stripWebp(bytes) {
  const view = viewOf(bytes);
  const parts = [bytes.slice(0, 12)];
  for (let at = 12; at + 8 <= bytes.length;) {
    const size = view.getUint32(at + 4, true);
    const end = at + 8 + size + (size % 2);
    const name = text(bytes, at, at + 4);
    if (["VP8 ", "VP8L", "VP8X", "ALPH"].includes(name)) {
      const part = bytes.slice(at, end);
      if (name === "VP8X") part[8] &= ~0x2c; // No profile, EXIF or XMP follows.
      parts.push(part);
    }
    at = end;
  }
  const result = join(parts);
  viewOf(result).setUint32(4, result.length - 8, true);
  return result;
}

/** A harmless base name, without folders, extension or unsafe characters. */
export function safeStem(filename) {
  const name = String(filename ?? "").split(/[\\/]/).pop();
  const stem = name.replace(/\.[^.]*$/, "").replace(/[:*?"'`<>|\p{C}]/gu, "");
  return stem.replace(/^[ .]+|[ .]+$/g, "").slice(0, 80) || "photo";
}

export function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** Pack [{ name, bytes }] into a zip. Photos are already compressed, so just store them. */
export function makeZip(files) {
  const used = new Set();
  const parts = [];
  const index = [];
  let offset = 0;
  for (const { name, bytes } of files) {
    const encoded = new TextEncoder().encode(uniqueName(name, used));
    const shared = new Uint8Array(26); // The fields both kinds of entry have in common.
    const view = viewOf(shared);
    view.setUint16(0, 20, true); // Version needed
    view.setUint16(2, 0x0800, true); // Names are UTF-8
    view.setUint16(8, 0x21, true); // 1 January 1980, rather than the real time
    view.setUint32(10, crc32(bytes), true);
    view.setUint32(14, bytes.length, true);
    view.setUint32(18, bytes.length, true);
    view.setUint16(22, encoded.length, true);

    parts.push(Uint8Array.of(0x50, 0x4b, 3, 4), shared, encoded, bytes);
    const rest = new Uint8Array(14);
    viewOf(rest).setUint32(10, offset, true);
    index.push(Uint8Array.of(0x50, 0x4b, 1, 2, 20, 0), shared, rest, encoded);
    offset += 30 + encoded.length + bytes.length;
  }
  const end = new Uint8Array(22);
  const view = viewOf(end);
  end.set([0x50, 0x4b, 5, 6]);
  view.setUint16(8, files.length, true);
  view.setUint16(10, files.length, true);
  view.setUint32(12, index.reduce((sum, part) => sum + part.length, 0), true);
  view.setUint32(16, offset, true);
  return join([...parts, ...index, end]);
}

function uniqueName(name, used) {
  const dot = name.lastIndexOf(".");
  let unique = name;
  for (let n = 2; used.has(unique.toLowerCase()); n++) unique = `${name.slice(0, dot)}_${n}${name.slice(dot)}`;
  used.add(unique.toLowerCase());
  return unique;
}

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let bit = 0; bit < 8; bit++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

export function join(parts) {
  const result = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    result.set(part, at);
    at += part.length;
  }
  return result;
}

const viewOf = (bytes) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
