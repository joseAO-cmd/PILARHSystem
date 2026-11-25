import { inflateRawSync } from "node:zlib";

type ZipEntry = { method: number; size: number; compressedSize: number; offset: number };
const MAX_METADATA_BYTES = 1024 * 1024;

function readDirectory(bytes: Buffer): Map<string, ZipEntry> | undefined {
  if (bytes.length < 22 || bytes.readUInt32LE(0) !== 0x04034b50) return;
  const firstPossibleEnd = Math.max(0, bytes.length - 22 - 0xffff);
  for (let end = bytes.length - 22; end >= firstPossibleEnd; end--) {
    if (bytes.readUInt32LE(end) !== 0x06054b50 || end + 22 + bytes.readUInt16LE(end + 20) !== bytes.length) continue;
    const count = bytes.readUInt16LE(end + 10);
    const start = bytes.readUInt32LE(end + 16);
    if (bytes.readUInt32LE(end + 4) !== 0 || count !== bytes.readUInt16LE(end + 8) || start + bytes.readUInt32LE(end + 12) !== end) return;
    const entries = new Map<string, ZipEntry>();
    let cursor = start;
    for (let index = 0; index < count; index++) {
      if (cursor + 46 > end || bytes.readUInt32LE(cursor) !== 0x02014b50) return;
      const nameLength = bytes.readUInt16LE(cursor + 28);
      const next = cursor + 46 + nameLength + bytes.readUInt16LE(cursor + 30) + bytes.readUInt16LE(cursor + 32);
      const name = bytes.toString("utf8", cursor + 46, cursor + 46 + nameLength);
      const offset = bytes.readUInt32LE(cursor + 42);
      const compressedSize = bytes.readUInt32LE(cursor + 20);
      const method = bytes.readUInt16LE(cursor + 10);
      if (next > end || !nameLength || entries.has(name) || offset + 30 > start || bytes.readUInt32LE(offset) !== 0x04034b50) return;
      const localNameLength = bytes.readUInt16LE(offset + 26);
      const data = offset + 30 + localNameLength + bytes.readUInt16LE(offset + 28);
      if (data + compressedSize > start || bytes.readUInt16LE(offset + 8) !== method ||
        bytes.toString("utf8", offset + 30, offset + 30 + localNameLength) !== name ||
        (bytes.readUInt16LE(cursor + 8) & 1) !== 0 || (bytes.readUInt16LE(offset + 6) & 1) !== 0) return;
      entries.set(name, { method, size: bytes.readUInt32LE(cursor + 24), compressedSize, offset: data });
      cursor = next;
    }
    if (cursor === end) return entries;
    return;
  }
}

function readMetadata(bytes: Buffer, entry?: ZipEntry, limit = MAX_METADATA_BYTES): string | undefined {
  if (!entry || entry.size > limit || entry.compressedSize > limit) return;
  const compressed = bytes.subarray(entry.offset, entry.offset + entry.compressedSize);
  try {
    const data = entry.method === 0 ? compressed : entry.method === 8 ? inflateRawSync(compressed, { maxOutputLength: limit }) : undefined;
    if (data?.length === entry.size) return data.toString("utf8");
  } catch {
    return;
  }
}

export function officeXmlReader(bytes: Buffer) {
  const entries = readDirectory(bytes);
  return (part: string) => readMetadata(bytes, entries?.get(part), 8 * MAX_METADATA_BYTES);
}

export function officePackage(bytes: Buffer, mainPart: string, mime: string): boolean {
  const entries = readDirectory(bytes);
  if (!entries?.get(mainPart)?.size || !entries.get("_rels/.rels")?.size) return false;
  const contentTypes = readMetadata(bytes, entries.get("[Content_Types].xml"));
  const overrides = contentTypes?.match(/<(?:[\w.-]+:)?Override\b[^>]*>/g) ?? [];
  return overrides.some((override) => {
    const part = /\bPartName\s*=\s*(["'])(.*?)\1/.exec(override)?.[2];
    const contentType = /\bContentType\s*=\s*(["'])(.*?)\1/.exec(override)?.[2];
    return part === `/${mainPart}` && contentType === `${mime}.main+xml`;
  });
}

export function openDocument(bytes: Buffer, mime: string): boolean {
  const entries = readDirectory(bytes);
  return Boolean(entries?.get("content.xml")?.size && entries.get("META-INF/manifest.xml")?.size &&
    readMetadata(bytes, entries.get("mimetype")) === mime);
}
