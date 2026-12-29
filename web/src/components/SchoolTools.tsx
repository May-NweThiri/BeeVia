"use client";

import { useActionState, type ReactNode } from "react";
import { approveSchoolAction, newInviteAction } from "@/app/actions";
import { MainButton } from "@/components/MainButton";

export function SchoolTools({
  schoolId,
  status,
  pendingAdminEmail,
  children,
}: {
  schoolId: string;
  status: string;
  pendingAdminEmail: string | null;
  children?: ReactNode;
}) {
  const [approved, approve, approving] = useActionState(approveSchoolAction, undefined);
  const [fresh, makeLink, making] = useActionState(newInviteAction, undefined);
  const link = fresh?.link ?? approved?.link;
  const email = fresh?.email ?? approved?.email ?? pendingAdminEmail;
  const message = fresh?.message ?? (!link ? approved?.message : undefined);

  return (
    <div className="school-tools">
      {status === "waiting" && !link ? (
        <form action={approve} className="auth-form">
          <input type="hidden" name="schoolId" value={schoolId} />
          <label>
            First admin name
            <input name="adminName" required />
          </label>
          <label>
            First admin email
            <input name="adminEmail" type="email" required />
          </label>
          <MainButton type="submit" disabled={approving}>
            Approve
          </MainButton>
        </form>
      ) : null}
      {status !== "waiting" && pendingAdminEmail && !link ? (
        <p>This admin has not set a password yet.</p>
      ) : null}
      {status !== "waiting" && ((pendingAdminEmail && !link) || children) ? (
        <div className="button-line">
          {pendingAdminEmail && !link ? (
            <form action={makeLink}>
              <input type="hidden" name="schoolId" value={schoolId} />
              <MainButton type="submit" disabled={making}>
                Show invite link
              </MainButton>
            </form>
          ) : null}
          {children}
        </div>
      ) : null}
      {link ? (
        <div className="invite-box">
          <p>{email ? `Invite link for ${email}` : "Invite link"}</p>
          <a className="invite-link" href={link}>
            {link}
          </a>
        </div>
      ) : null}
      {message ? <p className="form-message">{message}</p> : null}
    </div>
  );
}
