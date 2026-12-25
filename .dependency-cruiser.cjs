/**
 * Import boundaries for HeapHop.
 *
 * Each folder has one job. These rules stop a file from reaching into a folder
 * it has no business knowing about, which is what keeps the modules loosely
 * coupled and easy to change one at a time.
 *
 *   src/core     pure TypeScript: interpreter, trace, indexes, structures, explanations
 *   src/layout   pure functions: a step in, coordinates out
 *   src/runtime  runProgram(code): runs the interpreter in a Web Worker
 *   src/ui       React components
 *   src/app      Next.js shell (website only)
 *   src/server   accounts: Supabase clients, sessions, server actions (website only)
 *   src/standalone  the same interface as one script, checked in a locked-down page (webview:check)
 *   vscode-extension/  the VS Code extension (outside src/; src/ may not import it)
 */
const FRAMEWORK = "^(react|react-dom|next)(/|$)|node_modules/(react|react-dom|next|lucide-react)/";

module.exports = {
  forbidden: [
    {
      name: "src-never-imports-the-extension",
      comment:
        "vscode-extension/ is a shell around src/: it may import the engine and the interface, " +
        "but nothing in src/ may depend on it, so the website never ships extension code.",
      severity: "error",
      from: { path: "^src/" },
      to: { path: "^vscode-extension/" },
    },
    {
      name: "server-code-stays-in-the-app",
      comment:
        "src/server holds the Supabase clients, sessions and server actions. Only the Next.js app " +
        "(src/app) and the proxy may use it; the shared interface, the engine and the VS Code build never do.",
      severity: "error",
      from: { path: "^src/(ui|core|layout|runtime|standalone)/" },
      to: { path: "^src/server/" },
    },
    {
      name: "pages-read-through-queries",
      comment:
        "Pages get their data from src/server/queries, so a database change is made in one place. " +
        "Only the sign-in routes under src/app/auth use the Supabase client themselves.",
      severity: "error",
      from: { path: "^src/app/", pathNot: "^src/app/auth/" },
      to: { path: "^src/server/supabase\\.ts$" },
    },
    {
      name: "server-never-imports-pages",
      comment: "Pages use the server code, never the other way round.",
      severity: "error",
      from: { path: "^src/server/" },
      to: { path: "^src/app/" },
    },
    {
      name: "core-is-pure",
      comment: "src/core must stay plain TypeScript: no React, no Next, no other HeapHop layer.",
      severity: "error",
      from: { path: "^src/core/" },
      to: { path: [FRAMEWORK, "^src/(ui|app|standalone|runtime|layout)/"] },
    },
    {
      name: "layout-is-pure",
      comment: "src/layout is math only. It may read types and structures from src/core, nothing else.",
      severity: "error",
      from: { path: "^src/layout/" },
      to: { path: [FRAMEWORK, "^src/(ui|app|standalone|runtime)/", "^src/core/interpreter/"] },
    },
    {
      name: "runtime-has-no-ui",
      comment: "src/runtime talks to the Worker. It must not import React, Next or the interface.",
      severity: "error",
      from: { path: "^src/runtime/" },
      to: { path: [FRAMEWORK, "^src/(ui|app|standalone|layout)/"] },
    },
    {
      name: "ui-never-imports-interpreter",
      comment:
        "The interface gets traces through src/runtime and reads them through src/core/types " +
        "and the trace index. It never imports interpreter internals.",
      severity: "error",
      from: { path: "^src/(ui|app)/" },
      to: { path: "^src/core/interpreter/" },
    },
    {
      name: "interpreter-runs-only-in-the-worker",
      comment:
        "Rule 5: user code never runs on the main thread. Only the Worker entry and its " +
        "handler may import the interpreter. Everything else goes through runProgram().",
      severity: "error",
      from: { path: "^src/", pathNot: ["^src/core/interpreter/", "^src/runtime/(worker|handler)\\.ts$"] }, // includes src/core/trace
      to: { path: "^src/core/interpreter/" },
    },
    {
      name: "interpreter-is-entered-through-index",
      comment: "Outside the interpreter folder, only its index.ts (run) may be imported.",
      severity: "error",
      from: { pathNot: "^src/core/interpreter/" },
      to: { path: "^src/core/interpreter/", pathNot: "^src/core/interpreter/index\\.ts$" },
    },
    {
      name: "ui-does-not-import-app",
      comment: "Components must work in both shells (website and VS Code webview).",
      severity: "error",
      from: { path: "^src/ui/" },
      to: { path: ["^src/app/", "^src/standalone/", "^next(/|$)|node_modules/next/"] },
    },
    {
      name: "no-circular",
      comment: "A cycle between files means two modules cannot be understood or tested apart.",
      severity: "error",
      from: {},
      to: { circular: true },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: "tsconfig.json" },
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "require", "node", "default", "types"],
    },
  },
};
