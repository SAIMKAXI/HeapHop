"use client";
// What an admin can do to one account, from its row: turn it off or on, reset two-factor
// sign-in, delete it. Everything but turning an account on asks first.
import { useState } from "react";
import { Trash2 } from "lucide-react";
import type { AdminUser } from "@/server/queries/admin";
import { Banner } from "@/ui/auth/form-bits";
import { Dialog } from "@/ui/site/dialog";
import { field, iconButton, primaryButton, secondaryButton, smallButton } from "@/ui/styles";
import { cn } from "@/ui/utils";

const rowButton = `${smallButton} min-h-10 disabled:opacity-50 lg:min-h-9`;
const dangerAction = "inline-flex min-h-10 items-center justify-center rounded-full bg-danger px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50";

/** The bin in a row, and the box that asks for the email before anything is deleted. */
export function DeleteAccountControl({ user, teachers, receivers, action, pending, error }: {
  user: AdminUser;
  teachers: boolean;
  receivers: AdminUser[];
  action: (formData: FormData) => void;
  pending: boolean;
  /** Why the last deletion on this page was refused. */
  error?: string;
}) {
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);
  const email = <span className="break-all font-semibold text-foreground">{user.email}</span>;
  return (
    <>
      <button type="button" data-delete-row={user.email} title={"Delete " + user.email} aria-label={"Delete account " + user.email}
        aria-haspopup="dialog" onClick={() => { setSent(false); setOpen(true); }} className={cn(iconButton, "border-danger/40 text-danger hover:border-danger hover:text-danger")}>
        <Trash2 size={16} aria-hidden />
      </button>
      {open && (
        <Dialog title="Delete this account?" onClose={() => setOpen(false)} testId="delete-account" description={teachers
          ? <>First, the classrooms (with their enrolled students), lessons and files of {email} move to the teacher you choose. Then the account is permanently deleted. It cannot be undone.</>
          : <>This permanently deletes {email} and everything stored with it. It cannot be undone.</>}>
          <form action={action} onSubmit={() => setSent(true)} data-delete-confirmation={user.email} className="space-y-4">
            {sent && !pending && error && <Banner kind="error">{error}</Banner>}
            <input type="hidden" name="userId" value={user.id} />
            {teachers && (receivers.length ? (
              <label className="block text-sm font-semibold">Give everything to
                <select name="receiverId" required defaultValue="" className={field + " mt-1.5"} data-receiver-select>
                  <option value="" disabled>Choose a teacher…</option>
                  {receivers.map((receiver) => <option key={receiver.id} value={receiver.id}>{receiver.full_name} ({receiver.email})</option>)}
                </select>
              </label>
            ) : (
              <div className="space-y-3" data-no-receiver>
                <p className="rounded-lg bg-danger/10 p-3 text-sm font-semibold text-danger">
                  There is no other active teacher to receive this content. Deleting now permanently deletes ALL of this teacher&apos;s classrooms (their students lose access), lessons and uploaded files, together with the account.
                </p>
                <label className="flex items-start gap-2 text-sm font-semibold">
                  <input type="checkbox" name="deleteEverything" value="yes" required className="mt-1" data-delete-everything />
                  I understand: delete this teacher and everything they created. To keep their content, create or enable another teacher first.
                </label>
              </div>
            ))}
            <label className="block text-sm font-semibold">Retype this email to confirm
              <input name="confirmEmail" type="email" autoComplete="off" spellCheck={false} placeholder={user.email} autoFocus className={field + " mt-1.5"} />
            </label>
            <div className="flex flex-col-reverse gap-2">
              <button type="button" onClick={() => setOpen(false)} className={secondaryButton}>Cancel</button>
              <button type="submit" disabled={pending} className={dangerAction}>
                {teachers ? (receivers.length ? "Transfer and delete" : "Delete everything") : "Delete account"}
              </button>
            </div>
          </form>
        </Dialog>
      )}
    </>
  );
}

/** Turns an account on at once, and off only after a second look: its owner is signed out immediately. */
export function AccountSwitch({ user, action, pending }: { user: AdminUser; action: (formData: FormData) => void; pending: boolean }) {
  const [asking, setAsking] = useState(false);
  const fields = <>
    <input type="hidden" name="userId" value={user.id} />
    <input type="hidden" name="disable" value={String(!user.disabled)} />
  </>;
  return (
    <>
      <form action={action} className="inline-flex">
        {fields}
        <button type={user.disabled ? "submit" : "button"} onClick={user.disabled ? undefined : () => setAsking(true)}
          role="switch" disabled={pending} aria-checked={!user.disabled} aria-label={(user.disabled ? "Enable " : "Disable ") + user.email}
          title={user.disabled ? "Enable account" : "Disable account"}
          className="inline-flex h-10 w-11 shrink-0 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-wait disabled:opacity-50">
          <span aria-hidden="true" className={"relative inline-flex h-6 w-11 items-center rounded-full p-0.5 transition-colors " + (user.disabled ? "bg-card-border" : "bg-accent")}>
            <span className={"block h-5 w-5 rounded-full bg-white shadow transition-transform " + (user.disabled ? "translate-x-0" : "translate-x-5")} />
          </span>
        </button>
      </form>
      {asking && (
        <Dialog title="Disable this account?" onClose={() => setAsking(false)} testId="disable-account"
          description={<><span className="break-all font-semibold text-foreground">{user.email}</span> is signed out at once and can&apos;t sign in until you enable the account again. Nothing is deleted.</>}>
          <form action={action} onSubmit={() => setAsking(false)} className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            {fields}
            <button type="button" onClick={() => setAsking(false)} className={secondaryButton}>Cancel</button>
            <button type="submit" className={dangerAction} data-confirm-disable>Disable account</button>
          </form>
        </Dialog>
      )}
    </>
  );
}

export function ResetTwoFactor({ user, action, pending }: { user: AdminUser; action: (formData: FormData) => void; pending: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} disabled={pending} aria-haspopup="dialog" className={rowButton} data-mfa-reset-row={user.email}>Reset 2FA</button>
      {open && (
        <Dialog title="Reset two-factor sign-in?" onClose={() => setOpen(false)} testId="reset-mfa"
          description={<><span className="break-all font-semibold text-foreground">{user.email}</span> will set up a new authenticator app. Check who is asking first.</>}>
          {/* It closes when sent: the answer shows above the list. */}
          <form action={action} onSubmit={() => setOpen(false)} className="space-y-4">
            <input type="hidden" name="userId" value={user.id} />
            <label className="block text-sm font-semibold">Your own 6-digit code
              <input name="adminCode" inputMode="numeric" autoComplete="one-time-code" maxLength={6} autoFocus className={field + " mt-1.5"} />
            </label>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" onClick={() => setOpen(false)} className={secondaryButton}>Cancel</button>
              <button type="submit" className={primaryButton}>Reset 2FA</button>
            </div>
          </form>
        </Dialog>
      )}
    </>
  );
}
