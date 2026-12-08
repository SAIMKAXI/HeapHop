// The parts of the extension that do not need VS Code itself, so they can be tested alone.
import { randomBytes } from "node:crypto";
import type { RunSummary } from "./protocol";

/** Languages and file endings HeapHop offers to visualize. */
const CPP_LANGUAGES = new Set(["cpp", "c"]);
const CPP_FILE = /\.(cpp|cc|cxx|c\+\+|c|h|hpp|hh)$/i;

export function isCppDocument(languageId: string, fileName: string): boolean {
  return CPP_LANGUAGES.has(languageId) || CPP_FILE.test(fileName);
}

/**
 * Skip a C++ comment beginning at index, or return null when there is none.
 * The returned offset is the first character after the comment.
 */
function skipCppComment(source: string, index: number): number | null {
  if (source[index] !== "/") return null;
  if (source[index + 1] === "/") {
    const end = source.indexOf("\n", index + 2);
    return end < 0 ? source.length : end + 1;
  }
  if (source[index + 1] === "*") {
    const end = source.indexOf("*/", index + 2);
    return end < 0 ? source.length : end + 2;
  }
  return null;
}

/** Skip an ordinary or raw C++ string/character literal beginning at index. */
function skipCppLiteral(source: string, index: number): number | null {
  const rawPrefixes = ["u8R\"", "uR\"", "UR\"", "LR\"", "R\""];
  const rawPrefix = rawPrefixes.find((prefix) => source.startsWith(prefix, index));
  if (rawPrefix) {
    const delimiterStart = index + rawPrefix.length;
    const open = source.indexOf("(", delimiterStart);
    if (open < 0) return source.length;
    const delimiter = source.slice(delimiterStart, open);
    if (delimiter.length > 16 || /[\s\\()]/.test(delimiter)) return source.length;
    const marker = ")" + delimiter + "\"";
    const close = source.indexOf(marker, open + 1);
    return close < 0 ? source.length : close + marker.length;
  }

  const quote = source[index];
  if (quote !== "\"" && quote !== "'") return null;
  let cursor = index + 1;
  while (cursor < source.length) {
    if (source[cursor] === "\\") {
      cursor += 2;
      continue;
    }
    if (source[cursor] === quote) return cursor + 1;
    cursor++;
  }
  return source.length;
}

/**
 * Count top-level template arguments after an opening '<'. Nested templates,
 * comments and literals are skipped, so commas inside them do not count.
 * Null means the template-id is malformed or incomplete.
 */
function templateArgumentCount(source: string, open: number): number | null {
  let depth = 1;
  let count = 1;
  let hasValue = false;

  for (let cursor = open + 1; cursor < source.length;) {
    const commentEnd = skipCppComment(source, cursor);
    if (commentEnd !== null) {
      cursor = commentEnd;
      continue;
    }
    const literalEnd = skipCppLiteral(source, cursor);
    if (literalEnd !== null) {
      hasValue = true;
      cursor = literalEnd;
      continue;
    }

    const ch = source[cursor];
    if (ch === "<") {
      depth++;
      hasValue = true;
    } else if (ch === ">") {
      depth--;
      if (depth === 0) return hasValue ? count : 0;
      if (depth < 0) return null;
      hasValue = true;
    } else if (ch === "," && depth === 1) {
      count++;
      hasValue = true;
    } else if (!/\s/.test(ch)) {
      hasValue = true;
    }
    cursor++;
  }
  return null;
}

/**
 * The C++ interpreter models ordered map/set containers. For the common default
 * unordered-container spellings, rewrite only the type name so the same operations
 * can be visualized. This intentionally does not emulate hash buckets or hash order.
 *
 * Replacements are limited to unordered_map<Key, Value> and unordered_set<Key>;
 * custom hash/equality/allocator template arguments are left untouched. Comments,
 * ordinary literals and raw string literals are preserved, and line numbers do not move.
 */
export function normalizeUnorderedTypes(source: string): string {
  let out = "";
  let cursor = 0;

  while (cursor < source.length) {
    const commentEnd = skipCppComment(source, cursor);
    if (commentEnd !== null) {
      out += source.slice(cursor, commentEnd);
      cursor = commentEnd;
      continue;
    }
    const literalEnd = skipCppLiteral(source, cursor);
    if (literalEnd !== null) {
      out += source.slice(cursor, literalEnd);
      cursor = literalEnd;
      continue;
    }

    const ch = source[cursor];
    if (/[A-Za-z_]/.test(ch)) {
      const start = cursor++;
      while (cursor < source.length && /[A-Za-z0-9_]/.test(source[cursor])) cursor++;
      const word = source.slice(start, cursor);
      let lookahead = cursor;

      // C++ comments and whitespace may separate a template name from '<'.
      while (lookahead < source.length) {
        if (/\s/.test(source[lookahead])) {
          lookahead++;
          continue;
        }
        const end = skipCppComment(source, lookahead);
        if (end !== null) {
          lookahead = end;
          continue;
        }
        break;
      }

      const expectedArgs = word === "unordered_map" ? 2 : word === "unordered_set" ? 1 : 0;
      const count = expectedArgs && source[lookahead] === "<"
        ? templateArgumentCount(source, lookahead)
        : null;
      out += count === expectedArgs ? (word === "unordered_map" ? "map" : "set") : word;
      continue;
    }

    out += ch;
    cursor++;
  }

  return out;
}

/** One entry for the Problems panel. Lines are 1-based, as HeapHop reports them. */
export interface Problem {
  line: number;
  message: string;
  severity: "error" | "warning" | "information";
}

/**
 * What a run should put in the Problems panel:
 *  - code HeapHop cannot run: an error on its line;
 *  - a crash while running (null pointer, use after delete...): a warning on that line;
 *  - a run cut short by a limit: an information note on the last line it reached.
 */
export function problemsFor(summary: RunSummary, lastLine: number | null): Problem[] {
  if (!summary.ok) {
    if (summary.kind === "cancelled") return [];
    const line = summary.line ?? 1;
    const message = summary.message.replace(/^Line \d+: /, "");
    return [{ line, message: `HeapHop: ${message}`, severity: summary.kind === "timeout" || summary.kind === "internal" ? "warning" : "error" }];
  }
  if (summary.status === "error" && summary.errorLine) {
    return [{ line: summary.errorLine, message: `HeapHop: the program stops here. ${summary.errorMessage ?? summary.notice ?? ""}`.trim(), severity: "warning" }];
  }
  if (summary.status === "truncated" && summary.notice) {
    const line = summary.errorLine ?? (lastLine && lastLine > 0 ? lastLine : 1);
    return [{ line, message: `HeapHop: ${summary.notice}`, severity: "information" }];
  }
  return [];
}

export function makeNonce(): string {
  return randomBytes(18).toString("base64").replace(/[+/=]/g, "");
}

/**
 * The panel's page. Nothing loads unless it is listed in the security policy: the
 * extension's own script and stylesheet, and the Worker started from a blob.
 */
export function panelHtml(o: { cspSource: string; nonce: string; scriptUri: string; styleUri: string }): string {
  const policy = [
    "default-src 'none'",
    `script-src 'nonce-${o.nonce}'`,
    `style-src ${o.cspSource}`,
    `font-src ${o.cspSource}`,
    `img-src ${o.cspSource} data:`,
    "worker-src blob:",
  ].join("; ");
  return `<!DOCTYPE html>
<html lang="en" class="dark">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>HeapHop</title>
<link rel="stylesheet" href="${o.styleUri}">
</head>
<body class="antialiased">
<div id="root"></div>
<script nonce="${o.nonce}" src="${o.scriptUri}"></script>
</body>
</html>
`;
}
