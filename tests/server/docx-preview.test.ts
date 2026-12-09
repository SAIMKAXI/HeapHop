import { test } from "node:test";
import assert from "node:assert/strict";
import { extractDocxText } from "../../src/server/docx-preview";

function storedZip(path: string, body: Buffer): Buffer {
  const name = Buffer.from(path, "utf8");
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(0, 6);
  local.writeUInt16LE(0, 8);
  local.writeUInt32LE(0, 14);
  local.writeUInt32LE(body.length, 18);
  local.writeUInt32LE(body.length, 22);
  local.writeUInt16LE(name.length, 26);
  local.writeUInt16LE(0, 28);

  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(0, 8);
  central.writeUInt16LE(0, 10);
  central.writeUInt32LE(0, 16);
  central.writeUInt32LE(body.length, 20);
  central.writeUInt32LE(body.length, 24);
  central.writeUInt16LE(name.length, 28);
  central.writeUInt16LE(0, 30);
  central.writeUInt16LE(0, 32);
  central.writeUInt32LE(0, 42);

  const localRecord = Buffer.concat([local, name, body]);
  const centralRecord = Buffer.concat([central, name]);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(centralRecord.length, 12);
  eocd.writeUInt32LE(localRecord.length, 16);
  eocd.writeUInt16LE(0, 20);
  return Buffer.concat([localRecord, centralRecord, eocd]);
}

test("DOCX preview extracts paragraph text, tabs, line breaks and XML entities", () => {
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>',
    '<w:p><w:r><w:t>Hello &amp; welcome</w:t></w:r></w:p>',
    '<w:p><w:r><w:t>Second &lt;line&gt;</w:t><w:tab/><w:t>tabbed</w:t><w:br/><w:t>next</w:t></w:r></w:p>',
    '</w:body></w:document>',
  ].join("");
  const result = extractDocxText(storedZip("word/document.xml", Buffer.from(xml, "utf8")));
  assert.equal(result, "Hello & welcome\n\nSecond <line>\ttabbed\nnext");
});

test("DOCX preview rejects malformed archives and missing document bodies", () => {
  assert.throws(() => extractDocxText(Buffer.from("not a zip")));
  const zip = storedZip("word/styles.xml", Buffer.from("<w:styles/>"));
  assert.throws(() => extractDocxText(zip), /main document/);
});
