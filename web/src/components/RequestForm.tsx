"use client";

import { useActionState } from "react";
import { requestSchoolAction } from "@/app/actions";
import { MainButton } from "@/components/MainButton";

export function RequestForm() {
  const [state, action, pending] = useActionState(requestSchoolAction, undefined);

  return (
    <form action={action} className="auth-form">
      <label>
        School name
        <input name="name" required />
      </label>
      <label>
        Region
        <input name="region" required />
      </label>
      <label>
        Time zone
        <input name="timeZone" placeholder="Asia/Yangon" required />
      </label>
      <label>
        Contact name
        <input name="contactName" required />
      </label>
      <label>
        Email
        <input name="contactEmail" type="email" required />
      </label>
      {state?.message ? <p className="form-message">{state.message}</p> : null}
      <MainButton type="submit" disabled={pending}>
        Send request
      </MainButton>
    </form>
  );
}
