/** Largest file a teacher can upload (the bucket and the database refuse anything bigger). */
export const TEACHER_MATERIAL_MAX_BYTES = 10 * 1024 * 1024;
/** Total size of all files one teacher can store. */
export const TEACHER_STORAGE_QUOTA_BYTES = 200 * 1024 * 1024;

/** "3.4 MiB", "820 KB": sizes as shown to teachers. */
export function formatBytes(bytes: number): string {
  if (bytes <= 0) return "0 KB";
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(bytes >= 10 * 1024 * 1024 ? 0 : 1)} MiB`;
  return `${Math.max(1, Math.ceil(bytes / 1024))} KB`;
}

export const TEACHER_MATERIAL_TOPICS = [
  { value: "sorting", label: "Sorting & Big-O" }, { value: "lists", label: "Linked lists" },
  { value: "doubly", label: "Doubly & circular lists" }, { value: "stacks", label: "Stacks" },
  { value: "queues", label: "Queues" }, { value: "bst", label: "Binary search trees" },
  { value: "avl", label: "AVL trees" }, { value: "heaps", label: "Heaps & priority queues" },
  { value: "graphs", label: "Graphs" },
] as const;
export type TeacherMaterialTopic = typeof TEACHER_MATERIAL_TOPICS[number]["value"];
const TEACHER_MATERIAL_TOPIC_VALUES = new Set<string>(TEACHER_MATERIAL_TOPICS.map((topic) => topic.value));

export const TEACHER_MATERIAL_TYPES = {
  pdf: { extension: "pdf", mimeType: "application/pdf", label: "PDF" },
  docx: { extension: "docx", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", label: "Word document" },
  cpp: { extension: "cpp", mimeType: "text/plain", label: "C++ source" },
  cc: { extension: "cc", mimeType: "text/plain", label: "C++ source" },
  cxx: { extension: "cxx", mimeType: "text/plain", label: "C++ source" },
  h: { extension: "h", mimeType: "text/plain", label: "C++ header" },
  hpp: { extension: "hpp", mimeType: "text/plain", label: "C++ header" },
} as const;

export type TeacherMaterialExtension = keyof typeof TEACHER_MATERIAL_TYPES;
export type TeacherMaterialMime = typeof TEACHER_MATERIAL_TYPES[TeacherMaterialExtension]["mimeType"];

export interface TeacherMaterialInput {
  title: string;
  description: string;
  fileName: string;
  extension: TeacherMaterialExtension;
  mimeType: TeacherMaterialMime;
  sizeBytes: number;
  bytes: Uint8Array;
  topicSlug: TeacherMaterialTopic | null;
}

export interface TeacherMaterialFieldErrors {
  title?: string;
  description?: string;
  file?: string;
}

export interface TeacherMaterialValidation {
  values: { title: string; description: string };
  errors: TeacherMaterialFieldErrors;
  input?: TeacherMaterialInput;
}

const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

function safeFileName(value: unknown): string {
  if (typeof value !== "string") return "";
  const leaf = value.replace(/\\/g, "/").split("/").pop() ?? "";
  return leaf.trim();
}

function hasPrefix(bytes: Uint8Array, prefix: number[]): boolean {
  return prefix.every((byte, index) => bytes[index] === byte);
}

function validateFileBytes(extension: TeacherMaterialExtension, bytes: Uint8Array): boolean {
  if (extension === "pdf") {
    return bytes.length >= 5 && new TextDecoder().decode(bytes.subarray(0, 5)) === "%PDF-";
  }
  if (extension === "docx") {
    if (!hasPrefix(bytes, [0x50, 0x4b, 0x03, 0x04])) return false;
    const directory = new TextDecoder("latin1").decode(bytes);
    return directory.includes("word/document.xml") && directory.includes("[Content_Types].xml");
  }
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return !CONTROL.test(text);
  } catch {
    return false;
  }
}

export interface TeacherMaterialMetadata {
  title: string;
  description: string;
  fileName: string;
  extension: TeacherMaterialExtension;
  mimeType: TeacherMaterialMime;
  sizeBytes: number;
  topicSlug: TeacherMaterialTopic | null;
}

/**
 * Checks everything about an upload except the bytes: the title, description, file name,
 * extension, size and Learn module. Used before the browser uploads the file.
 */
export function validateTeacherMaterialMetadata(input: {
  title: unknown;
  description: unknown;
  fileName: unknown;
  fileSize: unknown;
  topicSlug?: unknown;
}): { values: { title: string; description: string }; errors: TeacherMaterialFieldErrors; metadata?: TeacherMaterialMetadata } {
  const result = validateTeacherMaterial({ ...input, bytes: null });
  if (!result.input) return { values: result.values, errors: result.errors };
  const { title, description, fileName, extension, mimeType, sizeBytes, topicSlug } = result.input;
  return { values: result.values, errors: result.errors, metadata: { title, description, fileName, extension, mimeType, sizeBytes, topicSlug } };
}

/** Checks what a teacher writes about a file, when uploading it and when editing it later. */
export function validateTeacherMaterialDetails(input: { title: unknown; description: unknown; topicSlug?: unknown }): {
  values: { title: string; description: string; topicSlug: string };
  errors: { title?: string; description?: string; topicSlug?: string };
  details?: { title: string; description: string; topicSlug: TeacherMaterialTopic | null };
} {
  const title = typeof input.title === "string" ? input.title.trim().replace(/\s+/g, " ") : "";
  const description = typeof input.description === "string" ? input.description.trim() : "";
  const topicSlug = typeof input.topicSlug === "string" ? input.topicSlug.trim() : "";
  const errors: { title?: string; description?: string; topicSlug?: string } = {};
  if (title.length < 2) errors.title = "Enter a material title.";
  else if (title.length > 120) errors.title = "Keep the title under 120 characters.";
  else if (CONTROL.test(title)) errors.title = "The title contains unsupported characters.";
  if (description.length > 500) errors.description = "Keep the description under 500 characters.";
  else if (CONTROL.test(description)) errors.description = "The description contains unsupported characters.";
  if (topicSlug && !TEACHER_MATERIAL_TOPIC_VALUES.has(topicSlug)) errors.topicSlug = "Choose a valid Learn module or keep this file in your private library.";
  const values = { title, description, topicSlug };
  if (Object.keys(errors).length) return { values, errors };
  return { values, errors, details: { title, description, topicSlug: (topicSlug || null) as TeacherMaterialTopic | null } };
}

/** Validates file content and metadata; browser-supplied MIME types are never trusted. */
export function validateTeacherMaterial(input: {
  title: unknown;
  description: unknown;
  fileName: unknown;
  fileSize: unknown;
  /** The file's bytes, or null to check only the metadata. */
  bytes: Uint8Array | null;
  topicSlug?: unknown;
}): TeacherMaterialValidation {
  const about = validateTeacherMaterialDetails(input);
  const { title, description } = about.values;
  const fileName = safeFileName(input.fileName);
  const values = { title, description };
  const errors: TeacherMaterialFieldErrors = {};

  if (about.errors.title) errors.title = about.errors.title;
  if (about.errors.description) errors.description = about.errors.description;

  if (!fileName || fileName.length > 255 || CONTROL.test(fileName) || /[<>:"|?*]/.test(fileName)) {
    errors.file = "Choose a file with a valid file name.";
  }

  const extensionRaw = fileName.includes(".") ? fileName.split(".").pop()?.toLowerCase() : "";
  const extension = extensionRaw && Object.hasOwn(TEACHER_MATERIAL_TYPES, extensionRaw)
    ? extensionRaw as TeacherMaterialExtension
    : undefined;

  if (!errors.file && !extension) errors.file = "Only PDF, DOCX and C++ source or header files are supported.";
  if (about.errors.topicSlug) errors.file = about.errors.topicSlug;
  if (!errors.file && (typeof input.fileSize !== "number" || !Number.isSafeInteger(input.fileSize)
    || input.fileSize < 1 || input.fileSize > TEACHER_MATERIAL_MAX_BYTES)) {
    errors.file = "Files must be between 1 byte and 10 MiB.";
  }
  if (!errors.file && input.bytes && input.bytes.byteLength !== input.fileSize) {
    errors.file = "The uploaded file size did not match its contents.";
  }
  if (!errors.file && extension && input.bytes && !validateFileBytes(extension, input.bytes)) {
    errors.file = extension === "pdf" ? "That file does not appear to be a valid PDF."
      : extension === "docx" ? "That file does not appear to be a valid DOCX document."
      : "The C++ file must contain valid UTF-8 text without binary control characters.";
  }

  if (Object.keys(errors).length || !extension) return { values, errors };
  const spec = TEACHER_MATERIAL_TYPES[extension];
  return {
    values,
    errors,
    input: {
      title, description, fileName, extension,
      mimeType: spec.mimeType,
      sizeBytes: input.fileSize as number,
      bytes: input.bytes ?? new Uint8Array(),
      topicSlug: about.details?.topicSlug ?? null,
    },
  };
}

export interface MaterialEditState {
  error?: string;
  fields?: { title?: string; description?: string; topicSlug?: string };
  /** What was typed, to put back in the form. */
  values?: { title: string; description: string; topicSlug: string };
}

export interface TeacherMaterialRecord {
  id: string;
  title: string;
  description: string;
  file_name: string;
  file_extension: TeacherMaterialExtension;
  mime_type: TeacherMaterialMime;
  size_bytes: number;
  shared_at: string | null;
  topic_slug: TeacherMaterialTopic | null;
  created_at: string;
}

/** A file as a row in a list. */
export type TeacherMaterialSummary = Pick<TeacherMaterialRecord,
  "id" | "title" | "description" | "file_name" | "file_extension" | "size_bytes" | "topic_slug" | "created_at">;
