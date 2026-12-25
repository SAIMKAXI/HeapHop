// "What C++ is supported". Generated at build time from content/supported-cpp.md, so the
// page and the list cannot disagree. Error messages about unsupported C++ link here.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PageFrame } from "@/ui/site/page-frame";
import { EXTENSION_HREF } from "@/ui/site/links";
import { Markdown } from "./markdown";
import { pageMetadata } from "@/app/page-metadata";

export const metadata = pageMetadata({
  title: "Supported C++ Features",
  description: "Check which C++ language features, data structures and standard-library containers HeapHop can visualise in the browser and in the VS Code extension.",
  path: "/supported",
});

export default function SupportedPage() {
  const subset = readFileSync(join(process.cwd(), "content", "supported-cpp.md"), "utf8");
  const sections = subset.slice(subset.indexOf("\n## ") + 1);
  return (
    <PageFrame
      current="supported"
      title="What C++ HeapHop supports"
      intro={
        <>
          HeapHop does not compile your code. It runs a part of C++ that covers the linked-list, stack, queue, tree and graph programs of a first data-structures course. Anything outside that part stops with a message that names the line, so a picture is never drawn from code HeapHop did not understand.
          <span className="mt-3 block">
            This page is what the website runs. <a href={EXTENSION_HREF} className="font-semibold text-accent underline underline-offset-2">HeapHop for VS Code</a> runs much more: vector, map, set, stack, queue, priority_queue, templates, inheritance, exceptions and array pointer arithmetic (for pointers into arrays).
          </span>
        </>
      }
    >
      <Markdown source={sections} />
    </PageFrame>
  );
}
