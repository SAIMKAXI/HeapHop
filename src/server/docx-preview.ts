import { inflateRawSync } from "node:zlib";

const MAX_DOCUMENT_XML_BYTES = 20 * 1024 * 1024;
const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;

function readU16(view: DataView, offset: number): number {
  if (offset < 0 || offset + 2 > view.byteLength) throw new Error("Invalid DOCX archive.");
  return view.getUint16(offset, true);
}

function readU32(view: DataView, offset: number): number {
  if (offset < 0 || offset + 4 > view.byteLength) throw new Error("Invalid DOCX archive.");
  return view.getUint32(offset, true);
}

function decodeXml(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (match, entity: string) => {
    const key = entity.toLowerCase();
    if (key === "amp") return "&";
    if (key === "lt") return "<";
    if (key === "gt") return ">";
    if (key === "quot") return '"';
    if (key === "apos") return "'";
    const numeric = key.startsWith("#x")
      ? Number.parseInt(key.slice(2), 16)
      : Number.parseInt(key.slice(1), 10);
    try {
      return Number.isInteger(numeric) && numeric >= 0 && numeric <= 0x10ffff
        ? String.fromCodePoint(numeric)
        : match;
    } catch {
      return match;
    }
  });
}

/** Reads the document once from start to end, tag by tag, so the time grows only with its size. */
function xmlToPlainText(xml: string): string {
  const paragraphs: string[] = [];
  let pieces: string[] = [];
  let textFrom = -1; // where the open <w:t>'s text starts, or -1 outside one
  let at = 0;
  for (;;) {
    const open = xml.indexOf("<", at);
    if (open < 0) break;
    if (xml.startsWith("<!--", open)) {
      const end = xml.indexOf("-->", open + 4);
      if (end < 0) break;
      at = end + 3;
      continue;
    }
    const close = xml.indexOf(">", open + 1);
    if (close < 0) break;
    at = close + 1;
    const selfClosing = xml[close - 1] === "/";
    const name = /^\/?[\w:.-]*/.exec(xml.slice(open + 1, Math.min(close, open + 16)))![0];
    if (name === "/w:t") {
      if (textFrom >= 0) pieces.push(decodeXml(xml.slice(textFrom, open)));
      textFrom = -1;
    } else if (name === "w:t") {
      if (!selfClosing) textFrom = at;
    } else if (name === "w:tab") {
      pieces.push("\t");
    } else if (name === "w:br" || name === "w:cr") {
      pieces.push("\n");
    } else if (name === "w:p" || name === "/w:p") {
      // A paragraph can hold others (a text box): what came before the inner one stands alone.
      if (name === "/w:p" || selfClosing || pieces.length) paragraphs.push(pieces.join(""));
      pieces = [];
      textFrom = -1;
    }
  }
  return paragraphs.join("\n\n");
}

/**
 * Extracts the document body text from a standard, non-encrypted DOCX archive.
 * Formatting, images, headers and embedded objects are intentionally not rendered.
 */
export function extractDocxText(input: Uint8Array): string {
  const bytes = Buffer.from(input.buffer, input.byteOffset, input.byteLength);
  if (bytes.byteLength < 22) throw new Error("The DOCX archive is incomplete.");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  const earliestEocd = Math.max(0, bytes.byteLength - 22 - 0xffff);
  let eocd = -1;
  for (let offset = bytes.byteLength - 22; offset >= earliestEocd; offset -= 1) {
    if (readU32(view, offset) === EOCD_SIGNATURE) {
      const commentLength = readU16(view, offset + 20);
      if (offset + 22 + commentLength === bytes.byteLength) {
        eocd = offset;
        break;
      }
    }
  }
  if (eocd < 0) throw new Error("The DOCX archive directory is missing.");

  const diskNumber = readU16(view, eocd + 4);
  const directoryDisk = readU16(view, eocd + 6);
  const entriesOnDisk = readU16(view, eocd + 8);
  const entryCount = readU16(view, eocd + 10);
  const directorySize = readU32(view, eocd + 12);
  const directoryOffset = readU32(view, eocd + 16);
  if (diskNumber !== 0 || directoryDisk !== 0 || entriesOnDisk !== entryCount ||
      entryCount === 0xffff || directoryOffset === 0xffffffff ||
      directorySize === 0xffffffff || entryCount > 4096 ||
      directoryOffset + directorySize > eocd) {
    throw new Error("This DOCX archive format is not supported.");
  }

  let cursor = directoryOffset;
  let documentEntry: {
    flags: number; method: number; compressedSize: number; uncompressedSize: number; localOffset: number;
  } | undefined;
  const decoder = new TextDecoder("utf-8", { fatal: true });

  for (let index = 0; index < entryCount; index += 1) {
    if (readU32(view, cursor) !== CENTRAL_SIGNATURE) throw new Error("The DOCX archive directory is invalid.");
    const flags = readU16(view, cursor + 8);
    const method = readU16(view, cursor + 10);
    const compressedSize = readU32(view, cursor + 20);
    const uncompressedSize = readU32(view, cursor + 24);
    const nameLength = readU16(view, cursor + 28);
    const extraLength = readU16(view, cursor + 30);
    const commentLength = readU16(view, cursor + 32);
    const localOffset = readU32(view, cursor + 42);
    const nameStart = cursor + 46;
    const next = nameStart + nameLength + extraLength + commentLength;
    if (next > bytes.byteLength || next > directoryOffset + directorySize) {
      throw new Error("The DOCX archive directory is truncated.");
    }
    const name = decoder.decode(bytes.subarray(nameStart, nameStart + nameLength));
    if (name === "word/document.xml") {
      documentEntry = { flags, method, compressedSize, uncompressedSize, localOffset };
      break;
    }
    cursor = next;
  }

  if (!documentEntry) throw new Error("The DOCX file does not contain its main document.");
  const entry = documentEntry;
  if ((entry.flags & 1) !== 0 || (entry.method !== 0 && entry.method !== 8) ||
      entry.uncompressedSize > MAX_DOCUMENT_XML_BYTES || entry.compressedSize > bytes.byteLength) {
    throw new Error("The DOCX document uses an unsupported or oversized format.");
  }
  if (readU32(view, entry.localOffset) !== LOCAL_SIGNATURE) throw new Error("The DOCX document entry is invalid.");
  const localNameLength = readU16(view, entry.localOffset + 26);
  const localExtraLength = readU16(view, entry.localOffset + 28);
  const dataStart = entry.localOffset + 30 + localNameLength + localExtraLength;
  const dataEnd = dataStart + entry.compressedSize;
  if (dataStart < 0 || dataEnd > bytes.byteLength) throw new Error("The DOCX document data is truncated.");

  const compressed = bytes.subarray(dataStart, dataEnd);
  const xml = entry.method === 0
    ? Buffer.from(compressed)
    : inflateRawSync(compressed, { maxOutputLength: MAX_DOCUMENT_XML_BYTES });
  if (xml.byteLength !== entry.uncompressedSize) throw new Error("The DOCX document could not be decoded.");
  return xmlToPlainText(new TextDecoder("utf-8", { fatal: true }).decode(xml));
}
