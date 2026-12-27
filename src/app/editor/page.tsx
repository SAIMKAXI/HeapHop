import { requireViewer } from "@/server/session";
import { AccountEditor } from "./account-editor";

export default async function EditorPage() {
  const viewer = await requireViewer("/editor");
  return <AccountEditor accountId={viewer.id} />;
}
