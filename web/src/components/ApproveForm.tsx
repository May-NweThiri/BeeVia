"use client";

import { useActionState } from "react";
import { approveSchoolAction } from "@/app/actions";
import { MainButton } from "@/components/MainButton";

export function ApproveForm({ schoolId }: { schoolId: string }) {
  const [state, action, pending] = useActionState(approveSchoolAction, undefined);

  return (
    <form action={action} className="auth-form">
      <input type="hidden" name="schoolId" value={schoolId} />
      <label>
        First admin name
        <input name="adminName" required />
      </label>
      <label>
        First admin email
        <input name="adminEmail" type="email" required />
      </label>
      <MainButton type="submit" disabled={pending}>
        Approve
      </MainButton>
      {state?.message ? <p className="form-message">{state.message}</p> : null}
      {state?.link ? <p className="invite-link">{state.link}</p> : null}
    </form>
  );
}
