"use client";
// Names typed at sign-up that match no listed university: merge each into one, or add it.
import { useActionState } from "react";
import type { FormState } from "@/server/actions/auth";
import { addUniversity, mergeUniversity } from "@/server/actions/admin";
import type { AdminStats } from "@/server/queries/admin";
import { Banner } from "@/ui/auth/form-bits";
import { UniversityPicker } from "@/ui/auth/university-picker";
import type { University } from "@/ui/auth/university-search";
import { card, field, smallButton } from "@/ui/styles";

const rowButton = `${smallButton} min-h-10 disabled:opacity-50 lg:min-h-9`;

export function ReviewNames({ items, universities }: { items: AdminStats["to_review"]; universities: University[] }) {
  const [merged, merge, merging] = useActionState<FormState, FormData>(mergeUniversity, {});
  const [added, add, adding] = useActionState<FormState, FormData>(addUniversity, {});
  const last = [merged, added].find((s) => s.error || s.ok);
  return (
    <section className={card} data-admin-review>
        {last?.error && <Banner kind="error">{last.error}</Banner>}
        {last?.ok && <Banner kind="ok">{last.message}</Banner>}
        {items.length === 0 ? <p className="text-sm text-muted-foreground" data-review-empty>Nothing to review. Every account is matched to a listed university.</p> : (
          <ul className="divide-y divide-card-border">
            {items.map((r) => (
              <li key={r.spelling} className="grid gap-3 py-3 lg:grid-cols-[1fr_1.4fr_1.4fr]" data-review-row={r.spelling}>
                <p className="pt-2 text-sm"><span className="font-semibold">{r.spelling}</span> <span className="text-muted-foreground">· {r.count} {r.count === 1 ? "account" : "accounts"}</span></p>
                <form action={merge} className="flex items-center gap-2" data-merge-form>
                  <input type="hidden" name="spelling" value={r.spelling} />
                  <div className="flex-1"><UniversityPicker universities={universities} label={"Merge “" + r.spelling + "” into"} name="targetName" idName="target" allowUnlisted={false} compact /></div>
                  <button type="submit" disabled={merging} className={rowButton}>Merge</button>
                </form>
                <form action={add} className="flex items-center gap-2" data-add-form>
                  <input type="hidden" name="spelling" value={r.spelling} />
                  <label className="sr-only" htmlFor={"add-" + r.spelling}>Name to add for “{r.spelling}”</label>
                  <input id={"add-" + r.spelling} name="name" defaultValue={r.spelling} maxLength={120} required className={field + " min-w-0 flex-1"} />
                  <button type="submit" disabled={adding} className={rowButton + " whitespace-nowrap"}>Add as new</button>
                </form>
              </li>
            ))}
          </ul>
        )}
    </section>
  );
}
