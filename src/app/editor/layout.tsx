import { requireViewer } from "@/server/session";
import { pageMetadata } from "@/app/page-metadata";

export const metadata = pageMetadata({
  title: "C++ Code Editor & Visualiser",
  description: "Write or paste a supported C++ program, run it, and move through execution step by step. Watch variables, pointers, stack frames and heap objects change.",
  path: "/editor",
});

export default async function EditorLayout({ children }: { children: React.ReactNode }) {
  // An account is required. The proxy checks first; this checks again on the server.
  await requireViewer("/editor");
  return children;
}
