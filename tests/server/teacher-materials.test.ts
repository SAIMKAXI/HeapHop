import { test } from "node:test";
import assert from "node:assert/strict";
import {
  TEACHER_MATERIAL_MAX_BYTES,
  TEACHER_STORAGE_QUOTA_BYTES,
  validateTeacherMaterialMetadata,
  formatBytes,
  TEACHER_MATERIAL_TYPES,
  validateTeacherMaterial,
} from "../../src/core/teacher-materials";
import { RULES } from "../../src/server/rate-limit";

function check(fileName: string, bytes: Uint8Array, overrides: Record<string, unknown> = {}) {
  return validateTeacherMaterial({
    title: "Week 4 Lab Manual",
    description: "Read before the lab.",
    fileName,
    fileSize: bytes.byteLength,
    bytes,
    ...overrides,
  });
}

test("teacher materials accept the supported extensions and map safe MIME types", () => {
  const text = new TextEncoder().encode("#include <iostream>\nint main() {}\n");
  for (const ext of ["cpp", "cc", "cxx", "h", "hpp"] as const) {
    const result = check("example." + ext, text);
    assert.equal(result.errors.file, undefined, ext);
    assert.equal(result.input?.mimeType, "text/plain", ext);
    assert.equal(result.input?.extension, ext);
  }
  assert.equal(TEACHER_MATERIAL_TYPES.pdf.mimeType, "application/pdf");
  assert.equal(TEACHER_MATERIAL_TYPES.docx.mimeType, "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
});

test("PDF uploads must have a PDF signature and are not trusted by extension alone", () => {
  const valid = new TextEncoder().encode("%PDF-1.7\nfile");
  assert.equal(check("lab.pdf", valid).input?.mimeType, "application/pdf");
  assert.match(check("lab.pdf", new TextEncoder().encode("not a PDF")).errors.file ?? "", /valid PDF/);
});

test("DOCX uploads must be ZIP archives containing the Word document parts", () => {
  const prefix = new Uint8Array([0x50, 0x4b, 0x03, 0x04]);
  const middle = new TextEncoder().encode("word/document.xml [Content_Types].xml");
  const bytes = new Uint8Array(prefix.length + middle.length);
  bytes.set(prefix);
  bytes.set(middle, prefix.length);
  assert.equal(check("manual.docx", bytes).input?.mimeType, TEACHER_MATERIAL_TYPES.docx.mimeType);
  assert.match(check("manual.docx", new Uint8Array([0x50, 0x4b, 0x03, 0x04])).errors.file ?? "", /valid DOCX/);
});

test("C++ files must be UTF-8 text, not binary data", () => {
  assert.match(check("source.cpp", new Uint8Array([0xc3, 0x28])).errors.file ?? "", /valid UTF-8/);
  assert.match(check("list.h", new Uint8Array([65, 0, 66])).errors.file ?? "", /valid UTF-8/);
});

test("plain text files are not accepted at all", () => {
  assert.match(check("notes.txt", new TextEncoder().encode("hello")).errors.file ?? "", /Only PDF/);
  assert.match(check("NOTES.TXT", new TextEncoder().encode("hello")).errors.file ?? "", /Only PDF/);
});

test("teacher material uploads reject unapproved extensions and normalise path-bearing names", () => {
  assert.match(check("payload.exe", new TextEncoder().encode("hello")).errors.file ?? "", /Only PDF/);
  assert.match(check("file.pdf.exe", new TextEncoder().encode("hello")).errors.file ?? "", /Only PDF/);
  assert.equal(check("folder/../notes.cpp", new TextEncoder().encode("hello")).input?.fileName, "notes.cpp");
});

test("teacher material metadata is normalised and bounded", () => {
  const result = check("notes.cpp", new TextEncoder().encode("hello"), {
    title: "  Week    4   Notes  ",
    description: "x".repeat(501),
  });
  assert.equal(result.values.title, "Week 4 Notes");
  assert.ok(result.errors.description);
  assert.equal(result.input, undefined);
  assert.match(check("notes.cpp", new TextEncoder().encode("hello"), { title: "x" }).errors.title ?? "", /Enter a material title/);
});

test("teacher material file size is capped at ten MiB and must match the byte content", () => {
  assert.equal(TEACHER_MATERIAL_MAX_BYTES, 10 * 1024 * 1024);
  assert.equal(TEACHER_STORAGE_QUOTA_BYTES, 200 * 1024 * 1024);
  const bytes = new TextEncoder().encode("hello");
  assert.match(check("notes.cpp", bytes, { fileSize: TEACHER_MATERIAL_MAX_BYTES + 1 }).errors.file ?? "", /10 MiB/);
  assert.match(check("notes.cpp", bytes, { fileSize: bytes.length + 1 }).errors.file ?? "", /did not match/);
});

test("teacher materials accept only existing Learn module categories", () => {
  const bytes = new TextEncoder().encode("int main() {}");
  assert.equal(check("lecture.cpp", bytes, { topicSlug: "graphs" }).input?.topicSlug, "graphs");
  assert.equal(check("lecture.cpp", bytes).input?.topicSlug, null);
  assert.match(check("lecture.cpp", bytes, { topicSlug: "unlisted-topic" }).errors.file ?? "", /valid Learn module/);
});

test("teacher material upload and delete operations have independent hourly limits", () => {
  assert.deepEqual(RULES.teacherUploadMaterial, { max: 20, seconds: 3600 });
  assert.deepEqual(RULES.teacherDeleteMaterial, { max: 10, seconds: 3600 });
  assert.deepEqual(RULES.teacherShareMaterial, { max: 30, seconds: 3600 });
});

test("metadata can be checked before the bytes arrive; sizes read as KB or MiB", () => {
  const ok = validateTeacherMaterialMetadata({ title: "Heaps", description: "", fileName: "heap.pdf", fileSize: 2048 });
  assert.equal(ok.metadata?.extension, "pdf");
  assert.equal(ok.metadata?.mimeType, "application/pdf");
  assert.match(validateTeacherMaterialMetadata({ title: "Heaps", description: "", fileName: "heap.txt", fileSize: 20 }).errors.file ?? "", /Only PDF/);
  assert.match(validateTeacherMaterialMetadata({ title: "Heaps", description: "", fileName: "big.pdf", fileSize: 11 * 1024 * 1024 }).errors.file ?? "", /10 MiB/);
  assert.equal(formatBytes(0), "0 KB");
  assert.equal(formatBytes(500), "1 KB");
  assert.equal(formatBytes(3.4 * 1024 * 1024), "3.4 MiB");
  assert.equal(formatBytes(200 * 1024 * 1024), "200 MiB");
});
