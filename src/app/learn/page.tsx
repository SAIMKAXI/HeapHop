import { pageMetadata } from "@/app/page-metadata";
import { learnMaterials } from "@/server/queries/materials";
import { getViewer } from "@/server/session";
import { LearnClient } from "./learn-client";

export const metadata = pageMetadata({
  title: "Interactive C++ Data Structures Lessons",
  description: "Learn data structures by stepping through C++ programs. Explore linked lists, stacks, queues, trees, heaps and graphs with guided visual explanations.",
  path: "/learn",
});

export const dynamic = "force-dynamic";

export default async function LearnPage() {
  const { materials, audience } = await learnMaterials(await getViewer());
  return <LearnClient materials={materials} materialAudience={audience} />;
}
